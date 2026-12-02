/* Shared-RNN regression; paired scalar coverage is in test-scalar-flow-browser.cjs. */
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {pathToFileURL} = require('node:url');
const {entry} = require('./backprop-math');

const root = path.join(__dirname, 'demos/backprop');
const url = pathToFileURL(path.join(root, 'index.html')).href;
const protectedFiles = ['demos/rnn/source.py', 'demos/backprop/reference.py',
  'demos/backprop/example-data.js', 'backprop-math.js'];
const digest = filename => crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname, filename))).digest('hex');
const beforeSources = Object.fromEntries(protectedFiles.map(filename => [filename, digest(filename)]));

async function main() {
  const failures = [], errors = [], externalRequests = [], failedRequests = [];
  async function check(label, operation) {
    try { await operation(); console.log('PASS ' + label); }
    catch (error) { failures.push(label + ': ' + error.message); console.error('FAIL ' + label + ': ' + error.message); }
  }
  const browser = await chromium.launch(process.env.CHROME_BIN ?
    {executablePath: process.env.CHROME_BIN} : {channel: 'chrome'});
  try {
    const page = await browser.newPage({viewport: {width: 1440, height: 1000}});
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('request', request => { if (/^https?:/.test(request.url())) externalRequests.push(request.url()); });
    page.on('requestfailed', request => failedRequests.push(request.url() + ': ' + request.failure()?.errorText));
    const node = id => page.locator(`.lesson-node[data-id="${id}"]`);
    const settle = () => page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    async function open(hash = '') {
      await page.goto(url + hash);
      await page.waitForFunction(() => document.getElementById('lesson-graph')?.dataset.ready === 'true');
      await settle();
    }
    async function geometry() {
      return page.evaluate(() => {
        const issues = [], nodes = [...document.querySelectorAll('.lesson-node')].map(element => element.__data__);
        const byId = new Map(nodes.map(node => [node.id, node]));
        const near = (a, b) => Math.abs(a - b) < 1e-5;
        const normal = {top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0]};
        const overlap = (a, b) => a.x + 0.5 < b.x + b.width && b.x + 0.5 < a.x + a.width &&
          a.y + 0.5 < b.y + b.height && b.y + 0.5 < a.y + a.height;
        function port(node, side) {
          if (side === 'top' || side === 'bottom') return [node.x + node.width / 2, node.y + (side === 'bottom' ? node.height : 0)];
          return [node.x + (side === 'right' ? node.width : 0), node.y + node.height / 2];
        }
        nodes.forEach((a, index) => nodes.slice(index + 1).forEach(b => {
          if (overlap(a, b)) issues.push('overlapping nodes:' + a.id + '/' + b.id);
        }));
        for (const edge of document.querySelectorAll('.lesson-edge')) {
          const {from, to, kind, fromSide, toSide} = edge.dataset;
          const id = from + '->' + to, d = edge.getAttribute('d');
          if (edge.getAttribute('fill') !== 'none' || edge.style.fill !== 'none' || getComputedStyle(edge).fill !== 'none') issues.push('filled curve:' + id);
          if (!edge.getAttribute('marker-end')?.includes('lesson-arrow-' + kind)) issues.push('missing arrowhead:' + id);
          const commands = [...d.matchAll(/([MC])([^MC]+)/g)];
          if (!d.startsWith('M') || !d.includes('C') || /[LQSAHVZT]/i.test(d)) issues.push('not continuous cubic:' + id);
          const coordinates = command => command[2].match(/[-+]?(?:\d*\.)?\d+(?:e[-+]?\d+)?/ig).map(Number);
          const start = coordinates(commands[0]), first = coordinates(commands[1]), last = coordinates(commands.at(-1));
          const end = last.slice(-2), firstVector = [first[0] - start[0], first[1] - start[1]];
          const lastVector = [end[0] - last[2], end[1] - last[3]];
          const sourcePort = port(byId.get(from), fromSide), targetPort = port(byId.get(to), toSide);
          if (!near(start[0], sourcePort[0]) || !near(start[1], sourcePort[1]) ||
              !near(end[0], targetPort[0]) || !near(end[1], targetPort[1])) issues.push('wrong edge port:' + id);
          for (const [vector, expected] of [[firstVector, normal[fromSide]], [lastVector, normal[toSide].map(value => -value)]]) {
            if (Math.abs(vector[0] * expected[1] - vector[1] * expected[0]) > 1e-5 ||
                vector[0] * expected[0] + vector[1] * expected[1] <= 0) issues.push('nonperpendicular endpoint:' + id);
          }
          if (kind === 'forward' && fromSide === 'top' && !(end[1] < start[1] && toSide === 'bottom')) issues.push('forward not upward:' + id);
          if (kind === 'gradient' && !(end[1] > start[1] && fromSide === 'bottom' && toSide === 'top')) issues.push('gradient not downward:' + id);
          const length = edge.getTotalLength(), count = Math.max(10, Math.ceil(length / 0.5));
          for (let sample = 1; sample < count; sample++) {
            const point = edge.getPointAtLength(length * sample / count);
            const hit = nodes.find(node => point.x > node.x + 0.4 && point.x < node.x + node.width - 0.4 &&
              point.y > node.y + 0.4 && point.y < node.y + node.height - 0.4);
            if (hit) { issues.push('curve crosses card:' + id + '/' + hit.id); break; }
          }
        }
        const camera = document.querySelector('#lesson-graph > g'), transform = camera.getAttribute('transform');
        camera.setAttribute('transform', 'translate(0,0) scale(1)');
        try {
          for (const card of document.querySelectorAll('.lesson-node')) {
            const node = card.__data__, labels = [...card.querySelectorAll('text')];
            for (const label of labels) {
              const box = label.getBBox();
              if (box.x < 0 || box.y < 0 || box.x + box.width > node.width + 0.1 || box.y + box.height > node.height + 0.1)
                issues.push('text outside card:' + node.id + '/' + label.getAttribute('class'));
            }
            labels.forEach((a, index) => labels.slice(index + 1).forEach(b => {
              if (overlap(a.getBBox(), b.getBBox())) issues.push('overlapping card text:' + node.id + '/' + a.getAttribute('class') + '/' + b.getAttribute('class'));
            }));
          }
          for (const label of document.querySelectorAll('.lesson-edge-label,.lesson-column')) {
            const box = label.getBBox(), hit = nodes.find(node => overlap(box, node));
            if (hit) issues.push('edge/column label overlaps card:' + label.textContent + '/' + hit.id);
          }
        } finally { camera.setAttribute('transform', transform); }
        return issues;
      });
    }
    async function layout(dialog = false) {
      return page.evaluate(dialog => {
        const issues = [], visible = element => element.getClientRects().length > 0;
        const inside = (box, outer, margin = 1) => box.left >= outer.left - margin && box.top >= outer.top - margin &&
          box.right <= outer.right + margin && box.bottom <= outer.bottom + margin;
        const viewport = {left: 0, top: 0, right: innerWidth, bottom: innerHeight};
        const selector = dialog ? '#source-dialog,#close-source' :
          '.appbar button,.appbar a,.appbar select,#lesson-controls input,#lesson-controls select,.viewport-controls,.gradient-summary,.gradient-term,.gradient-update';
        const controls = [...document.querySelectorAll(selector)].filter(visible);
        controls.forEach(element => {
          if (!inside(element.getBoundingClientRect(), viewport)) issues.push('offscreen:' + (element.id || element.className));
          if (element.scrollWidth > element.clientWidth + 1 && !(dialog && element.id === 'source-dialog'))
            issues.push('horizontal text overflow:' + (element.id || element.className));
        });
        if (!dialog) {
          const canvas = document.querySelector('.lesson-canvas').getBoundingClientRect();
          for (const node of document.querySelectorAll('.lesson-node')) {
            if (!inside(node.getBoundingClientRect(), canvas)) issues.push('fit clips node:' + node.dataset.id);
          }
          if (document.documentElement.scrollWidth > innerWidth + 1 || document.body.scrollWidth > innerWidth + 1) issues.push('page horizontal overflow');
          if (document.documentElement.scrollHeight > innerHeight + 1 || document.body.scrollHeight > innerHeight + 1) issues.push('page vertical overflow');
          const rule = document.getElementById('local-rule');
          if (!rule.hidden && (!inside(rule.getBoundingClientRect(), canvas) || rule.scrollWidth > rule.clientWidth + 1)) issues.push('local-rule overflow');
        } else {
          const box = document.getElementById('source-dialog');
          if (box.scrollWidth > box.clientWidth + 1) issues.push('source-dialog horizontal overflow');
        }
        return issues;
      }, dialog);
    }
    async function sourceDialog() {
      await page.locator('#source-toggle').click();
      assert.equal(await page.locator('#source-dialog').evaluate(dialog => dialog.open), true);
      assert.equal(await page.locator('#source-toggle').getAttribute('aria-expanded'), 'true');
      assert.match(await page.locator('#source-dialog').textContent(), /original RNN source has no loss or optimizer and is unchanged/i);
      assert.deepEqual(await layout(true), [], 'source modal and close control stay in viewport');
      const links = await page.locator('#rnn-scope a').evaluateAll(links => links.map(link => link.href));
      assert.equal(links.length, 3);
      links.forEach(href => assert(fs.existsSync(new URL(href)), 'source link exists: ' + href));
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.getElementById('source-dialog').open &&
        document.getElementById('source-toggle').getAttribute('aria-expanded') === 'false');
      assert.equal(await page.locator('#source-dialog').evaluate(dialog => dialog.open), false);
      assert.equal(await page.locator('#source-toggle').getAttribute('aria-expanded'), 'false');
      assert.equal(await page.locator('#source-toggle').evaluate(button => document.activeElement === button), true);
    }

    await open('#rnn');
    const originalFixture = await page.evaluate(() => JSON.stringify(window.BACKPROP_EXAMPLE));
    const example = JSON.parse(originalFixture);
    await check('offline entry and resource versions', async () => {
      assert.equal(await page.locator('html').getAttribute('lang'), 'en');
      assert.equal(await page.locator('#show-rnn').getAttribute('aria-pressed'), 'true');
      const resources = await page.locator('script[src],link[rel=stylesheet]').evaluateAll(nodes => nodes.map(node => node.src || node.href));
      for (const href of resources) assert(fs.existsSync(new URL(new URL(href).pathname, 'file://')), href);
      assert.equal(await page.locator('#play,#previous,#next,#tour-count,.play-controls').count(), 0);
      assert.equal(await page.getByRole('button', {name: /play flow|next step|previous step/i}).count(), 0);
      assert.equal(await page.evaluate(() => typeof window.ModelAtlasTour), 'undefined');
      assert.equal(await page.evaluate(() => /\p{Script=Han}/u.test(document.body.textContent)), false);
    });
    await check('local rule via node click, Enter, Space and Escape', async () => {
      await node('back-2').click();
      assert.equal(await page.locator('#local-rule').isVisible(), true);
      assert.equal(await page.locator('#rule-title').textContent(), 'Cell backward · t = 2');
      assert.match(await page.locator('#rule-content').textContent(), /downstream effects/i);
      await page.locator('#close-rule').click();
      await node('back-1').press('Enter');
      assert.equal(await page.locator('#rule-title').textContent(), 'Cell backward · t = 1');
      assert.equal(await node('back-1').getAttribute('aria-pressed'), 'true');
      await node('contribution-1').press('Space');
      assert.equal(await page.locator('#rule-title').textContent(), 'W contribution · t = 1');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#local-rule').isVisible(), false);
    });
    await check('desktop scope/source dialog', sourceDialog);
    await page.locator('#show-rnn').click(); await settle();
    await check('RNN geometry', async () => assert.deepEqual(await geometry(), []));
    await check('desktop RNN framing', async () => assert.deepEqual(await layout(), []));
    await page.screenshot({path: '/tmp/backprop-rnn.png'});
    await check('RNN selected entries and accumulated gradient', async () => {
      for (const [row, column] of [[0, 0], [3, 7], [4, 0], [7, 4], [11, 7]]) {
        await page.locator('#weight-row').selectOption(String(row));
        await page.locator('#weight-column').selectOption(String(column));
        const expected = entry(example, row, column);
        const total = Number(await page.locator('#gradient-summary').getAttribute('data-total'));
        assert(Math.abs(total - expected.total) < 1e-12);
        assert.match(await page.locator('#gradient-summary h3').textContent(), new RegExp(`W\\[${row},${column}\\]`));
        assert.equal(await page.locator('.gradient-term').count(), 4);
      }
      await page.locator('.gradient-term[data-node="contribution-1"]').click();
      assert.equal(await page.locator('#rule-title').textContent(), 'W contribution · t = 1');
      assert.match(await page.locator('#rule-content').textContent(), /first-use contribution is zero because h₀ is zero/);
      await page.keyboard.press('Escape');
      await page.locator('.gradient-term[data-node="accumulate"]').press('Enter');
      assert.match(await page.locator('#rule-content').textContent(), /raw gradients first/);
      await page.keyboard.press('Escape');
      assert.equal(await page.evaluate(() => JSON.stringify(window.BACKPROP_EXAMPLE)), originalFixture);
    });
    await check('RNN hash link opens requested explanation', async () => {
      await open('#rnn');
      assert.equal(await page.locator('#show-rnn').getAttribute('aria-pressed'), 'true');
      assert.equal(await node('cell-1').count(), 1);
    });
    await check('manual zoom and fit controls', async () => {
      const scale = () => page.evaluate(() => d3.zoomTransform(document.getElementById('lesson-graph')).k);
      const initial = await scale();
      await page.locator('#lesson-plus').click();
      assert((await scale()) > initial);
      await page.locator('#lesson-minus').click();
      assert(Math.abs((await scale()) - initial) < 1e-12);
      await page.locator('#lesson-graph').press('+');
      assert((await scale()) > initial);
      await page.locator('#lesson-graph').press('0');
      assert(Math.abs((await scale()) - initial) < 1e-12);
      assert.deepEqual(await layout(), []);
    });
    for (const viewport of [{width: 390, height: 844}, {width: 320, height: 740}]) {
      await page.setViewportSize(viewport); await settle();
      for (const mode of ['rnn']) {
        await page.locator('#show-' + mode).click(); await settle();
        await check(`${viewport.width}px ${mode} controls and framing`, async () => assert.deepEqual(await layout(), []));
        await check(`${viewport.width}px ${mode} card and curve geometry`, async () => assert.deepEqual(await geometry(), []));
        await check(`${viewport.width}px ${mode} local rule bounds`, async () => {
          await node('back-2').press('Enter');
          assert.equal(await page.locator('#local-rule').isVisible(), true);
          assert.deepEqual(await layout(), []);
          await page.locator('#close-rule').click();
        });
        if (await page.locator('#local-rule').isVisible()) await page.keyboard.press('Escape');
        if (mode === 'rnn') await page.screenshot({path: viewport.width === 390 ?
          '/tmp/backprop-mobile.png' : '/tmp/backprop-mobile-320.png'});
      }
      await check(`${viewport.width}px source dialog bounds`, sourceDialog);
      if (await page.locator('#source-dialog').evaluate(dialog => dialog.open)) await page.keyboard.press('Escape');
    }
    await check('offline execution, no errors or remote requests', async () => {
      assert.deepEqual(errors, []); assert.deepEqual(externalRequests, []); assert.deepEqual(failedRequests, []);
    });
    await check('all teaching and original RNN sources unchanged', async () => {
      for (const filename of protectedFiles) assert.equal(digest(filename), beforeSources[filename], filename);
      assert.equal(await page.evaluate(() => JSON.stringify(window.BACKPROP_EXAMPLE)), originalFixture);
    });
  } finally { await browser.close(); }
  if (failures.length) throw new Error(failures.length + ' browser checks failed:\n' + failures.join('\n'));
  console.log('PASS backprop browser: offline interaction, derivative selections, curved normal ports, readable cards, desktop/mobile scope and immutable source');
}
main().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
