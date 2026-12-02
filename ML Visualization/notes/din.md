# DIN: Candidate-Conditioned Interests

[Open lesson](https://cowtony.github.io/Education/ml-visualization/viewer/demos/din/index.html)

![DIN overview](../site/previews/din.png)

Place DIN after Attention and before Self-Attention: it is a recommendation
application of query-dependent retrieval, not another Transformer sublayer.
This synthetic example does not reproduce the paper's complete model.

## Contract

`demos/din/reference.py` declares six item IDs, one E [6,2], four history
lookups H [2,4], and two candidate lookups q [2,1]. Switching candidates
leaves the history, embedding table and both MLP parameter sets unchanged.
The deliberately hand-set, untrained embeddings do not establish learned
item meanings. Browser results are checked against an independent Python
forward pass; all displayed numeric values are derived from those parameters.

The shared local activation unit takes `[q; h_i; q-h_i; q*h_i]` [8,1],
then applies a small 8 -> 2 -> 1 MLP with PReLU slope 0.1 and linear output.
This common interaction concatenation is drawn from the author's example,
not presented as the paper's exact feature recipe or capacity. All four
uses share one W1/b1/W2/b2; inspect a use without drawing four parameter copies.

DIN's paper §4.3 explicitly abandons weight Softmax. Here `u(q) = H a`
uses the unnormalized weights; they are not probabilities and can in general
be negative. The fixture happens to produce positive weights with sums other
than one. The author's linked implementation uses a normalized variant:
disclose that difference rather than claiming this toy matches that code.
Neither weight Softmax nor sqrt-d scaling is silently inserted.

The separate CTR head takes `[u(q); q]` [4,1], followed by a 4 -> 3 -> 1
ReLU MLP and a final Sigmoid. This probability is an untrained toy output,
not a measured CTR. User/context features, category embeddings, Dice,
regularization, batch/padding, labels and loss are outside this lesson.

## Decisions Worth Reusing

- Draw actual history-value fan-out: H enters both the scorer and the
  weighted sum. The scorer produces weights; it does not replace the values.
- Keep the candidate local and show its direct bypass into the prediction
  concat. It also affects that concat through the pooled interest vector.
- Show all four weights, item names and contributions. Candidate switching
  recomputes values; it does not train parameters or exclude other history.
- Give the shared embedding lookup and matching MLP one identity each.
  MLP matrix details expand inside the original block; other modules stay open.
- Keep numeric multiplication shapes consistent with column vectors;
  show biases, actual PReLU and a separate head's ReLU/Sigmoid.
- Label interest weights separately from click probability, including in
  accessibility text and SVG exports. Do not add positional encoding,
  independent W_Q/K/V, causal attention or a recurrent state to DIN.

## Verification

`test-din.cjs` checks independent Python results, candidate conditioning,
immutable parameters, exact concat order, sum pooling, negative weights,
paired history permutation and masked-value zero contribution. Reject wrong
IDs, dimensions and masks. Test all 32 independent disclosure layouts.

`test-din-browser.cjs` checks both candidates, one shared parameter definition,
normal curved endpoints, no filled paths/text crossings, matrix dimensions,
independent in-place expansion, keyboard operation, SVG export and offline
desktop/mobile previews. Shared navigation and Gallery include the new lesson.

## Primary Sources

- [DIN paper: Zhou et al., KDD 2018](https://arxiv.org/abs/1706.06978)
- [Author example: interaction concat and normalized attention variant](https://github.com/zhougr1993/DeepInterestNetwork/blob/master/din/model.py)
