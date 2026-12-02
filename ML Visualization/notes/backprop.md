# Backpropagation: Values, Derivatives, Then Updates

[Forward / Backward](https://cowtony.github.io/Education/ml-visualization/viewer/demos/backprop/index.html#chain) ·
[Shared RNN / BPTT](https://cowtony.github.io/Education/ml-visualization/viewer/demos/backprop/index.html#rnn)

![Forward and backward](../site/previews/backprop.png)

The scalar teaching graph has two parameter layers with explicit ReLU and
Sigmoid. It uses one fixed Label=1 and squared-error Loss; it is not a training
job, a dataset, or an implicit conversion to binary cross-entropy.

## Decisions Worth Reusing

- Paired graphs use the same horizontal node positions: forward values above,
  reverse derivatives below. Backward is not movement of the loss value.
- Label the pre-sigmoid output as Logit, the target as Label and the objective
  as Loss. A hidden-layer preactivation is not automatically an output logit.
- ReLU and Sigmoid can show a tiny function curve inside their existing
  forward operator boxes, with no extra card or worked values. Backward boxes
  show the local derivative curve instead, with a prime on the operator name.
  ReLU has separate 0/1 horizontal branches and open endpoints at zero; do not
  bridge its jump. The source's zero-subgradient convention is explicit in
  inspection. Sigmoid's derivative peaks at 0.25 and shrinks at both tails.
  These curves are local derivatives versus input, not the accumulated loss
  gradient. Icon clicks retain operator inspection and gradient tracing.
- A floating `1` is ambiguous. Edges say `d(output)/d(operand)` and the
  corresponding numeric derivative. The backward seed says `dL/dL = 1`
  with a start caption, explaining where that 1 comes from.
- Clicking a backward node highlights all Loss-to-node derivative paths.
  Shared w1 includes both input branches; b2 has only its shorter path.
  Zero derivatives remain visible, not falsely removed from the dependency graph.
- One chain multiplies local derivatives; converging paths add contributions.
  Sum raw shared-parameter gradients before applying one optimizer update.
- Step/Play performs actual, user-started local SGD on the teaching fixture.
  The last-update panel labels old gradients separately from the recomputed
  current graph. It is not decorative arrow playback or an observation of a
  remote training job. Nothing auto-starts.
- Ordinary decimals aid mental arithmetic. Rounded nonzero values use an
  approximation indicator instead of pretending to be exact zero; calculations
  retain full precision. More precise numbers are available on inspection.

## Do Not Copy Blindly

Optimization controls belong only in an explicitly requested teaching tool.
Do not add losses, gradients, optimizers or timing animations to an ordinary
architecture view. A closed hidden ReLU does not freeze every parameter:
the output bias can still learn. Do not generalize one example's convergence
or learning rate to a production network.

The BPTT view separately traces hidden-state gradients, per-use W gradients
and their sum. It keeps batch reduction and the added teaching loss explicit.
Numerical tests check each derivative and untied parameter contribution,
not merely that the final sum happens to match.
