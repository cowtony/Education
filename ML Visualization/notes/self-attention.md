# Self-Attention: One Sequence, Three Projections

[Open lesson](https://cowtony.github.io/Education/ml-visualization/viewer/demos/self-attention/index.html)

![Self-Attention overview](../site/previews/self-attention.png)

This unmasked, single-head synthetic lesson follows
[Cross-Attention](attention.md). It keeps the same fixed projection matrices
and three source words, but uses the same position-aware X for Queries too.
Each X column is a four-dimensional token embedding plus its fixed position.
The executable `demos/self-attention/reference.py` declares the fixture;
the browser derives Q/K/V and every context independently.

## Decisions Worth Reusing

- Draw one input sequence X exactly once. Each x has three outgoing uses of
  W_Q, W_K and W_V; never draw a second input sequence with matching words
  and leave the reader to infer that it is the same tensor.
- X is the default boundary, not a reason to hide provenance permanently.
  The input envelope's top-right plus/minus reveals token IDs, embeddings,
  fixed positions and their sums for all three inputs at once. No detached
  input title bar is added. Individual X clicks highlight routes only.
  Other attention/projection details stay open.
- Keep the positional encoding formula and scope in this page's source
  panel. Do not recreate a separate position lesson or per-X controls.
- Add positions once in this declared raw-input recipe. All three
  projections consume that same sum. In a deeper layer, X can already be
  a hidden state; do not repeat token lookup or silently add positions again.
- Three independent W matrices each appear once, reused across positions.
  Keep Q red, K green and V blue, with matching projection grids and direct
  whole-matrix junctions outside the cells. Multiple inputs converge at one
  lower port and separate results fan out above; no sum/concat is implied.
  Same input is not equal Q/K/V or shared W_Q/W_K.
- Keep one q -> alpha -> c column per position. All three query outputs stay
  visible. Every q matches all Keys, and every context reads all Values,
  including its own position. Highlighting changes emphasis, not the result.
- Keep all arrows bottom-to-top and the input-to-projection dependency
  explicit. K/V live beside their actual consumers; one input sequence does
  not require every derived vector to occupy the same row.
- Reuse the Attention lesson's arithmetic, geometry and controls. Their
  difference is input provenance and topology, not a second scoring formula
  or a new interaction system.
- Numerical details open in place and independently. Within each query's
  weight box, normalize over source positions. Keep each expanded calculation
  bound to its own query, even after the highlight changes.
- Keep the existing column convention: q/k [2,1], v/c [4,1],
  alpha [3,1]; assembled Q/K [2,3], V [4,3], A [3,3] and C [4,3].
  Each A column sums to one and C = VA. The batch axis is omitted.
- Explicitly say this fixture is unmasked. It is not a causal decoder:
  future positions remain available. Fixed sinusoidal positions really
  affect the numeric Q/K/V and contexts; they are not decorative labels.

## Avoid

Do not define "self" as looking only at the current word, silently tie Q/K
weights, infer learned word meanings from fixed vectors, add a causal mask
without showing it, or call the teaching fixture a complete Transformer.
[Multi-head attention and output projection](multihead-attention.md) are the
next separate lesson. Residuals, normalization and the feed-forward block
remain later composition lessons.

## Verification

Compare projections, scores, weights, per-source contributions and contexts
against Python. Reject query input count/order different from source X even
when its lookup and projections are otherwise valid. Check same-X fan-out
in the graph, with three inputs, three distinct matrices and three uses per
matrix. Every q connects to its own alpha and context; all source positions
remain in each read. Test all 256 disclosure combinations, independent
details, direct matrix-grid endpoints, source/query highlighting, SVG export,
320px/390px controls and isolated navigation in both attention pages.
Test the grouped input detail together with the seven base panels. Every
e/p/x must align and sum once. A single top-right plus/minus governs all three
inputs and must remain inside the input frame at every disclosure depth.
