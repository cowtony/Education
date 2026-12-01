/* Shared offline viewer. Model-specific facts live only in model-data.js. */
window.ModelAtlasViewer = {mount(model, options) {
  'use strict';
  options = options || {};
  const $ = id => document.getElementById(id);
  const listeners = new AbortController();
  if (!window.d3 || !window.dagre || !model) {
    throw new Error('ML Visualization dependencies were not loaded');
  }
  const tensorGlyph = window.ModelAtlasTensorGlyph;
  if (!tensorGlyph) throw new Error('Tensor glyph renderer was not loaded');
  const activationGlyph = window.ModelAtlasActivationGlyph;
  if (!activationGlyph) throw new Error('Activation renderer was not loaded');
  const operatorGlyph = window.ModelAtlasOperatorGlyph;
  if (!operatorGlyph) throw new Error('Arithmetic renderer was not loaded');
  const normalizationGlyph = window.ModelAtlasNormalizationGlyph;
  if (!normalizationGlyph) throw new Error('Normalization renderer was not loaded');
  const lossGlyph = window.ModelAtlasLossGlyph;
  if (!lossGlyph) throw new Error('Loss renderer was not loaded');
  const recurrentGlyph = window.ModelAtlasRecurrentGlyph;
  if (!recurrentGlyph) throw new Error('Recurrent renderer was not loaded');
  const cardLayout = window.ModelAtlasCardLayout;
  if (!cardLayout) throw new Error('Card layout was not loaded');
  const graph = window.ModelAtlasGraph.create(model);
  const {byId, descendants, lineage, scopeEdges, canvasChildren} = graph;
  const referencePorts = window.ModelAtlasReferencePorts;
  const referenceEdges = model.edges.filter(edge => edge.reference);
  let inputReferences = new Map();
  const visibleEdges = edges => $('reference-wires').checked ? edges : edges.filter(edge => !edge.reference);
  const searchIndex = window.ModelAtlasSearch.create(graph);
  let searchMatches = [];
  const textContext = document.createElement('canvas').getContext('2d');
  const styles = getComputedStyle(document.documentElement);
  const fonts = {sans: styles.getPropertyValue('--sans'), mono: styles.getPropertyValue('--mono')};
  const textWidths = new Map();
  function measureText(text, font) {
    const face = `${font.weight} ${font.size}px ${fonts[font.family]}`;
    const key = face + ':' + text;
    if (!textWidths.has(key)) {
      textContext.font = face;
      textWidths.set(key, textContext.measureText(text).width);
    }
    return textWidths.get(key);
  }
  const exampleBatch = () => tensorGlyph.DEFAULT_BATCH;
  const kinds = {feature: 'INPUT / Features', sequence: 'SEQUENCE / History', backbone: 'BACKBONE / Network', head: 'HEAD / Prediction', loss: 'TRAINING / Supervision'};
  const edgeColors = {feature: ['#538875', '#245e4c'], sequence: ['#6186a9', '#315c80'],
    backbone: ['#849552', '#536a2c'], head: ['#ae7951', '#81502d'], loss: ['#ab8850', '#7e5b22']};
  const semanticLabels = {input: 'Input data', activation: 'Activations', state: 'Hidden state', parameter: 'Parameters', output: 'Output', operation: 'Operation'};
  Object.assign(edgeColors, {input: ['#32816e', '#145b4a'], state: ['#467ca7', '#245a85'],
    activation: ['#467ca7', '#245a85'], parameter: ['#ae8428', '#856019'], output: ['#ba6944', '#8d4328'], operation: ['#83909a', '#50616c']});
  const parameters = new Map((model.parameters || []).map(node => [node.id, node]));
  const parameterUsers = new Map([...parameters.keys()].map(id => [id, [...byId.values()].filter(node => node.parameterRefs?.includes(id))]));
  function refsFor(node) {
    if (!parameters.size) return [];
    return [...new Set([...descendants.get(node.id)].flatMap(id => byId.get(id).parameterRefs || []))];
  }
  const colorRole = node => node.semanticRole || node.kind;
  function edgeRole(edge) {
    const roles = edge.originals.map(original => byId.get(original.from).semanticRole);
    return edge.loss ? 'loss' : roles[0] && roles.every(role => role === roles[0]) ? roles[0] : colorRole(byId.get(edge.from));
  }
  const expanded = new Set();
  const computations = new Set();
  const collapsedRecurrent = new Set();
  const expandedRecurrentBanks = new Set();
  const recurrent = node => !!(node.recurrentCell || node.recurrentStack);
  const mathematicalLabels = model.groups.some(recurrent);
  const banksOf = node => node.recurrentStack?.layers.flatMap(layer => layer.directions) || [];
  const bankKey = (id, bank) => id + '/' + bank;
  const openBanks = node => banksOf(node).filter(bank => expandedRecurrentBanks.has(bankKey(node.id, bank.id))).map(bank => bank.id);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let selected = model.groups[0].id, scene;
  let currentTransform = d3.zoomIdentity, initialized = false;

  if (model.view) {
    (model.view.collapsedRecurrent || []).forEach(id => collapsedRecurrent.add(id));
    $('training').checked = model.view.training === true;
    model.view.expanded.forEach(id => lineage(id).forEach(n => { if (n.children.length && n.presentation !== 'collection') expanded.add(n.id); }));
    if (model.view.focus) {
      selected = model.view.focus;
      lineage(selected).slice(0, -1).forEach(n => { if (n.presentation !== 'collection') expanded.add(n.id); });
    }
  }
  if (options.state) {
    const state = options.state;
    expanded.clear();
    for (const id of state.expanded) if (byId.has(id)) expanded.add(id);
    for (const id of state.computations) if (byId.has(id)) computations.add(id);
    for (const id of state.collapsedRecurrent) if (byId.has(id)) collapsedRecurrent.add(id);
    for (const key of state.expandedRecurrentBanks || []) expandedRecurrentBanks.add(key);
    if (byId.has(state.selected)) selected = state.selected;
    for (const [id, checked] of Object.entries(state.checks)) $(id).checked = checked;
  }
  model.edges.forEach(edge => {
    if (!byId.has(edge.from) || !byId.has(edge.to)) throw new Error('Invalid model edge');
  });
  const roots = () => [...model.groups, ...($('training').checked ? model.training : [])];
  const duration = () => $('motion').checked && !reduced.matches ? 430 : 0;
  const rootIds = new Set(model.groups.map(n => n.id));
  const svg = d3.select('#graph');
  const camera = d3.select('#camera');
  const backgrounds = camera.insert('g', '#connections').attr('id', 'containers');
  for (const [kind, [color]] of Object.entries(edgeColors)) {
    svg.select('defs').append('marker').attr('id', 'edge-arrow-' + kind)
      .attr('viewBox', '0 0 10 10').attr('refX', 9).attr('refY', 5)
      .attr('markerWidth', 7).attr('markerHeight', 7).attr('orient', 'auto')
      .attr('markerUnits', 'userSpaceOnUse').append('path')
      .attr('d', 'M1,1 L9,5 L1,9 Z').attr('fill', color);
  }
  const zoom = d3.zoom().scaleExtent([0.001, 2.5]).on('zoom', event => {
    currentTransform = event.transform;
    camera.attr('transform', currentTransform);
    $('zoom-label').textContent = Math.round(currentTransform.k * 100) + '%';
    updateMinimapViewport();
  });
  svg.call(zoom).on('dblclick.zoom', null);
  function moveCamera(transform) {
    svg.interrupt();
    const ms = duration();
    if (ms) svg.transition().duration(ms).call(zoom.transform, transform);
    else svg.call(zoom.transform, transform);
  }

  function el(tag, cls, text) {
    const item = document.createElement(tag);
    if (cls) item.className = cls;
    if (text !== undefined) item.textContent = text;
    return item;
  }
  function announce(text) { $('status').textContent = text; }
  function clearEdgeTrace() {
    d3.select('#connections').classed('tracing', false).selectAll('.edge-connection').classed('hovered', false);
    d3.selectAll('#nodes > .graph-node').classed('edge-endpoint', false);
  }
  function visibleNodes() {
    const items = [];
    function visit(node) {
      if (node.presentation === 'collection') { node.children.forEach(visit); return; }
      items.push(node); if (expanded.has(node.id)) node.children.forEach(visit);
    }
    roots().forEach(visit);
    return items;
  }
  function computationFor(id) {
    const node = byId.get(id);
    if (!node) return null;
    const target = byId.get(node.computationTarget || id);
    return target.lossOperation || target.activation || target.elementwise || target.operator?.type === 'layernorm' || tensorGlyph.specs(target).length ? target : null;
  }
  function canExpand(node) {
    if (parameters.has(node.id) || node.presentation === 'collection' || recurrent(node) || ['add', 'concat'].includes(node.operator?.type)) return false;
    return node.children.length > 0 || computationFor(node.id)?.id === node.id;
  }
  function detailOpen(node) {
    return expanded.has(node.id) || computations.has(node.id);
  }
  function computationHeight(node, width) {
    const options = {width: width - 36, exampleBatch: exampleBatch()};
    const tensors = tensorGlyph.specs(node);
    if (node.lossOperation) return lossGlyph.plan(node, options).height;
    if (node.activation) return activationGlyph.plan(node, options).height;
    if (node.operator?.type === 'layernorm') return normalizationGlyph.plan(node, options).height;
    if (node.elementwise) return tensorGlyph.elementwisePlan(node, options).height;
    if (tensorGlyph.isDense(tensors)) return tensorGlyph.densePlan(tensors, options).height;
    return tensors.reduce((height, spec) => height + tensorGlyph.glyphHeight(spec, options) + 12, 0);
  }
  function captureAnchor(id, edge = 'title') {
    const node = scene?.nodes.find(item => item.id === id);
    if (!node) return null;
    const x = edge === 'icon' ? node.width - 29 : 19;
    return {screen: currentTransform.apply([node.x + x, node.y + 45]), target: id, edge};
  }
  function wrap(text, width, size = 15) {
    const lines = []; let line = '', used = 0;
    for (const char of text || '') {
      const next = char.charCodeAt(0) > 255 ? size : size * .56;
      if (used + next > width && line) { lines.push(line); line = ''; used = 0; }
      line += char; used += next;
    }
    if (line) lines.push(line);
    return lines;
  }
  function svgText(group, cls, text, x, y, width, size, limit = 2) {
    const lines = wrap(text, width, size);
    const t = group.append('text').attr('class', cls).attr('x', x).attr('y', y);
    lines.slice(0, limit).forEach((line, i) => t.append('tspan').attr('x', x).attr('dy', i ? size + 4 : 0)
      .text(line + (i === limit - 1 && lines.length > limit ? '…' : '')));
    return t;
  }
  function layout(children, rawEdges, scopeId = 'root', depth = 0, options = {}) {
    children = canvasChildren(children);
    const g = new dagre.graphlib.Graph({multigraph: true});
    g.setGraph({rankdir: 'BT', nodesep: 25, ranksep: depth ? 38 : 40, edgesep: 14, marginx: 12, marginy: 12});
    g.setDefaultEdgeLabel(() => ({}));
    children.forEach(node => {
      const open = expanded.has(node.id) && node.children?.length;
      const sub = open ? layout(node.children, node.internalEdges || model.edges, node.id, depth + 1, node.layout) : null;
      const tensors = tensorGlyph.specs(node);
      const computation = computations.has(node.id);
      if (['add', 'concat'].includes(node.operator?.type) || node.elementwise?.style === 'circle' && !computation) {
        const plan = operatorGlyph.plan(node), width = plan.width || plan.size, height = plan.height || plan.size;
        const compactConcat = node.operator?.type === 'concat';
        g.setNode(node.id, {node, depth, open: false, sub: null, ordered: false, compactOperator: !compactConcat, compactConcat,
          header: {height, compact: true, rows: []}, contentY: 0, computation: false, inlineRecurrent: false,
          recurrentExpanded: false, recurrentBanks: [], denseOperation: false, computationY: height,
          parameterRefs: [], parameterBadges: [], parameterY: height, width, height});
        return;
      }
      if (node.activation && (node.activation.style === 'circle' || model.view?.activationStyle === 'circle') && !computation) {
        const {size} = activationGlyph.badgePlan(node);
        g.setNode(node.id, {node, depth, open: false, sub: null, ordered: false, compactActivation: true,
          header: {height: size, compact: true, rows: []}, contentY: 0, computation: false, inlineRecurrent: false,
          recurrentExpanded: false, recurrentBanks: [], denseOperation: false, computationY: size,
          parameterRefs: [], parameterBadges: [], parameterY: size, width: size, height: size});
        return;
      }
      const inlineRecurrent = recurrent(node);
      const recurrentBanks = openBanks(node);
      const recurrentExpanded = node.recurrentStack ? recurrentBanks.length > 0 : inlineRecurrent && !collapsedRecurrent.has(node.id);
      const denseOperation = computation && tensorGlyph.isDense(tensors);
      const available = computationFor(node.id);
      const availableTensors = available ? tensorGlyph.specs(available) : [];
      const w = availableTensors.find(t => t.role === 'weight'), b = availableTensors.find(t => t.role === 'bias');
      const contract = !inlineRecurrent && tensorGlyph.isDense(availableTensors) ? `W [${w.shape.join(',')}] · bias [${b.shape.join(',')}]` : '';
      const ordered = options.type === 'concat' && !!node.feature;
      const headerOptions = {measure: measureText, open: !!open, ordered, contract};
      const parameterRefs = open ? [] : refsFor(node);
      const parameterBadges = inlineRecurrent ? [] : parameterRefs;
      const recurrentWidth = node.recurrentCell && !node.recurrentCell.type ?
        Math.max(1080, node.recurrentCell.timeSteps * 290 + 48) : 1080;
      let header = cardLayout.plan(node, headerOptions);
      const width = Math.max(node.tensorLayout ? 1000 : header.width, sub ? sub.width + 40 : 0,
        inlineRecurrent ? recurrentWidth : computation ? node.lossOperation ? 456 : denseOperation ? 690 : node.elementwise ? 560 : node.operator?.type === 'layernorm' ? 500 : 360 : 0,
        ...parameterRefs.map(id => measureText(parameters.get(id).title, {family: 'sans', size: 11, weight: 600}) + 70));
      // A spine must pass through an expanded container without crossing its title.
      const headerWidth = open && options.type === 'spine' ? Math.max(140, width / 2 - 36) : width;
      header = node.tensorLayout ? {height: 216} : cardLayout.plan(node, {...headerOptions, width: headerWidth});
      if (header.rows) {
        const kicker = node.semanticRole ? semanticLabels[node.semanticRole].toUpperCase() : kinds[node.kind];
        header.textWidth = 19 + Math.max(measureText(kicker, {family: 'mono', size: 9, weight: 400}) + kicker.length * 1.5,
          ...header.rows.flatMap(row => row.lines.map(line => measureText(line, row.font))));
      }
      const parameterY = header.height;
      header.height += parameterBadges.length * 28;
      const contentY = header.height + 12;
      const baseHeight = sub ? contentY + sub.height + 12 : header.height;
      const recurrentPlan = inlineRecurrent ? recurrentGlyph.plan(node, {width:width-36,expanded:recurrentExpanded,openBanks:recurrentBanks}) : null;
      const mathHeight = inlineRecurrent ? recurrentPlan.height :
        computation ? computationHeight(node, width) : 0;
      g.setNode(node.id, {node, depth, open: !!open, sub, ordered, header, contentY,
        computation, inlineRecurrent, recurrentPlan, recurrentExpanded, recurrentBanks, denseOperation, computationY: baseHeight + 8, parameterRefs, parameterBadges, parameterY, width,
        height: baseHeight + (computation || inlineRecurrent ? mathHeight + 24 : 0)});
    });
    children.forEach(node => {
      const item = g.node(node.id);
      item.referencePlan = referencePorts.plan(item, inputReferences.get(node.id), graph, measureText, cardLayout.wrap);
      if (item.referencePlan) {
        item.width = item.referencePlan.widthWithPorts;
        item.height = item.referencePlan.heightWithPorts;
      }
    });
    const edges = scopeEdges(children, visibleEdges(rawEdges));
    edges.forEach(edge => g.setEdge(edge.from, edge.to, edge, edge.id));
    if (options.type === 'concat') {
      const output = g.node(options.output);
      const inputs = output.node.tensorLayout.segments.map(segment => g.node(segment.source));
      const totalWidth = inputs.reduce((sum, item) => sum + item.width, 0) + (inputs.length - 1) * 22;
      const width = Math.max(totalWidth, output.width) + 24;
      output.x = width / 2; output.y = 12 + output.height / 2;
      let x = (width - totalWidth) / 2;
      const inputTop = 12 + output.height + 104;
      inputs.forEach(item => { item.x = x + item.width / 2; item.y = inputTop + item.height / 2; x += item.width + 22; });
      g.edges().forEach(key => {
        const edge = g.edge(key), input = g.node(edge.from);
        edge.concat = true;
        const segment = output.node.tensorLayout.segments.find(part => part.source === edge.from);
        const portX = output.x - output.width / 2 + 24 + (segment.begin + segment.end) / 2 / output.node.tensorLayout.size * (output.width - 48);
        const endY = output.y + output.height / 2;
        edge.points = [{x: input.x, y: inputTop}, {x: input.x, y: inputTop - 42}, {x: portX, y: endY + 42}, {x: portX, y: endY}];
      });
      Object.assign(g.graph(), {width, height: inputTop + Math.max(...inputs.map(item => item.height)) + 12});
    } else if (options.type === 'grid') {
      if (edges.length) throw new Error('Parallel feature grids cannot contain ordered dataflow edges');
      const columns = Math.min(children.length, $('canvas').clientWidth < 650 ? 1 : options.columns);
      const rows = [];
      for (let row = 0; row < children.length; row += columns) {
        const items = children.slice(row, row + columns).map(n => g.node(n.id));
        rows.push({items, width: items.reduce((sum, item) => sum + item.width, 0) + (items.length - 1) * 18});
      }
      const rowWidth = Math.max(...rows.map(row => row.width));
      let y = 12;
      for (const {items, width} of rows) {
        const rowHeight = Math.max(...items.map(n => n.height));
        let x = 12 + (rowWidth - width) / 2;
        items.forEach(item => { item.x = x + item.width / 2; item.y = y + item.height / 2; x += item.width + 18; });
        y += rowHeight + 16;
      }
      Object.assign(g.graph(), {width: rowWidth + 24, height: y - 4});
    } else if (options.type === 'spine') {
      Object.assign(g.graph(), window.ModelAtlasSpineLayout.place(children.map(node => g.node(node.id)), options));
      g.edges().forEach(key => {
        const edge = g.edge(key), from = g.node(edge.from), to = g.node(edge.to);
        edge.points = [{x: from.x, y: from.y}, {x: to.x, y: to.y}];
      });
    } else {
      const items = children.map(node => g.node(node.id));
      const attachments = window.ModelAtlasLocalInputs.attachments(items, edges, descendants);
      const stageOptions = options.type === 'stages' ? options : scopeId === 'root' ? model.layout : null;
      if (stageOptions?.stages) {
        const staged = new Set(stageOptions.stages.flat());
        const extra = children.filter(node => !staged.has(node.id)).map(node => node.id);
        const upstream = extra.filter(id => edges.some(edge => edge.from === id && staged.has(edge.to)));
        const downstream = extra.filter(id => !upstream.includes(id));
        const stages = [...window.ModelAtlasStages.dependencyStages(upstream,edges), ...stageOptions.stages,
          ...window.ModelAtlasStages.dependencyStages(downstream,edges)];
        Object.assign(g.graph(), window.ModelAtlasStages.place(items, stages, attachments, descendants,
          {...stageOptions, gap: depth ? 38 : 64}));
        g.edges().forEach(key => { g.edge(key).points = []; });
      } else {
        attachments.forEach(({input}) => g.removeNode(input.node.id));
        dagre.layout(g);
        attachments.forEach(({input}) => g.setNode(input.node.id, input));
        if (attachments.length) {
          Object.assign(g.graph(), window.ModelAtlasLocalInputs.place(items, attachments, descendants));
          edges.forEach(edge => {
            if (!g.hasEdge(edge.from, edge.to, edge.id)) g.setEdge(edge.from, edge.to, {...edge, points: []}, edge.id);
          });
        }
      }
    }
    const nodes = [], paths = [];
    children.forEach(node => {
      const item = g.node(node.id);
      const ref = item.referencePlan;
      const width = ref ? ref.bodyWidth : item.width, height = ref ? ref.bodyHeight : item.height;
      const x = item.x - item.width / 2 + (ref?.inset || 0), y = item.y - height / 2;
      nodes.push({...item, id: node.id, width, height, x, y});
      if (item.sub) {
        const dx = x + (width - item.sub.width) / 2, dy = y + item.contentY;
        item.sub.nodes.forEach(child => nodes.push({...child, x: child.x + dx, y: child.y + dy}));
        item.sub.paths.forEach(path => paths.push({...path, points: path.points.map(p => ({x: p.x + dx, y: p.y + dy}))}));
      }
    });
    g.edges().forEach(key => {
      const edge = g.edge(key);
      paths.push({...edge, id: scopeId + ':' + edge.id});
    });
    return {nodes, paths, width: g.graph().width || 280, height: g.graph().height || 112};
  }
  function drawAction(parent, {id, x, open}) {
    const button = parent.append('g').attr('class', 'node-disclosure node-detail-toggle')
      .attr('role', 'button').attr('tabindex', 0).attr('data-owner', id)
      .attr('aria-label', `${open ? 'Collapse one level' : 'Expand next level'}: ${byId.get(id).title}`).attr('aria-expanded', String(open))
      .attr('transform', `translate(${x},6)`);
    button.append('rect').attr('width', 28).attr('height', 24).attr('rx', 4);
    button.append('text').attr('x', 14).attr('y', 17).attr('text-anchor', 'middle').text(open ? '−' : '+');
    const invoke = event => { event.stopPropagation(); toggle(id, event.type === 'click' ? 'icon' : 'title'); };
    button.on('click', invoke).on('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); invoke(event); }
    });
  }
  function drawNode(selection, item) {
    const {node, width, height, open, ordered, header: headerPlan, computation, denseOperation, computationY} = item;
    selection.selectAll('*').remove();
    selection.append('title').text(`${node.title}\n${node.description}`);
    drawInputReferences(selection, item);
    if (item.compactOperator || item.compactConcat) {
      operatorGlyph.draw(selection.node(), node, {showShape: $('dimensions').checked});
      return;
    }
    if (item.compactActivation) {
      activationGlyph.drawBadge(selection.node(), node, {showShape: $('dimensions').checked});
      return;
    }
    if (!open) {
      const frame=item.recurrentPlan?.frame;
      selection.append('rect').attr('class', frame ? 'node-body recurrent-layer-frame' : 'node-body').attr('rx',10)
        .attr('x',frame ? frame.x+18 : 0).attr('y',frame ? frame.y+computationY : 0)
        .attr('width',frame?.width || width).attr('height',frame?.height || height);
    }
    const header = selection.append('g').attr('class', 'node-header');
    header.append('rect').attr('class', 'node-hit').attr('width', width).attr('height', headerPlan.height).attr('fill', 'transparent');
    header.append('rect').attr('class', 'node-stripe').attr('x', 0).attr('y', headerPlan.compact ? 12 : 23).attr('width', 3).attr('height', 25).attr('rx', 1.5);
    if (!headerPlan.compact) header.append('text').attr('class', 'node-kicker').attr('x', 19).attr('y', 20)
      .text(ordered && !open ? `FEATURE / ${String(node.concatOrder).padStart(2, '0')}` :
        node.semanticRole ? semanticLabels[node.semanticRole].toUpperCase() : rootIds.has(node.id) ? `${String(model.groups.indexOf(node) + 1).padStart(2, '0')} / ${kinds[node.kind].split(' / ')[0]}` : kinds[node.kind].split(' / ')[0]);
    if (canExpand(node)) drawAction(header, {id: node.id, x: width - 43, open: detailOpen(node)});
    header.on('click', event => { event.stopPropagation(); toggle(node.id); });
    if (node.tensorLayout) {
      svgText(header, 'node-title', node.title, 24, 52, width - 48, 17, 1);
      header.append('text').attr('class', 'node-sub').attr('x', 24).attr('y', 78)
        .text(`axis=${node.tensorLayout.axis} · Left-to-right concatenation · Output ${node.shape}`);
      if ($('dimensions').checked) header.append('text').attr('class', 'node-shape')
        .attr('x', width - 57).attr('y', 23).attr('text-anchor', 'end').text(node.shape);
      const scale = (width - 48) / node.tensorLayout.size;
      node.tensorLayout.segments.forEach((segment, index) => {
        const x = 24 + segment.begin * scale, w = (segment.end - segment.begin) * scale;
        const part = header.append('g').attr('class', 'concat-segment').attr('role', 'button').attr('tabindex', 0)
          .attr('data-source', segment.source).attr('data-begin', segment.begin).attr('data-end', segment.end)
          .attr('aria-label', `${index + 1}. ${byId.get(segment.source).title}, ${segment.end - segment.begin} dimensions`);
        part.append('title').text(`${index + 1}. ${byId.get(segment.source).title}: ${segment.end - segment.begin} dimensions`);
        part.append('rect').attr('class', 'segment-frame').attr('x', x).attr('y', 112).attr('width', w).attr('height', 61)
          .attr('fill', index % 2 ? '#e8e9cd' : '#d4e5d5').attr('stroke', '#95b09b');
        part.append('text').attr('class', 'segment-number').attr('x', x + w / 2).attr('y', 135)
          .attr('text-anchor', 'middle').text(String(index + 1).padStart(2, '0'));
        part.append('text').attr('class', 'segment-dim').attr('x', x + w / 2).attr('y', 159)
          .attr('text-anchor', 'middle').text((segment.end - segment.begin) + ' dim');
        part.on('click', event => { event.stopPropagation(); select(segment.source, true); })
          .on('keydown', event => {
            if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); select(segment.source, true); }
          });
      });
      header.append('text').attr('class', 'node-sub').attr('x', 24).attr('y', 204)
        .text('Click the title to expand or collapse; click a segment to locate its feature.');
    } else {
      for (const row of headerPlan.rows) {
        if (row.cls === 'node-shape' && !$('dimensions').checked) continue;
        const text = header.append('text').attr('class', row.cls).attr('x', row.x).attr('y', row.y)
          .style('font-family', fonts[row.font.family]).style('font-size', row.font.size + 'px').style('font-weight', row.font.weight);
        row.lines.forEach((line, index) => {
          const span = text.append('tspan').attr('x', row.x).attr('dy', index ? row.font.size + 4 : 0);
          if (mathematicalLabels) window.ModelAtlasMathText.set(span.node(), line);
          else span.text(line);
        });
      }
      if (open) header.append('line').attr('class', 'group-rule').attr('x1', 18).attr('x2', width - 18)
        .attr('y1', headerPlan.height - 1).attr('y2', headerPlan.height - 1);
    }
    item.parameterBadges.forEach((id, index) => {
      const parameter = parameters.get(id);
      const badge = selection.append('g').attr('class', 'parameter-reference').attr('data-parameter', id)
        .attr('transform', `translate(19,${item.parameterY - 4 + index * 28})`)
        .attr('role', 'button').attr('tabindex', 0)
        .attr('aria-label', `Inspect ${parameter.title}; ${parameterUsers.get(id).length} uses of this same parameter set`);
      badge.append('rect').attr('width', width - 38).attr('height', 22).attr('rx', 5);
      badge.append('text').attr('x', 9).attr('y', 15).text(parameter.title);
      badge.append('text').attr('x', width - 47).attr('y', 15).attr('text-anchor', 'end').text('↗');
      badge.append('title').text(`One parameter definition: ${id}. Click to inspect its shapes and all uses.`);
      const invoke = event => { event.preventDefault(); event.stopPropagation(); select(id); };
      badge.on('click', invoke).on('keydown', event => { if (event.key === 'Enter' || event.key === ' ') invoke(event); });
    });
    if (item.inlineRecurrent) {
      const content = selection.append('g').attr('class', 'inline-recurrent-panel')
        .attr('transform', `translate(18,${computationY})`).style('pointer-events', 'none');
      recurrentGlyph.draw(content.node(), node, {width: width - 36, expanded: item.recurrentExpanded, outputTop:-computationY,
        openBanks: item.recurrentBanks, onToggleBank: bank => toggleRecurrentBand(node.id, bank),
        onParameter: id => select(id), onToggleBand: () => toggleRecurrentBand(node.id)});
    } else if (computation) {
      const content = selection.append('g').attr('class', 'computation-panel')
        .attr('data-computation-owner', node.id).attr('transform', `translate(18,${computationY})`)
        .style('pointer-events', 'none');
      const options = {width: width - 36, exampleBatch: exampleBatch()};
      const tensors = tensorGlyph.specs(node);
      if (node.lossOperation) lossGlyph.draw(content.node(), node, options);
      else if (node.activation) activationGlyph.draw(content.node(), node, options);
      else if (node.operator?.type === 'layernorm') normalizationGlyph.draw(content.node(), node, options);
      else if (node.elementwise) tensorGlyph.drawElementwise(content.node(), node, options);
      else if (denseOperation) tensorGlyph.drawDense(content.node(), tensors, options);
      else {
        let y = 0;
        tensors.forEach(spec => {
          const row = content.append('g').attr('transform', `translate(0,${y})`);
          tensorGlyph.draw(row.node(), spec, {...options, showLabel: true});
          y += tensorGlyph.glyphHeight(spec, options) + 12;
        });
      }
    }
  }
  function drawInputReferences(selection, item) {
    for (const port of referencePorts.geometry(item)) {
      const local = {x: port.x - item.x, y: port.y - item.y};
      const source = port.summary ? null : byId.get(port.source);
      const role = source ? colorRole(source) : 'operation';
      const wire = window.ModelAtlasEdgeRouting.orthogonalGeometry(port.points.map(p => ({x:p.x-item.x,y:p.y-item.y})),6);
      selection.append('path').datum(port).attr('class','input-reference-wire')
        .attr('data-source',port.source || '').attr('data-target',item.id)
        .attr('d',wire.path).attr('fill','none').style('fill','none')
        .attr('stroke',edgeColors[role][0]).attr('stroke-width',1.2)
        .attr('stroke-linejoin','round').attr('stroke-linecap','round')
        .attr('marker-end',`url(#edge-arrow-${role})`).attr('vector-effect','non-scaling-stroke');
      const badge = selection.append('g').datum(port).attr('class','input-reference')
        .attr('data-source',port.source || '').attr('data-target',item.id)
        .attr('data-reference-count',port.references.length).attr('data-summary',String(!!port.summary))
        .attr('transform',`translate(${local.x},${local.y})`).attr('role','button').attr('tabindex',0)
        .attr('aria-label',port.summary ? `Inspect ${port.title} for ${nodeTitle(item.id)}` :
          `Locate source: ${port.title} ${port.shape}; same tensor, not a new computation`);
      badge.append('rect').attr('width',port.width).attr('height',port.height).attr('rx',6);
      badge.append('text').attr('class','input-reference-kicker').attr('x',10).attr('y',12).text(port.summary ? 'REFERENCES' : 'FROM');
      badge.append('text').attr('class','input-reference-link').attr('x',port.width-10).attr('y',12).attr('text-anchor','end').text('↗');
      const title = badge.append('text').attr('class','input-reference-name').attr('x',10).attr('y',27);
      port.lines.forEach((line,i)=>title.append('tspan').attr('x',10).attr('dy',i?15:0).text(line));
      if ($('dimensions').checked && port.shapeLines.length) {
        const shape = badge.append('text').attr('class','input-reference-shape').attr('x',10).attr('y',27+port.lines.length*15);
        port.shapeLines.forEach((line,i)=>shape.append('tspan').attr('x',10).attr('dy',i?13:0).text(line));
      }
      badge.append('title').text(port.references.flatMap(ref=>ref.edges.map(e=>
        `${nodeTitle(e.from)} ${byId.get(e.from).shape} → ${nodeTitle(e.to)}${e.label?' / '+e.label:''}`)).join('\n')+
        '\nReferences preserve the original dependency. No extra tensor, parameter or concatenation.');
      const invoke = event => {
        event.preventDefault(); event.stopPropagation();
        setPanel('inspector',true,false);
        if (port.summary) select(item.id);
        else select(port.source,true);
      };
      badge.on('click',invoke).on('keydown',event=>{if(event.key==='Enter'||event.key===' ')invoke(event);});
      badge.on('pointerenter',()=>d3.selectAll('.input-reference').classed('reference-highlight',d=>
        d.references.some(a=>port.references.some(b=>a.source===b.source))))
        .on('pointerleave',()=>d3.selectAll('.input-reference').classed('reference-highlight',false));
    }
  }
  function nodeTitle(id) { return byId.get(id).title; }
  function render(focusId, shouldFit = false, anchor = null, keyboardFocus = null) {
    try {
      clearEdgeTrace();
      inputReferences = $('reference-wires').checked ? new Map() : referencePorts.collect(graph,model.edges,visibleNodes().map(n=>n.id));
      const placed = layout(roots(), model.edges);
      placed.references = placed.nodes.flatMap(referencePorts.geometry);
      placed.referenceObstacles = placed.references.map(({x,y,width,height})=>({x,y,width,height}));
      scene = window.ModelAtlasEdgeRouting.project(placed, graph,
        {edgeStyle: model.view?.edgeStyle, edgeCornerRadius: model.view?.edgeCornerRadius});
      const ms = duration();
      const bg = backgrounds.selectAll('g').data(scene.nodes.filter(n => n.open), d => d.id);
      bg.exit().remove();
      const allBg = bg.enter().append('g').attr('class', 'graph-node expanded').style('pointer-events', 'none').append('rect')
        .attr('class', 'node-body').attr('rx', 12).select(function() { return this.parentNode; }).merge(bg);
      allBg.attr('aria-hidden', 'true').attr('data-id', d => d.id).attr('data-kind', d => d.node.kind).attr('data-semantic', d => d.node.semanticRole || null).classed('selected', d => d.id === selected).transition().duration(ms)
        .attr('transform', d => `translate(${d.x},${d.y})`);
      allBg.select('rect').transition().duration(ms).attr('width', d => d.width).attr('height', d => d.height);
      allBg.order();

      const path = d3.line().x(p => p.x).y(p => p.y).curve(d3.curveBasis);
      const edge = d3.select('#connections').selectAll('g').data(scene.paths, d => d.id);
      edge.exit().remove();
      const entering = edge.enter().append('g').attr('class', 'edge-connection');
      entering.append('path').attr('class', 'edge-halo').attr('fill', 'none').style('fill', 'none')
        .attr('stroke', '#f8f9f3').attr('stroke-width', 5).attr('vector-effect', 'non-scaling-stroke');
      entering.append('path').attr('class', 'flow-edge').attr('fill', 'none').style('fill', 'none')
        .attr('stroke-width', 1.55).attr('vector-effect', 'non-scaling-stroke');
      entering.append('text').attr('class', 'flow-label').attr('text-anchor', 'middle');
      entering.append('title');
      const joined = entering.merge(edge);
      joined.classed('quiet-labels', model.view?.edgeLabels === 'focus').each(function(d) {
        const kind = edgeRole(d);
        d3.select(this).attr('data-semantic', semanticLabels[kind] ? kind : null);
        d3.select(this).style('--edge-color', edgeColors[kind][0]).style('--edge-strong', edgeColors[kind][1]);
        d3.select(this).select('.flow-edge').attr('stroke', edgeColors[kind][0]);
      });
      joined.select('.edge-halo').attr('stroke-linejoin', 'round').attr('stroke-linecap', 'round')
        .transition().duration(ms).attr('d', d => d.curve || path(d.points));
      joined.select('.flow-edge').attr('class', d => `flow-edge${d.loss ? ' supervision' : ''}`)
        .attr('data-edge-style', d => d.edgeStyle).attr('data-edge-corner-radius', d => d.cornerRadius ?? 0)
        .attr('stroke-linejoin', 'round').attr('stroke-linecap', 'round')
        .attr('marker-end', d => `url(#edge-arrow-${edgeRole(d)})`)
        .attr('data-from', d => d.from).attr('data-to', d => d.to)
        .attr('data-from-side', d => d.fromSide).attr('data-to-side', d => d.toSide)
        .transition().duration(ms).attr('d', d => d.curve || path(d.points))
        .on('end', function() {
          const length = this.getTotalLength(), middle = this.getPointAtLength(length * .48);
          d3.select(this.parentNode).select('.flow-label').attr('x', middle.x + 8)
            .attr('y', middle.y - 8).attr('text-anchor', 'start');
        });
      joined.on('pointerenter', function(event, d) {
        d3.select('#connections').classed('tracing', true);
        d3.select(this).classed('hovered', true).raise();
        d3.selectAll('#nodes > .graph-node').classed('edge-endpoint', node => node.id === d.from || node.id === d.to);
      }).on('pointerleave', function() {
        clearEdgeTrace();
      });
      joined.select('title').text(d => d.originals.map(e => `${byId.get(e.from).title} → ${byId.get(e.to).title}${e.label ? ' / ' + e.label : ''}`).join('\n'));
      joined.select('text').text(d => d.concat ? '' : d.originals.length > 1 ? `${d.originals.length} connections` : d.originals[0].label || '')
        .attr('x', d => d.points[Math.floor(d.points.length / 2)].x)
        .attr('y', d => d.points[Math.floor(d.points.length / 2)].y - 7);
      if (mathematicalLabels) joined.select('text').each(function() { window.ModelAtlasMathText.set(this, this.textContent); });

      const nodes = d3.select('#nodes').selectAll('g.graph-node').data(scene.nodes, d => d.id);
      nodes.exit().transition().duration(ms / 2).attr('opacity', 0).remove();
      const created = nodes.enter().append('g').attr('class', 'graph-node').attr('opacity', 0)
        .attr('transform', d => `translate(${d.x},${d.y + 12})`);
      const all = created.merge(nodes).attr('data-id', d => d.id).attr('data-kind', d => d.node.kind)
        .attr('data-semantic', d => d.node.semanticRole || null)
        .attr('role', 'button').attr('tabindex', 0)
        .attr('aria-label', d => d.node.title + (canExpand(d.node) ? detailOpen(d.node) ? ', click title to collapse one level' : ', click to expand next level' : ', view details'))
        .attr('aria-expanded', d => canExpand(d.node) ? String(detailOpen(d.node)) : null)
        .attr('data-structure-open', d => String(d.open))
        .attr('data-computation-open', d => String(d.computation))
        .attr('data-inline-recurrent', d => String(d.inlineRecurrent))
        .attr('data-recurrent-band-open', d => d.inlineRecurrent ? String(d.recurrentExpanded) : null)
        .classed('expanded', d => d.open).classed('feature-card', d => !!d.node.feature && !d.open).classed('ordered-feature', d => d.ordered && !d.open);
      all.each(function(item) {
        const key = [item.width, item.height, item.open, item.ordered, item.computation, item.computationY, item.recurrentExpanded, item.recurrentBanks.join(','), $('dimensions').checked,
          item.referencePlan ? `${item.x},${item.y}:` + item.referencePlan.entries.map(e=>e.references.map(r=>r.source).join(',')).join('|') : ''].join('|');
        if (this.__atlasDrawKey !== key) {
          drawNode(d3.select(this), item);
          if (item.open && model.view?.edgeStyle === 'orthogonal') {
            d3.select(this).selectAll('.node-header > text').attr('paint-order', 'stroke')
              .attr('stroke', '#f8f9f3').attr('stroke-width', 3).attr('stroke-linejoin', 'round');
          }
          this.__atlasDrawKey = key;
        }
      });
      all.on('click', (event, d) => { event.stopPropagation(); if (d.open || d.computation) select(d.id); else toggle(d.id); })
        .on('keydown', (event, d) => {
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); toggle(d.id); }
        });
      all.transition().duration(ms).attr('opacity', 1).attr('transform', d => `translate(${d.x},${d.y})`);
      all.order();
      if (!ms) d3.timerFlush();
      updateTree(); updateSelection(); drawMinimap();
      $('expand-level').disabled = !visibleNodes().some(n => canExpand(n) && !detailOpen(n) || n.recurrentCell && collapsedRecurrent.has(n.id) ||
        banksOf(n).some(bank => !expandedRecurrentBanks.has(bankKey(n.id, bank.id))));
      $('collapse-all').disabled = expanded.size === 0 && computations.size === 0 &&
        !visibleNodes().some(n => n.recurrentCell && !collapsedRecurrent.has(n.id) || openBanks(n).length);
      $('view-caption').textContent = model.view?.flowHint || `↑ Bottom to top / ${scene.nodes.length} modules / ${computations.size ? `${computations.size} details open · ` : ''}${scene.references.length ? 'Named inputs refer to the same source · ' : ''}Blocks are illustrative`;
      if (keyboardFocus) {
        const button = [...document.querySelectorAll('#nodes > g')]
          .find(el => el.dataset.id === keyboardFocus);
        button?.focus({preventScroll: true});
      }
      if (anchor && initialized) {
        const target = scene.nodes.find(node => node.id === anchor.target);
        if (target) {
          const offset = anchor.local || {x: anchor.edge === 'icon' ? target.width - 29 : 19, y: 45};
          const x = anchor.screen[0] - (target.x + offset.x) * currentTransform.k;
          const y = anchor.screen[1] - (target.y + offset.y) * currentTransform.k;
          moveCamera(d3.zoomIdentity.translate(x, y).scale(currentTransform.k));
        }
      } else if (!initialized || shouldFit) fit(); else if (focusId) focus(focusId);
      initialized = true;
    } catch (error) {
      console.error(error);
      $('error').hidden = false;
      $('error').textContent = 'Cannot render the model: ' + error.message;
    }
  }
  function visibleViewport() {
    const width = $('canvas').clientWidth, height = $('canvas').clientHeight;
    const reserve = width >= 760;
    const left = reserve && !$('outline').hidden ? $('outline').offsetWidth : 0;
    const right = reserve && !$('inspector').hidden ? $('inspector').offsetWidth : 0;
    return {x: left, y: 0, width: width - left - right, height};
  }
  function transformTo(bounds, cap = 1.3) {
    const frame = visibleViewport();
    const scale = Math.max(.001, Math.min(cap, (frame.width - 64) / bounds.width, (frame.height - 94) / bounds.height));
    const x = frame.x + frame.width / 2 - (bounds.x + bounds.width / 2) * scale;
    const y = 26 + (frame.height - 94) / 2 - (bounds.y + bounds.height / 2) * scale;
    moveCamera(d3.zoomIdentity.translate(x, y).scale(scale));
  }
  function fit() { if (scene) transformTo({x: 0, y: 0, width: scene.width, height: scene.height}); }
  function focus(id) {
    if (parameters.has(id)) {
      const users = scene.nodes.filter(node => node.parameterRefs.includes(id)).map(referencePorts.bounds);
      if (users.length) {
        const x = Math.min(...users.map(node => node.x)), y = Math.min(...users.map(node => node.y));
        transformTo({x, y, width: Math.max(...users.map(node => node.x + node.width)) - x,
          height: Math.max(...users.map(node => node.y + node.height)) - y});
      }
      return;
    }
    if (byId.get(id)?.presentation === 'collection') {
      const items = scene.nodes.filter(node => descendants.get(id).has(node.id)).map(referencePorts.bounds);
      if (!items.length) return;
      const x = Math.min(...items.map(node => node.x)), y = Math.min(...items.map(node => node.y));
      transformTo({x, y, width: Math.max(...items.map(node => node.x + node.width)) - x,
        height: Math.max(...items.map(node => node.y + node.height)) - y});
      return;
    }
    const node = scene.nodes.find(n => n.id === id);
    if (!node) return;
    transformTo(referencePorts.bounds(node));
  }
  function drawMinimap() {
    const mini = d3.select('#minimap').attr('viewBox', `-14 -14 ${scene.width + 28} ${scene.height + 28}`);
    mini.selectAll('*').remove();
    mini.selectAll('rect.node').data(scene.nodes).join('rect').attr('class', 'node')
      .attr('x', d => d.x).attr('y', d => d.y).attr('width', d => d.width).attr('height', d => d.height)
      .attr('rx', 8).attr('fill', d => d.open ? '#eef2e7' : d.id === selected ? '#4f8764' : '#b1c6ae');
    mini.append('rect').attr('id', 'mini-viewport').attr('fill', '#53856a0b').attr('stroke', '#548569').attr('stroke-width', 2)
      .attr('vector-effect', 'non-scaling-stroke');
    updateMinimapViewport();
  }
  function updateMinimapViewport() {
    if (!scene) return;
    const frame = visibleViewport();
    const a = currentTransform.invert([frame.x, frame.y]);
    d3.select('#mini-viewport').attr('x', a[0]).attr('y', a[1])
      .attr('width', frame.width / currentTransform.k).attr('height', frame.height / currentTransform.k);
  }
  function toggle(id, edge = 'title') {
    const node = byId.get(id);
    if (!canExpand(node)) { select(id); return; }
    const anchor = captureAnchor(id, edge);
    const closing = detailOpen(node);
    if (closing) {
      // Collapse the deepest visible layer in this subtree, not other branches.
      const layers = visibleNodes().filter(n => descendants.get(id).has(n.id) && detailOpen(n));
      const depth = Math.max(...layers.map(n => lineage(n.id).length));
      layers.filter(n => lineage(n.id).length === depth).forEach(n => {
        expanded.delete(n.id); computations.delete(n.id);
      });
    } else if (node.children.length) expanded.add(id);
    else computations.add(id);
    selected = id;
    render(null, false, anchor, id);
    announce(node.title + (closing ? ': deepest level collapsed; other branches preserved' : ': next level expanded; other branches preserved'));
  }
  function toggleRecurrentBand(id, bankId) {
    const item = scene.nodes.find(node => node.id === id && node.inlineRecurrent);
    if (!item) return;
    const result = recurrentGlyph.plan(item.node, {width: item.width - 36, expanded: item.recurrentExpanded, openBanks: item.recurrentBanks});
    const band = bankId ? result.banks.find(bank => bank.id === bankId).band : result.band;
    const local = {x: 18 + band.x + 18, y: item.computationY + band.y + 27};
    const anchor = {target: id, local, screen: currentTransform.apply([item.x + local.x, item.y + local.y])};
    if (bankId) {
      const key = bankKey(id, bankId);
      if (expandedRecurrentBanks.has(key)) expandedRecurrentBanks.delete(key); else expandedRecurrentBanks.add(key);
    } else if (item.recurrentExpanded) collapsedRecurrent.add(id); else collapsedRecurrent.delete(id);
    selected = id;
    render(null, false, anchor);
    [...document.querySelectorAll('.recurrent-band-toggle')].find(control => control.dataset.owner === id && (!bankId || control.dataset.bank === bankId))?.focus({preventScroll: true});
    announce('Shared parameter calculation toggled; other directions, layers and details preserved');
  }
  function select(id, reveal = false) {
    if (!byId.has(id)) return;
    selected = id;
    if (parameters.has(id)) {
      updateSelection(); updateTree(); setPanel('inspector', true, false);
      announce('Parameter definition: ' + byId.get(id).title); return;
    }
    if (reveal) {
      if (model.training.some(n => descendants.get(n.id).has(id))) $('training').checked = true;
      lineage(id).slice(0, -1).forEach(n => { if (n.presentation !== 'collection') expanded.add(n.id); });
      render(id);
    } else { updateSelection(); updateTree(); }
    announce(byId.get(id).title);
  }
  function updateSelection() {
    const item = byId.get(selected), chain = lineage(selected);
    if (!item) return;
    d3.selectAll('.graph-node').classed('selected', d => d.id === selected);
    d3.selectAll('#nodes > .graph-node').classed('parameter-user', d => d.parameterRefs.includes(selected));
    d3.selectAll('.parameter-reference').classed('reference-selected', function() { return this.dataset.parameter === selected; });
    d3.selectAll('.input-reference').classed('reference-selected',d=>d.references.some(ref=>ref.source===selected));
    d3.selectAll('#nodes > .graph-node').attr('aria-pressed', d => String(d.id === selected));
    d3.selectAll('.flow-edge').classed('active', d => d.from === selected || d.to === selected || d.originals.some(edge => edge.from === selected || edge.to === selected));
    d3.selectAll('.edge-connection').classed('selected-edge', d => d.from === selected || d.to === selected ||
      d.originals.some(edge => edge.from === selected || edge.to === selected));
    $('detail-tag').textContent = item.presentation === 'collection' ? 'Outline collection / No tensor operation' :
      item.semanticRole ? semanticLabels[item.semanticRole] + (item.parameterType ? ' / ' + item.parameterType : '') : kinds[item.kind];
    $('detail-title').textContent = item.title;
    $('inspector-toggle').title = 'Inspect: ' + item.title;
    $('detail-description').textContent = item.description;
    $('detail-description').hidden = !item.description;
    $('detail-shape').textContent = item.shape;
    $('detail-shape').closest('.shape-box').hidden = !item.shape || item.presentation === 'collection';
    const tensorPanel = $('detail-tensors'); tensorPanel.replaceChildren();
    const tensors = tensorGlyph.specs(item);
    const expression = recurrent(item) ? recurrentGlyph.equation(item) : tensorGlyph.equation(tensors);
    const equation = $('detail-equation'); equation.replaceChildren(); equation.hidden = !expression;
    if (expression) equation.append(el('p', '', recurrent(item) ? 'Shared recurrent state update' : 'Linear source-shape alignment'), el('code', '', expression));
    tensorPanel.hidden = tensors.length === 0;
    tensors.forEach(tensor => {
      const section = el('section', 'tensor-spec'); section.append(el('strong', '', tensor.label), el('code', '', `[${tensor.shape.join(',')}]`));
      if (tensor.axes) section.append(el('p', '', `Rows: ${tensor.axes[0]}; columns: ${tensor.axes[1]}`));
      if (tensor.note) section.append(el('p', '', tensor.note));
      tensorPanel.append(section);
    });
    const facts = $('detail-facts'); facts.replaceChildren();
    facts.hidden = !item.facts?.length;
    (item.facts || []).forEach(([label, value]) => { const row = el('div', 'fact-row'); row.append(el('dt', '', label), el('dd', '', value)); facts.append(row); });
    const uses = $('parameter-uses'); uses.replaceChildren(); uses.hidden = !parameters.has(selected);
    if (parameters.has(selected)) {
      uses.append(el('h3', '', 'Uses of this parameter set'));
      uses.append(el('p', 'source-note', 'References share one definition; they are not separate copies of the weights.'));
      parameterUsers.get(selected).forEach(user => {
        const button = el('button', 'parameter-use', lineage(user.id).slice(1).map(node => node.title).join(' / ') || user.title);
        button.dataset.consumer = user.id;
        button.onclick = () => { setPanel('inspector', false, false); select(user.id, true); };
        uses.append(button);
      });
    }
    const references = $('input-reference-details'); references.replaceChildren();
    const members = descendants.get(selected);
    const incomingRefs = referenceEdges.filter(e=>members.has(e.to)&&!members.has(e.from));
    const outgoingRefs = referenceEdges.filter(e=>members.has(e.from)&&!members.has(e.to));
    references.hidden = !incomingRefs.length && !outgoingRefs.length;
    if (!references.hidden) {
      references.append(el('h3','','Named input references'));
      references.append(el('p','source-note','Same source tensor, shown at its use sites. These labels add no operations, weights or concatenation.'));
      for (const [label,records,endpoint] of [['Input sources',incomingRefs,'from'],['Consumers',outgoingRefs,'to']]) {
        if (!records.length) continue;
        references.append(el('h4','',label));
        const ids = [...new Set(records.map(e=>e[endpoint]))];
        for (const id of ids) {
          const button = el('button','reference-location',`${nodeTitle(id)} ${byId.get(id).shape}`);
          button.dataset.nodeId=id;
          button.title=lineage(id).map(n=>n.title).join(' / ');
          button.append(el('code','reference-node-id',id));
          button.onclick=()=>{setPanel('inspector',false,false);select(id,true);};
          references.append(button);
        }
      }
      if (!parameters.has(selected)) {
        const locate = el('button','reference-location','Locate selected node on the graph');
        locate.onclick=()=>{setPanel('inspector',false,false);select(selected,true);};
        references.append(locate);
      }
    }
    const orderPanel = $('concat-order'); orderPanel.replaceChildren();
    const tensor = item.tensorLayout || (item.layout?.type === 'concat' ? byId.get(item.layout.output).tensorLayout : null);
    orderPanel.hidden = !tensor;
    if (tensor) {
      orderPanel.append(el('h3', '', 'Concatenation order · Left → Right'));
      tensor.segments.forEach((segment, index) => {
        const button = el('button', 'concat-row');
        button.append(el('b', '', String(index + 1).padStart(2, '0')), el('span', '', byId.get(segment.source).title), el('code', '', `${segment.end - segment.begin} dim`));
        button.onclick = () => select(segment.source, true);
        orderPanel.append(button);
      });
    }
    $('detail-analogy').textContent = item.analogy;
    $('detail-context').hidden = !item.analogy;
    $('detail-caution').textContent = item.caution;
    $('detail-caution').hidden = !item.caution;
    $('depth-label').textContent = 'L' + (chain.length - 1);
    $('selected-position').textContent = chain.length > 1 ? `DEPTH ${chain.length}` : 'OVERVIEW';
    $('copy-source').disabled = !item.sources?.length;
    $('copy-source').textContent = 'Copy source paths';
    $('detail-sources').replaceChildren();
    (item.sources || []).forEach(source => {
      const link = el('a', 'source-link', source.p);
      link.href = '../' + source.p + '#' + source.lines;
      link.append(el('span', '', source.lines.replaceAll('L', '')));
      $('detail-sources').append(link);
    });
    $('breadcrumbs').replaceChildren();
    const home = el('button', '', 'Overview'); home.onclick = fit;
    $('breadcrumbs').append(home);
    chain.forEach(node => {
      const button = el('button', '', node.title);
      button.onclick = () => select(node.id, true);
      if (node.id === selected) button.setAttribute('aria-current', 'location');
      $('breadcrumbs').append(el('span', 'sep', '/'), button);
    });
    if (scene) drawMinimap();
  }
  function updateTree() {
    const activeKey = document.activeElement?.dataset.treeFocus;
    const tree = $('tree'); tree.replaceChildren();
    const query = $('search').value.trim();
    $('clear-search').hidden = !query;
    searchMatches = searchIndex.search(query);
    const matching = new Set(searchMatches.map(hit => hit.id));
    d3.selectAll('.graph-node').classed('search-match', d => matching.has(d.id));
    $('search-summary').hidden = !query;
    $('search-summary').textContent = `${searchMatches.length} ${searchMatches.length === 1 ? 'match' : 'matches'} · Includes collapsed modules`;
    if (query) {
      function highlight(parent, text) {
        window.ModelAtlasSearch.segments(text, query).forEach(part => parent.append(part.match ? el('mark', '', part.text) : document.createTextNode(part.text)));
      }
      searchMatches.forEach((hit, position) => {
        const {node, breadcrumb, evidence} = hit;
        const button = el('button', 'search-result' + (node.id === selected ? ' selected' : ''));
        button.dataset.nodeId = node.id;
        button.dataset.treeFocus = node.id + ':search';
        const title = el('strong', 'search-title'); highlight(title, node.title); button.append(title);
        const path = el('small', 'search-path'); highlight(path, breadcrumb || 'Overview'); button.append(path);
        if (evidence) {
          const spec = el('small', 'search-evidence');
          spec.append(document.createTextNode(evidence.label + ': '));
          highlight(spec, window.ModelAtlasSearch.excerpt(evidence.text, query));
          button.append(spec);
        }
        button.onclick = () => openSearchResult(node.id);
        button.onkeydown = event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            const next = position + (event.key === 'ArrowDown' ? 1 : -1);
            if (next < 0) $('search').focus();
            else tree.querySelectorAll('.search-result')[Math.min(next, searchMatches.length - 1)]?.focus();
          }
        };
        tree.append(button);
      });
      if (!searchMatches.length) tree.append(el('p', 'no-results', 'No matches. Try a feature name, module, shape, or source filename. Combine keywords to narrow the results.'));
      if (activeKey) [...tree.querySelectorAll('button')].find(button => button.dataset.treeFocus === activeKey)?.focus({preventScroll: true});
      return;
    }
    function row(node, depth) {
      const div = el('div', 'tree-row' + (selected === node.id ? ' selected' : '') + (!depth ? ' tree-root' : ''));
      div.style.setProperty('--depth', depth);
      if (canExpand(node)) {
        const button = el('button', 'tree-toggle', detailOpen(node) ? '−' : '+');
        button.setAttribute('aria-label', (detailOpen(node) ? 'Collapse one level: ' : 'Expand next level: ') + node.title);
        button.setAttribute('aria-expanded', String(detailOpen(node)));
        button.dataset.treeFocus = node.id + ':toggle';
        button.onclick = () => { select(node.id); toggle(node.id); };
        div.append(button);
      } else div.append(el('span', 'tree-toggle', '·'));
      const name = el('button', 'tree-label', node.title);
      name.dataset.treeFocus = node.id + ':label';
      if (selected === node.id) name.setAttribute('aria-current', 'true');
      name.onclick = () => { closeOutline(false); select(node.id); focus(node.id); };
      div.append(name); tree.append(div);
      if (expanded.has(node.id) || node.presentation === 'collection') node.children.forEach(child => row(child, depth + 1));
    }
    roots().forEach(node => row(node, 0));
    if (parameters.size) {
      tree.append(el('h3', 'parameter-library-title', 'Parameter definitions'));
      parameters.forEach(node => row(node, 0));
    }
    if (activeKey) [...tree.querySelectorAll('button')].find(b => b.dataset.treeFocus === activeKey)?.focus({preventScroll: true});
  }
  function openSearchResult(id) {
    closeOutline(false); select(id, true);
    [...document.querySelectorAll('#nodes > g')].find(node => node.dataset.id === id)?.focus({preventScroll: true});
  }
  function exportSVG() {
    const motion = $('motion').checked;
    $('motion').checked = false;
    render(); d3.timerFlush();
    $('motion').checked = motion;
    const clone = $('graph').cloneNode(true);
    const live = [$('graph'), ...$('graph').querySelectorAll('*')];
    const copied = [clone, ...clone.querySelectorAll('*')];
    const props = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin',
      'vector-effect', 'opacity', 'font-family', 'font-size', 'font-weight', 'letter-spacing', 'paint-order'];
    copied.forEach((element, index) => {
      const computed = getComputedStyle(live[index]);
      props.forEach(key => element.style.setProperty(key, computed.getPropertyValue(key)));
      element.style.animation = 'none'; element.removeAttribute('tabindex');
    });
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', scene.width + 40); clone.setAttribute('height', scene.height + 40);
    clone.setAttribute('viewBox', `0 0 ${scene.width + 40} ${scene.height + 40}`);
    clone.querySelector('#camera').setAttribute('transform', 'translate(20,20)');
    // Use final positions even if the export is clicked during a transition.
    clone.querySelectorAll('[data-id]').forEach(group => {
      const item = scene.nodes.find(n => n.id === group.dataset.id);
      if (item) { group.setAttribute('transform', `translate(${item.x},${item.y})`); group.setAttribute('opacity', '1'); }
    });
    const blob = new Blob([new XMLSerializer().serializeToString(clone)], {type: 'image/svg+xml;charset=utf-8'});
    const url = URL.createObjectURL(blob), link = el('a');
    link.href = url; link.download = model.repo + '-architecture.svg'; document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    announce('Exported the complete SVG with current disclosure states');
  }
  $('expand-level').onclick = () => {
    const targets = visibleNodes().filter(n => canExpand(n) && !detailOpen(n));
    targets.forEach(n => { if (n.children.length) expanded.add(n.id); else computations.add(n.id); });
    visibleNodes().filter(n => n.recurrentCell).forEach(n => collapsedRecurrent.delete(n.id));
    visibleNodes().forEach(node => banksOf(node).forEach(bank => expandedRecurrentBanks.add(bankKey(node.id, bank.id))));
    render(null, true); announce('Expanded the next detail level; existing states preserved');
  };
  $('collapse-all').onclick = () => {
    expanded.clear(); computations.clear();
    expandedRecurrentBanks.clear();
    [...byId.values()].filter(n => n.recurrentCell).forEach(n => collapsedRecurrent.add(n.id));
    selected = lineage(selected)[0].id; render(null, true); announce('Returned to overview');
  };
  const concatScope = [...byId.values()].find(node => node.layout?.type === 'concat');
  $('concat-overview').hidden = !concatScope;
  $('concat-overview').onclick = () => {
    if (!concatScope) return;
    expanded.add(concatScope.id); select(concatScope.id, true);
    focus(concatScope.id); announce('Full concatenation shown. Pan, zoom, or click a segment to locate its feature.');
  };
  function updatePanelBounds() {
    const narrow = $('canvas').clientWidth < 760;
    const left = !narrow && !$('outline').hidden ? $('outline').offsetWidth : 0;
    const right = !narrow && !$('inspector').hidden ? $('inspector').offsetWidth : 0;
    $('canvas').style.setProperty('--left-panel', left + 'px');
    $('canvas').style.setProperty('--right-panel', right + 'px');
    $('graph').closest('.canvas-panel').inert = narrow && (!$('outline').hidden || !$('inspector').hidden);
    positionViewMenu();
  }
  function positionViewMenu() {
    const menu = $('view-menu');
    if (!menu.open) return;
    const panel = menu.querySelector('.view-options'), box = menu.getBoundingClientRect();
    const left = Math.max(8, Math.min(box.right - panel.offsetWidth, innerWidth - panel.offsetWidth - 8));
    panel.style.left = left - box.left + 'px';
    panel.style.right = 'auto';
  }
  function setPanel(name, open, reframe = true) {
    const other = name === 'outline' ? 'inspector' : 'outline';
    if (open) {
      $(other).hidden = true; $(other).classList.remove('is-open');
      $(other + '-toggle').setAttribute('aria-expanded', 'false');
      $('view-menu').open = false;
    }
    $(name).hidden = !open; $(name).classList.toggle('is-open', open);
    $(name + '-toggle').setAttribute('aria-expanded', String(open));
    updatePanelBounds();
    if (reframe && initialized) {
      const inline = scene.nodes.find(node => node.id === selected && node.inlineRecurrent);
      if (name === 'inspector' && open && inline) {
        // Keep the inline matrix diagram readable when the drawer takes canvas width.
        const frame = visibleViewport(), scale = currentTransform.k;
        const x = frame.x + frame.width / 2 - (inline.x + inline.width / 2) * scale;
        moveCamera(d3.zoomIdentity.translate(x, currentTransform.y).scale(scale));
      } else if (name === 'inspector') focus(selected);
      else fit();
    }
  }
  function closeOutline(reframe = true) {
    setPanel('outline', false, reframe);
  }
  $('outline-toggle').onclick = () => {
    const open = $('outline').hidden; setPanel('outline', open);
    if (open) $('search').focus();
  };
  $('close-outline').onclick = () => { closeOutline(); $('outline-toggle').focus(); };
  $('inspector-toggle').onclick = () => {
    const open = $('inspector').hidden; setPanel('inspector', open);
    if (open) $('close-inspector').focus();
  };
  $('close-inspector').onclick = () => { setPanel('inspector', false); $('inspector-toggle').focus(); };
  $('show-minimap').onchange = () => { $('minimap').hidden = !$('show-minimap').checked; };
  $('about-toggle').onclick = () => { $('view-menu').open = false; $('about').showModal(); };
  $('close-about').onclick = () => $('about').close();
  $('about').addEventListener('click', event => { if (event.target === $('about')) {
    const box = $('about').getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) $('about').close();
  } });
  $('about').addEventListener('close', () => $('about-toggle').focus());
  document.addEventListener('click', event => { if (!$('view-menu').contains(event.target)) $('view-menu').open = false; }, {signal: listeners.signal});
  $('view-menu').addEventListener('toggle', positionViewMenu);
  $('dimensions').onchange = () => render(null, true);
  $('training').onchange = () => {
    if (!$('training').checked) {
      if (model.training.some(n => descendants.get(n.id).has(selected))) selected = model.groups[0].id;
      computations.forEach(id => { if (model.training.some(n => descendants.get(n.id).has(id))) computations.delete(id); });
    }
    render(null, true);
  };
  $('reference-mode-option').hidden = !referenceEdges.length;
  $('reference-wires').onchange = () => render(null,true);
  function motionPreference() {
    if (reduced.matches) $('motion').checked = false;
  }
  $('motion').onchange = motionPreference;
  reduced.addEventListener('change', motionPreference, {signal: listeners.signal});
  $('search').oninput = updateTree;
  $('search').onkeydown = event => {
    if (!searchMatches.length || event.isComposing) return;
    if (event.key === 'Enter') { event.preventDefault(); openSearchResult(searchMatches[0].id); }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const buttons = $('tree').querySelectorAll('.search-result');
      buttons[event.key === 'ArrowDown' ? 0 : buttons.length - 1]?.focus();
    }
  };
  $('clear-search').onclick = () => { $('search').value = ''; updateTree(); $('search').focus(); };
  $('fit').onclick = fit;
  $('focus-selected').onclick = () => focus(selected);
  $('zoom-in').onclick = () => svg.transition().duration(duration()).call(zoom.scaleBy, 1.25);
  $('zoom-out').onclick = () => svg.transition().duration(duration()).call(zoom.scaleBy, .8);
  $('export-svg').onclick = exportSVG;
  $('copy-source').onclick = async () => {
    const text = (byId.get(selected).sources || []).map(s => `${s.p}:${s.lines.replace(/^L/, '').replace(/-L.*/, '')}`).join('\n');
    try { await navigator.clipboard.writeText(text); $('copy-source').textContent = 'Copied'; announce('Source paths copied'); }
    catch { window.prompt('Copy source paths into your IDE:', text); }
  };
  svg.on('keydown.viewport', event => {
    if (event.target !== $('graph')) return;
    if (event.key === '0') { event.preventDefault(); fit(); }
    if (event.key === '+' || event.key === '=') { event.preventDefault(); $('zoom-in').click(); }
    if (event.key === '-') { event.preventDefault(); $('zoom-out').click(); }
    if (event.key.startsWith('Arrow')) {
      event.preventDefault(); const dx = event.key === 'ArrowLeft' ? 55 : event.key === 'ArrowRight' ? -55 : 0;
      const dy = event.key === 'ArrowUp' ? 55 : event.key === 'ArrowDown' ? -55 : 0;
      svg.call(zoom.translateBy, dx / currentTransform.k, dy / currentTransform.k);
    }
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      $('view-menu').open = false;
      if (!$('about').open) {
        const activePanel = !$('outline').hidden ? 'outline' : !$('inspector').hidden ? 'inspector' : null;
        if (activePanel) { setPanel(activePanel, false); $(activePanel + '-toggle').focus(); }
      }
    }
    if (event.key === '/' && !event.ctrlKey && !event.metaKey && !/INPUT|TEXTAREA|SELECT/.test(event.target.tagName) && !event.target.isContentEditable && !$('about').open) {
      event.preventDefault(); setPanel('outline', true); $('search').focus();
    }
  }, {signal: listeners.signal});
  let lastSize = [$('canvas').clientWidth, $('canvas').clientHeight].join(',');
  const resizeObserver = new ResizeObserver(() => {
    const size = [$('canvas').clientWidth, $('canvas').clientHeight].join(',');
    if (size !== lastSize && initialized) { lastSize = size; updatePanelBounds(); render(null, true); }
  });
  resizeObserver.observe($('canvas'));
  document.title = model.label + ' · ML Visualization';
  $('repo-name').textContent = model.repo + ' / ARCHITECTURE EXPLORER';
  $('page-title').textContent = model.label + ' architecture';
  $('subtitle').textContent = model.subtitle;
  $('outline-count').textContent = byId.size;
  model.metrics.forEach(([value, label]) => { const metric = el('div', 'metric'); metric.append(el('strong', '', value), el('span', '', label)); $('metrics').append(metric); });
  $('model-note').textContent = model.note;
  $('model-boundary').textContent = 'Scope (not a deployment status): ' + model.boundary;
  $('training').disabled = model.training.length === 0;
  if ([...byId.values()].some(node => node.semanticRole)) {
    const legend = $('semantic-legend'); legend.hidden = false;
    for (const [role, label] of Object.entries(semanticLabels)) {
      if (![...byId.values()].some(node => node.semanticRole === role ||
        (role === 'state' || role === 'input') && recurrent(node))) continue;
      const entry = el('span', '', label), swatch = el('i');
      swatch.style.background = edgeColors[role][0]; entry.prepend(swatch); legend.append(entry);
    }
    $('about-legend').replaceChildren(legend.cloneNode(true));
    $('about-legend').firstChild.removeAttribute('id');
  }
  motionPreference(); render(null, true);
  $('minimap').hidden = !$('show-minimap').checked;
  if (options.state?.transform && options.state.viewport?.width === $('canvas').clientWidth &&
      options.state.viewport?.height === $('canvas').clientHeight) {
    const {x, y, k} = options.state.transform;
    svg.interrupt().call(zoom.transform, d3.zoomIdentity.translate(x, y).scale(k));
  }
  return {
    snapshot: () => ({expanded: [...expanded], computations: [...computations], collapsedRecurrent: [...collapsedRecurrent], expandedRecurrentBanks: [...expandedRecurrentBanks], selected,
      transform: {x: currentTransform.x, y: currentTransform.y, k: currentTransform.k},
      viewport: {width: $('canvas').clientWidth, height: $('canvas').clientHeight},
      checks: Object.fromEntries(['dimensions', 'training', 'motion', 'show-minimap', 'reference-wires'].map(id => [id, $(id).checked]))}),
    destroy() {
      listeners.abort(); resizeObserver.disconnect();
      svg.interrupt().on('.zoom', null); svg.selectAll('*').interrupt();
    },
  };
}};
