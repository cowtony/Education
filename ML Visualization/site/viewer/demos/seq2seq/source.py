"""Untrained LSTM encoder-decoder; the diagram illustrates structure, not translations."""
import argparse
import json
import math
from pathlib import Path
import random

INPUT_DIM = 4
HIDDEN_DIM = 8
SOURCE = ['the', 'cat', 'sleeps']
VOCAB = ['<BOS>', 'le', 'chat', 'dort', '<EOS>']
TARGET = ['le', 'chat', 'dort', '<EOS>']


def sigmoid(x):
    return 1 / (1 + math.exp(-x))


class LSTM:
    def __init__(self, rng):
        self.w = [[rng.uniform(-.2, .2) for _ in range(4 * HIDDEN_DIM)]
                  for _ in range(INPUT_DIM + HIDDEN_DIM)]
        self.b = [0.] * (4 * HIDDEN_DIM)

    def step(self, x, state):
        h, c = state
        joined = x + h
        z = [sum(joined[i] * self.w[i][j] for i in range(len(joined))) + self.b[j]
             for j in range(4 * HIDDEN_DIM)]
        f, i, g, o = [z[k * HIDDEN_DIM:(k + 1) * HIDDEN_DIM] for k in range(4)]
        next_c = [sigmoid(a) * old + sigmoid(b) * math.tanh(v) for a, b, v, old in zip(f, i, g, c)]
        return ([sigmoid(a) * math.tanh(v) for a, v in zip(o, next_c)], next_c)


class Seq2Seq:
    def __init__(self):
        rng = random.Random(23)
        self.source_embeddings = {word: [rng.uniform(-.3, .3) for _ in range(INPUT_DIM)] for word in SOURCE}
        self.target_embeddings = {word: [rng.uniform(-.3, .3) for _ in range(INPUT_DIM)] for word in VOCAB}
        self.encoder, self.decoder = LSTM(rng), LSTM(rng)
        self.output_w = [[rng.uniform(-.2, .2) for _ in VOCAB] for _ in range(HIDDEN_DIM)]
        self.output_b = [0.] * len(VOCAB)

    def encode(self, tokens):
        state = ([0.] * HIDDEN_DIM, [0.] * HIDDEN_DIM)
        states = []
        for word in tokens:
            state = self.encoder.step(self.source_embeddings[word], state)
            states.append(state)
        return states

    def decode_step(self, word, state):
        state = self.decoder.step(self.target_embeddings[word], state)
        logits = [sum(state[0][i] * self.output_w[i][j] for i in range(HIDDEN_DIM)) + self.output_b[j]
                  for j in range(len(VOCAB))]
        weights = [math.exp(z - max(logits)) for z in logits]
        return state, [w / sum(weights) for w in weights]

    def forward(self, tokens=SOURCE, targets=TARGET, generation=False, max_steps=4):
        encoded = self.encode(tokens)
        state = encoded[-1]
        initial = [list(row) for row in state]
        word, steps = '<BOS>', []
        for time in range(max_steps if generation else len(targets)):
            state, probabilities = self.decode_step(word, state)
            predicted = VOCAB[max(range(len(VOCAB)), key=probabilities.__getitem__)]
            steps.append(dict(input=word, state=state, probabilities=probabilities, predicted=predicted))
            if generation and predicted == '<EOS>':
                break
            word = predicted if generation else targets[time]
        return dict(encoder=encoded, decoder_initial=initial, decoder=steps)


def fixture():
    return dict(inputDim=INPUT_DIM, hiddenDim=HIDDEN_DIM, batchSize=1,
                source=SOURCE, targets=TARGET, vocabulary=VOCAB,
                gateOrder=['f', 'i', 'g', 'o'], generationSteps=4)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    output = '// Generated from the local untrained Seq2Seq reference.\nwindow.SEQ2SEQ_EXAMPLE = ' + json.dumps(fixture(), indent=2) + ';\n'
    target = Path(__file__).with_name('example-data.js')
    if args.check:
        assert target.read_text() == output
    else:
        target.write_text(output)
