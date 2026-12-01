/* Pure SGD state: both parameters use the same, fully accumulated gradient. */
(function(root) {
  const math = root.ModelAtlasBackpropMath || (typeof module === 'object' ? require('./backprop-math') : null);
  const LEARNING_RATES = Object.freeze([.01, .1, 1]);
  const DEFAULT_RATE = .1, PLAY_STEPS = 10, TICK_MS = 1400, HISTORY_LIMIT = 101;
  function checkRate(rate) {
    if (!Number.isFinite(rate) || rate <= 0) throw new Error('Learning rate must be positive and finite');
  }
  function create(input, rate = DEFAULT_RATE) {
    checkRate(rate);
    const loss = math.sharedScalar(input).values.loss;
    return {input: {...input}, initialInput: {...input}, learningRate: rate, step: 0, lastUpdate: null,
      history: [{step: 0, loss}]};
  }
  function advance(state) {
    checkRate(state.learningRate);
    if (!Number.isSafeInteger(state.step) || state.step < 0 || state.step >= Number.MAX_SAFE_INTEGER) throw new Error('Invalid SGD step');
    const before = math.sharedScalar(state.input), rate = state.learningRate;
    const input = {...state.input}, changes = {};
    for (const parameter of before.parameters) {
      const value = state.input[parameter.field], gradient = before.gradients[parameter.key];
      input[parameter.field] = value - rate * gradient;
      changes[parameter.field] = {before: value, gradient, after: input[parameter.field]};
    }
    const after = math.sharedScalar(input), step = state.step + 1;
    const lastUpdate = {fromStep: state.step, step, rate, ...changes, lossBefore: before.values.loss, lossAfter: after.values.loss};
    return {...state, input, step, lastUpdate, history: [...state.history, {step, loss: after.values.loss}].slice(-HISTORY_LIMIT)};
  }
  const api = {create, advance, LEARNING_RATES, DEFAULT_RATE, PLAY_STEPS, TICK_MS, HISTORY_LIMIT};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasScalarTraining = api;
})(globalThis);
