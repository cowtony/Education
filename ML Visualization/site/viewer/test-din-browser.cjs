const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const {compute} = require('./din-math');
async function main() {
  const browser = await chromium.launch(process.env.CHROME_BIN ? {executablePath: process.env.CHROME_BIN} : {channel: 'chrome'});
  try {
    const page = await browser.newPage({viewport: {width: 1440, height: 1020}, reducedMotion: 'reduce', acceptDownloads: true});
    const errors = [], requests = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('requestfailed', r => errors.push(r.url()));
    page.on('request', r => { if (/^https?:/.test(r.url())) requests.push(r.url()); });
    const url = pathToFileURL(path.join(__dirname, 'demos/din/index.html')).href;
    const ready = () => page.waitForFunction(() => document.getElementById('din-graph')?.dataset.ready === 'true');
    await page.goto(url); await ready(); await page.evaluate(() => document.fonts.ready);
    const fixture = await page.evaluate(() => JSON.stringify(DIN_EXAMPLE)), example = JSON.parse(fixture);
    const matrices = id => page.locator(`[data-matrix="${id}"]`).evaluate(n => JSON.parse(n.dataset.values));
    function close(actual, expected) {
      if (Array.isArray(expected)) { assert.equal(actual.length, expected.length); expected.forEach((x, i) => close(actual[i], x)); }
      else assert(Math.abs(actual - expected) < 1e-12, `${actual} != ${expected}`);
    }
    async function geometry() {
      return page.locator('.din-diagram').evaluate(root => {
        const inverse = root.getCTM().inverse(), problems = [];
        function bounds(n) {
          const b = n.getBBox(), m = inverse.multiply(n.getCTM()), p = new DOMPoint(b.x, b.y).matrixTransform(m);
          return {x: p.x, y: p.y, width: b.width, height: b.height, text: n.textContent};
        }
        const labels = [...root.querySelectorAll('text')].map(bounds);
        const intersect = (a, b) => a.x + 1 < b.x + b.width && b.x + 1 < a.x + a.width &&
          a.y + 1 < b.y + b.height && b.y + 1 < a.y + a.height;
        for (let i = 0; i < labels.length; i++) for (const b of labels.slice(i + 1)) {
          const a = labels[i]; if (intersect(a, b)) problems.push('Text overlap: ' + a.text + ' / ' + b.text);
        }
        for (const e of root.querySelectorAll('.lesson-edge')) {
          if (getComputedStyle(e).fill !== 'none') problems.push('Filled connection');
          if (/[LHQAZ]/.test(e.getAttribute('d'))) problems.push('Non-cubic connection');
          const m = inverse.multiply(e.getCTM()), length = e.getTotalLength();
          for (let d = 0; d <= length; d += 3) {
            const local = e.getPointAtLength(d), p = new DOMPoint(local.x, local.y).matrixTransform(m);
            const hit = labels.find(b => p.x > b.x + .5 && p.x < b.x + b.width - .5 &&
              p.y > b.y + .5 && p.y < b.y + b.height - .5);
            if (hit) { problems.push('Line crosses text: ' + hit.text + ' on ' + e.dataset.from + ' -> ' + e.dataset.to); break; }
          }
          for (const [side, at, near] of [[e.dataset.fromSide, 0, 1], [e.dataset.toSide, length, length - 1]]) {
            const a = e.getPointAtLength(at), b = e.getPointAtLength(near);
            if (['top', 'bottom'].includes(side) ? Math.abs(a.x - b.x) > .15 : Math.abs(a.y - b.y) > .15) problems.push('Non-normal docking');
          }
        }
        for (const m of root.querySelectorAll('[data-matrix]')) {
          const v = JSON.parse(m.dataset.values), cells = [...m.querySelectorAll('.attention-cell')];
          if (m.dataset.shape !== v.length + ',' + v[0].length) problems.push('Wrong matrix shape: ' + m.dataset.matrix);
          if (cells.length !== v.length * v[0].length) problems.push('Wrong matrix cells');
          for (const c of cells) if (c.getAttribute('width') !== c.getAttribute('height')) problems.push('Nonsquare cell');
        }
        return [...new Set(problems)];
      });
    }
    const navigation = await page.locator('#model-navigation option').allTextContents();
    assert.equal(navigation.indexOf('DIN'), navigation.indexOf('Attention') + 1);
    assert.equal(navigation.indexOf('Self-Attention'), navigation.indexOf('DIN') + 1);
    assert.equal(await page.locator('.din-stage-toggle').count(), 5);
    assert.equal(await page.locator('[data-matrix="E"]').count(), 1);
    assert.equal(await page.locator('.din-behavior').count(), 4);
    assert.equal(await page.locator('.din-weight[data-parameter-ref="unit"]').count(), 4);
    await page.screenshot({path: '/tmp/din-overview.png'});
    assert.deepEqual(await geometry(), []);
    for (const id of example.candidates) {
      await page.locator('#candidate-choice').selectOption(String(id));
      const r = compute(example, id);
      assert.equal(await page.locator('.din-diagram').getAttribute('data-candidate-id'), String(id));
      close(await matrices('q'), r.q.map(x => [x]));
      close(await matrices('interest'), r.interest.map(x => [x]));
      close(await page.locator('.din-weight').evaluateAll(nodes => nodes.map(n => Number(n.dataset.weight))), r.weights);
      close(+(await page.locator('[data-part="prediction"]').getAttribute('data-probability')), r.probability);
      assert.equal(await page.evaluate(() => JSON.stringify(DIN_EXAMPLE)), fixture);
    }
    await page.screenshot({path: '/tmp/din-coffee.png'});
    for (const id of ['unit', 'pool', 'embeddings', 'concat', 'prediction']) {
      await page.locator('#din-fit').click();
      const header = page.locator(`[data-stage="${id}"]`), before = await header.boundingBox();
      const zoom = await page.locator('#din-zoom').textContent();
      await header.press('Enter');
      const after = await header.boundingBox();
      assert(Math.abs(before.x - after.x) < 1 && Math.abs(before.y - after.y) < 1, 'Disclosure keeps its header anchor');
      assert.equal(await page.locator('#din-zoom').textContent(), zoom);
      assert.equal(await header.getAttribute('aria-expanded'), 'true');
      assert.deepEqual(await geometry(), []);
    }
    const names = ['unit.W1', 'unit.b1', 'unit.W2', 'unit.b2', 'head.W1', 'head.b1', 'head.W2', 'head.b2'];
    for (const id of names) assert.equal(await page.locator(`[data-matrix="${id}"]`).count(), 1, 'One parameter matrix per definition');
    for (const [W, x, b, y] of [
      ['unit.W1', 'unit.r', 'unit.b1', 'unit.hidden'],
      ['unit.W2', 'unit.s', 'unit.b2', 'unit.a'],
      ['head.W1', 'head.input', 'head.b1', 'head.hidden'],
      ['head.W2', 'head.s', 'head.b2', 'head.logit'],
    ]) {
      const [weights, input, bias, output] = await Promise.all([W, x, b, y].map(matrices));
      assert.equal(weights[0].length, input.length, 'Displayed multiplication inner axes match');
      assert.equal(weights.length, bias.length); assert.equal(weights.length, output.length);
      assert.equal(bias[0].length, 1);
    }
    const [values, weights, interest] = await Promise.all(['pool.H', 'pool.a', 'interest'].map(matrices));
    assert.equal(values[0].length, weights.length); assert.equal(values.length, interest.length);
    await page.locator('#din-fit').click(); await page.screenshot({path: '/tmp/din-expanded.png'});
    for (let index = 0; index < 4; index++) {
      await page.locator(`.din-weight[data-history-index="${index}"]`).press('Enter');
      const r = compute(example, 5);
      close(await matrices('unit.r'), r.uses[index].features.map(x => [x]));
      close(await matrices('unit.a'), [[r.weights[index]]]);
      assert.equal(await page.locator('.din-stage-toggle[aria-expanded="true"]').count(), 5);
      assert.deepEqual(await geometry(), []);
    }
    await page.locator('[data-stage="unit"]').press('Enter');
    assert.equal(await page.locator('.din-stage-toggle[aria-expanded="true"]').count(), 4, 'Collapse only this module');
    await page.locator('[data-stage="unit"]').press('Enter');
    const download = page.waitForEvent('download'); await page.locator('#din-export').click();
    const exported = await download; await exported.saveAs('/tmp/din-export.svg');
    const exportedSVG = fs.readFileSync('/tmp/din-export.svg', 'utf8');
    assert.match(exportedSVG, /data-weight-normalization="none"/); assert(!/\p{Script=Han}/u.test(exportedSVG));
    assert.match(exportedSVG, /baseline-shift="sub"/); assert.match(exportedSVG, /fill:\s*none/);
    const stages = ['prediction', 'concat', 'pool', 'unit', 'embeddings'];
    for (let mask = 0; mask < 32; mask++) {
      await page.evaluate(({stages, mask}) => {
        ModelAtlasDINGlyph.draw(document.querySelector('.din-camera'), DIN_EXAMPLE, 4,
          {open: stages.filter((_, i) => mask & 1 << i), selected: 0});
      }, {stages, mask});
      assert.deepEqual(await geometry(), [], 'Geometry for disclosure mask ' + mask);
    }
    await page.goto(url); await ready();
    await page.locator('#source-toggle').click(); assert(await page.locator('#source-dialog').isVisible());
    await page.locator('#close-source').click();
    for (const width of [390, 320]) {
      await page.setViewportSize({width, height: 844});
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      for (const id of ['model-navigation', 'candidate-choice', 'source-toggle', 'din-fit']) {
        const b = await page.locator('#' + id).boundingBox(); assert(b.x >= 0 && b.x + b.width <= width);
      }
      await page.screenshot({path: `/tmp/din-mobile-${width}.png`});
    }
    assert.deepEqual(errors, []); assert.deepEqual(requests, []);
    console.log('PASS DIN browser: both candidates, independent anchored disclosure, 32 layouts, shared matrices, shapes, SVG and offline desktop/mobile');
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
