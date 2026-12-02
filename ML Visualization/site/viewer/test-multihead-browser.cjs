const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const {pathToFileURL} = require('node:url');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const {compute} = require('./multihead-math');
async function main() {
  const browser = await chromium.launch(process.env.CHROME_BIN ? {executablePath: process.env.CHROME_BIN} : {channel: 'chrome'});
  try {
    const page = await browser.newPage({viewport: {width: 1500, height: 1100}, reducedMotion: 'reduce'});
    const errors = [], external = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => { if (/^https?:/.test(request.url())) external.push(request.url()); });
    await page.goto(pathToFileURL(path.join(__dirname, 'demos/multihead-attention/index.html')).href);
    await page.waitForFunction(() => document.getElementById('attention-graph')?.dataset.ready === 'true');
    const original = await page.evaluate(() => JSON.stringify(ATTENTION_EXAMPLE)), example = JSON.parse(original), expected = compute(example);
    const values = id => page.locator(`[data-matrix="${id}"]`).evaluate(node => JSON.parse(node.dataset.values));
    const column = vector => vector.map(value => [value]);
    function close(actual, expected) {
      assert.equal(actual.length, expected.length);
      actual.forEach((row, i) => row.forEach((value, j) => assert(Math.abs(value - expected[i][j]) < 1e-12)));
    }
    async function geometry() {
      const issues = await page.locator('.attention-diagram').evaluate(root => {
        const inverse = root.getCTM().inverse(), errors = [];
        function bounds(node) {
          const b = node.getBBox(), m = inverse.multiply(node.getCTM()), p = new DOMPoint(b.x, b.y).matrixTransform(m);
          return {x: p.x, y: p.y, width: b.width, height: b.height};
        }
        const labels = [...root.querySelectorAll('text')].map(node => ({...bounds(node), value: node.textContent}));
        for (const [i, a] of labels.entries()) for (const b of labels.slice(i + 1)) {
          if (a.x + 1 < b.x + b.width && b.x + 1 < a.x + a.width && a.y + 1 < b.y + b.height && b.y + 1 < a.y + a.height) errors.push('Text overlap: ' + a.value + ' / ' + b.value);
        }
        for (const edge of root.querySelectorAll('.lesson-edge')) {
          const m = inverse.multiply(edge.getCTM());
          if (getComputedStyle(edge).fill !== 'none') errors.push('Filled curve');
          if (/[LHQAZ]/.test(edge.getAttribute('d'))) errors.push('Non-cubic route');
          if (edge.dataset.fromSide !== (edge.dataset.kind === 'embedding' ? 'right' : 'top')) errors.push('Departure not normal');
          if (edge.dataset.toSide !== (edge.dataset.kind === 'embedding' ? 'left' : 'bottom')) errors.push('Arrival not normal');
          for (let d = 0; d < edge.getTotalLength(); d += 2) {
            const local = edge.getPointAtLength(d), p = new DOMPoint(local.x, local.y).matrixTransform(m);
            const hit = labels.find(b => p.x > b.x + .5 && p.x < b.x + b.width - .5 && p.y > b.y + .5 && p.y < b.y + b.height - .5);
            if (hit) { errors.push('Route crosses ' + hit.value + ': ' + edge.dataset.from); break; }
          }
        }
        for (const cell of root.querySelectorAll('.attention-cell')) if (cell.getAttribute('width') !== cell.getAttribute('height')) errors.push('Non-square cell');
        for (const port of root.querySelectorAll('.mha-use-port')) {
          const cells = [...root.querySelectorAll(`[data-matrix="${port.dataset.parameter}"] .attention-cell`)];
          const first = bounds(cells[0]), last = bounds(cells.at(-1));
          const x = +port.getAttribute('cx'), y = +port.getAttribute('cy');
          if (x <= first.x || x >= last.x + last.width || Math.abs(y - last.y - last.height) > .001) errors.push('Port misses parameter grid');
        }
        return [...new Set(errors)];
      });
      assert.deepEqual(issues, []);
    }
    const navigation = await page.locator('#model-navigation option').allTextContents();
    assert.equal(navigation.indexOf('Multi-Head Self-Attention'), navigation.indexOf('Self-Attention') + 1);
    assert.equal(await page.locator('.attention-stage-toggle[aria-expanded="true"]').count(), 0, 'Head arithmetic starts collapsed');
    assert.equal(await page.locator('.attention-word').count(), 3, 'X is drawn only once');
    assert.equal(await page.locator('.mha-use-port').count(), 21);
    assert.equal(await page.locator('[data-part="output.0"] .mha-vector-title .math-subscript').textContent(), '1');
    for (const head of example.heads) for (const parameter of Object.values(head.projections)) {
      assert.equal(await page.locator(`[data-matrix="${parameter.id}"]`).count(), 1);
      close(await values(parameter.id), parameter.values);
    }
    assert.equal(await page.locator('[data-matrix="W_O"]').count(), 1);
    close(await values('W_O'), example.outputProjection.values);
    for (let i = 0; i < 3; i++) {
      close(await values('x.' + i), column(expected.inputs[i]));
      for (let head = 0; head < 2; head++) close(await values('context.' + head + '.' + i), column(expected.heads[head].contexts[i]));
      close(await values('concat.' + i), column(expected.concatenated[i]));
      close(await values('output.' + i), column(expected.outputs[i]));
      assert.equal(await page.locator(`[data-part="concat.${i}"]`).getAttribute('data-head-order'), '0,1');
      const colors = await page.locator(`[data-matrix="concat.${i}"] .attention-cell`).evaluateAll(nodes => nodes.map(node => getComputedStyle(node).fill));
      assert.equal(colors[0], colors[1]); assert.equal(colors[2], colors[3]); assert.notEqual(colors[0], colors[2]);
    }
    await geometry(); await page.screenshot({path: '/tmp/multihead-overview.png'});
    for (const stage of ['head.0', 'head.1', 'output-projection']) {
      await page.locator('#attention-fit').click();
      const header = page.locator(`.attention-stage-toggle[data-stage="${stage}"]`), before = await header.boundingBox();
      const zoom = await page.locator('#attention-zoom').textContent();
      if (stage.startsWith('head.')) await page.locator(`[data-matrix="W_Q${+stage.at(-1) + 1}"]`).click();
      else await header.press('Enter');
      const after = await header.boundingBox();
      assert(Math.abs(before.x - after.x) < 1 && Math.abs(before.y - after.y) < 1, 'Disclosure stays anchored');
      assert.equal(await page.locator('#attention-zoom').textContent(), zoom);
      await geometry();
    }
    assert.equal(await page.locator('.attention-stage-toggle[aria-expanded="true"]').count(), 3);
    for (const [index, query] of expected.queries.entries()) {
      await page.locator(`[data-part="concat.${index}"]`).press('Enter');
      assert.equal(await page.locator('#query-choice').inputValue(), query.id);
      for (let head = 0; head < 2; head++) {
        close(await values('weights.' + head), column(expected.heads[head].reads[index].weights));
        close(await values('q.' + head), column(expected.heads[head].Q[index]));
        close(await values('read-context.' + head), column(expected.heads[head].contexts[index]));
      }
      close(await values('output-z'), column(expected.concatenated[index]));
      close(await values('output-y'), column(expected.outputs[index]));
      for (let i = 0; i < 3; i++) close(await values('output.' + i), column(expected.outputs[i]));
      assert.equal(await page.locator('.attention-stage-toggle[aria-expanded="true"]').count(), 3);
      await geometry();
    }
    for (const [w, x, y] of [['W_O', 'output-z', 'output-y']]) {
      const shapes = await page.evaluate(ids => ids.map(id => document.querySelector(`[data-matrix="${id}"]`).dataset.shape.split(',').map(Number)), [w, x, y]);
      assert.equal(shapes[0][1], shapes[1][0]); assert.equal(shapes[0][0], shapes[2][0]);
      assert.equal(shapes[1][1], shapes[2][1]);
    }
    await page.locator('#attention-fit').click(); await page.screenshot({path: '/tmp/multihead-expanded.png'});
    const download = page.waitForEvent('download'); await page.locator('#attention-export').click();
    const exported = fs.readFileSync(await (await download).path(), 'utf8');
    assert(exported.includes('data-matrix="W_O"') && exported.includes('math-subscript') && exported.includes('fill: none'));
    assert.equal((exported.match(/data-matrix="W_[QKV][12]"/g) || []).length, 6);
    for (const width of [390, 320]) {
      await page.setViewportSize({width, height: 844}); await page.locator('#attention-fit').click();
      const overflow = await page.locator('.appbar button,.appbar select').evaluateAll(nodes => nodes.some(node => {
        if (node.hidden) return false;
        const r = node.getBoundingClientRect(); return r.x < 0 || r.right > innerWidth;
      }));
      assert.equal(overflow, false);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await geometry(); await page.screenshot({path: `/tmp/multihead-${width}.png`});
      await page.locator('#source-toggle').click();
      const dialog = await page.locator('#source-dialog').boundingBox();
      assert(dialog.x >= 0 && dialog.x + dialog.width <= width && dialog.y >= 0 && dialog.y + dialog.height <= 844);
      await page.keyboard.press('Escape');
    }
    for (const stage of ['output-projection', 'head.1', 'head.0']) {
      await page.locator(`.attention-stage-toggle[data-stage="${stage}"]`).press('Space'); await geometry();
    }
    assert.equal(await page.locator('.attention-stage-toggle[aria-expanded="true"]').count(), 0);
    assert.equal(await page.evaluate(() => JSON.stringify(ATTENTION_EXAMPLE)), original);
    assert.deepEqual(errors, []); assert.deepEqual(external, []);
    console.log('PASS multi-head browser: six independent W grids, one X/W_O, position-wise concat colors, numerical details, anchored disclosure, SVG, mobile and offline');
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
