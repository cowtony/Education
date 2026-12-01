/* Time is horizontal; one parameter ribbon supplies every separate state update. */
(function(root) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const tensors = root.ModelAtlasTensorGlyph || (typeof module === 'object' ? require('./tensor-glyph') : null);
  const lstm = () => root.ModelAtlasLSTMGlyph || require('./lstm-glyph');
  const network = () => root.ModelAtlasRecurrentNetwork || require('./recurrent-network');
  const lstmCell = () => root.ModelAtlasLSTMCell || require('./lstm-cell-glyph');
  const parts = () => root.ModelAtlasRecurrentParts || require('./recurrent-parts');
  function plan(node, {width = 1044, expanded = true, openBanks = []} = {}) {
    if (node.recurrentStack) return network().plan(node, {width, openBanks});
    if (node.recurrentCell.presentation === 'cell-focus') return lstmCell().plan(node, {width, expanded});
    if (node.recurrentCell.type === 'lstm') return lstm().plan(node, {width, expanded});
    const {inputDim: d, hiddenDim: h, timeSteps: t, batchSize: batch} = node.recurrentCell;
    if (!Number.isFinite(width) || width <= 0 || t > 8) throw new Error('Recurrent timeline needs room for at most eight explicit time steps');
    const xSlots = tensors.dimensionSlots(d), hSlots = tensors.dimensionSlots(h);
    const cSlots = xSlots + hSlots, columnWidth = (width - 48) / t;
    const gap = Math.min(2, (columnWidth - 62) / (6 * (cSlots + hSlots)));
    const cell = Math.min(11.5, (columnWidth - 62 - (cSlots + hSlots - 2) * gap) / (cSlots + hSlots));
    if (!Number.isFinite(cell) || cell < .6) throw new Error('Recurrent timeline bounds are too small');
    tensors.resolveShape({shape: ['B', d]}, batch);
    const size = slots => slots * cell + (slots - 1) * gap;
    const blocks = [];
    function matrix(id, shape, slots, center, top, role, label, time) {
      const geometry = tensors.plan(shape, {
        width: size(slots[1]), height: size(slots[0]), maxCell: cell, gap, displayShape: slots,
      });
      const block = {id, shape, geometry, left: center - geometry.width / 2, top, role, label, time};
      blocks.push(block);
      return block;
    }
    const stateTop = 64, batchHeight = size(batch);
    const parameterHeight = expanded ? Math.max(size(cSlots), batchHeight, 60) + 82 : 68;
    const band = {x: 12, y: stateTop + batchHeight + 104, width: width - 24, height: parameterHeight};
    let computation = null, weight = null, bias = null;
    if (expanded) {
      const matrixTop = band.y + 52, zoneHeight = Math.max(size(cSlots), batchHeight, 60);
      const activationTop = matrixTop + (zoneHeight - batchHeight) / 2;
      const equationWidth=size(cSlots)+3*size(hSlots)+3*58, left=(width-equationWidth)/2;
      const computeInput = matrix('compute.joined', [batch, d + h], [batch, cSlots],
        left + size(cSlots) / 2, activationTop, 'activation', '[x_t | h_(t-1)]');
      weight = matrix('weight', [d + h, h], [cSlots, hSlots],
        computeInput.left + computeInput.geometry.width + 58 + size(hSlots) / 2, matrixTop + (zoneHeight - size(cSlots)) / 2, 'parameter', 'Shared W');
      bias = matrix('bias', [1, h], [1, hSlots], weight.left + weight.geometry.width + 58 + size(hSlots)/2,
        matrixTop + (zoneHeight - size(1)) / 2, 'parameter', 'b');
      const preactivation = matrix('compute.preactivation', [batch, h], [batch, hSlots],
        bias.left + bias.geometry.width + 58 + size(hSlots)/2, activationTop, 'operation', 'z_t');
      computation = {input: computeInput, weight, bias, preactivation,
        operators: [
          {symbol: '×', x: (computeInput.left + computeInput.geometry.width + weight.left) / 2},
          {symbol: '+', x: (weight.left + weight.geometry.width + bias.left)/2},
          {symbol: '=', x: (bias.left + bias.geometry.width + preactivation.left) / 2},
        ]};
      blocks.forEach(block => { block.inBand = true; });
    }
    const concatY = band.y + band.height + 80, frameBottom=concatY+batchHeight+80;
    const embedding={x:0,y:frameBottom+24,width,height:138}, tokenY=embedding.y+54;
    const steps = [];
    for (let time = 1; time <= t; time++) {
      const center = 24 + columnWidth * (time - .5);
      const state = matrix('state.' + time, [batch, h], [batch, hSlots], center, stateTop, 'state', 'h_' + time, time);
      const joined = matrix('joined.' + time, [batch, d + h], [batch, cSlots], center, concatY, 'activation',
        `[x_${time} | h_${time - 1}]`, time);
      const xCenter = joined.left + size(xSlots) / 2;
      const hCenter = joined.left + xSlots * (cell + gap) + size(hSlots) / 2;
      const input = matrix('input.' + time, [batch, d], [batch, xSlots], xCenter, tokenY, 'input', 'x_' + time, time);
      const ports = {input: {x: center, y: band.y + band.height + 3}, output: {x: center, y: band.y - 3}};
      const activation = {x:center, y:stateTop + batchHeight + 54, size:60};
      steps.push({time, center, state, joined, input, xCenter, hCenter, ports, activation});
    }
    const feedback = steps.slice(0, -1).map((step, index) => {
      const next = steps[index + 1];
      const start = {x: step.state.left + step.state.geometry.width + 4, y: stateTop + batchHeight / 2};
      const end = {x: next.hCenter, y: concatY + batchHeight + 4};
      let lane = (step.center + next.center) / 2;
      if(computation) {
        const blocked=blocks.filter(b=>b.inBand).map(b=>[b.left-10,b.left+b.geometry.width+10]);
        blocked.push(...computation.operators.map(op=>[op.x-8,op.x+8]));
        const candidates=[lane,...blocked.flatMap(([a,b])=>[a-1.5,b+1.5])].filter(x=>x>start.x+12&&x<next.state.left-12&&
          blocked.every(([a,b])=>x<a||x>b));
        if(candidates.length)lane=candidates.sort((a,b)=>Math.abs(a-lane)-Math.abs(b-lane))[0];
      }
      const belowBand = band.y + band.height + 26;
      return {fromTime: step.time, toTime: next.time, start, end,
        curve: `M${start.x},${start.y}C${start.x + 28},${start.y} ${lane},${start.y} ${lane},${start.y + 50}` +
          `C${lane},${start.y + 86} ${lane},${belowBand - 36} ${lane},${belowBand}` +
          `C${lane},${end.y + 46} ${end.x},${end.y + 46} ${end.x},${end.y}`};
    });
    const state=steps.at(-1).state;
    const output=parts().outputFromState(state.id,{x:state.left,y:state.top,width:state.geometry.width,height:state.geometry.height},width);
    return {width, height: embedding.y+embedding.height, frame:{x:0,y:0,width,height:frameBottom}, embedding, output,
      cell, gap, columnWidth, band, weight, bias, blocks, computation, expanded,
      steps, feedback, batchSize: batch, inputDim: d, hiddenDim: h, timeSteps: t, xSlots, hSlots};
  }
  function element(tag, attributes, text) {
    const item = document.createElementNS(NS, tag);
    Object.entries(attributes || {}).forEach(([key, value]) => item.setAttribute(key, value));
    if (text !== undefined) {
      if (tag === 'text' && attributes?.class !== 'recurrent-token') (root.ModelAtlasMathText || require('./math-text')).set(item, text);
      else item.textContent = text;
    }
    return item;
  }
  function equation(node) {
    if (node.recurrentStack) return network().equation(node);
    if (node.recurrentCell.type === 'lstm') return lstm().equation(node);
    const {inputDim: d, hiddenDim: h, batchSize: batch} = node.recurrentCell;
    return `[x_t | h_(t-1)] [${batch},${d + h}] × W [${d + h},${h}] + b [1,${h}] → z_t [${batch},${h}] → tanh → h_t [${batch},${h}]`;
  }
  function draw(parent, node, options = {}) {
    if (node.recurrentStack) return network().draw(parent, node, options);
    if (node.recurrentCell.presentation === 'cell-focus') return lstmCell().draw(parent, node, options);
    if (node.recurrentCell.type === 'lstm') return lstm().draw(parent, node, options);
    const result = plan(node, options), {inputDim: d, hiddenDim: h, timeSteps: t, batchSize: batch, band, steps, computation, expanded} = result;
    const group = element('g', {'class': 'recurrent-operation', role: 'group',
      'data-input-dim': d, 'data-hidden-dim': h, 'data-batch-size': batch, 'data-time-steps': t, 'data-time-direction': 'left-to-right', 'data-band-expanded': expanded,
      'aria-label': equation(node) + `. Read time from left to right. h_t enters the hidden part of the next input concat. All ${t} steps reference one W and b; no time axis is added to their shapes.`});
    parent.append(group);
    parts().embedding(group,result);
    const routes = element('g', {'class': 'recurrent-routes'});
    const parameter = node.recurrentCell.parameter;
    const ribbon = element('g', {'class': 'parameter-reference recurrent-parameter-band',
      'data-parameter': parameter, 'data-time-uses': t, 'data-role': 'parameter',
      role: 'button', tabindex: 0, 'aria-label': expanded ? `Inspect the single shared W and b used at all ${t} time steps.` : 'Expand the shared W calculation',
      style: 'pointer-events:all'});
    ribbon.append(element('rect', {'class': 'recurrent-band-body', x: band.x, y: band.y,
      width: band.width, height: band.height, rx: 9}));
    const header = element('g', {'class': 'recurrent-band-toggle', 'data-owner': node.id,
      role: 'button', tabindex: 0, 'aria-expanded': expanded,
      'aria-label': `${expanded ? 'Collapse' : 'Expand'} shared W calculation`});
    header.append(element('rect', {x: band.x, y: band.y, width: band.width, height: 38,
      style: 'fill:transparent;stroke:none'}));
    header.append(element('text', {'class': 'recurrent-band-title', x: band.x + 18, y: band.y + 27}, 'ONE SHARED W'));
    header.append(element('text', {'class': 'recurrent-note', x: band.x + band.width - 60, y: band.y + 27,
      'text-anchor': 'end'}, expanded ? 'Same operation and parameters at every t' : `W [${d + h},${h}] · b [1,${h}]`));
    const control = element('g', {'class': 'recurrent-band-control', transform: `translate(${band.x + band.width - 38},${band.y + 7})`});
    control.append(element('rect', {width: 28, height: 24, rx: 4}));
    control.append(element('text', {x: 14, y: 17, 'text-anchor': 'middle'}, expanded ? '−' : '+'));
    header.append(control);
    const toggle = event => { event.stopPropagation(); event.preventDefault(); options.onToggleBand?.(); };
    header.addEventListener('click', toggle);
    header.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') toggle(event); });
    ribbon.append(header);
    if (!expanded) ribbon.append(element('text', {'class': 'recurrent-note', x: band.x + 18, y: band.y + 53},
      'z_t = [x_t | h_(t-1)] W + b'));
    ribbon.append(element('title', {}, `The long band denotes shared identity. W is [${d + h},${h}], not ${t} concatenated copies.`));
    const inspect = event => {
      event.stopPropagation(); event.preventDefault();
      if (expanded) options.onParameter?.(parameter);
      else options.onToggleBand?.();
    };
    ribbon.addEventListener('click', inspect);
    ribbon.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') inspect(event); });
    group.append(ribbon);
    // State feedback crosses the shared row in clear gutters, with no junction to W.
    group.append(routes);

    for (const block of result.blocks) {
      const matrix = element('g', {'class': 'recurrent-matrix', 'data-part': block.id,
        'data-role': block.role, 'data-symbolic-shape': block.shape.join(','), 'data-time': block.time || '',
        transform: `translate(${block.left},${block.top})`});
      (block.inBand ? ribbon : group).append(matrix);
      const rendered = tensors.renderCells(matrix, block.shape, {
        width: block.geometry.width, height: block.geometry.height, maxCell: result.cell,
        gap: result.gap, displayShape: block.geometry.displayShape,
      });
      if (block.id.startsWith('joined.') || block.id === 'compute.joined') {
        for (const square of rendered.group.children) {
          square.setAttribute('data-concat-part', +square.dataset.col < result.xSlots ? 'x' : 'h');
          if (block.time) square.setAttribute('data-state-from', block.time - 1);
        }
        const divide = result.xSlots * (result.cell + result.gap) - result.gap / 2;
        matrix.append(element('path', {'class': 'recurrent-divider', fill: 'none', style: 'fill:none',
          d: `M${divide},-3V${block.geometry.height + 3}`}));
      }
      if (block.id === 'weight') {
        for (const square of rendered.group.children) square.setAttribute('data-kernel-slice', +square.dataset.row < result.xSlots ? 'x' : 'h');
        matrix.append(element('text', {'class': 'recurrent-note', x: block.geometry.width / 2,
          y: block.geometry.height + 21, 'text-anchor': 'middle'}, `W_x [${d},${h}] · W_h [${h},${h}]`));
      }
      const center = block.geometry.width / 2;
      const input = block.id.startsWith('input.');
      matrix.append(element('text', {'class': 'recurrent-label', x: center,
        y: input ? block.geometry.height + 19 : -34, 'text-anchor': 'middle'}, block.label));
      matrix.append(element('text', {'class': 'recurrent-shape', x: center,
        y: input ? block.geometry.height + 41 : -9, 'text-anchor': 'middle'}, `[${block.shape.join(',')}]`));
      if (block.id === 'bias') {
        matrix.append(element('text', {'class': 'recurrent-note', x: center, y: block.geometry.height + 23,
          'text-anchor': 'middle'}, `Broadcast to ${batch} rows`));
      }
    }
    if (computation) {
      const operationCenter = computation.preactivation.top + computation.preactivation.geometry.height / 2;
      for (const operator of computation.operators) {
        ribbon.append(element('text', {'class': 'recurrent-operator', 'data-operator': operator.symbol,
          x: operator.x, y: operationCenter + 6, 'text-anchor': 'middle'}, operator.symbol));
      }
    }
    for (const step of steps) {
      const {time, center, state, joined, input, xCenter, hCenter, ports} = step;
      group.append(element('text', {'class': 'recurrent-time-label', x: center, y: state.top - 52,
        'text-anchor': 'middle'}, 't = ' + time));
      const local = element('g', {'class': 'recurrent-use', 'data-time': time, 'data-parameter': parameter,
        'aria-label': `Time ${time}: C_${time} W + b, then tanh. The same W and b are used at every step.`});
      group.append(local);
      const start = {x: joined.left + joined.geometry.width + 3, y: joined.top + joined.geometry.height / 2};
      const lane = start.x + 25, turnY = ports.input.y + 24;
      local.append(element('path', {'class': 'recurrent-link', 'data-time': time, 'data-flow': 'compute-input',
        fill: 'none', style: 'fill:none', d: `M${start.x},${start.y}C${lane},${start.y} ${lane},${start.y - 18} ${lane},${turnY + 20}` +
          `C${lane},${turnY} ${ports.input.x},${turnY} ${ports.input.x},${ports.input.y}`}));
      arrow(local, ports.input, 'up', 'recurrent-arrow');
      line('recurrent-link h', ports.output,
        {x:center,y:step.activation.y+step.activation.size/2+3}, 'up', 'up', {'data-time':time,'data-flow':'compute-output'});
      line('recurrent-link h', {x:center,y:step.activation.y-step.activation.size/2-3},
        {x:center,y:state.top+state.geometry.height+3}, 'up', 'up', {'data-time':time,'data-flow':'activation-output'});
      tanhBadge(local,step.activation,time);
      line('recurrent-concat-link x', {x: xCenter, y: input.top - 3},
        {x: xCenter, y: joined.top + joined.geometry.height + 3}, 'up', 'up',
        {'data-concat-source': input.id, 'data-time': time});
      node.recurrentCell.tokenSequences.forEach((sentence, row) => {
        const token = sentence[time - 1], rowY = input.top + row * (result.cell + result.gap) + result.cell / 2;
        const word = element('text', {'class': 'recurrent-token', 'data-time': time, 'data-batch-row': row,
          'data-embedding': JSON.stringify(node.recurrentCell.tokenEmbeddings[token]),
          'aria-label': `${token}: example embedding ${JSON.stringify(node.recurrentCell.tokenEmbeddings[token])}`,
          x: input.left - 33, y: rowY, 'text-anchor': 'end', 'dominant-baseline': 'central',
          style: `font-size:${Math.min(12, (result.cell + result.gap) * .75)}px`}, token);
        group.append(word);
        line('recurrent-embedding-link x', {x: input.left - 25, y: rowY}, {x: input.left - 3, y: rowY},
          'right', 'right', {'data-time': time, 'data-batch-row': row, 'data-token': token});
      });
      if (time === 1) {
        group.append(element('text', {'class': 'recurrent-note', x: hCenter, y: joined.top + joined.geometry.height + 21,
          'text-anchor': 'middle'}, 'h_0 = zeros'));
      }
    }
    for (const feedback of result.feedback) {
      routes.append(element('path', {'class': 'recurrent-feedback-halo', d: feedback.curve,
        fill: 'none', style: 'fill:none', 'aria-hidden': 'true'}));
      routes.append(element('path', {'class': 'recurrent-feedback', 'data-delay': 'next-time-step',
        'data-from-time': feedback.fromTime, 'data-to-time': feedback.toTime,
        'data-target-part': 'h', 'data-before-step': t, d: feedback.curve, fill: 'none', style: 'fill:none'}));
      arrow(routes, feedback.end, 'up', 'recurrent-arrow h');
    }
    parts().exit(group,result,options.outputTop);

    function tanhBadge(target, activation, time) {
      parts().activation(target,'tanh',activation.x,activation.y,[batch,h],{class:'recurrent-tanh','data-time':time});
    }
    function line(cls, start, end, departure, arrival, attributes) {
      const normals = {up: {x: 0, y: -1}, down: {x: 0, y: 1}, right: {x: 1, y: 0}, left: {x: -1, y: 0}};
      const a = normals[departure], b = normals[arrival];
      const handle = Math.min(34, Math.hypot(end.x - start.x, end.y - start.y) * .4);
      routes.append(element('path', {'class': cls, ...attributes, fill: 'none', style: 'fill:none',
        d: `M${start.x},${start.y}C${start.x + a.x * handle},${start.y + a.y * handle} ${end.x - b.x * handle},${end.y - b.y * handle} ${end.x},${end.y}`}));
      arrow(routes, end, arrival, 'recurrent-arrow ' + (cls.includes('parameter') ? 'parameter' : cls.includes(' x') ? 'x' : cls.includes(' h') ? 'h' : ''));
    }
    function arrow(target, point, direction, cls) {
      target.append(element('path', {'class': cls, d: direction === 'right' ?
        `M${point.x - 6},${point.y - 3}L${point.x},${point.y}L${point.x - 6},${point.y + 3}Z` :
        direction === 'left' ? `M${point.x + 6},${point.y - 3}L${point.x},${point.y}L${point.x + 6},${point.y + 3}Z` :
        `M${point.x - 3},${point.y + 6}L${point.x},${point.y}L${point.x + 3},${point.y + 6}Z`}));
    }
    return {group, ...result};
  }
  const result = {plan, draw, equation};
  if (typeof module === 'object' && module.exports) module.exports = result;
  else root.ModelAtlasRecurrentGlyph = result;
})(globalThis);
