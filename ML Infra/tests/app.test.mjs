import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { emptyState, recordProgress } from '../site/lib/model.mjs';
import { STORAGE_KEY } from '../site/lib/storage.mjs';

// A small in-memory DOM exercises app wiring without a browser, network, or user data.
// This does not validate layout, Safari policies, or the real YouTube iframe.
class Element {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.attributes = new Map();
    this.dataset = {};
    this.style = {};
    this.listeners = new Map();
    this.hidden = false;
    this.value = '';
    this.isConnected = false;
    this.content = '';
    this.classes = new Set();
    this.classList = {
      toggle: (name, enabled) => { if (enabled) this.classes.add(name); else this.classes.delete(name); },
      contains: name => this.classes.has(name),
    };
  }
  get textContent() { return this.content + this.children.map(child => child.textContent).join(''); }
  set textContent(value) { this.replaceChildren(); this.content = String(value); }
  get firstElementChild() { return this.children[0]; }
  get options() { return this.children.filter(child => child.tagName === 'OPTION'); }
  connect(value) { this.isConnected = value; this.children.forEach(child => child.connect(value)); }
  append(...nodes) {
    for (const node of nodes) {
      this.children.push(node);
      node.parent = this;
      node.connect(this.isConnected);
    }
  }
  replaceChildren(...nodes) {
    this.children.forEach(child => { child.parent = null; child.connect(false); });
    this.children = [];
    this.content = '';
    this.append(...nodes);
  }
  setAttribute(key, value) {
    this.attributes.set(key, String(value));
    if (key.startsWith('data-')) this.dataset[key.slice(5)] = String(value);
    if (key === 'class') this.className = value;
  }
  removeAttribute(key) { this.attributes.delete(key); }
  addEventListener(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(listener);
  }
  emit(type, data = {}) { return Promise.all((this.listeners.get(type) || []).map(listener => listener({ target: this, ...data }))); }
  click() { return this.emit('click'); }
  focus() { this.focused = true; }
}

test('UI flow: authors first, quiet resume banner, independent video history, no autoplay on browsing', async t => {
  const html = await readFile(new URL('../site/index.html', import.meta.url), 'utf8');
  const elements = new Map();
  for (const match of html.matchAll(/<([a-z][a-z0-9]*)\b([^>]*\bid="([^"]+)"[^>]*)>/g)) {
    const element = new Element(match[1]);
    element.hidden = /\bhidden\b/.test(match[2]);
    element.connect(true);
    elements.set(match[3], element);
  }
  const navigation = [];
  const filters = [];
  for (const match of html.matchAll(/<button\b([^>]*\bdata-(view|filter)="([^"]+)"[^>]*)>/g)) {
    const button = new Element('button');
    button.setAttribute('data-' + match[2], match[3]);
    (match[2] === 'view' ? navigation : filters).push(button);
  }
  const document = {
    getElementById: id => elements.get(id),
    createElement: tag => new Element(tag),
    createElementNS: (_, tag) => new Element(tag),
    querySelectorAll: query => query === '[data-view]' ? navigation : query === '[data-filter]' ? filters :
      query === '[data-player-background]' ? [elements.get('catalog-view'), elements.get('data-view')] : [],
    addEventListener() {}, hidden: false, head: new Element('head'), body: new Element('body'),
    documentElement: { style: { overflow: '' } },
  };
  const a = 'aircAruvnKk', b = 'IHZwWFHWa-w', c = 'Ilg3gGewQ5U';
  const first = { id: 'course-one', title: 'CS336', author: 'Stanford', topic: 'Systems', language: 'English', description: '', videos: [{ id: a, title: 'First' }, { id: b, title: 'Second' }], resources: [], markdown: 'one.md' };
  const second = { ...first, id: 'course-two', title: 'CS221', videos: [{ id: c, title: 'Other' }] };
  const third = { ...first, id: 'course-three', title: '机器学习', author: '李宏毅' };
  const state = recordProgress(emptyState(), first.id, { videoId: a, index: 0, position: 80, duration: 100, rate: 1 }, 100);
  const values = new Map([[STORAGE_KEY, JSON.stringify(state)]]);
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
  const players = [];
  class Player {
    constructor(_, spec) {
      this.events = spec.events;
      this.playerVars = spec.playerVars;
      this.ids = [];
      this.index = 0;
      this.time = 0;
      this.rate = 1;
      this.plays = 0;
      this.loads = 0;
      this.state = -1;
      players.push(this);
      queueMicrotask(() => this.events.onReady({ target: this }));
    }
    emit(state) { this.state = state; this.events.onStateChange({ data: state }); }
    cuePlaylist(ids, index, time) { this.ids = ids; this.index = index; this.time = time; queueMicrotask(() => this.emit(5)); }
    loadPlaylist(ids, index, time) { this.loads++; this.plays++; this.ids = ids; this.index = index; this.time = time; queueMicrotask(() => this.emit(1)); }
    getPlaylist() { return this.ids; }
    getPlaylistIndex() { return this.index; }
    getVideoUrl() { return 'https://www.youtube.com/watch?v=' + this.ids[this.index]; }
    getCurrentTime() { return this.time; }
    getDuration() { return 100; }
    getPlaybackRate() { return this.rate; }
    getAvailablePlaybackRates() { return [1, 1.5, 2]; }
    setPlaybackRate(value) { this.rate = value; }
    playVideo() { this.plays++; queueMicrotask(() => this.emit(1)); }
    pauseVideo() { if (this.state === 1) this.emit(2); }
    destroy() { this.destroyed = true; }
    seekTo(value) { this.time = value; }
  }
  const fakeWindow = { localStorage: storage, YT: { Player }, scrollTo() {}, addEventListener() {} };
  const replacements = {
    document, window: fakeWindow, navigator: { onLine: true }, location: { hostname: 'localhost', origin: 'http://localhost' },
    matchMedia: () => ({ matches: false }), Option: class extends Element { constructor(text, value) { super('option'); this.textContent = text; this.value = value; } },
    fetch: async () => ({ ok: true, json: async () => ({ version: 1, courses: [first, second, third] }) }),
    setInterval: () => 1, setTimeout: () => 1, clearTimeout() {},
  };
  const originals = new Map();
  for (const [key, value] of Object.entries(replacements)) {
    originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  t.after(() => {
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  const settle = () => new Promise(resolve => setImmediate(resolve));
  const $ = id => elements.get(id);
  await import('../site/app.mjs');
  await settle();
  assert.deepEqual(navigation.map(button => button.dataset.view), ['catalog', 'data']);
  assert.equal($('catalog-view').hidden, false);
  assert.equal($('watch-view').hidden, true);
  assert.equal(players.length, 0);
  for (const removed of ['storage-label', 'save-label', 'transport-state', 'queue-hint', 'install-status']) {
    assert.equal(elements.has(removed), false, removed + ' should not be a permanent status label');
  }
  assert.ok(!html.includes('每 2 秒'));
  assert.ok(!html.includes('目录来自'));
  assert.equal($('resume-banner').hidden, false);
  assert.equal($('resume-title').textContent, 'CS336');
  assert.equal($('author-list').children.length, 2);
  const stanford = $('author-list').children.find(group => group.children[0].textContent.includes('Stanford'));
  assert.equal(stanford.open, false);
  assert.equal(stanford.children[1].children.length, 2);
  stanford.open = true;
  await stanford.emit('toggle');
  assert.equal(players.length, 0);
  await stanford.children[1].children[1].click();
  await settle();
  assert.equal($('watch-view').hidden, false);
  assert.equal($('player-stage').classList.contains('is-expanded'), false);
  assert.equal(players.at(-1).playerVars.autoplay, 0);
  assert.equal(players.at(-1).plays, 0);
  assert.equal($('player-message').hidden, true);
  players.at(-1).events.onAutoplayBlocked();
  assert.equal($('player-message').hidden, true);
  assert.equal($('play-toggle').attributes.get('aria-label'), '播放');
  assert.equal($('play-label').textContent, '播放');
  assert.equal($('course-resources').open, false);
  assert.equal(JSON.parse(values.get(STORAGE_KEY)).courses['course-two'], undefined);
  await $('back-to-library').click();
  assert.equal($('resume-title').textContent, 'CS336');
  assert.equal($('author-list').children.find(group => group.children[0].textContent.includes('Stanford')).open, true);
  await $('resume-open').click();
  assert.equal(document.body.classList.contains('player-expanded'), true);
  assert.equal($('player-stage').classList.contains('is-expanded'), true);
  assert.equal($('catalog-view').inert, true);
  assert.equal(document.documentElement.style.overflow, 'hidden');
  await settle();
  assert.equal(players.at(-1).playerVars.autoplay, 1);
  assert.equal(players.at(-1).loads, 1);
  assert.equal(players.at(-1).time, 70);
  assert.equal(players.at(-1).plays, 1);
  assert.equal($('play-label').textContent, '暂停');
  assert.equal($('playback-rate').disabled, false);
  $('playback-rate').value = '1.5';
  await $('playback-rate').emit('change');
  assert.equal(players.at(-1).rate, 1.5);
  assert.equal(JSON.parse(values.get(STORAGE_KEY)).settings.rate, 1.5);
  await $('lesson-list').children[1].children[0].click();
  await settle();
  const player = players.at(-1);
  assert.equal(player.rate, 1.5);
  assert.equal($('player-stage').classList.contains('is-expanded'), true);
  await $('expand-player').click();
  assert.equal(document.body.classList.contains('player-expanded'), false);
  assert.equal($('catalog-view').inert, false);
  assert.equal(document.documentElement.style.overflow, '');
  assert.equal($('expand-player').focused, true);
  player.time = 35;
  player.emit(2);
  const saved = JSON.parse(values.get(STORAGE_KEY));
  assert.equal(saved.courses[first.id].videos[a].position, 70);
  assert.equal(saved.courses[first.id].videos[b].position, 35);
  await navigation.find(button => button.dataset.view === 'data').click();
  assert.equal($('data-view').hidden, false);
  const history = $('progress-courses').children[0];
  assert.equal(history.children[1].children.length, 2);
  assert.match(history.textContent, /0:35/);
  await $('dismiss-resume').click();
  assert.equal($('resume-banner').hidden, true);
});
