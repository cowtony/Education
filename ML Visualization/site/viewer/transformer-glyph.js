/* Two towers, real memory fan-in, exact residuals; details are local numeric views. */
(function(root) {
  const math = root.ModelAtlasTransformerMath || require('./transformer-math');
  const column = vector => vector.map(value => [value]);
  const columns = vectors => vectors[0].map((_, i) => vectors.map(v => v[i]));
  const format = value => value !== 0 && +value.toFixed(4) === 0 ? '≈0' : String(Number(value.toFixed(4)));
  function plan(open = []) {
    const decoderDefinitions = [
      ['probabilities', 480, 170, 930, 260], ['vocabulary', 420, 130, 930, 260],
      ['dec.norm3', 430, 110, 950, 350], ['dec.ffn', 430, 110, 1000, 460],
      ['dec.norm2', 430, 110, 950, 350], ['dec.cross', 480, 135, 1100, 470],
      ['dec.norm1', 430, 110, 950, 350], ['dec.self', 480, 135, 1000, 465],
      ['dec.input', 430, 135, 780, 245],
    ];
    const encoderDefinitions = [
      ['enc.norm2', 430, 110, 950, 350], ['enc.ffn', 430, 110, 1000, 460],
      ['enc.norm1', 430, 110, 950, 350], ['enc.self', 480, 135, 1000, 375],
      ['enc.input', 430, 135, 780, 245],
    ];
    const sized = definitions => definitions.map(([id, w, h, ew, eh]) => ({
      id, width: open.includes(id) ? ew : w, height: open.includes(id) ? eh : h, expanded: open.includes(id),
    }));
    const encoder = sized(encoderDefinitions), decoder = sized(decoderDefinitions);
    const leftHalf = Math.max(...encoder.map(x => x.width)) / 2;
    const rightHalf = Math.max(...decoder.map(x => x.width)) / 2;
    const leftCenter = leftHalf + 100, rightCenter = leftCenter + leftHalf + rightHalf + 240;
    function arrange(stages, center, y) {
      for (const stage of stages) {
        stage.x = center - stage.width / 2; stage.y = y;
        stage.tower = center === leftCenter ? 'encoder' : 'decoder';
        y += stage.height + 42;
      }
      return y;
    }
    arrange(decoder, rightCenter, 72);
    const cross = decoder.find(x => x.id === 'dec.cross');
    arrange(encoder, leftCenter, cross.y + cross.height * .6);
    const stages = [...encoder, ...decoder], byId = Object.fromEntries(stages.map(x => [x.id, x]));
    const edges = [];
    for (const tower of [encoder, decoder]) for (let i = 1; i < tower.length; i++) {
      const from = tower[i], to = tower[i - 1], x = from.x + from.width / 2;
      const start = {x, y: from.y - 3}, end = {x, y: to.y + to.height + 3};
      edges.push({from: from.id, to: to.id, kind: 'main', points: [
        start, {x, y: start.y - 14}, {x, y: end.y + 14}, end,
      ]});
    }
    for (const [fromId, toId, center, lane] of [
      ['enc.input', 'enc.norm1', leftCenter, 35], ['enc.norm1', 'enc.norm2', leftCenter, 35],
      ['dec.input', 'dec.norm1', rightCenter, rightCenter + rightHalf + 70],
      ['dec.norm1', 'dec.norm2', rightCenter, rightCenter + rightHalf + 70],
      ['dec.norm2', 'dec.norm3', rightCenter, rightCenter + rightHalf + 70],
    ]) {
      const from = byId[fromId], to = byId[toId], sign = center === leftCenter ? -1 : 1;
      const a = {x: from.x + (sign > 0 ? from.width + 3 : -3), y: from.y + from.height / 2};
      const z = {x: to.x + (sign > 0 ? to.width + 3 : -3), y: to.y + to.height / 2};
      edges.push({from: fromId, to: toId, kind: 'residual', side: sign > 0 ? 'right' : 'left', points: [
        a, {x: a.x + sign * 35, y: a.y}, {x: lane, y: a.y}, {x: lane, y: a.y - 18},
        {x: lane, y: a.y - 70}, {x: lane, y: z.y + 70}, {x: lane, y: z.y + 18},
        {x: lane, y: z.y}, {x: z.x + sign * 35, y: z.y}, z,
      ]});
    }
    const memory = byId['enc.norm2'];
    const a = {x: memory.x + memory.width + 3, y: memory.y + memory.height / 2};
    const z = {x: cross.x - 3, y: cross.y + cross.height * .4};
    edges.push({from: memory.id, to: cross.id, kind: 'memory', role: 'K,V', points: [
      a, {x: a.x + 95, y: a.y}, {x: z.x - 95, y: z.y}, z,
    ]});
    return {width: rightCenter + rightHalf + 110,
      height: Math.max(...stages.map(x => x.y + x.height)) + 50, stages, encoder, decoder, byId, edges};
  }
  function draw(parent, example, query, {open = [], onToggle} = {}) {
    const {el, text, curve, activate, matrix} = root.ModelAtlasLessonSVG;
    const r = math.compute(example), index = r.queries.findIndex(x => x.id === query.id);
    if (index < 0) throw new Error('Unknown decoder query');
    const p = plan(open), group = el('g', {class: 'attention-diagram transformer-diagram',
      'data-attention-mode': 'transformer', 'data-query-id': query.id, 'data-query-index': index + 1,
      'aria-label': 'Source encoder feeds memory to decoder cross-attention Keys and Values. Decoder Queries come from its masked-self-attention hidden states. Outputs are vocabulary probabilities.'});
    parent.replaceChildren(group);
    const frames = el('g'), routes = el('g', {class: 'attention-routes transformer-routes'}), content = el('g');
    group.append(frames, routes, content);
    text(content, 'Transformer · Encoder + Decoder', 28, 32, 'attention-hero-equation', 'start');
    for (const edge of p.edges) {
      curve(routes, edge.points, edge.kind, {'data-from': edge.from, 'data-to': edge.to,
        'data-role': edge.role || '', 'data-residual-source': edge.kind === 'residual' ? edge.from : ''});
      if (edge.kind === 'memory') {
        text(content, 'K / V from M', (edge.points[0].x + edge.points.at(-1).x) / 2,
          edge.points.at(-1).y - 25, 'transformer-memory-label');
      }
    }
    const qEdge = p.edges.find(edge => edge.from === 'dec.norm1' && edge.kind === 'main');
    text(content, 'Q from H_1', qEdge.points[0].x + 16, (qEdge.points[0].y + qEdge.points.at(-1).y) / 2 + 4, 'transformer-query-label', 'start');
    const e = r.source, d = example.decoder;
    const values = {
      'enc.input': e.inputs, 'enc.self': e.attended.outputs, 'enc.norm1': e.hidden,
      'enc.ffn': e.ffn.map(x => x.output), 'enc.norm2': e.outputs,
      'dec.input': r.inputs, 'dec.self': r.masked.outputs, 'dec.norm1': r.hidden1,
      'dec.cross': r.cross.outputs, 'dec.norm2': r.hidden2,
      'dec.ffn': r.ffn.map(x => x.output), 'dec.norm3': r.outputs,
      vocabulary: r.logits, probabilities: r.probabilities,
    };
    const labels = {
      'enc.input': 'Source Input X', 'enc.self': 'Self-Attention', 'enc.norm1': 'Add + LayerNorm 1',
      'enc.ffn': 'FFN', 'enc.norm2': 'Add + LayerNorm 2 · Memory M',
      'dec.input': 'Target Prefix T', 'dec.self': 'Masked Self-Attention', 'dec.norm1': 'Add + LayerNorm 1 · H_1',
      'dec.cross': 'Cross-Attention', 'dec.norm2': 'Add + LayerNorm 2 · H_2',
      'dec.ffn': 'FFN', 'dec.norm3': 'Add + LayerNorm 3 · Decoder Y',
      vocabulary: 'Vocabulary Projection · Logits', probabilities: 'Next-Token Probabilities',
    };
    const notes = {
      'enc.input': 'cat · sees · cat + source positions', 'enc.self': 'Reads all source positions',
      'enc.norm1': 'Residual from X', 'enc.norm2': 'Residual from encoder H',
      'enc.ffn': '4 → 8 → 4 · per source token',
      'dec.input': '<BOS> · a · cat + target positions', 'dec.self': 'Future keys blocked before Softmax',
      'dec.norm1': 'Residual from target T', 'dec.norm2': 'Residual from decoder H_1',
      'dec.norm3': 'Residual from decoder H_2', 'dec.ffn': '4 → 8 → 4 · per target token',
      'dec.cross': 'Q: decoder H_1 · K/V: encoder M', vocabulary: '4 features → 5 vocabulary entries',
      probabilities: 'One distribution per target position',
    };
    const boxes = {};
    for (const s of p.stages) {
      const role = s.id.startsWith('enc.') ? 'encoder' : s.id === 'probabilities' || s.id === 'vocabulary' ? 'output' : 'decoder';
      const box = el('g', {class: 'attention-stage transformer-stage ' + role,
        'data-part': s.id, 'data-output-shape': (values[s.id][0].length) + ',3'});
      boxes[s.id] = box; content.append(box);
      const frame = el('rect', {class: 'attention-frame attention-stage ' + role,
        'data-frame': s.id, x: s.x, y: s.y, width: s.width, height: s.height, rx: 9});
      frames.append(frame);
      const header = el('g', {class: 'attention-stage-toggle', 'data-stage': s.id,
        'aria-expanded': s.expanded, 'aria-label': (s.expanded ? 'Collapse ' : 'Expand ') + labels[s.id]});
      header.append(el('rect', {x: s.x, y: s.y, width: s.width, height: 38, fill: 'transparent'}));
      text(header, labels[s.id], s.x + 16, s.y + 25, 'transformer-title', 'start');
      text(header, s.expanded ? '−' : '+', s.x + s.width - 17, s.y + 25, 'transformer-title');
      activate(header, () => onToggle(s.id)); box.append(header);
      const expand = event => { if (!s.expanded) { event.stopPropagation(); onToggle(s.id); } };
      frame.addEventListener('click', expand); box.addEventListener('click', expand);
      if (!s.expanded) {
        const rows = values[s.id][0].length, x = s.x + s.width - 81, y = s.y + 44;
        const preview = matrix(box, 'stage.' + s.id, s.id, columns(values[s.id]), x, y,
          {cell: 10, role, labels: false});
        text(box, '[' + rows + ',3]', x + preview.width / 2, y + preview.height + 16, 'attention-vector-shape');
        text(box, notes[s.id], s.x + 16, s.y + 63, 'transformer-note', 'start');
        preview.group.querySelectorAll('.attention-cell').forEach(cell => {
          if (+cell.dataset.column === index && s.tower === 'decoder') cell.classList.add('selected');
        });
        if (s.id === 'dec.input' || s.id === 'enc.input') text(box, 'Token ID lookup + position, once', s.x + 16, s.y + 88, 'transformer-note', 'start');
        if (s.id === 'probabilities') {
          text(box, 'After ' + d.tokens[index].word + ' (target ' + index + ')', s.x + 16, s.y + 96, 'transformer-note', 'start');
          text(box, 'Untrained toy values · not a generated sentence', s.x + 16, s.y + 124, 'transformer-note', 'start');
        }
      }
    }
    text(content, 'ENCODER · 1 layer', p.byId['enc.norm2'].x, p.byId['enc.norm2'].y - 17, 'transformer-tower-label', 'start');
    text(content, 'DECODER · 1 layer', p.byId['dec.norm3'].x, p.byId['dec.norm3'].y - 17, 'transformer-tower-label', 'start');
    function grid(box, id, label, data, x, y, role = 'input', cell = 18, options = {}) {
      return matrix(box, id, label, data, x, y, {cell, role, numbers: true, labels: true, ...options});
    }
    for (const side of ['enc', 'dec']) {
      const id = side + '.input', s = p.byId[id];
      if (!s.expanded) continue;
      const box = boxes[id], source = side === 'enc', data = source ? e : r;
      const token = (source ? example.encoder.tokens : d.tokens)[index], top = s.y + 98;
      text(box, (source ? 'Source' : 'Target') + ' position ' + index + ' · ' + token.word + ' · ID ' + token.id,
        s.x + 20, s.y + 55, 'transformer-note', 'start');
      grid(box, id + '.e', 'e_' + index, column(data.embeddings[index]), s.x + 65, top, 'embedding', 22);
      text(box, '+', s.x + 139, top + 47, 'attention-op');
      grid(box, id + '.p', 'p_' + index, column(data.positional[index]), s.x + 191, top, 'position', 22);
      text(box, '=', s.x + 265, top + 47, 'attention-op');
      grid(box, id + '.x', source ? 'x_' + index : 't_' + index, column(data.inputs[index]), s.x + 317, top, 'input', 22);
      text(box, source ? 'Encoder receives position-aware X.' : 'Decoder receives the known, shifted prefix.',
        s.x + 420, top + 23, 'transformer-note', 'start');
      text(box, 'Source and target positions start at 0 separately.', s.x + 20, s.y + 224, 'transformer-note', 'start');
    }
    const normalizations = [
      ['enc.norm1', e.inputs, e.attended.outputs, e.residual1, e.norm1, example.encoder.norm1],
      ['enc.norm2', e.hidden, e.ffn.map(x => x.output), e.residual2, e.norm2, example.encoder.norm2],
      ['dec.norm1', r.inputs, r.masked.outputs, r.residual1, r.norm1, d.norm1],
      ['dec.norm2', r.hidden1, r.cross.outputs, r.residual2, r.norm2, d.norm2],
      ['dec.norm3', r.hidden2, r.ffn.map(x => x.output), r.residual3, r.norm3, d.norm3],
    ];
    for (const [id, bypass, update, sum, norms, parameters] of normalizations) {
      const s = p.byId[id]; if (!s.expanded) continue;
      const box = boxes[id], n = norms[index], top = s.y + 83;
      grid(box, id + '.bypass', 'bypass', column(bypass[index]), s.x + 45, top, 'residual');
      text(box, '+', s.x + 119, top + 38, 'attention-op');
      grid(box, id + '.update', 'update', column(update[index]), s.x + 173, top);
      text(box, '=', s.x + 246, top + 38, 'attention-op');
      grid(box, id + '.sum', 's', column(sum[index]), s.x + 298, top);
      text(box, 'μ = ' + format(n.mean), s.x + 430, top + 4, 'transformer-equation', 'start');
      text(box, 'variance = ' + format(n.variance), s.x + 430, top + 32, 'transformer-equation', 'start');
      text(box, 'Only this token’s 4 features · ε = 0.00001', s.x + 430, top + 60, 'transformer-note', 'start');
      const lower = s.y + 230;
      grid(box, id + '.u', 'u', column(n.normalized), s.x + 45, lower);
      text(box, '⊙', s.x + 119, lower + 38, 'attention-op');
      grid(box, id + '.gamma', 'γ', column(parameters.gamma), s.x + 173, lower, 'parameter');
      text(box, '+', s.x + 246, lower + 38, 'attention-op');
      grid(box, id + '.beta', 'β', column(parameters.beta), s.x + 298, lower, 'parameter');
      text(box, '=', s.x + 371, lower + 38, 'attention-op');
      grid(box, id + '.output', 'out', column(n.output), s.x + 423, lower);
      text(box, 'u = (s − μ) / √(variance + ε)', s.x + 560, lower + 15, 'transformer-equation', 'start');
      text(box, 'Separate γ/β per sublayer; shared over tokens.', s.x + 560, lower + 45, 'transformer-note', 'start');
      box.dataset.normalizationAxis = 'features'; box.dataset.inspectionPosition = index;
      box.dataset.mean = n.mean; box.dataset.variance = n.variance;
    }
    for (const side of ['enc', 'dec']) {
      const id = side + '.ffn', s = p.byId[id]; if (!s.expanded) continue;
      const box = boxes[id], source = side === 'enc', parameters = source ? example.encoder.ffn : d.ffn;
      const data = (source ? e.ffn : r.ffn)[index], input = (source ? e.hidden : r.hidden2)[index];
      const top = s.y + 126, lower = s.y + 302, cell = 16;
      text(box, 'Same parameters at each token position · no position mixing', s.x + 20, s.y + 52, 'transformer-note', 'start');
      grid(box, id + '.W1', 'W_1', parameters.W1, s.x + 35, top - 36, 'parameter', cell);
      text(box, '×', s.x + 141, top + 34, 'attention-op');
      grid(box, id + '.input', 'h', column(input), s.x + 181, top, 'input', cell);
      text(box, '+', s.x + 238, top + 34, 'attention-op');
      grid(box, id + '.b1', 'b_1', column(parameters.b1), s.x + 278, top - 36, 'parameter', cell);
      text(box, '=', s.x + 335, top + 34, 'attention-op');
      grid(box, id + '.hidden', 'v', column(data.hidden), s.x + 375, top - 36, 'input', cell);
      root.ModelAtlasActivationGlyph.drawMini(box, 'relu', {x: s.x + 438, y: top + 13, width: 34, height: 25, showLabel: false});
      text(box, 'ReLU', s.x + 455, top - 5, 'transformer-note');
      text(box, '→', s.x + 510, top + 34, 'attention-op');
      grid(box, id + '.activated', 'r', column(data.activated), s.x + 550, top - 36, 'input', cell);
      text(box, '4 → 8 features', s.x + 650, top + 20, 'transformer-note', 'start');
      grid(box, id + '.W2', 'W_2', parameters.W2, s.x + 35, lower, 'parameter', cell);
      text(box, '×', s.x + 206, lower + 34, 'attention-op');
      grid(box, id + '.r2', 'r', column(data.activated), s.x + 246, lower - 36, 'input', cell);
      text(box, '+', s.x + 303, lower + 34, 'attention-op');
      grid(box, id + '.b2', 'b_2', column(parameters.b2), s.x + 343, lower, 'parameter', cell);
      text(box, '=', s.x + 400, lower + 34, 'attention-op');
      grid(box, id + '.output', 'f', column(data.output), s.x + 440, lower, 'input', cell);
      text(box, '8 → 4 features · one bias vector per layer', s.x + 570, lower + 22, 'transformer-note', 'start');
      text(box, 'No activation after W_2.', s.x + 570, lower + 50, 'transformer-note', 'start');
      text(box, 'W_2 ReLU(W_1 h + b_1) + b_2', s.x + 20, s.y + 442, 'transformer-equation', 'start');
    }
    for (const id of ['enc.self', 'dec.self', 'dec.cross']) {
      const s = p.byId[id]; if (!s.expanded) continue;
      const source = id === 'enc.self', causal = id === 'dec.self', cross = id === 'dec.cross';
      const data = source ? e.attended : causal ? r.masked : r.cross;
      const box = boxes[id], top = s.y + 104, head = data.heads[0], read = head.reads[index];
      text(box, cross ? 'Q from current decoder H_1; K and V from encoder memory M.' :
        causal ? 'Only key i ≤ query j is allowed. Mask the scores before Softmax.' : 'All source keys are available; no causal mask.',
        s.x + 20, s.y + 52, 'transformer-note', 'start');
      grid(box, id + '.KT', 'Kᵀ', head.K, s.x + 30, top, 'key', 18);
      text(box, '×', s.x + 98, top + 32, 'attention-op');
      grid(box, id + '.q', 'q', column(head.Q[index]), s.x + 143, top + 10, 'query', 18);
      text(box, '÷ √2', s.x + 212, top + 32, 'transformer-equation');
      grid(box, id + '.scores', 'scores', column(read.scores), s.x + 274, top, 'key', 18);
      if (causal) {
        text(box, 'Mask →', s.x + 352, top + 32, 'transformer-note');
        const masked = grid(box, id + '.masked-scores', 'masked', column(read.scores), s.x + 409, top, 'key', 18);
        masked.group.dataset.allowed = JSON.stringify(head.allowed[index]);
        masked.group.dataset.unmaskedValues = JSON.stringify(column(read.scores));
        masked.group.dataset.values = JSON.stringify(read.scores.map((score, i) => [head.allowed[index][i] ? score : null]));
        const blocks = [...masked.group.querySelectorAll('.attention-cell')];
        for (const [i, valid] of head.allowed[index].entries()) if (!valid) {
          const cell = blocks[i], x = +cell.getAttribute('x'), y = +cell.getAttribute('y');
          cell.parentElement.querySelector('text')?.remove();
          cell.classList.add('transformer-blocked');
          cell.dataset.value = '-Infinity';
          cell.querySelector('title').textContent = 'Key ' + i + ' is in the future: masked score = -Infinity';
          text(cell.parentElement, '−∞', x + 9, y + 13, 'transformer-masked-value');
          cell.dataset.masked = 'true';
        }
        text(box, 'Softmax →', s.x + 491, top + 32, 'transformer-note');
      } else text(box, 'Softmax →', s.x + 355, top + 32, 'transformer-note');
      grid(box, id + '.weights', 'Head 1 α', column(read.weights), s.x + (causal ? 570 : 430), top, 'weights', 18);
      grid(box, id + '.weights2', 'Head 2 α', column(data.heads[1].reads[index].weights),
        s.x + (causal ? 677 : 560), top, 'weights', 18);
      if (causal) {
        const mask = head.allowed[0].map((_, key) => head.allowed.map(allowed => Number(allowed[key])));
        const table = grid(box, id + '.mask', 'Mask [key,query]', mask, s.x + 811, top, 'weights', 18);
        table.group.querySelectorAll('.attention-cell').forEach(cell => {
          if (+cell.dataset.value === 0) cell.classList.add('transformer-blocked');
        });
        text(box, '1 = allowed · 0 = blocked', s.x + 756, top + 93, 'transformer-note', 'start');
      } else {
        text(box, 'Inputs are already hidden states.', s.x + 698, top + 28, 'transformer-note', 'start');
        text(box, 'Do not add positions again here.', s.x + 698, top + 54, 'transformer-note', 'start');
      }
      const lower = s.y + 257;
      grid(box, id + '.V', 'Head 1 V', columns(head.V), s.x + 30, lower + 10, 'value', 18);
      text(box, '×', s.x + 117, lower + 32, 'attention-op');
      grid(box, id + '.alpha', 'α', column(read.weights), s.x + 159, lower, 'weights', 18);
      text(box, '=', s.x + 216, lower + 32, 'attention-op');
      grid(box, id + '.context', 'c_1', column(read.context), s.x + 258, lower + 10, 'input', 18);
      grid(box, id + '.context2', 'c_2', column(data.heads[1].contexts[index]), s.x + 367, lower + 10, 'input', 18);
      text(box, 'Concat →', s.x + 454, lower + 32, 'transformer-note');
      grid(box, id + '.z', 'z', column(data.concatenated[index]), s.x + 529, lower - 10, 'input', 18);
      const outputParameters = source ? example.encoder.attention : causal ? d.selfAttention : d.crossAttention;
      if (source) {
        text(box, 'W_O z → [4,1] for each source token', s.x + 660, lower + 33, 'transformer-note', 'start');
      } else {
        const outputY = s.y + 376;
        grid(box, id + '.WO', 'W_O', outputParameters.outputProjection.values, s.x + 42, outputY, 'parameter', 16);
        text(box, '×', s.x + 147, outputY + 35, 'attention-op');
        grid(box, id + '.z2', 'z', column(data.concatenated[index]), s.x + 195, outputY, 'input', 16);
        text(box, '=', s.x + 256, outputY + 35, 'attention-op');
        grid(box, id + '.output', 'out', column(data.outputs[index]), s.x + 304, outputY, 'input', 16);
        text(box, 'Independent Q/K/V and W_O for each attention sublayer.', s.x + 446, outputY + 33, 'transformer-note', 'start');
      }
      box.dataset.queryProducer = source ? 'enc.input' : causal ? 'dec.input' : 'dec.norm1';
      box.dataset.memoryProducer = cross ? 'enc.norm2' : source ? 'enc.input' : 'dec.input';
      box.dataset.causal = String(causal);
    }
    if (p.byId.vocabulary.expanded) {
      const s = p.byId.vocabulary, box = boxes.vocabulary, top = s.y + 83;
      grid(box, 'readout.W', 'W (vocab)', example.readout.weight, s.x + 35, top, 'parameter', 18);
      text(box, '×', s.x + 151, top + 46, 'attention-op');
      grid(box, 'readout.input', 'y_' + index, column(r.outputs[index]), s.x + 199, top + 10, 'input', 18);
      text(box, '+', s.x + 260, top + 46, 'attention-op');
      grid(box, 'readout.bias', 'b (vocab)', column(example.readout.bias), s.x + 308, top, 'parameter', 18);
      text(box, '=', s.x + 369, top + 46, 'attention-op');
      grid(box, 'readout.logits', 'logits', column(r.logits[index]), s.x + 417, top, 'output', 18);
      text(box, 'Vocabulary axis: a / cat / sees / dog / <EOS>', s.x + 526, top + 36, 'transformer-note', 'start');
      text(box, 'One W_vocab is reused at each target position.', s.x + 20, s.y + 238, 'transformer-note', 'start');
    }
    if (p.byId.probabilities.expanded) {
      const s = p.byId.probabilities, box = boxes.probabilities, top = s.y + 85;
      grid(box, 'probabilities.logits', 'logits', column(r.logits[index]), s.x + 35, top, 'output', 18);
      text(box, 'Softmax →', s.x + 133, top + 48, 'transformer-note');
      grid(box, 'probabilities.vector', 'P(next token)', column(r.probabilities[index]), s.x + 236, top, 'weights', 26);
      for (const [i, word] of example.outputVocabulary.entries()) {
        text(box, word, s.x + 275, top + 17 + i * 28, 'transformer-note', 'start');
      }
      text(box, 'After ' + d.tokens[index].word + ' at target position ' + index, s.x + 447, top + 25, 'transformer-note', 'start');
      text(box, 'The prefix is fixed; no sampling or training runs here.', s.x + 447, top + 55, 'transformer-note', 'start');
      text(box, 'Softmax normalizes vocabulary entries, not token positions.', s.x + 20, s.y + 238, 'transformer-note', 'start');
    }
    return {...p, calculated: r, result: {context: r.probabilities[index]}, group};
  }
  const api = {plan, draw, format};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasTransformerGlyph = api;
})(globalThis);
