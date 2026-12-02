const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const math = require('./function-fit-math'), {geometry} = require('./function-plot');
async function main() {
  const browser = await chromium.launch(process.env.CHROME_BIN ? {executablePath: process.env.CHROME_BIN} : {channel: 'chrome'});
  try {
    const page = await browser.newPage({viewport: {width: 1440, height: 1020}, reducedMotion: 'reduce'});
    const errors = [], requests = [];
    page.on('pageerror', e => errors.push(e.message)); page.on('requestfailed', r => errors.push(r.url()));
    page.on('request', r => { if (/^https?:/.test(r.url())) requests.push(r.url()); });
    const url = pathToFileURL(path.join(__dirname, 'demos/function-fit/index.html')).href;
    await page.goto(url);
    await page.waitForFunction(() => document.getElementById('function-fit-demo')?.dataset.ready === 'true');
    await page.evaluate(() => document.fonts.ready);
    const example = await page.evaluate(() => JSON.parse(JSON.stringify(FUNCTION_FIT_EXAMPLE))), config = example.config;
    const state = () => page.locator('#function-fit-demo').evaluate(n => ({
      model: JSON.parse(n.dataset.model), x: Number(n.dataset.probe), terms: Number(n.dataset.included),
    }));
    const fmt = value => value === '≈0' ? 0 : Number(value);
    const close = (a, b, tolerance = 2e-6) => assert(Math.abs(a - b) < tolerance, `${a} != ${b}`);
    async function check() {
      const {model, x, terms} = await state(), at = math.evaluate(model, x, terms);
      assert.equal(await page.locator('.fit-unit-card').count(), model.units.length);
      assert.equal(await page.locator('.fit-unit-card.excluded').count(), model.units.length - terms);
      close(fmt(await page.locator('#fit-point-output').textContent()), at.prediction);
      close(fmt(await page.locator('#fit-point-target').textContent()), at.target);
      close(fmt(await page.locator('#fit-point-bias').textContent()), model.bias);
      close(fmt(await page.locator('#fit-point-terms').textContent()), at.terms.slice(0, terms).reduce((a, b) => a + b, 0));
      close(fmt(await page.locator('#fit-mse').textContent()), math.mse(math.sample(model, config.evaluationCount, terms)));
      const output = page.locator('#fit-result-plot .function-plot');
      const range = (await output.getAttribute('data-range')).split(',').map(Number);
      const dimensions = (await page.locator('#fit-result-plot').getAttribute('viewBox')).split(' ').map(Number);
      const p = geometry(model.domain, range, {width: dimensions[2], height: dimensions[3]});
      const probe = output.locator('circle').last();
      close(Number(await probe.getAttribute('cx')), p.x(x), 1e-8);
      close(Number(await probe.getAttribute('cy')), p.y(at.prediction), 1e-8);
      assert.equal(await page.locator('#fit-result-plot [data-series="output"]').getAttribute('data-point-count'), '601');
      const ranges = await page.locator('.fit-unit-card .function-plot').evaluateAll(nodes => nodes.map(n => n.dataset.range));
      assert(ranges.every(r => r === ranges[0]), 'Every raw/weighted hidden curve shares the same scale');
      assert.equal(await page.locator('.fit-add-sign').count(), model.units.length - 1);
      const plotted = await page.locator('.fit-unit-card').evaluateAll(nodes => nodes.map(card => ({
        ticks: card.querySelectorAll('.function-plot-tick').length,
        domain: card.querySelector('.function-plot').dataset.domain,
        length: card.querySelector('.function-plot-curve.weighted').dataset.pointCount,
      })));
      assert(plotted.every(p => p.ticks >= 8 && p.domain === '-3,3' && p.length === '601'),
        'Every function is complete across the shared domain, with visible axes rather than a tiny icon');
      const problems = await page.locator('#function-fit-demo').evaluate(root => {
        const issues = [];
        for (const curve of root.querySelectorAll('.function-plot-curve')) {
          if (getComputedStyle(curve).fill !== 'none') issues.push('Filled curve');
          if (/NaN|Infinity/.test(curve.getAttribute('d'))) issues.push('Nonfinite plot');
          if (curve.getAttribute('style') !== 'fill:none') issues.push('Curve depends on stylesheet for no-fill');
        }
        if (/\p{Script=Han}/u.test(root.innerText)) issues.push('Non-English UI');
        if (root.scrollWidth > root.clientWidth) issues.push('Horizontal main overflow');
        return issues;
      });
      assert.deepEqual(problems, []);
    }
    const navigation = await page.locator('#model-navigation option').allTextContents();
    assert.equal(navigation.indexOf('Activation Functions'), navigation.indexOf('Back Propagation') + 1);
    assert.equal(navigation.indexOf('Simple RNN'), navigation.indexOf('Activation Functions') + 1);
    assert.equal(await page.title(), 'Activation Functions · ML Visualization');
    assert.deepEqual(await page.locator('#fit-activation option').allTextContents(), ['ReLU','Sigmoid','Hard Sigmoid']);
    assert.equal(await page.locator('.appbar > .fit-activation-choice #fit-activation').count(), 1,
      'Activation selection is directly visible, not hidden inside More examples');
    assert.equal(await page.locator('#fit-error').isVisible(), false);
    assert.equal(await page.locator('#fit-editor-panel').isVisible(), false, 'Parameter controls stay out of the overview');
    assert.equal(await page.locator('.fit-options').getAttribute('open'), null);
    assert.equal(await page.locator('.fit-unit-card').count(), 4);
    assert.deepEqual(await page.locator('.fit-unit-equation').allTextContents(), ['ReLU(x + 2.5)', '−ReLU(x + 0.5)', '−ReLU(x − 0.5)', 'ReLU(x − 2.5)']);
    assert(await page.locator('.fit-unit-name .math-subscript').count() === 4, 'True small mathematical subscripts');
    assert.equal(await page.locator('#fit-output-formula .fit-sigma .symbol').textContent(), 'Σ');
    assert.equal(await page.locator('#fit-output-formula .fit-sigma .upper').textContent(), '4');
    assert.equal(await page.locator('#fit-output-formula .fit-sigma .lower').textContent(), 'i = 1');
    await check(); await page.screenshot({path: '/tmp/nonlinear-fit-overview.png'});
    const probeBounds = await page.locator('.fit-input').boundingBox();
    assert(probeBounds.y + probeBounds.height <= 1020, 'Desktop overview includes all four terms and shared input');
    const slider = async (id, value) => page.locator('#' + id).evaluate((node, value) => {
      node.value = value; node.dispatchEvent(new Event('input', {bubbles: true}));
    }, String(value));
    const initial = await state();
    assert.deepEqual(initial.model, math.construction(config));
    assert.equal(initial.model.target, 'bump');
    assert(math.mse(math.sample(initial.model, config.evaluationCount)) > .001, 'Never make the default target identical to the ReLU sum');
    assert.match(await page.locator('#fit-point-sum').textContent(), /3\.5 \+ \(−1\.5\) \+ \(−0\.5\) \+ 0 = 1\.5/);
    assert.match(await page.locator('#fit-target-formula').textContent(), /2 exp/);
    assert.match(await page.locator('#fit-point-sum').textContent(), /Target f\(1\) = 1\.213061/);
    const targetProbe = Number(await page.locator('#fit-result-plot circle.target').getAttribute('cy'));
    const outputProbe = Number(await page.locator('#fit-result-plot circle.prediction').getAttribute('cy'));
    assert(Math.abs(targetProbe - outputProbe) > 5, 'Target and approximation are visibly separated at the initial probe');
    await slider('fit-terms', 3);
    assert.equal(await page.locator('#fit-result-plot [data-series="full"]').count(), 1);
    assert.equal(await page.locator('.fit-unit-card.excluded').count(), 1);
    assert.equal(await page.locator('#fit-sum-legend').textContent(), 'Partial sum');
    assert.equal(await page.locator('#fit-output-formula .fit-sigma .upper').textContent(), '3', 'Sum upper bound tracks the included terms');
    await check(); await page.screenshot({path: '/tmp/nonlinear-fit-partial.png'});
    await slider('fit-terms', 0); await check();
    assert.equal((await state()).terms, 0);
    close(fmt(await page.locator('#fit-point-output').textContent()), initial.model.bias);
    await slider('fit-terms', 4);
    await page.locator('#fit-show-terms').check();
    assert.equal(await page.locator('#fit-result-plot .function-plot-curve.term').count(), 4);
    await check(); await page.locator('#fit-show-terms').uncheck();
    assert.equal(await page.locator('.fit-unit-card .function-plot-curve.raw').count(), 0);
    await page.locator('#fit-show-raw').check();
    assert.equal(await page.locator('.fit-unit-card .function-plot-curve.raw').count(), 4);
    await check(); await page.locator('#fit-show-raw').uncheck();
    await page.locator('[data-unit="2"]').press('Enter');
    assert.equal(await page.locator('[data-unit="2"]').getAttribute('aria-pressed'), 'true');
    assert.match(await page.locator('#fit-selected-title').textContent(), /^Unit 3/);
    assert(await page.locator('#fit-editor-panel').isVisible());
    await slider('fit-w', -.8); await slider('fit-b', 1.2); await slider('fit-v', -2);
    const edited = await state();
    assert.deepEqual(edited.model.units[2], {w: -.8, b: 1.2, v: -2});
    initial.model.units.forEach((u, i) => { if (i !== 2) assert.deepEqual(edited.model.units[i], u); });
    await check();
    await page.locator('.fit-options summary').click();
    await page.locator('#fit-refit').click();
    const refit = await state(), expected = math.fit(edited.model, config);
    assert.deepEqual(refit.model, expected, 'Refit updates outputs, not hidden positions');
    await slider('fit-bias', 1.25); await check();
    const previous = JSON.stringify((await state()).model);
    await slider('fit-x', -1.25); await check();
    assert.equal(JSON.stringify((await state()).model), previous, 'Probing changes no parameters');
    await page.locator('#fit-reset').click();
    assert.deepEqual((await state()).model, initial.model);
    await page.locator('#fit-close-editor').click();
    assert.equal(await page.locator('#fit-editor-panel').isVisible(), false);
    for (const target of config.targets) for (const kind of config.activations) for (const count of config.counts) {
      await page.locator('#fit-target').selectOption(target); await page.locator('#fit-activation').selectOption(kind);
      await page.locator('#fit-count').selectOption(String(count)); await check();
      const {model} = await state();
      if (kind === 'relu' && config.constructionTargets.includes(target)) assert.deepEqual(model, math.construction(config, count, target));
      await page.locator('#fit-refit').click();
      const fitted = (await state()).model, reference = example.reference[`${kind}:${target}:${count}`];
      close(fitted.bias, reference.bias, 2e-7);
      fitted.units.forEach((u, i) => close(u.v, reference.units[i].v, 2e-7));
      assert((await page.locator('#fit-activation-formula').textContent()).startsWith(
        {relu:'ReLU',sigmoid:'Sigmoid',hardsigmoid:'Hard Sigmoid'}[kind]));
      if (kind !== 'relu') assert(!(await page.locator('#fit-comparison').textContent()).includes('ReLU sum'),
        'Selected activation names are consistent with the displayed sum');
    }
    await page.locator('#fit-target').selectOption('sine'); await page.locator('#fit-count').selectOption('4');
    await page.locator('#fit-activation').selectOption('hardsigmoid'); await slider('fit-x', .75);
    await check();
    assert.equal(await page.locator('#fit-activation-formula').textContent(), 'Hard Sigmoid(z) = clamp(z / 6 + 0.5, 0, 1)');
    await page.screenshot({path: '/tmp/activation-functions-hard-sigmoid.png'});
    await page.locator('#fit-activation').selectOption('sigmoid');
    await page.screenshot({path: '/tmp/nonlinear-fit-sigmoid.png'});
    await page.locator('#source-toggle').click();
    assert(await page.locator('#source-dialog').isVisible());
    assert.match(await page.locator('#source-dialog').textContent(), /not full neural-network training/);
    await page.locator('#close-source').click();
    await page.locator('#fit-activation').selectOption('relu');
    await page.locator('#fit-target').selectOption('bump');
    await page.locator('.fit-options summary').click();
    for (const width of [390, 320]) {
      await page.setViewportSize({width, height: 844});
      await page.waitForFunction(() => {
        const svg = document.getElementById('fit-result-plot');
        return Math.abs(svg.viewBox.baseVal.width - Math.max(260, svg.getBoundingClientRect().width)) < .1;
      });
      await check();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      for (const id of ['model-navigation', 'fit-activation', 'fit-count', 'fit-reset', 'source-toggle']) {
        const b = await page.locator('#' + id).boundingBox(); assert(b.x >= 0 && b.x + b.width <= width);
      }
      await page.screenshot({path: `/tmp/nonlinear-fit-mobile-${width}.png`});
      await page.locator('[data-unit="3"]').scrollIntoViewIfNeeded(); await page.locator('[data-unit="3"]').click(); await check();
      await page.locator('#fit-close-editor').scrollIntoViewIfNeeded(); await page.locator('#fit-close-editor').click();
      await page.locator('.fit-options summary').scrollIntoViewIfNeeded(); await page.locator('.fit-options summary').click();
      for (const id of ['fit-target', 'fit-refit']) {
        const b = await page.locator('#' + id).boundingBox(); assert(b.x >= 0 && b.x + b.width <= width);
      }
      await page.locator('.fit-options summary').click();
    }
    assert.deepEqual(errors, []); assert.deepEqual(requests, []);
    console.log('PASS activation-functions browser: visible three-choice menu, consistent formulas, 54 reference fits, sum/probe/editor and offline desktop/mobile');
  } finally { await browser.close(); }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
