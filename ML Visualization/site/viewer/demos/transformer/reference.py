"""Encoder-decoder forward fixture. Fixed prefix, causal self-attention, all-source cross-attention."""
import argparse
import copy
import hashlib
import importlib.util
import json
import math
from pathlib import Path

ENCODER_REFERENCE = Path(__file__).parents[1] / "transformer-encoder" / "reference.py"
spec = importlib.util.spec_from_file_location("encoder_reference", ENCODER_REFERENCE)
enc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(enc)


def attention_parameters(prefix, delta):
    result = copy.deepcopy(enc.EXAMPLE["attention"])
    for index, head in enumerate(result["heads"]):
        head["id"] = f"{prefix}.head.{index}"
        for role, parameter in head["projections"].items():
            parameter["id"] = f"{prefix}.W_{role}{index + 1}"
            parameter["values"][0][0] += delta
    result["outputProjection"]["id"] = f"{prefix}.W_O"
    return result


EXAMPLE = {
    "mode": "transformer",
    "encoder": copy.deepcopy(enc.EXAMPLE),
    "decoder": {
        "normOrder": "post",
        "causal": True,
        "tokens": [{"word": "<BOS>", "id": 0}, {"word": "a", "id": 21}, {"word": "cat", "id": 17}],
        "positions": [0, 1, 2],
        "vocabulary": {"<BOS>": 0, "a": 21, "cat": 17},
        "embeddingTable": {"0": [0.25, 0, 0.5, -0.25], "21": [1, 0, 0.5, 0.25], "17": [0.5, -0.25, 1, 0]},
        "selfAttention": attention_parameters("decoder.self", 0.125),
        "crossAttention": attention_parameters("decoder.cross", -0.125),
        "norm1": {"gamma": [1, 0.9, 1.1, 1], "beta": [0, 0.05, 0, -0.05], "epsilon": 0.00001},
        "norm2": {"gamma": [0.95, 1.05, 1, 1], "beta": [0.05, 0, -0.05, 0], "epsilon": 0.00001},
        "norm3": {"gamma": [1.1, 1, 0.9, 1], "beta": [0, -0.05, 0.05, 0], "epsilon": 0.00001},
        "ffn": copy.deepcopy(enc.EXAMPLE["ffn"]),
    },
    "outputVocabulary": ["a", "cat", "sees", "dog", "<EOS>"],
    "readout": {
        "weight": [[0.5, 0, -0.25, 0.25], [0, 0.5, 0.25, -0.25], [-0.25, 0.25, 0.5, 0],
                   [0.25, -0.5, 0, 0.25], [0, 0.25, -0.5, 0.5]],
        "bias": [0.1, 0.05, -0.05, 0, 0.15],
    },
    "initialQuery": "position-1",
}
EXAMPLE["decoder"]["ffn"]["W1"][0][0] += 0.125


def add(a, b):
    return [[x + y for x, y in zip(u, v)] for u, v in zip(a, b)]


def position_inputs(tokens, table, positions):
    embeddings = [table[str(token["id"])] for token in tokens]
    positional = [[(math.sin if d % 2 == 0 else math.cos)(pos / 10000 ** (2 * (d // 2) / 4))
                   for d in range(4)] for pos in positions]
    return embeddings, positional, add(embeddings, positional)


def read(q, keys, values, allowed):
    scores = [sum(a * b for a, b in zip(q, key)) / math.sqrt(len(q)) for key in keys]
    maximum = max(score for score, valid in zip(scores, allowed) if valid)
    numerators = [math.exp(score - maximum) if valid else 0 for score, valid in zip(scores, allowed)]
    weights = [x / sum(numerators) for x in numerators]
    contributions = [[w * x for x in v] for w, v in zip(weights, values)]
    return dict(scores=scores, weights=weights, contributions=contributions,
                context=[sum(v[d] for v in contributions) for d in range(len(values[0]))])


def multihead(parameters, queries, memory, causal=False):
    heads = []
    for head in parameters["heads"]:
        projected = {role: [enc.project(p["values"], x) for x in (queries if role == "Q" else memory)]
                     for role, p in head["projections"].items()}
        allowed = [[not causal or i <= j for i in range(len(memory))] for j in range(len(queries))]
        reads = [read(q, projected["K"], projected["V"], allowed[j]) for j, q in enumerate(projected["Q"])]
        heads.append({**projected, "allowed": allowed, "reads": reads, "contexts": [r["context"] for r in reads]})
    concatenated = [heads[0]["contexts"][j] + heads[1]["contexts"][j] for j in range(len(queries))]
    outputs = [enc.project(parameters["outputProjection"]["values"], z) for z in concatenated]
    return dict(inputs=queries, memory=memory, heads=heads, concatenated=concatenated, outputs=outputs)


def normalize(vectors, parameters):
    results = [enc.norm(x, parameters) for x in vectors]
    return results, [x["output"] for x in results]


def compute():
    e = EXAMPLE["encoder"]
    embeddings, positional, inputs = position_inputs(e["tokens"], e["embeddingTable"], e["positions"])
    attended = multihead(e["attention"], inputs, inputs)
    residual1 = add(inputs, attended["outputs"])
    norm1, hidden = normalize(residual1, e["norm1"])
    ffn = [enc.ffn(x, e["ffn"]) for x in hidden]
    residual2 = add(hidden, [x["output"] for x in ffn])
    norm2, memory = normalize(residual2, e["norm2"])
    source = dict(embeddings=embeddings, positional=positional, inputs=inputs, attended=attended,
                  residual1=residual1, norm1=norm1, hidden=hidden, ffn=ffn, residual2=residual2, norm2=norm2, outputs=memory)
    d = EXAMPLE["decoder"]
    embeddings, positional, inputs = position_inputs(d["tokens"], d["embeddingTable"], d["positions"])
    masked = multihead(d["selfAttention"], inputs, inputs, causal=True)
    residual1 = add(inputs, masked["outputs"])
    norm1, hidden1 = normalize(residual1, d["norm1"])
    cross = multihead(d["crossAttention"], hidden1, memory)
    residual2 = add(hidden1, cross["outputs"])
    norm2, hidden2 = normalize(residual2, d["norm2"])
    ffn = [enc.ffn(x, d["ffn"]) for x in hidden2]
    residual3 = add(hidden2, [x["output"] for x in ffn])
    norm3, outputs = normalize(residual3, d["norm3"])
    logits = [[value + b for value, b in zip(enc.project(EXAMPLE["readout"]["weight"], x), EXAMPLE["readout"]["bias"])]
              for x in outputs]
    probabilities = []
    for values in logits:
        numerators = [math.exp(x - max(values)) for x in values]
        probabilities.append([x / sum(numerators) for x in numerators])
    return dict(source=source, embeddings=embeddings, positional=positional, inputs=inputs, masked=masked,
                residual1=residual1, norm1=norm1, hidden1=hidden1, cross=cross, residual2=residual2,
                norm2=norm2, hidden2=hidden2, ffn=ffn, residual3=residual3, norm3=norm3,
                outputs=outputs, logits=logits, probabilities=probabilities)


def build():
    fixture = {**EXAMPLE, "referenceResults": compute(),
               "sourceSha256": hashlib.sha256(Path(__file__).read_bytes() + ENCODER_REFERENCE.read_bytes()).hexdigest()}
    return "// Generated by reference.py; complete encoder-decoder forward fixture, fixed prefix, no training.\nwindow.ATTENTION_EXAMPLE = " + json.dumps(fixture, indent=2) + ";\n"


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
        assert matches(target.read_text(), build()), "Transformer fixture differs from its executable source"
        print("PASS Transformer fixture and independent Python reference")
    else:
        target.write_text(build())
        print("Generated Transformer fixture")
