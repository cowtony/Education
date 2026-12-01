/* Vector-first attention. Matrices are a secondary, column-vector view. */
(function(root) {
  const math = root.ModelAtlasAttentionMath || (typeof module === 'object' ? require('./attention-math') : null);
  const tensors = root.ModelAtlasTensorGlyph || (typeof module === 'object' ? require('./tensor-glyph') : null);
  const column = vector => vector.map(value => [value]);
  function format(value) {
    const rounded = Number(value.toFixed(3));
    return value !== 0 && rounded === 0 ? '≈0' : String(rounded);
  }
  function plan(open = [], queryIndex = 1, {mode = 'cross'} = {}) {
    if (!['cross', 'self'].includes(mode)) throw new Error('Unknown attention mode');
    const self = mode === 'self', queryCount = self ? 3 : 4;
    const sourceInputsExpanded = open.includes('source-inputs');
    const queryInputsExpanded = !self && open.includes('query-inputs');
    if (!Number.isInteger(queryIndex) || queryIndex < 0 || queryIndex >= queryCount) throw new Error('Unknown query position');
    const sourceSlots = [0, 1, 2].map(() => sourceInputsExpanded ? 360 : 220);
    const sourceWidth = self ? 740 : sourceSlots.reduce((sum, width) => sum + width, 80);
    const queryStart = 30 + sourceWidth + (self ? 15 : 60);
    let nextX = queryStart;
    const columns = Array.from({length: queryCount}, (_, index) => {
      const read = {id: 'read.' + index, queryIndex: index, x: nextX + 45, y: 75,
        width: open.includes('read.' + index) ? 510 : 180, height: open.includes('read.' + index) ? 280 : 190};
      const weights = {id: 'weights.' + index, queryIndex: index, x: nextX,
        width: open.includes('weights.' + index) ? 555 : 270, height: open.includes('weights.' + index) ? 385 : 200};
      nextX += Math.max(45 + read.width, weights.width,
        (self ? sourceInputsExpanded : queryInputsExpanded) ? 340 : 0) + 40;
      return {index, center: weights.x + 135, read, weights};
    });
    // Align row bottoms to keep every fan-in in its own gap, including partial disclosure.
    const readBottom = 75 + Math.max(...columns.map(item => item.read.height));
    const weightsY = readBottom + 80, weightsBottom = weightsY + Math.max(...columns.map(item => item.weights.height));
    columns.forEach(item => {
      item.read.y = readBottom - item.read.height;
      item.weights.y = weightsBottom - item.weights.height;
    });
    const vectorY = weightsBottom + 100;
    const source = {id: self ? 'projections' : 'source', x: 30, y: vectorY + 180,
      width: self ? nextX - 70 : sourceWidth, height: open.includes(self ? 'projections' : 'source') ? 290 : 220};
    const targets = self ? source : {id: 'targets', x: queryStart, y: source.y, width: nextX - queryStart - 40, height: open.includes('targets') ? 290 : 220};
    const inputY = Math.max(source.y + source.height, targets.y + targets.height) + 60;
    const sourceInputs = {id: 'source-inputs', x: source.x, y: inputY, width: source.width,
      height: sourceInputsExpanded ? 484 : 256};
    const queryInputs = self ? null : {id: 'query-inputs', x: targets.x - 40, y: inputY, width: targets.width + 80,
      height: queryInputsExpanded ? 484 : 256};
    let sourceOffset = 40;
    const sourceCenters = self ? [150, 370, 590] : sourceSlots.map(width => { const center = sourceOffset + width / 2; sourceOffset += width; return center; });
    const inputCenters = self ? [source.x + 200, source.x + source.width / 2, source.x + source.width - 180] : sourceCenters;
    const vectors = [], edges = [], uses = [];
    const point = (x, y) => ({x, y});
    const parameterGrid = (id, band, x, rows, cell) => {
      const width = 4 * (cell + 2) - 2, height = rows * (cell + 2) - 2;
      return {id, band: band.id, x, y: band.y + 135 - height / 2, width, height, cell};
    };
    const projections = {
      W_K: parameterGrid('W_K', source, source.x + 132, 2, 20),
      W_V: parameterGrid('W_V', source, source.x + 500, 4, 20),
      W_Q: parameterGrid('W_Q', targets, self ? columns[1].center - 43 :
        targets.x + (targets.width - (open.includes('targets') ? 110 : 86)) / 2, 2, self ? 20 : open.includes('targets') ? 26 : 20),
    };
    const vector = (id, center, y, dimension, role, index) => {
      const input = role === 'input' || role === 'query-input';
      const expanded = role === 'input' ? sourceInputsExpanded : role === 'query-input' && queryInputsExpanded;
      const width = input ? expanded ? 340 : 128 : 84;
      const item = {id, x: center - width / 2, y, width, height: input ? expanded ? 410 : 182 : 62 + dimension * 18, role, index, dimension};
      vectors.push(item); return item;
    };
    const up = (from, to, kind, metadata = {}, offset = 0, targetOffset = 0) => {
      const a = point(from.x + from.width / 2 + offset, from.y - 3), z = point(to.x + to.width / 2 + targetOffset, to.y + to.height + 3);
      const handle = Math.min(44, (a.y - z.y) / 2);
      edges.push({from: from.id, to: to.id, kind, ...metadata, points: [a, point(a.x, a.y - handle), point(z.x, z.y + handle), z]});
    };
    const projection = (input, output, parameter, metadata, offset = 0) => {
      const grid = projections[parameter];
      const center=grid.x+grid.width/2,useId=parameter+'.use.'+output.index;
      const port = {id: useId, x: center, width: 0, height: 0};
      // Shared junctions address the whole transform, never individual matrix columns.
      uses.push({id:useId,parameter,band:grid.band,entry:point(center,grid.y+grid.height+20),exit:point(center,grid.y-20),...metadata});
      up(input,{...port,y:grid.y+grid.height+20},'projection-input',{parameter,...metadata},offset);
      up({...port,y:grid.y-20},output,'projection-output',{parameter,...metadata});
      if (parameter === 'W_V') {
        const points = edges.at(-1).points;
        // Move into the Value's open column before passing the Key row.
        const turn = point(points[3].x, vectorY + 140);
        edges.at(-1).points = [points[0], point(points[0].x, points[0].y - 40),
          point(turn.x, turn.y + 40), turn, point(turn.x, turn.y - 50), points[2], points[3]];
      } else {
        edges.at(-1).points[1].y = grid.y - 140;
      }
    };
    sourceCenters.forEach((center, i) => {
      const x = vector('x.' + i, inputCenters[i], sourceInputs.y + 44, 4, 'input', i);
      const k = vector('k.' + i, center - 46, vectorY, 2, 'key', i);
      // Values sit beside the read row; their fan-out stays above the weight cards.
      const v = vector('v.' + i, center + 46, weightsY, 4, 'value', i);
      projection(x, k, 'W_K', {sourceIndex: i}, -12);
      projection(x, v, 'W_V', {sourceIndex: i}, 12);
      for (const item of columns) {
        const metadata = {sourceIndex: i, queryIndex: item.index};
        up(k, {...item.weights, width: 270}, 'key', metadata, 0, -63 + i * 19);
        up(v, {...item.read, width: 180}, 'value', metadata, 0, -63 + i * 19);
      }
    });
    columns.forEach(({center, index: i, read, weights}) => {
      const x = self ? vectors.find(item => item.id === 'x.' + i) : vector('target.' + i, center, queryInputs.y + 44, 4, 'query-input', i);
      const q = vector('q.' + i, center, vectorY, 2, 'query', i);
      projection(x, q, 'W_Q', self ? {queryIndex: i, sourceIndex: i} : {queryIndex: i}, self ? 20 : 0);
      up(q, {...weights, width: 270}, 'query', {queryIndex: i});
      up({...weights, width: 270}, {...read, width: 180}, 'weight', {queryIndex: i});
    });
    return {width: nextX + 40, height: inputY + Math.max(sourceInputs.height, queryInputs?.height || 0) + 24,
      mode, columns, source, targets, sourceInputs, queryInputs, projections, vectors, edges, uses, queryIndex};
  }
  function draw(parent, example, query, {open = [], selected = null, onToggle, onSelect, onQuery} = {}) {
    const {el, text, curve, activate} = root.ModelAtlasLessonSVG;
    const self = example.mode === 'self', queryCount = self ? 3 : 4;
    if (example.inputs.length !== 3 || example.queries.length !== queryCount || example.inputs.some(x => x.length !== 4) ||
        example.keys.some(k => k.length !== 2) || example.values.some(v => v.length !== 4) ||
        example.queries.some(q => q.input.length !== 4 || q.vector.length !== 2)) throw new Error('This vector-first layout expects the declared four-dimensional input formation fixture');
    const j = example.queries.findIndex(item => item.id === query.id) + 1;
    const p = plan(open, j - 1, {mode: self ? 'self' : 'cross'}), results = example.queries.map(item => math.attention(item.vector, example.keys, example.values));
    const result = results[j - 1];
    const group = el('g', {class: 'attention-diagram vector-first', 'data-attention-mode': p.mode, 'data-query-id': query.id, 'data-query-index': j,
      'data-selected-source': selected ?? '', 'aria-label': self ?
        'One sequence X supplies all Queries, Keys and Values through three independent shared projections. Each query produces its own context; every source position is visible.' :
        'Four queries each produce their own weight column and context column, using the same Keys and Values. Selection changes highlighting only.'});
    parent.replaceChildren(group);
    const formula = 'c_:' + j + ' = ' + example.tokens.map((_, i) => 'α_' + (i + 1) + j + ' v_:' + (i + 1)).join(' + ') + ' = V α_:' + j;
    text(group, formula, 38, 38, 'attention-hero-equation', 'start');
    const routes = el('g', {class: 'attention-routes'}); group.append(routes);
    function drawRoutes(layer, edges) {
      // Draw muted routes first so the focused query stays legible at shared fan-outs.
      [...edges].sort((a, b) => Number(a.queryIndex === j - 1) - Number(b.queryIndex === j - 1)).forEach(edge => {
        const selectedEdge = selected !== null && edge.sourceIndex === selected;
        const inactive = edge.queryIndex !== undefined && edge.queryIndex !== j - 1;
        const path = curve(layer, edge.points, edge.kind, {'data-from': edge.from, 'data-to': edge.to,
          'data-source-index': edge.sourceIndex ?? '', 'data-query-index': edge.queryIndex ?? '', 'data-parameter': edge.parameter || '',
          'data-attention-weight': edge.kind === 'value' ? results[edge.queryIndex].weights[edge.sourceIndex] : ''});
        path.nextElementSibling.dataset.parameter = edge.parameter || '';
        if (selectedEdge) path.classList.add('source-selected');
        if (inactive) {
          path.classList.add('inactive-query');
          path.nextElementSibling.classList.add('inactive-query');
          path.previousElementSibling.classList.add('inactive-query');
        }
        if (edge.kind === 'value') path.style.strokeWidth = 1.8 + 2.4 * results[edge.queryIndex].weights[edge.sourceIndex];
      });
    }
    drawRoutes(routes, p.edges.filter(edge => !edge.parameter));
    function panel(item, title, role, note) {
      const queryClass = item.queryIndex === undefined ? '' : item.queryIndex === j - 1 ? ' active-query' : ' inactive-query';
      const box = el('g', {class: 'attention-stage ' + role + queryClass, 'data-part': item.id,
        'data-query-index': item.queryIndex === undefined ? '' : item.queryIndex + 1});
      box.append(el('rect', {class: 'attention-frame ' + role, x: item.x, y: item.y, width: item.width, height: item.height, rx: 10}));
      const header = el('g', {class: 'attention-stage-toggle', 'data-stage': item.id, 'aria-expanded': open.includes(item.id),
        'aria-label': (open.includes(item.id) ? 'Collapse ' : 'Expand ') + title});
      header.append(el('rect', {x: item.x, y: item.y, width: item.width, height: 40, fill: 'transparent'}));
      const titleX = item.x + 16;
      text(header, title, titleX, item.y + 25, 'attention-stage-title', 'start');
      text(header, open.includes(item.id) ? '−' : '+', item.x + item.width - 17, item.y + 25, 'attention-stage-title');
      activate(header, () => onToggle(item.id)); box.append(header);
      box.addEventListener('click', event => { if (!open.includes(item.id)) { event.stopPropagation(); onToggle(item.id); } });
      if (note) text(box, note, item.x + 16, item.y + item.height - 13, 'attention-small', 'start');
      group.append(box); return box;
    }
    function matrix(parent, id, label, data, x, y, cell, role, {numbers = true, sourceAxis, labels = true} = {}) {
      const rows = data.length, cols = data[0].length;
      const geometry = tensors.plan([rows, cols], {width: cols * (cell + 2) - 2, height: rows * (cell + 2) - 2,
        maxCell: cell, gap: 2, displayShape: [rows, cols]});
      const table = el('g', {class: 'attention-matrix ' + role, 'data-matrix': id, 'data-shape': rows + ',' + cols,
        'data-values': JSON.stringify(data), transform: 'translate(' + x + ',' + y + ')'});
      if (labels) text(table, label + ' [' + rows + ',' + cols + ']', geometry.width / 2, -15, 'attention-matrix-title');
      for (let row = 0; row < rows; row++) {
        const cells = el('g', {class: sourceAxis === 'row' ? 'attention-source' : '', 'data-row': row});
        if (sourceAxis === 'row') {
          cells.dataset.sourceIndex = row;
          cells.setAttribute('aria-label', 'Trace source ' + (row + 1) + ': ' + example.tokens[row]);
          activate(cells, () => onSelect(row, id));
        }
        for (let col = 0; col < cols; col++) {
          const source = sourceAxis === 'row' ? row : sourceAxis === 'column' ? col : null;
          const rect = el('rect', {class: 'attention-cell' + (selected !== null && source === selected ? ' selected' : ''),
            x: col * (cell + 2), y: row * (cell + 2), width: cell, height: cell, rx: 2, 'data-row': row, 'data-column': col, 'data-value': data[row][col]});
          rect.append(el('title', {}, label + '[' + row + ',' + col + '] = ' + data[row][col])); cells.append(rect);
          if (numbers) {
            const value = format(data[row][col]);
            const labelNode = text(cells, value, col * (cell + 2) + cell / 2, row * (cell + 2) + cell / 2 + 4, 'attention-value');
            labelNode.style.fontSize = Math.min(12, (cell - 4) / (value.length * .62)) + 'px';
          }
        }
        table.append(cells);
      }
      parent.append(table); return geometry;
    }
    for (const item of p.columns) {
      const {index, read: r, weights: w} = item, position = index + 1, output = results[index];
      const read = panel(r, 'Context c_:' + position, 'output');
      const contextCell = open.includes(r.id) ? 30 : 18;
      const c = matrix(read, 'context.' + index, 'c_:' + position, column(output.context), r.x + 90 - contextCell / 2, r.y + 57,
        contextCell, 'output', {numbers: open.includes(r.id), labels: false});
      text(read, '[' + output.context.length + ',1]', r.x + 90, r.y + 57 + c.height + 19, 'attention-matrix-title');
      if (open.includes(r.id)) {
        text(read, '=', r.x + 150, r.y + 121, 'attention-op');
        matrix(read, 'read-V.' + index, 'V', math.columns(example.values), r.x + 195, r.y + 57, 30, 'value', {sourceAxis: 'column'});
        text(read, '×', r.x + 317, r.y + 121, 'attention-op');
        matrix(read, 'read-alpha.' + index, 'α_:' + position, column(output.weights), r.x + 350, r.y + 73, 30, 'weights', {sourceAxis: 'row'});
        text(read, 'Same Values V × this query’s weights → this context', r.x + 18, r.y + 223, 'attention-small', 'start');
        text(read, selected === null ? 'All Values contribute; this is not concatenation or argmax.' :
          'α_' + (selected + 1) + position + ' v_:' + (selected + 1) + ' contributes [' + output.contributions[selected].map(format).join(', ') + ']ᵀ',
          r.x + 18, r.y + 251, 'attention-small', 'start');
      } else text(read, 'V α_:' + position, r.x + 90, r.y + 172, 'attention-small');

      const weights = panel(w, 'Weights α_:' + position, 'weights', 'Kᵀ q → Softmax · Sum = 1');
      matrix(weights, 'weights.' + index, 'α_:' + position, column(output.weights), w.x + 119, w.y + 53, 32, 'weights', {labels: false, sourceAxis: 'row'});
      example.tokens.forEach((_, i) => text(weights, 'α_' + (i + 1) + position, w.x + 93, w.y + 75 + 34 * i, 'attention-weight-name', 'end'));
      text(weights, '[' + output.weights.length + ',1]', w.x + 135, w.y + 169, 'attention-matrix-title');
      if (open.includes(w.id)) {
        const y = w.y + 237;
        matrix(weights, 'score-KT.' + index, 'Kᵀ', example.keys, w.x + 23, y, 26, 'key', {sourceAxis: 'row'});
        text(weights, '×', w.x + 102, y + 43, 'attention-op');
        matrix(weights, 'score-q.' + index, 'q_:' + position, column(example.queries[index].vector), w.x + 128, y + 14, 26, 'query');
        text(weights, '÷ √' + query.vector.length, w.x + 204, y + 43, 'attention-equation');
        text(weights, '=', w.x + 258, y + 43, 'attention-op');
        matrix(weights, 'scores.' + index, 's_:' + position, column(output.scores), w.x + 288, y, 26, 'key', {sourceAxis: 'row'});
        text(weights, 'α_:' + position + ' = softmax(s_:' + position + ')', w.x + 402, y + 43, 'attention-equation');
        text(weights, 'Same Keys K; normalize this query’s source scores only.', w.x + 18, w.y + 342, 'attention-small', 'start');
      }
    }

    const source = panel(p.source, self ? 'Shared W' : 'Source', 'parameter-group');
    const targets = self ? source : panel(p.targets, 'Queries', 'parameter-group query');
    const projectionRoutes = el('g', {class: 'attention-routes attention-projection-routes'});
    group.append(projectionRoutes);
    drawRoutes(projectionRoutes, p.edges.filter(edge => edge.parameter));
    for(const parameter of Object.keys(p.projections)) {
      const uses=p.uses.filter(use=>use.parameter===parameter),use=uses[0],grid=p.projections[parameter];
      for (const [side, port] of [['input', use.entry], ['output', use.exit]]) {
        const boundary=side==='input'?grid.y+grid.height+3:grid.y-3;
        projectionRoutes.append(el('path',{class:'attention-projection-stem','data-parameter':parameter,
          d:`M${port.x},${port.y}V${boundary}`,fill:'none',style:'fill:none'}));
        const junction=el('circle',{class:'attention-projection-port',cx:port.x,cy:port.y,r:3,
          'data-uses':JSON.stringify(uses.map(u=>u.id)),'data-port':side,'data-parameter':parameter});
        junction.append(el('title',{},`Shared ${parameter}: applied separately to each token. This junction is not a sum or concat.`));
        projectionRoutes.append(junction);
      }
    }
    function inputGroup(item, label) {
      const box = el('g', {class: 'attention-input-group', 'data-part': item.id});
      box.append(el('rect', {class: 'attention-frame input-group', x: item.x, y: item.y, width: item.width, height: item.height, rx: 10}));
      const expanded = open.includes(item.id);
      const toggle = el('g', {class: 'attention-stage-toggle attention-input-toggle',
        'data-stage': item.id, 'aria-expanded': expanded,
        'aria-label': (expanded ? 'Collapse ' : 'Expand ') +
          (item.id === 'query-inputs' ? 'query' : self ? 'shared' : 'source') +
          ' inputs: embeddings and positional encoding'});
      toggle.append(el('rect', {x: item.x + item.width - 40, y: item.y + 6, width: 34, height: 34, fill: 'transparent'}));
      text(toggle, expanded ? '−' : '+', item.x + item.width - 23, item.y + 31, 'attention-input-toggle-symbol');
      activate(toggle, () => onToggle(item.id));
      box.append(toggle);
      text(box, label, item.x + 16, item.y + item.height - 13, 'attention-small', 'start');
      group.append(box); return box;
    }
    const sourceInputGroup = inputGroup(p.sourceInputs, self ? 'One sequence X = embedding + position → Q, K and V' : 'Source X = embedding + source position');
    const queryInputGroup = self ? null : inputGroup(p.queryInputs, 'Query X′ = embedding + query position');
    for (const item of p.vectors) {
      const i = item.index, target = item.role === 'query' || item.role === 'query-input', queryItem = example.queries[i];
      const data = item.role === 'input' ? example.inputs[i] : item.role === 'key' ? example.keys[i] : item.role === 'value' ? example.values[i] : item.role === 'query' ? queryItem.vector : queryItem.input;
      const label = item.role === 'input' ? 'x_' + (i + 1) : item.role === 'query-input' ? 'x′_' + (i + 1) :
        (item.role === 'query' ? 'q' : item.role === 'key' ? 'k' : 'v') + '_:' + (i + 1);
      if (item.role === 'input' || item.role === 'query-input') {
        root.ModelAtlasAttentionInput.draw(item.role === 'input' ? sourceInputGroup : queryInputGroup, item, {
          ...(target ? queryItem : example.sourceFormation[i]), label, stream: target ? 'query' : self ? 'shared' : 'source',
        }, {expanded: open.includes(target ? 'query-inputs' : 'source-inputs'), active: target ? i === j - 1 : selected === i,
          onActivate: () => target ? onQuery(queryItem.id, item.id) : onSelect(i, item.id)});
        continue;
      }
      const classes = ['attention-vector', item.role];
      if (target) classes.push(i === j - 1 ? 'active-query' : 'inactive-query');
      else if (selected === i) classes.push('selected-source');
      const node = el('g', {class: classes.join(' '), 'data-vector': item.id, 'data-source-index': target ? '' : i,
        'data-query-id': target ? queryItem.id : '', 'data-shape': data.length + ',1', transform: 'translate(' + item.x + ',' + item.y + ')',
        'aria-pressed': target ? i === j - 1 : selected === i,
        'aria-label': label + ' [' + data.length + ',1]. ' + (target ? 'Select query ' + (i + 1) : 'Trace source ' + (i + 1))});
      node.append(el('rect', {class: 'attention-vector-frame', width: item.width, height: item.height, rx: 6}));
      text(node, label, 42, 23, 'attention-vector-title');
      matrix(node, item.id, label, column(data), 34, 34, 16, item.role, {numbers: false, labels: false});
      text(node, '[' + data.length + ',1]', 42, item.height - 12, 'attention-vector-shape');
      node.append(el('title', {}, label + ' = [' + data.join(', ') + ']ᵀ'));
      activate(node, () => target ? onQuery(queryItem.id, item.id) : onSelect(i, item.id));
      (item.role === 'input' ? sourceInputGroup : item.role === 'query-input' ? queryInputGroup : group).append(node);
    }
    for (const [key, parent, role] of [['W_K', source, 'key'], ['W_V', source, 'value'], ['W_Q', targets, 'query']]) {
      const grid = p.projections[key], expanded = open.includes(grid.band), y = grid.y + grid.height / 2;
      matrix(parent, key, key, example.projections[key], grid.x, grid.y, grid.cell, 'parameter ' + role, {numbers: expanded, labels: false});
      const table = parent.querySelector('[data-matrix="' + key + '"]');
      table.prepend(el('rect',{class:'attention-projection-outline',x:-3,y:-3,width:grid.width+6,height:grid.height+6,rx:3,fill:'none'}));
      table.setAttribute('aria-label', (expanded ? 'Collapse ' : 'Expand ') + key + ' shared projection');
      activate(table, () => onToggle(grid.band));
      text(parent, key + ' [' + example.projections[key].length + ',4]', grid.x - 18, y + 4, 'attention-parameter-title ' + role, 'end');
      if (expanded) {
        const i = key === 'W_Q' ? j - 1 : selected ?? 0;
        const input = key === 'W_Q' ? example.queries[i].input : example.inputs[i];
        const output = key === 'W_Q' ? example.queries[i].vector : role === 'key' ? example.keys[i] : example.values[i];
        const xLabel = key === 'W_Q' && !self ? 'x′_' + (i + 1) : 'x_' + (i + 1);
        const outLabel = (key === 'W_Q' ? 'q' : role === 'key' ? 'k' : 'v') + '_:' + (i + 1);
        const inputHeight = input.length * (grid.cell + 2) - 2;
        text(parent, '×', grid.x + grid.width + 24, y + 6, 'attention-op');
        matrix(parent, key + '-x', xLabel, column(input), grid.x + grid.width + 48, y - inputHeight / 2, grid.cell, key === 'W_Q' ? 'query-input' : 'input');
        text(parent, '=', grid.x + grid.width + 97, y + 6, 'attention-op');
        matrix(parent, key + '-result', outLabel, column(output), grid.x + grid.width + 125, grid.y, grid.cell, role);
      }
    }
    return {...p, result, results, group};
  }
  const api = {plan, draw, format};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasAttentionGlyph = api;
})(globalThis);
