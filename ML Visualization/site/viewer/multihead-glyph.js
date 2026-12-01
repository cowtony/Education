/* Two heads in parallel; head detail is local, concat and W_O remain the main story. */
(function(root) {
  const math = root.ModelAtlasMultiHeadMath || require('./multihead-math');
  const column = vector => vector.map(value => [value]);
  const format = value => value !== 0 && +value.toFixed(3) === 0 ? '≈0' : String(Number(value.toFixed(3)));
  function plan(open = []) {
    const centers = [300, 750, 1200], edges = [], uses = [];
    const outputs = centers.map((center, index) => ({id: 'output.' + index, index, x: center - 48, y: 65, width: 96, height: 145}));
    const outputProjection = {id: 'output-projection', x: open.includes('output-projection') ? 450 : 600,
      y: 280, width: open.includes('output-projection') ? 600 : 300, height: 200};
    const concatY = outputProjection.y + outputProjection.height + 75;
    const concatenated = centers.map((center, index) => ({id: 'concat.' + index, index, x: center - 112, y: concatY, width: 224, height: 165}));
    const headY = concatY + 260;
    const anyHeadOpen = open.includes('head.0') || open.includes('head.1');
    const heads = [40, 790].map((x, index) => {
      const expanded = open.includes('head.' + index), height = anyHeadOpen ? 650 : 450;
      const contexts = [145, 345, 545].map((offset, position) => ({
        id: 'context.' + index + '.' + position, index: position, head: index,
        x: x + offset - 42, y: headY + 55, width: 84, height: 105,
      }));
      const operation = {id: 'attention.' + index, x: x + 65, y: headY + 185, width: 550, height: expanded ? 280 : 70};
      const projections = ['Q', 'K', 'V'].map((role, i) => ({
        id: 'W_' + role + (index + 1), role, head: index, x: x + 150 + i * 200 - 39,
        y: headY + (anyHeadOpen ? 535 : 335), width: 78, height: 38, cell: 18,
      }));
      return {id: 'head.' + index, index, x, y: headY, width: 670, height, contexts, operation, projections};
    });
    const inputY = headY + Math.max(...heads.map(head => head.height)) + 85;
    const inputs = centers.map((center, index) => ({id: 'x.' + index, index, x: center - 42, y: inputY, width: 84, height: 135}));
    const wo = {id: 'W_O', x: 707, y: outputProjection.y + 52, width: 86, height: 86, cell: 20};
    function connect(from, to, kind, metadata = {}, fromOffset = 0, toOffset = 0) {
      const start = {x: from.x + from.width / 2 + fromOffset, y: from.y - 3};
      const end = {x: to.x + to.width / 2 + toOffset, y: to.y + to.height + 3};
      const handle = Math.min(65, (start.y - end.y) / 2);
      edges.push({from: from.id, to: to.id, kind, ...metadata,
        points: [start, {x: start.x, y: start.y - (['concat', 'output'].includes(kind) ? 150 : handle)},
          {x: end.x, y: end.y + handle}, end]});
    }
    for (const head of heads) {
      for (const projection of head.projections) {
        for (const input of inputs) {
          const portX = projection.x + (input.index + 1) * projection.width / 4;
          const useId = projection.id + '.use.' + input.index;
          uses.push({id: useId, parameter: projection.id, head: head.index, position: input.index,
            x: portX, y: projection.y + projection.height});
          connect(input, {id: useId, x: portX, y: projection.y, width: 0, height: projection.height},
            'projection-input', {head: head.index, position: input.index, parameter: projection.id, role: projection.role}, (head.index ? 1 : -1) * 12);
        }
        connect(projection, head.operation, 'projection-output',
          {head: head.index, parameter: projection.id, role: projection.role}, 0, projection.x + projection.width / 2 - head.operation.x - head.operation.width / 2);
      }
      for (const context of head.contexts) {
        connect(head.operation, context, 'context', {head: head.index, position: context.index},
          context.x + context.width / 2 - head.operation.x - head.operation.width / 2);
        connect(context, concatenated[context.index], 'concat', {head: head.index, position: context.index}, 0, head.index ? 24 : -24);
      }
    }
    for (const item of concatenated) {
      const portX = wo.x + (item.index + 1) * wo.width / 4;
      const useId = wo.id + '.use.' + item.index;
      uses.push({id: useId, parameter: wo.id, position: item.index, x: portX, y: wo.y + wo.height});
      connect(item, {id: useId, x: portX, y: wo.y, width: 0, height: wo.height}, 'output-input',
        {parameter: wo.id, position: item.index});
      connect({id: useId, x: portX, y: wo.y, width: 0, height: 0}, outputs[item.index], 'output',
        {parameter: wo.id, position: item.index});
    }
    return {width: 1500, height: inputY + 170, inputs, heads, concatenated, outputProjection, wo, outputs, edges, uses};
  }
  function draw(parent, example, query, {open = [], selected = null, onToggle, onSelect, onQuery} = {}) {
    const {el, text, curve, activate, matrix} = root.ModelAtlasLessonSVG;
    const calculated = math.compute(example), position = calculated.queries.findIndex(item => item.id === query.id);
    if (position < 0) throw new Error('Unknown selected position');
    const p = plan(open), group = el('g', {class: 'attention-diagram multihead-diagram', 'data-query-id': query.id,
      'data-query-index': position + 1, 'data-attention-mode': 'multihead',
      'aria-label': 'One sequence feeds two independent attention heads. Contexts concatenate by token position, then one shared output projection mixes their dimensions.'});
    parent.replaceChildren(group);
    text(group, 'Two independent heads → concat by position → one W_O', 40, 32, 'attention-hero-equation', 'start');
    const frames = el('g'), routes = el('g', {class: 'attention-routes mha-routes'}), content = el('g');
    group.append(frames, routes, content);
    for (const edge of [...p.edges].sort((a, b) => Number(a.position === position) - Number(b.position === position))) {
      const path = curve(routes, edge.points, edge.kind, {'data-from': edge.from, 'data-to': edge.to,
        'data-parameter': edge.parameter || '', 'data-position': edge.position ?? '', 'data-head': edge.head ?? '', 'data-role': edge.role || ''});
      path.nextElementSibling.dataset.head = edge.head ?? '';
      path.nextElementSibling.dataset.role = edge.role || '';
      if (edge.position !== undefined && edge.position !== position) {
        path.classList.add('inactive-query'); path.nextElementSibling.classList.add('inactive-query');
        path.previousElementSibling.classList.add('inactive-query');
      }
      if (selected !== null && edge.position === selected) path.classList.add('source-selected');
    }
    function panel(item, title, role, toggle = false) {
      const box = el('g', {class: 'attention-stage ' + role, 'data-part': item.id});
      const frame = el('rect', {class: 'attention-frame attention-stage ' + role + (item.index === position && !toggle ? ' active-query' : ''),
        x: item.x, y: item.y, width: item.width, height: item.height, rx: 10});
      frame.addEventListener('click', event => {
        event.stopPropagation();
        if (toggle) { if (!open.includes(item.id)) onToggle(item.id); }
        else onQuery(calculated.queries[item.index].id, item.id);
      });
      frames.append(frame);
      content.append(box);
      if (toggle) {
        const header = el('g', {class: 'attention-stage-toggle', 'data-stage': item.id, 'aria-expanded': open.includes(item.id),
          'aria-label': (open.includes(item.id) ? 'Collapse ' : 'Expand ') + title});
        header.append(el('rect', {x: item.x, y: item.y, width: item.width, height: 40, fill: 'transparent'}));
        text(header, title, item.x + 16, item.y + 25, 'attention-stage-title', 'start');
        text(header, open.includes(item.id) ? '−' : '+', item.x + item.width - 17, item.y + 25, 'attention-stage-title');
        activate(header, () => onToggle(item.id)); box.append(header);
        box.addEventListener('click', event => { if (!open.includes(item.id)) { event.stopPropagation(); onToggle(item.id); } });
      } else text(box, title, item.x + item.width / 2, item.y + 23, 'mha-vector-title');
      return box;
    }
    function vector(item, label, values, role, callback) {
      const box = panel(item, label, role);
      const grid = matrix(box, item.id, label, column(values), item.x + item.width / 2 - 8, item.y + 37,
        {cell: 16, role, labels: false});
      text(box, '[' + values.length + ',1]', item.x + item.width / 2, item.y + 37 + grid.height + 19, 'attention-vector-shape');
      box.dataset.position = item.index;
      if (callback) { box.classList.add('attention-vector'); activate(box, callback); }
      if (item.index === position) box.classList.add('active-query');
      return box;
    }
    for (const input of p.inputs) {
      const box = vector(input, 'x_' + (input.index + 1), calculated.inputs[input.index], 'input',
        () => onQuery(calculated.queries[input.index].id, input.id));
      const wordY = input.y + 72, word = example.tokens[input.index];
      text(box, word, input.x - 20, wordY + 4, 'attention-word', 'end').setAttribute('data-token', word);
      curve(box, [{x: input.x - 14, y: wordY}, {x: input.x - 4, y: wordY},
        {x: input.x + 17, y: wordY}, {x: input.x + 30, y: wordY}], 'embedding', {'data-from': word, 'data-to': input.id});
    }
    for (const head of p.heads) {
      const data = calculated.heads[head.index], expanded = open.includes(head.id);
      const box = panel(head, data.label, 'head-' + head.index, true);
      const operation = head.operation;
      frames.append(el('rect', {class: 'attention-frame mha-operation', x: operation.x, y: operation.y, width: operation.width, height: operation.height, rx: 8}));
      for (const context of head.contexts) {
        vector(context, 'c_' + (head.index + 1) + ',' + (context.index + 1), data.contexts[context.index], 'head-' + head.index,
          () => onQuery(calculated.queries[context.index].id, context.id));
      }
      for (const projection of head.projections) {
        const role = {Q: 'query', K: 'key', V: 'value'}[projection.role];
        const grid = matrix(box, projection.id, projection.id, data.projections[projection.role].values,
          projection.x, projection.y, {cell: 18, role: 'parameter ' + role, numbers: expanded, labels: false});
        text(box, projection.id + ' [2,4]', projection.x - 10, projection.y + 23, 'attention-parameter-title ' + role, 'end');
        grid.group.setAttribute('aria-label', (expanded ? 'Collapse ' : 'Expand ') + data.label);
        activate(grid.group, () => onToggle(head.id));
        text(box, projection.role + ' [2,3]', projection.x + projection.width / 2 + 13,
          operation.y + operation.height + 30, 'mha-projected-label ' + role, 'start');
      }
      if (!expanded) {
        const label = el('g', {class: 'mha-attention-summary', 'data-head': head.index,
          'aria-label': 'Expand ' + data.label + ' dot products, source Softmax and weighted sums'});
        label.append(el('rect', {x: operation.x, y: operation.y, width: operation.width, height: operation.height, fill: 'transparent'}));
        text(label, 'Scaled dot-product attention', operation.x + operation.width / 2, operation.y + 29, 'attention-stage-title');
        text(label, 'Own weights · one context per position', operation.x + operation.width / 2, operation.y + 51, 'attention-small');
        activate(label, () => onToggle(head.id)); box.append(label);
      } else {
        const read = data.reads[position], top = operation.y + 54;
        text(box, 'Inside ' + data.label + ' · Query position ' + (position + 1), operation.x + 18, operation.y + 23, 'attention-note', 'start');
        matrix(box, 'KT.' + head.index, 'Kᵀ', data.K, head.x + 95, top, {cell: 24, role: 'key', numbers: true});
        text(box, '×', head.x + 178, top + 44, 'attention-op');
        matrix(box, 'q.' + head.index, 'q_' + (head.index + 1) + ',' + (position + 1), column(data.Q[position]),
          head.x + 205, top + 13, {cell: 24, role: 'query', numbers: true});
        text(box, '÷ √2', head.x + 276, top + 44, 'attention-equation');
        text(box, '=', head.x + 310, top + 44, 'attention-op');
        matrix(box, 'scores.' + head.index, 's', column(read.scores), head.x + 327, top, {cell: 24, role: 'key', numbers: true});
        text(box, 'Softmax →', head.x + 398, top + 44, 'attention-small');
        matrix(box, 'weights.' + head.index, 'α', column(read.weights), head.x + 462, top, {cell: 24, role: 'weights', numbers: true});
        const lower = top + 124;
        matrix(box, 'V.' + head.index, 'V', root.ModelAtlasAttentionMath.columns(data.V), head.x + 109, lower + 13,
          {cell: 24, role: 'value', numbers: true});
        text(box, '×', head.x + 218, lower + 44, 'attention-op');
        matrix(box, 'read-alpha.' + head.index, 'α', column(read.weights), head.x + 255, lower,
          {cell: 24, role: 'weights', numbers: true});
        text(box, '=', head.x + 321, lower + 44, 'attention-op');
        matrix(box, 'read-context.' + head.index, 'c_' + (head.index + 1) + ',' + (position + 1), column(read.context),
          head.x + 374, lower + 13, {cell: 24, role: 'head-' + head.index, numbers: true});
        text(box, 'All positions contribute; this head normalizes its own scores.', head.x + 79,
          operation.y + operation.height - 11, 'attention-small', 'start');
      }
    }
    for (const item of p.concatenated) {
      const box = panel(item, 'Concat · position ' + (item.index + 1), 'concat');
      box.dataset.headOrder = '0,1'; box.dataset.axis = '0'; box.dataset.position = item.index;
      const grid = matrix(box, item.id, 'z_' + (item.index + 1), column(calculated.concatenated[item.index]), item.x + 92, item.y + 40,
        {cell: 16, role: 'input', labels: false, rowRoles: ['head-0', 'head-0', 'head-1', 'head-1']});
      text(box, 'Head 1', item.x + 80, item.y + 62, 'mha-head-label head-0', 'end');
      text(box, 'Head 2', item.x + 80, item.y + 98, 'mha-head-label head-1', 'end');
      text(box, '[4,1]', item.x + 100, item.y + 40 + grid.height + 18, 'attention-vector-shape');
      text(box, 'c_1,' + (item.index + 1) + ' ⊕ c_2,' + (item.index + 1), item.x + 112, item.y + 150, 'attention-small');
      box.dataset.sourceContexts = JSON.stringify(p.heads.map(head => head.contexts[item.index].id));
      activate(box, () => onQuery(calculated.queries[item.index].id, item.id));
      if (item.index === position) box.classList.add('active-query');
    }
    const woBox = panel(p.outputProjection, 'W_O', 'parameter-group', true);
    const wo = matrix(woBox, 'W_O', 'W_O', example.outputProjection.values, p.wo.x, p.wo.y,
      {cell: 20, role: 'parameter output', numbers: open.includes(p.outputProjection.id), labels: false});
    text(woBox, 'W_O [4,4]', p.wo.x - 20, p.wo.y + 47, 'attention-parameter-title', 'end');
    activate(wo.group, () => onToggle(p.outputProjection.id));
    if (open.includes(p.outputProjection.id)) {
      text(woBox, '×', p.wo.x + 115, p.wo.y + 47, 'attention-op');
      matrix(woBox, 'output-z', 'z_' + (position + 1), column(calculated.concatenated[position]), p.wo.x + 149, p.wo.y,
        {cell: 20, role: 'input', numbers: true, rowRoles: ['head-0', 'head-0', 'head-1', 'head-1']});
      text(woBox, '=', p.wo.x + 197, p.wo.y + 47, 'attention-op');
      matrix(woBox, 'output-y', 'y_' + (position + 1), column(calculated.outputs[position]), p.wo.x + 233, p.wo.y,
        {cell: 20, role: 'output', numbers: true});
    }
    for (const item of p.outputs) {
      vector(item, 'y_' + (item.index + 1), calculated.outputs[item.index], 'output',
        () => onQuery(calculated.queries[item.index].id, item.id));
    }
    for (const use of p.uses) {
      content.append(el('circle', {class: 'mha-use-port', cx: use.x, cy: use.y, r: 2.5,
        'data-use': use.id, 'data-parameter': use.parameter, 'data-position': use.position, 'data-head': use.head ?? ''}));
    }
    return {...p, result: {context: calculated.outputs[position]}, calculated, group};
  }
  const api = {plan, draw, format};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasMultiHeadGlyph = api;
})(globalThis);
