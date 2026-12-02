const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const {sharedScalar} = require('./backprop-math');
const {compact} = require('./lesson-number');

async function main() {
  const browser = await chromium.launch(process.env.CHROME_BIN ? {executablePath: process.env.CHROME_BIN} : {channel: 'chrome'});
  try {
    const page = await browser.newPage({viewport: {width: 1500, height: 1100}, reducedMotion: 'reduce'});
    const errors = [], external = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => { if (/^https?:/.test(r.url())) external.push(r.url()); });
    await page.goto(pathToFileURL(path.join(__dirname, 'demos/backprop/index.html')).href);
    await page.waitForFunction(() => document.getElementById('lesson-graph')?.dataset.ready === 'true');
    const fixtures = await page.evaluate(() => JSON.stringify([TINY_NETWORK_EXAMPLE, BACKPROP_EXAMPLE]));
    const fixture = await page.evaluate(() => ({...TINY_NETWORK_EXAMPLE}));
    // Chromium and Node may differ by an ulp in exp; compare computed values, not display rounding.
    const equalNumber = (actual, expected) => assert(Math.abs(actual - expected) <= 1e-12 * Math.max(1, Math.abs(expected)), `${actual} != ${expected}`);
    const node = id => page.locator(`.scalar-node[data-id="${id}"]`);
    async function geometry() {
      const issues = await page.locator('.scalar-flow').evaluate(root => {
        const problems = [], inverse = root.getCTM().inverse();
        function box(element) {
          const b = element.getBBox(), t = inverse.multiply(element.getCTM());
          const p = new DOMPoint(b.x, b.y).matrixTransform(t);
          return {x: p.x, y: p.y, width: b.width, height: b.height};
        }
        const boxes = [...root.querySelectorAll('.scalar-body')].map(box);
        const texts = [...root.querySelectorAll('text')].map(e => ({...box(e), text: e.textContent}));
        for (const icon of root.querySelectorAll('.activation-mini')) {
          const frame = box(icon.closest('.scalar-node').querySelector('.scalar-body')), plot = box(icon);
          if (plot.x < frame.x || plot.y < frame.y || plot.x + plot.width > frame.x + frame.width || plot.y + plot.height > frame.y + frame.height) problems.push('Activation icon outside operator');
          if ([...icon.querySelectorAll('path')].some(path => getComputedStyle(path).fill !== 'none')) problems.push('Filled activation icon');
        }
        for (const edge of root.querySelectorAll('.scalar-edge')) {
          if (getComputedStyle(edge).fill !== 'none' || edge.getAttribute('fill') !== 'none') problems.push('Filled curve');
          const d = edge.getAttribute('d'), v = d.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi).map(Number);
          if (/[LHQAZ]/.test(d)) problems.push('Non-cubic edge');
          const points = Array.from({length: 4}, (_, i) => ({x: v[i * 2], y: v[i * 2 + 1]}));
          if (ModelAtlasEdgeRouting.cubicHits(points, boxes)) problems.push('Curve crosses node: ' + edge.dataset.from + ' → ' + edge.dataset.to);
          const normals = {left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1]};
          for (const [a, b, side] of [[points[0], points[1], edge.dataset.fromSide], [points[3], points[2], edge.dataset.toSide]]) {
            const [nx, ny] = normals[side], dx = b.x - a.x, dy = b.y - a.y;
            if (Math.abs(dx * ny - dy * nx) > .01 || dx * nx + dy * ny <= 0) problems.push('Non-normal dock');
          }
          for (let s = 0; s < edge.getTotalLength(); s += 2) {
            const p = edge.getPointAtLength(s), hit = texts.find(b => p.x > b.x + .5 && p.x < b.x + b.width - .5 && p.y > b.y + .5 && p.y < b.y + b.height - .5);
            if (hit) { problems.push('Curve crosses label: ' + hit.text); break; }
          }
        }
        for (const [i, a] of texts.entries()) for (const b of texts.slice(i + 1)) {
          if (a.x + 1 < b.x + b.width && b.x + 1 < a.x + a.width && a.y + 1 < b.y + b.height && b.y + 1 < a.y + a.height) problems.push('Text overlap: ' + a.text + ' / ' + b.text);
        }
        return [...new Set(problems)];
      });
      assert.deepEqual(issues, []);
    }
    assert.equal(await page.locator('#scalar-activation').count(), 0, 'Both activations are present without a selector');
    assert.deepEqual((await page.locator('.scalar-node.forward .scalar-activation-symbol').allTextContents()).sort(), ['ReLU', 'Sigmoid']);
    for (const phase of ['forward', 'backward']) {
      assert.deepEqual((await page.locator(`.scalar-node.${phase} .activation-mini`).evaluateAll(nodes=>nodes.map(node=>node.dataset.activation))).sort(), ['relu', 'sigmoid']);
      assert(await page.locator(`.scalar-node.${phase} .activation-mini`).evaluateAll((nodes, phase) => nodes.every(node => node.dataset.curveKind === (phase === 'backward' ? 'derivative' : 'function')), phase));
    }
    assert.deepEqual((await page.locator('.scalar-node.backward .scalar-activation-symbol').allTextContents()).sort(), ['ReLU′', 'Sigmoid′']);
    assert.equal(await node('backward-hidden').locator('.activation-mini-open').count(), 2);
    assert.equal((await node('backward-hidden').locator('.activation-mini-curve').getAttribute('d')).split('M').length - 1, 2);
    assert.equal(await node('backward-prediction').locator('.activation-mini').getAttribute('data-y-max'), '0.25');
    assert.match(await node('backward-hidden').locator(':scope > title').textContent(), /zero subgradient/);
    assert.equal(await node('forward-y').locator('.scalar-name').textContent(), 'y · Label');
    assert.equal(await node('forward-loss').locator('.scalar-name').textContent(), 'L · Loss');
    assert.equal(await node('forward-z2').locator('.scalar-name').textContent(), 'z₂ · Logit');
    assert.equal(await node('forward-y').getAttribute('data-value'), '1');
    assert.equal(await node('backward-loss').locator('.scalar-seed-caption').textContent(), 'Backward start');
    assert.equal(await node('backward-loss').locator('.scalar-seed-value').textContent(), '∂L/∂L = 1');
    assert.equal(await node('backward-loss').locator('.scalar-value').count(), 0, 'Do not leave a floating unexplained 1');
    for (const weight of [-3, -1, -.25, 0, .25, 1.25, 2.75, 5]) {
      await page.locator('#scalar-weight').fill(String(weight));
      const result = sharedScalar({...fixture, weight});
      for (const [key, value] of Object.entries(result.values)) {
        equalNumber(Number(await node('forward-' + key).getAttribute('data-value')), value);
        equalNumber(Number(await node('backward-' + key).getAttribute('data-value')), result.gradients[key]);
      }
      equalNumber(Number(await page.locator('#gradient-summary').getAttribute('data-total')), result.gradients.w);
      assert.equal(await page.locator('.scalar-node[data-key="w"][data-phase="forward"]').count(), 1);
      assert.equal(await page.locator('.scalar-node[data-key="w"][data-phase="backward"]').count(), 1);
      assert.equal(await node('backward-w').locator('.scalar-value').textContent(), compact(result.gradients.w));
      for (const edge of result.edges) {
        const rendered = page.locator(`.scalar-edge[data-from="backward-${edge.to}"][data-to="backward-${edge.from}"]`);
        equalNumber(Number(await rendered.getAttribute('data-local')), edge.local);
        equalNumber(Number(await rendered.getAttribute('data-contribution')), edge.contribution);
      }
      await geometry();
    }
    await page.locator('#sgd-reset').click();
    await page.screenshot({path: '/tmp/backprop-forward-backward.png'});
    const icon = await node('backward-prediction').locator('.activation-mini').boundingBox();
    await page.mouse.click(icon.x + icon.width / 2, icon.y + icon.height / 2);
    assert(await page.locator('#local-rule').isVisible(), 'Icon clicks retain operator inspection');
    assert.match(await page.locator('#rule-content').textContent(), /sigmoid/);
    await page.keyboard.press('Escape');
    await node('forward-u').click();
    assert.match(await page.locator('#rule-content').textContent(), /u = w₁ × x₁/);
    assert.match(await page.locator('#rule-content').textContent(), /∂u\/∂w/);
    await page.keyboard.press('Escape');
    await node('backward-w').click();
    assert.equal(await page.locator('#local-rule').isVisible(), true);
    assert.match(await page.locator('#rule-content').textContent(), /via u: -0.125 × 2 = -0.25/);
    assert.match(await page.locator('#rule-content').textContent(), /via v: -0.125 × 1 = -0.125/);
    assert.equal(await page.locator('.scalar-node.is-selected').count(), 2, 'Both phase counterparts are highlighted');
    await geometry();
    await page.keyboard.press('Escape');
    await node('backward-loss').press('Enter');
    assert.match(await page.locator('#rule-content').textContent(), /∂L\/∂L = 1/);
    await page.locator('#close-rule').click();
    await node('backward-y').press('Space');
    assert.match(await page.locator('#rule-content').textContent(), /not an optimizer parameter/);
    await page.keyboard.press('Escape');
    await page.locator('#source-toggle').click();
    assert(await page.locator('#scalar-scope').isVisible()); assert(!await page.locator('#rnn-scope').isVisible());
    assert.match(await page.locator('#scalar-scope').textContent(), /no factor of 1\/2/);
    await page.keyboard.press('Escape');
    await page.locator('#show-rnn').click();
    assert.equal(await page.locator('.lesson-node[data-id="cell-1"]').isVisible(), true);
    await page.locator('#show-chain').click();
    assert.equal(await node('forward-w').isVisible(), true);
    assert.equal(await page.locator('.gradient-update').count(), 0, 'Scalar view does not suggest backward updates weights');
    for (let step = 1; step <= 45; step++) {
      await page.locator('#sgd-step').click();
      if ([1, 2, 5, 10, 20, 45].includes(step)) await geometry();
    }
    assert.equal(Number(await page.locator('#sgd-report').getAttribute('data-step')), 45);
    for (const width of [390, 320]) {
      await page.setViewportSize({width, height: 844}); await page.waitForTimeout(120);
      await page.locator('#lesson-fit').click();
      const framing = await page.evaluate(() => {
        const viewport = document.querySelector('.lesson-canvas').getBoundingClientRect();
        const bad = [...document.querySelectorAll('.scalar-node')].some(node => {
          const r = node.getBoundingClientRect(); return r.left < viewport.left - 1 || r.right > viewport.right + 1 || r.top < viewport.top - 1 || r.bottom > viewport.bottom + 1;
        });
        return {bad, overflow: document.documentElement.scrollWidth > innerWidth || document.body.scrollHeight > innerHeight + 1};
      });
      assert.deepEqual(framing, {bad: false, overflow: false});
      await geometry();
      await page.screenshot({path: `/tmp/backprop-forward-backward-${width}.png`});
      await node('backward-w').press('Enter');
      assert(await page.locator('#local-rule').isVisible()); await page.keyboard.press('Escape');
    }
    await page.locator('#sgd-reset').click();
    assert.equal(Number(await page.locator('#sgd-report').getAttribute('data-step')), 0);
    await page.setViewportSize({width: 1500, height: 1100});
    for (const rate of ['0.01', '0.1', '1']) {
      await page.locator('#sgd-rate').selectOption(rate);
      await page.locator('#sgd-reset').click();
      for (let step = 0; step < 12; step++) await page.locator('#sgd-step').click();
      await node('backward-w').press('Enter'); await geometry(); await page.keyboard.press('Escape');
    }
    await page.locator('#sgd-rate').selectOption('1'); await page.locator('#sgd-reset').click();
    await page.locator('#sgd-step').click(); await page.locator('#sgd-step').click();
    assert.equal(await node('backward-w').locator('.scalar-value').textContent(), '-0.048067');
    assert.equal(await page.locator('.gradient-total strong').textContent(), '-0.048067', 'Diagram and summary use the same decimal format');
    assert.equal(await node('backward-loss').locator('.scalar-seed-value').textContent(), '∂L/∂L = 1', 'Seed is independent of current loss');
    assert.notEqual(await node('forward-loss').getAttribute('data-value'), '1');
    await node('backward-loss').press('Enter');
    assert.match(await page.locator('#rule-content').textContent(), /derivative 1 with respect to itself/);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('body').evaluate(body => /\d(?:\.\d+)?[eE][+-]\d/.test(body.textContent)), false, 'No visible scientific notation');
    await page.screenshot({path: '/tmp/decimal-seed-step2.png'});
    assert.equal(await page.evaluate(() => JSON.stringify([TINY_NETWORK_EXAMPLE, BACKPROP_EXAMPLE])), fixtures);
    assert.deepEqual(errors, []); assert.deepEqual(external, []);
    console.log('PASS paired scalar browser: correct live values/gradients, one shared identity, local rules, paired selection, scalar/RNN navigation, geometry and mobile');
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
