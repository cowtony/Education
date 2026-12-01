/* Opposite directions OR vertical stacking: one question per lesson. */
(function(root) {
  const tensors = root.ModelAtlasTensorGlyph || (typeof module === 'object' ? require('./tensor-glyph') : null);
  const svg = () => root.ModelAtlasLessonSVG || require('./lesson-svg');
  const parts = () => root.ModelAtlasRecurrentParts || require('./recurrent-parts');
  const operators = () => root.ModelAtlasOperatorGlyph || require('./operator-glyph');
  function specs(s, layer) {
    return [{role: 'input', label: '[u_t | previous h]', shape: [s.batchSize, layer.inputDim + s.hiddenDim]},
      {role: 'weight', label: 'W', shape: [layer.inputDim + s.hiddenDim, s.hiddenDim]},
      {role: 'bias', label: 'b', shape: [1, s.hiddenDim]},
      {role: 'output', label: 'Before tanh', shape: [s.batchSize, s.hiddenDim]}];
  }
  function plan(node, {width = 1044, openBanks = []} = {}) {
    const s = node.recurrentStack, focus = s.presentation, dual = focus === 'bidirectional';
    if (!['bidirectional', 'stacked'].includes(focus) || s.type !== 'rnn') throw new Error('Choose a single focused RNN lesson');
    const centers = [width * .235, width * .535, width * .835], cards = [], banks = [], edges = [];
    const point = (x, y) => ({x, y});
    const upward = (start, end) => {
      const lift = Math.min(40, (start.y - end.y) / 2);
      return [start, point(start.x, start.y - lift), point(end.x, end.y + lift), end];
    };
    const card = (id, center, y, label, shape, extra = {}) => {
      const item = {id, x: center - 70, y, width: 140, height: 62, label, shape, ...extra}; cards.push(item); return item;
    };
    const context = dual ? card('readout.context',width/2,24,'Concat',[s.batchSize,s.readout.width],
      {role:'readout-concat',width:180,height:64,x:width/2-90}) : null;
    const bandWidth = centers.at(-1) - centers[0] + 140;
    const inlineOptions = {width: bandWidth - 24, exampleBatch: s.batchSize, compact: true};
    const extraHeight = (layer, bank) => openBanks.includes(bank.id) ? tensors.densePlan(specs(s, layer), inlineOptions).height + 16 : 0;
    const lowerLayer = s.layers[0], upperLayer = dual ? lowerLayer : s.layers[1];
    const upperBank = upperLayer.directions[dual ? 1 : 0], lowerBank = lowerLayer.directions[0];
    const upperExtra = extraHeight(upperLayer, upperBank), lowerExtra = extraHeight(lowerLayer, lowerBank);
    const reverseInputLanes = centers.map(x => x - 52 - s.hiddenDim * 6);
    // Stagger direction rows so each bottom input can reach both without crossing a state card.
    const rows = dual ? [{layer: lowerLayer, bank: lowerBank, y: 542 + upperExtra, shift: 52, extra: lowerExtra},
      {layer: upperLayer, bank: upperBank, y: 190, shift: -52, extra: upperExtra}] :
      [{layer: upperLayer, bank: upperBank, y: 72, extra: upperExtra},
        {layer: lowerLayer, bank: lowerBank, y: 474 + upperExtra, extra: lowerExtra}];
    for (const {layer, bank, y, extra, shift = 0} of rows) {
      const reverse = bank.direction === 'reverse', title = dual ? reverse ? '← Reverse' : 'Forward →' : 'Layer ' + layer.index;
      const section = {...bank, layer: layer.index, spec: layer, title, expanded: openBanks.includes(bank.id), steps: []};
      banks.push(section);
      centers.forEach((x, i) => section.steps.push(card(`${bank.id}.h.${i + 1}`, x + shift, y,
        `h_${dual ? reverse ? 'R' : 'F' : 'L' + layer.index},${i + 1}`, [s.batchSize, s.hiddenDim], {bank: bank.id, time: i + 1, layer: layer.index, role: 'state', direction: bank.direction})));
      const first = section.steps[0], last = section.steps.at(-1);
      section.band = {x: first.x, y: y + 144, width: last.x + last.width - first.x, height: 54 + extra};
      section.joinedShape = [s.batchSize, layer.inputDim + s.hiddenDim];
      section.joinedGeometry = tensors.plan(section.joinedShape, {width: section.joinedShape[1] * 12 - 2, height: s.batchSize * 12 - 2,
        maxCell: 10, gap: 2, displayShape: section.joinedShape});
      // Reserve distinct gutters for feedback loops and any other direction's raw inputs.
      if (dual) {
        section.feedbackLanes = reverse ? section.steps.slice(1).map(step => step.x - 80) : reverseInputLanes.slice(1).map(x => x - 24);
        section.labelX = reverse ? (section.feedbackLanes[0] + section.feedbackLanes[1]) / 2 : (reverseInputLanes[1] + section.feedbackLanes[1]) / 2;
      } else {
        section.feedbackLanes = centers.slice(0, -1).map((x, i) => (x + centers[i + 1]) / 2 + 16);
        section.labelX = (section.feedbackLanes[0] + section.feedbackLanes[1]) / 2;
      }
      if (section.expanded) {
        const x = section.band.x + 12, lastLane = dual && !reverse ? reverseInputLanes[2] : section.feedbackLanes[1];
        const base = tensors.densePlan(specs(s, layer), inlineOptions), [input, weight] = base.parts;
        const left = section.band.x + 24;
        const options = {...inlineOptions, columnCenters: [left + input.blockWidth / 2, left + input.blockWidth + 24 + weight.blockWidth / 2,
          section.labelX - (dual && !reverse ? 20 : 0), (lastLane + 16 + section.band.x + section.band.width - 24) / 2].map(center => center - x),
          captionX: section.labelX - x};
        section.detail = {x, y: section.band.y + 58, width: options.width,
          height: tensors.densePlan(specs(s, layer), options).height, options, inline: true};
      }
    }
    const frameBottom=(dual?930:862)+upperExtra+lowerExtra;
    const embedding={x:0,y:frameBottom+24,width,height:152}, inputY=embedding.y+52;
    const inputs = centers.map((x, i) => {
      const shape = [s.batchSize, s.inputDim];
      const geometry = tensors.plan(shape, {width: s.inputDim * 20 - 2, height: s.batchSize * 20 - 2, maxCell: 18, gap: 2, displayShape: shape});
      return card(`input.${i + 1}`, x, inputY, s.tokenSequences.map(row => row[i]).join(' / '), shape,
        {role: 'input', time: i + 1, geometry, x: x - geometry.width / 2, width: geometry.width, height: geometry.height});
    });
    for (const bank of banks) for (const target of bank.steps) {
      const source = dual || bank.layer === 1 ? inputs[target.time - 1] : banks.find(item => item.layer === 1).steps[target.time - 1];
      const center = target.x + target.width / 2, end = point(center, target.y + target.height + 3);
      const interLayer = !dual && bank.layer > 1, inputPart = interLayer ? 'u' : 'x';
      const reverse = bank.direction === 'reverse', previousTime = target.time + (reverse ? 1 : -1);
      const previous = bank.steps[previousTime - 1], use = `${bank.id}.use.${target.time}`;
      const {joinedShape, joinedGeometry} = bank;
      const join = card(`${bank.id}.concat.${target.time}`, center, bank.band.y + bank.band.height + 54,
        `[${interLayer ? source.label : 'x_' + target.time} | ${previous ? previous.label : 'zeros'}]`, joinedShape,
        {role: 'concat', bank: bank.id, time: target.time, geometry: joinedGeometry, x: center - joinedGeometry.width / 2,
          width: joinedGeometry.width, height: joinedGeometry.height, hiddenFrom: previous?.id || null, inputFrom: source.id,
          layer: bank.layer, inputDim: bank.spec.inputDim, inputPart, inputRole: interLayer ? 'state' : 'input'});
      join.xPort = point(center - s.hiddenDim * 6, join.y + join.height + 3);
      join.hPort = point(join.x + join.width + 3, join.y + join.height / 2);
      join.labelX = center + bank.spec.inputDim * 6;
      const attrs = {bank: bank.id, parameter: bank.parameter, time: target.time};
      const start = point(source.x + source.width / 2 + (dual ? (reverse ? -1 : 1) * source.width * .28 : 0), source.y - 3);
      let inputPoints = upward(start, join.xPort);
      if (reverse) {
        const lane = join.xPort.x, turnY = inputY - 28;
        inputPoints = [start, point(start.x, start.y - 12), point(lane, turnY + 12), point(lane, turnY),
          point(lane, turnY - 24), point(lane, join.xPort.y + 24), join.xPort];
      }
      edges.push({...attrs, kind: interLayer ? 'layer' : 'input', from: source.id, to: join.id, toPart: inputPart,
        fromLayer: interLayer ? source.layer : 0, toLayer: bank.layer, points: inputPoints});
      edges.push({...attrs, kind: 'affine', from: join.id, to: use, points: upward(point(center, join.y - 3), point(center, bank.band.y + bank.band.height + 3))});
      const activation={id:`${bank.id}.tanh.${target.time}`,x:center,y:target.y+103};
      bank.activations ||= []; bank.activations.push(activation);
      edges.push({...attrs,kind:'update',from:use,to:activation.id,points:upward(point(center,bank.band.y-3),point(center,activation.y+33))});
      edges.push({...attrs,kind:'activation',from:activation.id,to:target.id,points:upward(point(center,activation.y-33),end)});
      if (previous) {
        const start = point(reverse ? previous.x - 3 : previous.x + previous.width + 3, previous.y + previous.height / 2);
        const lane = bank.feedbackLanes[reverse ? target.time - 1 : previous.time - 1], end = join.hPort;
        let points;
        if (reverse) {
          points = [start, point(start.x - 30, start.y), point(lane, start.y), point(lane, start.y + 48),
            point(lane, start.y + 86), point(lane, end.y - 40), point(lane, end.y - 20),
            point(lane, end.y), point(end.x + 28, end.y), end];
        } else {
          const loopY = join.y + 83, right = end.x + 25;
          points = [start, point(start.x + 30, start.y), point(lane, start.y), point(lane, start.y + 48),
            point(lane, start.y + 86), point(lane, loopY - 34), point(lane, loopY),
            point(lane, loopY + 32), point(right, loopY + 32), point(right, loopY),
            point(right, loopY - 30), point(right, end.y), end];
        }
        edges.push({...attrs, kind: 'time', from: previous.id, to: join.id, toPart: 'h', fromTime: previousTime, toTime: target.time, points});
      }
    }
    for (const [i, ref] of (dual ? s.readout.sources : []).entries()) {
      const source = banks.find(bank => bank.id === ref.bank).steps[ref.time - 1], reverse = ref.bank.endsWith('reverse');
      const start = point(reverse ? source.x - 3 : source.x + source.width + 3, source.y + 31);
      const dock = (i+.5)/s.readout.sources.length;
      const lane = reverse ? 6 : width - 6, end = point(context.x + context.width * dock, context.y + context.height + 3);
      const turn = reverse ? 106 : 124;
      const verticalStart = start.y - 50, verticalEnd = turn + 25;
      edges.push({kind: 'readout', from: source.id, to: context.id, bank: ref.bank, time: ref.time,
        points: [start, point(lane, start.y), point(lane, start.y - 25), point(lane, verticalStart),
          point(lane, verticalStart + (verticalEnd - verticalStart) / 3), point(lane, verticalStart + (verticalEnd - verticalStart) * 2 / 3),
          point(lane, verticalEnd), point(lane, turn), point(end.x, turn), end]});
    }
    const finalRef=s.readout.sources[0], final=banks.find(b=>b.id===finalRef.bank).steps[finalRef.time-1];
    const output=dual?{id:context.id,x:width/2,points:[point(width/2,context.y)]}:parts().outputFromState(final.id,final,width);
    const captionY = frameBottom-14;
    return {width, height: embedding.y+embedding.height,frame:{x:0,y:0,width,height:frameBottom},embedding,output,
      banks, cards, inputs, context, edges, focus, centers, captionY};
  }
  function equation(node) {
    return node.recurrentStack.presentation === 'bidirectional' ?
      'Forward uses [x_t | h_F,t-1]; reverse uses [x_t | h_R,t+1]. Each concat passes through its own shared W and b, then tanh. Initial h is zeros at forward token 1 and reverse token 3. Final context = concat(h_F,3, h_R,1).' :
      'Layer 1 uses [x_t | h_L1,t-1]. Layer 2 uses [h_L1,t | h_L2,t-1], not raw x or the lower layer terminal context. Each layer starts with zeros, owns an independent W and b, and shares them across time. Only h_L2,3 enters readout.';
  }
  function draw(parent, node, options = {}) {
    const {el, text, curve, activate} = svg(), p = plan(node, options), s = node.recurrentStack;
    const group = el('g', {class: 'recurrent-operation recurrent-network focused-network ' + p.focus, 'data-focus': p.focus, role: 'group', 'aria-label': equation(node)}); parent.append(group);
    parts().embedding(group,p);
    const bands = el('g'), routes = el('g'); group.append(bands, routes);
    p.edges.forEach(edge => {
      const attrs = {'data-from': edge.from, 'data-to': edge.to, 'data-bank': edge.bank,
        'data-time': edge.time || '', 'data-from-time': edge.fromTime || '', 'data-to-time': edge.toTime || '', 'data-from-layer': edge.fromLayer ?? '', 'data-to-layer': edge.toLayer ?? '',
        'data-to-part': edge.toPart || '', 'data-parameter': edge.parameter || ''};
      curve(routes, edge.points, edge.kind, attrs);
      if (edge.kind === 'affine' || edge.kind === 'update') {
        const input = edge.kind === 'affine', port = input ? edge.points.at(-1) : edge.points[0];
        routes.append(el('circle', {class: 'lesson-bank-port', cx: port.x, cy: port.y + (input ? -3 : 3), r: 2.5,
          'data-bank': edge.bank, 'data-time': edge.time, 'data-port': input ? 'input' : 'output', 'data-parameter': edge.parameter}));
      }
    });
    for (const bank of p.banks) {
      bank.activations.forEach(a=>parts().activation(group,'tanh',a.x,a.y,[s.batchSize,s.hiddenDim],{'data-part':a.id,'data-bank':bank.id}));
      const container = el('g', {class: 'lesson-shared-bank', 'data-bank': bank.id, 'data-parameter': bank.parameter});
      container.append(el('rect', {x: bank.band.x, y: bank.band.y, width: bank.band.width, height: bank.band.height, rx: 6, class: 'lesson-parameter-badge'}));
      bands.append(container);
      const title = el('g', {class: 'recurrent-band-toggle lesson-bank-toggle lesson-shared-band', 'data-bank': bank.id, 'data-owner': node.id,
        'data-parameter': bank.parameter, 'data-time-uses': bank.steps.length,
        'aria-expanded': bank.expanded, 'aria-label': `${bank.expanded ? 'Collapse' : 'Expand'} ${bank.title} shared parameters`});
      title.append(el('rect', {x: bank.band.x, y: bank.band.y, width: bank.band.width, height: 54, rx: 6,
        class: 'lesson-parameter-badge', style: 'fill:transparent;stroke:none'}));
      const shape = `[${bank.spec.inputDim + s.hiddenDim},${s.hiddenDim}]`;
      const label = p.focus === 'stacked' ? `Layer ${bank.layer} W ${shape} →` : bank.direction === 'reverse' ? `← Reverse W ${shape}` : `Forward W ${shape} →`;
      text(title, label, bank.labelX, bank.band.y + 19, 'lesson-row-title');
      text(title, `b [1,${s.hiddenDim}] · Shared across time`, bank.labelX, bank.band.y + 43, 'lesson-note');
      text(title, bank.expanded ? '−' : '+', bank.band.x + bank.band.width - 12, bank.band.y + 18, 'lesson-row-title');
      const inputLabel = p.focus === 'stacked' && bank.layer > 1 ? `h_L${bank.layer - 1},t` : 'x_t';
      const previousLabel = p.focus === 'stacked' ? `h_L${bank.layer},t-1` : bank.direction === 'reverse' ? 'h_R,t+1' : 'h_F,t-1';
      title.append(el('title', {}, `Each token uses [${inputLabel} | ${previousLabel}] W + b, then tanh. One W ${shape} and b [1,${s.hiddenDim}] are reused, not concatenated across time. Crossings without dots are not connections.`));
      activate(title, () => options.onToggleBank?.(bank.id)); container.append(title);
      if (bank.detail) {
        const detail = el('g', {class: 'network-parameter-detail', 'data-bank': bank.id, transform: `translate(${bank.detail.x},${bank.detail.y})`});
        const dense=tensors.drawDense(detail,specs(s,bank.spec),bank.detail.options);
        parts().kernelRows(detail,dense,{inputDim:bank.spec.inputDim,inputLabel,hiddenLabel:previousLabel,
          lowerLayer:p.focus==='stacked'&&bank.layer>1});
        activate(detail, () => options.onParameter?.(bank.parameter)); container.append(detail);
      }
    }
    for (const card of p.cards) {
      if(card.role==='readout-concat') {
        const item=el('g',{'data-part':card.id,class:'recurrent-readout-concat',transform:`translate(${card.x},${card.y})`});
        const inputs=s.readout.sources.map(ref=>`${ref.bank}.h.${ref.time}`);
        operators().draw(item,{title:'Concat',shape:`[${card.shape}]`,operator:{type:'concat',axis:-1,inputs}});
        group.append(item); continue;
      }
      if (card.geometry && card.role === 'input') {
        const input = el('g', {class: 'recurrent-token-input', 'data-part': card.id, 'data-shape': card.shape.join(','), 'data-time': card.time,
          transform: `translate(${card.x},${card.y})`, role: 'img', 'aria-label': `x_${card.time} [${card.shape}]: one embedding row for each sentence`});
        tensors.renderCells(input, card.shape, {width: card.width, height: card.height, maxCell: card.geometry.cell, gap: card.geometry.gap, displayShape: card.shape});
        s.tokenSequences.forEach((sentence, row) => {
          const token = sentence[card.time - 1], y = row * (card.geometry.cell + card.geometry.gap) + card.geometry.cell / 2;
          input.append(el('text', {class: 'lesson-token', x: -40, y, 'text-anchor': 'end', 'dominant-baseline': 'central',
            'data-token': token, 'data-batch-row': row, 'data-embedding': JSON.stringify(s.tokenEmbeddings[token])}, token));
          curve(input, [{x: -32, y}, {x: -24, y}, {x: -14, y}, {x: -4, y}], 'embedding', {'data-token': token, 'data-batch-row': row});
        });
        text(input, 'x_' + card.time, card.width / 2, card.height + 20, 'lesson-card-title');
        text(input, `[${card.shape.join(',')}]`, card.width / 2, card.height + 46, 'lesson-card-shape');
        group.append(input);
        continue;
      }
      if (card.role === 'concat') {
        const joined = el('g', {class: 'recurrent-joined-input', 'data-part': card.id, 'data-shape': card.shape.join(','),
          'data-bank': card.bank, 'data-time': card.time, 'data-input-from': card.inputFrom, 'data-hidden-from': card.hiddenFrom || 'zeros',
          'data-layer': card.layer, 'data-input-dim': card.inputDim, 'data-input-role': card.inputRole, 'data-input-part': card.inputPart,
          transform: `translate(${card.x},${card.y})`, role: 'img', 'aria-label': `${card.label} [${card.shape}]. Concatenate the ${card.inputRole === 'state' ? 'lower-layer state at the same token' : 'token embedding'} and this cell's previous state.`});
        const rendered = tensors.renderCells(joined, card.shape, {width: card.width, height: card.height, maxCell: card.geometry.cell,
          gap: card.geometry.gap, displayShape: card.shape});
        for (const square of rendered.group.children) square.setAttribute('data-concat-part', +square.dataset.col < card.inputDim ? card.inputPart : 'h');
        const divide = card.inputDim * (card.geometry.cell + card.geometry.gap) - card.geometry.gap / 2;
        joined.append(el('path', {class: 'recurrent-concat-divider', fill: 'none', style: 'fill:none', d: `M${divide},-2V${card.height + 2}`}));
        joined.append(el('circle', {class: 'recurrent-concat-port ' + card.inputPart, cx: card.xPort.x - card.x, cy: card.height, r: 2}));
        if (card.hiddenFrom) joined.append(el('circle', {class: 'recurrent-concat-port h', cx: card.width, cy: card.height / 2, r: 2}));
        text(joined, card.label, card.labelX - card.x, card.height + 23, 'lesson-join-label');
        text(joined, `[${card.shape.join(',')}]`, card.labelX - card.x, card.height + 48, 'lesson-card-shape');
        group.append(joined);
        continue;
      }
      const item = el('g', {class: 'lesson-card ' + card.role, 'data-part': card.id, 'data-shape': card.shape.join(','),
        'data-bank': card.bank || '', 'data-time': card.time || '', transform: `translate(${card.x},${card.y})`});
      item.append(el('rect', {width: card.width, height: card.height, rx: 9}));
      text(item, card.label, card.width / 2, 22, 'lesson-card-title');
      text(item, (card.role === 'input' ? `x_${card.time} ` : '') + `[${card.shape.join(',')}]`, card.width / 2, 50, 'lesson-card-shape');
      if (card.bank) { item.setAttribute('aria-label', 'Inspect the recurrent update producing ' + card.label); activate(item, () => options.onToggleBank?.(card.bank)); }
      group.append(item);
    }
    parts().exit(group,p,options.outputTop);
    return {group, ...p};
  }
  const api = {plan, draw, specs, equation};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasRecurrentNetwork = api;
})(globalThis);
