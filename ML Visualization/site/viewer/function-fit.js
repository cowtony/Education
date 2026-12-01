/* Build the sum, inspect one unit, or refit only the output; no decorative playback. */
(() => {
  const $ = id => document.getElementById(id);
  try {
    const config = FUNCTION_FIT_EXAMPLE.config, math = ModelAtlasFunctionFitMath, plots = ModelAtlasFunctionPlot;
    const base = new URL('.', document.currentScript.src), fmt = ModelAtlasLessonNumber.compact;
    const names = {relu: 'ReLU', sigmoid: 'Sigmoid', hardsigmoid: 'Hard Sigmoid'};
    const activationFormulas = {relu: 'ReLU(z) = max(0, z)', sigmoid: 'Sigmoid(z) = 1 / (1 + exp(−z))',
      hardsigmoid: 'Hard Sigmoid(z) = clamp(z / 6 + 0.5, 0, 1)'};
    const targetNames = {bump: '2 exp(−x² / 2)', trapezoid: 'max(0, min(2, 2.5 − |x|))', tent: 'max(0, 2 − |x|)', sine: 'sin(x)',
      quadratic: 'x² / 3 − 1', wave: 'sin(1.5x) + x / 4'};
    const colors = ['#207d68', '#4f84a5', '#b76848', '#849343', '#4a8c91', '#be8c42', '#91635c', '#659579'];
    ModelAtlasNavigation.mount($('model-navigation'), {repo: 'function_fit_demo', label: 'Activation Functions'},
      MODEL_ATLAS_CATALOG, {adRoot: new URL('../', base)});
    let model, selected = 0, included, x = config.initial.x, plotSize, method;
    $('fit-target').value = config.initial.target; $('fit-activation').value = config.initial.activation;
    $('fit-count').value = config.initial.count; $('fit-x').value = x;
    const setMath = (node, value) => ModelAtlasMathText.set(node, value);
    const color = i => colors[i % colors.length];
    const points = (rows, getter) => rows.map(row => ({x: row.x, y: getter(row)}));
    const affineLabel = ({w, b}) => {
      const input = w === 1 ? 'x' : w === -1 ? '−x' : `${fmt(w)}x`;
      return b === 0 ? input : `${input} ${b < 0 ? '−' : '+'} ${fmt(Math.abs(b))}`;
    };
    const termLabel = u => `${u.v === 1 ? '' : u.v === -1 ? '−' : fmt(u.v) + ' '}${names[model.activation]}(${affineLabel(u)})`;
    const summand = value => value < 0 ? `(−${fmt(Math.abs(value))})` : fmt(value);
    function reset() {
      const choices = {count: Number($('fit-count').value), activation: $('fit-activation').value, target: $('fit-target').value};
      const chosen = choices.activation === config.construction.activation && config.constructionTargets.includes(choices.target);
      model = chosen ? math.construction(config, choices.count, choices.target) : math.fit(math.create(config, choices), config);
      method = chosen ? 'Chosen coefficients · No training' : 'Fixed hidden curves · Output weights fitted';
      selected = Math.min(selected, model.units.length - 1); included = model.units.length;
      $('fit-terms').max = model.units.length; $('fit-terms').value = included; render();
    }
    function render() {
      const n = model.units.length, rows = math.sample(model, config.evaluationCount, included);
      const all = math.sample(model, config.evaluationCount), at = math.evaluate(model, x, included), partial = included !== n;
      const rawSeries = model.units.map((_, i) => ({id: 'raw.' + i, kind: 'raw', points: points(all, r => r.h[i])}));
      const weighted = model.units.map((_, i) => ({id: 'term.' + i, kind: 'term', color: color(i),
        label: `v_${i + 1} h_${i + 1}(x)`, points: points(all, r => r.terms[i])}));
      const series = [
        ...(partial ? [{id: 'full', kind: 'full', points: points(all, r => r.prediction)}] : []),
        ...($('fit-show-terms').checked ? weighted.slice(0, included) : []),
        {id: 'target', kind: 'target', points: points(rows, r => r.target)},
        {id: 'output', kind: partial ? 'partial' : 'prediction', points: points(rows, r => r.prediction)},
      ];
      const bounds = $('fit-result-plot').getBoundingClientRect();
      plotSize = [Math.max(260, bounds.width), Math.max(180, bounds.height)];
      plots.draw($('fit-result-plot'), series, {domain: model.domain, width: plotSize[0], height: plotSize[1], probe: x,
        probes: [{kind: 'target', y: at.target}, {kind: partial ? 'partial' : 'prediction', y: at.prediction}]});
      $('fit-result-plot').setAttribute('aria-label', `Target ${model.target}; ${included} of ${n} weighted terms plus bias. At x=${fmt(x)}, prediction ${fmt(at.prediction)} and target ${fmt(at.target)}.`);
      $('fit-sum-legend').textContent = partial ? 'Partial sum' : 'Sum of terms';
      $('fit-target-legend').textContent = ['tent', 'trapezoid'].includes(model.target) ? 'Target' : 'Target curve';
      $('fit-target-formula').textContent = `Target f(x) = ${targetNames[model.target]}`;
      $('fit-sum-legend').classList.toggle('partial', partial);
      $('fit-network-shape').textContent = `1 → ${n} → 1 · One hidden layer`;
      $('fit-activation-formula').textContent = activationFormulas[model.activation];
      document.querySelector('.fit-titlebar h1').textContent = `${['', '', 'Two', 'Three', 'Four'][n]} ${names[model.activation]} curves. Add their values.`;
      $('fit-method').textContent = method;
      $('fit-units').dataset.count = n;
      const left = document.createElement('span'); setMath(left, 'ŷ(x) = b_o +');
      const sigma = document.createElement('span'); sigma.className = 'fit-sigma';
      for (const [cls, value] of [['upper', included], ['symbol', 'Σ'], ['lower', 'i = 1']]) {
        const node = document.createElement('span'); node.className = cls; node.textContent = value; sigma.append(node);
      }
      const right = document.createElement('span');
      setMath(right, `v_i ${names[model.activation]}(w_i x + b_i)`);
      $('fit-output-formula').replaceChildren(left, sigma, right);
      $('fit-output-formula').dataset.sumCount = included;
      $('fit-output-formula').setAttribute('aria-label', `Prediction equals output bias plus the sum from i=1 to ${included} of output weight v_i times ${names[model.activation]}(w_i x + b_i).`);
      $('fit-terms-value').textContent = `${included} / ${n}`;
      $('fit-mse').textContent = fmt(math.mse(rows));
      $('fit-comparison').textContent = partial ?
        'Orange: partial sum. Faint green: all current terms. No parameters are being trained.' :
        model.target === 'bump' ? `Dashed curve: smooth target. Solid line: the ${names[model.activation]} sum, an approximation with visible error.` :
        model.target === 'trapezoid' && model.activation === 'relu' ? 'Optional exact target. The original four chosen ReLU coefficients reproduce this trapezoid; edited or refitted parameters may not.' :
        'A small sum may only approximate this target. Add terms to see each contribution.';
      $('fit-point-sum').replaceChildren();
      const prefix = document.createElement('strong'); prefix.textContent = `At x = ${fmt(x)}: `;
      $('fit-point-sum').append(prefix);
      const addends = [];
      if (model.bias !== 0 || !included) addends.push({text: summand(model.bias)});
      at.terms.slice(0, included).forEach((value, i) => addends.push({text: summand(value), color: color(i)}));
      addends.forEach(({text, color}, i) => {
        if (i) $('fit-point-sum').append(document.createTextNode(' + '));
        const label = document.createElement('span'); label.textContent = text;
        if (color) label.style.color = color; $('fit-point-sum').append(label);
      });
      $('fit-point-sum').append(document.createTextNode(' = ' + fmt(at.prediction)));
      const targetLabel = document.createElement('small'); targetLabel.textContent = `Target f(${fmt(x)}) = ${fmt(at.target)}`;
      $('fit-point-sum').append(targetLabel);
      const unit = model.units[selected];
      $('fit-selected-title').textContent = `Unit ${selected + 1} · Edit parameters`;
      setMath($('fit-unit-formula'), `h_${selected + 1}(x) = ${names[model.activation]}(w_${selected + 1} x + b_${selected + 1})`);
      for (const [id, value] of [['w', unit.w], ['b', unit.b], ['v', unit.v], ['bias', model.bias]]) {
        const slider = $('fit-' + id), bound = Math.max(id === 'w' ? 5 : id === 'b' ? 7 : id === 'v' ? 8 : 10, Math.ceil(Math.abs(value) + 1));
        slider.min = -bound; slider.max = bound;
        if (document.activeElement !== slider) slider.value = value;
        $('fit-' + id + '-value').textContent = fmt(value);
      }
      $('fit-point-input').textContent = `At x = ${fmt(x)}`;
      $('fit-point-bias').textContent = fmt(model.bias);
      $('fit-point-terms').textContent = fmt(at.terms.slice(0, included).reduce((a, b) => a + b, 0));
      $('fit-point-output').textContent = fmt(at.prediction); $('fit-point-target').textContent = fmt(at.target);
      $('fit-x-value').textContent = fmt(x);
      // All displayed terms keep the same axes, even when only some enter the sum.
      const showRaw = $('fit-show-raw').checked;
      const range = plots.extent([...(showRaw ? rawSeries : []), ...weighted], [0]);
      const list = document.createDocumentFragment(), charts = [];
      for (let i = 0; i < n; i++) {
        if (i) {
          const plus = document.createElement('span'); plus.className = 'fit-add-sign'; plus.textContent = '+';
          plus.setAttribute('aria-label', 'Plus: add the next function at the same x'); list.append(plus);
        }
        const button = document.createElement('button');
        button.type = 'button'; button.className = 'fit-unit-card' + (i === selected ? ' selected' : '') + (i >= included ? ' excluded' : '');
        button.style.setProperty('--unit-color', color(i)); button.dataset.unit = i;
        button.setAttribute('aria-pressed', String(i === selected));
        button.setAttribute('aria-label', `Inspect unit ${i + 1}. ${i < included ? 'Included in sum' : 'Not yet included'}.`);
        const title = document.createElement('div'); title.className = 'fit-unit-name';
        const label = document.createElement('strong'); setMath(label, `Term g_${i + 1}(x)`);
        const order = document.createElement('span'); order.className = 'fit-unit-index'; order.textContent = i >= included ? 'Not added yet' : 'In sum';
        title.append(label, order);
        const equation = document.createElement('p'); equation.className = 'fit-unit-equation';
        equation.textContent = termLabel(model.units[i]);
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', `Term ${i + 1}: ${termLabel(model.units[i])}. Complete plotted domain [${model.domain}]; same vertical scale as the other terms.`);
        charts.push({svg, i});
        const raw = document.createElement('p'); raw.className = 'fit-unit-scale';
        setMath(raw, `w_${i + 1} = ${fmt(model.units[i].w)} · b_${i + 1} = ${fmt(model.units[i].b)} · v_${i + 1} = ${fmt(model.units[i].v)}`);
        const value = document.createElement('p'); value.className = 'fit-unit-value';
        setMath(value, `g_${i + 1}(${fmt(x)}) = ${fmt(at.terms[i])}`);
        button.append(title, equation, svg, raw, value);
        button.onclick = () => {
          selected = i; $('fit-editor-panel').hidden = false; render();
          document.querySelector(`[data-unit="${i}"]`)?.focus({preventScroll: true});
        };
        list.append(button);
      }
      $('fit-units').replaceChildren(list);
      const columns = getComputedStyle($('fit-units')).gridTemplateColumns.split(' ').length;
      const cardWidth = columns === 1 ? $('fit-units').clientWidth : ($('fit-units').clientWidth - (n - 1) * 36) / n;
      for (const {svg, i} of charts) plots.draw(svg, [...(showRaw ? [rawSeries[i]] : []), {...weighted[i], kind: 'weighted'}], {
        domain: model.domain, range, width: Math.max(220, cardWidth - 26), height: 180, probe: x,
        probes: [{kind: 'weighted', y: at.terms[i], color: color(i)}],
      });
      $('function-fit-demo').dataset.ready = 'true';
      $('function-fit-demo').dataset.activation = model.activation;
      $('function-fit-demo').dataset.target = model.target;
      $('function-fit-demo').dataset.count = n;
      $('function-fit-demo').dataset.included = included;
      $('function-fit-demo').dataset.model = JSON.stringify(model);
      $('function-fit-demo').dataset.probe = x;
      $('function-fit-demo').dataset.method = method;
      $('fit-status').textContent = `${n} ${names[model.activation]} units, ${included} terms included. At x=${fmt(x)}, output ${fmt(at.prediction)}, target ${fmt(at.target)}, curve MSE ${fmt(math.mse(rows))}.`;
    }
    for (const id of ['fit-target', 'fit-activation', 'fit-count']) $(id).onchange = reset;
    $('fit-reset').onclick = reset;
    $('fit-refit').onclick = () => {
      model = math.fit(model, config); method = 'Fixed hidden curves · Output weights fitted';
      included = model.units.length; $('fit-terms').value = included; render();
    };
    $('fit-terms').oninput = () => { included = Number($('fit-terms').value); render(); };
    $('fit-x').oninput = () => { x = Number($('fit-x').value); render(); };
    $('fit-show-terms').onchange = render;
    $('fit-show-raw').onchange = render;
    $('fit-close-editor').onclick = () => { $('fit-editor-panel').hidden = true; render(); };
    for (const id of ['w', 'b', 'v', 'bias']) $('fit-' + id).oninput = () => {
      const value = Number($('fit-' + id).value);
      model = id === 'bias' ? {...model, bias: value} :
        {...model, units: model.units.map((u, i) => i === selected ? {...u, [id]: value} : u)};
      method = 'Manually edited parameters · No automatic refit';
      render();
    };
    $('source-toggle').onclick = () => $('source-dialog').showModal();
    $('close-source').onclick = () => $('source-dialog').close();
    reset();
    const observer = new ResizeObserver(() => {
      const b = $('fit-result-plot').getBoundingClientRect(), next = [Math.max(260, b.width), Math.max(180, b.height)];
      if (next.some((value, i) => Math.abs(value - plotSize[i]) > .1)) render();
    });
    observer.observe($('fit-result-plot'));
    addEventListener('pagehide', () => observer.disconnect(), {once: true});
  } catch (error) {
    $('fit-error').hidden = false; $('fit-error').textContent = 'Function fit lesson failed: ' + error.message;
    console.error(error);
  }
})();
