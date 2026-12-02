"""Check direction, layer, parameter and terminal-context semantics numerically."""
import copy
import itertools
import math
import unittest

from source import DemoRNN, HIDDEN_DIM as H, INPUT_DIM as D, TIME_STEPS as T
from lstm_source import DemoLSTM
from network_source import DemoNetwork
from example_inputs import embed
from build_diagram import make_network


def independent_step(cell, u, h, c):
    outputs, memories = [], []
    for row in range(len(u)):
        z = []
        for col in range(len(cell.bias)):
            value = sum(u[row][index] * cell.kernel[index][col] for index in range(cell.input_dim))
            value += sum(h[row][index] * cell.kernel[cell.input_dim + index][col] for index in range(H))
            z.append(value + cell.bias[col])
        if not cell.lstm:
            outputs.append([math.tanh(value) for value in z])
        else:
            f, i, g, o = (z[j * H:(j + 1) * H] for j in range(4))
            sig = lambda value: 1 / (1 + math.exp(-value))
            next_c = [sig(f[j]) * c[row][j] + sig(i[j]) * math.tanh(g[j]) for j in range(H)]
            memories.append(next_c)
            outputs.append([sig(o[j]) * math.tanh(next_c[j]) for j in range(H)])
    return outputs, memories if cell.lstm else None


class NetworkContract(unittest.TestCase):
    def assert_rows_close(self, a, b):
        for x, y in zip(a, b):
            self.assertEqual(len(x), len(y))
            for value, expected in zip(x, y):
                self.assertAlmostEqual(value, expected, places=13)

    def test_original_single_layer_cases_are_unchanged(self):
        for lstm, reference in ((False, DemoRNN()), (True, DemoLSTM(hidden_dim=H))):
            model = DemoNetwork(lstm=lstm)
            self.assertEqual(model.layers[0]['forward'].kernel, reference.cell.kernel)
            self.assertEqual(model.forward(embed())['prediction'], reference.forward(embed())['prediction'])

    def test_all_eight_configurations(self):
        for lstm, bidirectional, stacked in itertools.product((False, True), repeat=3):
            with self.subTest(lstm=lstm, bidirectional=bidirectional, stacked=stacked):
                model = DemoNetwork(lstm, bidirectional, 2 if stacked else 1)
                cells = [cell for layer in model.layers for cell in layer.values()]
                self.assertEqual(len(set(id(cell.kernel) for cell in cells)), len(cells))
                self.assertEqual(len(set(id(cell.bias) for cell in cells)), len(cells))
                before = copy.deepcopy([(cell.kernel, cell.bias) for cell in cells])
                sequence = embed()
                result = model.forward(sequence)
                for layer_index, trace in enumerate(result['layers']):
                    input_dim = D if layer_index == 0 else H * len(model.directions)
                    self.assertTrue(all(len(x) == input_dim for row in trace['input'] for x in row))
                    if layer_index:
                        self.assertEqual(trace['input'], result['layers'][layer_index - 1]['output'])
                    for direction, cell in model.layers[layer_index].items():
                        previous_h = [[0.] * H for _ in sequence]
                        previous_c = [[0.] * H for _ in sequence] if lstm else None
                        times = range(T) if direction == 'forward' else reversed(range(T))
                        for time in times:
                            u = [row[time] for row in trace['input']]
                            previous_h, previous_c = independent_step(cell, u, previous_h, previous_c)
                            self.assert_rows_close(trace['hidden'][direction][time], previous_h)
                            if lstm:
                                self.assert_rows_close(trace['memory'][direction][time], previous_c)
                        self.assert_rows_close(trace['finals'][direction], previous_h)
                    for row in range(len(sequence)):
                        for time in range(T):
                            expected = sum((trace['hidden'][direction][time][row] for direction in model.directions), [])
                            self.assertEqual(trace['output'][row][time], expected)
                for row in range(len(sequence)):
                    last = result['layers'][-1]['hidden']
                    expected = last['forward'][-1][row] + (last['reverse'][0][row] if bidirectional else [])
                    self.assertEqual(result['readout'][row], expected)
                    if bidirectional:
                        self.assertNotEqual(result['readout'][row], last['forward'][-1][row] + last['reverse'][-1][row])
                    self.assertEqual(model.forward([sequence[row]])['prediction'][0], result['prediction'][row])
                self.assertEqual(before, [(cell.kernel, cell.bias) for cell in cells])

    def test_reverse_reads_future_without_mixing_directions(self):
        for lstm in (False, True):
            model = DemoNetwork(lstm, True)
            original = model.forward(embed())['layers'][0]['hidden']
            changed = embed()
            changed[0][-1][0] += 2
            after = model.forward(changed)['layers'][0]['hidden']
            self.assertEqual(original['forward'][0], after['forward'][0])
            self.assertNotEqual(original['reverse'][0][0], after['reverse'][0][0])
            self.assertEqual(original['reverse'][0][1], after['reverse'][0][1])

    def test_source_backed_metadata(self):
        for lstm, bidirectional, stacked in itertools.product((False, True), repeat=3):
            if not bidirectional and not stacked:
                continue
            model = make_network(lstm, bidirectional, stacked)
            source = DemoNetwork(lstm, bidirectional, 2 if stacked else 1)
            stack = model['groups'][0]['recurrentStack']
            parameters = {node['id']: node for node in model['parameters']}
            for layer in stack['layers']:
                for bank in layer['directions']:
                    cell = source.layers[layer['index'] - 1][bank['direction']]
                    self.assertEqual(parameters[bank['parameter']]['tensors'][0]['shape'], [len(cell.kernel), len(cell.kernel[0])])
                    self.assertEqual(bank['finalTime'], T if bank['direction'] == 'forward' else 1)
            self.assertEqual(stack['readout']['width'], len(source.output_kernel))
            self.assertEqual(model['groups'][1]['children'][0]['tensors'][0]['shape'], [2, len(source.output_kernel)])


if __name__ == '__main__':
    unittest.main()
