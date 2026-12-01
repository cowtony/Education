/* One source encoder, one causal decoder, one vocabulary head; column-vector convention. */
(function(root) {
  const attention = root.ModelAtlasAttentionMath || require('./attention-math');
  const multihead = root.ModelAtlasMultiHeadMath || require('./multihead-math');
  const encoder = root.ModelAtlasEncoderMath || require('./encoder-math');
  function compute(example) {
    if (example.mode !== 'transformer' || example.decoder?.normOrder !== 'post' || example.decoder.causal !== true) {
      throw new Error('This fixture requires a causal Post-Norm decoder');
    }
    const parameterIds = [example.encoder?.attention, example.decoder.selfAttention, example.decoder.crossAttention]
      .flatMap(parameters => (parameters?.heads || []).flatMap(head => Object.values(head.projections || {}).map(p => p.id))
        .concat(parameters?.outputProjection?.id));
    if (parameterIds.length !== 21 || parameterIds.some(id => typeof id !== 'string' || !id) ||
        new Set(parameterIds).size !== parameterIds.length) throw new Error('All attention sublayers must have independent parameter identities');
    const source = encoder.compute(example.encoder), target = example.decoder;
    if (!Array.isArray(target.tokens) || target.tokens.length !== 3 || !Array.isArray(target.positions) ||
        target.positions.length !== 3 || target.tokens[0].word !== '<BOS>') throw new Error('Expected three declared decoder prefix tokens beginning with BOS');
    if (new Set(target.positions).size !== 3 || target.positions.some((value, i) => value !== i)) throw new Error('Decoder positions must be ordered from zero for this causal fixture');
    const embeddings = target.tokens.map(token => {
      if (target.vocabulary?.[token.word] !== token.id || !Number.isSafeInteger(token.id) || token.id < 0) {
        throw new Error('Decoder token IDs must match their vocabulary');
      }
      const value = attention.lookup(target.embeddingTable, String(token.id));
      if (value.length !== 4) throw new Error('Decoder embedding width must be four');
      return value;
    });
    const positional = target.positions.map(pos => attention.positionEncoding(pos, 4, example.encoder.positionBase));
    const inputs = embeddings.map((e, i) => e.map((value, dim) => value + positional[i][dim]));
    const masked = multihead.fromStreams(target.selfAttention, inputs, inputs, {causal: true});
    const residual1 = encoder.addColumns(inputs, masked.outputs);
    const norm1 = residual1.map(x => encoder.layerNorm(x, target.norm1)), hidden1 = norm1.map(x => x.output);
    const cross = multihead.fromStreams(target.crossAttention, hidden1, source.outputs);
    const residual2 = encoder.addColumns(hidden1, cross.outputs);
    const norm2 = residual2.map(x => encoder.layerNorm(x, target.norm2)), hidden2 = norm2.map(x => x.output);
    const ffn = hidden2.map(x => encoder.feedForward(x, target.ffn));
    const residual3 = encoder.addColumns(hidden2, ffn.map(x => x.output));
    const norm3 = residual3.map(x => encoder.layerNorm(x, target.norm3)), outputs = norm3.map(x => x.output);
    const vocabulary = example.outputVocabulary, readout = example.readout;
    if (!Array.isArray(vocabulary) || vocabulary.length !== 5 || new Set(vocabulary).size !== vocabulary.length ||
        !vocabulary.every(word => typeof word === 'string' && word.length) || !Array.isArray(readout?.weight) ||
        readout.weight.length !== vocabulary.length || readout.weight.some(row => !Array.isArray(row) || row.length !== 4) ||
        !Array.isArray(readout.bias) || readout.bias.length !== vocabulary.length || !readout.bias.every(Number.isFinite)) {
      throw new Error('Vocabulary head must map four features to five declared output tokens');
    }
    const logits = outputs.map(x => attention.project(readout.weight, x).map((value, i) => value + readout.bias[i]));
    const probabilities = logits.map(values => attention.softmax(values).weights);
    const queries = target.tokens.map((token, i) => ({
      id: 'position-' + i, label: 'Target ' + i + ' · after ' + token.word,
    }));
    if (!queries.some(query => query.id === example.initialQuery)) throw new Error('Unknown initial decoder position');
    return {source, embeddings, positional, inputs, masked, residual1, norm1, hidden1, cross,
      residual2, norm2, hidden2, ffn, residual3, norm3, outputs, logits, probabilities, queries};
  }
  const api = {compute};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasTransformerMath = api;
})(globalThis);
