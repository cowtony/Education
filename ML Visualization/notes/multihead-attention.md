# Multi-Head Self-Attention: Parallel Reads, Same-Position Concat

[Open lesson](https://cowtony.github.io/Education/ml-visualization/viewer/demos/multihead-attention/index.html)

![Multi-Head overview](../site/previews/multihead-attention.png)

A synthetic two-head, unmasked self-attention fixture with three token
positions. The executable Python reference declares X width 4, each head
width 2, six independent [2,4] projection matrices and a non-identity
W_O [4,4]. It is not a trained model or a complete Transformer.

## Decisions Worth Reusing

- Default view emphasizes two parallel attention heads, three position-wise
  concatenations and one shared output projection. Both head internals start
  collapsed; selecting a head opens its arithmetic in place.
- X appears once. Each x connects to every head's W_Q/W_K/W_V grid. Each
  matrix has one identity reused across positions, not shared between heads.
  Keep role colors consistent: Q red, K green and V blue.
- Each head produces three [2,1] context vectors. Use head-specific context
  colors and explicit head labels so the reader cannot confuse heads with
  token positions. No speculative learned role is assigned to a head.
- For each token j, concatenate c_1,j followed by c_2,j to z_j [4,1].
  In the column-vector view, show the two segments vertically and label the
  representation axis. Never concatenate different token positions or
  replace concatenation with a mean.
- One W_O [4,4] is reused separately for the three z vectors, producing
  three y vectors [4,1]. Direct ports dock to W_O, not its envelope.
  Expanded W_O arithmetic reuses the same grid and aligns W rows/columns
  with the input/output vector blocks.
- Expanded head arithmetic shows the highlighted query only, with all
  source Keys/Values and its own source Softmax. The other context vectors
  stay visible. Both head details and W_O can remain open at once.
- Example widths are explicit, new teaching values: do not suggest these
  embeddings are the earlier three-dimensional Attention fixture.
  No positional encoding, mask, loss, bias or Transformer block is declared.

## Verification

Compare every projection, dot product, score, attention weight, contribution,
context, concatenation and output against Python. Changing Head 2's V must
leave Head 1 unchanged. Reject aliased parameter identities and an absent or
mis-shaped W_O. Negative controls check wrong-token concat and identity/bypass
assumptions. Test all eight disclosure combinations, direct matrix ports,
normal cubic endpoints, no label collisions, head segment colors, unchanged
source values, SVG, 320px/390px controls and portable navigation.
