# Transformer: Encoder + Causal Decoder

[Open lesson](https://cowtony.github.io/Education/ml-visualization/viewer/demos/transformer/index.html)

![Transformer overview](../site/previews/transformer.png)

The single Transformer page replaces the former encoder-only navigation
entry. Its old URL redirects here; the encoder Python fixture and pure
math remain the source for the left tower. The new synthetic reference
composes one Post-Norm encoder, one Post-Norm decoder, and a five-entry
vocabulary head. It does not execute training or autoregressive generation.

## Decisions Worth Reusing

- Show two towers, with forward flow upward in both. Keep encoder memory
  beside the decoder's Cross-Attention and wire its actual final state into
  K/V. Decoder H1 after masked self-attention supplies Q. Do not route raw
  embedding or position addition directly into that cross-layer connection.
- Encoder has self-attention and FFN; decoder has masked self-attention,
  cross-attention and FFN. Each sublayer has an exact residual and its own
  LayerNorm. The five bypasses carry X, encoder H, T, decoder H1 and decoder H2,
  respectively. A compact Add + LayerNorm card is one source-backed composite,
  not an invented shortcut that omits either operation.
- Source and target positions start separately at zero and are added once,
  before their own stacks. Prefix BOS/a/cat is already supplied teaching data,
  not a generated sequence. Each target position predicts after its current
  prefix token; there is no target label or loss in this forward fixture.
- Mask future target scores before Softmax. Keep blocked entries explicit as
  minus infinity in the score view and exactly zero in weights/contributions.
  The mask thumbnail uses key rows and query columns, so allowed entries form
  an upper triangle. Label the axes rather than silently switching notation.
- Cross-attention has no causal target mask over source keys. Every target
  query can read all three source-memory columns, which are not forced to
  align with equal-numbered target positions.
- Three attention sublayers own independent parameters, each with two heads.
  Shapes repeat, not identities. Context concatenation is across heads at
  the same target/source position, followed by that sublayer's W_O.
- Vocabulary projection and vocabulary Softmax are separate modules.
  Their normalized axis is five vocabulary entries, not source keys or
  token positions. Output token order is declared, not input ID order.
- Preserve numerical LayerNorm and FFN inspection: per-token population
  variance, epsilon, separate gamma/beta, 4 -> 8 -> 4 W/bias and tiny ReLU.
  All details open in place, keeping peers and scale. Full-fit of every open
  numeric panel is a navigation aid, not the default reading view.

## Verification

Compare every encoder/decoder intermediate against Python. Perturbing a
future target token must leave all earlier decoder hidden states, logits
and probabilities unchanged. Source changes leave decoder masked
self-attention alone but can change cross-attention and final outputs.
Check exact zero masked contributions, normalization over allowed keys,
paired memory permutation, independent parameter identities, correct
residual inputs and real vocabulary projection. Test all 16384 disclosure
layouts, both port normals, memory/Query source metadata, numeric matmul
alignment, no card-label collisions, old-URL redirect, SVG, mobile and offline
catalog navigation.

The left encoder uses its retained standard-library fixture under
`demos/transformer-encoder/reference.py`. No production source, pretrained
weights, labels or job data are bundled. Dropout, padding, extra layers,
Pre-Norm, embedding scaling, weight tying, loss, optimizer and generation
cache/loop remain explicitly outside the example.
