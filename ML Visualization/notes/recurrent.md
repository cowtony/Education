# Recurrent Lessons: One Question Per Diagram

These are synthetic, executable teaching references, not production models.

| Lesson | Focus |
| --- | --- |
| [Simple RNN](https://cowtony.github.io/Education/ml-visualization/viewer/demos/rnn/model-architecture/index.html) | Tokens advance in time while one W is reused |
| [Stacked RNN](https://cowtony.github.io/Education/ml-visualization/viewer/demos/rnn/stacked/index.html) | Same-position hidden output enters the next layer |
| [Bidirectional RNN](https://cowtony.github.io/Education/ml-visualization/viewer/demos/rnn/bidirectional/index.html) | Shared token inputs, opposite directions, independent weights |
| [LSTM](https://cowtony.github.io/Education/ml-visualization/viewer/demos/rnn/lstm/index.html) | Keep/write cell memory, then expose h |

![Simple RNN](../site/previews/rnn.png)

## Decisions Worth Reusing

- Display mathematical indices with real small subscripts, including layer,
  direction and time together. Preserve canonical identifiers in metadata;
  do not interpret feature names as formulas. All recurrent pages use the shared
  small function-circle component for tanh between affine output and each h.
  Keep its curve visible when W arithmetic collapses; no extra click or
  worked-value lecture is needed.

- A real time axis may run left to right instead of forcing every diagram
  bottom to top. The two example sentences occupy separate batch rows;
  words align with their embedding rows, not with batch as a time dimension.
  Show small input grids directly with one word and lookup arrow per row,
  not a slash-joined word label that hides the token-to-row mapping. Place
  that lookup in a separate Embedding layer below the recurrent frame. Keep
  x_t intact when it fans out to forward/reverse; previous h enters concat,
  not the embedding lookup.
- Simple RNN shows two complete five-word sentences: "the cat sat on grass"
  and "a dog ran back home". A Batch size 1/2 menu selects one or both real
  sentence rows, including readout shapes, without changing weights or merely
  changing thumbnail density. The sequence length is derived from that fixture;
  the numerical reference accepts it explicitly. Stacked/bidirectional retain
  their shorter three-step fixtures, and LSTM still focuses on one cell.
  Tanh adds nonlinearity and bounds activations; it is not a guarantee against
  exploding or vanishing gradients. Its saturated local derivative tends
  to zero. Keep that distinction in inspection rather than adding a lecture
  to every time-step circle.
- Recurrent W has one identity across time. Its long band is not a wider
  matrix or multiple parameter copies. X and previous h are explicitly
  concatenated before the affine update. Center the affine detail and stop
  it at z_t: tanh and h are already on the visible state-update path.
- Readout connectors start at actual terminal tensors, not an opaque frame
  boundary or an unconnected "Only h" label. Simple RNN connects h_5; Stacked
  RNN connects its top-layer terminal h directly without another Final h box.
  Bidirectional uses the shared small Concat, ordered forward-last then
  reverse-first, and connects that result continuously to the readout.
- The LSTM page reduces scope to one cell: c has a separate memory route;
  this fixture uses input width 4 and hidden width 3, so h/c and gates are
  `[2,3]`, joined input is `[2,7]`, W is `[7,12]`, and each f/i/g/o slice
  has exactly three columns. Input and hidden widths are deliberately
  different, and all shown cells match those dimensions. Other lessons retain
  their own independently declared dimensions.
  Only x and previous h enter the packed projection. Four distinct gate
  projections are reused across time: three sigmoid gates and a tanh
  candidate. Color W's column slices, corresponding bias/logit slices and
  f/i/g/o branches consistently; show W_f/W_i/W_g/W_o labels too. The chain
  is not four copies of one gate. Exterior h/c loops are explicitly delayed
  to the next call, not same-step cyclic dependencies or backpropagation.
  The current-token lookup is an explicitly labeled t=2 teaching example.
- Bidirectional uses two independently parameterized passes. Reverse means
  right-to-left encoding, not backward differentiation. Keep shared inputs
  below both direction rows and context above; stagger the rows horizontally
  so both input branches travel upward without crossing state cards. State
  loops return to the hidden part of the next concat: forward uses h_(t-1),
  reverse uses h_(t+1). Never connect h straight to the next h, or suggest
  that feedback overwrites the raw token embedding. Show the joined tensor
  separately, preserve x's original shape, and mark the initial hidden slice
  as zeros at each direction's traversal boundary. These loops are recurrence,
  not gradients. Terminal context uses forward-last and reverse-first states
  at original token positions.
- Place each direction's shared affine strip below its state row, on the
  upward input routes, rather than in a detached side badge. Show one W/b
  identity across time, with local use ports and tanh before h. A wide strip
  is not a cross-token matrix or separate parameters for each token. Input
  bypasses of the other direction use crossing halos without connection dots;
  protect their gutters from labels and expanded operand grids. Expand the
  arithmetic inside its own strip, never in a detached bottom panel. Keep
  the clicked header and zoom anchored while shifting the content below.
  Detailed arithmetic remains optional and both disclosures can stay open.
- Shade recurrent W by rows: its light rows multiply the current input,
  and its darker rows multiply the recurrent state. Keep the input concat's
  column split aligned with W's row split. In a stacked upper layer, the
  current input is lower-layer h at the same token, not a word embedding.
  Label the actual indices, including reverse h_(t+1), and retain one W
  identity per layer/direction. These are slices, not new parameter banks.
- Stacking emphasizes vertical same-position routes and de-emphasizes
  within-layer recurrence with dashed feedback loops. Label states with both
  layer and time. Upper-layer concat combines the lower-layer h at the same
  token with the upper layer's own previous h, not raw x or the lower layer's
  terminal context. Its input blocks are hidden states, not raw-input green.
  Derive each concat and W shape from that layer's input width: this fixture
  uses `[2,12]` / W `[12,8]` below and `[2,16]` / W `[16,8]` above. Each layer
  owns its parameters, has its own initial zero state and expands its W in
  place. Only the final top-layer state feeds this fixture's readout.

## What Did Not Work

An all-combinations checkbox view was mathematically valid but overloaded
the learning goal. Separate pages let each concept choose its own emphasis
and detail level. Do not impose one giant parameter/tensor layout on every
variant simply to reuse a renderer.

Non-shape-changing activation need not require another click in a focused
cell lesson. This is not permission to hide meaningful operators in all
production diagrams. W calculation can still collapse independently.
