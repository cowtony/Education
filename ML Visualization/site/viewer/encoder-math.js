/* One post-norm encoder block; columns are positions, normalization is across features. */
(function(root) {
  const attention = root.ModelAtlasAttentionMath || require('./attention-math');
  const multihead = root.ModelAtlasMultiHeadMath || require('./multihead-math');
  function vector(value, width, name) {
    if (!Array.isArray(value) || value.length !== width || !value.every(Number.isFinite)) throw new Error('Invalid ' + name + ' vector');
  }
  function layerNorm(input, {gamma, beta, epsilon}) {
    vector(input, 4, 'LayerNorm input'); vector(gamma, 4, 'gamma'); vector(beta, 4, 'beta');
    if (!Number.isFinite(epsilon) || epsilon <= 0) throw new Error('LayerNorm epsilon must be positive');
    const mean = input.reduce((sum, x) => sum + x, 0) / input.length;
    const centered = input.map(x => x - mean);
    const variance = centered.reduce((sum, x) => sum + x * x, 0) / input.length;
    const denominator = Math.sqrt(variance + epsilon), normalized = centered.map(x => x / denominator);
    const output = normalized.map((x, i) => x * gamma[i] + beta[i]);
    if (!output.every(Number.isFinite)) throw new Error('LayerNorm overflow');
    return {mean, variance, denominator, centered, normalized, output};
  }
  function affine(weight, bias, input) {
    const projected = attention.project(weight, input);
    vector(bias, projected.length, 'bias');
    const output = projected.map((x, i) => x + bias[i]);
    if (!output.every(Number.isFinite)) throw new Error('Affine overflow');
    return output;
  }
  function feedForward(input, {W1, b1, W2, b2}) {
    vector(input, 4, 'FFN input');
    if (!Array.isArray(W1) || W1.length !== 8 || W1.some(row => !Array.isArray(row) || row.length !== 4) ||
        !Array.isArray(W2) || W2.length !== 4 || W2.some(row => !Array.isArray(row) || row.length !== 8)) throw new Error('FFN must map 4 -> 8 -> 4');
    const hidden = affine(W1, b1, input), activated = hidden.map(x => Math.max(0, x));
    return {hidden, activated, output: affine(W2, b2, activated)};
  }
  function addColumns(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) throw new Error('Residual positions must match');
    return a.map((input, i) => {
      vector(input, 4, 'residual input'); vector(b[i], 4, 'residual update');
      return input.map((x, dim) => x + b[i][dim]);
    });
  }
  function compute(example) {
    if (example.mode !== 'encoder' || example.normOrder !== 'post' || example.width !== 4 ||
        !Array.isArray(example.tokens) || example.tokens.length !== 3 || !Array.isArray(example.positions) ||
        example.positions.length !== example.tokens.length || example.embeddingScale !== 1) throw new Error('Expected the declared addition-only, post-norm encoder fixture');
    const embeddings = example.tokens.map(token => {
      if (!token || typeof token.word !== 'string' || !Number.isSafeInteger(token.id) ||
          token.id < 0 || example.vocabulary?.[token.word] !== token.id) throw new Error('Invalid token ID lookup');
      const result = attention.lookup(example.embeddingTable, String(token.id)); vector(result, 4, 'embedding'); return result;
    });
    const positional = example.positions.map(position => attention.positionEncoding(position, 4, example.positionBase));
    const inputs = embeddings.map((e, i) => e.map((x, dim) => x + positional[i][dim]));
    const attended = multihead.fromInputs(example.attention, inputs);
    const residual1 = addColumns(inputs, attended.outputs);
    const norm1 = residual1.map(input => layerNorm(input, example.norm1)), hidden = norm1.map(norm => norm.output);
    const ffn = hidden.map(input => feedForward(input, example.ffn));
    const residual2 = addColumns(hidden, ffn.map(item => item.output));
    const norm2 = residual2.map(input => layerNorm(input, example.norm2)), outputs = norm2.map(norm => norm.output);
    const queries = example.tokens.map((token, i) => ({id: 'position-' + i, label: 'Position ' + example.positions[i] + ' · ' + token.word}));
    if (!queries.some(query => query.id === example.initialQuery)) throw new Error('Unknown initial position');
    return {embeddings, positional, inputs, attended, residual1, norm1, hidden, ffn, residual2, norm2, outputs, queries};
  }
  const api = {compute, layerNorm, feedForward, addColumns};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasEncoderMath = api;
})(globalThis);
