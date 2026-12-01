/* Post-norm stage diagram; residuals originate at the exact pre-sublayer tensors. */
(function(root) {
  const math = root.ModelAtlasEncoderMath || require('./encoder-math');
  const column = vector => vector.map(value => [value]);
  const columns = vectors => vectors[0].map((_, row) => vectors.map(vector => vector[row]));
  const format = value => value !== 0 && +value.toFixed(4) === 0 ? '≈0' : String(Number(value.toFixed(4)));
  function plan(open = []) {
    const center = 850, definitions = [
      ['output', 240, 130, 240, 130],
      ['norm2', 390, 130, 1020, 360],
      ['add2', 130, 74, 570, 245],
      ['ffn', 390, 130, 1060, 490],
      ['norm1', 390, 130, 1020, 360],
      ['add1', 130, 74, 570, 245],
      ['attention', 430, 130, 1060, 460],
      ['input', 390, 130, 800, 245],
    ];
    let y = 60;
    const stages = definitions.map(([id, width, height, detailWidth, detailHeight]) => {
      const expanded = open.includes(id), item = {id, x: center - (expanded ? detailWidth : width) / 2, y,
        width: expanded ? detailWidth : width, height: expanded ? detailHeight : height, expanded};
      y += item.height + 44; return item;
    });
    const byId = Object.fromEntries(stages.map(stage => [stage.id, stage])), edges = [];
    for (const [from, to] of [['input', 'attention'], ['attention', 'add1'], ['add1', 'norm1'],
      ['norm1', 'ffn'], ['ffn', 'add2'], ['add2', 'norm2'], ['norm2', 'output']]) {
      const a = byId[from], b = byId[to], start = {x: center, y: a.y - 3}, end = {x: center, y: b.y + b.height + 3};
      edges.push({from, to, kind: 'main', points: [start, {x: center, y: start.y - 16}, {x: center, y: end.y + 16}, end]});
    }
    const maximumWidth = Math.max(...stages.map(stage => stage.width));
    for (const [from, to, side, label] of [['input', 'add1', 'left', 'X bypasses Attention'],
      ['norm1', 'add2', 'right', 'H bypasses FFN']]) {
      const a = byId[from], b = byId[to], sign = side === 'left' ? -1 : 1;
      const lane = center + sign * (maximumWidth / 2 + 125);
      const start = {x: a.x + (sign > 0 ? a.width + 3 : -3), y: a.y + a.height / 2};
      const end = {x: b.x + (sign > 0 ? b.width + 3 : -3), y: b.y + b.height / 2};
      edges.push({from, to, kind: 'residual', side, label, lane,
        points: [start, {x: start.x + sign * 80, y: start.y}, {x: lane, y: start.y}, {x: lane, y: start.y - 20},
          {x: lane, y: start.y - 100}, {x: lane, y: end.y + 100}, {x: lane, y: end.y + 20},
          {x: lane, y: end.y}, {x: end.x + sign * 80, y: end.y}, end]});
    }
    return {width: 1700, height: y + 40, stages, byId, edges};
  }
  function draw(parent, example, query, {open = [], onToggle, onQuery} = {}) {
    const {el, text, curve, activate, matrix} = root.ModelAtlasLessonSVG;
    const calculated = math.compute(example), position = calculated.queries.findIndex(item => item.id === query.id);
    if (position < 0) throw new Error('Unknown query position');
    const p = plan(open), group = el('g', {class: 'attention-diagram encoder-diagram', 'data-attention-mode': 'encoder',
      'data-query-id': query.id, 'data-query-index': position + 1,
      'aria-label': 'One post-norm encoder layer. X plus Attention(X), then LayerNorm 1; H plus FFN(H), then LayerNorm 2. Residuals preserve their exact input.'});
    parent.replaceChildren(group);
    text(group, 'One encoder block · Post-Norm', 40, 32, 'attention-hero-equation', 'start');
    const frames = el('g'), routes = el('g', {class: 'attention-routes encoder-routes'}), content = el('g');
    group.append(frames, routes, content);
    for (const edge of p.edges) {
      curve(routes, edge.points, edge.kind, {'data-from': edge.from, 'data-to': edge.to, 'data-residual-source': edge.kind === 'residual' ? edge.from : ''});
      if (edge.kind === 'residual') {
        text(content, edge.label, edge.lane + (edge.side === 'left' ? -12 : 12),
          (edge.points[0].y + edge.points.at(-1).y) / 2, 'encoder-residual-label', edge.side === 'left' ? 'end' : 'start');
      }
    }
    const values = {
      input: calculated.inputs, attention: calculated.attended.outputs, add1: calculated.residual1,
      norm1: calculated.hidden, ffn: calculated.ffn.map(item => item.output),
      add2: calculated.residual2, norm2: calculated.outputs, output: calculated.outputs,
    };
    const labels = {input: 'Position-Aware X', attention: 'Multi-Head Self-Attention', add1: 'Add 1',
      norm1: 'LayerNorm 1', ffn: 'Feed-Forward Network', add2: 'Add 2', norm2: 'LayerNorm 2', output: 'Block Output Y'};
    const notes = {input: 'Embedding + position', attention: '2 independent heads · mixes positions',
      norm1: 'Across features, separately per token', ffn: '4 → 8 → 4 · same weights per token',
      norm2: 'Across features, separately per token'};
    const symbols = {input: 'X', attention: 'A', add1: 'S_1', norm1: 'H', ffn: 'F', add2: 'S_2', norm2: 'Y', output: 'Y'};
    const rendered = {};
    for (const item of p.stages) {
      const role = item.id === 'input' ? 'input' : item.id === 'output' ? 'output' :
        item.id.startsWith('norm') ? 'normalization' : item.id.startsWith('add') ? 'residual' : 'module';
      const frame = el('rect', {class: 'attention-frame attention-stage ' + role, 'data-frame': item.id,
        x: item.x, y: item.y, width: item.width, height: item.height, rx: item.id.startsWith('add') && !item.expanded ? 28 : 10});
      frames.append(frame);
      const box = el('g', {class: 'attention-stage ' + role, 'data-part': item.id, 'data-output-shape': '4,3'});
      content.append(box); rendered[item.id] = box;
      if (item.id === 'output') {
        text(box, labels[item.id], item.x + item.width / 2, item.y + 24, 'encoder-title');
      } else {
        const header = el('g', {class: 'attention-stage-toggle', 'data-stage': item.id, 'aria-expanded': item.expanded,
          'aria-label': (item.expanded ? 'Collapse ' : 'Expand ') + labels[item.id]});
        header.append(el('rect', {x: item.x, y: item.y, width: item.width, height: 40, fill: 'transparent'}));
        text(header, labels[item.id], item.x + 16, item.y + 26, item.id.startsWith('add') ? 'encoder-add-title' : 'encoder-title', 'start');
        text(header, item.expanded ? '−' : '+', item.x + item.width - 17, item.y + 26, 'encoder-title');
        activate(header, () => onToggle(item.id)); box.append(header);
        const expand = event => { if (!item.expanded) { event.stopPropagation(); onToggle(item.id); } };
        frame.addEventListener('click', expand); box.addEventListener('click', expand);
      }
      if (item.id === 'output' || !item.expanded && !item.id.startsWith('add')) {
        const x = item.id === 'output' ? item.x + item.width / 2 - 20 : item.x + item.width - 80;
        const y = item.y + 44, grid = matrix(box, 'stage.' + item.id, symbols[item.id], columns(values[item.id]), x, y,
          {cell: 12, role: role === 'output' ? 'output' : 'input', labels: false});
        text(box, '[4,3]', x + grid.width / 2, y + grid.height + 16, 'attention-vector-shape');
        grid.group.querySelectorAll('.attention-cell').forEach(cell => {
          if (+cell.dataset.column === position) cell.classList.add('selected');
        });
        if (notes[item.id]) text(box, notes[item.id], item.x + 16, item.y + 65, 'encoder-note', 'start');
        if (item.id === 'input') text(box, 'cat · sees · cat', item.x + 16, item.y + 92, 'encoder-note', 'start');
      } else if (item.id.startsWith('add') && !item.expanded) {
        text(box, '[4,3]', item.x + item.width / 2, item.y + 54, 'attention-vector-shape');
      }
    }
    function grid(parent, id, label, data, x, y, role = 'input', cell = 22) {
      return matrix(parent, id, label, data, x, y, {cell, role, labels: true, numbers: true});
    }
    if (p.byId.input.expanded) {
      const item = p.byId.input, box = rendered.input, top = item.y + 98;
      text(box, 'Position ' + example.positions[position] + ' · ' + example.tokens[position].word +
        ' · token ID ' + example.tokens[position].id, item.x + 20, item.y + 53, 'encoder-note', 'start');
      grid(box, 'input-e', 'e_' + example.positions[position], column(calculated.embeddings[position]), item.x + 82, top, 'embedding');
      text(box, '+', item.x + 150, top + 49, 'attention-op');
      grid(box, 'input-p', 'p_' + example.positions[position], column(calculated.positional[position]), item.x + 197, top, 'position');
      text(box, '=', item.x + 268, top + 49, 'attention-op');
      grid(box, 'input-x', 'x_' + example.positions[position], column(calculated.inputs[position]), item.x + 314, top, 'input');
      text(box, 'Same ID: same embedding. Position differs.', item.x + 404, top + 25, 'encoder-note', 'start');
      text(box, 'Each token stays one column in X [4,3].', item.x + 404, top + 54, 'encoder-note', 'start');
      text(box, 'Addition-only input fixture · no embedding scaling or dropout', item.x + 20, item.y + 225, 'encoder-note', 'start');
    }
    for (const id of ['add1', 'add2']) {
      if (!p.byId[id].expanded) continue;
      const item = p.byId[id], box = rendered[id], first = id === 'add1' ? calculated.inputs : calculated.hidden;
      const second = id === 'add1' ? calculated.attended.outputs : calculated.ffn.map(value => value.output);
      const top = item.y + 83, names = id === 'add1' ? ['x', 'a', 's_1'] : ['h', 'f', 's_2'];
      grid(box, id + '.bypass', names[0], column(first[position]), item.x + 60, top, 'residual');
      text(box, '+', item.x + 137, top + 47, 'attention-op');
      grid(box, id + '.update', names[1], column(second[position]), item.x + 196, top, 'input');
      text(box, '=', item.x + 267, top + 47, 'attention-op');
      grid(box, id + '.sum', names[2], column(values[id][position]), item.x + 323, top, 'input');
      text(box, id === 'add1' ? 'X + Attention(X)' : 'H + FFN(H)', item.x + 416, top + 38, 'encoder-equation');
      text(box, 'Match token and feature · not concat', item.x + 20, item.y + 225, 'encoder-note', 'start');
    }
    for (const id of ['norm1', 'norm2']) {
      if (!p.byId[id].expanded) continue;
      const item = p.byId[id], box = rendered[id], norm = calculated[id][position], parameters = example[id];
      const input = calculated[id === 'norm1' ? 'residual1' : 'residual2'][position], top = item.y + 95;
      text(box, 'Position ' + example.positions[position] + ' · normalize its 4 features only', item.x + 20, item.y + 56, 'encoder-note', 'start');
      grid(box, id + '.input', 's', column(input), item.x + 52, top);
      text(box, '→', item.x + 121, top + 47, 'attention-op');
      grid(box, id + '.normalized', 'u', column(norm.normalized), item.x + 171, top);
      text(box, '⊙', item.x + 240, top + 47, 'attention-op');
      grid(box, id + '.gamma', 'γ', column(parameters.gamma), item.x + 292, top, 'parameter');
      text(box, '+', item.x + 361, top + 47, 'attention-op');
      grid(box, id + '.beta', 'β', column(parameters.beta), item.x + 414, top, 'parameter');
      text(box, '=', item.x + 483, top + 47, 'attention-op');
      grid(box, id + '.output', id === 'norm1' ? 'h' : 'y', column(norm.output), item.x + 536, top, 'input');
      text(box, 'μ = ' + format(norm.mean), item.x + 644, top + 10, 'encoder-equation', 'start');
      text(box, 'variance = ' + format(norm.variance), item.x + 644, top + 38, 'encoder-equation', 'start');
      text(box, 'ε = 0.00001', item.x + 644, top + 66, 'encoder-equation', 'start');
      text(box, 'u = (s − μ) / √(variance + ε)', item.x + 28, item.y + 228, 'encoder-equation', 'start');
      text(box, 'γ and β: one learned vector each, shared across positions', item.x + 28, item.y + 258, 'encoder-note', 'start');
      const statistics = el('g', {'data-normalization': id, 'data-axis': 'features', 'data-position': position,
        'data-mean': norm.mean, 'data-variance': norm.variance, 'data-epsilon': parameters.epsilon});
      box.append(statistics);
      text(box, 'Different tokens keep independent means and variances.', item.x + 28, item.y + 309, 'encoder-note', 'start');
    }
    if (p.byId.ffn.expanded) {
      const item = p.byId.ffn, box = rendered.ffn, ffn = calculated.ffn[position], parameters = example.ffn;
      const top = item.y + 140, lower = item.y + 335, cell = 18;
      text(box, 'Same FFN parameters at every position · no token mixing', item.x + 20, item.y + 54, 'encoder-note', 'start');
      grid(box, 'ffn.W1', 'W_1', parameters.W1, item.x + 47, top - 40, 'parameter', cell);
      text(box, '×', item.x + 166, top + 37, 'attention-op');
      grid(box, 'ffn.input', 'h', column(calculated.hidden[position]), item.x + 217, top, 'input', cell);
      text(box, '+', item.x + 286, top + 37, 'attention-op');
      grid(box, 'ffn.b1', 'b_1', column(parameters.b1), item.x + 337, top - 40, 'parameter', cell);
      text(box, '=', item.x + 406, top + 37, 'attention-op');
      grid(box, 'ffn.hidden', 'v', column(ffn.hidden), item.x + 457, top - 40, 'input', cell);
      const activation = root.ModelAtlasActivationGlyph.drawMini(box, 'relu', {x: item.x + 511, y: top + 20, showLabel: false, width: 40, height: 28});
      activation.group.setAttribute('data-encoder-activation', 'relu');
      text(box, 'ReLU', item.x + 531, top - 7, 'encoder-note');
      text(box, '→', item.x + 577, top + 37, 'attention-op');
      grid(box, 'ffn.activated', 'r', column(ffn.activated), item.x + 634, top - 40, 'input', cell);
      text(box, '4 features → 8 features', item.x + 721, top + 15, 'encoder-note', 'start');
      text(box, 'b_1 is shared, not one bias per token.', item.x + 721, top + 43, 'encoder-note', 'start');
      grid(box, 'ffn.W2', 'W_2', parameters.W2, item.x + 47, lower, 'parameter', cell);
      text(box, '×', item.x + 238, lower + 37, 'attention-op');
      grid(box, 'ffn.activated2', 'r', column(ffn.activated), item.x + 293, lower - 40, 'input', cell);
      text(box, '+', item.x + 366, lower + 37, 'attention-op');
      grid(box, 'ffn.b2', 'b_2', column(parameters.b2), item.x + 417, lower, 'parameter', cell);
      text(box, '=', item.x + 486, lower + 37, 'attention-op');
      grid(box, 'ffn.output', 'f', column(ffn.output), item.x + 540, lower, 'input', cell);
      text(box, '8 features → 4 features', item.x + 647, lower + 25, 'encoder-note', 'start');
      text(box, 'Token count remains 3 in both layers.', item.x + 647, lower + 55, 'encoder-note', 'start');
      text(box, 'F = W_2 ReLU(W_1 H + b_1) + b_2', item.x + 20, item.y + 473, 'encoder-equation', 'start');
    }
    if (p.byId.attention.expanded) {
      const item = p.byId.attention, box = rendered.attention;
      for (const [index, head] of calculated.attended.heads.entries()) {
        const x = item.x + 30 + index * 520, y = item.y + 109, read = head.reads[position];
        text(box, head.label + ' · selected query at position ' + example.positions[position], x, y - 40, 'encoder-note', 'start');
        grid(box, 'attention.KT.' + index, 'Kᵀ', head.K, x, y, 'key', 18);
        text(box, '×', x + 67, y + 32, 'attention-op');
        grid(box, 'attention.q.' + index, 'q', column(head.Q[position]), x + 104, y + 10, 'query', 18);
        text(box, '÷ √2 → Softmax', x + 151, y + 32, 'encoder-note', 'start');
        grid(box, 'attention.alpha.' + index, 'α', column(read.weights), x + 294, y, 'weights', 18);
        const bottom = y + 138;
        grid(box, 'attention.V.' + index, 'V', columns(head.V), x, bottom + 10, 'value', 18);
        text(box, '×', x + 86, bottom + 32, 'attention-op');
        grid(box, 'attention.alpha2.' + index, 'α', column(read.weights), x + 128, bottom, 'weights', 18);
        text(box, '=', x + 185, bottom + 32, 'attention-op');
        grid(box, 'attention.c.' + index, 'c', column(read.context), x + 222, bottom + 10, 'input', 18);
      }
      const top = item.y + 346;
      grid(box, 'attention.WO', 'W_O', example.attention.outputProjection.values, item.x + 55, top, 'parameter', 18);
      text(box, '×', item.x + 165, top + 39, 'attention-op');
      grid(box, 'attention.concat', 'z', column(calculated.attended.concatenated[position]), item.x + 213, top, 'input', 18);
      text(box, '=', item.x + 282, top + 39, 'attention-op');
      grid(box, 'attention.output', 'a', column(calculated.attended.outputs[position]), item.x + 330, top, 'input', 18);
      text(box, 'z = Head 1 ⊕ Head 2 · same position', item.x + 447, top + 25, 'encoder-note', 'start');
      text(box, 'Seven attention projection matrices, reused across tokens.', item.x + 447, top + 53, 'encoder-note', 'start');
      text(box, 'Q/K/V use X, before LayerNorm in this Post-Norm layer.', item.x + 20, item.y + 443, 'encoder-note', 'start');
    }
    for (const [index, token] of example.tokens.entries()) {
      const x = 660 + index * 130, y = p.height - 24;
      const choice = el('g', {class: 'encoder-token-choice', 'data-position': index, 'aria-pressed': index === position,
        'aria-label': 'Highlight position ' + example.positions[index] + ': ' + token.word});
      choice.append(el('rect', {x, y: y - 23, width: 115, height: 34, rx: 6}));
      text(choice, token.word + ' · ' + example.positions[index], x + 57, y, 'encoder-note');
      activate(choice, () => onQuery(calculated.queries[index].id)); content.append(choice);
    }
    return {...p, calculated, result: {context: calculated.outputs[position]}, group};
  }
  const api = {plan, draw, format};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasEncoderGlyph = api;
})(globalThis);
