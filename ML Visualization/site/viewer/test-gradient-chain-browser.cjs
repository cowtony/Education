const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
async function main() {
  const browser = await chromium.launch(process.env.CHROME_BIN ? {executablePath: process.env.CHROME_BIN} : {channel: 'chrome'});
  try {
    const page = await browser.newPage({viewport: {width: 1500, height: 1100}, reducedMotion: 'reduce'});
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    await page.goto(pathToFileURL(path.join(__dirname, 'demos/backprop/index.html')).href);
    await page.waitForFunction(() => document.getElementById('lesson-graph')?.dataset.ready === 'true');
    const original = await page.evaluate(() => JSON.stringify([TINY_NETWORK_EXAMPLE, BACKPROP_EXAMPLE]));
    const activeNodes = () => page.locator('.scalar-node.on-gradient-chain').evaluateAll(nodes => nodes.map(node => node.dataset.id).sort());
    const edge = (a, b) => page.locator(`.scalar-edge.backward[data-from="backward-${a}"][data-to="backward-${b}"]`);
    const label = (a, b) => page.locator(`.scalar-local[data-from="backward-${a}"][data-to="backward-${b}"]`);
    assert.equal(await label('z2', 'scaled').textContent(), '∂z₂/∂t = 1');
    assert.equal(await label('z2', 'b2').textContent(), '∂z₂/∂b₂ = 1');
    assert.equal(await page.locator('.scalar-local').count(), await page.locator('.scalar-edge.backward').count());
    assert.equal(await page.locator('.scalar-local').evaluateAll(labels => labels.some(l => /^[-−]?1$/.test(l.textContent))), false);
    const camera = await page.locator('#lesson-graph > g').getAttribute('transform');
    await page.locator('.scalar-node[data-id="backward-w"] .scalar-body').click();
    assert.deepEqual(await activeNodes(), ['loss', 'residual', 'prediction', 'z2', 'scaled', 'hidden', 'z1', 's', 'u', 'v', 'w'].map(id => 'backward-' + id).sort());
    assert.equal(await page.locator('.scalar-edge.backward.on-gradient-chain').count(), 11);
    assert.equal(await page.locator('.scalar-local.on-gradient-chain').count(), 11);
    assert.equal(await page.locator('.scalar-arrow.backward.on-gradient-chain').count(), 11);
    assert(await edge('u', 'w').evaluate(e => e.classList.contains('on-gradient-chain')));
    assert(await edge('v', 'w').evaluate(e => e.classList.contains('on-gradient-chain')));
    assert.equal(await page.locator('.scalar-node[data-id="backward-b2"]').evaluate(e => +getComputedStyle(e).opacity < .5), true);
    assert.equal(await page.locator('#lesson-graph > g').getAttribute('transform'), camera, 'Highlighting does not move the graph');
    const overlap = await page.evaluate(() => {
      const panel = document.getElementById('local-rule').getBoundingClientRect();
      return [...document.querySelectorAll('.scalar-node.backward.on-gradient-chain')].some(node => {
        const r = node.getBoundingClientRect(); return r.left < panel.right && r.right > panel.left && r.top < panel.bottom && r.bottom > panel.top;
      });
    });
    assert.equal(overlap, false, 'Local rule panel leaves the highlighted backward chain visible');
    await page.screenshot({path: '/tmp/gradient-chain-w1.png'});
    await page.locator('#close-rule').click();
    assert.equal((await activeNodes()).length, 11, 'Closing the explanation keeps the trace');
    await page.locator('#sgd-step').click();
    assert.equal((await activeNodes()).length, 11, 'Trace survives numerical updates without reopening the panel');
    assert.equal(await page.locator('#local-rule').isVisible(), false);
    await label('z2', 'b2').press('Enter');
    const biasChain = ['loss', 'residual', 'prediction', 'z2', 'b2'].map(id => 'backward-' + id).sort();
    assert.deepEqual(await activeNodes(), biasChain);
    assert.equal(await page.locator('.scalar-local.on-gradient-chain').count(), 4);
    await page.screenshot({path: '/tmp/gradient-chain-b2.png'});
    await page.keyboard.press('Escape');
    assert.deepEqual(await activeNodes(), []);
    assert.equal(await page.locator('.scalar-flow.has-gradient-trace').count(), 0);
    await page.locator('.scalar-node[data-id="backward-b2"]').press('Space');
    assert.deepEqual(await activeNodes(), biasChain);
    await page.locator('#lesson-graph').click({position: {x: 10, y: 10}});
    assert.deepEqual(await activeNodes(), []);
    await page.locator('#scalar-weight').fill('-1');
    await page.locator('.scalar-node[data-id="backward-w"]').press('Enter');
    assert.equal((await activeNodes()).length, 11, 'Zero local derivative remains visible in the actual dependency chain');
    assert.equal(Number(await edge('hidden', 'z1').getAttribute('data-local')), 0);
    await page.keyboard.press('Escape');
    await page.locator('#sgd-reset').click();
    for (const width of [390, 320]) {
      await page.setViewportSize({width, height: 844}); await page.waitForTimeout(150);
      await page.locator('.scalar-node[data-id="backward-b2"]').press('Enter');
      assert.deepEqual(await activeNodes(), biasChain);
      const r = await page.locator('#local-rule').boundingBox();
      assert(r.x >= 0 && r.x + r.width <= width && r.y + r.height <= 844);
      await page.screenshot({path: `/tmp/gradient-chain-${width}.png`});
      await page.keyboard.press('Escape');
    }
    assert.equal(await page.evaluate(() => JSON.stringify([TINY_NETWORK_EXAMPLE, BACKPROP_EXAMPLE])), original);
    assert.deepEqual(errors, []);
    console.log('PASS gradient chains: named output/operand derivatives, all shared paths, branch isolation, persistent selection, keyboard/clear and mobile');
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
