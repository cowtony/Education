import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, normalizeState, mergeStates, recordProgress, resumePlan, formatTime, youtubeLink } from '../site/lib/model.mjs';
import { ProgressStore, STORAGE_KEY } from '../site/lib/storage.mjs';

const a = 'aircAruvnKk';
const b = 'IHZwWFHWa-w';
const course = { id: 'test-course', videos: [{ id: a }, { id: b }], playlistId: null };
const snapshot = (position = 100, videoId = a) => ({ videoId, index: 0, position, duration: 200, rate: 1.5 });
class MemoryStorage {
  constructor() { this.items = new Map(); }
  getItem(key) { return this.items.get(key) ?? null; }
  setItem(key, value) { this.items.set(key, value); }
  removeItem(key) { this.items.delete(key); }
}

test('Progress survives closing and reopening the store', () => {
  const disk = new MemoryStorage();
  const first = new ProgressStore(disk);
  first.save(course.id, snapshot(), 100);
  const reopened = new ProgressStore(disk);
  assert.equal(reopened.state.courses[course.id].videos[a].position, 100);
  assert.equal(reopened.state.active.courseId, course.id);
});

test('Resume uses video ID after playlist reorder, never a stale index', () => {
  const state = recordProgress(emptyState(), course.id, snapshot(), 100);
  assert.deepEqual(resumePlan(course, state, [b, a]), { index: 1, position: 90, missing: false });
  assert.deepEqual(resumePlan(course, state, [b]), { index: 0, position: 0, missing: true });
  assert.equal(resumePlan(course, state, [a, b], 1).position, 0);
});

test('Completed lectures advance; replaying a completed final lecture starts at zero', () => {
  let state = recordProgress(emptyState(), course.id, { ...snapshot(), completed: true }, 100);
  assert.deepEqual(resumePlan(course, state, [a, b]), { index: 1, position: 0, missing: false });
  state = recordProgress(state, course.id, { ...snapshot(200, b), index: 1, completed: true }, 200);
  assert.deepEqual(resumePlan(course, state, [a, b]), { index: 1, position: 0, missing: false });
});

test('Merging preserves the newest position, including intentional backward seeks', () => {
  const old = recordProgress(emptyState(), course.id, snapshot(150), 100);
  const next = recordProgress(emptyState(), course.id, snapshot(50), 200);
  assert.equal(mergeStates(old, next).courses[course.id].videos[a].position, 50);
  assert.equal(mergeStates(next, old).courses[course.id].videos[a].position, 50);
});

test('Concurrent tabs retain independent course progress', () => {
  const disk = new MemoryStorage();
  const one = new ProgressStore(disk);
  const two = new ProgressStore(disk);
  one.save('course-one', snapshot(), 100);
  two.save('course-two', snapshot(60, b), 200);
  one.save('course-one', snapshot(120), 300);
  const reopened = new ProgressStore(disk);
  assert.equal(Object.keys(reopened.state.courses).length, 2);
  assert.equal(reopened.state.courses['course-two'].videos[b].position, 60);
});

test('Export/import merges and rejects invalid backups without changing progress', () => {
  const store = new ProgressStore(new MemoryStorage());
  store.save(course.id, snapshot(), 100);
  const other = new ProgressStore(new MemoryStorage());
  other.import(store.backup());
  assert.equal(other.state.courses[course.id].videos[a].position, 100);
  const before = other.backup();
  assert.throws(() => other.import('{"app":"another-app"}'));
  assert.throws(() => other.import('not json'));
  assert.throws(() => other.import('x'.repeat(2 * 1024 * 1024 + 1)));
  assert.deepEqual(JSON.parse(other.backup()).state, JSON.parse(before).state);
});

test('Corrupted data is preserved, not silently overwritten with an empty state', () => {
  const disk = new MemoryStorage();
  disk.setItem(STORAGE_KEY, 'corrupted original');
  const store = new ProgressStore(disk);
  assert.equal(store.recoveryRaw, 'corrupted original');
  store.save(course.id, snapshot());
  assert.equal(disk.getItem(STORAGE_KEY), 'corrupted original');
  assert.equal(store.state.courses[course.id].videos[a].position, 100);
  assert.ok(store.issue);
});

test('Quota/privacy failures keep session progress and report that it is not durable', () => {
  const disk = new MemoryStorage();
  disk.setItem = () => { throw new Error('quota exceeded'); };
  const store = new ProgressStore(disk);
  store.save(course.id, snapshot());
  assert.equal(store.state.courses[course.id].videos[a].position, 100);
  assert.ok(store.issue);
  const denied = new ProgressStore(null);
  denied.save(course.id, snapshot());
  assert.ok(denied.issue);
});

test('Reset removes only this application namespace', () => {
  const disk = new MemoryStorage();
  disk.setItem('another-app', 'keep');
  const store = new ProgressStore(disk);
  store.save(course.id, snapshot());
  store.reset();
  assert.equal(disk.getItem('another-app'), 'keep');
  assert.equal(disk.getItem(STORAGE_KEY), null);
});

test('Backup schema rejects negative times, future versions, unsafe IDs and invalid rates', () => {
  const state = recordProgress(emptyState(), course.id, snapshot());
  for (const mutate of [
    value => { value.version = 2; },
    value => { value.courses[course.id].videos[a].position = -1; },
    value => { value.settings.rate = 100; },
    value => { value.courses[course.id].current.index = 1.2; },
    value => { value.active.courseId = '__proto__'; },
    value => { value.active.courseId = undefined; },
    value => { value.active.courseId = 12345; },
  ]) {
    const candidate = structuredClone(state);
    mutate(candidate);
    assert.throws(() => normalizeState(candidate));
  }
});

test('Object-like IDs cannot pollute prototypes', () => {
  const state = recordProgress(emptyState(), 'constructor', snapshot(30, 'constructor'), 100);
  assert.equal(normalizeState(state).courses.constructor.videos.constructor.position, 30);
  assert.equal({}.position, undefined);
});

test('Time labels and original-site URLs preserve the video and position', () => {
  assert.equal(formatTime(3661.9), '1:01:01');
  assert.equal(formatTime(NaN), '0:00');
  const url = new URL(youtubeLink(course, { videoId: b, position: 72.8 }));
  assert.equal(url.searchParams.get('v'), b);
  assert.equal(url.searchParams.get('t'), '72s');
});
