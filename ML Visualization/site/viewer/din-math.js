/* Candidate-conditioned, unnormalized DIN pooling, independently checked in Python. */
(function(root) {
  function vector(value, size, name) {
    if (!Array.isArray(value) || value.length !== size || !value.every(Number.isFinite)) throw new Error('Invalid ' + name);
    return value;
  }
  function affine(W, x, b) {
    if (!Array.isArray(W) || !W.length) throw new Error('Invalid dense weights');
    vector(b, W.length, 'bias');
    return W.map((row, i) => vector(row, x.length, 'dense row').reduce((sum, w, j) => sum + w * x[j], b[i]));
  }
  function sigmoid(x) {
    const exp = Math.exp(x < 0 ? x : -x);
    return x < 0 ? exp / (1 + exp) : 1 / (1 + exp);
  }
  function compute(example, candidateId, {validMask} = {}) {
    const {embeddings: E, history: ids, candidates, unit, head} = example;
    const width = E?.[0]?.length;
    if (!Number.isInteger(width) || width < 1 || !Array.isArray(ids) || !ids.length) throw new Error('Invalid embeddings/history');
    E.forEach(row => vector(row, width, 'embedding row'));
    const lookup = id => {
      if (!Number.isInteger(id) || id < 0 || id >= E.length) throw new Error('Unknown item ID');
      return [...E[id]];
    };
    if (!Array.isArray(candidates) || !candidates.includes(candidateId)) throw new Error('Unknown candidate');
    if (!Number.isFinite(unit.slope) || unit.slope < 0) throw new Error('Invalid PReLU slope');
    const valid = validMask || ids.map(() => true);
    if (valid.length !== ids.length || !valid.every(v => typeof v === 'boolean')) throw new Error('Invalid history mask');
    const q = lookup(candidateId), history = ids.map(lookup);
    const uses = history.map((h, i) => {
      const difference = q.map((x, d) => x - h[d]), product = q.map((x, d) => x * h[d]);
      const features = [...q, ...h, ...difference, ...product];
      const hidden = affine(unit.W1, features, unit.b1);
      const activated = hidden.map(x => x >= 0 ? x : unit.slope * x);
      const outputs = affine(unit.W2, activated, unit.b2);
      if (outputs.length !== 1) throw new Error('Local activation unit must produce one weight');
      const weight = valid[i] ? outputs[0] : 0;
      return {difference, product, features, hidden, activated, weight, contribution: h.map(x => x * weight)};
    });
    const weights = uses.map(u => u.weight);
    const interest = q.map((_, d) => uses.reduce((sum, u) => sum + u.contribution[d], 0));
    const joined = [...interest, ...q], headHidden = affine(head.W1, joined, head.b1);
    const headActivated = headHidden.map(x => Math.max(0, x));
    const logits = affine(head.W2, headActivated, head.b2);
    if (logits.length !== 1 || ![...interest, ...weights, ...headHidden, ...logits].every(Number.isFinite)) throw new Error('Nonfinite or nonscalar DIN output');
    return {q, history, uses, weights, weightSum: weights.reduce((a, b) => a + b, 0),
      interest, joined, headHidden, headActivated, logit: logits[0], probability: sigmoid(logits[0])};
  }
  const api = {compute, affine, sigmoid};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasDINMath = api;
})(globalThis);
