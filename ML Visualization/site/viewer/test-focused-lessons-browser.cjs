const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

async function main() {
  const browser = await chromium.launch(process.env.CHROME_BIN ? {executablePath: process.env.CHROME_BIN} : {channel: 'chrome'});
  try {
    const page = await browser.newPage({viewport: {width: 1440, height: 1020}, reducedMotion: 'reduce', acceptDownloads: true});
    const errors = [], requests = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => { if (/^https?:/.test(r.url())) requests.push(r.url()); });
    async function geometry() {
      const issues = await page.locator('.recurrent-operation').evaluate(glyph => {
        const errors = [], inverse = glyph.getCTM().inverse();
        function box(el) {
          const b=el.getBBox(),m=inverse.multiply(el.getCTM());
          const points=[[b.x,b.y],[b.x+b.width,b.y],[b.x,b.y+b.height],[b.x+b.width,b.y+b.height]].map(([x,y])=>new DOMPoint(x,y).matrixTransform(m));
          const x=Math.min(...points.map(p=>p.x)),y=Math.min(...points.map(p=>p.y));
          return {x,y,width:Math.max(...points.map(p=>p.x))-x,height:Math.max(...points.map(p=>p.y))-y};
        }
        const labels = [...glyph.querySelectorAll('text')].map(e => ({...box(e), text: e.textContent}));
        const obstacles = [...glyph.querySelectorAll('.lesson-card > rect,.tensor-cells,.recurrent-activation > circle,.recurrent-readout-concat .node-body')].map(box);
        const frame=glyph.closest('.graph-node').querySelector('.recurrent-layer-frame').getBoundingClientRect();
        const embedding=glyph.querySelector('.recurrent-embedding-frame').getBoundingClientRect();
        if(embedding.top<=frame.bottom)errors.push('Embedding layer must be outside recurrent frame');
        for(const input of glyph.querySelectorAll('.recurrent-token-input,[data-part="x.current"]')) {
          const bounds=input.getBoundingClientRect();
          if(bounds.top<=frame.bottom)errors.push('Token lookup must be below recurrent frame');
        }
        if(glyph.classList.contains('focused-network')) {
          const exit=glyph.querySelector('.recurrent-readout-link');
          const stacked=glyph.classList.contains('stacked');
          if(exit.dataset.fromPart!==(stacked?'layer2.forward.h.3':'readout.context'))errors.push('Wrong readout source');
          if(stacked&&glyph.querySelector('[data-part="readout.context"]'))errors.push('Duplicate final-state card');
          const end=exit.getPointAtLength(exit.getTotalLength()),actual=new DOMPoint(end.x,end.y).matrixTransform(exit.getCTM());
          const external=document.querySelector('.flow-edge[data-from="cell"]'),pt=external.getPointAtLength(0);
          const start=new DOMPoint(pt.x,pt.y).matrixTransform(external.getCTM());
          if(Math.hypot(actual.x-start.x,actual.y-start.y)>.01)errors.push('Readout connector has a gap');
        }
        for (const edge of glyph.querySelectorAll('.lesson-edge')) {
          const matrix = inverse.multiply(edge.getCTM());
          const inGlyph = point => new DOMPoint(point.x, point.y).matrixTransform(matrix);
          if (edge.getAttribute('fill') !== 'none' || getComputedStyle(edge).fill !== 'none') errors.push('Filled curve');
          const data = edge.getAttribute('d');
          if (/[LHQAZ]/.test(data)) errors.push('Non-cubic curve');
          const v = data.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi).map(Number);
          let start = {x: v[0], y: v[1]};
          for (let i = 2; i < v.length; i += 6) {
            const segment = [start, {x: v[i], y: v[i + 1]}, {x: v[i + 2], y: v[i + 3]}, {x: v[i + 4], y: v[i + 5]}];
            if (ModelAtlasEdgeRouting.cubicHits(segment.map(inGlyph), obstacles)) errors.push('Card/grid hit: ' + edge.dataset.from + ' → ' + edge.dataset.to);
            start = segment[3];
          }
          for (let d = 0; d < edge.getTotalLength(); d += 2) {
            const p = inGlyph(edge.getPointAtLength(d)), hit = labels.find(b => p.x > b.x + .5 && p.x < b.x + b.width - .5 && p.y > b.y + .5 && p.y < b.y + b.height - .5);
            if (hit) { errors.push('Label hit: ' + hit.text); break; }
          }
          if (v.at(-4) === v.at(-2) && v.at(-3) === v.at(-1)) errors.push('Zero docking tangent');
          if (glyph.classList.contains('focused-network') && ['input', 'layer', 'affine', 'update', 'activation', 'readout'].includes(edge.dataset.kind)) {
            if (edge.dataset.toSide !== 'bottom') errors.push('Upward route must enter from below');
            if (edge.dataset.kind !== 'readout' && edge.dataset.fromSide !== 'top') errors.push('Input/update must leave upward');
            let y = edge.getPointAtLength(0).y;
            for (let d = 2; d <= edge.getTotalLength(); d += 2) {
              const next = edge.getPointAtLength(d).y;
              if (next > y + .01) { errors.push('Downward input/readout route'); break; }
              y = next;
            }
          }
        }
        for (const [i, a] of labels.entries()) for (const b of labels.slice(i + 1)) {
          if (a.x + 1 < b.x + b.width && b.x + 1 < a.x + a.width && a.y + 1 < b.y + b.height && b.y + 1 < a.y + a.height) errors.push('Overlapping labels: ' + a.text + ' / ' + b.text);
        }
        if (glyph.classList.contains('focused-network')) for (const detail of glyph.querySelectorAll('.network-parameter-detail')) {
          const parent = detail.closest('.lesson-shared-bank');
          if (!parent) { errors.push('Detached matrix detail'); continue; }
          const frame = box(parent.querySelector(':scope > rect')), content = box(detail);
          if (content.x < frame.x || content.y < frame.y + 54 || content.x + content.width > frame.x + frame.width || content.y + content.height > frame.y + frame.height) errors.push('Matrix detail outside its own W strip');
        }
        return [...new Set(errors)];
      });
      assert.deepEqual(issues, []);
    }
    for (const name of ['lstm', 'bidirectional', 'stacked']) {
      await page.setViewportSize({width: 1440, height: 1020});
      await page.goto(pathToFileURL(path.join(__dirname, 'demos/rnn', name, 'index.html')).href);
      await page.waitForFunction(() => document.getElementById('model-atlas-root')?.dataset.state === 'ready');
      assert.equal(await page.locator('[id^="variant-"]').count(), 0);
      const original = await page.evaluate(() => JSON.stringify(MODEL_ATLAS));
      const nav = await page.locator('#model-navigation option').allTextContents();
      for (const lesson of ['Simple RNN', 'LSTM', 'Bidirectional RNN', 'Stacked RNN']) assert(nav.includes(lesson));
      const notation = page.locator('.recurrent-operation .math-subscript');
      assert(await notation.count() > 0, 'State and token indices use real subscripts');
      assert(await notation.evaluateAll(nodes => nodes.every(node => node.tagName === 'tspan' && node.getAttribute('baseline-shift') === 'sub' && node.getAttribute('font-size') === '72%')));
      if (name === 'stacked') assert.equal(await page.locator('text[data-math-source="h_L2,1"] .math-subscript').textContent(), 'L2,1');
      assert.equal(await page.locator('.activation-mini[data-activation="tanh"]').count(), name === 'lstm' ? 2 : 6);
      assert(await page.locator('.activation-mini-curve,.activation-mini-axis').evaluateAll(nodes => nodes.every(node => getComputedStyle(node).fill === 'none')));
      if (name === 'lstm') {
        assert.equal(await page.locator('[data-gate]').count(), 4);
        assert.deepEqual(await page.locator('[data-gate]').evaluateAll(nodes=>nodes.map(n=>n.dataset.shape)),['2,3','2,3','2,3','2,3']);
        for(const id of ['h.previous','h.next','c.previous','c.next']) {
          assert.equal(await page.locator(`[data-part="${id}"]`).getAttribute('data-shape'),'2,3');
          assert.equal(await page.locator(`[data-part="${id}"] .tensor-cell`).count(),6);
        }
        assert.deepEqual(await page.locator('[data-gate]').evaluateAll(nodes => nodes.map(node => node.dataset.gateActivation)), ['sigmoid', 'sigmoid', 'tanh', 'sigmoid']);
        assert.equal(await page.locator('.lstm-cell-focus .recurrent-activation > circle').count(),5,'Every LSTM activation is a shared circle glyph');
        const loops=await page.locator('.lstm-loopback').evaluateAll(nodes=>nodes.map(n=>[n.dataset.from,n.dataset.to,n.dataset.delay]));
        assert.deepEqual(loops,[['c.next','c.previous','next-time-step'],['h.next','h.previous','next-time-step']]);
        assert.deepEqual(await page.locator('[data-part="x.current"] .lesson-token').allTextContents(),['cat','dog']);
        assert.equal(await page.locator('#nodes > [data-id="readout"]').count(), 0);
        assert.equal(await page.locator('.dense-operation').count(), 0);
      } else {
        assert.equal(await page.locator('.dense-operation').count(), 0, 'Matrix arithmetic is secondary, not shown on first load');
        assert.equal(await page.locator('.tensor-cell').count(), name === 'bidirectional' ? 168 : 192);
      }
      if (name !== 'lstm') {
        const inputRows = await page.locator('.recurrent-token-input').evaluateAll(nodes => nodes.map(node => ({
          shape: node.dataset.shape, cells: node.querySelectorAll('.tensor-cell').length,
          tokens: [...node.querySelectorAll('.lesson-token')].map(token => ({word: token.textContent, row: +token.dataset.batchRow,
            embedding: JSON.parse(token.dataset.embedding), y: +token.getAttribute('y'), x: +token.getAttribute('x')})),
        })));
        const fixture = await page.evaluate(() => MODEL_ATLAS.groups[0].recurrentStack);
        assert.equal(inputRows.length, fixture.timeSteps);
        inputRows.forEach((input, time) => {
          assert.equal(input.shape, '2,4'); assert.equal(input.cells, 8);
          input.tokens.forEach((token, row) => {
            assert.equal(token.word, fixture.tokenSequences[row][time]); assert.equal(token.row, row);
            assert.deepEqual(token.embedding, fixture.tokenEmbeddings[token.word]);
            assert.equal(token.y, row * 20 + 9); assert(token.x < 0, 'Token sits beside its embedding row');
          });
        });
        const joins = await page.locator('.recurrent-joined-input').evaluateAll(nodes => nodes.map(node => ({
          id: node.dataset.part, bank: node.dataset.bank, time: +node.dataset.time, shape: node.dataset.shape,
          input: node.dataset.inputFrom, hidden: node.dataset.hiddenFrom,
          inputRole: node.dataset.inputRole, inputPart: node.dataset.inputPart,
          inputCells: node.querySelectorAll('[data-concat-part=x],[data-concat-part=u]').length, hCells: node.querySelectorAll('[data-concat-part=h]').length,
        })));
        assert.equal(joins.length, 6);
        for (const join of joins) {
          const layer = fixture.layers.find(layer => layer.directions.some(bank => bank.id === join.bank));
          const interLayer = name === 'stacked' && layer.index > 1;
          assert.equal(join.shape, `2,${layer.inputDim + fixture.hiddenDim}`);
          assert.equal(join.inputCells, 2 * layer.inputDim); assert.equal(join.hCells, 16);
          assert.equal(join.input, interLayer ? `layer1.forward.h.${join.time}` : 'input.' + join.time);
          assert.equal(join.inputRole, interLayer ? 'state' : 'input'); assert.equal(join.inputPart, interLayer ? 'u' : 'x');
          const previous = join.time + (join.bank.endsWith('reverse') ? 1 : -1);
          assert.equal(join.hidden, previous < 1 || previous > 3 ? 'zeros' : `${join.bank}.h.${previous}`);
        }
        const feedback = await page.locator('.focused-network .lesson-edge.time').evaluateAll(nodes => nodes.map(node => ({
          from: node.dataset.from, to: node.dataset.to, part: node.dataset.toPart, side: node.dataset.toSide,
        })));
        assert.equal(feedback.length, 4);
        for (const edge of feedback) {
          const join = joins.find(join => join.id === edge.to);
          assert(join); assert.equal(edge.from, join.hidden); assert.equal(edge.part, 'h'); assert.equal(edge.side, 'right');
        }
        if (name === 'stacked') {
          const layerEdges = await page.locator('.lesson-edge.layer').evaluateAll(nodes => nodes.map(node => ({
            from: node.dataset.from, to: node.dataset.to, part: node.dataset.toPart, time: +node.dataset.time,
            fromLayer: +node.dataset.fromLayer, toLayer: +node.dataset.toLayer,
          })));
          assert.equal(layerEdges.length, 3);
          for (const edge of layerEdges) {
            assert.equal(edge.from, `layer1.forward.h.${edge.time}`); assert.equal(edge.to, `layer2.forward.concat.${edge.time}`);
            assert.equal(edge.part, 'u'); assert.equal(edge.fromLayer, 1); assert.equal(edge.toLayer, 2);
          }
        }
        const bands = await page.locator('.lesson-shared-band').evaluateAll(nodes => nodes.map(node => ({
          bank: node.dataset.bank, parameter: node.dataset.parameter, uses: +node.dataset.timeUses,
          width: node.querySelector('rect').getBBox().width,
        })));
        assert.equal(bands.length, 2);
        assert.equal(new Set(bands.map(bank => bank.parameter)).size, 2);
        for (const bank of bands) {
          assert.equal(bank.uses, 3); assert(bank.width > 500);
          const layer = fixture.layers.find(layer => layer.directions.some(item => item.id === bank.bank));
          for (const kind of [name === 'stacked' && layer.index > 1 ? 'layer' : 'input', 'affine', 'update']) {
            const edges = await page.locator(`.lesson-edge.${kind}[data-bank="${bank.bank}"]`).evaluateAll(nodes => nodes.map(node => ({
              parameter: node.dataset.parameter, time: +node.dataset.time,
            })));
            assert.deepEqual(edges.map(edge => edge.time), [1, 2, 3]);
            assert(edges.every(edge => edge.parameter === bank.parameter));
          }
          assert.equal(await page.locator(`.lesson-bank-port[data-bank="${bank.bank}"]`).count(), 6, 'Only its own three input/output pairs connect to W');
        }
      }
      await geometry(); await page.screenshot({path: '/tmp/lesson-' + name + '.png'});
      const controls = page.locator('.recurrent-band-toggle');
      async function toggle(index) {
        const control = controls.nth(index), before = await control.boundingBox(), zoom = await page.locator('#zoom-label').textContent();
        await control.click();
        if (name !== 'lstm') {
          const after = await control.boundingBox();
          assert(Math.abs(before.x - after.x) < 1 && Math.abs(before.y - after.y) < 1, 'Clicked W header stays in place');
          assert.equal(await page.locator('#zoom-label').textContent(), zoom, 'Local disclosure preserves zoom');
          await geometry();
        }
      }
      await toggle(0);
      if (name !== 'lstm') await toggle(1);
      assert.equal(await page.locator('.dense-operation').count(), name === 'lstm' ? 1 : 2);
      if(name==='lstm') {
        const exact=await page.locator('.lstm-projection-detail .tensor-cells').evaluateAll(nodes=>nodes.map(n=>({
          rows:+n.dataset.rows,cols:+n.dataset.cols,displayRows:+n.dataset.displayRows,displayCols:+n.dataset.displayCols,count:n.children.length
        })));
        assert.deepEqual(exact.map(n=>[n.rows,n.cols]),[[2,7],[7,12],[1,12],[2,12]]);
        for(const n of exact){assert.equal(n.rows,n.displayRows);assert.equal(n.cols,n.displayCols);assert.equal(n.count,n.rows*n.cols);}
        for(const gate of ['f','i','g','o'])assert.equal(await page.locator(`.dense-weight [data-gate-slice="${gate}"]`).count(),21,
          'Each W gate slice is exactly 7 rows by 3 columns');
        const packed=await page.locator('.lstm-projection-detail .dense-matrix').evaluateAll(nodes=>nodes.filter(n=>n.dataset.role!=='input').map(n=>({
          role:n.dataset.role,colors:[...new Set([...n.querySelectorAll('.tensor-cell')].map(c=>getComputedStyle(c).fill))],
          gates:[...new Set([...n.querySelectorAll('.tensor-cell')].map(c=>c.dataset.gateSlice))]
        })));
        for(const part of packed) {assert.equal(part.colors.length,4);assert.deepEqual(part.gates,['f','i','g','o']);}
        assert.deepEqual(packed[0].colors,packed[1].colors);assert.deepEqual(packed[1].colors,packed[2].colors);
        assert.deepEqual(await page.locator('[data-gate] > rect').evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).fill)),packed[0].colors,
          'W, bias, logits and gate branches share the same four colors');
        assert.equal(await page.locator('.lstm-slice-label').count(),4);
      } else {
        const partitions=await page.locator('.network-parameter-detail').evaluateAll(nodes=>nodes.map(n=>{
          const w=n.querySelector('.dense-weight');
          return {bank:n.dataset.bank,inputRows:+w.dataset.inputRows,inputSource:w.dataset.inputSource,hiddenSource:w.dataset.recurrentSource,
            input:[...w.querySelectorAll('[data-kernel-slice="input"]')].map(c=>[+c.dataset.row,getComputedStyle(c).fill]),
            recurrent:[...w.querySelectorAll('[data-kernel-slice="recurrent"]')].map(c=>[+c.dataset.row,getComputedStyle(c).fill]),
            legends:[...w.querySelectorAll('.kernel-slice-label')].map(n=>n.getAttribute('data-math-source')||n.textContent)};
        }));
        assert.equal(partitions.length,2);
        for(const part of partitions) {
          const upper=name==='stacked'&&part.bank.startsWith('layer2');
          assert.equal(part.inputRows,upper?8:4);
          assert.equal(part.inputSource,upper?'h_L1,t':'x_t');
          assert.equal(part.hiddenSource,name==='stacked'?`h_L${upper?2:1},t-1`:part.bank.endsWith('reverse')?'h_R,t+1':'h_F,t-1');
          assert.equal(part.input.length,part.inputRows*8);assert.equal(part.recurrent.length,64);
          assert(part.input.every(([row])=>row<part.inputRows));assert(part.recurrent.every(([row])=>row>=part.inputRows));
          assert.notEqual(part.input[0][1],part.recurrent[0][1]);
          assert.deepEqual(part.legends,[`${part.inputSource}: ${part.inputRows} rows`,`${part.hiddenSource}: 8 rows`]);
        }
      }
      await geometry();
      if(name==='lstm') {
        await page.locator('#view-menu summary').click();
        const download=page.waitForEvent('download');await page.locator('#export-svg').click();
        const source=fs.readFileSync(await(await download).path(),'utf8');
        for(const gate of ['f','i','g','o'])assert(source.includes(`data-gate-slice="${gate}"`),'SVG preserves colored packed slices');
        assert(source.includes('data-delay="next-time-step"'));
        await page.keyboard.press('Escape');
      } else {
        await page.locator('#view-menu summary').click();
        const download=page.waitForEvent('download');await page.locator('#export-svg').click();
        const source=fs.readFileSync(await(await download).path(),'utf8');
        assert(source.includes('data-kernel-slice="input"')&&source.includes('data-kernel-slice="recurrent"'));
        assert(/rgb\(215,\s*185,\s*104\)/.test(source),'Export preserves the darker recurrent-weight shade');
        await page.keyboard.press('Escape');
      }
      if (name !== 'lstm') await page.locator('#fit').click();
      await page.screenshot({path: '/tmp/lesson-' + name + '-detail.png'});
      await controls.first().focus(); await page.keyboard.press('Space');
      assert.equal(await page.locator('.dense-operation').count(), name === 'lstm' ? 0 : 1);
      await geometry();
      await page.locator('#expand-level').click();
      await page.locator('#collapse-all').click();
      await page.locator('#view-menu summary').click();
      const waiting = page.waitForEvent('download'); await page.locator('#export-svg').click();
      const exported = fs.readFileSync(await (await waiting).path(), 'utf8');
      assert(exported.includes('lesson-edge') && !exported.includes('variant-lstm'));
      assert(exported.includes('math-subscript') && exported.includes('baseline-shift') && exported.includes('activation-mini-curve'));
      await page.keyboard.press('Escape');
      for (const width of [390, 320]) {
        await page.setViewportSize({width, height: 844}); await page.waitForTimeout(100);
        const overflow = await page.locator('.appbar').evaluate(bar => [...bar.querySelectorAll('button,summary,select')]
          .filter(e => e.getClientRects().length).some(e => { const r = e.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth; }));
        assert.equal(overflow, false); await geometry();
        await page.screenshot({path: `/tmp/lesson-${name}-${width}.png`});
      }
      assert.equal(await page.evaluate(() => JSON.stringify(MODEL_ATLAS)), original);
    }
    const simpleURL = await page.locator('#model-navigation option').filter({hasText: /^Simple RNN$/}).getAttribute('value');
    await page.selectOption('#model-navigation', simpleURL); await page.waitForURL(simpleURL);
    await page.waitForFunction(() => document.getElementById('model-atlas-root')?.dataset.state === 'ready');
    assert.equal(await page.locator('[id^="variant-"]').count(), 0);
    assert.equal(await page.locator('.recurrent-matrix[data-part="weight"]').count(), 1);
    assert.deepEqual(errors, []); assert.deepEqual(requests, []);
    console.log('PASS four separate lessons: no combination controls, focused routes, independent details, navigation, export, mobile and offline');
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
