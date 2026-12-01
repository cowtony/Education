/* Declared teaching values, not a trained model or a dataset sample. */
window.SCALAR_FLOW_EXAMPLE = Object.freeze({x1: 2, x2: 1, weight: 3, bias: 1, target: 12});
window.SCALAR_FLOW_EXAMPLES = Object.freeze({
  none: window.SCALAR_FLOW_EXAMPLE,
  relu: Object.freeze({...window.SCALAR_FLOW_EXAMPLE, activation: 'relu'}),
  sigmoid: Object.freeze({x1: 2, x2: 1, weight: 0, bias: 0, target: 0.8, activation: 'sigmoid'}),
});
/* The displayed network has two scalar parameter layers; old fixtures remain numerical references. */
window.TINY_NETWORK_EXAMPLE = Object.freeze({architecture: 'two-layer', x1: 2, x2: 1,
  weight: 0.25, bias: 0.25, outputWeight: 0.5, outputBias: -0.5, target: 1});
