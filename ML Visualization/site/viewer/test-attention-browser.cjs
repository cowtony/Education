const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const {attention, columns, positionEncoding} = require('./attention-math');
const column = vector => vector.map(value => [value]);
async function main() {
  const self = process.argv.includes('--self'), count = self ? 3 : 4;
  const browser = await chromium.launch(process.env.CHROME_BIN ? {executablePath: process.env.CHROME_BIN} : {channel: 'chrome'});
  try {
    const page = await browser.newPage({viewport: {width: 1440, height: 1020}, reducedMotion: 'reduce', acceptDownloads: true});
    const errors = [], requests = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => { if (/^https?:/.test(request.url())) requests.push(request.url()); });
    await page.goto(pathToFileURL(path.join(__dirname, self ? 'demos/self-attention/index.html' : 'demos/attention/index.html')).href);
    await page.waitForFunction(() => document.getElementById('attention-graph')?.dataset.ready === 'true');
    const original = await page.evaluate(() => JSON.stringify(ATTENTION_EXAMPLE)), example = JSON.parse(original);
    const inputGroups = ['source-inputs', ...(self ? [] : ['query-inputs'])];
    const values = id => page.locator(`[data-matrix="${id}"]`).evaluate(node => JSON.parse(node.dataset.values));
    async function presentation() {
      assert.equal(await page.locator('.attention-diagram > .attention-weight-name').count(), 0,
        'Value vectors must not imply that attention coefficients are computed from V');
      assert.equal(await page.locator('[data-part^="weights."] .attention-weight-name').count(), count * 3);
      assert.equal(await page.locator('[data-matrix^="context."]').count(), count, 'Never hide other query outputs');
      assert.equal(await page.locator('[data-matrix^="weights."]').count(), count, 'One weight column per query');
      const dimensions = await page.evaluate(count => {
        const errors = [];
        const check = (id, shape) => {
          const node = document.querySelector(`[data-matrix="${id}"]`);
          if (node?.dataset.shape !== shape) errors.push('Wrong shape: ' + id);
          const values = JSON.parse(node.dataset.values);
          if ([values.length, values[0].length].join(',') !== shape) errors.push('Mislabeled values: ' + id);
        };
        for (const [id, shape] of [['W_Q', '2,4'], ['W_K', '2,4'], ['W_V', '4,4']]) check(id, shape);
        for (let i = 0; i < 3; i++) {
          check('k.' + i, '2,1'); check('v.' + i, '4,1');
          if (document.querySelector(`[data-vector="v.${i}"] .attention-vector-shape`).textContent !== '[4,1]') errors.push('Wrong Value caption');
        }
        for (let i = 0; i < count; i++) {
          check('q.' + i, '2,1'); check('weights.' + i, '3,1'); check('context.' + i, '4,1');
          const caption = document.querySelector(`[data-part="read.${i}"] > .attention-matrix-title`);
          if (caption?.textContent !== '[4,1]') errors.push('Wrong Context caption');
        }
        return errors;
      }, count);
      assert.deepEqual(dimensions, [], 'Rendered shapes, cell values and captions agree at every disclosure depth');
      assert.equal(await page.locator('.attention-diagram > .attention-input-toggle').count(), 0,
        'No detached input title bar');
      for (const id of inputGroups) {
        const corner = await page.locator(`[data-part="${id}"]`).evaluate(group => {
          const frame = group.querySelector('.attention-frame.input-group');
          const control = group.querySelector('.attention-input-toggle');
          const hitbox = control.querySelector('rect');
          const x = +frame.getAttribute('x'), y = +frame.getAttribute('y'), width = +frame.getAttribute('width');
          const buttonX = +hitbox.getAttribute('x'), buttonY = +hitbox.getAttribute('y');
          const symbol = control.querySelector('text');
          return {corner: buttonX >= x + width - 44 && buttonX + +hitbox.getAttribute('width') <= x + width &&
            buttonY >= y && buttonY + +hitbox.getAttribute('height') <= y + 44,
            stage: control.dataset.stage, symbol: symbol.textContent,
            expanded: control.getAttribute('aria-expanded') === 'true'};
        });
        assert(corner.corner, 'Input plus/minus sits inside its group top-right corner');
        assert.equal(corner.stage, id);
        assert.equal(corner.symbol, corner.expanded ? '−' : '+');
      }
      for (const [parameter, output] of [['W_K', 'k.0'], ['W_V', 'v.0'], ['W_Q', 'q.1']]) {
        const colors = await page.evaluate(({parameter, output}) => {
          const matrix = document.querySelector(`[data-matrix="${parameter}"]`);
          const cell = matrix.querySelector('.attention-cell');
          const outputCell = document.querySelector(`[data-matrix="${output}"] .attention-cell`);
          const port = document.querySelector(`.attention-projection-port[data-parameter="${parameter}"]`);
          const style = node => getComputedStyle(node);
          return {parameterClass: matrix.classList.contains('parameter'),
            fill: style(cell).fill, stroke: style(cell).stroke,
            outputFill: style(outputCell).fill, outputStroke: style(outputCell).stroke, portFill: style(port).fill};
        }, {parameter, output});
        assert(colors.parameterClass, 'Matching colors must preserve parameter identity');
        assert.equal(colors.fill, colors.outputFill, parameter + ' matches its output fill');
        assert.equal(colors.stroke, colors.outputStroke, parameter + ' matches its output outline');
        assert.equal(colors.portFill, colors.stroke, parameter + ' use ports match the projection color');
      }
      const portErrors = await page.locator('.attention-diagram').evaluate(root => {
        const inverse = root.getCTM().inverse(), errors = [];
        const inRoot = (node, point) => new DOMPoint(point.x, point.y).matrixTransform(inverse.multiply(node.getCTM()));
        for (const port of root.querySelectorAll('.attention-projection-port')) {
          const cells = [...root.querySelectorAll(`[data-matrix="${port.dataset.parameter}"] .attention-cell`)];
          const first = inRoot(cells[0], {x: +cells[0].getAttribute('x'), y: +cells[0].getAttribute('y')});
          const last = cells.at(-1), end = inRoot(last, {
            x: +last.getAttribute('x') + +last.getAttribute('width'), y: +last.getAttribute('y') + +last.getAttribute('height'),
          });
          const input = port.dataset.port === 'input', x = +port.getAttribute('cx'), y = +port.getAttribute('cy');
          if(Math.abs(x-(first.x+end.x)/2)>1e-7||Math.abs(y-(input?end.y+20:first.y-20))>1e-7)errors.push('Shared port must sit outside the full W matrix');
          for(const use of JSON.parse(port.dataset.uses)) {
            const edge=root.querySelector(`.lesson-edge[data-${input?'to':'from'}="${use}"]`);
            const point=inRoot(edge,edge.getPointAtLength(input?edge.getTotalLength():0));
            if(Math.abs(point.x-x)>.001||Math.abs(point.y-y-(input?3:-3))>.001)errors.push('Projection misses shared junction: '+use);
          }
        }
        return errors;
      });
      assert.deepEqual(portErrors,[],'Projection lines meet shared junctions outside W, not individual cell gaps');
    }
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
          const transform = inverse.multiply(edge.getCTM());
          if (getComputedStyle(edge).fill !== 'none') errors.push('Filled edge');
          if (/[LHQAZ]/.test(edge.getAttribute('d'))) errors.push('Non-cubic route');
          if (edge.dataset.fromSide !== (edge.dataset.kind === 'token-lookup' ? 'right' : 'top')) errors.push('Non-normal departure');
          if (edge.dataset.toSide !== (edge.dataset.kind === 'token-lookup' ? 'left' : 'bottom')) errors.push('Non-normal arrival');
          for (let d = 0; d < edge.getTotalLength(); d += 2) {
            const local = edge.getPointAtLength(d), p = new DOMPoint(local.x, local.y).matrixTransform(transform);
            const hit = labels.find(b => p.x > b.x + .5 && p.x < b.x + b.width - .5 && p.y > b.y + .5 && p.y < b.y + b.height - .5);
            if (hit) { errors.push('Route crosses label: ' + hit.value + ' on ' + edge.dataset.from); break; }
          }
        }
        for (const cell of root.querySelectorAll('.attention-cell')) if (cell.getAttribute('width') !== cell.getAttribute('height')) errors.push('Non-square tensor cell');
        return [...new Set(errors)];
      });
      assert.deepEqual(issues, []);
    }
    const navigation = await page.locator('#model-navigation option').allTextContents();
    assert.deepEqual(await page.locator('.attention-role-legend span').allTextContents(), ['Q asks', 'K matches', 'V supplies content']);
    if (!self) {
      assert.deepEqual(await page.locator('[data-part="query-inputs"] .attention-input-token').allTextContents(), ['a', 'dog', 'ran', 'today']);
      assert.deepEqual(await page.locator('#query-choice option').allTextContents(), ['Query 1 · a', 'Query 2 · dog', 'Query 3 · ran', 'Query 4 · today']);
      assert.match(await page.locator('.attention-footer').textContent(), /same X supply Q, K and V/);
    }
    assert.equal(navigation.indexOf('Seq2Seq'),navigation.indexOf('LSTM')+1);
    assert.equal(navigation.indexOf('Attention'),navigation.indexOf('Seq2Seq')+1);
    assert.equal(navigation.indexOf('DIN'), navigation.indexOf('Attention') + 1);
    assert.equal(navigation.indexOf('Self-Attention'), navigation.indexOf('DIN') + 1);
    assert(!navigation.includes('Positional Encoding'), 'Positions are part of Attention, not a standalone page');
    assert.equal(await page.locator('.attention-input-toggle').count(), inputGroups.length, 'One corner control per input group');
    assert.equal(await page.locator('.attention-input .attention-stage-toggle').count(), 0, 'No per-X disclosure controls');
    assert.equal(await page.locator('.attention-vector').count(), self ? 12 : 17);
    assert.equal(await page.locator('.attention-input-token').count(), self ? 3 : 7, 'Each input retains its word label');
    assert.equal(await page.locator('.attention-word').count(), 0, 'Token lookup detail starts collapsed');
    assert.equal(await page.locator('.lesson-edge.token-lookup').count(), 0);
    assert.equal(await page.locator('.attention-projection-port').count(),6,'One input/output junction pair for each W');
    assert.equal(await page.locator('.attention-projection-stem').count(),6);
    assert.equal(await page.locator('.attention-projection-outline').count(),3);
    if (self) {
      assert.equal(await page.locator('[data-part="query-inputs"]').count(), 0, 'Never duplicate the single input sequence');
      for (let i = 0; i < count; i++) {
        for (const parameter of ['W_Q', 'W_K', 'W_V']) {
          assert.equal(await page.locator(`.lesson-edge[data-to="${parameter}.use.${i}"]`).getAttribute('data-from'), 'x.' + i);
        }
      }
    }
    for (const key of ['W_K', 'W_V', 'W_Q']) {
      assert.equal(await page.locator(`[data-matrix="${key}"]`).count(), 1, 'One stored W, multiple projection applications');
      close(await values(key), example.projections[key]);
    }
    await presentation();
    const roleStyles = await page.evaluate(() => {
      const path = kind => document.querySelector(`.attention-routes > .lesson-edge.${kind}:not(.inactive-query)`);
      return ['query', 'key', 'value', 'weight'].map(kind => {
        const node = path(kind), style = getComputedStyle(node);
        return {kind, stroke: style.stroke, width: Number.parseFloat(style.strokeWidth), dash: style.strokeDasharray,
          alpha: Number(getComputedStyle(document.querySelector(`.attention-routes > .lesson-edge.${kind}.inactive-query`)).opacity)};
      });
    });
    assert.equal(new Set(roleStyles.map(s => s.stroke)).size, 4, 'Q/K/V/weights have distinct semantic colors');
    assert(roleStyles.every(s => s.width >= 1.8 && s.alpha >= .4), 'Selected and peer routes remain legible');
    assert.notEqual(roleStyles.find(s => s.kind === 'key').dash, 'none', 'Dashed K separates matching from Value reads');
    const projectedShape = JSON.parse(JSON.stringify(example.projections.W_V));
    assert.equal(await page.locator('[data-matrix="W_K-x"]').count(), 0, 'Projection matrices are visible without forcing numerical equations open');
    assert.equal(await page.locator('[data-matrix^="read-V."]').count(), 0, 'Overview uses individual vectors, not matrix tables');
    assert.equal(await page.locator('.attention-vector .attention-value').count(), 0, 'Vector overview keeps numeric detail collapsed');
    const allContexts = [];
    for (const [index, query] of example.queries.entries()) {
      const expected = attention(query.vector, example.keys, example.values);
      close(await values('weights.' + index), column(expected.weights));
      close(await values('context.' + index), column(expected.context));
      allContexts.push(await values('context.' + index));
      assert.equal(await page.locator(`.lesson-edge.query[data-query-index="${index}"]`).getAttribute('data-from'), 'q.' + index);
      assert.equal(await page.locator(`.lesson-edge.query[data-query-index="${index}"]`).getAttribute('data-to'), 'weights.' + index);
      assert.equal(await page.locator(`.lesson-edge.weight[data-query-index="${index}"]`).getAttribute('data-from'), 'weights.' + index);
      assert.equal(await page.locator(`.lesson-edge.weight[data-query-index="${index}"]`).getAttribute('data-to'), 'read.' + index);
      for (const kind of ['key', 'value']) {
        assert.equal(await page.locator(`.lesson-edge.${kind}[data-query-index="${index}"]`).count(), 3, 'Each query reads all shared K/V sources');
      }
    }
    for (const [index, query] of example.queries.entries()) {
      await page.locator(`[data-vector="q.${index}"]`).press('Enter');
      assert.equal(await page.locator('#query-choice').inputValue(), query.id);
      assert.equal(await page.locator('.attention-diagram').getAttribute('data-query-index'), String(index + 1));
      assert.equal(await page.locator('.lesson-edge.query:not(.inactive-query)').getAttribute('data-from'), 'q.' + index);
      const expected = attention(query.vector, example.keys, example.values);
      close(await values('weights.' + index), column(expected.weights)); close(await values('context.' + index), column(expected.context));
      for (let i = 0; i < count; i++) close(await values('context.' + i), allContexts[i]);
      close(await values('q.' + index), column(query.vector)); close(await values((self ? 'x.' : 'target.') + index), column(query.input));
      assert.equal(await page.locator('.attention-hero-equation').getAttribute('data-math-source'), `c_:${index + 1} = α_1${index + 1} v_:1 + α_2${index + 1} v_:2 + α_3${index + 1} v_:3 = V α_:${index + 1}`);
      await presentation(); await geometry();
    }
    await page.locator('#query-choice').selectOption(example.initialQuery);
    const viewportControls = await page.locator('.viewport-controls').boundingBox();
    for (const id of inputGroups) {
      const inputControl = await page.locator(`.attention-input-toggle[data-stage="${id}"]`).boundingBox();
      assert(inputControl.x >= viewportControls.x + viewportControls.width ||
        inputControl.y + inputControl.height <= viewportControls.y ||
        viewportControls.y + viewportControls.height <= inputControl.y,
        'Input corner controls must not be covered by viewport controls');
    }
    await page.screenshot({path: self ? '/tmp/self-attention-overview.png' : '/tmp/attention-overview.png'});
    const inputIds = ['x.0', 'x.1', 'x.2', ...(self ? [] : ['target.0', 'target.1', 'target.2', 'target.3'])];
    const stages = [...inputGroups, 'read.1', 'weights.1', 'read.2', 'weights.2', ...(self ? ['projections'] : ['source', 'targets'])];
    for (const id of stages) {
      await page.locator('#attention-fit').click();
      const header = page.locator(`.attention-stage-toggle[data-stage="${id}"]`), before = await header.boundingBox();
      const zoom = await page.locator('#attention-zoom').textContent();
      if (inputGroups.includes(id)) {
        await header.locator('text').last().click();
        assert.equal(await page.locator('[data-part="source-inputs"] .attention-input.input-expanded').count(), 3);
        if (!self) {
          assert.equal(await page.locator('[data-part="query-inputs"] .attention-input.input-expanded').count(),
            id === 'query-inputs' ? 4 : 0, 'Source plus does not expand query inputs');
        }
      } else if (id === 'source' || id === 'targets' || id === 'projections') {
        await page.locator(`[data-matrix="${id === 'targets' ? 'W_Q' : 'W_K'}"]`).click();
      } else await header.press('Enter');
      const after = await header.boundingBox();
      assert(Math.abs(before.x - after.x) < 1 && Math.abs(before.y - after.y) < 1, 'Headers stay in place during local expansion');
      assert.equal(await page.locator('#attention-zoom').textContent(), zoom); await geometry();
      for (const key of ['W_K', 'W_V', 'W_Q']) assert.equal(await page.locator(`[data-matrix="${key}"]`).count(), 1);
      await presentation();
    }
    assert.equal(await page.locator('.attention-stage-toggle[aria-expanded="true"]').count(), stages.length);
    assert.equal(await page.locator('.attention-word').count(), inputIds.length);
    for (const id of inputIds) {
      const node = page.locator(`[data-vector="${id}"]`), querySide = id.startsWith('target.'), index = +id.split('.')[1];
      const token = querySide ? example.queries[index].token : example.tokens[index];
      const pos = example.inputEncoding[querySide ? 'queryPositions' : 'sourcePositions'][index];
      const embedding = example.tokenEmbeddings[token], encoded = positionEncoding(pos, 4, example.inputEncoding.base);
      close(await values('embedding.' + id), column(embedding));
      close(await values('position.' + id), column(encoded));
      close(await values(id), column(embedding.map((value, dim) => value + encoded[dim])));
      assert.equal(await node.getAttribute('data-token-id'), String(example.tokenIds[token]));
      assert.equal(await node.getAttribute('data-position'), String(pos));
      assert.equal(await node.getAttribute('data-input-stream'), querySide ? 'query' : self ? 'shared' : 'source');
      assert.equal(await node.locator('.lesson-edge.token-lookup').getAttribute('data-to'), 'embedding.' + id);
      assert.equal(await node.locator('.lesson-edge.formation-add').getAttribute('data-to'), id);
    }
    if (!self) {
      close(await values('position.x.0'), await values('position.target.0'));
      assert.equal(await page.locator('[data-vector="target.0"]').getAttribute('data-position'), '0', 'Query positions do not continue after source positions');
    }
    close(await values('read-V.1'), columns(example.values)); close(await values('score-KT.1'), example.keys);
    for (const ids of [
      ...[1, 2].flatMap(i => [['read-V.' + i, 'read-alpha.' + i, 'context.' + i], ['score-KT.' + i, 'score-q.' + i, 'scores.' + i]]),
      ['W_K', 'W_K-x', 'W_K-result'], ['W_V', 'W_V-x', 'W_V-result'], ['W_Q', 'W_Q-x', 'W_Q-result']]) {
      const matrices = await page.evaluate(ids => ids.map(id => {
        const node = document.querySelector(`[data-matrix="${id}"]`);
        return {shape: node.dataset.shape.split(',').map(Number), count: node.querySelectorAll('.attention-cell').length,
          cell: +node.querySelector('.attention-cell').getAttribute('width')};
      }), ids);
      matrices.forEach(m => assert.equal(m.count, m.shape[0] * m.shape[1]));
      assert.equal(matrices[0].shape[1], matrices[1].shape[0]); assert.equal(matrices[0].shape[0], matrices[2].shape[0]);
      assert.equal(matrices[1].shape[1], matrices[2].shape[1]); assert(matrices.every(m => m.cell === matrices[0].cell));
    }
    const context = await values('context.1');
    await page.locator('[data-vector="v.1"]').press('Space');
    assert.equal(await page.locator('.attention-diagram').getAttribute('data-selected-source'), '1');
    close(await values('context.1'), context);
    assert.equal(await page.locator('.attention-vector.selected-source').count(), 3, 'x, k and v are paired');
    assert.equal(await page.locator('.attention-stage-toggle[aria-expanded="true"]').count(), stages.length);
    await geometry(); await page.locator('#attention-fit').click(); await page.screenshot({path: self ? '/tmp/self-attention-expanded.png' : '/tmp/attention-expanded.png'});
    for (const query of example.queries) {
      await page.locator('#query-choice').selectOption(query.id);
      close(await values('W_Q-result'), column(query.vector)); await geometry();
      close(await values('score-q.1'), column(example.queries[1].vector));
      close(await values('score-q.2'), column(example.queries[2].vector));
      for (let i = 0; i < count; i++) close(await values('context.' + i), allContexts[i]);
    }
    const remaining = ['read.0', 'weights.0', ...(self ? [] : ['read.3', 'weights.3'])];
    for (const id of remaining) {
      await page.locator(`.attention-stage-toggle[data-stage="${id}"]`).press('Enter');
      await presentation(); await geometry();
    }
    assert.equal(await page.locator('.attention-stage-toggle[aria-expanded="true"]').count(), (self ? 7 : 10) + inputGroups.length,
      'All query calculations and projections can stay open independently');
    for (const id of remaining.reverse()) await page.locator(`.attention-stage-toggle[data-stage="${id}"]`).press('Enter');
    await page.locator('.attention-input-toggle[data-stage="source-inputs"] text').click();
    assert.equal(await page.locator('[data-part="source-inputs"] .attention-input.input-expanded').count(), 0);
    if (!self) {
      assert.equal(await page.locator('[data-part="query-inputs"] .attention-input.input-expanded').count(), 4,
        'Source minus preserves the expanded query group');
      await presentation(); await geometry();
    }
    assert.equal(await page.locator('.attention-stage-toggle[aria-expanded="true"]').count(), stages.length - 1,
      'Collapsing one input group preserves peer details');
    await page.locator('[data-vector="x.0"]').press('Enter');
    assert.equal(await page.locator('[data-part="source-inputs"] .attention-input.input-expanded').count(), 0,
      'Token selection does not reopen input formation');
    if (!self) {
      await page.locator('.attention-input-toggle[data-stage="query-inputs"]').press('Space');
      assert.equal(await page.locator('.attention-input.input-expanded').count(), 0);
      await page.locator('.attention-input-toggle[data-stage="query-inputs"]').press('Enter');
      assert.equal(await page.locator('.attention-input.input-expanded').count(), 4,
        'Query plus expands all queries without expanding the source group');
      await presentation(); await geometry();
    }
    await page.locator('.attention-input-toggle[data-stage="source-inputs"]').press('Enter');
    assert.equal(await page.locator('.attention-input.input-expanded').count(), inputIds.length);
    await presentation(); await geometry();
    const download = page.waitForEvent('download'); await page.locator('#attention-export').click();
    const exported = fs.readFileSync(await (await download).path(), 'utf8');
    assert(exported.includes('data-matrix="read-V.1"') && exported.includes('data-matrix="W_Q"'));
    assert.equal((exported.match(/data-matrix="context\.\d"/g) || []).length, count);
    assert(exported.includes('math-subscript') && exported.includes('fill: none'));
    assert(exported.includes('data-matrix="position.x.0"') && exported.includes('data-input-stream="' + (self ? 'shared' : 'query') + '"'));
    for (const width of [390, 320]) {
      await page.setViewportSize({width, height: 844}); await page.locator('#attention-fit').click();
      const bad = await page.locator('.appbar button,.appbar select').evaluateAll(nodes => nodes.some(node => { const r = node.getBoundingClientRect(); return r.x < 0 || r.right > innerWidth; }));
      assert.equal(bad, false); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await geometry(); await page.screenshot({path: `/tmp/${self ? 'self-attention' : 'attention'}-${width}.png`});
      await page.locator('#source-toggle').click(); const dialog = await page.locator('#source-dialog').boundingBox();
      assert(dialog.x >= 0 && dialog.x + dialog.width <= width && dialog.y >= 0 && dialog.y + dialog.height <= 844);
      await page.keyboard.press('Escape');
    }
    for (const id of [...stages].reverse()) {
      await page.locator(`.attention-stage-toggle[data-stage="${id}"]`).press('Space'); await geometry();
    }
    for (const key of ['W_K', 'W_V', 'W_Q']) assert.equal(await page.locator(`[data-matrix="${key}"]`).count(), 1, 'Collapsed view still shows W grids');
    await presentation();
    assert.equal(await page.locator('[data-matrix="W_Q-x"]').count(), 0);
    assert.equal(await page.locator('.attention-input.input-expanded').count(), 0);
    await page.locator('#clear-source').click();
    close(await values('W_V'), projectedShape);
    assert.equal(await page.evaluate(() => JSON.stringify(ATTENTION_EXAMPLE)), original);
    assert.deepEqual(errors, []); assert.deepEqual(requests, []);
    console.log(`PASS ${self ? 'self-attention' : 'attention'} browser: input-group corner plus/minus, independent source/query disclosure, no detached bar, unchanged peers, SVG, mobile and offline`);
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
