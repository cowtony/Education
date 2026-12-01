/* Input provenance uses the page's shared disclosure; token clicks only highlight. */
(function(root) {
  const column = values => values.map(value => [value]);
  function draw(parent, item, spec, {expanded, active, onActivate}) {
    const {el, text, curve, activate, matrix} = root.ModelAtlasLessonSVG;
    const center = item.width / 2;
    const node = el('g', {class: 'attention-vector attention-input ' + item.role + (expanded ? ' input-expanded' : '') + (active ? item.role === 'input' ? ' selected-source' : ' active-query' : ''),
      'data-vector': item.id, 'data-input-stream': spec.stream, 'data-position': spec.position, 'data-token-id': spec.tokenId,
      'data-shape': '4,1', 'data-source-index': item.role === 'input' ? item.index : '',
      'data-query-id': item.role === 'query-input' ? spec.id : '', 'aria-pressed': active,
      'aria-label': 'Highlight ' + spec.label + ', ' + spec.stream + ' position ' + spec.position,
      transform: 'translate(' + item.x + ',' + item.y + ')'});
    node.append(el('rect', {class: 'attention-vector-frame', width: item.width, height: item.height, rx: 8}));
    text(node, spec.label, 16, 24, 'attention-vector-title', 'start');
    activate(node, onActivate);
    const cell = expanded ? 22 : 16;
    const output = matrix(node, item.id, spec.label, column(spec.input), center - cell / 2, 40,
      {cell, role: item.role, numbers: expanded, labels: false});
    output.group.setAttribute('aria-label', spec.label + ' = embedding + ' + spec.stream + ' position');
    if (!expanded) {
      text(node, '[4,1]', center, 40 + output.height + 17, 'attention-vector-shape');
      text(node, spec.token, center, 150, 'attention-input-token').dataset.token = spec.token;
      text(node, spec.stream + ' pos ' + spec.position, center, 169, 'attention-small');
    } else {
      text(node, '[4,1]', center + 48, 90, 'attention-vector-shape');
      const plus = {x: center - 24, y: 179, width: 48, height: 32};
      node.append(el('rect', {class: 'attention-input-plus', ...plus, rx: 16}));
      text(node, '+', center, 201, 'attention-op');
      const e = matrix(node, 'embedding.' + item.id, 'e', column(spec.embedding), 99, 246,
        {cell: 22, role: 'embedding', numbers: true, labels: false});
      const p = matrix(node, 'position.' + item.id, 'p', column(spec.positionVector), 219, 246,
        {cell: 22, role: 'position', numbers: true, labels: false});
      for (const [fromX, toX, kind, id] of [[110, center - 8, 'formation-embedding', 'embedding.' + item.id],
        [230, center + 8, 'formation-position', 'position.' + item.id]]) {
        curve(node, [{x: fromX, y: 243}, {x: fromX, y: 229}, {x: toX, y: 228}, {x: toX, y: 214}], kind,
          {'data-from': id, 'data-to': 'add.' + item.id});
      }
      curve(node, [{x: center, y: 176}, {x: center, y: 160}, {x: center, y: 152}, {x: center, y: 137}], 'formation-add',
        {'data-from': 'add.' + item.id, 'data-to': item.id});
      const word = text(node, spec.token, 70, 290, 'attention-word', 'end');
      word.dataset.token = spec.token; word.dataset.input = item.id;
      word.dataset.embedding = JSON.stringify(spec.embedding); word.dataset.tokenId = spec.tokenId;
      text(node, 'ID ' + spec.tokenId, 70, 308, 'attention-input-id', 'end');
      curve(node, [{x: 77, y: 294}, {x: 83, y: 294}, {x: 91, y: 294}, {x: 96, y: 294}], 'token-lookup',
        {'data-token-id': spec.tokenId, 'data-from': 'token.' + item.id, 'data-to': 'embedding.' + item.id});
      text(node, spec.stream === 'query' ? 'e′ [4,1]' : 'e [4,1]', 110, 359, 'attention-matrix-title');
      text(node, 'p [4,1]', 230, 359, 'attention-matrix-title');
      text(node, spec.stream + ' position ' + spec.position, 230, 377, 'attention-small');
      text(node, 'Embedding + fixed sin/cos · not concat', center, 400, 'attention-small');
      node.dataset.embedding = JSON.stringify(spec.embedding);
      node.dataset.positionVector = JSON.stringify(spec.positionVector);
      node.dataset.combined = JSON.stringify(spec.input);
      node.dataset.provenance = 'raw-token-plus-position';
    }
    parent.append(node);
    return node;
  }
  const api = {draw};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModelAtlasAttentionInput = api;
})(globalThis);
