"""A separate teaching objective and BPTT reference; the RNN demo stays unchanged."""
import argparse
import copy
import importlib.util
import json
import math
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("rnn_reference", HERE.parent / "rnn" / "source.py")
rnn = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rnn)


def transpose(rows):
    return [list(column) for column in zip(*rows)]


def add(a, b):
    return [[x + y for x, y in zip(row_a, row_b)] for row_a, row_b in zip(a, b)]


def objective(model, sequence, target):
    prediction = model.forward(sequence)["prediction"]
    return 0.5 * sum((p - y) ** 2 for row_p, row_y in zip(prediction, target)
                     for p, y in zip(row_p, row_y))


def backward(model, sequence, target):
    result = model.forward(sequence)
    states, prediction = result["states"], result["prediction"]
    g_prediction = [[p - y for p, y in zip(row_p, row_y)] for row_p, row_y in zip(prediction, target)]
    g_hidden = rnn.matmul(g_prediction, transpose(model.output_kernel))
    steps = []
    for position in reversed(range(rnn.TIME_STEPS)):
        inputs = [sample[position] for sample in sequence]
        joined = [x + h for x, h in zip(inputs, states[position])]
        delta = [[g * (1 - h * h) for g, h in zip(row_g, row_h)]
                 for row_g, row_h in zip(g_hidden, states[position + 1])]
        g_kernel = rnn.matmul(transpose(joined), delta)
        g_bias = [sum(column) for column in zip(*delta)]
        g_joined = rnn.matmul(delta, transpose(model.cell.kernel))
        steps.append(dict(time=position + 1, joined=joined, hidden=states[position + 1],
                          gradHidden=g_hidden, delta=delta, gradKernel=g_kernel, gradBias=g_bias,
                          gradInput=[row[:rnn.INPUT_DIM] for row in g_joined],
                          gradPrevious=[row[rnn.INPUT_DIM:] for row in g_joined]))
        g_hidden = steps[-1]["gradPrevious"]
    g_kernel = [[0.0] * rnn.HIDDEN_DIM for _ in model.cell.kernel]
    for step in steps:
        g_kernel = add(g_kernel, step["gradKernel"])
    return dict(loss=objective(model, sequence, target), prediction=prediction, gradPrediction=g_prediction,
                states=states, steps=steps, gradKernel=g_kernel,
                gradBias=[sum(step["gradBias"][i] for step in steps) for i in range(rnn.HIDDEN_DIM)],
                gradReadout=rnn.matmul(transpose(states[-1]), g_prediction),
                gradReadoutBias=[sum(column) for column in zip(*g_prediction)])


def fixture():
    model = rnn.DemoRNN()
    sequence = [[[0.05 * (time + column + 1) for column in range(rnn.INPUT_DIM)]
                 for time in range(rnn.TIME_STEPS)],
                [[-0.04 * (time + column + 1) for column in range(rnn.INPUT_DIM)]
                 for time in range(rnn.TIME_STEPS)]]
    target = [[0.2 * (column + 1) for column in range(rnn.OUTPUT_DIM)],
              [-0.1 * (column + 1) for column in range(rnn.OUTPUT_DIM)]]
    return model, sequence, target


def verify(model, sequence, target, result):
    before = copy.deepcopy(model.__dict__)
    epsilon = 1e-6
    maximum_error = 0.0
    for parameter, gradient in [(model.cell.kernel, result["gradKernel"]),
                                ([model.cell.bias], [result["gradBias"]]),
                                (model.output_kernel, result["gradReadout"]),
                                ([model.output_bias], [result["gradReadoutBias"]])]:
        for row, grad_row in zip(parameter, gradient):
            for column in range(len(row)):
                original = row[column]
                row[column] = original + epsilon
                plus = objective(model, sequence, target)
                row[column] = original - epsilon
                minus = objective(model, sequence, target)
                row[column] = original
                numerical = (plus - minus) / (2 * epsilon)
                error = abs(numerical - grad_row[column])
                maximum_error = max(maximum_error, error)
                assert error < 1e-8, (numerical, grad_row[column])
    for sample in range(len(sequence)):
        for time in range(rnn.TIME_STEPS):
            for column in range(rnn.INPUT_DIM):
                value = sequence[sample][time][column]
                sequence[sample][time][column] = value + epsilon
                plus = objective(model, sequence, target)
                sequence[sample][time][column] = value - epsilon
                minus = objective(model, sequence, target)
                sequence[sample][time][column] = value
                step = next(item for item in result["steps"] if item["time"] == time + 1)
                assert abs((plus - minus) / (2 * epsilon) - step["gradInput"][sample][column]) < 1e-8
    first_step = result["steps"][-1]
    assert all(value == 0 for row in first_step["gradKernel"][rnn.INPUT_DIM:] for value in row)
    assert model.cell.kernel == before["cell"].kernel
    assert model.output_kernel == before["output_kernel"]
    return maximum_error


def make():
    model, sequence, target = fixture()
    result = backward(model, sequence, target)
    error = verify(model, sequence, target, result)
    return dict(inputDim=rnn.INPUT_DIM, hiddenDim=rnn.HIDDEN_DIM, timeSteps=rnn.TIME_STEPS,
                outputDim=rnn.OUTPUT_DIM, sampleBatch=len(sequence), sequence=sequence, target=target,
                kernel=model.cell.kernel, bias=model.cell.bias, readout=model.output_kernel,
                learningRate=0.1, result=result, finiteDifferenceMaxError=error,
                scalar=dict(x=2.0, weight=0.5, bias=0.1, target=0.2, learningRate=0.1))


def same(actual, expected, key=None):
    if key == "finiteDifferenceMaxError":
        return (isinstance(actual, (int, float)) and not isinstance(actual, bool)
                and isinstance(expected, (int, float)) and not isinstance(expected, bool)
                and math.isfinite(actual) and math.isfinite(expected)
                and 0 <= actual < 1e-8 and 0 <= expected < 1e-8 and abs(actual - expected) < 1e-9)
    if type(actual) is bool or type(expected) is bool:
        return type(actual) is bool and type(expected) is bool and actual == expected
    if isinstance(actual, (int, float)) and isinstance(expected, (int, float)):
        if type(actual) is int and type(expected) is int:
            return actual == expected
        return math.isfinite(actual) and math.isfinite(expected) and math.isclose(actual, expected, rel_tol=1e-12, abs_tol=1e-12)
    if isinstance(actual, list) and isinstance(expected, list):
        return len(actual) == len(expected) and all(same(a, b) for a, b in zip(actual, expected))
    if isinstance(actual, dict) and isinstance(expected, dict):
        return list(actual.keys()) == list(expected.keys()) and all(same(actual[k], expected[k], k) for k in actual)
    return type(actual) is type(expected) and actual == expected


def matches(actual_text, expected_text):
    marker = "window.BACKPROP_EXAMPLE = "
    if not (actual_text.endswith(";\n") and expected_text.endswith(";\n")):
        return False
    if marker not in actual_text or marker not in expected_text:
        return False
    actual_head, actual_body = actual_text.split(marker, 1)
    expected_head, expected_body = expected_text.split(marker, 1)
    return actual_head == expected_head and same(json.loads(actual_body[:-2]), json.loads(expected_body[:-2]))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    content = "// Generated and finite-difference checked by reference.py. Teaching data only.\n"
    content += "window.BACKPROP_EXAMPLE = " + json.dumps(make(), indent=2) + ";\n"
    path = HERE / "example-data.js"
    if args.check:
        assert matches(path.read_text(), content), "Regenerate example-data.js from reference.py"
    else:
        path.write_text(content)
    print("PASS BPTT: every recurrent/readout parameter and input gradient checked by central finite differences")


if __name__ == "__main__":
    main()
