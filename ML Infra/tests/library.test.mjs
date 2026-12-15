import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, recordProgress, normalizeState, mergeStates, resumePlan } from '../site/lib/model.mjs';
import { courseQueue, courseVideos, courseProgress, groupCourses, latestPlayback, videoProgress } from '../site/lib/library.mjs';
import { ProgressStore, STORAGE_KEY } from '../site/lib/storage.mjs';

const a = 'aircAruvnKk', b = 'IHZwWFHWa-w', c = 'Ilg3gGewQ5U';
const playlistId = 'PLZHQObOWTQDNU6R1_67000Dx_ZCJB-3pi';
const first = { id: 'stanford-one', author: 'Stanford', title: 'CS336', topic: 'Systems', description: '', videos: [{ id: a, title: 'First' }, { id: b, title: 'Second' }], playlistId: null };
const second = { ...first, id: 'stanford-two', title: 'CS221' };
const third = { ...first, id: 'hungyi-2021', author: '李宏毅', title: '机器学习 2021' };
const remote = { ...first, id: 'remote-course', videos: [], playlistId };
const sample = (videoId, position = 30, completed = false, index = 0) => ({ videoId, position, completed, index, duration: 100, rate: 1 });
function disk() {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
}

test('The shelf has authors first and series inside, preserving course order', () => {
  const groups = groupCourses([first, third, second], emptyState());
  assert.deepEqual(groups.map(group => group.author), ['李宏毅', 'Stanford']);
  assert.deepEqual(groups.find(group => group.author === 'Stanford').courses.map(item => item.course.id), [first.id, second.id]);
  assert.equal(groupCourses([first, second, third], emptyState(), 'cs221')[0].courses.length, 1);
  assert.equal(groupCourses([first, second, third], emptyState(), 'Stanford')[0].courses.length, 2);
});

test('Pinned authors surround other authors without changing series order', () => {
  const courses = [
    first,
    { ...first, id: 'limu-one', author: '李沐' },
    { ...first, id: 'wang-first', author: '王树森' },
    third,
    { ...first, id: 'blue-one', author: '3Blue1Brown' },
    { ...first, id: 'wang-second', author: '王树森' },
    { ...first, id: 'new-author', author: 'New Author' },
    second,
  ];
  const groups = groupCourses(courses, emptyState());
  assert.deepEqual(groups.map(group => group.author), ['王树森', '李宏毅', '李沐', '3Blue1Brown', 'New Author', 'Stanford']);
  assert.deepEqual(groups[0].courses.map(item => item.course.id), ['wang-first', 'wang-second']);
  assert.deepEqual(groups.at(-1).courses.map(item => item.course.id), [first.id, second.id]);
});

test('Course completion counts finished videos, not a mid-video position or a guessed total', () => {
  let state = recordProgress(emptyState(), first.id, sample(a, 80, false), 100);
  assert.equal(courseProgress(first, state).completed, 0);
  assert.equal(courseProgress(first, state).total, 2);
  state = recordProgress(state, first.id, sample(a, 100, true), 200);
  assert.equal(courseProgress(first, state).percent, 50);
  state = recordProgress(state, first.id, sample(b, 100, true, 1), 300);
  assert.equal(courseProgress(first, state).finished, true);
  assert.equal(groupCourses([first, second], state, '', 'completed')[0].courses.length, 1);
  assert.equal(groupCourses([first, second], state, '', 'started').length, 0);
});

test('Every video keeps its own position and unstarted videos stay visible', () => {
  let state = recordProgress(emptyState(), first.id, sample(a, 23), 100);
  state = recordProgress(state, first.id, sample(b, 70, false, 1), 200);
  const rows = courseVideos(first, state);
  assert.equal(rows[0].record.position, 23);
  assert.equal(rows[1].record.position, 70);
  assert.equal(rows[1].progress.percent, 70);
  assert.equal(courseVideos(second, state)[0].progress.status, '未开始');
  assert.equal(resumePlan(first, state, [b, a], null, a).index, 1);
  assert.equal(resumePlan(first, state, [b, a], null, a).position, 13);
});

test('Rewatching retains historical completion without breaking the current resume position', () => {
  let state = recordProgress(emptyState(), first.id, sample(a, 100, true), 100);
  state = recordProgress(state, first.id, sample(a, 40, false), 200);
  assert.equal(state.courses[first.id].videos[a].completed, false);
  assert.equal(state.courses[first.id].videos[a].everCompleted, true);
  assert.equal(courseProgress(first, state).completed, 1);
  assert.equal(resumePlan(first, state, [a, b]).position, 30);
  assert.equal(videoProgress(state.courses[first.id].videos[a]).time, '0:40 / 1:40');
});

test('Browsing another course does not steal the continue banner', () => {
  let state = recordProgress(emptyState(), first.id, sample(a), 100);
  state.active = { courseId: second.id, updatedAt: 200 };
  assert.equal(latestPlayback([first, second], state).course.id, first.id);
  assert.equal(latestPlayback([first], emptyState()), null);
});

test('Remote playlist metadata survives reopening, independently from watching', () => {
  const storage = disk();
  const store = new ProgressStore(storage);
  store.rememberQueue(remote, [a, b], 100);
  assert.equal(store.state.active, null);
  assert.equal(Object.keys(store.state.courses).length, 0);
  const reopened = new ProgressStore(storage);
  assert.deepEqual(courseQueue(remote, reopened.state), [a, b]);
  assert.equal(courseProgress(remote, reopened.state).total, 2);
  assert.equal(courseProgress({ ...remote, playlistId: 'ANOTHER_PLAYLIST' }, reopened.state).total, null);
});

test('An unknown playlist never claims that recorded videos are the full course', () => {
  const state = recordProgress(emptyState(), remote.id, sample(a, 100, true, 4), 100);
  const progress = courseProgress(remote, state);
  assert.equal(progress.total, null);
  assert.equal(progress.percent, null);
  assert.equal(progress.finished, false);
  assert.equal(courseVideos(remote, state)[0].title, '第 5 讲');
});

test('Legacy v1 storage and backups retain their progress when new optional fields are missing', () => {
  const state = JSON.parse(JSON.stringify(recordProgress(emptyState(), first.id, sample(a, 100, true, 0), 100)));
  delete state.queues;
  delete state.courses[first.id].videos[a].everCompleted;
  delete state.courses[first.id].videos[a].index;
  const storage = disk();
  storage.setItem(STORAGE_KEY, JSON.stringify(state));
  const store = new ProgressStore(storage);
  assert.equal(store.issue, '');
  assert.equal(store.state.courses[first.id].videos[a].position, 100);
  assert.equal(store.state.courses[first.id].videos[a].everCompleted, true);
  assert.equal(store.state.courses[first.id].videos[a].index, 0);
  store.rememberQueue(remote, [a, b], 300);
  store.import(JSON.stringify({ app: 'education-ml-infra', state }));
  assert.deepEqual(courseQueue(remote, store.state), [a, b]);
});

test('Backup merge keeps newer positions and the fact of a historical completion', () => {
  const finished = recordProgress(emptyState(), first.id, sample(a, 100, true), 100);
  const replay = recordProgress(emptyState(), first.id, sample(a, 30, false), 200);
  for (const state of [mergeStates(finished, replay), mergeStates(replay, finished)]) {
    assert.equal(state.courses[first.id].videos[a].position, 30);
    assert.equal(state.courses[first.id].videos[a].everCompleted, true);
  }
});

test('Removed videos remain in records but are excluded from the current course completion', () => {
  const state = recordProgress(emptyState(), first.id, sample(c, 100, true), 100);
  assert.equal(courseProgress(first, state).completed, 0);
  assert.equal(state.courses[first.id].videos[c].everCompleted, true);
});

test('Invalid cached playlists are rejected without discarding valid legacy states', () => {
  const state = emptyState();
  state.queues[remote.id] = { source: playlistId, ids: ['invalid'], updatedAt: 100 };
  assert.throws(() => normalizeState(state));
  state.queues[remote.id].ids = [a];
  assert.equal(normalizeState(state).queues[remote.id].ids[0], a);
});

test('Course progress tracks watched and total duration when all lecture durations are known', () => {
  const timed = {
    ...first,
    videos: [{ id: a, title: 'First', duration: 1800 }, { id: b, title: 'Second', duration: 3600 }],
  };
  const empty = courseProgress(timed, emptyState());
  assert.equal(empty.watchedSeconds, 0);
  assert.equal(empty.totalSeconds, 5400);
  assert.equal(empty.timeLabel, '0m / 1h 30m');
  assert.equal(empty.label, '0 / 2 已看 · 0m / 1h 30m');
  assert.equal(courseVideos(timed, emptyState())[0].progress.time, '30:00');

  let state = recordProgress(emptyState(), timed.id, { videoId: a, position: 900, duration: 1800, rate: 1, index: 0, completed: false }, 100);
  const partial = courseProgress(timed, state);
  assert.equal(partial.watchedSeconds, 900);
  assert.equal(partial.timeLabel, '15m / 1h 30m');
  assert.equal(partial.percent, 16);

  // Rewatching a completed video keeps its full duration in watchedSeconds.
  state = recordProgress(state, timed.id, { videoId: a, position: 1800, duration: 1800, rate: 1, index: 0, completed: true }, 200);
  state = recordProgress(state, timed.id, { videoId: a, position: 120, duration: 1800, rate: 1, index: 0, completed: false }, 300);
  const rewatching = courseProgress(timed, state);
  assert.equal(rewatching.watchedSeconds, 1800);
  assert.equal(rewatching.timeLabel, '30m / 1h 30m');
  assert.equal(rewatching.percent, 33);

  // Missing duration on any video refuses to invent a totalSeconds.
  const incomplete = { ...timed, videos: [{ id: a, title: 'First', duration: 1800 }, { id: b, title: 'Second' }] };
  assert.equal(courseProgress(incomplete, state).totalSeconds, null);
  assert.equal(courseProgress(incomplete, state).timeLabel, '已看 30m');
});

test('Near-end records count as completed for both live saves and existing localStorage entries', () => {
  // 51:08 / 51:22 (14s left) and 49:58 / 49:58 (0s left) should both normalize to completed.
  const raw = {
    version: 1, active: { courseId: first.id, updatedAt: 200 }, settings: { rate: 1, rewind: 10 }, settingsAt: 0, queues: {},
    courses: {
      [first.id]: {
        current: { videoId: b, index: 1, updatedAt: 200 },
        videos: {
          [a]: { position: 2998, duration: 2998, rate: 1, updatedAt: 100, completed: false, everCompleted: false, index: 0 },
          [b]: { position: 3068, duration: 3082, rate: 1, updatedAt: 200, completed: false, everCompleted: false, index: 1 },
        },
      },
    },
  };
  const storage = disk();
  storage.setItem(STORAGE_KEY, JSON.stringify(raw));
  const store = new ProgressStore(storage);
  assert.equal(store.state.courses[first.id].videos[a].completed, true);
  assert.equal(store.state.courses[first.id].videos[b].completed, true);
  assert.equal(courseProgress(first, store.state).completed, 2);
  assert.equal(videoProgress(store.state.courses[first.id].videos[b]).status, '已完成');
  assert.equal(videoProgress(store.state.courses[first.id].videos[b]).percent, 100);

  // 35s remaining on a 51m lecture is still in progress.
  const unfinished = recordProgress(emptyState(), first.id, { videoId: a, position: 3047, duration: 3082, rate: 1, index: 0, completed: false }, 300);
  assert.equal(unfinished.courses[first.id].videos[a].completed, false);
  assert.equal(courseProgress(first, unfinished).completed, 0);

  // Short videos use a 5% tail (6s on a 120s clip).
  const shortDone = recordProgress(emptyState(), first.id, { videoId: a, position: 115, duration: 120, rate: 1, index: 0, completed: false }, 400);
  const shortOngoing = recordProgress(emptyState(), first.id, { videoId: a, position: 110, duration: 120, rate: 1, index: 0, completed: false }, 400);
  assert.equal(shortDone.courses[first.id].videos[a].completed, true);
  assert.equal(shortOngoing.courses[first.id].videos[a].completed, false);
});
