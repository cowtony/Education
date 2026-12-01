/* Fixed nonlinear features, fitted linear readout; no hidden-weight training. */
(function(root) {
  const TYPES = ['relu', 'tanh', 'sigmoid', 'hardsigmoid', 'linear'], TARGETS = ['bump', 'trapezoid', 'tent', 'sine', 'quadratic', 'wave'];
  function activation(kind, x) {
    if (!Number.isFinite(x)) throw new Error('Nonfinite activation input');
    if (kind === 'relu') return Math.max(0, x);
    if (kind === 'tanh') return Math.tanh(x);
    if (kind === 'linear') return x;
    if (kind === 'hardsigmoid') return Math.max(0, Math.min(1, x / 6 + .5));
    if (kind !== 'sigmoid') throw new Error('Unknown activation');
    const e = Math.exp(-Math.abs(x));
    return x < 0 ? e / (1 + e) : 1 / (1 + e);
  }
  function target(kind, x) {
    if (!Number.isFinite(x)) throw new Error('Nonfinite target input');
    if (kind === 'bump') return 2 * Math.exp(-x * x / 2);
    if (kind === 'trapezoid') return Math.max(0, Math.min(2, 2.5 - Math.abs(x)));
    if (kind === 'tent') return Math.max(0, 2 - Math.abs(x));
    if (kind === 'sine') return Math.sin(x);
    if (kind === 'quadratic') return x * x / 3 - 1;
    if (kind === 'wave') return Math.sin(1.5 * x) + x / 4;
    throw new Error('Unknown target');
  }
  function validate(model) {
    if (!TYPES.includes(model.activation) || !TARGETS.includes(model.target)) throw new Error('Unknown function choice');
    if (!Array.isArray(model.domain) || model.domain.length !== 2 ||
        !model.domain.every(Number.isFinite) || model.domain[0] >= model.domain[1]) throw new Error('Invalid domain');
    if (!Array.isArray(model.units) || !model.units.length || model.units.length > 32 ||
        !model.units.every(u => ['w', 'b', 'v'].every(k => Number.isFinite(u[k])))) throw new Error('Invalid unit parameters');
    if (!Number.isFinite(model.bias)) throw new Error('Invalid output bias');
    return model;
  }
  function create(config, {activation: kind, target: targetKind, count}) {
    if (!config.counts.includes(count) || !config.activations.includes(kind) || !config.targets.includes(targetKind)) throw new Error('Unsupported fixture choice');
    const [lo, hi] = config.domain, weight = kind === 'relu' || kind === 'linear' ? 1 : 2;
    const units = kind === config.construction.activation && config.constructionTargets.includes(targetKind) ?
      config.construction.units.slice(0, count).map(({w, b}) => ({w, b, v: 0})) : Array.from({length: count}, (_, i) => {
      const center = lo + (hi - lo) * (kind === 'relu' ? i / count : (i + .5) / count);
      return {w: weight, b: -weight * center, v: 0};
    });
    return validate({activation: kind, target: targetKind, domain: [...config.domain], units, bias: 0});
  }
  function construction(config, count = config.initial.count, targetKind = config.initial.target) {
    if (!config.counts.includes(count)) throw new Error('Unsupported construction width');
    if (!config.constructionTargets.includes(targetKind)) throw new Error('Unsupported construction target');
    return validate({...config.construction, target: targetKind, domain: [...config.domain],
      units: config.construction.units.slice(0, count).map(u => ({...u}))});
  }
  function evaluate(model, x, count = model.units.length) {
    validate(model);
    if (!Number.isFinite(x) || !Number.isInteger(count) || count < 0 || count > model.units.length) throw new Error('Invalid input/term count');
    const h = model.units.map(u => activation(model.activation, u.w * x + u.b));
    const terms = h.map((value, i) => value * model.units[i].v);
    const prediction = terms.slice(0, count).reduce((sum, value) => sum + value, model.bias);
    if (![prediction, ...h, ...terms].every(Number.isFinite)) throw new Error('Nonfinite prediction');
    return {x, h, terms, prediction, target: target(model.target, x)};
  }
  function grid(domain, count) {
    if (!Number.isInteger(count) || count < 2) throw new Error('Invalid sample count');
    return Array.from({length: count}, (_, i) => domain[0] + i * (domain[1] - domain[0]) / (count - 1));
  }
  function fit(model, {sampleCount, ridge}) {
    validate(model);
    if (!Number.isFinite(ridge) || ridge <= 0) throw new Error('A positive ridge is required for duplicate features');
    const size = model.units.length + 1, R = Array.from({length: size}, () => Array(size).fill(0)), rhs = Array(size).fill(0);
    function append(row, value) {
      const a = [...row]; let y = value;
      for (let j = 0; j < size; j++) {
        if (a[j] === 0) continue;
        const norm = Math.hypot(R[j][j], a[j]), c = R[j][j] / norm, s = a[j] / norm;
        for (let k = j; k < size; k++) {
          const previous = R[j][k]; R[j][k] = c * previous + s * a[k]; a[k] = -s * previous + c * a[k];
        }
        const previous = rhs[j]; rhs[j] = c * previous + s * y; y = -s * previous + c * y;
      }
    }
    for (const x of grid(model.domain, sampleCount)) append([1, ...evaluate(model, x).h], target(model.target, x));
    // Penalize output weights only; do not shrink the constant output bias.
    for (let i = 1; i < size; i++) { const row = Array(size).fill(0); row[i] = Math.sqrt(ridge); append(row, 0); }
    const coefficients = Array(size).fill(0);
    for (let j = size - 1; j >= 0; j--) {
      if (Math.abs(R[j][j]) < 1e-12) throw new Error('Singular readout');
      const residual = coefficients.slice(j + 1).reduce((sum, x, i) => sum + R[j][j + 1 + i] * x, 0);
      coefficients[j] = (rhs[j] - residual) / R[j][j];
    }
    return validate({...model, domain: [...model.domain], bias: coefficients[0],
      units: model.units.map((u, i) => ({...u, v: coefficients[i + 1]}))});
  }
  function sample(model, count, terms = model.units.length) {
    return grid(model.domain, count).map(x => evaluate(model, x, terms));
  }
  function mse(points) {
    if (!points.length) throw new Error('Empty error grid');
    return points.reduce((sum, p) => sum + (p.prediction - p.target) ** 2, 0) / points.length;
  }
  function linearEquivalent(model) {
    validate(model);
    if (model.activation !== 'linear') throw new Error('Nonlinear units do not collapse to one affine function');
    return {slope: model.units.reduce((sum, u) => sum + u.v * u.w, 0),
      intercept: model.units.reduce((sum, u) => sum + u.v * u.b, model.bias)};
  }
  const api = {activation, target, validate, create, construction, evaluate, fit, grid, sample, mse, linearEquivalent};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasFunctionFitMath = api;
})(globalThis);
