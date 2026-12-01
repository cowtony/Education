/* Compact operators keep their source semantics in inspectable metadata. */
(function(root) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  function plan(node) {
    if (node.operator?.type === 'concat') return {width: Math.max(180, node.operator.inputs.length * 48), height: 64, shape: node.shape};
    const symbol = node.operator?.type === 'add' ? '+' : node.elementwise?.style === 'circle' ? '×' : null;
    if (!symbol) throw new Error('Unsupported arithmetic operator');
    return {size: 72, symbol, shape: node.shape};
  }
  function draw(parent, node, {showShape = true} = {}) {
    const result = plan(node), center = result.size / 2;
    function append(tag, attrs, text) {
      const element = document.createElementNS(NS, tag);
      for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value);
      if (text !== undefined) element.textContent = text;
      parent.append(element);
      return element;
    }
    if (node.operator?.type === 'concat') {
      const {width, height} = result, inputs = node.operator.inputs;
      const group = append('g', {class: 'concat-operator', 'data-operator': 'concat',
        'data-real-shape': node.shape, role: 'img',
        'aria-label': `Concat along the last axis, in order: ${inputs.join(', ')}. Output ${node.shape}.`});
      const add = (tag, attrs, text) => {
        const element = append(tag, attrs, text); group.append(element); return element;
      };
      add('rect', {class:'node-body', width, height, rx:8});
      add('text', {class:'concat-operator-title', x:width/2, y:22, 'text-anchor':'middle'}, 'Concat');
      if (showShape) add('text', {class:'arithmetic-shape', x:width/2, y:41, 'text-anchor':'middle'}, node.shape);
      inputs.forEach((source, index) => {
        const segment = add('rect', {class:'concat-operator-segment', 'data-source':source,
          x:index*width/inputs.length+2, y:50, width:width/inputs.length-4, height:12, rx:3,
          fill:['#b5cfc4','#accbe0','#cad5de'][index%3]});
        const title = document.createElementNS(NS,'title'); title.textContent=source; segment.append(title);
      });
      return {...result,group};
    }
    append('circle', {class: 'node-body arithmetic-operator-body', cx: center, cy: center, r: center});
    const type = node.operator?.type || 'multiply';
    const group = append('g', {class: 'arithmetic-operator', 'data-operator': type,
      'data-real-shape': result.shape, role: 'img',
      'aria-label': `${node.title}: ${type === 'add' ? 'addition' : 'elementwise multiplication'}. Output shape ${node.shape}.`});
    const symbol = document.createElementNS(NS, 'text');
    for (const [key, value] of Object.entries({class: 'arithmetic-symbol', x: center,
      y: showShape ? 30 : center, 'text-anchor': 'middle', 'dominant-baseline': 'central'})) symbol.setAttribute(key, value);
    symbol.textContent = result.symbol; group.append(symbol);
    if (showShape) {
      const shape = document.createElementNS(NS, 'text');
      for (const [key, value] of Object.entries({class: 'arithmetic-shape', x: center, y: 54,
        'text-anchor': 'middle'})) shape.setAttribute(key, value);
      shape.textContent = node.shape; group.append(shape);
    }
    return {...result, group};
  }
  const api = {plan, draw};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasOperatorGlyph = api;
})(globalThis);
