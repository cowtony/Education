/* A real H fan-out, one shared scorer, and a separate candidate-to-head bypass. */
(function(root) {
  const math = root.ModelAtlasDINMath || require('./din-math');
  const column = vector => vector.map(x => [x]);
  const columns = vectors => vectors[0].map((_, d) => vectors.map(v => v[d]));
  const format = value => String(Number(value.toFixed(4)));
  function plan(open = []) {
    const definitions = [
      ['prediction', 700, 108, 1040, 350],
      ['concat', 700, 92, 1040, 205],
      ['pool', 700, 125, 1040, 265],
      ['unit', 700, 158, 1040, 480],
    ];
    const stages = definitions.map(([id, w, h, ew, eh]) => ({
      id, width: open.includes(id) ? ew : w, height: open.includes(id) ? eh : h,
      expanded: open.includes(id),
    }));
    const center = Math.max(...stages.map(s => s.width), 880) / 2 + 100;
    let y = 28;
    for (const s of stages) { s.x = center - s.width / 2; s.y = y; y += s.height + 38; }
    const history = {id: 'history', x: center - 470, y: y + 8, width: 680, height: 156};
    const candidate = {id: 'candidate', x: center + Math.max(380, ...stages.map(s => s.width / 2 + 70)),
      y: history.y, width: 230, height: 156};
    const embeddings = {id: 'embeddings', x: history.x, y: history.y + history.height + 42,
      width: candidate.x + candidate.width - history.x, height: open.includes('embeddings') ? 210 : 100,
      expanded: open.includes('embeddings')};
    stages.push(embeddings);
    const byId = Object.fromEntries([...stages, history, candidate].map(s => [s.id, s]));
    const point = (s, side, fraction = .5) => side === 'top' || side === 'bottom' ?
      {x: s.x + s.width * fraction, y: s.y + (side === 'top' ? -3 : s.height + 3)} :
      {x: s.x + (side === 'left' ? -3 : s.width + 3), y: s.y + s.height * fraction};
    const edges = [];
    const add = (from, to, kind, fromSide, toSide, f = .5, t = .5) => {
      const a = point(byId[from], fromSide, f), z = point(byId[to], toSide, t);
      const offset = (p, side, n) => ({x: p.x + (side === 'left' ? -n : side === 'right' ? n : 0),
        y: p.y + (side === 'top' ? -n : side === 'bottom' ? n : 0)});
      const reach = side => Math.min(60, Math.abs(['top', 'bottom'].includes(side) ? a.y - z.y : a.x - z.x) * .4);
      edges.push({from, to, kind, points: [a, offset(a, fromSide, reach(fromSide)), offset(z, toSide, reach(toSide)), z]});
    };
    add('pool', 'concat', 'interest', 'top', 'bottom');
    add('concat', 'prediction', 'interest', 'top', 'bottom');
    add('unit', 'pool', 'weight', 'top', 'bottom');
    add('history', 'unit', 'history', 'top', 'bottom', .54, .32);
    add('candidate', 'unit', 'candidate', 'top', 'right', .3, .7);
    const bypass = (from, to, kind, side, lane, f, t) => {
      const a = point(byId[from], side, f), z = point(byId[to], side, t), direction = side === 'left' ? -1 : 1;
      edges.push({from, to, kind, points: [
        a, {x: a.x + direction * 35, y: a.y}, {x: lane, y: a.y}, {x: lane, y: a.y - 28},
        {x: lane, y: a.y - 80}, {x: lane, y: z.y + 80}, {x: lane, y: z.y + 28},
        {x: lane, y: z.y}, {x: z.x + direction * 35, y: z.y}, z,
      ]});
      // Both control points lie on their endpoint's outward normal.
      if ((lane - a.x) * direction <= 0 || (lane - z.x) * direction <= 0) throw new Error('Invalid DIN bypass lane');
    };
    bypass('history', 'pool', 'history-value', 'left', 20, .5, .68);
    bypass('candidate', 'concat', 'candidate-bypass', 'right', candidate.x + candidate.width + 75, .5, .65);
    for (let i = 0; i < 4; i++) add('embeddings', 'history', 'lookup', 'top', 'bottom',
      (history.x + 95 + i * 163 - embeddings.x) / embeddings.width, (95 + i * 163) / history.width);
    add('embeddings', 'candidate', 'lookup', 'top', 'bottom',
      (candidate.x + 80 - embeddings.x) / embeddings.width, 80 / candidate.width);
    return {stages, history, candidate, embeddings, byId, edges,
      width: candidate.x + candidate.width + 110, height: embeddings.y + embeddings.height + 30};
  }
  function draw(parent, example, candidateId, {open = [], selected = 0, onToggle, onSelect} = {}) {
    const {el, text, matrix, curve, activate} = root.ModelAtlasLessonSVG;
    const r = math.compute(example, candidateId), p = plan(open);
    const item = id => example.items.find(x => x.id === id);
    if (!Number.isInteger(selected) || selected < 0 || selected >= r.history.length) throw new Error('Unknown behavior');
    const group = el('g', {class: 'din-diagram attention-diagram', 'data-candidate-id': candidateId,
      'data-selected-history': selected, 'data-weight-normalization': 'none'});
    parent.replaceChildren(group);
    const frames = el('g'), routes = el('g', {class: 'din-routes'}), content = el('g');
    group.append(frames, routes, content);
    for (const edge of p.edges) curve(routes, edge.points, edge.kind, {'data-from': edge.from, 'data-to': edge.to});
    const labels = {
      prediction: 'CTR Head · Toy Prediction',
      concat: 'Concat · Interest + Candidate',
      pool: 'Weighted Sum · Candidate-Specific Interest',
      unit: 'Local Activation Unit · One Shared Network',
      embeddings: 'Shared Item Embedding Lookup',
    };
    const boxes = {};
    for (const s of p.stages) {
      const role = s.id === 'prediction' ? 'output' : s.id === 'embeddings' ? 'parameter' : s.id === 'unit' ? 'weights' : 'memory';
      const frame = el('rect', {class: 'attention-frame ' + role, x: s.x, y: s.y, width: s.width, height: s.height, rx: 9});
      frames.append(frame);
      const box = el('g', {class: 'din-stage attention-stage ' + role, 'data-part': s.id,
        'data-expanded': s.expanded});
      content.append(box); boxes[s.id] = box;
      const header = el('g', {class: 'din-stage-toggle attention-stage-toggle', 'data-stage': s.id,
        'aria-expanded': s.expanded, 'aria-label': (s.expanded ? 'Collapse ' : 'Expand ') + labels[s.id]});
      header.append(el('rect', {x: s.x, y: s.y, width: s.width, height: 38, fill: 'transparent'}));
      text(header, labels[s.id], s.x + 17, s.y + 25, 'din-title', 'start');
      text(header, s.expanded ? '−' : '+', s.x + s.width - 19, s.y + 25, 'din-title');
      activate(header, () => onToggle?.(s.id)); box.append(header);
      const expand = event => { if (!s.expanded) { event.stopPropagation(); onToggle?.(s.id); } };
      frame.addEventListener('click', expand); box.addEventListener('click', expand);
    }
    function grid(box, id, label, data, x, y, role = 'input', numbers = true, cell = 18) {
      return matrix(box, id, label, data, x, y, {role, numbers, cell});
    }
    const H = p.history, q = p.candidate;
    const history = el('g', {class: 'din-history', 'data-part': 'history', 'data-shape': '2,4'});
    history.append(el('rect', {class: 'attention-frame input', x: H.x, y: H.y, width: H.width, height: H.height, rx: 9}));
    text(history, 'History H [2,4] · Same four item columns', H.x + 16, H.y + 25, 'din-title', 'start');
    r.history.forEach((v, i) => {
      const x = H.x + 16 + i * 163;
      const block = el('g', {class: 'din-behavior' + (i === selected ? ' selected' : ''),
        'data-history-index': i, 'aria-label': 'Inspect ' + item(example.history[i]).name});
      text(block, item(example.history[i]).name, x + 67, H.y + 53, 'din-item');
      text(block, 'ID ' + example.history[i], x + 36, H.y + 86, 'din-note');
      const g = grid(block, 'h.' + i, 'h_' + (i + 1), column(v), x + 83, H.y + 86, 'value', false, 20);
      activate(block, () => onSelect?.(i)); history.append(block);
      g.group.setAttribute('data-item-id', example.history[i]);
    });
    content.append(history);
    const candidate = el('g', {class: 'din-candidate', 'data-part': 'candidate'});
    candidate.append(el('rect', {class: 'attention-frame candidate', x: q.x, y: q.y, width: q.width, height: q.height, rx: 9}));
    text(candidate, 'Candidate q [2,1]', q.x + 16, q.y + 25, 'din-title', 'start');
    text(candidate, item(candidateId).name, q.x + 16, q.y + 56, 'din-candidate-name', 'start');
    text(candidate, 'ID ' + candidateId, q.x + 48, q.y + 102, 'din-note');
    grid(candidate, 'q', 'q', column(r.q), q.x + 109, q.y + 91, 'query', true, 20);
    content.append(candidate);
    const valueRoute = p.edges.find(x => x.kind === 'history-value');
    text(content, 'H supplies the values', H.x - 8, p.byId.pool.y + p.byId.pool.height + 24, 'din-route-note', 'start');
    const bypass = p.edges.find(x => x.kind === 'candidate-bypass');
    text(content, 'q also enters the head', q.x + q.width - 20,
      p.byId.concat.y + p.byId.concat.height + 24, 'din-candidate-note', 'end');
    valueRoute.role = 'all history values'; bypass.role = 'candidate embedding';
    const unit = p.byId.unit, U = boxes.unit;
    text(U, '8 → 2 → 1 · Shared W / b · No Softmax', unit.x + 18, unit.y + 51, 'din-note', 'start');
    r.weights.forEach((weight, i) => {
      const x = unit.x + 30 + i * (unit.width - 60) / 4;
      const w = (unit.width - 60) / 4 - 15;
      const block = el('g', {class: 'din-weight' + (i === selected ? ' selected' : ''),
        'data-history-index': i, 'data-weight': weight, 'data-parameter-ref': 'unit',
        'aria-label': item(example.history[i]).name + ', matching weight ' + format(weight)});
      text(block, item(example.history[i]).name, x + w / 2, unit.y + 81, 'din-item');
      text(block, 'a_' + (i + 1) + ' = ' + format(weight), x + w / 2, unit.y + 107, 'din-weight-label');
      block.append(el('rect', {class: 'din-bar-track', x, y: unit.y + 120, width: w, height: 10, rx: 3}));
      block.append(el('rect', {class: 'din-bar', x, y: unit.y + 120,
        width: w * Math.abs(weight) / Math.max(1, ...r.weights.map(Math.abs)), height: 10, rx: 3}));
      activate(block, () => onSelect?.(i)); U.append(block);
    });
    if (unit.expanded) {
      const u = r.uses[selected], top = unit.y + 211;
      text(U, 'Inspect ' + item(example.history[selected]).name + ' · one use of the same scorer',
        unit.x + 20, unit.y + 165, 'din-note', 'start');
      for (const [i, [label, values]] of [
        ['q', r.q], ['h_' + (selected + 1), r.history[selected]],
        ['q − h_' + (selected + 1), u.difference], ['q ⊙ h_' + (selected + 1), u.product],
      ].entries()) {
        grid(U, 'pair.' + i, label, column(values), unit.x + 75 + i * 132, top, i === 0 ? 'query' : 'value');
        if (i < 3) text(U, ';', unit.x + 143 + i * 132, top + 24, 'attention-op');
      }
      text(U, 'concat → r_' + (selected + 1) + ' [8,1]', unit.x + 675, top + 24, 'din-equation', 'start');
      const row = unit.y + 349;
      grid(U, 'unit.W1', 'W_1', example.unit.W1, unit.x + 32, row, 'parameter', true, 16);
      text(U, '×', unit.x + 202, row + 23, 'attention-op');
      grid(U, 'unit.r', 'r_' + (selected + 1), column(u.features), unit.x + 234, row - 54, 'input', true, 16);
      text(U, '+', unit.x + 281, row + 23, 'attention-op');
      grid(U, 'unit.b1', 'b_1', column(example.unit.b1), unit.x + 315, row, 'parameter', true, 16);
      text(U, '=', unit.x + 362, row + 23, 'attention-op');
      grid(U, 'unit.hidden', 'v', column(u.hidden), unit.x + 395, row, 'input', true, 16);
      text(U, 'PReLU', unit.x + 485, row + 15, 'din-note');
      text(U, '→', unit.x + 485, row + 38, 'attention-op');
      grid(U, 'unit.activated', 's', column(u.activated), unit.x + 535, row, 'input', true, 16);
      text(U, '→', unit.x + 596, row + 23, 'attention-op');
      grid(U, 'unit.W2', 'W_2', example.unit.W2, unit.x + 632, row + 9, 'parameter', true, 16);
      text(U, '×', unit.x + 684, row + 23, 'attention-op');
      grid(U, 'unit.s', 's', column(u.activated), unit.x + 719, row, 'input', true, 16);
      text(U, '+', unit.x + 766, row + 23, 'attention-op');
      grid(U, 'unit.b2', 'b_2', column(example.unit.b2), unit.x + 797, row + 9, 'parameter', true, 16);
      text(U, '=', unit.x + 844, row + 23, 'attention-op');
      grid(U, 'unit.a', 'a_' + (selected + 1), [[u.weight]], unit.x + 881, row + 9, 'weights', true, 20);
      text(U, 'PReLU(v) = max(0,v) + 0.1 min(0,v)', unit.x + 20, unit.y + 459, 'din-note', 'start');
    }
    const pool = p.byId.pool, P = boxes.pool;
    if (!pool.expanded) {
      text(P, 'u(q) = a_1 h_1 + a_2 h_2 + a_3 h_3 + a_4 h_4', pool.x + 18, pool.y + 64, 'din-equation', 'start');
      text(P, 'Σ a = ' + format(r.weightSum) + ' · Weights are not probabilities', pool.x + 18, pool.y + 95, 'din-note', 'start');
      grid(P, 'interest', 'u(q)', column(r.interest), pool.x + pool.width - 110, pool.y + 61, 'output', true, 20);
    } else {
      const row = pool.y + 95;
      grid(P, 'pool.H', 'H', columns(r.history), pool.x + 44, row + 24, 'value', true, 24);
      text(P, '×', pool.x + 189, row + 58, 'attention-op');
      grid(P, 'pool.a', 'a', column(r.weights), pool.x + 243, row, 'weights', true, 24);
      text(P, '=', pool.x + 321, row + 58, 'attention-op');
      grid(P, 'interest', 'u(q)', column(r.interest), pool.x + 373, row + 24, 'output', true, 24);
      text(P, 'Σ a = ' + format(r.weightSum) + ' ≠ 1', pool.x + 489, row + 34, 'din-equation', 'start');
      text(P, 'All four history columns contribute.', pool.x + 489, row + 64, 'din-note', 'start');
      text(P, 'No averaging / normalization is inserted.', pool.x + 489, row + 94, 'din-note', 'start');
      for (let d = 0; d < r.interest.length; d++) {
        text(P, r.uses.map(u => format(u.contribution[d])).join(' + ') + ' = ' + format(r.interest[d]),
          pool.x + 20, pool.y + 222 + d * 23, 'din-equation', 'start');
      }
    }
    const join = p.byId.concat, J = boxes.concat;
    if (!join.expanded) {
      text(J, '[u(q); q] [4,1] · Interest first, candidate second', join.x + 18, join.y + 65, 'din-note', 'start');
      grid(J, 'joined', '[u; q]', column(r.joined), join.x + join.width - 101, join.y + 38, 'input', false, 10);
    } else {
      const row = join.y + 85;
      grid(J, 'concat.u', 'u(q)', column(r.interest), join.x + 56, row + 20, 'output', true, 22);
      text(J, ';', join.x + 126, row + 53, 'attention-op');
      grid(J, 'concat.q', 'q', column(r.q), join.x + 188, row + 20, 'query', true, 22);
      text(J, 'concat →', join.x + 315, row + 53, 'din-equation');
      grid(J, 'joined', '[u; q]', column(r.joined), join.x + 432, row, 'input', true, 22);
      text(J, 'The candidate reaches the CTR head twice:', join.x + 560, row + 24, 'din-note', 'start');
      text(J, 'through its interest weights and through q itself.', join.x + 560, row + 54, 'din-note', 'start');
    }
    const prediction = p.byId.prediction, D = boxes.prediction;
    D.dataset.logit = r.logit; D.dataset.probability = r.probability;
    if (!prediction.expanded) {
      text(D, '4 → 3 → 1 MLP · ReLU', prediction.x + 18, prediction.y + 62, 'din-note', 'start');
      text(D, 'z (logit) = ' + format(r.logit), prediction.x + 18, prediction.y + 87, 'din-equation', 'start');
      root.ModelAtlasActivationGlyph.drawMini(D, 'sigmoid', {x: prediction.x + 342, y: prediction.y + 61, width: 34, height: 24});
      text(D, 'Toy p(click) = ' + format(r.probability), prediction.x + 470, prediction.y + 83, 'din-prediction', 'start');
    } else {
      const row = prediction.y + 90;
      grid(D, 'head.W1', 'W_1', example.head.W1, prediction.x + 40, row + 11, 'parameter');
      text(D, '×', prediction.x + 145, row + 46, 'attention-op');
      grid(D, 'head.input', '[u; q]', column(r.joined), prediction.x + 183, row, 'input');
      text(D, '+', prediction.x + 237, row + 46, 'attention-op');
      grid(D, 'head.b1', 'b_1', column(example.head.b1), prediction.x + 275, row + 11, 'parameter');
      text(D, '=', prediction.x + 329, row + 46, 'attention-op');
      grid(D, 'head.hidden', 'v', column(r.headHidden), prediction.x + 367, row + 11, 'input');
      root.ModelAtlasActivationGlyph.drawMini(D, 'relu', {x: prediction.x + 424, y: row + 18, width: 34, height: 24, showLabel: false});
      text(D, 'ReLU', prediction.x + 441, row - 4, 'din-note');
      text(D, '→', prediction.x + 482, row + 46, 'attention-op');
      grid(D, 'head.activated', 's', column(r.headActivated), prediction.x + 520, row + 11);
      const lower = prediction.y + 233;
      grid(D, 'head.W2', 'W_2', example.head.W2, prediction.x + 40, lower + 20, 'parameter');
      text(D, '×', prediction.x + 127, lower + 33, 'attention-op');
      grid(D, 'head.s', 's', column(r.headActivated), prediction.x + 163, lower);
      text(D, '+', prediction.x + 217, lower + 33, 'attention-op');
      grid(D, 'head.b2', 'b_2', column(example.head.b2), prediction.x + 255, lower + 20, 'parameter');
      text(D, '=', prediction.x + 309, lower + 33, 'attention-op');
      grid(D, 'head.logit', 'z', [[r.logit]], prediction.x + 347, lower + 20, 'output');
      text(D, 'logit', prediction.x + 357, lower + 64, 'din-note');
      root.ModelAtlasActivationGlyph.drawMini(D, 'sigmoid', {x: prediction.x + 412, y: lower + 20, width: 34, height: 24});
      text(D, '→', prediction.x + 532, lower + 33, 'attention-op');
      grid(D, 'head.probability', 'p(click)', [[r.probability]], prediction.x + 586, lower + 20, 'output', true, 24);
      text(D, 'Untrained toy probability', prediction.x + 696, lower + 36, 'din-note', 'start');
    }
    const E = p.embeddings, B = boxes.embeddings;
    if (!E.expanded) {
      text(B, 'One E [6,2] · Item ID → embedding row · Reused by history and candidate',
        E.x + 18, E.y + 67, 'din-note', 'start');
      grid(B, 'E', 'E', example.embeddings, E.x + E.width - 125, E.y + 33, 'parameter', false, 8);
    } else {
      grid(B, 'E', 'E', example.embeddings, E.x + 315, E.y + 67, 'parameter', true, 18);
      example.items.forEach((it, i) => {
        text(B, 'ID ' + it.id + ' · ' + it.name, E.x + 286, E.y + 81 + i * 20, 'din-note', 'end');
      });
      text(B, 'Historical and candidate embeddings are lookups,', E.x + 423, E.y + 101, 'din-note', 'start');
      text(B, 'not separate embedding tables or Q/K/V projections.', E.x + 423, E.y + 129, 'din-note', 'start');
      text(B, 'Changing candidates never updates E.', E.x + 423, E.y + 157, 'din-note', 'start');
    }
    return {...p, group, result: r};
  }
  const api = {plan, draw, format};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasDINGlyph = api;
})(globalThis);
