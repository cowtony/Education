"""Numerical contracts for the local, untrained vanilla LSTM illustration."""
import copy
import math
import random
import unittest

import example_inputs
import lstm_source as source
from build_diagram import make_lstm


class LSTMContract(unittest.TestCase):
    def test_packed_affine_matches_four_independent_projections(self):
        cell = source.LSTMCell(random.Random(13))
        cell.bias = [0.01 * index for index in range(4 * source.HIDDEN_DIM)]
        d, h = source.INPUT_DIM, source.HIDDEN_DIM
        self.assertEqual((d, h), (4, 3))
        inputs = [[0.2 + index * 0.1 for index in range(d)], [-0.3] * d]
        previous_h, previous_c = [[0.1] * h, [-0.2] * h], [[0.4] * h, [0.6] * h]
        new_h, new_c, gates = cell.step(inputs, previous_h, previous_c)
        for row in range(2):
            expected = {}
            for gate_index, gate in enumerate(source.GATE_ORDER):
                values = []
                for column in range(h):
                    col = gate_index * h + column
                    z = sum(inputs[row][index] * cell.kernel[index][col] for index in range(d))
                    z += sum(previous_h[row][index] * cell.kernel[d + index][col] for index in range(h))
                    z += cell.bias[col]
                    values.append(math.tanh(z) if gate == "g" else 1 / (1 + math.exp(-z)))
                expected[gate] = values
                for actual, value in zip(gates[row][gate], values):
                    self.assertAlmostEqual(actual, value, places=13)
            memory = [expected["f"][col] * previous_c[row][col] + expected["i"][col] * expected["g"][col]
                      for col in range(h)]
            hidden = [expected["o"][col] * math.tanh(memory[col]) for col in range(h)]
            for actual, value in zip(new_c[row], memory):
                self.assertAlmostEqual(actual, value, places=13)
            for actual, value in zip(new_h[row], hidden):
                self.assertAlmostEqual(actual, value, places=13)

    def test_memory_is_separate_from_concat_and_output_gate(self):
        cell = source.LSTMCell(random.Random(13))
        h, d = source.HIDDEN_DIM, source.INPUT_DIM
        cell.kernel = [[0.0] * (4 * h) for _ in range(d + h)]
        initial = [[2.0] * h]
        hidden, memory, gates = cell.step([[0.0] * d], [[0.0] * h], initial)
        self.assertEqual(memory, [[1.0] * h])
        self.assertEqual(hidden, [[0.5 * math.tanh(1)] * h])
        self.assertEqual(gates[0]["g"], [0.0] * h)
        cell.bias[3 * h:] = [-4.0] * h
        changed_h, unchanged_c, _ = cell.step([[0.0] * d], [[0.0] * h], initial)
        self.assertEqual(memory, unchanged_c)
        self.assertNotEqual(hidden, changed_h)

    def test_batch_independence_shared_identity_and_readout(self):
        model = source.DemoLSTM()
        parameters = copy.deepcopy((model.cell.kernel, model.cell.bias, model.output_kernel, model.output_bias))
        identity = id(model.cell.kernel)
        sequence = example_inputs.embed()
        result = model.forward(sequence)
        self.assertEqual(len(result["states"]), source.TIME_STEPS + 1)
        self.assertEqual(len(result["cell_states"]), source.TIME_STEPS + 1)
        self.assertEqual(result["states"][0], [[0.0] * source.HIDDEN_DIM] * len(sequence))
        for index, sentence in enumerate(sequence):
            single = model.forward([sentence])
            self.assertEqual(single["prediction"][0], result["prediction"][index])
            for step in range(source.TIME_STEPS + 1):
                self.assertEqual(single["states"][step][0], result["states"][step][index])
                self.assertEqual(single["cell_states"][step][0], result["cell_states"][step][index])
        last = result["states"][-1]
        expected = source.matmul(last, model.output_kernel)
        self.assertEqual(result["prediction"], expected)  # Zero readout bias in this reference.
        self.assertEqual(identity, id(model.cell.kernel))
        self.assertEqual(parameters, (model.cell.kernel, model.cell.bias, model.output_kernel, model.output_bias))

    def test_diagram_contract(self):
        model = make_lstm()
        cell = model["groups"][0]
        d, h = source.INPUT_DIM, source.HIDDEN_DIM
        self.assertEqual(cell["recurrentCell"]["gateOrder"], list(source.GATE_ORDER))
        self.assertEqual([tensor["shape"] for tensor in cell["tensors"]], [[2, d + h], [d + h, 4 * h], [1, 4 * h], [2, 4 * h]])
        self.assertEqual(model["parameters"][0]["tensors"][0]["shape"], [d + h, 4 * h])
        self.assertEqual(cell["recurrentCell"]["hiddenDim"], 3)
        self.assertEqual(model["groups"][1]["children"][0]["tensors"][0]["shape"], [2, h])
        self.assertEqual(model["parameters"][1]["tensors"][0]["shape"], [h, source.OUTPUT_DIM])
        self.assertIn("not c_3", dict(cell["facts"])["Readout"])
        self.assertEqual(cell["recurrentCell"]["tokenSequences"], example_inputs.TOKEN_SEQUENCES)
        self.assertEqual(cell["recurrentCell"]["tokenEmbeddings"], example_inputs.TOKEN_VECTORS)
        self.assertEqual(model["training"], [])


if __name__ == "__main__":
    unittest.main()
