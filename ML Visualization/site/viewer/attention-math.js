/* Column vectors are stored as flat arrays; projection matrices store ordinary rows. */
(function(root) {
  function matrix(value, name) {
    if (!Array.isArray(value) || !value.length || !Array.isArray(value[0]) || !value[0].length ||
        !value.every(row => Array.isArray(row) && row.length === value[0].length && row.every(Number.isFinite))) {
      throw new Error(name + ' must be a nonempty rectangular finite matrix');
    }
  }
  function softmax(scores, allowed = scores.map(() => true)) {
    if (!Array.isArray(scores) || !scores.length || !scores.every(Number.isFinite)) throw new Error('Scores must be finite');
    if (!Array.isArray(allowed) || allowed.length !== scores.length || !allowed.every(value => typeof value === 'boolean') ||
        !allowed.some(Boolean)) throw new Error('Softmax mask must allow at least one source');
    const maximum = Math.max(...scores.filter((_, i) => allowed[i]));
    const numerators = scores.map((score, i) => allowed[i] ? Math.exp(score - maximum) : 0);
    const denominator = numerators.reduce((sum, value) => sum + value, 0);
    return {numerators, denominator, weights: numerators.map(value => value / denominator)};
  }
  function project(weight, vector) {
    matrix(weight, 'Projection');
    if (!Array.isArray(vector) || vector.length !== weight[0].length || !vector.every(Number.isFinite)) throw new Error('Projection and input dimensions must match');
    const output = weight.map(row => row.reduce((sum, value, i) => sum + value * vector[i], 0));
    if (!output.every(Number.isFinite)) throw new Error('Projection overflow');
    return output;
  }
  function columns(vectors) {
    matrix(vectors, 'Column vectors');
    return vectors[0].map((_, i) => vectors.map(vector => vector[i]));
  }
  function lookup(embeddings, token) {
    const vector = typeof token === 'string' && Object.hasOwn(embeddings || {}, token) ? embeddings[token] : null;
    if (!Array.isArray(vector) || !vector.length || !vector.every(Number.isFinite)) throw new Error('Missing finite teaching embedding for token: ' + token);
    return [...vector];
  }
  function positionEncoding(position, width, base = 10000) {
    if (!Number.isSafeInteger(position) || position < 0 || !Number.isSafeInteger(width) || width < 2 ||
        width % 2 || !Number.isFinite(base) || base <= 1) throw new Error('Invalid sinusoidal encoding dimensions or position');
    return Array.from({length: width}, (_, dim) => {
      const angle = position / Math.pow(base, 2 * Math.floor(dim / 2) / width);
      return dim % 2 ? Math.cos(angle) : Math.sin(angle);
    });
  }
  function prepare(example) {
    const encoding = example.inputEncoding;
    const tokenId = token => {
      const id = example.tokenIds?.[token];
      if (encoding && (!Number.isSafeInteger(id) || id < 0)) throw new Error('Input formation needs a declared token ID');
      return id;
    };
    const embeddingFor = token => {
      const declared = lookup(example.tokenEmbeddings, token);
      if (!encoding) return declared;
      const vector = lookup(example.embeddingTable, String(tokenId(token)));
      if (vector.length !== declared.length || vector.some((value, i) => value !== declared[i])) throw new Error('Token ID lookup differs from the declared word embedding');
      return vector;
    };
    const embeddings = example.tokens.map(embeddingFor);
    if (encoding && (encoding.type !== 'sinusoidal-additive' ||
        !Array.isArray(encoding.sourcePositions) || encoding.sourcePositions.length !== embeddings.length ||
        !Array.isArray(encoding.queryPositions) || encoding.queryPositions.length !== example.queries.length)) {
      throw new Error('Additive input formation needs an explicit position for each source and query');
    }
    const makeInput = (embedding, position) => {
      const positionVector = encoding ? positionEncoding(position, embedding.length, encoding.base) : embedding.map(() => 0);
      return {embedding, position, positionVector, input: embedding.map((value, i) => value + positionVector[i])};
    };
    const sourceFormation = embeddings.map((embedding, i) => ({...makeInput(embedding, encoding?.sourcePositions[i]), token: example.tokens[i], tokenId: tokenId(example.tokens[i])}));
    const inputs = sourceFormation.map(item => item.input);
    matrix(inputs, 'Source inputs');
    const keys = inputs.map(x => project(example.projections?.W_K, x));
    const values = inputs.map(x => project(example.projections?.W_V, x));
    const queries = example.queries.map((query, i) => {
      const formation = makeInput(embeddingFor(query.token), encoding?.queryPositions[i]);
      return {...query, ...formation, tokenId: tokenId(query.token), vector: project(example.projections?.W_Q, formation.input)};
    });
    return {...example, embeddings, sourceFormation, inputs, keys, values, queries};
  }
  function attention(query, keys, values, allowed) {
    matrix(keys, 'K'); matrix(values, 'V');
    if (!Array.isArray(query) || query.length !== keys[0].length || !query.every(Number.isFinite)) throw new Error('Q and K key dimensions must match');
    if (keys.length !== values.length) throw new Error('K and V must have the same source positions');
    const dots = keys.map(key => key.reduce((sum, value, i) => sum + value * query[i], 0));
    const scores = dots.map(value => value / Math.sqrt(query.length));
    const normalized = softmax(scores, allowed);
    const contributions = values.map((row, i) => row.map(value => value * normalized.weights[i]));
    const context = values[0].map((_, col) => contributions.reduce((sum, row) => sum + row[col], 0));
    if (!context.every(Number.isFinite)) throw new Error('Attention output overflow');
    return {dots, scores, ...normalized, contributions, context};
  }
  function validateExample(example) {
    if (!Array.isArray(example.tokens) || example.tokens.length !== example.inputs?.length ||
        !example.tokens.every(token => typeof token === 'string' && token.length)) throw new Error('Source labels must match K/V rows');
    if (!Array.isArray(example.queries) || !example.queries.length) throw new Error('Missing queries');
    if (example.mode === 'self' && (example.queries.length !== example.tokens.length ||
        example.queries.some((query, i) => query.token !== example.tokens[i]) || example.inputEncoding &&
        example.inputEncoding.queryPositions?.some((position, i) => position !== example.inputEncoding.sourcePositions?.[i]))) {
      throw new Error('Self-attention queries must use the same input sequence and position order as K/V');
    }
    const prepared = prepare(example), ids = new Set();
    const close = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length &&
      a.every((value, i) => Array.isArray(value) ? close(value, b[i]) : Number.isFinite(b[i]) && Math.abs(value - b[i]) <= 1e-12);
    if (!close(prepared.inputs, example.inputs)) throw new Error('Source inputs must match their declared lookup and input formation');
    if (!close(prepared.keys, example.keys) || !close(prepared.values, example.values)) throw new Error('K/V must match their source projections');
    for (const [i, query] of prepared.queries.entries()) {
      if (typeof query.id !== 'string' || !query.id || ids.has(query.id) || typeof query.label !== 'string' || !query.label) throw new Error('Query IDs must be unique and labels nonempty');
      if (!close(query.input, example.queries[i].input)) throw new Error('Query input must match its declared lookup and input formation');
      if (!close(query.vector, example.queries[i].vector)) throw new Error('Q must match its source projection');
      ids.add(query.id); attention(query.vector, prepared.keys, prepared.values);
    }
    if (!ids.has(example.initialQuery)) throw new Error('Unknown initial query');
    if (example.mode !== undefined && !['cross', 'self'].includes(example.mode)) throw new Error('Unknown attention mode');
    if (example.mode === 'self' && (prepared.queries.length !== prepared.inputs.length ||
        prepared.queries.some((query, i) => query.token !== example.tokens[i] || !close(query.input, prepared.inputs[i]) ||
          query.position !== prepared.sourceFormation[i].position))) {
      throw new Error('Self-attention queries must use the same input sequence and position order as K/V');
    }
    return prepared;
  }
  const api = {attention, softmax, project, columns, lookup, positionEncoding, prepare, validateExample};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasAttentionMath = api;
})(globalThis);
