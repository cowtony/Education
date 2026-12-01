/* Paired operator graphs: values above, reverse-mode derivatives below. */
(function(root) {
  const math = root.ModelAtlasBackpropMath || (typeof module === 'object' ? require('./backprop-math') : null);
  const numbers = root.ModelAtlasLessonNumber || (typeof module === 'object' ? require('./lesson-number') : null);
  const number = numbers.compact;
  function plan(input) {
    const result = math.sharedScalar(input);
    const twoLayer = result.architecture === 'two-layer';
    const offset = twoLayer ? 420 : 370, topPadding = twoLayer ? 32 : 0;
    const positions = {x1: [95, 55], w: [95, 175], x2: [95, 305], u: [310, 105], v: [310, 250],
      s: [535, 185], b: [745, 55], prediction: [745, 185], y: [965, 305], residual: [965, 185], loss: [1165, 185]};
    const activated = !twoLayer && result.activation !== 'none';
    if (activated) Object.assign(positions, {z: [745, 185], prediction: [965, 185], residual: [1185, 185], y: [1185, 305], loss: [1385, 185]});
    if (twoLayer) Object.assign(positions, {z1: [745, 185], hidden: [965, 185], scaled: [1195, 185], w2: [1195, 55],
      z2: [1405, 185], b2: [1405, 305], prediction: [1645, 185], residual: [1885, 185], y: [1885, 305], loss: [2095, 185]});
    for (const position of Object.values(positions)) position[1] += topPadding;
    const labels = {x1: 'x₁', x2: 'x₂', w: 'w', b: 'b', y: 'y', ...Object.fromEntries(result.operations.map(node => [node.id, node.label]))};
    if (twoLayer) Object.assign(labels, {w: 'w₁', b: 'b₁', w2: 'w₂', b2: 'b₂'});
    const operations = new Map(result.operations.map(node => [node.id, node]));
    const nodes = [];
    const point = (x, y) => ({x, y});
    function details(key, backward) {
      const number = numbers.precise;
      const incoming = result.edges.filter(edge => edge.to === key), uses = result.edges.filter(edge => edge.from === key), label = labels[key];
      const body = [['code', `${label} = ${number(result.values[key])}\ng_${label} = ∂L/∂${label} = ${number(result.gradients[key])}`]];
      const operation = operations.get(key);
      if (operation) body.unshift(['code', `${label} = ` + (operation.op === 'square' ? `${labels[operation.inputs[0]]}²` :
        ['relu', 'sigmoid'].includes(operation.op) ? `${operation.op === 'relu' ? 'ReLU' : 'sigmoid'}(${labels[operation.inputs[0]]})` : operation.inputs.map(id => labels[id]).join(' ' + operation.symbol + ' '))]);
      if (operation?.op === 'relu') body.push(['p', 'ReLU(z) = max(0,z). Its derivative is 1 for z>0 and 0 for z<0. At z=0 it is not differentiable; this demo uses the standard zero subgradient.'],
        ['p', twoLayer ? 'If ReLU is closed, layer-1 gradients vanish. With h=0, w₂ also has zero gradient, but the output bias b₂ can still learn.' :
          'If the local derivative is zero, upstream w and b gradients are zero even when the loss is nonzero.']);
      if (operation?.op === 'sigmoid') body.push(['code', `sigmoid(z) = 1 / (1 + exp(−z))\ng_${twoLayer ? 'z₂' : 'z'} = g_ŷ × ŷ(1−ŷ)`],
        ['p', 'The derivative is at most 1/4 and shrinks near saturation. This example keeps squared-error loss, not binary cross-entropy. Values and derivatives are computed before display rounding.']);
      if (key === 'loss') body.push(['p', 'Backward starts from ∂L/∂L = 1 because a quantity has derivative 1 with respect to itself. This is the seed of differentiation, not the loss value and not a learned parameter.'],
        ['p', 'Squared error, with no factor of 1/2 and no averaging. The seed stays 1 even as the loss changes.']);
      if (key === 'y') body.push(['p', 'Label y is the fixed target. Its gradient is displayed for the chain rule, but SGD never updates the label.']);
      if (key === 'z2' || key === 'z' && result.activation === 'sigmoid') body.push(['p', 'This pre-sigmoid score is the logit. Sigmoid converts it to a prediction between 0 and 1.']);
      if (key === 'w') body.push(['p', 'One scalar parameter, used in both products. Its two contributions add before any optimizer step.'],
        ['code', result.weightContributions.map(c => `via ${c.via}: ${number(result.gradients[c.via])} × ${number(c.local)} = ${number(c.value)}`).join('\n') + `\ntotal g_${labels.w} = ${number(result.gradients.w)}`]);
      if (twoLayer && ['w2', 'b2'].includes(key)) body.push(['p', 'An independent output-layer parameter. It is updated from the same backward pass as w₁ and b₁, not from an already-updated hidden layer.']);
      if (['x1', 'x2', 'y'].includes(key)) body.push(['p', 'A fixed input or target can have a derivative. It is not an optimizer parameter in this example.']);
      for (const edge of operation ? incoming : uses) body.push(['code',
        `∂${labels[edge.to]}/∂${labels[edge.from]} = ${edge.localName} = ${number(edge.local)}\n` +
        `g_${labels[edge.to]} × local derivative = ${number(result.gradients[edge.to])} × ${number(edge.local)} = ${number(edge.contribution)}`]);
      return body;
    }
    const orderedPositions = Object.entries(positions).sort((a, b) => a[1][0] - b[1][0] || a[1][1] - b[1][1]);
    for (const phase of ['forward', 'backward']) for (const [key, [cx, top]] of orderedPositions) {
      const operation = operations.get(key), cy = top + (phase === 'backward' ? offset : 0);
      const isActivation = operation && ['relu', 'sigmoid'].includes(operation.op);
      const width = isActivation ? 112 : operation ? 56 : 112, height = isActivation ? 62 : operation ? 56 : 80;
      const annotation = key === 'y' ? 'Label' : key === 'loss' ? 'Loss' : key === 'z2' || key === 'z' && result.activation === 'sigmoid' ? 'Logit' : '';
      nodes.push({id: phase + '-' + key, key, phase, cx, cy, x: cx - width / 2, y: cy - height / 2, width, height,
        title: (phase === 'backward' ? 'Gradient of ' : 'Forward value: ') + labels[key] + (annotation ? ' · ' + annotation : ''),
        label: phase === 'backward' ? 'g_' + labels[key] : labels[key] + (annotation ? ' · ' + annotation : ''), operation: operation?.symbol,
        activation: isActivation ? operation.op : null,
        role: operation ? 'operation' : result.parameters.some(p => p.key === key) ? 'parameter' : key === 'y' ? 'target' : 'input',
        value: phase === 'backward' ? result.gradients[key] : result.values[key], details: details(key, phase === 'backward')});
    }
    const ports = {
      'w:u': ['right', 'left'], 'x1:u': ['right', 'top'], 'w:v': ['right', 'left'], 'x2:v': ['right', 'bottom'],
      'u:s': ['right', 'top'], 'v:s': ['right', 'bottom'], 's:prediction': ['right', 'left'], 'b:prediction': ['bottom', 'top'],
      'prediction:residual': ['right', 'left'], 'y:residual': ['top', 'bottom'], 'residual:loss': ['right', 'left'],
    };
    const labelPositions = {'w:u': [230, 179], 'x1:u': [225, 32], 'w:v': [210, 266], 'x2:v': [230, 333],
      'u:s': [438, 50], 'v:s': [440, 289], 's:prediction': [663, 226], 'b:prediction': [767, 132],
      'prediction:residual': [885, 226], 'y:residual': [996, 259], 'residual:loss': [1080, 226]};
    if (activated) {
      Object.assign(ports, {'s:z': ['right', 'left'], 'b:z': ['bottom', 'top'], 'z:prediction': ['right', 'left']});
      Object.assign(labelPositions, {'s:z': [663, 226], 'b:z': [767, 132], 'z:prediction': [855, 252],
        'prediction:residual': [1105, 236], 'y:residual': [1216, 259], 'residual:loss': [1300, 226]});
    }
    if (twoLayer) {
      Object.assign(ports, {'s:z1': ['right', 'left'], 'b:z1': ['bottom', 'top'], 'z1:hidden': ['right', 'left'],
        'hidden:scaled': ['right', 'left'], 'w2:scaled': ['bottom', 'top'], 'scaled:z2': ['right', 'left'],
        'b2:z2': ['top', 'bottom'], 'z2:prediction': ['right', 'left']});
      Object.assign(labelPositions, {'s:z1': [663, 226], 'b:z1': [818, 90], 'z1:hidden': [845, 252],
        'hidden:scaled': [1110, 250], 'w2:scaled': [1305, 86], 'scaled:z2': [1325, 242],
        'b2:z2': [1480, 282], 'z2:prediction': [1515, 232], 'prediction:residual': [1790, 235],
        'y:residual': [1957, 282], 'residual:loss': [2010, 236]});
    }
    const normals = {left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1]};
    function port(node, side) {
      const [dx, dy] = normals[side];
      return point(node.cx + dx * (node.width / 2 + 4), node.cy + dy * (node.height / 2 + 4));
    }
    const edges = [];
    for (const edge of result.edges) {
      const [fromSide, toSide] = ports[edge.from + ':' + edge.to];
      const from = nodes.find(n => n.id === 'forward-' + edge.from), to = nodes.find(n => n.id === 'forward-' + edge.to);
      const a = port(from, fromSide), z = port(to, toSide), distance = Math.hypot(z.x - a.x, z.y - a.y);
      const handle = Math.min(85, distance * .4), na = normals[fromSide], nz = normals[toSide];
      const points = [a, point(a.x + na[0] * handle, a.y + na[1] * handle), point(z.x + nz[0] * handle, z.y + nz[1] * handle), z];
      edges.push({...edge, phase: 'forward', from: from.id, to: to.id, fromSide, toSide, points});
      const derivative = `∂${labels[edge.to]}/∂${labels[edge.from]}`;
      const localLabel = `${derivative} ${numbers.relation(edge.local)}`;
      const [lx, ly] = labelPositions[edge.from + ':' + edge.to];
      edges.push({...edge, phase: 'backward', from: 'backward-' + edge.to, to: 'backward-' + edge.from,
        fromSide: toSide, toSide: fromSide, points: points.slice().reverse().map(p => point(p.x, p.y + offset)),
        derivative, output: labels[edge.to], operand: labels[edge.from], localLabel, labelX: lx, labelY: ly + offset + topPadding,
        labelAnchor: a.x === z.x ? 'start' : 'middle'});
    }
    return {nodes, edges, width: twoLayer ? 2260 : activated ? 1540 : 1320, height: twoLayer ? 840 : 740, offset, result};
  }
  function el(tag, attrs = {}, text) {
    const item = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.entries(attrs).forEach(([key, value]) => item.setAttribute(key, value));
    if (text !== undefined) item.textContent = text;
    return item;
  }
  function draw(parent, scene, onSelect) {
    parent.replaceChildren(); parent.setAttribute('class', 'scalar-flow');
    parent.setAttribute('data-activation', scene.result.activation);
    parent.setAttribute('data-architecture', scene.result.architecture);
    const text = (target, value, x, y, cls, anchor = 'middle') => {
      const label = el('text', {class: cls, x, y, 'text-anchor': anchor});
      root.ModelAtlasMathText.set(label, value); target.append(label); return label;
    };
    text(parent, 'FORWARD →', 35, 12, 'scalar-phase forward', 'start');
    parent.append(el('path', {class: 'scalar-divider', d: `M30,${scene.offset - 26}H${scene.width - 30}`, fill: 'none'}));
    text(parent, '← BACKWARD', 35, scene.offset + 12, 'scalar-phase backward', 'start');
    if (scene.result.architecture === 'two-layer') {
      for (const shift of [0, scene.offset]) {
        text(parent, 'HIDDEN LAYER · w₁, b₁ → ReLU', 745, shift + 12, 'scalar-layer-label');
        text(parent, 'OUTPUT LAYER · w₂, b₂ → Sigmoid', 1475, shift + 12, 'scalar-layer-label');
      }
    }
    const routes = el('g', {class: 'scalar-edges'}); parent.append(routes);
    for (const edge of scene.edges) {
      const [a, b, c, z] = edge.points, d = `M${a.x},${a.y}C${b.x},${b.y} ${c.x},${c.y} ${z.x},${z.y}`;
      routes.append(el('path', {class: 'scalar-edge ' + edge.phase, 'data-from': edge.from, 'data-to': edge.to,
        'data-phase': edge.phase, 'data-local': edge.local, 'data-contribution': edge.contribution,
        'data-from-side': edge.fromSide, 'data-to-side': edge.toSide, d, fill: 'none', style: 'fill:none'}));
      const angle = Math.atan2(z.y - c.y, z.x - c.x) * 180 / Math.PI;
      routes.append(el('path', {class: 'scalar-arrow ' + edge.phase, 'data-from': edge.from, 'data-to': edge.to,
        transform: `translate(${z.x},${z.y}) rotate(${angle})`, d: 'M-7,-3L0,0L-7,3Z'}));
      if (edge.localLabel) {
        const label = text(parent, edge.localLabel, edge.labelX, edge.labelY, 'scalar-local', edge.labelAnchor);
        label.setAttribute('data-from', edge.from); label.setAttribute('data-to', edge.to);
        label.setAttribute('data-derivative', edge.derivative); label.setAttribute('data-local', edge.local);
        label.setAttribute('role', 'button'); label.setAttribute('tabindex', '0');
        label.setAttribute('aria-label', `Local derivative ${edge.localLabel}. Highlight the gradient chain to ${edge.operand}.`);
        const choose = event => { event.preventDefault(); event.stopPropagation(); onSelect(edge.to); };
        label.addEventListener('click', choose);
        label.addEventListener('keydown', event => { if (['Enter', ' '].includes(event.key)) choose(event); });
      }
    }
    for (const node of scene.nodes) {
      const seed = node.key === 'loss' && node.phase === 'backward';
      const group = el('g', {class: 'scalar-node ' + node.phase, 'data-id': node.id, 'data-key': node.key, 'data-phase': node.phase,
        'data-value': node.value, 'data-role': node.role, 'data-seed': String(seed), role: 'button', tabindex: 0, transform: `translate(${node.cx},${node.cy})`,
        'aria-label': seed ? 'Backward start: derivative of Loss with respect to itself, ∂L/∂L = 1. Not the loss value.' : node.title + ': ' + number(node.value) + '. Inspect local derivatives.'});
      if (node.operation) {
        if (node.activation) group.append(el('rect', {class: 'scalar-body scalar-activation-body', x: -node.width / 2, y: -node.height / 2, width: node.width, height: node.height, rx: 13}));
        else group.append(el('circle', {class: 'scalar-body', r: 28}));
        text(group, node.operation + (node.activation && node.phase === 'backward' ? '′' : ''), 0, node.activation ? -8 : 9, node.activation ? 'scalar-activation-symbol' : 'scalar-symbol');
        if (node.activation) {
          const icon = root.ModelAtlasActivationGlyph.drawMini(group, node.activation,
            {x: -18, y: 1, width: 36, height: 22, showLabel: false, derivative: node.phase === 'backward'});
          group.append(el('title', {}, icon.group.getAttribute('aria-label')));
        }
        const labelX = node.width / 2 + 12;
        text(group, seed ? 'Backward start' : node.label, labelX, -54, seed ? 'scalar-seed-caption' : 'scalar-name', 'start');
        text(group, seed ? `∂L/∂L = ${number(node.value)}` : number(node.value), labelX, -14, seed ? 'scalar-seed-value' : 'scalar-value', 'start');
      } else {
        group.append(el('rect', {class: 'scalar-body', x: -node.width / 2, y: -node.height / 2, width: node.width, height: node.height, rx: 8}));
        text(group, node.label, 0, -20, 'scalar-name');
        const value = number(node.value), label = text(group, value, 0, 26, 'scalar-value');
        if (value.length > 7) label.style.fontSize = '17px';
        if (node.key === 'w') text(group, node.phase === 'forward' ? 'SHARED' : 'SUM', 0, 56, 'scalar-hint');
      }
      const select = event => { event.preventDefault(); event.stopPropagation(); onSelect(node.id); };
      group.addEventListener('click', select);
      group.addEventListener('keydown', event => { if (['Enter', ' '].includes(event.key)) select(event); });
      parent.append(group);
    }
  }
  function gradientChain(scene, id) {
    const ids = new Set(), edges = new Set();
    if (!id?.startsWith('backward-') || !scene?.nodes.some(n => n.id === id)) return {nodes: ids, edges};
    const visit = target => {
      if (ids.has(target)) return;
      ids.add(target);
      for (const edge of scene.edges.filter(edge => edge.phase === 'backward' && edge.to === target)) {
        edges.add(edge.from + ':' + edge.to); visit(edge.from);
      }
    };
    visit(id);
    return {nodes: ids, edges};
  }
  function highlight(parent, id, scene) {
    const selected = parent.querySelector(`[data-id="${id}"]`), key = selected?.dataset.key;
    const chain = gradientChain(scene, id);
    parent.classList.toggle('has-gradient-trace', chain.nodes.size > 0);
    parent.querySelectorAll('.scalar-node').forEach(node => {
      node.classList.toggle('is-selected', !!key && node.dataset.key === key);
      node.classList.toggle('on-gradient-chain', chain.nodes.has(node.dataset.id));
      node.setAttribute('aria-pressed', String(node.dataset.id === id));
    });
    parent.querySelectorAll('.scalar-edge.backward,.scalar-arrow.backward,.scalar-local').forEach(element => {
      element.classList.toggle('on-gradient-chain', chain.edges.has(element.dataset.from + ':' + element.dataset.to));
    });
  }
  const api = {plan, draw, highlight, gradientChain};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasScalarFlow = api;
})(globalThis);
