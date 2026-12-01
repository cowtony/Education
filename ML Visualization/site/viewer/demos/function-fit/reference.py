#!/usr/bin/env python3
"""Independent ridge-regression reference for a 1 -> N -> 1 teaching network."""
import argparse
import json
import math
from pathlib import Path

CONFIG = {
    "domain": [-3, 3],
    "sampleCount": 121,
    "evaluationCount": 601,
    "ridge": 0.0001,
    "counts": [2, 3, 4],
    "activations": ["relu", "sigmoid", "hardsigmoid"],
    "targets": ["bump", "trapezoid", "tent", "sine", "quadratic", "wave"],
    "initial": {"count": 4, "activation": "relu", "target": "bump", "x": 1},
    "constructionTargets": ["bump", "trapezoid"],
    "construction": {
        "activation": "relu", "target": "trapezoid", "bias": 0,
        "units": [{"w": 1, "b": 2.5, "v": 1}, {"w": 1, "b": 0.5, "v": -1},
                  {"w": 1, "b": -0.5, "v": -1}, {"w": 1, "b": -2.5, "v": 1}],
    },
}


def activate(kind, x):
    if kind == "relu":
        return max(0, x)
    if kind == "tanh":
        return math.tanh(x)
    if kind == "linear":
        return x
    if kind == "hardsigmoid":
        return max(0, min(1, x / 6 + 0.5))
    if kind != "sigmoid":
        raise ValueError("Unknown activation")
    e = math.exp(-abs(x))
    return e / (1 + e) if x < 0 else 1 / (1 + e)


def target(kind, x):
    return {"bump": lambda: 2 * math.exp(-x * x / 2),
            "trapezoid": lambda: max(0, min(2, 2.5 - abs(x))),
            "tent": lambda: max(0, 2 - abs(x)),
            "sine": lambda: math.sin(x), "quadratic": lambda: x * x / 3 - 1,
            "wave": lambda: math.sin(1.5 * x) + x / 4}[kind]()


def inputs(kind, target_kind, count):
    if kind == "relu" and target_kind in CONFIG["constructionTargets"]:
        return [{"w": u["w"], "b": u["b"]} for u in CONFIG["construction"]["units"][:count]]
    lo, hi = CONFIG["domain"]
    weight = 1 if kind in ("relu", "linear") else 2
    centers = [lo + (hi - lo) * (i / count if kind == "relu" else (i + 0.5) / count)
               for i in range(count)]
    return [{"w": weight, "b": -weight * center} for center in centers]


def solve(kind, target_kind, count):
    units = inputs(kind, target_kind, count)
    lo, hi = CONFIG["domain"]
    rows = [[1] + [activate(kind, u["w"] * x + u["b"]) for u in units]
            for x in (lo + i * (hi - lo) / (CONFIG["sampleCount"] - 1)
                      for i in range(CONFIG["sampleCount"]))]
    labels = [target(target_kind, lo + i * (hi - lo) / (CONFIG["sampleCount"] - 1))
              for i in range(CONFIG["sampleCount"])]
    n = count + 1
    gram = [[math.fsum(row[i] * row[j] for row in rows)
             + (CONFIG["ridge"] if i == j and i > 0 else 0) for j in range(n)] for i in range(n)]
    rhs = [math.fsum(row[i] * y for row, y in zip(rows, labels)) for i in range(n)]
    # Cholesky is independent of the browser's streaming Givens-QR solver.
    lower = [[0.0] * n for _ in range(n)]
    for i in range(n):
        for j in range(i + 1):
            residual = gram[i][j] - math.fsum(lower[i][k] * lower[j][k] for k in range(j))
            lower[i][j] = math.sqrt(residual) if i == j else residual / lower[j][j]
    temporary = [0.0] * n
    for i in range(n):
        temporary[i] = (rhs[i] - math.fsum(lower[i][j] * temporary[j] for j in range(i))) / lower[i][i]
    coefficients = [0.0] * n
    for i in reversed(range(n)):
        coefficients[i] = (temporary[i] - math.fsum(lower[j][i] * coefficients[j]
                                                  for j in range(i + 1, n))) / lower[i][i]
    for unit, v in zip(units, coefficients[1:]):
        unit["v"] = v
    def evaluate(x):
        h = [activate(kind, u["w"] * x + u["b"]) for u in units]
        terms = [u["v"] * value for u, value in zip(units, h)]
        return {"x": x, "h": h, "terms": terms, "prediction": math.fsum([coefficients[0]] + terms),
                "target": target(target_kind, x)}
    points = [evaluate(x) for x in [-3, -1.5, 0, 0.75, 1.5, 3]]
    grid = [evaluate(lo + i * (hi - lo) / (CONFIG["evaluationCount"] - 1))
            for i in range(CONFIG["evaluationCount"])]
    mse = math.fsum((p["prediction"] - p["target"]) ** 2 for p in grid) / len(grid)
    return {"activation": kind, "target": target_kind, "units": units,
            "bias": coefficients[0], "points": points, "mse": mse}


def references():
    return {f"{kind}:{target_kind}:{count}": solve(kind, target_kind, count)
            for kind in CONFIG["activations"] for target_kind in CONFIG["targets"]
            for count in CONFIG["counts"]}


def construction_reference(target_kind):
    model = CONFIG["construction"]
    def evaluate(x):
        h = [activate(model["activation"], u["w"] * x + u["b"]) for u in model["units"]]
        terms = [u["v"] * value for u, value in zip(model["units"], h)]
        return {"x": x, "h": h, "terms": terms, "prediction": math.fsum(terms) + model["bias"],
                "target": target(target_kind, x)}
    return [evaluate(x) for x in [-3, -2, -1, 0, 1, 2, 3]]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--export", action="store_true")
    args = parser.parse_args()
    payload = {"config": CONFIG, "reference": references(),
               "constructionReference": construction_reference(CONFIG["initial"]["target"]),
               "exactConstructionReference": construction_reference("trapezoid")}
    if args.export:
        Path(__file__).with_name("example-data.js").write_text(
            "// Generated by reference.py --export; not a trained model or checkpoint.\n"
            + "window.FUNCTION_FIT_EXAMPLE = " + json.dumps(payload, indent=2) + ";\n")
    else:
        print(json.dumps(payload))
