/* Structural loss diagram only: no sample values or gradients are evaluated. */
(function(root) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  function plan(node, {width = 420} = {}) {
    if (!Number.isFinite(width) || width < 324) throw new Error('Loss diagram needs at least 324px');
    if (node.lossOperation?.type !== 'categorical_cross_entropy' || node.lossOperation.reduction !== 'sum') {
      throw new Error('Unsupported loss diagram');
    }
    const shape = node.lossOperation.shape;
    if (!Array.isArray(shape) || shape.length !== 2 || shape[0] !== 'B' || !Number.isSafeInteger(shape[1]) || shape[1] < 1) {
      throw new Error('Loss input shape must be [B,classes]');
    }
    return {width, height: 204, shape};
  }
  function el(tag, attributes, content) {
    const element = document.createElementNS(NS, tag);
    Object.entries(attributes || {}).forEach(([key, value]) => element.setAttribute(key, value));
    if (content !== undefined) element.textContent = content;
    return element;
  }
  function box(parent, role, label, shape, x, y, width, height = 32) {
    const group = el('g', {'class': `loss-operand loss-${role}`, 'data-loss-role': role, transform: `translate(${x},${y})`});
    group.append(el('rect', {'class': 'loss-box', width, height, rx: 4}));
    group.append(el('text', {'class': 'loss-label', x: width / 2, y: 21, 'text-anchor': 'middle'}, label));
    if (shape) group.append(el('text', {'class': 'loss-shape', x: width / 2, y: height + 17, 'text-anchor': 'middle'}, shape));
    parent.append(group);
  }
  function draw(parent, node, options = {}) {
    const result = plan(node, options), {width, shape} = result;
    const center = width / 2, operandWidth = 128, left = center - operandWidth - 14, right = center + 14;
    const group = el('g', {'class': 'loss-operation', 'data-reduction': node.lossOperation.reduction,
      'data-real-shape': shape.join(','), role: 'img',
      'aria-label': `Probabilities p and one-hot targets t are [${shape.join(',')}]. Cross entropy sums over samples and classes to produce scalar Loss.`});
    box(group, 'output', 'Loss  []', '', center - 52, 8, 104);
    group.append(el('path', {'class': 'loss-connection', d: `M ${center} 75 V 50 m -4 6 l 4 -6 l 4 6`}));
    box(group, 'reduction', '−Σ t · log(p)', '', center - 76, 79, 152);
    const inputCenter = operandWidth / 2;
    group.append(el('path', {'class': 'loss-connection',
      d: `M ${left + inputCenter} 143 V 126 H ${center} V 119 m -4 6 l 4 -6 l 4 6 M ${right + inputCenter} 143 V 126 H ${center}`}));
    const tensorShape = `[${shape.join(',')}]`;
    box(group, 'target', 'One-hot targets t', tensorShape, left, 147, operandWidth);
    box(group, 'prediction', 'Probabilities p', tensorShape, right, 147, operandWidth);
    parent.append(group);
    return {group, ...result};
  }
  const api = {plan, draw};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasLossGlyph = api;
})(globalThis);
