const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const {compute} = require('./transformer-math');
async function main() {
  const browser = await chromium.launch(process.env.CHROME_BIN ? {executablePath: process.env.CHROME_BIN} : {channel: 'chrome'});
  try {
    const page = await browser.newPage({viewport: {width: 1600, height: 1100}, reducedMotion: 'reduce', acceptDownloads: true});
    const errors = [], external = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => { if (/^https?:/.test(request.url())) external.push(request.url()); });
    const entry = pathToFileURL(path.join(__dirname, 'demos/transformer/index.html')).href;
    await page.goto(pathToFileURL(path.join(__dirname, 'demos/transformer-encoder/index.html')).href);
    await page.waitForURL(entry);
    await page.waitForFunction(() => document.getElementById('attention-graph')?.dataset.ready === 'true');
    const original = await page.evaluate(() => JSON.stringify(ATTENTION_EXAMPLE)), example = JSON.parse(original), expected = compute(example);
    const column = v => v.map(x => [x]), columns = v => v[0].map((_, d) => v.map(x => x[d]));
    const values = id => page.locator(`[data-matrix="${id}"]`).evaluate(node => JSON.parse(node.dataset.values));
    function close(a, b) {
      assert.equal(a.length, b.length);
      a.forEach((row, i) => row.forEach((x, d) => assert(Math.abs(x - b[i][d]) < 1e-12)));
    }
    async function geometry() {
      const issues = await page.locator('.attention-diagram').evaluate(root => {
        const inverse = root.getCTM().inverse(), errors = [];
        function bounds(node) {
          const b = node.getBBox(), m = inverse.multiply(node.getCTM()), p = new DOMPoint(b.x, b.y).matrixTransform(m);
          return {x: p.x, y: p.y, width: b.width, height: b.height};
        }
        const labels = [...root.querySelectorAll('text')].map(node => ({...bounds(node), value: node.textContent}));
        for (const s of root.querySelectorAll('[data-part]')) {
          const frame = bounds(root.querySelector(`[data-frame="${s.dataset.part}"]`));
          for (const text of s.querySelectorAll('text')) {
            const b = bounds(text);
            if (b.x < frame.x - 2 || b.y < frame.y - 2 || b.x + b.width > frame.x + frame.width + 2 ||
                b.y + b.height > frame.y + frame.height + 2) errors.push('Text outside card: ' + s.dataset.part + ' / ' + text.textContent);
          }
        }
        for (const [i, a] of labels.entries()) for (const b of labels.slice(i + 1)) {
          if (a.x + 1 < b.x + b.width && b.x + 1 < a.x + a.width && a.y + 1 < b.y + b.height && b.y + 1 < a.y + a.height) {
            errors.push('Text overlap: ' + a.value + ' / ' + b.value);
          }
        }
        for (const edge of root.querySelectorAll('.lesson-edge')) {
          const m = inverse.multiply(edge.getCTM()), kind = edge.dataset.kind;
          if (getComputedStyle(edge).fill !== 'none') errors.push('Filled curve');
          if (/[LHQAZ]/.test(edge.getAttribute('d'))) errors.push('Non-cubic edge');
          const side = edge.dataset.from.startsWith('enc.') ? 'left' : 'right';
          if (edge.dataset.fromSide !== (kind === 'main' ? 'top' : kind === 'memory' ? 'right' : side)) errors.push('Bad departure');
          if (edge.dataset.toSide !== (kind === 'main' ? 'bottom' : kind === 'memory' ? 'left' : side)) errors.push('Bad arrival');
          for (let d = 0; d < edge.getTotalLength(); d += 2) {
            const local = edge.getPointAtLength(d), p = new DOMPoint(local.x, local.y).matrixTransform(m);
            const hit = labels.find(b => p.x > b.x + .5 && p.x < b.x + b.width - .5 && p.y > b.y + .5 && p.y < b.y + b.height - .5);
            if (hit) { errors.push('Edge crosses ' + hit.value + ': ' + edge.dataset.from); break; }
          }
        }
        for (const cell of root.querySelectorAll('.attention-cell')) if (cell.getAttribute('width') !== cell.getAttribute('height')) errors.push('Non-square cell');
        return [...new Set(errors)];
      });
      assert.deepEqual(issues, []);
    }
    const navigation = await page.locator('#model-navigation option').allTextContents();
    assert.equal(navigation.indexOf('Transformer'), navigation.indexOf('Multi-Head Self-Attention') + 1);
    assert(!navigation.includes('Transformer Encoder'), 'Only one Transformer entry');
    assert.equal(await page.title(), 'Transformer · ML Visualization');
    assert.equal(await page.locator('.attention-stage-toggle').count(), 14);
    assert.equal(await page.locator('.lesson-edge.residual').count(), 5);
    assert.equal(await page.locator('.lesson-edge.memory').getAttribute('data-from'), 'enc.norm2');
    assert.equal(await page.locator('.lesson-edge.memory').getAttribute('data-to'), 'dec.cross');
    for (const [id, vectors] of [
      ['enc.input', expected.source.inputs], ['enc.norm2', expected.source.outputs], ['dec.input', expected.inputs],
      ['dec.norm1', expected.hidden1], ['dec.cross', expected.cross.outputs], ['dec.norm3', expected.outputs],
      ['vocabulary', expected.logits], ['probabilities', expected.probabilities],
    ]) close(await values('stage.' + id), columns(vectors));
    await geometry(); await page.screenshot({path: '/tmp/transformer-overview.png'});
    const stages = ['dec.self', 'dec.cross', 'dec.norm1', 'dec.norm2', 'dec.norm3', 'dec.ffn',
      'enc.self', 'enc.norm1', 'enc.norm2', 'enc.ffn', 'enc.input', 'dec.input', 'vocabulary', 'probabilities'];
    for (const id of stages) {
      await page.locator('#attention-fit').click();
      const header = page.locator(`.attention-stage-toggle[data-stage="${id}"]`), before = await header.boundingBox();
      const zoom = await page.locator('#attention-zoom').textContent();
      await header.press('Enter');
      const after = await header.boundingBox();
      assert(Math.abs(before.x - after.x) < 1 && Math.abs(before.y - after.y) < 1, 'Local expansion is anchored');
      assert.equal(await page.locator('#attention-zoom').textContent(), zoom);
      await geometry();
    }
    assert.equal(await page.locator('.attention-stage-toggle[aria-expanded="true"]').count(), 14);
    assert.equal(await page.locator('[data-part="dec.cross"]').getAttribute('data-query-producer'), 'dec.norm1');
    assert.equal(await page.locator('[data-part="dec.cross"]').getAttribute('data-memory-producer'), 'enc.norm2');
    assert.equal(await page.locator('[data-part="dec.self"]').getAttribute('data-causal'), 'true');
    assert.equal(await page.locator('[data-part="dec.cross"]').getAttribute('data-causal'), 'false');
    close(await values('dec.self.mask'), [[1, 1, 1], [0, 1, 1], [0, 0, 1]]);
    for (const [i, query] of expected.queries.entries()) {
      await page.locator('#query-choice').selectOption(query.id);
      close(await values('dec.self.weights'), column(expected.masked.heads[0].reads[i].weights));
      close(await values('dec.cross.q'), column(expected.cross.heads[0].Q[i]));
      close(await values('dec.cross.KT'), expected.cross.heads[0].K);
      close(await values('readout.input'), column(expected.outputs[i]));
      close(await values('readout.logits'), column(expected.logits[i]));
      close(await values('probabilities.vector'), column(expected.probabilities[i]));
      const allowed = JSON.parse(await page.locator('[data-matrix="dec.self.masked-scores"]').getAttribute('data-allowed'));
      assert.deepEqual(allowed, [0, 1, 2].map(key => key <= i));
      const maskedValues = await values('dec.self.masked-scores');
      maskedValues.forEach((row, key) => {
        if (key > i) assert.equal(row[0], null, 'Nonfinite masked scores are explicit, never a finite placeholder');
        else assert(Math.abs(row[0] - expected.masked.heads[0].reads[i].scores[key]) < 1e-12);
      });
      assert.equal(await page.locator('[data-matrix="dec.self.masked-scores"] [data-masked="true"]').count(), 2 - i);
      for (const [id, bypass, sum, norms] of [
        ['enc.norm1', expected.source.inputs, expected.source.residual1, expected.source.norm1],
        ['enc.norm2', expected.source.hidden, expected.source.residual2, expected.source.norm2],
        ['dec.norm1', expected.inputs, expected.residual1, expected.norm1],
        ['dec.norm2', expected.hidden1, expected.residual2, expected.norm2],
        ['dec.norm3', expected.hidden2, expected.residual3, expected.norm3],
      ]) {
        close(await values(id + '.bypass'), column(bypass[i]));
        close(await values(id + '.sum'), column(sum[i]));
        close(await values(id + '.output'), column(norms[i].output));
        assert.equal(await page.locator(`[data-part="${id}"]`).getAttribute('data-normalization-axis'), 'features');
      }
      assert.equal(await page.locator('.attention-stage-toggle[aria-expanded="true"]').count(), 14);
      await geometry();
    }
    for (const side of ['enc', 'dec']) for (const layer of [1, 2]) {
      const ids = layer === 1 ? [side + '.ffn.W1', side + '.ffn.input', side + '.ffn.b1', side + '.ffn.hidden'] :
        [side + '.ffn.W2', side + '.ffn.r2', side + '.ffn.b2', side + '.ffn.output'];
      const grids = await page.evaluate(ids => ids.map(id => {
        const node = document.querySelector(`[data-matrix="${id}"]`);
        return {shape: node.dataset.shape.split(',').map(Number), cell: node.querySelector('.attention-cell').getAttribute('width')};
      }), ids);
      assert.equal(grids[0].shape[1], grids[1].shape[0]); assert.equal(grids[0].shape[0], grids[3].shape[0]);
      assert.equal(grids[2].shape[0], grids[3].shape[0]); assert(grids.every(g => g.cell === grids[0].cell));
    }
    await page.locator('#attention-fit').click(); await page.screenshot({path: '/tmp/transformer-expanded.png'});
    const download = page.waitForEvent('download'); await page.locator('#attention-export').click();
    const exported = fs.readFileSync(await (await download).path(), 'utf8');
    assert(exported.includes('data-part="dec.cross"') && exported.includes('data-matrix="dec.self.mask"'));
    assert(exported.includes('data-matrix="readout.W"') && exported.includes('math-subscript') && exported.includes('fill: none'));
    for (const width of [390, 320]) {
      await page.setViewportSize({width, height: 844}); await page.locator('#attention-fit').click();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      const bad = await page.locator('.appbar button,.appbar select').evaluateAll(nodes => nodes.some(node => {
        if (node.hidden) return false; const r = node.getBoundingClientRect(); return r.x < 0 || r.right > innerWidth;
      }));
      assert.equal(bad, false); await geometry(); await page.screenshot({path: `/tmp/transformer-${width}.png`});
      await page.locator('#source-toggle').click(); const dialog = await page.locator('#source-dialog').boundingBox();
      assert(dialog.x >= 0 && dialog.x + dialog.width <= width && dialog.y >= 0 && dialog.y + dialog.height <= 844);
      await page.keyboard.press('Escape');
    }
    for (const id of stages.reverse()) {
      await page.locator(`.attention-stage-toggle[data-stage="${id}"]`).press('Space'); await geometry();
    }
    assert.equal(await page.locator('.attention-stage-toggle[aria-expanded="true"]').count(), 0);
    assert.equal(await page.evaluate(() => JSON.stringify(ATTENTION_EXAMPLE)), original);
    assert.deepEqual(errors, []); assert.deepEqual(external, []);
    console.log('PASS Transformer browser: old URL redirect, encoder/decoder towers, causal mask, memory-to-K/V, decoder-to-Q, five bypasses, fourteen independent details, matmul, SVG, mobile and offline');
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
