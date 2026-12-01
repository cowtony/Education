/* A LayerNorm disclosure explains the reduction axis, not just the result shape. */
(function(root) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  function plan(node, {width = 464} = {}) {
    if (node.operator?.type !== 'layernorm') throw new Error('Expected a LayerNorm descriptor');
    return {width, height: node.operator.affineTokens ? 380 : 356};
  }
  function draw(parent, node, options = {}) {
    const p = plan(node, options), c = node.operator;
    function add(tag, attrs, text, target = parent) {
      const e = document.createElementNS(NS, tag);
      for (const [key, value] of Object.entries(attrs)) e.setAttribute(key, value);
      if (text !== undefined) e.textContent = text;
      target.append(e); return e;
    }
    const g = add('g', {class: 'normalization-detail', 'data-axis': c.axis,
      'data-width': c.width, role: 'img',
      'aria-label': `LayerNorm over the last ${c.width} features independently at each leading index. Statistics do not mix tokens or samples.`});
    const text = (cls, value, x, y) => add('text', {class: cls, x, y}, value, g);
    text('norm-heading', `Normalize across ${c.width} features`, 0, 16);
    text('norm-caption', 'Each token / sample has its own mean and variance.', 0, 37);
    const x = 86, cell = 22, gap = 4, count = Math.min(c.width, 8), gridWidth = count * (cell + gap) - gap;
    for (let row = 0; row < 2; row++) {
      const y = 62 + row * 31;
      text('norm-caption', row ? 'Another row' : 'One row', 0, y + 15);
      for (let col = 0; col < count; col++) add('rect', {
        class: 'norm-axis-cell', x: x + col * (cell + gap), y, width: cell, height: 20,
        rx: 3, fill: row ? '#e4eceb' : '#d0e4df', stroke: row ? '#b3c9c3' : '#568c7e',
      }, undefined, g);
      text('norm-caption', row ? 'separate μ, variance' : 'one μ, variance', x + gridWidth + 14, y + 15);
    }
    add('path', {class: 'norm-axis-bracket', d: `M ${x} 119 v 7 h ${gridWidth} v -7`,
      fill: 'none', stroke: '#568c7e', 'stroke-width': 1.5}, undefined, g);
    add('text', {class: 'norm-caption', x: x + gridWidth / 2, y: 144, 'text-anchor': 'middle'},
      `Last axis: ${c.width}`, g);
    text('norm-caption', 'Not across the batch (unlike BatchNorm).', 0, 168);
    add('line', {x1: 0, x2: p.width, y1: 181, y2: 181, stroke: '#dbe3df'}, undefined, g);
    text('norm-formula', c.inputDivisor === 1 ? 'z = x' : `z = x / ${c.inputDivisor}`, 0, 205);
    text('norm-caption', `μ = mean(z), variance = mean((z − μ)²)`, 0, 230);
    text('norm-formula', 'ẑ = (z − μ) / √(variance + ε)', 0, 256);
    text('norm-formula', c.affine ? 'y = γ ⊙ ẑ + β' : 'y = ẑ', 0, 282);
    const affineShape = c.affineTokens ? `[${c.affineTokens},1,${c.width}]` : `[${c.width}]`;
    text('norm-caption', c.affine ? `Trainable γ, β: ${affineShape} each. γ scales; β shifts.` : 'No trainable affine parameters.', 0, 306);
    text('norm-caption', c.affine ? c.affineTokens ? 'Independent per token; shared across samples.' : 'Shared across tokens / samples.' : 'Statistics are computed from the current input.', 0, 328);
    text('norm-caption', `ε = ${c.epsilon} · Statistics: ${c.statisticsDtype} · Shape unchanged`, 0, 352);
    if (c.affineTokens) text('norm-caption', `Compute [${c.affineTokens},B,${c.width}]; transpose back to ${node.shape}.`, 0, 376);
    return {...p, group: g};
  }
  const api = {plan, draw};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasNormalizationGlyph = api;
})(globalThis);
