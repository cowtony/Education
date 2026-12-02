# Attention: One Context Per Query

[Open lesson](https://cowtony.github.io/Education/ml-visualization/viewer/demos/attention/index.html)

![Attention overview](../site/previews/attention.png)

This is a synthetic, executable scaled dot-product attention example, not a
trained RNN or Transformer. Token embeddings, source/query words and three fixed
projection matrices live in `demos/attention/reference.py`. Inputs, Keys, Values and
queries are derived from them; browser outputs are checked independently
against that Python reference. The fixture uses three source positions and
four query positions. Source and query inputs are four-dimensional token
embeddings plus fixed absolute position vectors. All four weight and
context columns are computed and visible; selection only changes emphasis.

## Decisions Worth Reusing

- Overview uses individual column vectors, not several disconnected numeric
  tables. Each source x_i branches through the shared W_K/W_V grids into its
  Key/Value pair. Each x'_j has an aligned q_:j -> alpha_:j -> c_:j column.
  All four read the same K and V. Never show four query inputs with only one
  output; that can imply cross-query aggregation.
- The overview starts at X/X-prime. The top-right corner of each input
  envelope has one plus/minus for that entire group: source and query details
  expand independently. The control reveals token IDs, embeddings, fixed
  positions and their sums, without per-token controls or a detached title
  bar. Individual input clicks only highlight routes; other details stay open.
- Positional encoding is explained inside the Attention page; no separate
  lesson or navigation entry is needed. The source/query position axes remain
  separate, including independent group disclosure.
- Source `the cat sat` has positions 0/1/2; query `a dog ran today` has
  positions 0/1/2/3. They are separate axes, never one concatenated position
  counter. Both use the same fixed sinusoidal rule here, which does not
  force position-matched attention. The former zero-query control is now a
  normal word: adding a nonzero position vector to zero embedding would not
  produce a zero query. The zero-query math test remains separate.
- Distinguish this toy raw-input recipe from actual encoder-decoder inputs.
  Additive source positions are applied before the encoder; query positions
  before decoder masked self-attention. Cross-Attention normally consumes
  their current hidden states, not fresh e+p from raw tokens. Do not add
  positions again at the cross-attention call or copy this additive recipe
  into a rotary/relative-position architecture without source evidence.
- Keys determine matching weights; Values supply the content. Keys route to
  the weight calculation, not the context. Value curves converge on the
  four contexts, with thickness reflecting each query's matching coefficient. Keep alpha
  labels in the weight calculation, not above Value vectors where they could
  imply that V computes the weights. Highlight a source without excluding
  other source contributions from the sum.
- Keep the user's column convention consistent: K^T q_:j gives source
  scores, Softmax produces alpha_:j, and c_:j = V alpha_:j. The colon means
  all rows of column j. Do not silently switch to row-vector AV notation or
  relabel a query dimension as batch. The batch axis is omitted here.
- Check review suggestions against the current fixture, not an earlier
  screenshot. W_V is [4,4], each v/c is [4,1], and V [4,3] times alpha [3,1]
  preserves Value width 4. Q/K width 2 is a matching constraint, not the
  Context width. Do not resize Context or invent W_O to satisfy a stale
  dimension claim. All four query words are `a / dog / ran / today`.
- Keep the Q/red, K/green and V/blue route contrast visible, even when a
  query is not selected. Solid Q and dashed K meet in the weight calculation;
  the weight then joins V at Context. Value width varies with its coefficient,
  not the gradient. A small role legend is enough; avoid more canvas panels.
- W_K, W_V and W_Q each appear once as green, blue and red matrix grids that
  match their Key, Value and Query outputs, including true shapes before
  expansion. Input routes meet at one junction below the whole W matrix;
  outputs fan out from one junction above it. Short stems and an outer
  matrix outline distinguish the transform from individual cell gaps.
  Enclosing Source/Queries frames only group content, not operations or tensor
  endpoints. Use ports denote repeated applications, not parameter copies or
  cross-position mixing. Full numbers and multiplication operands appear on
  expansion; the same W grid is reused rather than duplicated. Source/query
  projection and attention calculations expand in place independently.
  Color connects each projection to its output; the parameter class, W name
  and use-site ports still distinguish stored weights from activations.
- Query selection highlights one existing read, not training or exclusion of
  other outputs. Independently expanded calculations stay bound to their own
  query when the highlight changes. Attention weights are computed activations,
  not stored model parameters. Repeated K/V grids in arithmetic details are
  views of the same activations. Fixed toy vectors
  do not establish learned word meanings or reproduce the earlier RNN output.
- [Self-Attention](self-attention.md) is a separate comparison lesson;
  Transformer composition remains a later step. Do not add masks, multiple
  heads, losses or residual blocks here.
- Cross before Self separates X (K/V source) from X-prime (Q input).
  The comparison is the same attention mechanism with X-prime = X, not
  tied projection parameters or numerically equal Q/K/V. Keep this
  one-sentence transition visible and fuller explanation in Scope.

## What Did Not Work

The first version started from prepared Q/K/V and displayed score/matrix
tables as the overview. That hid where each pair came from and made the
user's familiar per-source weighted-sum diagram difficult to recognize.
Input provenance, paired vectors and actual fan-in are the overview; matrix
notation is a second layer, with a single orientation throughout.
The later single-context view and envelope-level projection ports also hid
real relationships. Show every query output and connect shared W grids
directly; shorten headers rather than routing through their text.

## Verification

Test zero-query uniform weights, identical Value rows, paired K/V permutation,
value-only changes, stable Softmax, shape mismatches and source immutability.
Check input projections and reject inconsistent precomputed Q/K/V values.
Check token lookup against the fixed embedding table and reject missing or
inconsistent word mappings. Keep exactly one displayed W grid per parameter,
with three source use pairs for W_K/W_V and four query use pairs for W_Q.
Check the single input/output junction pair per W, outside its rendered cell
bounds, and every per-token line endpoint before/after expansion. Shared
junctions are repeated uses, not a sum/concat or identical output copies.
Check each q-to-weight-to-context
chain and reject cross-query context mixing. Selection must not change output
values or topology. All ten attention/projection panels and both input group
details can remain open together; numerical
details, curves and labels must not overlap on desktop or mobile.
Check the thumbnails themselves: K-transpose columns match query rows;
Value columns match weight rows; the context remains one column. Rounded
display values do not change math. Test all 4096 disclosure layouts.
One corner click expands all three source or all four query inputs, and
collapsing one group must preserve its peer. Check actual top-right placement,
no standalone title bar, normal click/keyboard operation and camera anchoring.
Changing query positions must leave source K/V unchanged; changing source
positions must leave Q unchanged. Assert actual e+p once, never twice.
