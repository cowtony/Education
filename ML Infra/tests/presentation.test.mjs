import test from 'node:test';
import assert from 'node:assert/strict';
import { PlayerPresentation } from '../site/lib/presentation.mjs';

function setup({ native = true, rotation = true, denied = false } = {}) {
  const events = new Map();
  const calls = [];
  const host = {};
  const document = {
    fullscreenElement: null,
    addEventListener(type, handler) { events.set(type, handler); },
    async exitFullscreen() {
      calls.push('exit');
      this.fullscreenElement = null;
      events.get('fullscreenchange')();
    },
  };
  if (native) host.requestFullscreen = async () => {
    calls.push('request');
    if (denied) throw new Error('NotAllowedError');
    document.fullscreenElement = host;
    events.get('fullscreenchange')();
  };
  const orientation = rotation ? {
    async lock(value) { calls.push(value); },
    unlock() { calls.push('unlock'); },
  } : {};
  const changes = [];
  const presentation = new PlayerPresentation({ host, document, orientation, onChange: value => changes.push(value) });
  return { presentation, document, host, calls, changes, events, orientation };
}

test('Fullscreen wraps the toolbar, then requests landscape when supported', async () => {
  const { presentation, document, host, calls } = setup();
  await presentation.enter();
  assert.equal(document.fullscreenElement, host);
  assert.equal(presentation.open, true);
  assert.equal(presentation.mode, 'native');
  assert.deepEqual(calls, ['request', 'landscape']);
  await presentation.exit();
  assert.equal(presentation.open, false);
  assert.deepEqual(calls, ['request', 'landscape', 'exit', 'unlock']);
});

test('iPhone-like missing APIs use page expansion without claiming a landscape lock', async () => {
  const { presentation, calls, events } = setup({ native: false, rotation: false });
  await presentation.enter();
  assert.equal(presentation.open, true);
  assert.equal(presentation.mode, 'expanded');
  assert.deepEqual(calls, []);
  let prevented = false;
  events.get('keydown')({ key: 'Escape', preventDefault() { prevented = true; } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(prevented, true);
  assert.equal(presentation.open, false);
});

test('Fullscreen denial silently leaves a usable expanded player', async () => {
  const { presentation, calls } = setup({ denied: true });
  await presentation.toggle();
  assert.equal(presentation.mode, 'expanded');
  assert.equal(presentation.pending, false);
  await presentation.toggle();
  assert.equal(presentation.open, false);
  assert.deepEqual(calls, ['request']);
});

test('Orientation rejection does not break fullscreen or unlock another owner', async () => {
  const { presentation, orientation, calls } = setup();
  orientation.lock = async () => { throw new Error('NotSupportedError'); };
  await presentation.enter();
  assert.equal(presentation.mode, 'native');
  await presentation.exit();
  assert.deepEqual(calls, ['request', 'exit']);
});

test('Exiting with the browser fullscreen control restores the page and orientation', async () => {
  const { presentation, document, events, calls } = setup();
  await presentation.enter();
  document.fullscreenElement = null;
  events.get('fullscreenchange')();
  assert.equal(presentation.open, false);
  assert.equal(calls.at(-1), 'unlock');
});

test('YouTube or unrelated fullscreen events do not expand our player or request rotation', () => {
  const { presentation, document, events, calls } = setup();
  document.fullscreenElement = { iframe: true };
  events.get('fullscreenchange')();
  assert.equal(presentation.open, false);
  assert.deepEqual(calls, []);
});

test('A late landscape lock is released if the user exits while it is pending', async () => {
  const { presentation, orientation, calls } = setup();
  let finishLock;
  orientation.lock = () => new Promise(resolve => { finishLock = resolve; });
  const entering = presentation.enter();
  await new Promise(resolve => setImmediate(resolve));
  await presentation.exit();
  finishLock();
  await entering;
  assert.equal(presentation.open, false);
  assert.equal(presentation.pending, false);
  assert.equal(presentation.locked, false);
  assert.equal(calls.at(-1), 'unlock');
});

test('A late native fullscreen request is exited after a close request', async () => {
  const { presentation, document, host, calls, events } = setup();
  let finishRequest;
  host.requestFullscreen = () => new Promise(resolve => { finishRequest = resolve; });
  const entering = presentation.enter();
  await presentation.exit();
  document.fullscreenElement = host;
  events.get('fullscreenchange')();
  finishRequest();
  await entering;
  assert.equal(document.fullscreenElement, null);
  assert.equal(presentation.open, false);
  assert.deepEqual(calls, ['exit']);
});

test('Prefixed Safari fullscreen works without assuming orientation APIs', async () => {
  const { presentation, document, host, events } = setup({ native: false, rotation: false });
  host.webkitRequestFullscreen = async () => {
    document.webkitFullscreenElement = host;
    events.get('webkitfullscreenchange')();
  };
  delete document.exitFullscreen;
  document.webkitExitFullscreen = async () => {
    document.webkitFullscreenElement = null;
    events.get('webkitfullscreenchange')();
  };
  await presentation.enter();
  assert.equal(presentation.mode, 'native');
  await presentation.exit();
  assert.equal(presentation.open, false);
});

test('An exit failure keeps the exit control available', async () => {
  const { presentation, document } = setup();
  await presentation.enter();
  document.exitFullscreen = async () => { throw new Error('Denied'); };
  await presentation.exit();
  assert.equal(presentation.open, true);
  assert.equal(presentation.mode, 'native');
});
