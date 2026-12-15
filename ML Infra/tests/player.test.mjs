import test from 'node:test';
import assert from 'node:assert/strict';
import { PlaybackSession } from '../site/lib/player.mjs';
import { ProgressStore } from '../site/lib/storage.mjs';

const a = 'aircAruvnKk', b = 'IHZwWFHWa-w';
const course = { id: 'test-course', videos: [{ id: a }, { id: b }], playlistId: null };

function setup({ remote = false, saved = true, wantsPlay = false, requestedVideoId = null } = {}) {
  const storage = { value: null, getItem() { return this.value; }, setItem(_, value) { this.value = value; } };
  const store = new ProgressStore(storage);
  if (saved) store.save(course.id, { videoId: a, index: 0, position: 100, duration: 200, rate: 1 }, 100);
  const events = [];
  const player = {
    ids: remote ? [b, a] : [a, b], index: 0, position: 0, duration: 200, rate: 1,
    plays: 0, pauses: 0, destroyed: false, cues: [],
    cuePlaylist(spec, index, startSeconds) {
      const cue = Array.isArray(spec) ? { index, startSeconds } : spec;
      this.cues.push(cue);
      this.index = cue.index;
      this.position = cue.startSeconds;
    },
    getPlaylist() { return this.ids; },
    getPlaylistIndex() { return this.index; },
    getVideoUrl() { return 'https://www.youtube.com/watch?v=' + this.ids[this.index]; },
    getCurrentTime() { return this.position; },
    getDuration() { return this.duration; },
    getPlaybackRate() { return this.rate; },
    getAvailablePlaybackRates() { return [1, 1.5, 2]; },
    setPlaybackRate(rate) { this.rate = rate; },
    playVideo() { this.plays++; },
    pauseVideo() { this.pauses++; },
    seekTo(position) { this.position = position; },
    destroy() { this.destroyed = true; },
  };
  const session = new PlaybackSession({ course: remote ? { ...course, videos: [], playlistId: 'PLAYLIST012345' } : course, store, wantsPlay, requestedVideoId, notify: event => events.push(event) });
  return { session, player, store, events };
}

test('Cueing, polling and closing an unplayed video never overwrite saved progress', () => {
  const { session, player, store } = setup();
  session.attach(player);
  assert.equal(player.cues[0].startSeconds, 90);
  session.onState(5);
  session.save();
  session.pause();
  session.onState(2);
  session.dispose();
  assert.equal(store.state.courses[course.id].videos[a].position, 100);
});

test('Playback and pause save the current position and latest backward seek', () => {
  const { session, player, store } = setup();
  session.attach(player);
  session.onState(5);
  session.onState(1);
  player.position = 130;
  session.save();
  assert.equal(store.state.courses[course.id].videos[a].position, 130);
  session.seek(-15);
  session.onState(2);
  assert.equal(store.state.courses[course.id].videos[a].position, 115);
});

test('A remote playlist is re-cued using the saved video ID after reorder', () => {
  const { session, player, store } = setup({ remote: true, wantsPlay: true });
  session.attach(player);
  session.onState(5);
  assert.equal(player.cues.at(-1).index, 1);
  assert.equal(player.cues.at(-1).startSeconds, 90);
  session.onState(5);
  assert.equal(player.plays, 1);
  assert.equal(store.state.courses[course.id].videos[a].position, 100);
});

test('Missing saved videos surface a warning and retain their old progress', () => {
  const { session, player, store, events } = setup({ remote: true });
  player.ids = [b];
  session.attach(player);
  session.onState(5);
  assert.ok(events.some(event => event.type === 'warning'));
  assert.equal(store.state.courses[course.id].videos[a].position, 100);
});

test('Automatic advance stores separate video records and marks the ended lecture complete', () => {
  const { session, player, store } = setup();
  session.attach(player);
  session.onState(5);
  session.onState(1);
  player.position = 200;
  session.onState(0);
  assert.equal(store.state.courses[course.id].videos[a].completed, true);
  player.index = 1;
  player.position = 0;
  session.onState(3);
  session.save();
  assert.equal(store.state.courses[course.id].videos[b], undefined);
  session.onState(1);
  player.position = 20;
  session.save();
  assert.equal(store.state.courses[course.id].videos[b].position, 20);
  assert.equal(store.state.courses[course.id].videos[a].position, 200);
});

test('Late callbacks from a disposed course cannot corrupt another course', () => {
  const { session, player, store } = setup();
  session.attach(player);
  session.onState(5);
  session.onState(1);
  session.dispose();
  const before = JSON.stringify(store.state);
  player.index = 1;
  player.position = 50;
  session.onState(1);
  session.onRate(2);
  session.save();
  assert.equal(JSON.stringify(store.state), before);
  assert.equal(player.destroyed, true);
});

test('URL/playlist identity mismatch and invalid API values never get saved', () => {
  const { session, player, store } = setup();
  session.attach(player);
  session.onState(5);
  session.onState(1);
  const before = JSON.stringify(store.state);
  player.getVideoUrl = () => 'https://www.youtube.com/watch?v=otherId1234';
  session.save();
  assert.equal(JSON.stringify(store.state), before);
  player.getVideoUrl = () => 'https://www.youtube.com/watch?v=' + a;
  player.position = NaN;
  session.save();
  assert.equal(JSON.stringify(store.state), before);
});

test('User request before ready is honored only after cueing', () => {
  const { session, player } = setup({ saved: false });
  session.play();
  session.attach(player);
  assert.equal(player.plays, 0);
  session.onState(5);
  assert.equal(player.plays, 1);
});

test('Changing native playback speed while paused is remembered', () => {
  const { session, player, store } = setup();
  session.attach(player);
  session.onState(5);
  session.onState(1);
  session.onState(2);
  player.rate = 2;
  session.onRate(2);
  assert.equal(store.state.settings.rate, 2);
});

test('Background pause after ending does not unmark a completed lecture', () => {
  const { session, player, store } = setup();
  session.attach(player);
  session.onState(5);
  session.onState(1);
  player.position = 200;
  session.onState(0);
  session.onState(2);
  session.save();
  assert.equal(store.state.courses[course.id].videos[a].completed, true);
  player.position = 0;
  session.onState(1);
  assert.equal(store.state.courses[course.id].videos[a].completed, false);
  assert.equal(store.state.courses[course.id].videos[a].everCompleted, true);
});

test('Selecting a history video resolves by ID and caches the remote directory without marking it watched', () => {
  const { session, player, store } = setup({ remote: true, requestedVideoId: b });
  session.attach(player);
  session.onState(5);
  assert.equal(player.cues.at(-1).index, 0);
  assert.deepEqual(store.state.queues[course.id].ids, [b, a]);
  assert.equal(store.state.courses[course.id].videos[b], undefined);
});

test('An explicitly requested removed video never autoplays a different video', () => {
  const { session, player, events } = setup({ remote: true, requestedVideoId: a, wantsPlay: true });
  player.ids = [b];
  session.attach(player);
  session.onState(5);
  session.play();
  assert.equal(player.plays, 0);
  assert.ok(events.some(event => event.type === 'error'));
});

test('Closing an unchanged paused session does not rewrite its progress timestamp', () => {
  const { session, player, store } = setup();
  const save = store.save.bind(store);
  let writes = 0;
  store.save = (...args) => { writes++; save(...args); };
  session.attach(player);
  session.onState(5);
  session.onState(1);
  assert.equal(writes, 1);
  session.pause();
  session.onState(2);
  session.dispose();
  assert.equal(writes, 1);
});

test('Speed selection uses supported rates and rejects unsupported choices', () => {
  const { session, player, store } = setup();
  session.attach(player);
  session.onState(5);
  assert.deepEqual(session.rates(), [1, 1.5, 2]);
  session.rate(1.5);
  assert.equal(player.rate, 1.5);
  assert.equal(store.state.settings.rate, 1.5);
  session.rate(9);
  assert.equal(player.rate, 1.5);
  assert.equal(store.state.settings.rate, 1.5);
  session.dispose();
  assert.deepEqual(session.rates(), []);
});

test('Direct play uses loadPlaylist when available and preserves progress if autoplay is blocked', () => {
  const { session, player, store } = setup({ wantsPlay: true });
  player.loads = [];
  player.loadPlaylist = (ids, index, startSeconds) => {
    player.loads.push({ ids, index, startSeconds });
    player.index = index;
    player.position = startSeconds;
  };
  session.attach(player);
  assert.equal(player.loads.length, 1);
  assert.equal(player.loads[0].startSeconds, 90);
  assert.equal(player.cues.length, 0);
  // Blocked autoplay stops before state 1 and must not overwrite saved progress.
  session.wantsPlay = false;
  session.onState(5);
  session.save();
  session.dispose();
  assert.equal(store.state.courses[course.id].videos[a].position, 100);
});

test('Auto-advance from the tail of a lecture marks it complete even when ENDED is skipped', () => {
  const { session, player, store } = setup();
  session.attach(player);
  session.onState(5);
  session.onState(1);
  player.position = 198;
  session.save();
  // Mobile iframe skips state 0 and advances directly to the next video.
  player.index = 1;
  player.position = 1;
  session.onState(1);
  assert.equal(store.state.courses[course.id].videos[a].completed, true);
  assert.equal(store.state.courses[course.id].videos[a].everCompleted, true);
  assert.equal(store.state.courses[course.id].videos[b].position, 1);
});

test('Skipping early to the next video never marks the unfinished lecture complete', () => {
  const { session, player, store } = setup();
  session.attach(player);
  session.onState(5);
  session.onState(1);
  player.position = 120;
  session.save();
  player.index = 1;
  player.position = 0;
  session.onState(1);
  assert.equal(store.state.courses[course.id].videos[a].completed, false);
  assert.equal(store.state.courses[course.id].videos[a].everCompleted, false);
});

test('Pausing or closing near the end of a lecture marks it complete without ENDED', () => {
  const { session, player, store } = setup();
  player.duration = 3082;
  session.attach(player);
  session.onState(5);
  session.onState(1);
  player.position = 3068;
  session.onState(2);
  assert.equal(store.state.courses[course.id].videos[a].completed, true);
  assert.equal(store.state.courses[course.id].videos[a].everCompleted, true);
});

test('Runtime videoTitle falls back cleanly when player exposes getVideoData', () => {
  const { session, player } = setup();
  player.getVideoData = () => ({ title: '  Live Lecture Title  ' });
  assert.equal(session.videoTitle(), '');
  session.attach(player);
  assert.equal(session.videoTitle(), 'Live Lecture Title');
  session.dispose();
  assert.equal(session.videoTitle(), '');
});
