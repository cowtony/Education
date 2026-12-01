"""Small executable RNN reference for learning, not a production model."""
import math
import random

INPUT_DIM = 4
HIDDEN_DIM = 8
TIME_STEPS = 3
OUTPUT_DIM = 2
SEED = 17


def matmul(rows, kernel):
    """Mathematical kernel orientation is [input, output]."""
    width = len(kernel[0])
    return [[sum(value * kernel[index][column] for index, value in enumerate(row))
             for column in range(width)] for row in rows]


class RecurrentCell:
    def __init__(self, rng):
        self.kernel = [[rng.uniform(-0.25, 0.25) for _ in range(HIDDEN_DIM)]
                       for _ in range(INPUT_DIM + HIDDEN_DIM)]
        self.bias = [0.0] * HIDDEN_DIM

    def step(self, inputs, previous):
        # W's first INPUT_DIM rows are W_x; the remaining rows are W_h.
        joined = [x + h for x, h in zip(inputs, previous)]
        projected = matmul(joined, self.kernel)
        preactivation = [[value + bias for value, bias in zip(row, self.bias)]
                         for row in projected]
        return [[math.tanh(value) for value in row] for row in preactivation]


class DemoRNN:
    def __init__(self, time_steps=TIME_STEPS):
        if not isinstance(time_steps, int) or isinstance(time_steps, bool) or time_steps < 1:
            raise ValueError("Expected a positive number of time steps")
        self.time_steps = time_steps
        rng = random.Random(SEED)
        self.cell = RecurrentCell(rng)
        self.output_kernel = [[rng.uniform(-0.25, 0.25) for _ in range(OUTPUT_DIM)]
                              for _ in range(HIDDEN_DIM)]
        self.output_bias = [0.0] * OUTPUT_DIM

    def forward(self, sequence):
        if not sequence or any(len(row) != self.time_steps or
                               any(len(x) != INPUT_DIM for x in row) for row in sequence):
            raise ValueError("Expected a nonempty [batch, time_steps, input_dim] sequence")
        hidden = [[0.0] * HIDDEN_DIM for _ in sequence]
        states = [hidden]
        for position in range(self.time_steps):
            inputs = [row[position] for row in sequence]
            hidden = self.cell.step(inputs, hidden)
            states.append(hidden)
        projected = matmul(hidden, self.output_kernel)
        output = [[value + bias for value, bias in zip(row, self.output_bias)]
                  for row in projected]
        return {"states": states, "prediction": output}
