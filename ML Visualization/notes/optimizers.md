# Optimizers

[Open lesson](https://cowtony.github.io/Education/ml-visualization/viewer/demos/optimizers/index.html)

Read after Back Propagation. Backward computes a gradient; an optimizer turns
it into a parameter change. All three scenarios start at [4,2]. The plotted
surface is always full-data loss over two parameters, not an input-space plot.

- Narrow valley: L=(w1^2+12*w2^2)/2, with exact full gradients.
- Sparse features: nine x=[1,0] samples and one x=[0,1], all y=0, replayed in
  that order. Per-sample loss is (x^T*w-y)^2/2. Its mean is
  L=(0.9*w1^2+0.1*w2^2)/2; one sample is used per update.
- Noisy mini-batches: target pairs b=[2,1], [-1,2], [-2,-1], [1,-2]. Each
  batch contains (x=[1,0],y=b1) and (x=[0,2],y=2*b2). Its mean squared error
  is ((w1-b1)^2+4*(w2-b2)^2)/2. The mean across all batches is
  L=(w1^2+4*w2^2)/2+6.25. Conflicting labels make the minimum 6.25, not zero.

The batch scenarios use a fixed replay cycle, not IID random sampling. Each
gradient is the exact derivative of a declared batch loss; no arbitrary noise
is injected. The gray full-data gradient is only a reference. Before/after
batch loss uses the same batch; losses from different batches are not a
convergence curve. All compared methods see the same sequence but calculate
gradients at their own parameters. These scenarios teach mechanisms, not a
guaranteed speed advantage at the same numeric learning rate.

The four modes are plain gradient descent, heavy-ball momentum, AdaGrad and
standard Adam. The plain update is labeled Gradient descent for full gradients
and SGD when using a batch gradient.
Momentum keeps an unnormalized buffer u = mu*u_previous + g. Its update may
continue in an old direction after the current gradient changes sign. With
mu=0 it is exactly GD; no Nesterov lookahead is used.

AdaGrad accumulates g^2 independently per coordinate. Adam keeps exponentially
weighted first and second moments, with both zero-initialization corrections.
Its second moment is an average of squared gradients, not their variance.
Both adaptive rules place epsilon outside the square root. AdamW, AMSGrad,
weight decay, clipping and framework-specific AdamGrad implementations are
outside this lesson's scope.

The sparse scenario exposes AdaGrad's coordinate-specific accumulated history:
the rare coordinate receives no gradient until step 10. An unseen coordinate
has g=G=0; its eta/epsilon multiplier is displayed as unused (exact factor in
the tooltip), since its update is zero. Dense two-vector Momentum/Adam can
continue updating a coordinate with zero current gradient through memory;
this does not simulate sparse kernels that update only touched keys.

The contour trajectories use actual parameter coordinates. Direction arrows
are on the main plot, not in a separate compass. Both start at trace.before,
marked by a white point with its step index below the plot; they describe the displayed update, not gradients at the new
parameters. Negative-gradient and update arrows preserve their 2D directions
but use display lengths (different lengths keep aligned arrows visible),
shortened near view edges and line minima so a downhill direction does not
appear to wrap past the minimum and go uphill. They are not step sizes.
Zero vectors have no arrows. In 3D, vertices follow
the actual full-data loss along these parameter directions, not an invented
third component of the optimizer gradient. Vector cells show real values for each coordinate, with decimal rounding
and full precision in tooltips. The memory card expands in place to expose
previous and newly computed state; it stays open through updates.

Before starting, the arithmetic panel previews step 1. After a step it shows
the last applied update. Back rewinds optimizer memory, parameters and batch
position together. Changing the scenario resets the run but preserves the camera.
Settings reset both. Playback performs real bounded updates and pauses on
inspection, page hiding or departure from the plotting window. No parameter
is clamped to that window. Reference paths stop drawing at their first exit.
Equal learning rates do not make the optimizers equally well tuned; this is
not a claim that one algorithm is universally fastest or best.

The optional 3D view shares exactly the same clipped display paths, history
and palette as 2D. Its sampled surface uses the actual objective for height.
Only actual optimizer steps get dots; interpolated connectors follow the loss
surface but are not additional optimization steps. A dashed floor projection
below the full-loss minimum separates parameter motion from loss height
(z=-8 in Narrow valley). Contours, colors, heights and loss ticks follow the
selected objective, including the noisy scenario's nonzero minimum. The vertical axis is
visually compressed and retains real loss ticks. No physical rolling-ball
simulation is implied. Out-of-view values remain intact; boundary diamonds
are not presented as training steps.

Drag/arrow keys rotate, scroll/pinch or +/- zoom, and Home/Reset view restores
the camera. Camera and view changes do not change model state. Step, Back,
Play and Compare paths share their existing semantics. Rotating, zooming and
resetting the 3D camera do not pause playback. In-progress drag events preserve
the latest camera through plot updates, even before pointer release. Use Pause
to stop playback; inspection of optimizer memory, dialogs, hidden-page and
out-of-bounds safeguards retain their existing pause behavior.
Camera state survives updates and view switches.
The vendored Plotly gl3d bundle loads only on demand, works from file URLs and
the project-prefixed Pages URL, and has an explicit 2D fallback without WebGL.

The browser math is tested against independent Python trajectories and
finite-difference gradients, with checks for momentum equivalence/sign flips,
AdaGrad monotonic accumulators, Adam bias correction and epsilon placement,
zero-gradient behavior, source immutability and numerical guards. Tests also
check every scenario against the Python oracle, finite-difference each batch
gradient, average batch losses/gradients to recover the full objective, verify
rare-feature exposure and rewind, and match both 2D contours and 3D heights.
