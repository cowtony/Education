"""Two pre-tokenized sentences and hand-authored word vectors for the RNN lesson.

These fixed vectors illustrate lookup, not trained embeddings or a tokenizer.
The full Simple RNN lesson uses five words; focused variants retain three.
source.py accepts numeric batches with an explicitly chosen time_steps.
"""
TOKEN_SEQUENCES = [["the", "cat", "sat"], ["a", "dog", "ran"]]
SIMPLE_TOKEN_SEQUENCES = [
    ["the", "cat", "sat", "on", "grass"],
    ["a", "dog", "ran", "back", "home"],
]
TOKEN_VECTORS = {
    "the": [0.10, 0.20, -0.10, 0.05],
    "cat": [0.30, -0.15, 0.20, 0.10],
    "sat": [-0.20, 0.25, 0.15, -0.05],
    "a": [-0.05, 0.15, 0.10, 0.20],
    "dog": [0.25, 0.10, -0.20, 0.15],
    "ran": [0.05, -0.10, 0.30, 0.20],
    "on": [0.15, -0.05, 0.10, -0.20],
    "grass": [-0.10, 0.30, 0.05, 0.15],
    "back": [0.20, -0.10, -0.05, 0.10],
    "home": [0.10, 0.05, 0.25, -0.15],
}


def embed(sentences=TOKEN_SEQUENCES):
    return [[list(TOKEN_VECTORS[word]) for word in sentence] for sentence in sentences]
