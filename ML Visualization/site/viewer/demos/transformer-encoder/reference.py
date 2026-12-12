"""One deterministic post-norm Transformer encoder block; dropout disabled, no mask."""
import argparse
import hashlib
import json
import math
from pathlib import Path

EXAMPLE = {
    "mode": "encoder",
    "normOrder": "post",
    "width": 4,
    "embeddingScale": 1,
    "positionBase": 10000,
    "tokens": [{"word": "cat", "id": 17}, {"word": "sees", "id": 23}, {"word": "cat", "id": 17}],
    "positions": [0, 1, 2],
    "vocabulary": {"cat": 17, "sees": 23},
    "embeddingTable": {"17": [0.5, -0.25, 1, 0], "23": [-0.5, 0.75, 0, 0.5]},
    "attention": {
        "heads": [
            {"id": "head.0", "label": "Head 1", "projections": {
                "Q": {"id": "W_Q1", "values": [[1, 0, 0, 0], [0, 1, 0, 0]]},
                "K": {"id": "W_K1", "values": [[1, 0, -0.5, 0], [0, 0.5, -0.5, 0]]},
                "V": {"id": "W_V1", "values": [[1, 0, 1, 0], [0, 1, 0.5, 0.5]]},
            }},
            {"id": "head.1", "label": "Head 2", "projections": {
                "Q": {"id": "W_Q2", "values": [[0, 0, 1, 0], [0.5, -0.5, 0, 1]]},
                "K": {"id": "W_K2", "values": [[0, 0, 0.5, 1], [1, -0.5, 0, 0]]},
                "V": {"id": "W_V2", "values": [[0, 1, 0, 1], [1, 0, -1, 0.5]]},
            }},
        ],
        "outputProjection": {"id": "W_O", "values": [
            [1, 0.25, 0.5, 0], [0, 1, 0, -0.25],
            [0.5, 0, 1, 0.25], [0, 0.5, -0.25, 1],
        ]},
    },
    "norm1": {"gamma": [1, 1.1, 0.9, 1], "beta": [0, 0.05, -0.05, 0], "epsilon": 0.00001},
    "norm2": {"gamma": [0.9, 1, 1.1, 1], "beta": [0.05, 0, 0, -0.05], "epsilon": 0.00001},
    "ffn": {
        "W1": [[0.5, 0, 0, 0.25], [0, 0.5, 0.25, 0], [-0.5, 0.25, 0, 0], [0, -0.5, 0, 0.25],
               [0.25, 0, 0.5, 0], [0, 0.25, 0, 0.5], [0.5, 0, -0.5, 0], [0, 0.5, 0, -0.5]],
        "b1": [0.1, -0.1, 0.05, 0, 0.15, -0.05, 0, 0.1],
        "W2": [[0.5, 0, 0.25, 0, 0.1, 0, -0.25, 0],
               [0, 0.5, 0, 0.25, 0, 0.1, 0, -0.25],
               [0.25, 0, 0.5, 0, -0.1, 0, 0.25, 0],
               [0, 0.25, 0, 0.5, 0, -0.1, 0, 0.25]],
        "b2": [0.05, 0, -0.05, 0.1],
    },
    "initialQuery": "position-0",
}


def project(weight, vector):
    assert all(len(row) == len(vector) for row in weight)
    return [sum(w * x for w, x in zip(row, vector)) for row in weight]


def attention(query, keys, values):
    dots = [sum(q * k for q, k in zip(query, key)) for key in keys]
    scores = [dot / math.sqrt(len(query)) for dot in dots]
    numerators = [math.exp(score - max(scores)) for score in scores]
    weights = [n / sum(numerators) for n in numerators]
    contributions = [[weight * value for value in vector] for weight, vector in zip(weights, values)]
    context = [sum(vector[col] for vector in contributions) for col in range(len(values[0]))]
    return dict(dots=dots, scores=scores, weights=weights, contributions=contributions, context=context)


def norm(vector, parameters):
    mean = sum(vector) / len(vector)
    centered = [x - mean for x in vector]
    variance = sum(x * x for x in centered) / len(vector)
    denominator = math.sqrt(variance + parameters["epsilon"])
    normalized = [x / denominator for x in centered]
    output = [x * g + b for x, g, b in zip(normalized, parameters["gamma"], parameters["beta"])]
    return dict(mean=mean, variance=variance, denominator=denominator,
                centered=centered, normalized=normalized, output=output)


def ffn(vector, parameters):
    hidden = [x + b for x, b in zip(project(parameters["W1"], vector), parameters["b1"])]
    activated = [max(0, x) for x in hidden]
    output = [x + b for x, b in zip(project(parameters["W2"], activated), parameters["b2"])]
    return dict(hidden=hidden, activated=activated, output=output)


def build():
    embeddings = [EXAMPLE["embeddingTable"][str(token["id"])] for token in EXAMPLE["tokens"]]
    positional = [[(math.sin if dim % 2 == 0 else math.cos)(pos / EXAMPLE["positionBase"] ** (2 * (dim // 2) / 4))
                   for dim in range(4)] for pos in EXAMPLE["positions"]]
    inputs = [[e + p for e, p in zip(embedding, position)] for embedding, position in zip(embeddings, positional)]
    heads = []
    for head in EXAMPLE["attention"]["heads"]:
        projected = {role: [project(head["projections"][role]["values"], x) for x in inputs] for role in ("Q", "K", "V")}
        reads = [attention(q, projected["K"], projected["V"]) for q in projected["Q"]]
        heads.append({**projected, "reads": reads, "contexts": [r["context"] for r in reads]})
    concatenated = [heads[0]["contexts"][i] + heads[1]["contexts"][i] for i in range(3)]
    attended = [project(EXAMPLE["attention"]["outputProjection"]["values"], z) for z in concatenated]
    residual1 = [[x + a for x, a in zip(input_, output)] for input_, output in zip(inputs, attended)]
    norm1 = [norm(vector, EXAMPLE["norm1"]) for vector in residual1]
    hidden = [n["output"] for n in norm1]
    transformed = [ffn(vector, EXAMPLE["ffn"]) for vector in hidden]
    residual2 = [[h + f for h, f in zip(input_, output["output"])] for input_, output in zip(hidden, transformed)]
    norm2 = [norm(vector, EXAMPLE["norm2"]) for vector in residual2]
    reference = dict(embeddings=embeddings, positional=positional, inputs=inputs,
                     heads=heads, concatenated=concatenated, attended=attended, residual1=residual1,
                     norm1=norm1, hidden=hidden, ffn=transformed, residual2=residual2,
                     norm2=norm2, outputs=[n["output"] for n in norm2])
    fixture = {**EXAMPLE, "referenceResults": reference, "sourceSha256": hashlib.sha256(Path(__file__).read_bytes()).hexdigest()}
    return "// Generated by reference.py; one post-norm encoder block, fixed teaching parameters.\nwindow.ATTENTION_EXAMPLE = " + json.dumps(fixture, indent=2) + ";\n"


def same(actual, expected):
    if type(actual) is bool or type(expected) is bool:
        return type(actual) is bool and type(expected) is bool and actual == expected
    if isinstance(actual, (int, float)) and isinstance(expected, (int, float)):
        if type(actual) is int and type(expected) is int:
            return actual == expected
        return math.isfinite(actual) and math.isfinite(expected) and math.isclose(actual, expected, rel_tol=1e-12, abs_tol=1e-12)
    if isinstance(actual, list) and isinstance(expected, list):
        return len(actual) == len(expected) and all(same(a, b) for a, b in zip(actual, expected))
    if isinstance(actual, dict) and isinstance(expected, dict):
        return list(actual.keys()) == list(expected.keys()) and all(same(actual[k], expected[k]) for k in actual)
    return type(actual) is type(expected) and actual == expected


def matches(actual_text, expected_text):
    marker = "window.ATTENTION_EXAMPLE = "
    if not (actual_text.endswith(";\n") and expected_text.endswith(";\n")):
        return False
    if marker not in actual_text or marker not in expected_text:
        return False
    actual_head, actual_body = actual_text.split(marker, 1)
    expected_head, expected_body = expected_text.split(marker, 1)
    return actual_head == expected_head and same(json.loads(actual_body[:-2]), json.loads(expected_body[:-2]))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    target = Path(__file__).with_name("example-data.js")
    if args.check:
        assert matches(target.read_text(), build()), "Encoder fixture differs from its executable source"
        print("PASS encoder fixture and independent Python reference")
    else:
        target.write_text(build())
        print("Generated Transformer encoder fixture")
