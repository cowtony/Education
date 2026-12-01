/* Content-sized card headers, independent of model facts and graph placement. */
(function(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasCardLayout = api;
})(typeof window !== 'undefined' ? window : globalThis, function() {
  'use strict';
  const PADDING = 19;

  function wrap(text, width, measure, font, firstWidth = width) {
    const lines = [];
    let line = '';
    for (const char of text || '') {
      if (line && measure(line + char, font) > (lines.length ? width : firstWidth)) {
        const boundaries = [...line.matchAll(/[\s_/,-]/g)];
        const boundary = boundaries.at(-1)?.index + 1;
        const split = boundary > line.length / 2 ? boundary : line.length;
        lines.push(line.slice(0, split));
        line = line.slice(split);
      }
      line += char;
    }
    if (line) lines.push(line);
    return lines;
  }

  function plan(node, options) {
    const {measure, open = false, ordered = false, contract = ''} = options;
    const field = !!node.feature || (node.kind === 'feature' && !node.children.length && /^[\w]+_[\w]+$/.test(node.title));
    const compact = (field || node.semanticRole) && !open;
    const titleFont = {family: field && !open ? 'mono' : 'sans', size: field && !open ? ordered ? 12 : 14 : 17, weight: 600};
    const specs = [{cls: 'node-title', text: node.title, font: titleFont}];
    if (node.sub && !node.feature) specs.push({cls: 'node-sub', text: node.sub, font: {family: 'sans', size: 11, weight: 400}});
    if (node.shape && (!open || node.feature)) {
      const hash = node.feature ? ` · Hash ${node.feature.hashBuckets.toLocaleString('en-US')}` : '';
      specs.push({cls: 'node-shape', text: node.shape + hash, font: {family: 'mono', size: 10, weight: 400}});
    }
    if (!open && contract) specs.push({cls: 'node-contract', text: contract, font: {family: 'mono', size: 9, weight: 400}});
    const preferred = Math.max(...specs.map(spec => measure(spec.text, spec.font) + (compact && spec.cls === 'node-title' ? 40 : 0))) + PADDING * 2 + 4;
    const width = options.width || Math.ceil(Math.max(180, Math.min(field ? 360 : 340, preferred)));
    const rows = [];
    let y = compact ? 27 : 48;
    for (const spec of specs) {
      const available = width - PADDING * 2 - 4;
      const lines = wrap(spec.text, available, measure, spec.font, compact && spec.cls === 'node-title' ? available - 40 : available);
      rows.push({...spec, lines, x: PADDING, y});
      y += (lines.length - 1) * (spec.font.size + 4) + 22;
    }
    const last = rows.at(-1);
    const bottom = last.y + (last.lines.length - 1) * (last.font.size + 4);
    return {width, height: Math.max(compact ? 58 : 72, bottom + (compact ? 15 : 17)), compact, rows};
  }

  return {plan, wrap};
});
