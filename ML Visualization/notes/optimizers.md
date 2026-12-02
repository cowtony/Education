# Optimizers

[Open lesson](https://cowtony.github.io/Education/ml-visualization/viewer/demos/optimizers/index.html)

Read after Back Propagation. Backward computes a gradient; an optimizer turns
it into a parameter change. This page uses the declared objective
L(w1,w2) = (w1^2 + 12 w2^2) / 2, with initial parameters [4,2]. It is a
two-parameter loss landscape, not a plot of input examples or a neural network.

The four modes are plain gradient descent, heavy-ball momentum, AdaGrad and
standard Adam. Plain GD here uses an exact gradient, not a stochastic minibatch.
Momentum keeps an unnormalized buffer u = mu*u_previous + g. Its update may
continue in an old direction after the current gradient changes sign. With
mu=0 it is exactly GD; no Nesterov lookahead is used.

AdaGrad accumulates g^2 independently per coordinate. Adam keeps exponentially
weighted first and second moments, with both zero-initialization corrections.
Its second moment is an average of squared gradients, not their variance.
Both adaptive rules place epsilon outside the square root. AdamW, AMSGrad,
weight decay, clipping and framework-specific AdamGrad implementations are
outside this lesson's scope.

The contour trajectories use actual parameter coordinates. The direction
compass explicitly normalizes -g and delta-w: arrow length there is not step
size. Vector cells show real values for each coordinate, with decimal rounding
and full precision in tooltips. The memory card expands in place to expose
previous and newly computed state; it stays open through updates.

Before starting, the arithmetic panel previews step 1. After a step it shows
the last applied update. Back rewinds optimizer memory and parameters together.
Settings reset both. Playback performs real bounded updates and pauses on
inspection, page hiding or departure from the plotting window. No parameter
is clamped to that window. Reference paths stop drawing at their first exit.
Equal learning rates do not make the optimizers equally well tuned; this is
not a claim that one algorithm is universally fastest or best.

The browser math is tested against independent Python trajectories and
finite-difference gradients, with checks for momentum equivalence/sign flips,
AdaGrad monotonic accumulators, Adam bias correction and epsilon placement,
zero-gradient behavior, source immutability and numerical guards.
