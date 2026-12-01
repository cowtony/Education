/* Source-agnostic SVG primitives for focused teaching diagrams. */
(function(root) {
  function el(tag, attrs = {}, value) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value));
    if (value !== undefined) {
      if (tag === 'text' && attrs.class !== 'lesson-token') (root.ModelAtlasMathText || require('./math-text')).set(node, value);
      else node.textContent = value;
    }
    return node;
  }
  function text(parent, value, x, y, cls = 'lesson-note', anchor = 'middle') {
    const node = el('text', {class: cls, x, y, 'text-anchor': anchor}, value); parent.append(node); return node;
  }
  function curve(parent, points, kind, attrs = {}) {
    let d = `M${points[0].x},${points[0].y}`;
    for (let i = 1; i < points.length; i += 3) d += 'C' + points.slice(i, i + 3).map(p => `${p.x},${p.y}`).join(' ');
    parent.append(el('path', {class: 'lesson-edge-halo', d, fill: 'none', style: 'fill:none'}));
    const side = (a, b) => Math.abs(a.x - b.x) < .001 ? a.y < b.y ? 'top' : 'bottom' : a.x < b.x ? 'left' : 'right';
    const path = el('path', {class: 'lesson-edge ' + kind, 'data-kind': kind,
      'data-from-side': side(points[1], points[0]), 'data-to-side': side(points.at(-2), points.at(-1)),
      d, fill: 'none', style: 'fill:none', ...attrs});
    parent.append(path);
    const end = points.at(-1), control = points.at(-2), angle = Math.atan2(end.y - control.y, end.x - control.x) * 180 / Math.PI;
    parent.append(el('path', {class: 'lesson-arrow ' + kind, d: 'M-7,-3.5L0,0L-7,3.5Z', transform: `translate(${end.x},${end.y}) rotate(${angle})`}));
    return path;
  }
  function activate(node, callback) {
    node.setAttribute('role', 'button'); node.setAttribute('tabindex', '0'); node.style.pointerEvents = 'all';
    const invoke = event => { event.preventDefault(); event.stopPropagation(); callback(); };
    node.addEventListener('click', invoke);
    node.addEventListener('keydown', event => { if (['Enter', ' '].includes(event.key)) invoke(event); });
  }
  function matrix(parent, id, label, values, x, y, {cell = 18, role = 'input', numbers = false, labels = true, rowRoles = []} = {}) {
    const rows = values.length, cols = values[0]?.length;
    if (!cols || !values.every(row => row.length === cols && row.every(Number.isFinite))) throw new Error('Lesson matrix needs finite rectangular values');
    const tensors = root.ModelAtlasTensorGlyph || require('./tensor-glyph');
    const geometry = tensors.plan([rows, cols], {width: cols * (cell + 2) - 2, height: rows * (cell + 2) - 2,
      maxCell: cell, displayShape: [rows, cols]});
    const group = el('g', {class: 'attention-matrix ' + role, 'data-matrix': id, 'data-shape': rows + ',' + cols,
      'data-values': JSON.stringify(values), transform: 'translate(' + x + ',' + y + ')'});
    group.append(el('rect', {width: geometry.width, height: geometry.height, fill: 'transparent'}));
    if (labels) text(group, label + ' [' + rows + ',' + cols + ']', geometry.width / 2, -15, 'attention-matrix-title');
    for (const item of geometry.cells) {
      const block = el('g', {class: rowRoles[item.row] ? 'attention-matrix ' + rowRoles[item.row] : ''});
      const value = values[item.row][item.col];
      const rect = el('rect', {class: 'attention-cell', x: item.x, y: item.y, width: geometry.cell, height: geometry.cell, rx: 2,
        'data-row': item.row, 'data-column': item.col, 'data-value': value});
      rect.append(el('title', {}, label + '[' + item.row + ',' + item.col + '] = ' + value));
      block.append(rect);
      if (numbers) {
        const formatted = String(Number(value.toFixed(3)));
        const valueText = text(block, value !== 0 && +formatted === 0 ? '≈0' : formatted,
          item.x + cell / 2, item.y + cell / 2 + 4, 'attention-value');
        valueText.style.fontSize = Math.min(12, (cell - 4) / (formatted.length * .62)) + 'px';
      }
      group.append(block);
    }
    parent.append(group);
    return {group, ...geometry};
  }
  const api = {el, text, curve, activate, matrix};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasLessonSVG = api;
})(globalThis);
