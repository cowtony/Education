/* Paired gradients, with opt-in scalar SGD; the RNN remains a fixed reference. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  window.ModelAtlasNavigation.mount($('model-navigation'), {repo: 'backprop_demo', label: 'Backpropagation'}, window.MODEL_ATLAS_CATALOG,
    {adRoot: new URL('../', document.currentScript.src)});
  const example = window.BACKPROP_EXAMPLE, math = window.ModelAtlasBackpropMath;
  const fixture = window.TINY_NETWORK_EXAMPLE;
  const notation = window.ModelAtlasMathText, trainer = window.ModelAtlasScalarTraining;
  let training = trainer.create(fixture), playTimer = null, playing = false, remaining = 0;
  let markTimer = null;
  const colors = {forward: '#467ca7', gradient: '#b45056', parameter: '#a47b24', saved: '#98a49b'};
  const subscripts = ['₀', '₁', '₂', '₃'];
  const sub = n => subscripts[n] || String(n);
  const number = window.ModelAtlasLessonNumber.compact;
  const times = example.result.steps.map(step => step.time);
  const steps = new Map(example.result.steps.map(step => [step.time, step]));
  let view = location.hash === '#rnn' ? 'rnn' : 'chain', row = 0, column = 0;
  let scene, selected = null, initialized = false;
  const svg = d3.select('#lesson-graph'), defs = svg.append('defs'), camera = svg.append('g');
  for (const [kind, color] of Object.entries(colors)) {
    defs.append('marker').attr('id', 'lesson-arrow-' + kind).attr('viewBox', '0 0 10 10')
      .attr('refX', 9).attr('refY', 5).attr('markerWidth', 7).attr('markerHeight', 7).attr('orient', 'auto')
      .attr('markerUnits', 'userSpaceOnUse').append('path').attr('d', 'M1,1 L9,5 L1,9 Z').attr('fill', color);
  }
  const edgeLayer = camera.append('g').attr('class', 'lesson-connections');
  const nodeLayer = camera.append('g').attr('class', 'lesson-nodes');
  const labelLayer = camera.append('g').attr('class', 'lesson-labels');
  const scalarLayer = camera.append('g').attr('class', 'scalar-flow');
  const zoom = d3.zoom().scaleExtent([.06, 2.5]).on('zoom', event => {
    camera.attr('transform', event.transform); $('lesson-zoom').textContent = Math.round(event.transform.k * 100) + '%';
  });
  svg.call(zoom).on('dblclick.zoom', null);

  function el(tag, text, cls) {
    const node = document.createElement(tag); if (text !== undefined) notation.set(node, text);
    if (cls) node.className = cls; return node;
  }
  function card(id, x, y, title, formula, value, tone, details, width = 245, height = 98) {
    return {id, x, y, width, height, title, formula, value, tone, details};
  }
  function link(from, to, kind = 'forward', fromSide = 'top', toSide = 'bottom', label = '') {
    return {from, to, kind, fromSide, toSide, label};
  }
  const code = text => ['code', text], para = text => ['p', text];
  function rnnScene() {
    const d = example.inputDim, h = example.hiddenDim, o = example.outputDim, k = d + h, t = example.timeSteps;
    const left = 135, right = 510, last = 935, nodes = [], edges = [];
    const readoutDetails = [para('This separate lesson adds a final-readout loss. There are no per-time-step losses.'),
      code('P = h₃ V + a\nL = ½ Σ_batch,output (P − Y)²\ng_P = P − Y\ng_h₃ = g_P Vᵀ'),
      code(`V [${h},${o}]\ng_P [B,${o}]\ng_h₃ [B,${h}]`), para('Readout parameters also receive g_V = h₃ᵀ g_P and g_a = Σ_batch g_P. They are separate from the shared recurrent W and b.')];
    nodes.push(card('readout-loss', left, 65, 'Final readout + loss', 'P = h₃ V + a', 'L = ' + number(example.result.loss), 'output', readoutDetails, 265));
    nodes.push(card('readout-back', right, 65, 'Readout backward', 'g_h₃ = (P − Y) Vᵀ', `g_h₃ [B,${h}]`, 'gradient', readoutDetails, 305));
    edges.push(link('readout-loss', 'readout-back', 'saved', 'right', 'left', 'saved readout'));
    for (const [index, time] of times.entries()) {
      const y = 235 + index * 170, symbol = sub(time), previous = sub(time - 1), step = steps.get(time);
      const shape = `C${symbol} [B,${k}] · h${symbol} [B,${h}]`;
      const details = [code(`C${symbol} = [x${symbol} | h${previous}]\nz${symbol} = C${symbol} W + b\nh${symbol} = tanh(z${symbol})`),
        code(shape), para('Every time step reads the same W and b. No optimizer update happens between these uses.')];
      nodes.push(card('cell-' + time, left, y, 'RNN cell · t = ' + time, `h${symbol} = tanh(C${symbol} W + b)`, `h${symbol} [B,${h}] · Same W, b`, 'state', details, 265));
      nodes.push(card('input-' + time, 0, y + 19, 'x' + symbol, `[B,${d}]`, '', 'input', [
        para(`Time slice ${time} of the declared teaching sequence. Its input gradient is the first ${d} columns of δ${symbol} Wᵀ.`)], 95, 60));
      nodes.push(card('back-' + time, right, y, 'Cell backward · t = ' + time,
        `δ${symbol} = g_h${symbol} ⊙ (1 − h${symbol}²)`, `g_h${previous} = δ${symbol} W_hᵀ`, 'gradient', [
          para('The incoming state gradient already includes all downstream effects. There is no new local loss at this step.'),
          para('δ is the derivative of the loss with respect to z, the value before tanh. ⊙ multiplies matching tensor entries.'),
          code(`δ${symbol} = g_h${symbol} ⊙ (1 − h${symbol}²)\ng_C${symbol} = δ${symbol} Wᵀ\ng_C${symbol} = [g_x${symbol} | g_h${previous}]`),
          code(`δ${symbol} [B,${h}]\nWᵀ [${h},${k}]\ng_C${symbol} [B,${k}]`),
          para('One branch continues down the state chain; another computes this use-site contribution to W and b.')], 305));
      nodes.push(card('contribution-' + time, last, y, 'W contribution · t = ' + time,
        `gW${symbol} = C${symbol}ᵀ δ${symbol}`, `gW${symbol} [${k},${h}]`, 'parameter', contributionDetails(time), 265));
      edges.push(link('input-' + time, 'cell-' + time, 'forward', 'right', 'left'));
      edges.push(link('cell-' + time, 'back-' + time, 'saved', 'right', 'left', 'saved C' + symbol + ', h' + symbol));
      edges.push(link('back-' + time, 'contribution-' + time, 'parameter', 'right', 'left'));
      edges.push(link('cell-' + time, time === t ? 'readout-loss' : 'cell-' + (time + 1)));
      edges.push(link(time === t ? 'readout-back' : 'back-' + (time + 1), 'back-' + time, 'gradient', 'bottom', 'top'));
    }
    nodes.push(card('h0', left, 745, 'Initial state h₀', `Zeros [B,${h}]`, 'Not a trainable parameter', 'state', [
      para('h₀ is fixed to zero in the original demo. It can have a derivative, but the optimizer does not update it.')], 265));
    nodes.push(card('h0-grad', right, 745, 'Initial-state gradient', 'g_h₀ = δ₁ W_hᵀ', `g_h₀ [B,${h}]`, 'gradient', [
      para('The last reverse step computes sensitivity to h₀. This gradient stops here because the source uses a constant zero state.')], 305));
    nodes.push(card('accumulate', last, 745, 'One shared gradient', '∂L/∂W = gW₁ + gW₂ + gW₃', 'Sum the contributions below', 'parameter', [
      para('Think of untied W₁, W₂, W₃ evaluated at the same values. Tying them means W₁ = W₂ = W₃ = W, so the chain rule sums their derivatives.'),
      code('dL/dW = ∂L/∂W₁ + ∂L/∂W₂ + ∂L/∂W₃'),
      para('Add the raw gradients first. Momentum, Adam, gradient clipping, and an optimizer step operate on the accumulated gradient, not on three separately updated copies.'),
      para('Bias works the same way: db = Σ_time Σ_batch δ_t. The sum over batch is required by bias broadcasting.')], 265));
    edges.push(link('h0', 'cell-1'), link('back-1', 'h0-grad', 'gradient', 'bottom', 'top'));
    return {nodes, edges, width: 1235, height: 880, columns: [
      {x: left, label: 'FORWARD · SHARED W ↑'}, {x: right, label: 'STATE GRADIENT ↓'}, {x: last, label: 'PER-USE CONTRIBUTIONS'}]};
  }
  function contributionDetails(time) {
    const symbol = sub(time), step = steps.get(time), chosen = math.entry(example, row, column);
    const products = step.joined.map((sample, index) => `${number(sample[row])} × ${number(step.delta[index][column])}`);
    const paragraphs = [code(`gW${symbol} = C${symbol}ᵀ δ${symbol}\n[${example.inputDim + example.hiddenDim},B] × [B,${example.hiddenDim}]`),
      para(`For the selected W[${row},${column}], sum over the actual ${example.sampleBatch}-sample teaching batch:`),
      code(`gW${symbol}[${row},${column}]\n= ${products.join('\n+ ')}\n= ${number(chosen.contributions.find(item => item.time === time).value)}`),
      para('This is a contribution to one shared W, not a separate weight matrix. Its δ includes the later time steps through the state chain.'),
      code(`gb${symbol} = Σ_batch δ${symbol}\ngb${symbol}[${column}] = ${number(step.gradBias[column])}`),
      para('The bias was broadcast in forward, so its backward contributions sum over batch. The shared bias then also sums these contributions over time.')];
    if (time === 1 && row >= example.inputDim) paragraphs.push(para('This entry belongs to W_h. Its first-use contribution is zero because h₀ is zero. Other uses of the same entry can still contribute.'));
    return paragraphs;
  }

  function port(node, side) {
    if (side === 'top') return {x: node.x + node.width / 2, y: node.y};
    if (side === 'bottom') return {x: node.x + node.width / 2, y: node.y + node.height};
    return {x: side === 'left' ? node.x : node.x + node.width, y: node.y + node.height / 2};
  }
  function fit() {
    const rect = $('lesson-graph').getBoundingClientRect();
    const scale = Math.max(.06, Math.min(1.35, (rect.width - 36) / scene.width, (rect.height - 65) / scene.height));
    svg.call(zoom.transform, d3.zoomIdentity.translate((rect.width - scene.width * scale) / 2, 8 + (rect.height - 65 - scene.height * scale) / 2).scale(scale));
  }
  function select(id) {
    selected = id;
    const node = scene.nodes.find(node => node.id === id);
    nodeLayer.selectAll('.lesson-node').classed('is-selected', node => node.id === id).attr('aria-pressed', node => String(node.id === id));
    document.querySelectorAll('.gradient-term[data-node]').forEach(term => term.classList.toggle('is-selected', term.dataset.node === id));
    if (!node) return;
    if (view === 'chain') window.ModelAtlasScalarFlow.highlight(scalarLayer.node(), id, scene);
    $('local-rule').hidden = false; $('rule-title').textContent = node.title;
    $('rule-content').replaceChildren(...node.details.map(([tag, text]) => el(tag, text)));
    $('lesson-status').textContent = node.title + ': local derivative shown';
  }
  function render(reframe = false) {
    document.body.dataset.lesson = view;
    for (const layer of [edgeLayer, nodeLayer, labelLayer]) layer.style('display', view === 'rnn' ? null : 'none');
    scalarLayer.style('display', view === 'chain' ? null : 'none');
    if (view === 'chain') {
      scene = window.ModelAtlasScalarFlow.plan(training.input);
      window.ModelAtlasScalarFlow.draw(scalarLayer.node(), scene, id => { stopPlaying(); select(id); });
      summary();
      if (selected) {
        if (!$('local-rule').hidden) select(selected);
        else window.ModelAtlasScalarFlow.highlight(scalarLayer.node(), selected, scene);
      }
      if (!initialized || reframe) fit();
      initialized = true; $('lesson-graph').dataset.ready = 'true'; return;
    }
    scene = rnnScene();
    scene.nodes.forEach(node => { node.y *= .6; node.height = node.height < 80 ? 60 : 82; });
    scene.height = scene.height * .6 + 20;
    document.body.dataset.lesson = view;
    const nodes = new Map(scene.nodes.map(node => [node.id, node]));
    const obstacles = scene.nodes.map(node => ({x: node.x, y: node.y, width: node.width, height: node.height}));
    const paths = scene.edges.map(edge => {
      const from = port(nodes.get(edge.from), edge.fromSide), to = port(nodes.get(edge.to), edge.toSide);
      return {...edge, fromPoint: from, toPoint: to,
        curve: ModelAtlasEdgeRouting.smoothPath([from, to], obstacles, edge.fromSide, edge.toSide)};
    });
    edgeLayer.selectAll('*').remove();
    for (const edge of paths) {
      edgeLayer.append('path').attr('class', 'lesson-edge').attr('d', edge.curve).attr('fill', 'none').style('fill', 'none')
        .attr('stroke', colors[edge.kind]).attr('data-kind', edge.kind).attr('data-from', edge.from).attr('data-to', edge.to)
        .attr('data-from-side', edge.fromSide).attr('data-to-side', edge.toSide)
        .attr('marker-end', `url(#lesson-arrow-${edge.kind})`);
      if (edge.label) edgeLayer.append('text').attr('class', 'lesson-edge-label')
        .attr('x', (edge.fromPoint.x + edge.toPoint.x) / 2).attr('y', edge.fromPoint.y - 8).attr('text-anchor', 'middle').text(edge.label);
    }
    const groups = nodeLayer.selectAll('.lesson-node').data(scene.nodes, node => node.id).join('g')
      .attr('class', 'lesson-node').attr('data-id', node => node.id).attr('data-tone', node => node.tone)
      .attr('transform', node => `translate(${node.x},${node.y})`).attr('tabindex', 0).attr('role', 'button')
      .attr('aria-label', node => `${node.title}. ${node.formula}. ${node.value}. Inspect local rule.`)
      .on('click', (event, node) => { event.stopPropagation(); select(node.id); })
      .on('keydown', (event, node) => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); select(node.id); }
      });
    groups.each(function(node) {
      const g = d3.select(this); g.selectAll('*').remove();
      g.append('rect').attr('class', 'lesson-box').attr('width', node.width).attr('height', node.height).attr('rx', 9);
      g.append('rect').attr('class', 'lesson-stripe').attr('x', 0).attr('y', 13).attr('width', 3).attr('height', 24).attr('rx', 1);
      g.append('text').attr('class', 'lesson-title').attr('x', 16).attr('y', 25).text(node.title);
      if (node.width > 100) g.append('text').attr('class', 'lesson-expand').attr('x', node.width - 21).attr('y', 24).text('+');
      notation.set(g.append('text').attr('class', 'lesson-formula').attr('x', 16).attr('y', node.height < 80 ? 46 : 48).node(), node.formula);
      if (node.value) notation.set(g.append('text').attr('class', 'lesson-value').attr('x', 16).attr('y', 68).node(), node.value);
    });
    labelLayer.selectAll('*').remove();
    scene.columns.forEach(label => labelLayer.append('text').attr('class', 'lesson-column').attr('x', label.x).attr('y', 29).text(label.label));
    summary();
    if (selected && !$('local-rule').hidden && nodes.has(selected)) select(selected);
    if (!initialized || reframe) fit();
    initialized = true;
    $('lesson-graph').dataset.ready = 'true';
  }

  function term(label, value, id, total = false) {
    const item = el(id ? 'button' : 'div', undefined, 'gradient-term' + (total ? ' gradient-total' : ''));
    item.append(el('small', label), el('strong', number(value)));
    if (id) { item.dataset.node = id; item.onclick = () => { if (view === 'chain') stopPlaying(); select(id); }; }
    return item;
  }
  function summary() {
    const root = $('gradient-summary'); root.replaceChildren();
    const heading = el('h3'), equation = el('div', undefined, 'gradient-equation');
    const update = el('div', undefined, 'gradient-update'); update.append(el('strong', 'SGD · update once after backward'));
    let caption;
    if (view === 'rnn') {
      const result = math.entry(example, row, column);
      heading.textContent = `Accumulate the same W[${row},${column}] entry`;
      heading.append(el('span', 'Matrix W [' + example.kernel.length + ',' + example.hiddenDim + '] · Select an entry above'));
      for (const [index, contribution] of result.contributions.entries()) {
        if (index) equation.append(el('span', '+', 'gradient-sign'));
        equation.append(term('gW' + sub(contribution.time), contribution.value, 'contribution-' + contribution.time));
      }
      equation.append(el('span', '=', 'gradient-sign'), term('∂L/∂W entry', result.total, 'accumulate', true));
      update.append(el('code', `${number(result.weight)} − ${example.learningRate} × (${number(result.total)}) = ${number(result.nextWeight)}`));
      caption = 'Full gradients are summed before any optimizer update. All contributions use the same forward-pass weights; bias gradients also sum across time and batch.';
      root.dataset.total = result.total;
    } else {
      const result = math.sharedScalar(training.input);
      heading.textContent = `Step ${training.step} · Current gradients`;
      result.weightContributions.forEach((part, index) => {
        if (index) equation.append(el('span', '+', 'gradient-sign'));
        equation.append(term(`via ${part.via}: ${number(result.gradients[part.via])} × ${number(part.local)}`, part.value, 'backward-' + part.via));
      });
      equation.append(el('span', '=', 'gradient-sign'), term('g_w₁ = ∂L/∂w₁', result.gradients.w, 'backward-w', true));
      caption = 'Sum the two w₁ contributions, then update w₁, b₁, w₂ and b₂ together. Inputs and target stay fixed.';
      root.dataset.total = result.gradients.w;
      const initial = training.initialInput;
      $('lesson-summary').textContent = 'h = ReLU(w₁·x₁ + w₁·x₂ + b₁)     ŷ = Sigmoid(w₂·h + b₂)     L = (ŷ − y)²';
      $('scalar-fixture-values').textContent = `Declared two-layer example: x₁=${initial.x1}, x₂=${initial.x2}, y=${initial.target}; initial w₁=${initial.weight}, b₁=${initial.bias}, w₂=${initial.outputWeight}, b₂=${initial.outputBias}.`;
      const hint = $('activation-hint'); hint.hidden = false;
      hint.classList.toggle('is-blocked', result.values.z1 <= 0);
      hint.textContent = result.values.z1 > 0 ? 'Both activations are part of the model. Four scalar parameters learn; w₁ is shared by the two input branches.' :
        'ReLU is closed: w₁, b₁ and w₂ have zero gradients. Output bias b₂ can still learn, so loss need not stop falling.';
    }
    if (view === 'rnn') equation.append(update);
    root.append(heading, equation, el('p', caption, 'gradient-caption'));
    if (view === 'chain') {
      const report = $('sgd-report'); report.hidden = false;
      report.dataset.step = training.step; report.dataset.weight = training.input.weight; report.dataset.bias = training.input.bias;
      report.dataset.loss = scene.result.values.loss; report.dataset.playing = playing;
      report.dataset.outputWeight = training.input.outputWeight; report.dataset.outputBias = training.input.outputBias;
      notation.set($('sgd-heading'), training.lastUpdate ? `Last SGD update · ${training.step - 1} → ${training.step}` : 'SGD · Ready to update');
      for (const parameter of scene.result.parameters) {
        const change = training.lastUpdate?.[parameter.field], symbol = parameter.label;
        notation.set($('sgd-' + parameter.field), change ?
          `${symbol}: ${number(change.before)} − ${training.lastUpdate.rate} × (${number(change.gradient)}) = ${number(change.after)}` :
          `${symbol} ← ${symbol} − ${training.learningRate} × g_${symbol}`);
      }
      $('sgd-loss').textContent = `Loss ${number(scene.result.values.loss)}`;
      $('sgd-note').textContent = training.lastUpdate ? `Used step ${training.step - 1} gradients; graph now shows step ${training.step}.` : 'Play applies 10 updates. Nothing runs until you start.';
      drawLossHistory(); updatePlayControls();
    } else $('sgd-report').hidden = true;
  }
  function drawLossHistory() {
    const chart = $('sgd-loss-chart'), points = training.history, max = Math.max(...points.map(p => p.loss), 1e-12);
    chart.replaceChildren(); chart.dataset.losses = JSON.stringify(points);
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    line.setAttribute('d', points.map((p, i) => `${i ? 'L' : 'M'}${4 + i * 172 / Math.max(1, points.length - 1)},${40 - p.loss / max * 34}`).join(' '));
    line.setAttribute('fill', 'none'); chart.append(line);
    const title = document.createElementNS(chart.namespaceURI, 'title');
    title.textContent = `Loss history, steps ${points[0].step} to ${points.at(-1).step}. ${number(points[0].loss)} to ${number(points.at(-1).loss)}. Linear scale, zero at bottom.`;
    chart.prepend(title); chart.setAttribute('aria-label', title.textContent);
    $('sgd-loss-range').textContent = `Steps ${points[0].step}–${points.at(-1).step}`;
  }
  function updatePlayControls() {
    if (!$('sgd-play')) return;
    $('sgd-play').textContent = playing ? `Pause (${remaining} left)` : `Play ${trainer.PLAY_STEPS} steps`;
    $('sgd-play').setAttribute('aria-pressed', String(playing));
    $('sgd-step').disabled = playing;
    $('sgd-report').dataset.playing = playing;
  }
  function stopPlaying() {
    clearTimeout(playTimer); playTimer = null; playing = false; remaining = 0; updatePlayControls();
  }
  function advance() {
    try {
      training = trainer.advance(training);
      render();
      clearTimeout(markTimer);
      scalarLayer.selectAll('.scalar-node').classed('parameter-updated', false);
      const update = training.lastUpdate;
      const changes = scene.result.parameters.map(p => [p.key, update[p.field].before !== update[p.field].after]);
      for (const [key, changed] of [...changes, ['loss', update.lossBefore !== update.lossAfter]]) {
        if (changed) scalarLayer.select(`[data-id="forward-${key}"]`).classed('parameter-updated', true);
      }
      markTimer = setTimeout(() => scalarLayer.selectAll('.parameter-updated').classed('parameter-updated', false), 900);
      $('lesson-status').textContent = `SGD step ${training.step}. Loss ${number(scene.result.values.loss)}. ` + scene.result.parameters.map(p => `${p.label} ${number(training.input[p.field])}`).join(', ');
      return true;
    } catch (error) {
      stopPlaying(); $('lesson-status').textContent = error.message; $('sgd-note').textContent = 'Stopped: ' + error.message; return false;
    }
  }
  function play() {
    if (playing) { stopPlaying(); return; }
    playing = true; remaining = trainer.PLAY_STEPS;
    const tick = () => {
      if (!playing || view !== 'chain' || document.hidden) { stopPlaying(); return; }
      if (!advance()) return;
      remaining--;
      if (remaining > 0) { updatePlayControls(); playTimer = setTimeout(tick, trainer.TICK_MS); }
      else { stopPlaying(); $('lesson-status').textContent = `Finished ${trainer.PLAY_STEPS} SGD updates. Step ${training.step}; loss ${number(scene.result.values.loss)}.`; }
    };
    tick();
  }
  function scalarControls() {
    const controls = $('lesson-controls');
    const label = el('label', 'Start w₁'), slider = el('input'), value = el('output', number(training.initialInput.weight));
    slider.id = 'scalar-weight'; slider.type = 'range'; slider.min = '-3'; slider.max = '5'; slider.step = '.25'; slider.value = training.initialInput.weight;
    slider.title = 'Changing Start w₁ resets the run and restores the other three initial parameters'; value.htmlFor = slider.id;
    slider.oninput = () => { stopPlaying(); training = trainer.create({...fixture, weight: Number(slider.value)}, training.learningRate); value.textContent = number(training.initialInput.weight); render(); };
    label.append(slider, value); controls.append(label);
    const rateLabel = el('label', 'LR'), rate = el('select'); rate.id = 'sgd-rate'; rate.setAttribute('aria-label', 'SGD learning rate');
    for (const n of trainer.LEARNING_RATES) { const option = el('option', String(n)); option.value = n; option.selected = n === training.learningRate; rate.append(option); }
    rate.onchange = () => { stopPlaying(); training = {...training, learningRate: Number(rate.value)}; summary(); };
    rateLabel.append(rate); controls.append(rateLabel);
    const buttons = el('div', undefined, 'sgd-controls');
    for (const [id, text, callback] of [['sgd-step', 'Step', () => { stopPlaying(); advance(); }],
      ['sgd-play', `Play ${trainer.PLAY_STEPS} steps`, play],
      ['sgd-reset', 'Reset', () => { stopPlaying(); clearTimeout(markTimer); training = trainer.create(fixture, training.learningRate); slider.value = fixture.weight; value.textContent = number(fixture.weight); render(); }]]) {
      const button = el('button', text); button.id = id; button.onclick = callback; buttons.append(button);
    }
    controls.append(buttons);
  }
  function chooseView(next) {
    stopPlaying(); clearTimeout(markTimer);
    view = next; selected = null; $('local-rule').hidden = true;
    $('show-chain').setAttribute('aria-pressed', String(view === 'chain'));
    $('show-rnn').setAttribute('aria-pressed', String(view === 'rnn'));
    $('lesson-title').textContent = view === 'rnn' ? 'Three uses. One shared parameter.' : 'Forward values. Backward derivatives.';
    $('lesson-summary').textContent = view === 'rnn' ? 'Follow state gradients downward, then add each use-site contribution to the same W.' : 'ŷ = w·x₁ + w·x₂ + b     L = (ŷ − y)² · Two inputs share the same scalar w.';
    $('forward-legend').textContent = view === 'rnn' ? 'Forward values ↑' : 'Forward values →';
    $('backward-legend').textContent = view === 'rnn' ? 'Gradient flow ↓' : 'Backward gradients ←';
    $('third-legend').textContent = view === 'rnn' ? 'Parameter gradient' : 'Edge labels: local derivatives';
    $('scalar-scope').hidden = view !== 'chain'; $('rnn-scope').hidden = view !== 'rnn';
    if (view === 'rnn') $('activation-hint').hidden = true;
    $('lesson-controls').replaceChildren();
    if (view === 'rnn') {
      for (const [label, count, selectedValue, handler] of [
        ['W row', example.kernel.length, row, value => { row = value; }],
        ['Column', example.hiddenDim, column, value => { column = value; }],
      ]) {
        const wrapper = el('label', label), select = el('select'); select.id = label === 'W row' ? 'weight-row' : 'weight-column';
        for (let i = 0; i < count; i++) {
          const option = el('option', label === 'W row' ? `${i} · ${i < example.inputDim ? 'x' : 'h'} input` : String(i));
          option.value = i; option.selected = i === selectedValue; select.append(option);
        }
        select.onchange = () => { handler(Number(select.value)); render(); $('lesson-status').textContent = `Showing W[${row},${column}] gradient contributions`; };
        wrapper.append(select); $('lesson-controls').append(wrapper);
      }
    } else {
      scalarControls();
    }
    render(true);
  }
  $('show-chain').onclick = () => chooseView('chain'); $('show-rnn').onclick = () => chooseView('rnn');
  function clearSelection() {
    selected = null; $('local-rule').hidden = true;
    document.querySelectorAll('.gradient-term.is-selected').forEach(term => term.classList.remove('is-selected'));
    nodeLayer.selectAll('.lesson-node').classed('is-selected', false).attr('aria-pressed', 'false');
    window.ModelAtlasScalarFlow.highlight(scalarLayer.node(), null, scene);
  }
  $('close-rule').onclick = () => { $('local-rule').hidden = true; };
  $('lesson-fit').onclick = fit;
  $('lesson-plus').onclick = () => svg.call(zoom.scaleBy, 1.25);
  $('lesson-minus').onclick = () => svg.call(zoom.scaleBy, .8);
  $('source-toggle').onclick = () => { stopPlaying(); $('source-dialog').showModal(); $('source-toggle').setAttribute('aria-expanded', 'true'); };
  $('close-source').onclick = () => $('source-dialog').close();
  $('source-dialog').onclose = () => { $('source-toggle').setAttribute('aria-expanded', 'false'); $('source-toggle').focus(); };
  $('fixture-batch').textContent = example.sampleBatch;
  $('finite-difference').textContent = window.ModelAtlasLessonNumber.precise(example.finiteDifferenceMaxError);
  svg.on('keydown.lesson', event => {
    if (event.target !== $('lesson-graph')) return;
    if (event.key === '0') { event.preventDefault(); fit(); }
    if (event.key === '+' || event.key === '=') svg.call(zoom.scaleBy, 1.25);
    if (event.key === '-') svg.call(zoom.scaleBy, .8);
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') { stopPlaying(); clearSelection(); } });
  svg.on('click.clear-selection', event => { if (event.target === $('lesson-graph')) { stopPlaying(); clearSelection(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopPlaying(); });
  window.addEventListener('pagehide', stopPlaying);
  notation.set($('gradient-notation'), 'g_v = ∂L/∂v');
  let previousSize = '';
  new ResizeObserver(entries => {
    const rect = entries[0].contentRect, size = rect.width + ',' + rect.height;
    if (size !== previousSize && initialized) { previousSize = size; fit(); }
  }).observe($('lesson-graph'));
  try { chooseView(view); }
  catch (error) {
    const message = el('p', 'Cannot render the explanation: ' + error.message); message.setAttribute('role', 'alert');
    $('lesson-graph').after(message); console.error(error);
  }
})();
