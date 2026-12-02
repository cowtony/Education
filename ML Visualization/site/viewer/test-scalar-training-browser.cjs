const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const {create, advance, TICK_MS, PLAY_STEPS} = require('./scalar-training');
const {sharedScalar} = require('./backprop-math');

async function main() {
  const browser = await chromium.launch(process.env.CHROME_BIN ? {executablePath: process.env.CHROME_BIN} : {channel: 'chrome'});
  try {
    const page = await browser.newPage({viewport: {width: 1500, height: 1100}, reducedMotion: 'reduce'});
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(pathToFileURL(path.join(__dirname, 'demos/backprop/index.html')).href);
    await page.waitForFunction(() => document.getElementById('lesson-graph')?.dataset.ready === 'true');
    await page.clock.install();
    const fixture = await page.evaluate(() => ({...TINY_NETWORK_EXAMPLE}));
    const original = await page.evaluate(() => JSON.stringify([TINY_NETWORK_EXAMPLE, BACKPROP_EXAMPLE]));
    const step = async () => Number(await page.locator('#sgd-report').getAttribute('data-step'));
    const playing = async () => (await page.locator('#sgd-play').getAttribute('aria-pressed')) === 'true';
    const close = (a, b) => assert(Math.abs(a - b) < 1e-10 * Math.max(1, Math.abs(b)), `${a} != ${b}`);
    async function checkState(state) {
      assert.equal(await step(), state.step);
      const result = sharedScalar(state.input);
      for (const [key, value] of Object.entries(result.values)) {
        close(Number(await page.locator(`.scalar-node[data-id="forward-${key}"]`).getAttribute('data-value')), value);
        close(Number(await page.locator(`.scalar-node[data-id="backward-${key}"]`).getAttribute('data-value')), result.gradients[key]);
      }
      const history = JSON.parse(await page.locator('#sgd-loss-chart').getAttribute('data-losses'));
      assert.deepEqual(history.map(p => p.step), state.history.map(p => p.step));
      history.forEach((p, i) => close(p.loss, state.history[i].loss)); // exp can differ by an ulp across engines.
    }
    let expected = create(fixture);
    await checkState(expected);
    assert.equal(await page.locator('.scalar-node.backward .math-subscript').count(), Object.keys(sharedScalar(fixture).values).length - 1);
    assert.equal(await page.locator('.scalar-node[data-id="backward-loss"] .scalar-seed-value').textContent(), '∂L/∂L = 1');
    const sub = page.locator('.scalar-node[data-key="s"].backward .math-subscript');
    assert.equal(await sub.textContent(), 's'); assert.equal(await sub.getAttribute('baseline-shift'), 'sub');
    assert(!(await page.locator('.scalar-node.backward .scalar-name').allTextContents()).some(text => text.includes('_')));
    assert.equal(await page.locator('#gradient-notation sub').textContent(), 'v');
    await page.clock.runFor(5000); assert.equal(await step(), 0, 'No auto-start');
    const camera = await page.locator('#lesson-graph > g').getAttribute('transform');
    await page.locator('#sgd-step').click(); expected = advance(expected); await checkState(expected);
    assert.equal(await page.locator('#lesson-graph > g').getAttribute('transform'), camera);
    assert.deepEqual(await page.locator('#sgd-rate option').allTextContents(), ['0.01', '0.1', '1']);
    assert.equal(await page.locator('#sgd-rate').inputValue(), '0.1');
    assert.match(await page.locator('#sgd-weight').textContent(), /0.25 − 0.1 × \(-0.375\) = 0.2875/);
    assert.match(await page.locator('#sgd-bias').textContent(), /0.25 − 0.1 × \(-0.125\) = 0.2625/);
    assert.match(await page.locator('#sgd-outputWeight').textContent(), /0.5 − 0.1 × \(-0.25\) = 0.525/);
    assert.match(await page.locator('#sgd-outputBias').textContent(), /-0.5 − 0.1 × \(-0.25\) = -0.475/);
    assert.equal(await page.locator('.scalar-node.parameter-updated').count(), 5);
    await page.screenshot({path: '/tmp/sgd-first-step.png'});
    await page.locator('#sgd-play').click(); expected = advance(expected); assert(await playing());
    await page.clock.runFor(2 * TICK_MS + 50);
    expected = advance(advance(expected)); await checkState(expected);
    await page.locator('#sgd-play').click(); assert(!await playing());
    await page.clock.runFor(5 * TICK_MS); await checkState(expected);
    await page.locator('#sgd-play').click(); expected = advance(expected);
    await page.clock.runFor((PLAY_STEPS + 2) * TICK_MS);
    for (let i = 1; i < PLAY_STEPS; i++) expected = advance(expected);
    await checkState(expected); assert(!await playing(), 'A burst is bounded to ten updates');
    await page.locator('#sgd-reset').click(); expected = create(fixture); await checkState(expected);
    assert.equal(await page.locator('#scalar-weight').inputValue(), '0.25');
    await page.locator('#sgd-play').click(); expected = advance(expected);
    await page.locator('.scalar-node[data-id="backward-w"]').click(); assert(!await playing(), 'Inspection pauses playback');
    await page.clock.runFor(TICK_MS * 2); await checkState(expected);
    assert.equal(await page.locator('#rule-content sub').count() > 0, true);
    await page.keyboard.press('Escape');
    await page.locator('#sgd-play').click();
    await page.locator('#sgd-rate').selectOption('1');
    assert(!await playing());
    await page.locator('#sgd-reset').click(); expected = create(fixture, 1);
    await page.locator('#sgd-step').click(); expected = advance(expected); await checkState(expected);
    await page.locator('#sgd-play').click(); expected = advance(expected);
    await page.locator('#source-toggle').click(); assert(!await playing());
    await page.clock.runFor(TICK_MS * 2); await checkState(expected);
    await page.keyboard.press('Escape');
    await page.locator('#sgd-play').click(); expected = advance(expected);
    await page.locator('#show-rnn').click();
    await page.clock.runFor(TICK_MS * 2); await page.locator('#show-chain').click(); await checkState(expected); assert(!await playing());
    await page.locator('#sgd-play').click(); expected = advance(expected);
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', {configurable: true, value: true}); document.dispatchEvent(new Event('visibilitychange')); });
    await page.clock.runFor(TICK_MS * 2); await checkState(expected); assert(!await playing());
    await page.evaluate(() => { delete document.hidden; });
    await page.locator('#scalar-weight').fill('2.75'); expected = create({...fixture, weight: 2.75}, 1); await checkState(expected);
    await page.locator('#sgd-play').click(); await page.locator('#sgd-reset').click();
    await page.clock.runFor(TICK_MS * 3); await checkState(create(fixture, 1)); assert(!await playing());
    for (const width of [390, 320]) {
      await page.setViewportSize({width, height: 844}); await page.clock.runFor(200);
      await page.locator('#sgd-step').click();
      const issues = await page.evaluate(() => {
        const errors = [];
        for (const element of document.querySelectorAll('#lesson-controls button,#lesson-controls input,#lesson-controls select,#sgd-report,.learning-footer')) {
          const r = element.getBoundingClientRect();
          if (r.left < -1 || r.right > innerWidth + 1 || r.top < 0 || r.bottom > innerHeight + 1) errors.push('Bounds: ' + element.id);
        }
        if (document.body.scrollHeight > innerHeight + 1) errors.push('Page overflow');
        return errors;
      });
      assert.deepEqual(issues, []);
      await page.screenshot({path: `/tmp/sgd-mobile-${width}.png`});
      await page.locator('#sgd-play').click(); await page.locator('#sgd-play').click(); assert(!await playing());
    }
    assert.equal(await page.evaluate(() => JSON.stringify([TINY_NETWORK_EXAMPLE, BACKPROP_EXAMPLE])), original);
    assert.deepEqual(errors, []);
    console.log('PASS scalar SGD browser: real subscripts, step/play/pause/reset, simultaneous updates, fixed inputs, loss history, cancellation and mobile');
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
