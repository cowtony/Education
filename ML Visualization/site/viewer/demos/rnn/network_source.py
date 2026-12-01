"""Untrained stacked/bidirectional RNN reference with explicit time alignment."""
import math
import random

from source import INPUT_DIM, HIDDEN_DIM, TIME_STEPS, OUTPUT_DIM, SEED, matmul
from lstm_source import GATE_ORDER, sigmoid

STACKED_LAYERS = 2
DIRECTION_ORDER = ("forward", "reverse")


class DirectionCell:
    def __init__(self, input_dim, hidden_dim, lstm, rng):
        self.input_dim, self.hidden_dim, self.lstm = input_dim, hidden_dim, lstm
        width = hidden_dim * (len(GATE_ORDER) if lstm else 1)
        self.kernel = [[rng.uniform(-0.25, 0.25) for _ in range(width)]
                       for _ in range(input_dim + hidden_dim)]
        self.bias = [0.0] * width

    def step(self, inputs, previous_h, previous_c):
        joined = [u + h for u, h in zip(inputs, previous_h)]
        projected = matmul(joined, self.kernel)
        z = [[value + bias for value, bias in zip(row, self.bias)] for row in projected]
        if not self.lstm:
            return [[math.tanh(value) for value in row] for row in z], None
        h, hidden, memory = self.hidden_dim, [], []
        for row, old in zip(z, previous_c):
            f = [sigmoid(value) for value in row[:h]]
            i = [sigmoid(value) for value in row[h:2 * h]]
            g = [math.tanh(value) for value in row[2 * h:3 * h]]
            o = [sigmoid(value) for value in row[3 * h:]]
            c = [forget * previous + write * candidate
                 for forget, previous, write, candidate in zip(f, old, i, g)]
            memory.append(c)
            hidden.append([expose * math.tanh(value) for expose, value in zip(o, c)])
        return hidden, memory


class DemoNetwork:
    def __init__(self, lstm=False, bidirectional=False, layers=1):
        if layers not in (1, STACKED_LAYERS):
            raise ValueError("This teaching reference supports one or two layers")
        self.lstm = lstm
        self.directions = DIRECTION_ORDER if bidirectional else DIRECTION_ORDER[:1]
        rng, self.layers = random.Random(SEED), []
        for index in range(layers):
            width = INPUT_DIM if index == 0 else HIDDEN_DIM * len(self.directions)
            self.layers.append({direction: DirectionCell(width, HIDDEN_DIM, lstm, rng)
                                for direction in self.directions})
        self.output_kernel = [[rng.uniform(-0.25, 0.25) for _ in range(OUTPUT_DIM)]
                              for _ in range(HIDDEN_DIM * len(self.directions))]
        self.output_bias = [0.0] * OUTPUT_DIM

    def forward(self, sequence):
        if not sequence or any(len(row) != TIME_STEPS or
                               any(len(x) != INPUT_DIM for x in row) for row in sequence):
            raise ValueError("Expected a nonempty [batch, time_steps, input_dim] sequence")
        layer_input, traces = sequence, []
        for layer in self.layers:
            outputs, memories, finals = {}, {}, {}
            for direction, cell in layer.items():
                hidden = [[0.0] * HIDDEN_DIM for _ in sequence]
                memory = [[0.0] * HIDDEN_DIM for _ in sequence] if self.lstm else None
                visits = range(TIME_STEPS) if direction == "forward" else reversed(range(TIME_STEPS))
                states, cell_states = [None] * TIME_STEPS, [None] * TIME_STEPS
                for time in visits:
                    inputs = [row[time] for row in layer_input]
                    hidden, memory = cell.step(inputs, hidden, memory)
                    # Store by original token position, not traversal order.
                    states[time], cell_states[time] = hidden, memory
                outputs[direction], memories[direction], finals[direction] = states, cell_states, hidden
            next_input = [[sum((outputs[direction][time][row] for direction in self.directions), [])
                           for time in range(TIME_STEPS)] for row in range(len(sequence))]
            traces.append({"input": layer_input, "hidden": outputs, "memory": memories,
                           "output": next_input, "finals": finals})
            layer_input = next_input
        # Reverse's final state is at token 1, not at the final token position.
        readout = [sum((traces[-1]["finals"][direction][row] for direction in self.directions), [])
                   for row in range(len(sequence))]
        projected = matmul(readout, self.output_kernel)
        prediction = [[value + bias for value, bias in zip(row, self.output_bias)] for row in projected]
        return {"layers": traces, "readout": readout, "prediction": prediction}
