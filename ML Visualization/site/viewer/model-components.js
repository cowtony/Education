/* Source-parameterized diagram parts, expanded by the same JS in browser and CLI. */
(function(root) {
  'use strict';
  const clone = value => JSON.parse(JSON.stringify(value));
  function swiglu(node) {
    const c = node.swiglu, prefix = c.prefix || node.id;
    for (const name of ['inputDim', 'hiddenDim']) {
      if (!Number.isSafeInteger(c[name]) || c[name] <= 0) throw new Error('SwiGLU needs positive ' + name);
    }
    if (c.tokens !== undefined && (!Number.isSafeInteger(c.tokens) || c.tokens <= 0)) throw new Error('Invalid SwiGLU token count');
    if (!['separate', 'packed'].includes(c.variant) || typeof c.bias !== 'boolean') throw new Error('SwiGLU must declare projection variant and bias');
    if (c.batchSymbol !== undefined && !['B', 'P'].includes(c.batchSymbol)) throw new Error('Invalid SwiGLU batch symbol');
    if (node.children.length) throw new Error('A SwiGLU component cannot also store generated children');
    const batch = c.batchSymbol || 'B', shape = width => `[${[batch, ...(c.tokens ? [c.tokens] : []), width].join(',')}]`;
    const id = suffix => c.ids?.[suffix] || prefix + '.' + suffix;
    const refs = c.projectionSources || node.sources;
    const make = (suffix, title, tensorShape, extra = {}) => ({
      id: id(suffix), title, kind: 'backbone', semanticRole: 'operation', shape: tensorShape,
      sub: '', description: '', analogy: '', caution: '', sources: clone(node.sources),
      children: [], ...extra,
    });
    function projection(branch, units) {
      const kernel = [...(c.tokens ? [c.tokens] : []), c.inputDim, units];
      const bias = c.biasShape || (c.tokens ? [c.tokens, 1, units] : [units]);
      const symbol = branch === 'packed' ? 'W_gate_up' : 'W_' + branch;
      const n = make(branch, c.tokens ? 'Dense · One token slice' : 'Dense', `${c.inputDim} → ${units}`, {
        sub: branch === 'packed' ? 'Packed Gate / Up projection' : branch === 'up' ? 'Up projection' : 'Gate projection',
        sources: clone(refs),
        facts: [['Kernel', JSON.stringify(kernel)], ['Each kernel', JSON.stringify(kernel)],
          ['Bias', c.bias ? JSON.stringify(bias) : 'None'], ['Stored bias', c.bias ? JSON.stringify(bias) : 'None'],
          ['Weight normalization', c.weightNormalization || 'Disabled'],
          ['Parameter identity', branch === 'packed' ? 'One packed matrix with distinct Gate / Up column slices' : 'W_up and W_gate are independent'],
          ['Parameter sharing', c.tokens ? `Independent weights per token (${c.tokens}); shared across samples` : 'Shared across positions/samples; Gate and Up are not tied']],
      });
      // Packed P is an unknown count; bias-free nodes do not invent a bias glyph.
      if (c.bias && batch === 'B') n.tensors = [
        {label: 'Input X', role: 'input', shape: ['B', c.inputDim]},
        {label: symbol, symbol, role: 'weight', shape: [c.inputDim, units], note: 'Full stored kernel: ' + JSON.stringify(kernel)},
        {label: 'b_' + branch, symbol: 'b_' + branch, role: 'bias', shape: [1, units],
          note: 'Broadcast across samples; stored bias: ' + JSON.stringify(bias)},
        {label: 'Output Y', role: 'output', shape: ['B', units]},
      ];
      if (!c.bias) n.caution = 'Bias-free projection; no bias tensor is drawn.';
      return n;
    }
    const silu = make('silu', 'SiLU', shape(c.hiddenDim), {activation: {type: 'silu', style: 'circle'},
      facts: [['Formula', 'g * sigmoid(g)']]});
    const product = make('product', 'SiLU(Gate) × Up', shape(c.hiddenDim),
      {elementwise: {operands: ['Up', 'SiLU(Gate)'], symbols: ['U', 'A'], style: 'circle'},
        facts: [['Operation', 'Elementwise product; not matrix multiplication']]});
    const edges = [], link = (a, b, label = '', toSide) => edges.push({
      from: a.id, to: b.id, label, loss: false, ...(toSide ? {toSide} : {})});
    let children, stages;
    if (c.variant === 'packed') {
      const packed = projection('packed', c.hiddenDim * 2);
      const split = make('split', 'Split Gate / Up', shape(c.hiddenDim) + ' each',
        {facts: [['Order', 'Gate, Up'], ['Axis', 'Last feature axis']]});
      children = [packed, split, silu, product];
      stages = [[packed.id], [split.id], [silu.id], [product.id]];
      link(packed, split); link(split, silu, 'Gate'); link(split, product, 'Up', 'left');
    } else {
      const up = projection('up', c.hiddenDim), gate = projection('gate', c.hiddenDim);
      children = [up, gate, silu, product];
      stages = [[up.id, gate.id], [silu.id], [product.id]];
      link(gate, silu); link(up, product, '', 'left');
    }
    link(silu, product, '', 'right');
    return {...node, children, internalEdges: edges,
      layout: {type: 'stages', stages, align: 'top',
        ...(c.variant === 'separate' ? {alignColumns: [[silu.id, id('gate')]]} : {})}};
  }
  function expand(model) {
    const result = clone(model);
    function visit(node) {
      const expanded = node.swiglu ? swiglu(node) : node;
      if (expanded.activation?.type === 'smelu') expanded.title = 'SmeLU';
      if (expanded.operator?.type === 'layernorm') {
        const c = expanded.operator;
        const implementation = expanded.title;
        expanded.title = 'LayerNorm';
        expanded.sub = c.inputDivisor !== 1 ? `Normalize x / ${c.inputDivisor}` : c.affineTokens ? 'Per-token affine parameters' : 'Normalize the last feature axis';
        expanded.facts = [...(expanded.facts || []),
          ['Source implementation', implementation],
          ['Normalization', `Last feature axis (${c.width} coordinates); each other index is independent`],
          ['Input', c.inputDivisor === 1 ? 'z = x' : `z = x / ${c.inputDivisor}`],
          ['Statistics', `${c.statisticsDtype}; population variance, epsilon = ${c.epsilon}`],
          ['Affine parameters', c.affine ? c.affineTokens ?
            `Trainable gamma [${c.affineTokens},1,${c.width}] and beta [${c.affineTokens},1,${c.width}]; independent per token, shared across samples` :
            `Trainable gamma [${c.width}] and beta [${c.width}], shared over leading axes` : 'None'],
          ['Formula', c.affine ? `y = gamma * (z - mean(z)) / sqrt(var(z) + ${c.epsilon}) + beta` :
            `y = (z - mean(z)) / sqrt(var(z) + ${c.epsilon})`]];
      }
      expanded.children = expanded.children.map(visit);
      return expanded;
    }
    for (const key of ['groups', 'training', 'parameters']) if (result[key]) result[key] = result[key].map(visit);
    return result;
  }
  function recurrentBatch(model, batch) {
    const result=clone(model), cell=result.groups.find(n=>n.recurrentCell&&!n.recurrentCell.type);
    if(!model.view?.batchSizes?.includes(batch)||!cell)throw new Error('Unsupported recurrent example batch');
    const c=cell.recurrentCell,old=c.batchSize,t=c.timeSteps,d=c.inputDim,h=c.hiddenDim;
    if(batch>c.tokenSequences.length)throw new Error('Batch exceeds the declared sentence fixture');
    c.batchSize=batch;c.tokenSequences=c.tokenSequences.slice(0,batch);
    cell.shape=`X [${batch},${t},${d}] → h_${t} [${batch},${h}]`;
    cell.sub=`Batch size ${batch} · `+c.tokenSequences.map(row=>row.join(' ')).join(' / ');
    const facts={'Initial state':`h_0 = zeros [${batch},${h}]`,'Input sequence':`[${batch},${t},${d}]`,'Batch size':String(batch)};
    cell.facts=cell.facts.map(([key,value])=>[key,facts[key]??value]);
    function visit(n) {
      for(const spec of n.tensors||[])if(['input','output'].includes(spec.role)&&spec.shape[0]===old)spec.shape[0]=batch;
      if(n!==cell)n.shape=n.shape.replaceAll(`[${old},`,`[${batch},`);
      n.children.forEach(visit);
    }
    result.groups.forEach(visit);
    result.note=result.note.replace(`Batch size ${old}`,`Batch size ${batch}`);
    return result;
  }
  const api = {swiglu, expand, recurrentBatch};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasComponents = api;
})(globalThis);
