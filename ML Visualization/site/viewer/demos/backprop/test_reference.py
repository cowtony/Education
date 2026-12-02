"""Independently check shared-parameter BPTT with temporarily untied weights."""
import copy
import importlib.util
import math
from pathlib import Path
import unittest


HERE = Path(__file__).resolve().parent
SPEC = importlib.util.spec_from_file_location("backprop_reference", HERE / "reference.py")
reference = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(reference)
rnn = reference.rnn
EPSILON = 1e-6


def parameters(model):
    return (model.cell.kernel, model.cell.bias, model.output_kernel, model.output_bias)


def independent_loss(model, sequence, target, kernels, biases, start=0, hidden=None):
    """Each time step owns an independent W_t/b_t; only final h_T has a loss."""
    if hidden is None:
        hidden = [[0.0] * rnn.HIDDEN_DIM for _ in sequence]
    for time in range(start, rnn.TIME_STEPS):
        next_hidden = []
        for sample, previous in zip(sequence, hidden):
            joined = sample[time] + previous
            next_hidden.append([
                math.tanh(sum(joined[row] * kernels[time][row][column]
                              for row in range(rnn.INPUT_DIM + rnn.HIDDEN_DIM))
                          + biases[time][column])
                for column in range(rnn.HIDDEN_DIM)
            ])
        hidden = next_hidden
    loss = 0.0
    for final_hidden, labels in zip(hidden, target):
        for column in range(rnn.OUTPUT_DIM):
            prediction = (sum(final_hidden[row] * model.output_kernel[row][column]
                              for row in range(rnn.HIDDEN_DIM)) + model.output_bias[column])
            loss += 0.5 * (prediction - labels[column]) ** 2
    return loss


def finite_difference(values, index, loss):
    original = values[index]
    try:
        values[index] = original + EPSILON
        plus = loss()
        values[index] = original - EPSILON
        minus = loss()
        return (plus - minus) / (2 * EPSILON)
    finally:
        values[index] = original


def add_nested(a, b):
    if isinstance(a, list):
        return [add_nested(x, y) for x, y in zip(a, b)]
    return a + b


class BackpropReferenceTest(unittest.TestCase):
    def setUp(self):
        self.model, self.sequence, self.target = reference.fixture()
        self.result = reference.backward(self.model, self.sequence, self.target)

    def close_nested(self, actual, expected, tolerance=1e-12):
        if isinstance(expected, list):
            self.assertEqual(len(actual), len(expected))
            for value, wanted in zip(actual, expected):
                self.close_nested(value, wanted, tolerance)
        else:
            self.assertAlmostEqual(actual, expected, delta=tolerance)

    def check_untied_contributions(self, model, sequence, target):
        result = reference.backward(model, sequence, target)
        kernels = [copy.deepcopy(model.cell.kernel) for _ in range(rnn.TIME_STEPS)]
        biases = [copy.deepcopy(model.cell.bias) for _ in range(rnn.TIME_STEPS)]
        before = copy.deepcopy((kernels, biases))
        loss = lambda: independent_loss(model, sequence, target, kernels, biases)
        self.assertAlmostEqual(loss(), result["loss"], delta=1e-14)
        self.assertEqual([step["time"] for step in result["steps"]], [3, 2, 1])
        for step in result["steps"]:
            time = step["time"] - 1
            for row, values in enumerate(kernels[time]):
                for column in range(rnn.HIDDEN_DIM):
                    numerical = finite_difference(values, column, loss)
                    self.assertAlmostEqual(numerical, step["gradKernel"][row][column], delta=1e-8,
                                           msg=f"W use {time + 1}, entry [{row},{column}]")
            for column in range(rnn.HIDDEN_DIM):
                numerical = finite_difference(biases[time], column, loss)
                self.assertAlmostEqual(numerical, step["gradBias"][column], delta=1e-8,
                                       msg=f"b use {time + 1}, entry [{column}]")
        self.assertEqual((kernels, biases), before)
        self.close_nested(result["gradKernel"], [
            [sum(step["gradKernel"][row][column] for step in result["steps"])
             for column in range(rnn.HIDDEN_DIM)]
            for row in range(rnn.INPUT_DIM + rnn.HIDDEN_DIM)
        ])
        self.close_nested(result["gradBias"], [
            sum(step["gradBias"][column] for step in result["steps"])
            for column in range(rnn.HIDDEN_DIM)
        ])

    def test_every_untied_kernel_and_bias_contribution(self):
        self.check_untied_contributions(self.model, self.sequence, self.target)
        # Nonzero biases and a different batch prevent relying on the published fixture's zeros.
        self.model.cell.bias[:] = [0.025 * (column - 3) for column in range(rnn.HIDDEN_DIM)]
        self.model.output_bias[:] = [0.12, -0.07]
        sequence = copy.deepcopy(self.sequence)
        sequence.append([[0.09 * (time - column) for column in range(rnn.INPUT_DIM)]
                         for time in range(rnn.TIME_STEPS)])
        self.check_untied_contributions(self.model, sequence, self.target + [[-0.3, 0.25]])

    def test_total_shared_parameters_and_inputs_by_finite_difference(self):
        before = copy.deepcopy((parameters(self.model), self.sequence, self.target))
        error = reference.verify(self.model, self.sequence, self.target, self.result)
        self.assertLess(error, 1e-8)
        self.assertEqual((parameters(self.model), self.sequence, self.target), before)

    def test_hidden_gradients_include_only_the_terminal_loss(self):
        kernels = [copy.deepcopy(self.model.cell.kernel) for _ in range(rnn.TIME_STEPS)]
        biases = [copy.deepcopy(self.model.cell.bias) for _ in range(rnn.TIME_STEPS)]
        by_time = {step["time"]: step for step in self.result["steps"]}
        for time in range(rnn.TIME_STEPS + 1):
            hidden = copy.deepcopy(self.result["states"][time])
            expected = (by_time[1]["gradPrevious"] if time == 0 else by_time[time]["gradHidden"])
            loss = lambda: independent_loss(self.model, self.sequence, self.target,
                                            kernels, biases, start=time, hidden=hidden)
            for sample, row in enumerate(hidden):
                for column in range(rnn.HIDDEN_DIM):
                    self.assertAlmostEqual(finite_difference(row, column, loss),
                                           expected[sample][column], delta=1e-8)
        for time in range(1, rnn.TIME_STEPS):
            self.close_nested(by_time[time]["gradHidden"], by_time[time + 1]["gradPrevious"])
        first = by_time[1]
        self.assertTrue(any(abs(value) > 1e-8 for row in first["gradInput"] for value in row),
                        "Final-only loss must still reach x_1 through recurrent state edges")
        self.assertTrue(all(value == 0 for row in first["gradKernel"][rnn.INPUT_DIM:] for value in row),
                        "h_0 is zero, so the first W_h use contributes zero without blocking BPTT")
        self.assertTrue(any(abs(value) > 1e-8 for value in first["gradBias"]))

    def test_half_sum_loss_and_batch_reduction(self):
        expected_loss = 0.5 * sum((prediction - target) ** 2
                                  for row_p, row_y in zip(self.result["prediction"], self.target)
                                  for prediction, target in zip(row_p, row_y))
        self.assertEqual(self.result["loss"], expected_loss)
        samples = [reference.backward(self.model, [sequence], [target])
                   for sequence, target in zip(self.sequence, self.target)]
        for name in ["loss", "gradKernel", "gradBias", "gradReadout", "gradReadoutBias"]:
            self.close_nested(self.result[name], add_nested(samples[0][name], samples[1][name]))
        for position, step in enumerate(self.result["steps"]):
            for name in ["gradKernel", "gradBias"]:
                self.close_nested(step[name], add_nested(samples[0]["steps"][position][name],
                                                        samples[1]["steps"][position][name]))
            for sample, single in enumerate(samples):
                for name in ["joined", "hidden", "gradHidden", "delta", "gradInput", "gradPrevious"]:
                    self.close_nested(step[name][sample], single["steps"][position][name][0])
        duplicate = reference.backward(self.model, self.sequence * 2, self.target * 2)
        for name in ["loss", "gradKernel", "gradBias", "gradReadout", "gradReadoutBias"]:
            self.close_nested(duplicate[name], add_nested(self.result[name], self.result[name]))

    def test_bias_broadcast_and_local_chain_rule(self):
        for step in self.result["steps"]:
            self.close_nested(step["delta"], [
                [gradient * (1 - hidden * hidden) for gradient, hidden in zip(row_g, row_h)]
                for row_g, row_h in zip(step["gradHidden"], step["hidden"])
            ])
            self.close_nested(step["gradBias"], [sum(row[column] for row in step["delta"])
                                                for column in range(rnn.HIDDEN_DIM)])
        self.close_nested(self.result["gradReadoutBias"], [
            sum(row[column] for row in self.result["gradPrediction"])
            for column in range(rnn.OUTPUT_DIM)
        ])

    def test_no_implicit_update_or_forward_mutation(self):
        parameter_objects = parameters(self.model)
        before = copy.deepcopy((parameter_objects, self.sequence, self.target))
        cell = self.model.cell
        first = self.model.forward(self.sequence)
        again = reference.backward(self.model, self.sequence, self.target)
        self.assertEqual(first["prediction"], again["prediction"])
        self.assertEqual(again, self.result)
        self.assertIs(self.model.cell, cell)
        for actual, original in zip(parameters(self.model), parameter_objects):
            self.assertIs(actual, original)
        self.assertEqual((parameters(self.model), self.sequence, self.target), before)

    def test_exact_target_stops_all_gradients(self):
        result = reference.backward(self.model, self.sequence, self.result["prediction"])
        def zeros(value):
            return all(zeros(item) for item in value) if isinstance(value, list) else value == 0
        for name in ["loss", "gradPrediction", "gradKernel", "gradBias", "gradReadout", "gradReadoutBias"]:
            self.assertTrue(zeros(result[name]), name)
        for step in result["steps"]:
            for name in ["gradHidden", "delta", "gradKernel", "gradBias", "gradInput", "gradPrevious"]:
                self.assertTrue(zeros(step[name]), name)


if __name__ == "__main__":
    unittest.main(verbosity=2)
