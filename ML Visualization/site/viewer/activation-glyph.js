/* Compact operator diagrams, without worked examples or runtime data. */
(function(root) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const titles = {relu: 'ReLU', sigmoid: 'Sigmoid', silu: 'SiLU', smelu: 'SmeLU', tanh: 'tanh', softmax: 'Softmax'};
  function checkBeta(beta) {
    if (!Number.isFinite(beta) || beta <= 0) throw new Error('SmeLU needs a finite positive beta from source');
    return beta;
  }
  function sigmoid(x) {
    const exp = Math.exp(x < 0 ? x : -x);
    return x < 0 ? exp / (1 + exp) : 1 / (1 + exp);
  }
  function shapeOf(node) {
    return node.tensors?.find(spec => spec.role === 'output')?.shape ||
      node.shape.slice(1, -1).split(',').map(value => /^\d+$/.test(value.trim()) ? Number(value) : value.trim());
  }
  function evaluate(type, values, {beta} = {}) {
    if (!Array.isArray(values) || !values.length || !values.every(Number.isFinite)) throw new Error('Activation example needs finite values');
    if (type === 'relu') return {input: [...values], output: values.map(x => Math.max(0, x))};
    if (type === 'tanh') return {input: [...values], output: values.map(Math.tanh)};
    if (type === 'sigmoid') return {input: [...values], output: values.map(sigmoid)};
    if (type === 'silu') return {input: [...values], output: values.map(x => x * sigmoid(x))};
    if (type === 'smelu') {
      checkBeta(beta);
      return {input: [...values], output: values.map(x =>
        x <= -beta ? 0 : x >= beta ? x : (x + beta) ** 2 / (4 * beta))};
    }
    if (type !== 'softmax') throw new Error('Unsupported activation');
    const max = Math.max(...values), shifted = values.map(x => x - max);
    const weights = shifted.map(Math.exp), sum = weights.reduce((a, b) => a + b, 0);
    return {input: [...values], shifted, weights, sum, output: weights.map(x => x / sum)};
  }
  function plan(node, {width = 600} = {}) {
    const type = node.activation?.type;
    if (!titles[type]) throw new Error('Unsupported activation');
    if (!Number.isFinite(width) || width < 240) throw new Error('Activation diagram needs at least 240px');
    const beta = type === 'smelu' ? checkBeta(node.activation.beta) : undefined;
    const formulas = type === 'silu' ? ['SiLU(g) = g · sigmoid(g)', 'sigmoid(g) = 1 / (1 + exp(−g))'] :
      type === 'sigmoid' ? ['sigmoid(x) = 1 / (1 + exp(−x))'] :
      type === 'smelu' ? ['SmeLU(x) = 0, x ≤ −β', 'SmeLU(x) = (x + β)² / (4β), |x| < β',
        'SmeLU(x) = x, x ≥ β', `β = ${beta}`] : [];
    return {type, width, height: Math.max(160, 152 + formulas.length * 18), formulas, beta};
  }
  function el(tag, attributes, text) {
    const element = document.createElementNS(NS, tag);
    Object.entries(attributes || {}).forEach(([key, value]) => element.setAttribute(key, value));
    if (text !== undefined) element.textContent = text;
    return element;
  }
  function text(parent, content, x, y, cls = 'activation-label', anchor = 'middle') {
    parent.append(el('text', {x, y, 'class': cls, 'text-anchor': anchor}, content));
  }
  function drawRelu(parent, result) {
    const {width, height} = result;
    const originX = width / 2, originY = height - 28;
    const extent = Math.min(84, (width - 52) / 2);
    const graph = el('g', {'class': 'relu-plot', role: 'img', 'aria-label': 'ReLU curve: negative inputs map to zero; positive inputs are unchanged.'});
    graph.append(el('path', {'class': 'activation-axis',
      d: `M ${originX - extent} ${originY} H ${originX + extent} M ${originX} ${originY + 8} V 24`}));
    text(graph, 'x', originX + extent + 12, originY + 4);
    text(graph, 'y', originX, 14);
    text(graph, '0', originX - 10, originY + 16, 'activation-tick');
    graph.append(el('path', {'class': 'activation-curve',
      d: `M ${originX - extent} ${originY} L ${originX} ${originY} L ${originX + extent} ${originY - extent}`}));
    parent.append(graph);
  }
  function drawSoftmax(parent, {width}) {
    const center = width / 2, bandWidth = 164;
    const output = el('g', {'class': 'softmax-output'});
    output.append(el('rect', {'class': 'activation-vector activation-output-vector', x: center - bandWidth / 2, y: 21, width: bandWidth, height: 30, rx: 4}));
    text(output, 'Probabilities p', center, 41);
    parent.append(output);
    parent.append(el('path', {'class': 'activation-arrow', d: `M ${center} 97 V 61 m -4 6 l 4 -6 l 4 6`}));
    const input = el('g', {'class': 'softmax-input'});
    input.append(el('rect', {'class': 'activation-vector activation-input-vector', x: center - bandWidth / 2, y: 107, width: bandWidth, height: 30, rx: 4}));
    text(input, 'logits z', center, 127);
    parent.append(input);
  }
  function draw(parent, node, options = {}) {
    const result = plan(node, options), type = result.type;
    const shape = shapeOf(node), title = titles[type];
    const group = el('g', {'class': `activation-operation activation-${type}`, 'data-activation': type,
      ...(type === 'smelu' ? {'data-beta': result.beta} : {}),
      'data-real-shape': shape.join(','), role: 'img',
      'aria-label': `${title}: ${type === 'softmax' ? 'logits converted to probabilities' : 'function curve'}. Input and output shape: [${shape.join(',')}].`});
    if (type === 'relu') drawRelu(group, result);
    else if (type === 'softmax') drawSoftmax(group, result);
    else drawMini(group, type, {x: result.width / 2 - 84, y: 18, width: 168, height: 120, showLabel: false,
      beta: result.beta});
    result.formulas.forEach((formula, i) => text(group, formula, result.width / 2,
      161 + i * 18, 'activation-formula'));
    parent.append(group);
    return {group, ...result};
  }
  function miniPlan(type, {width = 32, height = 24, derivative = false, beta} = {}) {
    if (!['tanh', 'relu', 'sigmoid', 'silu', 'smelu'].includes(type)) throw new Error('Unsupported mini activation');
    if (![width, height].every(value => Number.isFinite(value) && value >= 16)) throw new Error('Invalid mini activation bounds');
    const extent = type === 'sigmoid' ? 6 : type === 'silu' ? 4 : type === 'smelu' ? checkBeta(beta) * 4 : 3;
    if (!Number.isFinite(extent)) throw new Error('Invalid activation plot extent');
    const samples = Array.from({length: 33}, (_, i) => -extent + i * extent * 2 / 32);
    const outputs = evaluate(type, samples, {beta}).output;
    const values = derivative ? outputs.map((value, i) => type === 'relu' ? samples[i] === 0 ? null : Number(samples[i] > 0) :
      type === 'sigmoid' ? value * (1 - value) : type === 'smelu' ?
        samples[i] <= -beta ? 0 : samples[i] >= beta ? 1 : (samples[i] + beta) / (2 * beta) : type === 'silu' ?
        sigmoid(samples[i]) + samples[i] * sigmoid(samples[i]) * (1 - sigmoid(samples[i])) : 1 - value * value) : outputs;
    const centered = type === 'tanh' && !derivative, axisY = centered ? height / 2 : height - 2;
    const maximum = type === 'silu' ? derivative ? 1.1 : extent :
      derivative && type === 'sigmoid' ? .25 : ['relu', 'smelu'].includes(type) && !derivative ? extent : 1;
    const minimum = type === 'silu' ? derivative ? -.1 : -.5 : 0;
    const scaleY = centered ? height / 2 - 2 : (height - 4) / (maximum - minimum);
    const zeroY = type === 'silu' ? height - 2 + minimum * scaleY : axisY;
    const points = samples.map((x, i) => ({x: (x + extent) / (extent * 2) * width, y: values[i] === null ? null : zeroY - values[i] * scaleY}));
    const kink = derivative && type === 'relu';
    const segments = kink ? [[{x: 0, y: axisY}, {x: width / 2, y: axisY}],
      [{x: width / 2, y: axisY - scaleY}, {x: width, y: axisY - scaleY}]] : [points];
    return {width, height, axisY: zeroY, samples, values, points, segments, derivative, maximum, kink, beta};
  }
  function drawMini(parent, type, {x = 0, y = 0, showLabel = true, ...options} = {}) {
    const result = miniPlan(type, options), offset = showLabel ? type === 'sigmoid' ? 50 : 32 : 0;
    const title = titles[type];
    const descriptions = result.derivative ? {tanh: "tanh'(x) = 1 - tanh(x)^2, maximum 1 at zero",
      relu: "ReLU'(x) is 0 for x<0 and 1 for x>0; undefined at x=0. Open endpoints mark the discontinuity. This demo uses the zero subgradient at x=0",
      silu: "SiLU'(x) = sigmoid(x) + x*sigmoid(x)*(1-sigmoid(x))",
      smelu: `SmeLU'(x) is 0 below -beta, (x+beta)/(2 beta) inside, and 1 above beta; beta=${result.beta}`,
      sigmoid: "sigmoid'(x) = sigmoid(x)(1-sigmoid(x)), maximum 0.25 at zero, tending to zero at both tails"} : {tanh: 'y = tanh(x), monotonic through zero and bounded by -1 and 1',
      relu: 'y = max(0,x), zero for negative inputs and unchanged for positive inputs',
      sigmoid: 'y = 1 / (1 + exp(-x)), an S curve between 0 and 1, with y=0.5 at x=0',
      silu: 'y = x*sigmoid(x), a smooth gate with a small negative dip and near-linear positive tail',
      smelu: `y = (x+beta)^2/(4 beta) for |x|<beta, and ReLU outside; beta=${result.beta}`};
    const description = `${title}: ${descriptions[type]}. ${result.derivative ? 'Local derivative' : 'Function'} shape, not the total loss gradient.`;
    const group = el('g', {class: 'activation-mini', 'data-activation': type, 'data-curve-kind': result.derivative ? 'derivative' : 'function',
      'data-y-max': result.maximum, transform: `translate(${x},${y})`, role: 'img', 'aria-label': description});
    if (type === 'smelu') group.setAttribute('data-beta', result.beta);
    group.append(el('title', {}, description));
    if (showLabel) text(group, title + (result.derivative ? '′' : ''), 0, result.height / 2 + 4, 'activation-mini-label', 'start');
    const plot = el('g', {class: 'activation-mini-plot', transform: `translate(${offset},0)`});
    plot.append(el('path', {class: 'activation-mini-axis', fill: 'none', style: 'fill:none',
      d: `M0,${result.axisY}H${result.width}M${result.width / 2},0V${result.height}`}));
    plot.append(el('path', {class: 'activation-mini-curve', fill: 'none', style: 'fill:none',
      d: result.segments.map(points => points.map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join('')).join('')}));
    if (result.kink) {
      for (const point of [result.segments[0].at(-1), result.segments[1][0]]) plot.append(el('circle', {
        class: 'activation-mini-open', cx: point.x, cy: point.y, r: 1.6}));
      text(plot, '0', -14, result.axisY + 2, 'activation-mini-tick', 'end');
      text(plot, '1', -14, result.segments[1][0].y + 4, 'activation-mini-tick', 'end');
      group.setAttribute('data-zero-subgradient', '0');
    }
    group.append(plot); parent.append(group);
    return {group, ...result};
  }
  function badgePlan(node, {size = 104} = {}) {
    if (!titles[node.activation?.type]) throw new Error('Unsupported activation badge');
    if (node.activation.type === 'smelu') checkBeta(node.activation.beta);
    if (!Number.isFinite(size) || size < 56) throw new Error('Activation badge needs at least 56px');
    return {size, shape: shapeOf(node)};
  }
  function drawBadge(parent, node, {showShape = true, size = 104} = {}) {
    const {shape} = badgePlan(node, {size}), center = size / 2;
    parent.append(el('circle', {class: 'node-body activation-operator-body', cx: center, cy: center, r: center}));
    const group = el('g', {class: 'node-header activation-operator', 'data-operator': node.activation.type, 'data-real-shape': shape.join(',')});
    text(group, titles[node.activation.type], center, size * .26, 'node-title activation-operator-title');
    if (node.activation.type !== 'softmax') drawMini(group, node.activation.type, {x: center - 17, y: size * .36, width: 34, height: size < 84 ? 20 : 24,
      showLabel: false, beta: node.activation.beta});
    else {
      const symbolic = el('g', {class: 'softmax-symbol', role: 'img', 'aria-label': 'Logits become a normalized probability vector. Bars are schematic; the shape label is authoritative.'});
      for (const [side, heights] of [[0, [5, 14, 9]], [1, [3, 16, 7]]]) heights.forEach((height, i) => symbolic.append(el('rect', {
        class: side ? 'softmax-symbol-probability' : 'softmax-symbol-logit', x: 24 + side * 38 + i * 6, y: 62 - height, width: 4, height, rx: 1})));
      symbolic.append(el('path', {class: 'activation-mini-axis', fill: 'none', style: 'fill:none', d: 'M44,52H57m-3,-3l3,3l-3,3'}));
      group.append(symbolic);
    }
    if (showShape) text(group, `[${shape.join(',')}]`, center, size * .79, 'node-shape activation-operator-shape');
    parent.append(group);
    return {group, size};
  }
  const api = {evaluate, plan, draw, miniPlan, drawMini, badgePlan, drawBadge, shapeOf};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasActivationGlyph = api;
})(globalThis);
