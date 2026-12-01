/* One LSTM update, emphasizing the memory path rather than unrolled time. */
(function(root) {
  const tensors = root.ModelAtlasTensorGlyph || (typeof module === 'object' ? require('./tensor-glyph') : null);
  const svg = () => root.ModelAtlasLessonSVG || require('./lesson-svg');
  const parts = () => root.ModelAtlasRecurrentParts || require('./recurrent-parts');
  const gateColors={f:['#d7eadf','#4c8a67'],i:['#dbe9f6','#487ca9'],g:['#f7e6cf','#b67b39'],o:['#f2dfe9','#ad6285']};
  function plan(node, {width = 1044, expanded = false} = {}) {
    const s = node.recurrentCell, b = s.batchSize, h = s.hiddenDim, d = s.inputDim;
    const point = (x, y) => ({x, y}), blocks = [], gates = [], operators = [], edges = [];
    function matrix(id, cx, y, shape, label, role, below = false, cell = 8) {
      const displayShape = shape.map(tensors.dimensionSlots), gap = 2;
      const geometry = tensors.plan(shape, {width: displayShape[1] * (cell+gap) - gap, height: displayShape[0] * (cell+gap) - gap, displayShape, maxCell: cell, gap});
      const block = {id, x: cx - geometry.width / 2, y, width: geometry.width, height: geometry.height, shape, label, role, geometry, below};
      blocks.push(block); return block;
    }
    const previous = matrix('c.previous', width * .09, 91, [b, h], 'c_(t-1)', 'memory');
    const memory = matrix('c.next', width * .70, 91, [b, h], 'c_t', 'memory');
    const hidden = matrix('h.next', width * .925, 211, [b, h], 'h_t', 'state');
    const gateX = [width * .24, width * .425, width * .635, width * .845];
    ['f', 'i', 'g', 'o'].forEach((id, index) => gates.push({id, x: gateX[index] - 59, y: 285, width: 118, height: 118,
      title: ['Forget', 'Input', 'Candidate', 'Output'][index] + ' ' + id + '_t', activation: id === 'g' ? 'tanh' : 'sigmoid', shape: [b, h]}));
    const forget = {id: 'keep', x: gateX[0], y: 100, symbol: '⊙'}, add = {id: 'sum', x: width * .53, y: 100, symbol: '+'};
    const write = {id: 'write', x: width * .53, y: 220, symbol: '⊙'}, expose = {id: 'expose', x: gateX[3], y: 220, symbol: '⊙'};
    operators.push(forget, add, write, expose);
    const tanh = {x: gateX[3] - 30, y: 70, width: 60, height: 60};
    const denseOptions={width:width-144,exampleBatch:b,compact:true,maxCell:9};
    const dense = tensors.densePlan(node.tensors, denseOptions);
    const band = {x: 56, y: 448, width: width - 112, height: expanded ? dense.height + 92 : 58};
    const joined = matrix('joined', width / 2, band.y + band.height + 80, [b, d + h], '[x_t | h_(t-1)]', 'activation');
    const priorH = matrix('h.previous', width * .65, joined.y + 86, [b, h], 'h_(t-1)', 'state', true);
    const frameBottom=priorH.y+priorH.height+68;
    const embedding={x:36,y:frameBottom+24,width:width-72,height:140};
    const input = matrix('x.current', width * .40, embedding.y+52, [b, d], 'x_t', 'input', true,18);
    function edge(from, to, kind, points) { edges.push({from, to, kind, points}); }
    function horizontal(from, to, a, z, kind = 'memory') { edge(from, to, kind, [a, point(a.x + (z.x - a.x) / 3, a.y), point(z.x - (z.x - a.x) / 3, z.y), z]); }
    function vertical(from, to, a, z, kind = 'gate') { edge(from, to, kind, [a, point(a.x, a.y + (z.y - a.y) / 3), point(z.x, z.y - (z.y - a.y) / 3), z]); }
    horizontal(previous.id, forget.id, point(previous.x + previous.width + 3, 100), point(forget.x - 20, 100));
    horizontal(forget.id, add.id, point(forget.x + 20, 100), point(add.x - 20, 100));
    horizontal(add.id, memory.id, point(add.x + 20, 100), point(memory.x - 3, 100));
    horizontal(memory.id, 'tanh', point(memory.x + memory.width + 3, 100), point(tanh.x - 3, 100));
    vertical('tanh', expose.id, point(gateX[3], tanh.y + tanh.height + 3), point(expose.x, expose.y - 20), 'memory');
    horizontal(expose.id, hidden.id, point(expose.x + 20, expose.y), point(hidden.x - 3, 220), 'hidden');
    vertical('f', forget.id, point(gateX[0], 282), point(forget.x, 120));
    vertical('o', expose.id, point(gateX[3], 282), point(expose.x, 240));
    edge('i', write.id, 'gate', [point(gateX[1], 282), point(gateX[1], 246), point(write.x - 55, 220), point(write.x - 20, 220)]);
    edge('g', write.id, 'gate', [point(gateX[2], 282), point(gateX[2], 246), point(write.x + 55, 220), point(write.x + 20, 220)]);
    vertical(write.id, add.id, point(write.x, 200), point(add.x, 120));
    gates.forEach((gate, i) => vertical('projection', gate.id, point(gateX[i], band.y - 3), point(gateX[i], gate.y + gate.height + 3), 'projection'));
    const firstPart = joined.x + (10 * d - 2) / 2, secondPart = joined.x + 10 * d + (10 * h - 2) / 2;
    vertical(input.id, joined.id, point(input.x + input.width / 2, input.y - 3), point(firstPart, joined.y + joined.height + 3), 'input');
    vertical(priorH.id, joined.id, point(priorH.x + priorH.width / 2, priorH.y - 3), point(secondPart, joined.y + joined.height + 3), 'hidden');
    edge(joined.id, 'projection', 'projection', [point(joined.x + joined.width + 3, joined.y + joined.height / 2),
      point(joined.x + joined.width + 64, joined.y + joined.height / 2), point(width * .66, band.y + band.height + 35), point(width * .66, band.y + band.height + 3)]);
    const cx=memory.x+memory.width+3, cy=previous.y+previous.height/2, cLane=cx+24;
    const hx=hidden.x+hidden.width+3, hy=hidden.y+hidden.height/2;
    const loopbacks=[
      {from:'c.next',to:'c.previous',state:'c',kind:'memory',points:[point(cx,cy),point(cLane,cy),point(cLane,cy-24),point(cLane,cy-40),
        point(cLane,36),point(cLane,16),point(cLane-24,16),
        point(36,16),point(12,16),point(12,40),point(12,cy),point(previous.x-27,cy),point(previous.x-3,cy)]},
      {from:'h.next',to:'h.previous',state:'h',kind:'hidden',points:[point(hx,hy),point(width-12,hy),point(width-12,hy+20),point(width-12,hy+40),
        point(width-12,priorH.y-20),point(width-12,priorH.y+priorH.height/2),point(width-36,priorH.y+priorH.height/2),
        point(priorH.x+priorH.width+30,priorH.y+priorH.height/2),point(priorH.x+priorH.width+12,priorH.y+priorH.height/2),point(priorH.x+priorH.width+3,priorH.y+priorH.height/2)]},
    ];
    return {width, height:embedding.y+embedding.height, frame:{x:36,y:48,width:width-72,height:frameBottom-48},embedding,loopbacks,
      blocks,gates,operators,tanh,band,edges,dense,denseOptions,expanded,inputDim:d,hiddenDim:h,batchSize:b};
  }
  function draw(parent, node, options = {}) {
    const {el, text, curve, activate} = svg(), p = plan(node, options);
    const group = el('g', {class: 'recurrent-operation lstm-cell-focus', 'data-band-expanded': p.expanded, role: 'group',
      'aria-label': 'One LSTM update. c_t = f_t * c_(t-1) + i_t * g_t. h_t = o_t * tanh(c_t). Products are elementwise.'}); parent.append(group);
    parts().embedding(group,p);
    p.edges.forEach(edge => {
      const path=curve(group,edge.points,edge.kind,{'data-from':edge.from,'data-to':edge.to});
      if(edge.from==='projection') {
        path.style.stroke=gateColors[edge.to][1];group.lastChild.style.fill=gateColors[edge.to][1];
      }
    });
    for (const block of p.blocks) {
      const matrix = el('g', {class: 'recurrent-matrix lesson-matrix', 'data-part': block.id, 'data-role': block.role,
        'data-shape': block.shape.join(','), transform: `translate(${block.x},${block.y})`});
      const {group: cells} = tensors.renderCells(matrix, block.shape, {width: block.width, height: block.height, maxCell:block.geometry.cell, gap:block.geometry.gap, displayShape: block.geometry.displayShape});
      if (block.id === 'joined') for (const square of cells.children) square.setAttribute('data-concat-part', +square.dataset.col < p.inputDim ? 'x' : 'h');
      if(block.id==='x.current') {
        const time=Math.min(2,node.recurrentCell.timeSteps);
        node.recurrentCell.tokenSequences.forEach((sentence,row)=>{
          const token=sentence[time-1],y=row*(block.geometry.cell+block.geometry.gap)+block.geometry.cell/2;
          matrix.append(el('text',{class:'lesson-token',style:'font-size:12px',x:-34,y,'text-anchor':'end','dominant-baseline':'central',
            'data-token':token,'data-batch-row':row,'data-embedding':JSON.stringify(node.recurrentCell.tokenEmbeddings[token])},token));
          curve(matrix,[{x:-28,y},{x:-20,y},{x:-12,y},{x:-3,y}],'embedding');
        });
        text(group,`Token lookup example: t = ${time}`,p.embedding.x+18,p.embedding.y+25,'lesson-note','start');
      }
      text(matrix, block.label, block.width / 2, block.below ? block.height + 20 : -34, 'lesson-card-title');
      text(matrix, `[${block.shape.join(',')}]`, block.width / 2, block.below ? block.height + 45 : -9, 'lesson-card-shape');
      group.append(matrix);
    }
    for (const gate of p.gates) {
      const card = el('g', {class: 'lesson-card gate', 'data-gate': gate.id, 'data-gate-activation': gate.activation, 'data-shape': gate.shape.join(','), transform: `translate(${gate.x},${gate.y})`});
      const [fill,stroke]=gateColors[gate.id];
      card.append(el('rect', {width:gate.width,height:gate.height,rx:8,style:`fill:${fill};stroke:${stroke}`}));
      text(card, gate.title, gate.width / 2, 25, 'lesson-card-title');
      parts().activation(card,gate.activation,gate.width/2,65,gate.shape);
      text(card,`[${gate.shape}]`,gate.width/2,110,'lesson-card-shape');
      group.append(card);
    }
    for (const op of p.operators) {
      const circle = el('g', {class: 'lesson-operator', 'data-operation': op.id});
      circle.append(el('circle', {cx: op.x, cy: op.y, r: 17})); text(circle, op.symbol, op.x, op.y + 6, 'lesson-operator-symbol'); group.append(circle);
    }
    parts().activation(group,'tanh',p.tanh.x+30,p.tanh.y+30,[p.batchSize,p.hiddenDim],{'data-operation':'tanh'});
    text(group, 'keep', p.width * .385, 79); text(group, 'write', p.width * .53 + 29, 171, 'lesson-note', 'start');
    const ribbon = el('g', {class: 'lstm-projection'});
    ribbon.append(el('rect', {...p.band, rx: 8, class: 'lesson-detail-bg'}));
    const control = el('g', {class: 'recurrent-band-toggle', 'data-owner': node.id, 'aria-expanded': p.expanded,
      'aria-label': `${p.expanded ? 'Collapse' : 'Expand'} packed gate projection`});
    control.append(el('rect', {x: p.band.x, y: p.band.y, width: p.band.width, height: 52, style: 'fill:transparent;stroke:none'}));
    text(control,'Four projections packed into one W',p.band.x+16,p.band.y+29,'lesson-row-title','start');
    text(control,`W [${p.inputDim+p.hiddenDim},${4*p.hiddenDim}] · shared over time`,p.band.x+p.band.width-48,p.band.y+29,'lesson-note','end');
    text(control,p.expanded?'−':'+',p.band.x+p.band.width-20,p.band.y+28,'lesson-row-title');
    activate(control, () => options.onToggleBand?.()); ribbon.append(control);
    if (p.expanded) {
      const detail = el('g', {class:'lstm-projection-detail',transform:`translate(72,${p.band.y+52})`});
      tensors.drawDense(detail,node.tensors,p.denseOptions);
      for(const block of detail.querySelectorAll('.dense-matrix')) {
        const role=block.dataset.role;
        for(const cell of block.querySelectorAll('.tensor-cell')) {
          if(role==='input') {cell.setAttribute('data-concat-part',+cell.dataset.col<p.inputDim?'x':'h');continue;}
          const gate=['f','i','g','o'][Math.floor(+cell.dataset.col/p.hiddenDim)], [fill,stroke]=gateColors[gate];
          cell.setAttribute('data-gate-slice',gate);cell.setAttribute('style',`fill:${fill};stroke:${stroke}`);
        }
        if(role==='weight') {
          const spec=p.dense.parts.find(n=>n.role==='weight');
          for(const [i,gate] of ['f','i','g','o'].entries()) {
            const first=spec.geometry.colIndices.findIndex(col=>Math.floor(col/p.hiddenDim)===i);
            const count=spec.geometry.colIndices.filter(col=>Math.floor(col/p.hiddenDim)===i).length;
            text(block,'W_'+gate,spec.gridX+(first+count/2)*(p.dense.cell+p.dense.gap)-p.dense.gap/2,
              spec.gridY+spec.geometry.height+52,'lstm-slice-label');
          }
        }
      }
      activate(detail, () => options.onParameter?.(node.recurrentCell.parameter)); ribbon.append(detail);
    }
    group.append(ribbon);
    for(const loop of p.loopbacks) {
      const path=curve(group,loop.points,loop.kind,{'data-from':loop.from,'data-to':loop.to,'data-delay':'next-time-step','data-state':loop.state});
      path.classList.add('lstm-loopback');
      path.append(el('title',{},`${loop.state}_t is the previous ${loop.state} input on the next call; not a connection into the past.`));
    }
    text(group,'c_t → previous c on the next step',p.width*.35,3,'lstm-loop-label');
    const prior=p.blocks.find(b=>b.id==='h.previous');
    text(group,'h_t → previous h on the next step',(prior.x+prior.width+p.width-12)/2,prior.y-16,'lstm-loop-label');
    return {group, ...p};
  }
  const api = {plan, draw};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasLSTMCell = api;
})(globalThis);
