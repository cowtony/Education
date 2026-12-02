/* Time slices share one parameter band; state arrows target the next input concat. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

async function main() {
  const source = path.join(__dirname, 'demos/rnn/source.py'), before = fs.readFileSync(source, 'utf8');
  const browser = await chromium.launch(process.env.CHROME_BIN ? {executablePath: process.env.CHROME_BIN} : {channel: 'chrome'});
  try {
    const page = await browser.newPage({viewport: {width: 1440, height: 1020}, acceptDownloads: true});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(pathToFileURL(path.join(__dirname, 'demos/rnn/model-architecture/index.html')).href);
    await page.waitForFunction(() => document.getElementById('model-atlas-root')?.dataset.state === 'ready');
    await page.waitForTimeout(550);
    const cell = page.locator('#nodes > g[data-id="cell"]');
    assert.equal(await page.locator('#nodes > g').count(), 2, 'The sequence is drawn inside one timeline plus its final readout');
    assert.equal(await cell.locator('.node-disclosure').count(), 0);
    assert.equal(await cell.locator('.recurrent-operation').count(), 1, 'No extra click is needed for shape-preserving tanh');
    assert.equal(await cell.locator('.recurrent-matrix[data-part="weight"]').count(), 1);
    assert.equal(await cell.locator('.recurrent-parameter-band').count(), 1);
    assert.equal(await cell.locator('.recurrent-use').count(), 5, 'Five applications of one shared W');
    assert.equal(await cell.locator('.recurrent-use .recurrent-tanh circle.activation-operator-body').count(), 5);
    assert.equal(await cell.locator('.recurrent-parameter-band .recurrent-tanh circle.activation-operator-body').count(), 0);
    assert.equal(await cell.locator('.recurrent-use rect,.recurrent-parameter-link').count(), 0,
      'The computation row is one shared band, without three boxes or overhead parameter wires');
    assert.equal(await cell.locator('.recurrent-feedback').count(), 4);
    assert.equal(await cell.locator('.recurrent-operation').getAttribute('data-batch-size'), '2');
    assert.deepEqual(await cell.locator('.recurrent-token').allTextContents(), ['the', 'a', 'cat', 'dog', 'sat', 'ran', 'on', 'back', 'grass', 'home']);
    assert.equal(await cell.locator('.recurrent-embedding-link').count(), 10);
    assert.equal(await cell.locator('.recurrent-operation').getAttribute('data-time-steps'), '5');
    assert.equal(await cell.locator('.recurrent-parameter-band .recurrent-matrix').count(),4,
      'Shared band only draws concat input, one W, bias and preactivation');

    async function checkGeometry() {
    const issues = await cell.evaluate(node => {
      const problems=[],frame=node.querySelector('.recurrent-layer-frame').getBoundingClientRect();
      const corners=[new DOMPoint(0,0),new DOMPoint(node.__data__.width,node.__data__.height)].map(p=>p.matrixTransform(node.getScreenCTM()));
      const body={left:corners[0].x,top:corners[0].y,right:corners[1].x,bottom:corners[1].y};
      const glyph = node.querySelector('.recurrent-operation'), r = glyph.getBoundingClientRect();
      if (r.left < body.left - 1 || r.right > body.right + 1 || r.top < body.top - 1 || r.bottom > body.bottom + 1) problems.push('Glyph outside cell');
      const parts = new Map([...glyph.querySelectorAll('.recurrent-matrix')].map(part => [part.dataset.part, part]));
      const grid = id => parts.get(id).querySelector('.tensor-cells');
      const rows = id => +grid(id).dataset.displayRows, cols = id => +grid(id).dataset.displayCols;
      const expanded = glyph.dataset.bandExpanded === 'true';
      for (const [id, expected] of expanded ? [['compute.joined', [2, 12]], ['weight', [12, 8]], ['bias', [1, 8]],
        ['compute.preactivation', [2, 8]]] : []) {
        if (parts.get(id).dataset.symbolicShape !== expected.join(',') ||
          rows(id) !== expected[0] || cols(id) !== expected[1]) problems.push('Incorrect shared compute operand: ' + id);
      }
      if (expanded && (cols('compute.joined') !== rows('weight') || cols('weight') !== cols('bias') ||
        cols('weight') !== cols('compute.preactivation'))) problems.push('Shared matrix multiplication does not align');
      const embedding=glyph.querySelector('.recurrent-embedding-frame').getBoundingClientRect();
      if(embedding.top<=frame.bottom)problems.push('Embedding is not below the RNN frame');
      for(const input of glyph.querySelectorAll('[data-part^="input."]')) if(input.getBoundingClientRect().top<=frame.bottom)problems.push('Token input is inside RNN frame');
      if(glyph.querySelectorAll('.recurrent-final-label,[data-part="compute.state"]').length)problems.push('Redundant final-state display');
      const exit=glyph.querySelector('.recurrent-readout-link'),first=exit.getPointAtLength(0),state=parts.get('state.5');
      const stateGrid=state.querySelector('.tensor-cells').getBBox(),st=state.transform.baseVal.consolidate().matrix;
      if(exit.dataset.fromPart!=='state.5'||Math.abs(first.x-st.e-stateGrid.width-3)>.01||Math.abs(first.y-st.f-stateGrid.height/2)>.01)problems.push('Readout does not start at h5');
      const end=exit.getPointAtLength(exit.getTotalLength()),global=new DOMPoint(end.x,end.y).matrixTransform(glyph.getCTM());
      const flow=document.querySelector('.flow-edge[data-from="cell"]'),pt=flow.getPointAtLength(0);
      const actual=new DOMPoint(pt.x,pt.y).matrixTransform(flow.getCTM());
      if(Math.hypot(actual.x-global.x,actual.y-global.y)>.02)problems.push('Gap between final-state connector and readout edge');
      if (!expanded && [...parts.keys()].some(id => id === 'weight' || id === 'bias' || id.startsWith('compute.'))) problems.push('Collapsed band still renders matrices');
      const centers = [];
      const band = glyph.querySelector('.recurrent-band-body').getBBox();
      for (const time of [1, 2, 3, 4, 5]) {
        const input = 'input.' + time, joined = 'joined.' + time, state = 'state.' + time;
        if (cols(joined) !== cols(input) + cols(state) || cols(joined) !== 12) problems.push('Concat/matmul dimensions differ');
        if (expanded && (rows('bias') !== 1 || cols('bias') !== cols(state))) problems.push('Bias/tanh shape differs');
        if (rows(input) !== rows(joined) || rows(input) !== rows(state)) problems.push('Batch rows differ');
        if (rows(input) !== 2 || parts.get(input).dataset.symbolicShape !== '2,4' ||
          parts.get(state).dataset.symbolicShape !== '2,8') problems.push('Batch is not explicitly two');
        const x = [...grid(joined).children].filter(square => square.dataset.concatPart === 'x');
        const h = [...grid(joined).children].filter(square => square.dataset.concatPart === 'h');
        if (x.length !== rows(input) * cols(input) || h.length !== rows(state) * cols(state)) problems.push('Concat color split differs');
        if (getComputedStyle(x[0]).fill === getComputedStyle(h[0]).fill) problems.push('Input and hidden state are not differentiated');
        if (h.some(square => +square.dataset.stateFrom !== time - 1)) problems.push('Wrong state in concat');
        const t = parts.get(state).transform.baseVal.consolidate().matrix;
        centers.push(t.e + grid(state).getBBox().width / 2);
        const concatTransform = parts.get(joined).transform.baseVal.consolidate().matrix;
        if (t.f + grid(state).getBBox().height >= band.y || band.y + band.height >= concatTransform.f) {
          problems.push('Shared band is not at the computation row between concat and state');
        }
      }
      if (centers.some((x,i)=>i && x<=centers[i-1])) problems.push('Time does not advance left to right');
      for (const badge of glyph.querySelectorAll('.recurrent-tanh')) {
        if (badge.querySelector('circle.activation-operator-body')?.getAttribute('r')!=='30' ||
          badge.querySelector('.activation-operator-title')?.textContent!=='tanh' ||
          badge.querySelectorAll('.activation-mini-curve').length!==1) problems.push('Tanh must show a circular function symbol');
      }
      const tokenConfig = node.__data__.node.recurrentCell;
      const tokens = [...glyph.querySelectorAll('.recurrent-token')];
      for (const word of tokens) {
        const time = +word.dataset.time, row = +word.dataset.batchRow, input = parts.get('input.' + time);
        if (word.textContent !== tokenConfig.tokenSequences[row][time - 1]) problems.push('Word is on the wrong row/time');
        if (word.dataset.embedding !== JSON.stringify(tokenConfig.tokenEmbeddings[word.textContent])) problems.push('Wrong word embedding');
        const square = input.querySelector(`.tensor-cell[data-row="${row}"]`).getBoundingClientRect();
        const label = word.getBoundingClientRect();
        if (label.right >= square.left || Math.abs(label.top + label.height / 2 - square.top - square.height / 2) > 2) {
          problems.push('Word does not align to its embedding row');
        }
      }
      const sizes = [...glyph.querySelectorAll('.tensor-cell')].map(cell => +cell.getAttribute('width'));
      if (sizes.some(size => Math.abs(size - sizes[0]) > .001)) problems.push('Square scales differ');
      const allBlocks = [...glyph.querySelectorAll('.recurrent-matrix')].map(part => {
        const t = part.transform.baseVal.consolidate().matrix;
        const g = part.querySelector('.tensor-cells').getBBox();
        return {id: part.dataset.part, x: t.e + g.x, y: t.f + g.y, width: g.width, height: g.height};
      });
      const transform = glyph.getCTM().inverse();
      const textBoxes = [...glyph.querySelectorAll('text')].map(text => {
        const b = text.getBBox(), local = transform.multiply(text.getCTM());
        const point = new DOMPoint(b.x, b.y).matrixTransform(local);
        return {x: point.x, y: point.y, width: b.width, height: b.height, text: text.textContent};
      });
      for (const curve of glyph.querySelectorAll('.recurrent-concat-link,.recurrent-feedback,.recurrent-link,.recurrent-embedding-link,.recurrent-readout-link')) {
        if (curve.getAttribute('fill') !== 'none' || getComputedStyle(curve).fill !== 'none') problems.push('Curve fill');
        const d = curve.getAttribute('d');
        if (/[LHQAZ]/.test(d)) problems.push('Curve is not cubic');
        const values = d.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi).map(Number);
        let start = {x: values[0], y: values[1]};
        for (let i = 2; i < values.length; i += 6) {
          const segment = [start, {x: values[i], y: values[i + 1]}, {x: values[i + 2], y: values[i + 3]}, {x: values[i + 4], y: values[i + 5]}];
          if (ModelAtlasEdgeRouting.cubicHits(segment, allBlocks)) problems.push('Curve crosses a tensor grid');
          start = segment[3];
        }
        const length = curve.getTotalLength();
        for (let distance = 0; distance < length; distance += 2) {
          const point = curve.getPointAtLength(distance);
          const text = textBoxes.find(rect => point.x > rect.x + .5 && point.x < rect.x + rect.width - .5 &&
            point.y > rect.y + .5 && point.y < rect.y + rect.height - .5);
          if (text) {
            problems.push('Curve crosses a glyph label: ' + text.text);
            break;
          }
        }
        if (curve.classList.contains('recurrent-feedback')) {
          if (values[3] !== values[1] || values[2] <= values[0]) problems.push('State does not leave the current step to the right');
          if (values.at(-4) !== values.at(-2) || values.at(-3) <= values.at(-1)) problems.push('State does not enter the next concat from below');
          const from = +curve.dataset.fromTime, to = +curve.dataset.toTime;
          if (to !== from + 1 || curve.dataset.targetPart !== 'h' || curve.dataset.delay !== 'next-time-step') problems.push('Wrong recurrence target');
          const joined = parts.get('joined.' + to), jGrid = grid('joined.' + to), m = joined.transform.baseVal.consolidate().matrix;
          const firstHidden = [...jGrid.children].find(square => square.dataset.concatPart === 'h');
          const lastHidden = [...jGrid.children].filter(square => square.dataset.concatPart === 'h').at(-1);
          const low = m.e + +firstHidden.getAttribute('x'), high = m.e + +lastHidden.getAttribute('x') + +lastHidden.getAttribute('width');
          if (values.at(-2) < low || values.at(-2) > high ||
            Math.abs(values.at(-1) - (m.f + jGrid.getBBox().height + 4)) > .01) problems.push('State does not arrive at the hidden portion of the next concat');
        }
        if (curve.dataset.flow === 'compute-input') {
          if (Math.abs(values.at(-1) - band.y - band.height - 3) > .01 ||
            values.at(-4) !== values.at(-2) || values.at(-3) <= values.at(-1)) problems.push('Concat misses the bottom of the shared band');
        }
        if (curve.dataset.flow === 'compute-output') {
          if (Math.abs(values[1] - band.y + 3) > .01 || values[2] !== values[0] || values[3] >= values[1]) {
            problems.push('Hidden state does not leave the top of the shared band');
          }
        }
        if (curve.classList.contains('recurrent-embedding-link')) {
          const input = parts.get('input.' + curve.dataset.time), t = input.transform.baseVal.consolidate().matrix;
          const square = input.querySelector(`.tensor-cell[data-row="${curve.dataset.batchRow}"]`);
          const rowCenter = t.f + +square.getAttribute('y') + +square.getAttribute('height') / 2;
          if (Math.abs(values.at(-2) - t.e + 3) > .01 || Math.abs(values.at(-1) - rowCenter) > .01) {
            problems.push('Word arrow does not end at its corresponding embedding row');
          }
        }
      }
      const textElements = [...glyph.querySelectorAll('text')];
      for (let i = 0; i < textElements.length; i++) {
        const a = textElements[i].getBoundingClientRect();
        for (const bNode of textElements.slice(i + 1)) {
          const b = bNode.getBoundingClientRect();
          if (a.left + 1 < b.right && b.left + 1 < a.right && a.top + 1 < b.bottom && b.top + 1 < a.bottom) {
            problems.push('Overlapping glyph labels: ' + textElements[i].textContent + ' / ' + bNode.textContent);
          }
        }
      }
      return problems;
    });
    assert.deepEqual(issues, []);
    }
    await checkGeometry();
    await page.screenshot({path: '/tmp/rnn-timeline-overview.png'});
    const bandToggle = cell.locator('.recurrent-band-toggle');
    assert.equal(await bandToggle.getAttribute('aria-expanded'), 'true');
    const modelBefore = await page.evaluate(() => JSON.stringify(MODEL_ATLAS));
    await page.locator('#view-menu > summary').click();
    await page.locator('#motion').uncheck();
    await page.locator('#view-menu > summary').click();
    await page.locator('#nodes > g[data-id="readout"]').press('Enter');
    await page.locator('#nodes > g[data-id="readout.affine"]').press('Enter');
    await page.locator('#fit').click();
    const beforeCollapse = await bandToggle.boundingBox();
    const scaleBefore = await page.evaluate(() => d3.zoomTransform(document.querySelector('#graph')).k);
    const heightBefore = await cell.evaluate(node => node.__data__.height);
    await bandToggle.locator('.recurrent-band-title').click();
    const afterCollapse = await bandToggle.boundingBox();
    assert(Math.abs(beforeCollapse.x - afterCollapse.x) < 1 && Math.abs(beforeCollapse.y - afterCollapse.y) < 1,
      'Band title stays anchored while its details collapse');
    assert.equal(await page.evaluate(() => d3.zoomTransform(document.querySelector('#graph')).k), scaleBefore);
    assert((await cell.evaluate(node => node.__data__.height)) < heightBefore);
    assert.equal(await bandToggle.getAttribute('aria-expanded'), 'false');
    assert.equal(await cell.locator('.recurrent-parameter-band .recurrent-matrix').count(), 0);
    assert.equal(await cell.locator('.recurrent-feedback').count(), 4);
    assert.equal(await cell.locator('.recurrent-token').count(), 10);
    assert.equal(await cell.locator('.recurrent-use .recurrent-tanh').count(),5,'Tanh stays visible when shared arithmetic collapses');
    assert.equal(await page.locator('#nodes > g[data-id="readout.affine"]').getAttribute('data-computation-open'), 'true',
      'Collapsing W leaves independent readout details open');
    await checkGeometry();
    await bandToggle.press('Enter');
    assert.equal(await bandToggle.getAttribute('aria-expanded'), 'true');
    assert.equal(await cell.locator('.recurrent-parameter-band .recurrent-matrix').count(), 4);
    await bandToggle.press('Space');
    assert.equal(await bandToggle.getAttribute('aria-expanded'), 'false');
    await page.locator('#collapse-all').click();
    assert.equal(await bandToggle.getAttribute('aria-expanded'), 'false');
    await page.locator('#fit').click();
    await page.screenshot({path: '/tmp/rnn-timeline-collapsed.png'});
    await page.locator('#view-menu > summary').click();
    const collapsedDownload = page.waitForEvent('download');
    await page.locator('#export-svg').click();
    const collapsedSVG = fs.readFileSync(await (await collapsedDownload).path(), 'utf8');
    assert(!collapsedSVG.includes('data-part="weight"') && collapsedSVG.includes('data-band-expanded="false"'));
    assert(collapsedSVG.includes('z_t = [x_t | h_(t-1)] W + b'));
    assert(collapsedSVG.includes('data-time-steps="5"') && collapsedSVG.includes('data-from-time="4"') && collapsedSVG.includes('data-to-time="5"'));
    await page.locator('#view-menu > summary').click();
    await page.locator('#expand-level').click();
    assert.equal(await bandToggle.getAttribute('aria-expanded'), 'true', 'Expand level can reopen W');
    await page.locator('#collapse-all').click();
    await bandToggle.locator('.recurrent-band-control').click();
    assert.equal(await bandToggle.getAttribute('aria-expanded'), 'true', 'The corner plus matches the title interaction');
    await checkGeometry();
    assert.equal(await page.evaluate(() => JSON.stringify(MODEL_ATLAS)), modelBefore, 'Disclosure changes no model data');
    await page.locator('#fit').click();
    await cell.locator('.parameter-reference').click();
    assert.equal(await page.locator('#detail-title').innerText(), 'Shared cell W + b');
    assert.equal(await page.locator('#parameter-uses .parameter-use').count(), 1);
    assert.equal(await cell.locator('.recurrent-operation').count(), 1);
    await page.locator('#close-inspector').click();
    await page.locator('#view-menu > summary').click();
    const download = page.waitForEvent('download');
    await page.locator('#export-svg').click();
    const exported = fs.readFileSync(await (await download).path(), 'utf8');
    assert(exported.includes('next-time-step') && exported.includes('data-from-time="1"') && exported.includes('data-to-time="2"'));
    assert(exported.includes('data-concat-part="x"') && exported.includes('data-concat-part="h"'));
    assert(exported.includes('data-batch-size="2"') && exported.includes('data-batch-row="1"'));
    assert.equal((exported.match(/data-part="weight"/g) || []).length, 1);
    assert.equal((exported.match(/class="recurrent-band-body"/g) || []).length, 1);
    assert(!exported.includes('recurrent-parameter-link'));
    await page.locator('#view-menu > summary').click();
    await page.setViewportSize({width: 390, height: 844});
    await page.waitForTimeout(550);
    await page.locator('#fit').click();
    await page.waitForTimeout(550);
    await page.screenshot({path: '/tmp/rnn-timeline-mobile.png'});
    await bandToggle.press('Enter');
    assert.equal(await bandToggle.getAttribute('aria-expanded'), 'false');
    await page.locator('#fit').click();
    await checkGeometry();
    await page.screenshot({path: '/tmp/rnn-timeline-collapsed-mobile.png'});
    await bandToggle.press('Space');
    assert.equal(await bandToggle.getAttribute('aria-expanded'), 'true');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await cell.press('Enter');
    await page.locator('#inspector-toggle').click();
    assert((await page.locator('#detail-equation').innerText()).includes('tanh → h_t [2,8]'));
    assert.equal(await cell.locator('.recurrent-operation').count(), 1);
    await page.locator('#close-inspector').click();
    await page.setViewportSize({width:320,height:740});
    await page.locator('#fit').click(); await page.waitForTimeout(550);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await checkGeometry();
    assert.equal(fs.readFileSync(source, 'utf8'), before, 'Only the view changes, not the forward model');
    assert.deepEqual(errors, []);
    console.log('PASS two-sentence RNN: batch/word mapping, complete matrix equation, independent W collapse, stable anchor/zoom, keyboard/global controls, both SVG states and mobile');
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
