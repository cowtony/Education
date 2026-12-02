# Activation Functions

[Open lesson](https://cowtony.github.io/Education/ml-visualization/viewer/demos/function-fit/index.html)

![Function fit overview](../site/previews/function-fit.png)

This requested teaching page follows Back Propagation, before the RNN lessons.
It shows how one hidden layer can form a nonlinear scalar function from
several shifted/scaled copies of the same activation. This is a synthetic
1 -> N -> 1 regression model, not a production graph or trained checkpoint.

## Contract And Focus

`demos/function-fit/reference.py` declares the domain [-3,3], six exact
target functions, widths 2/3/4 and three activation choices: ReLU, Sigmoid and
Hard Sigmoid. The activation dropdown is visible in the top bar. Hard Sigmoid
is explicitly defined here as `clamp(z/6+0.5,0,1)`, with thresholds -3 and 3.
Hidden weights
and biases initialize at deterministic positions. The browser computes
`h_i(x)=phi(w_i*x+b_i)` and `y_hat=b_o+sum(v_i*h_i)`. There is no output
nonlinearity or bypass, and all units use the same selected activation type.

The default target is a smooth curve, `f(x)=2 exp(-x*x/2)`. Four chosen
terms with biases [2.5,0.5,-0.5,-2.5] and weights [1,-1,-1,1] give a piecewise-linear approximation,
not an exact match or the fitted optimum. Output bias is zero. At x=1 the sum
is `3.5 + (-1.5) + (-0.5) + 0 = 1.5`, while the target is about 1.213061. Keep the actual
error visible and compare both probe values; don't make the target a copy of
the ReLU sum just to show perfect fitting.

The optional exact target is `max(0,min(2,2.5-|x|))` and does equal the original
four-term sum. This is a construction example, not the default fitting
demonstration. Choosing fewer units omits later terms. The simple coefficients
make arithmetic transparent without pretending a full network was trained.

Fit output weights solves ridge least squares on 121 points with penalty
0.0001 on output weights only. Hidden w_i/b_i remain fixed, even after manual
editing. Do not describe this as full-network training or backpropagation.
JavaScript uses Givens QR; the independent Python reference uses Cholesky.
The plotted error is unpenalized MSE on a separate 601-point evaluation grid,
not a generalization claim. Displayed values are rounded; calculations are not.

## Decisions Worth Reusing

- Put the target and composed function above a few large, complete
  weighted-term plots, with literal plus signs between them. Keep every
  term visible over the whole declared domain with labeled axes. Tiny
  thumbnails hid the addition in the first version. “Complete” does not
  mean the infinite real axis; disclose the common plotting interval.
- Show each full parameterized formula, not only an output weight.
  At the shared probe, show the actual numeric sum. Use bounded Sigma for
  the combined-function equation, preserving full term formulas on the cards.
  A negative output weight can flip a nonnegative ReLU below zero.
- For fitting, show a smooth target and a visibly different approximation,
  with separate styles and truthful target/prediction readouts. An exact
  piecewise-linear construction can stay optional, not replace the curve.
- Raw unweighted activations, parameter editor, alternative targets and
  numerical fitting stay opt-in. Clicking a term opens its local editor;
  closing it leaves the complete functions visible.
- Share one y-scale across every hidden-unit plot, including raw/weighted
  curves; otherwise scaling could hide what an output weight actually does.
  The output plot has its own labeled scale.
- Let users build a partial sum: constant bias first, then one contribution
  at a time. Preserve a faint full-network comparison. This is meaningful
  arithmetic inspection, not decorative flow playback or optimizer steps.
- Probe the same scalar x across all plots and readouts without changing
  parameters. Click a unit to inspect/edit its w, b and v; there is no
  detached graph popup, drag editor or automatic re-fitting on every edit.
- Keep the selected activation's name and formula consistent across the
  individual terms, sum and captions. Hard Sigmoid is piecewise linear and
  saturates at both ends, unlike the unbounded positive branch of ReLU.
- Resetting the smooth-curve or exact-trapezoid ReLU presets restores chosen coefficients.
  Other targets/activations reset and fit output weights. Explicitly
  distinguish chosen construction, manually edited parameters and a fit.
- The page is an intentional operator lesson. Keep ordinary architecture
  activations compact, not expanded into this pedagogical layout by default.

## Verification

`test-function-fit.cjs` compares all 54 type/target/width configurations
against the independent Python solver, including weights, hidden values,
every contribution, predictions, MSE, and regularized normal equations.
Check sum construction, immutability, duplicate/zero features, negative
weights, edited hidden-parameter preservation and Hard Sigmoid's exact
saturation thresholds and linear slope.

`test-function-fit-browser.cjs` checks direct-file portability, every
configuration, true plotted probes/readouts, all unit/parameter controls,
partial sum, reset/refit behavior, English/subscripts and mobile layout.
The generic `function-plot.js` component has finite-value/geometry tests;
no plot relies on screenshots or hand-authored output values.

The suite also checks nonzero default smooth-curve error, optional exact construction, missing-term
counterexample and numeric sum. It verifies that every term plot spans [-3,3]
with visible ticks, plus signs, independent parameter controls and coherent
curve scales.

Reference context: [Stanford CS231n, representational power](https://cs231n.github.io/neural-networks-1/#power).
