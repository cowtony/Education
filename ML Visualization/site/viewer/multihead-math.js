/* Column-vector two-head self-attention; shared arithmetic, independent head parameters. */
(function(root) {
  const attentionMath = root.ModelAtlasAttentionMath || require('./attention-math');
  function fromStreams(example, inputVectors, memoryVectors, {causal = false} = {}) {
    if (!Array.isArray(inputVectors) || inputVectors.length !== 3 ||
        inputVectors.some(x => !Array.isArray(x) || x.length !== 4 || !x.every(Number.isFinite))) throw new Error('Expected three finite input vectors of width four');
    if (!Array.isArray(memoryVectors) || memoryVectors.length !== 3 ||
        memoryVectors.some(x => !Array.isArray(x) || x.length !== 4 || !x.every(Number.isFinite))) throw new Error('Expected three finite memory vectors of width four');
    if (typeof causal !== 'boolean') throw new Error('Causal mode must be boolean');
    const inputs = inputVectors.map(x => [...x]);
    const memory = memoryVectors.map(x => [...x]);
    if (!Array.isArray(example.heads) || example.heads.length !== 2 || new Set(example.heads.map(head => head.id)).size !== 2) throw new Error('This lesson requires two distinct head identities');
    const ids = new Set();
    const heads = example.heads.map(head => {
      const projections = {};
      for (const role of ['Q', 'K', 'V']) {
        const parameter = head.projections?.[role];
        if (!parameter || typeof parameter.id !== 'string' || !parameter.id || ids.has(parameter.id)) throw new Error('Projection parameter identities must be independent');
        ids.add(parameter.id);
        if (parameter.values.length !== 2 || parameter.values.some(row => row.length !== 4)) throw new Error('Each head projection must be [2,4]');
        projections[role] = (role === 'Q' ? inputs : memory).map(x => attentionMath.project(parameter.values, x));
      }
      const allowed = inputs.map((_, j) => memory.map((_, i) => !causal || i <= j));
      const reads = projections.Q.map((q, j) => attentionMath.attention(q, projections.K, projections.V, allowed[j]));
      return {...head, ...projections, allowed, reads, contexts: reads.map(read => read.context)};
    });
    const output = example.outputProjection;
    if (!output || typeof output.id !== 'string' || !output.id || ids.has(output.id) ||
        output.values.length !== 4 || output.values.some(row => row.length !== 4)) throw new Error('Output projection must be a distinct [4,4] matrix');
    const concatenated = inputs.map((_, position) => heads.flatMap(head => head.contexts[position]));
    const outputs = concatenated.map(z => attentionMath.project(output.values, z));
    return {inputs, memory, heads, concatenated, outputs};
  }
  function fromInputs(example, inputVectors) {
    return fromStreams(example, inputVectors, inputVectors);
  }
  function compute(example) {
    if (!Array.isArray(example.tokens) || example.tokens.length !== 3 || !example.tokens.every(token => typeof token === 'string' && token.length)) throw new Error('This lesson requires three source positions');
    const result = fromInputs(example, example.tokens.map(token => attentionMath.lookup(example.tokenEmbeddings, token)));
    const queries = example.tokens.map((token, i) => ({id: 'position-' + (i + 1), label: 'Position ' + (i + 1) + ' · ' + token}));
    if (!queries.some(query => query.id === example.initialQuery)) throw new Error('Unknown initial position');
    return {...result, queries};
  }
  const api = {compute, fromInputs, fromStreams};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasMultiHeadMath = api;
})(globalThis);
