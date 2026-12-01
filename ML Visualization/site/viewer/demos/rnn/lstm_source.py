"""Vanilla LSTM teaching reference: no peepholes, projection, loss or training."""
import math
import random

from source import INPUT_DIM, TIME_STEPS, OUTPUT_DIM, SEED, matmul

HIDDEN_DIM = 3
GATE_ORDER = ("f", "i", "g", "o")


def sigmoid(value):
    return 1.0 / (1.0 + math.exp(-value))


class LSTMCell:
    def __init__(self, rng, hidden_dim=HIDDEN_DIM):
        self.hidden_dim = hidden_dim
        # Four distinct column slices, reused together at every time step.
        self.kernel = [[rng.uniform(-0.25, 0.25) for _ in range(4 * hidden_dim)]
                       for _ in range(INPUT_DIM + hidden_dim)]
        self.bias = [0.0] * (4 * hidden_dim)

    def step(self, inputs, previous_hidden, previous_cell):
        h = self.hidden_dim
        joined = [x + h for x, h in zip(inputs, previous_hidden)]
        projected = matmul(joined, self.kernel)
        hidden, memory, gates = [], [], []
        for row, old_cell in zip(projected, previous_cell):
            z = [value + bias for value, bias in zip(row, self.bias)]
            f = [sigmoid(value) for value in z[:h]]
            i = [sigmoid(value) for value in z[h:2 * h]]
            g = [math.tanh(value) for value in z[2 * h:3 * h]]
            o = [sigmoid(value) for value in z[3 * h:]]
            cell = [forget * old + write * candidate
                    for forget, old, write, candidate in zip(f, old_cell, i, g)]
            state = [expose * math.tanh(value) for expose, value in zip(o, cell)]
            hidden.append(state)
            memory.append(cell)
            gates.append(dict(zip(GATE_ORDER, (f, i, g, o))))
        return hidden, memory, gates


class DemoLSTM:
    def __init__(self, hidden_dim=HIDDEN_DIM):
        rng = random.Random(SEED)
        self.hidden_dim = hidden_dim
        self.cell = LSTMCell(rng, hidden_dim)
        self.output_kernel = [[rng.uniform(-0.25, 0.25) for _ in range(OUTPUT_DIM)]
                              for _ in range(hidden_dim)]
        self.output_bias = [0.0] * OUTPUT_DIM

    def forward(self, sequence):
        if not sequence or any(len(row) != TIME_STEPS or
                               any(len(x) != INPUT_DIM for x in row) for row in sequence):
            raise ValueError("Expected a nonempty [batch, time_steps, input_dim] sequence")
        hidden = [[0.0] * self.hidden_dim for _ in sequence]
        memory = [[0.0] * self.hidden_dim for _ in sequence]
        states, cell_states, gates = [hidden], [memory], []
        for position in range(TIME_STEPS):
            inputs = [row[position] for row in sequence]
            hidden, memory, current_gates = self.cell.step(inputs, hidden, memory)
            states.append(hidden)
            cell_states.append(memory)
            gates.append(current_gates)
        projected = matmul(hidden, self.output_kernel)
        output = [[value + bias for value, bias in zip(row, self.output_bias)]
                  for row in projected]
        return {"states": states, "cell_states": cell_states, "gates": gates, "prediction": output}
