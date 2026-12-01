/* Scalar chain rule and a selected entry of the verified matrix BPTT example. */
(function(root) {
  'use strict';
  function scalar({x, weight, bias, target, learningRate}) {
    const z = x * weight + bias, prediction = Math.tanh(z);
    const loss = .5 * (prediction - target) ** 2;
    const gPrediction = prediction - target, localTanh = 1 - prediction ** 2;
    const gZ = gPrediction * localTanh;
    return {z, prediction, loss, gPrediction, localTanh, gZ,
      gWeight: x * gZ, gBias: gZ, gInput: weight * gZ,
      nextWeight: weight - learningRate * x * gZ};
  }
  function entry(example, row, column) {
    if (!Number.isInteger(row) || !Number.isInteger(column) || row < 0 || row >= example.kernel.length || column < 0 || column >= example.hiddenDim) throw new Error('Invalid kernel entry');
    const contributions = example.result.steps.map(step => ({time: step.time, value: step.gradKernel[row][column]}));
    const total = contributions.reduce((sum, contribution) => sum + contribution.value, 0);
    const weight = example.kernel[row][column];
    return {contributions, total, weight, nextWeight: weight - example.learningRate * total};
  }
  const sharedGraph = [
    {id: 'u', label: 'u', symbol: '×', op: 'multiply', inputs: ['w', 'x1'], localNames: ['x₁', 'w']},
    {id: 'v', label: 'v', symbol: '×', op: 'multiply', inputs: ['w', 'x2'], localNames: ['x₂', 'w']},
    {id: 's', label: 's', symbol: '+', op: 'add', inputs: ['u', 'v'], localNames: ['1', '1']},
    {id: 'prediction', label: 'ŷ', symbol: '+', op: 'add', inputs: ['s', 'b'], localNames: ['1', '1']},
    {id: 'residual', label: 'r', symbol: '−', op: 'subtract', inputs: ['prediction', 'y'], localNames: ['1', '−1']},
    {id: 'loss', label: 'L', symbol: 'r²', op: 'square', inputs: ['residual'], localNames: ['2r']},
  ];
  function sharedScalar({x1, x2, weight, bias, target, activation = 'none', architecture, outputWeight, outputBias}) {
    if (architecture !== undefined && architecture !== 'two-layer') throw new Error('Unsupported scalar architecture');
    const twoLayer = architecture === 'two-layer';
    if (!['none', 'relu', 'sigmoid'].includes(activation)) throw new Error('Unsupported scalar activation');
    const graph = twoLayer ? [
      {...sharedGraph[0], localNames: ['x₁', 'w₁']}, {...sharedGraph[1], localNames: ['x₂', 'w₁']}, sharedGraph[2],
      {...sharedGraph[3], id: 'z1', label: 'z₁'},
      {id: 'hidden', label: 'h', symbol: 'ReLU', op: 'relu', inputs: ['z1'], localNames: ['ReLU′(z₁)']},
      {id: 'scaled', label: 't', symbol: '×', op: 'multiply', inputs: ['hidden', 'w2'], localNames: ['w₂', 'h']},
      {id: 'z2', label: 'z₂', symbol: '+', op: 'add', inputs: ['scaled', 'b2'], localNames: ['1', '1']},
      {id: 'prediction', label: 'ŷ', symbol: 'Sigmoid', op: 'sigmoid', inputs: ['z2'], localNames: ['ŷ(1−ŷ)']},
      ...sharedGraph.slice(4),
    ] : activation === 'none' ? sharedGraph : [
      ...sharedGraph.slice(0, 3), {...sharedGraph[3], id: 'z', label: 'z'},
      {id: 'prediction', label: 'ŷ', symbol: activation === 'relu' ? 'ReLU' : 'σ', op: activation, inputs: ['z'],
        localNames: [activation === 'relu' ? 'ReLU′(z)' : 'ŷ(1−ŷ)']}, ...sharedGraph.slice(4),
    ];
    const values = {x1, x2, w: weight, b: bias, y: target};
    if (twoLayer) Object.assign(values, {w2: outputWeight, b2: outputBias});
    if (!Object.values(values).every(value => typeof value === 'number' && Number.isFinite(value))) throw new Error('Scalar inputs must be finite numbers');
    const edges = [];
    for (const node of graph) {
      const [a, b] = node.inputs.map(id => values[id]);
      let value, derivatives;
      if (node.op === 'sigmoid') {
        const e = Math.exp(-Math.abs(a));
        value = a >= 0 ? 1 / (1 + e) : e / (1 + e);
        derivatives = [e / (1 + e) ** 2]; // Stable even when the rounded output is 1.
      } else if (node.op === 'relu') {
        value = Math.max(0, a); derivatives = [a > 0 ? 1 : 0]; // Use the standard zero subgradient at z=0.
      } else {
        derivatives = node.op === 'multiply' ? [b, a] : node.op === 'add' ? [1, 1] : node.op === 'subtract' ? [1, -1] : [2 * a];
        value = node.op === 'multiply' ? a * b : node.op === 'add' ? a + b : node.op === 'subtract' ? a - b : a * a;
      }
      values[node.id] = value;
      node.inputs.forEach((from, index) => edges.push({from, to: node.id, local: derivatives[index], localName: node.localNames[index]}));
    }
    const gradients = Object.fromEntries(Object.keys(values).map(id => [id, id === 'loss' ? 1 : 0]));
    for (const node of [...graph].reverse()) for (const edge of edges.filter(edge => edge.to === node.id)) {
      edge.contribution = gradients[node.id] * edge.local;
      gradients[edge.from] += edge.contribution;
    }
    if (![...Object.values(values), ...Object.values(gradients)].every(Number.isFinite)) throw new Error('Scalar calculation overflow');
    const parameters = [{field: 'weight', key: 'w', label: twoLayer ? 'w₁' : 'w'}, {field: 'bias', key: 'b', label: twoLayer ? 'b₁' : 'b'}];
    if (twoLayer) parameters.push({field: 'outputWeight', key: 'w2', label: 'w₂'}, {field: 'outputBias', key: 'b2', label: 'b₂'});
    return {values, gradients, edges, activation, architecture: twoLayer ? 'two-layer' : 'single-layer', parameters,
      operations: graph.map(node => ({...node, inputs: node.inputs.slice(), localNames: node.localNames.slice()})),
      weightContributions: edges.filter(edge => edge.from === 'w').map(edge => ({via: edge.to, value: edge.contribution, local: edge.local}))};
  }
  const api = {scalar, entry, sharedScalar};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasBackpropMath = api;
})(globalThis);
