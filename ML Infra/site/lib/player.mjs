import { resumePlan, own, VIDEO_ID, isNearEnd } from './model.mjs';

// Player events can precede onReady (notably while the iframe is being replaced).
// A session owns one course and ignores all events after disposal.
export class PlaybackSession {
  constructor({ course, store, notify = () => {}, explicitIndex = null, requestedVideoId = null, wantsPlay = false }) {
    this.course = course;
    this.store = store;
    this.notify = notify;
    this.explicitIndex = explicitIndex;
    this.requestedVideoId = requestedVideoId;
    this.wantsPlay = wantsPlay;
    this.queue = course.videos.map(video => video.id);
    this.ready = false;
    this.disposed = false;
    this.restoring = true;
    this.lastPlayedId = null;
    this.lastActiveSnapshot = null;
    this.finishedId = null;
    this.state = -1;
    this.plan = null;
    this.unavailableRequested = false;
    this.lastSavedSnapshot = null;
  }

  cue(index, position, autoplay = false) {
    const spec = { index, startSeconds: position };
    if (autoplay && typeof this.player.loadPlaylist === 'function') {
      if (this.course.videos.length) this.player.loadPlaylist(this.queue, index, position);
      else this.player.loadPlaylist({ ...spec, listType: 'playlist', list: this.course.playlistId });
      return;
    }
    if (this.course.videos.length) this.player.cuePlaylist(this.queue, index, position);
    else this.player.cuePlaylist({ ...spec, listType: 'playlist', list: this.course.playlistId });
  }

  attach(player) {
    if (this.disposed) return;
    this.player = player;
    this.ready = true;
    // For a remote playlist, inspect its current IDs before restoring a saved index.
    const plan = resumePlan(this.course, this.store.state, this.queue, this.explicitIndex, this.requestedVideoId);
    this.plan = this.queue.length ? plan : null;
    const directPlay = !!(this.plan && this.wantsPlay);
    this.cue(this.plan?.index || 0, this.plan?.position || 0, directPlay);
    this.notify({ type: 'ready' });
  }

  refreshQueue() {
    const values = this.player?.getPlaylist?.();
    if (Array.isArray(values) && values.length && values.every(id => typeof id === 'string' && VIDEO_ID.test(id))) {
      this.queue = [...values];
      this.store.rememberQueue(this.course, values);
    }
  }

  videoTitle() {
    if (!this.ready || this.disposed) return '';
    const title = this.player?.getVideoData?.()?.title;
    return typeof title === 'string' ? title.trim() : '';
  }

  snapshot() {
    if (!this.ready || this.disposed) return null;
    const index = this.player.getPlaylistIndex();
    const videoId = this.queue[index];
    let actual;
    try { actual = new URL(this.player.getVideoUrl()).searchParams.get('v'); } catch { return null; }
    if (!videoId || actual !== videoId) return null;
    const position = this.player.getCurrentTime();
    const duration = this.player.getDuration();
    const rate = this.player.getPlaybackRate();
    if (![position, duration, rate].every(Number.isFinite) || position < 0 || duration < 0 || rate < .25 || rate > 4) return null;
    return { videoId, index, position, duration, rate };
  }

  save(completed = false) {
    if (this.restoring || this.disposed) return;
    const snapshot = this.snapshot();
    // CUED/UNSTARTED time zero must never replace a previous viewing position.
    if (!snapshot || snapshot.videoId !== this.lastPlayedId || ![0, 1, 2, 3].includes(this.state)) return;
    if (this.state === 1) this.lastActiveSnapshot = snapshot;
    const old = own(this.store.state.courses, this.course.id);
    const record = old && own(old.videos, snapshot.videoId);
    const value = { ...snapshot, completed: completed || isNearEnd(snapshot.position, snapshot.duration) || this.finishedId === snapshot.videoId || (this.state === 0 && !!record?.completed) };
    const signature = JSON.stringify(value);
    // Closing an unchanged paused player must not make an old position newer than a backup.
    if (signature === this.lastSavedSnapshot) return;
    this.store.save(this.course.id, value);
    this.lastSavedSnapshot = signature;
    this.notify({ type: 'saved', snapshot });
  }

  onState(value) {
    if (!this.ready || this.disposed) return;
    this.state = value;
    this.refreshQueue();
    if (this.restoring && (value === 5 || value === 1)) {
      if (value === 1) this.wantsPlay = true;
      if (!this.queue.length) {
        this.notify({ type: 'error', message: '无法载入选集，请重试。' });
        return;
      }
      const desired = this.plan || resumePlan(this.course, this.store.state, this.queue, this.explicitIndex, this.requestedVideoId);
      if (desired.missing && this.requestedVideoId) {
        this.unavailableRequested = true;
        this.wantsPlay = false;
        this.player.pauseVideo();
        this.notify({ type: 'error', message: '视频已移出合集，请在 YouTube 打开。' });
        return;
      }
      if (desired.missing) this.notify({ type: 'warning', message: '上次的视频已移出合集，已回到第一讲。' });
      this.restoring = false;
      // Re-cue by stable video identity after a playlist reorder, without marking it watched.
      if (!this.plan || this.player.getPlaylistIndex() !== desired.index) {
        this.plan = desired;
        this.cue(desired.index, desired.position, this.wantsPlay);
        this.notify({ type: 'queue', queue: this.queue });
        return;
      }
    }
    if (value === 5 && !this.restoring) {
      if (this.wantsPlay) {
        this.wantsPlay = false;
        this.player.playVideo();
      }
      this.notify({ type: 'queue', queue: this.queue });
    }
    if (value === 1 && !this.restoring) {
      this.wantsPlay = false;
      const snapshot = this.snapshot();
      if (snapshot) {
        // Mobile playlists can advance directly from the tail of a lecture without emitting ENDED (0).
        const prev = this.lastActiveSnapshot;
        if (prev && prev.videoId === this.lastPlayedId && snapshot.videoId !== prev.videoId &&
            snapshot.index === prev.index + 1 && isNearEnd(prev.position, prev.duration) &&
            this.finishedId !== prev.videoId) {
          this.finishedId = prev.videoId;
          this.store.save(this.course.id, { ...prev, position: prev.duration, completed: true });
        }
        this.lastPlayedId = snapshot.videoId;
        this.lastActiveSnapshot = snapshot;
        if (this.finishedId === snapshot.videoId) this.finishedId = null;
        const preferred = this.store.state.settings.rate;
        if (this.rates().includes(preferred) && snapshot.rate !== preferred) this.player.setPlaybackRate(preferred);
      }
      this.save();
    } else if (value === 2) this.save();
    else if (value === 0) {
      this.finishedId = this.snapshot()?.videoId || null;
      this.save(true);
    }
    this.notify({ type: 'state', state: value, queue: this.queue });
  }

  onRate(rate) {
    if (!this.ready || this.disposed || this.restoring || !Number.isFinite(rate)) return;
    // Ignore the player's reset-to-1 event while cueing a new lecture.
    if ([1, 2].includes(this.state) && this.snapshot()?.videoId === this.lastPlayedId) {
      this.store.settings({ rate });
      this.save();
    }
    this.notify({ type: 'rate', rate });
  }

  play() {
    if (this.unavailableRequested) return;
    if (!this.ready || this.restoring) { this.wantsPlay = true; return; }
    this.player.playVideo();
  }

  pause() {
    this.wantsPlay = false;
    if (this.ready && !this.disposed) {
      this.save();
      this.player.pauseVideo();
    }
  }

  seek(delta) {
    if (!this.ready || this.restoring) return;
    const snapshot = this.snapshot();
    if (!snapshot) return;
    this.player.seekTo(Math.max(0, Math.min(snapshot.duration || Infinity, snapshot.position + delta)), true);
  }

  rates() {
    if (!this.ready || this.disposed) return [];
    const values = this.player.getAvailablePlaybackRates?.();
    return Array.isArray(values) ? [...new Set(values.filter(value => Number.isFinite(value) && value >= .25 && value <= 4))].sort((a, b) => a - b) : [];
  }

  rate(value) {
    if (this.ready && !this.disposed && !this.rates().includes(value)) return;
    this.store.settings({ rate: value });
    if (this.ready && !this.disposed) this.player.setPlaybackRate(value);
  }

  dispose() {
    if (this.disposed) return;
    this.save();
    this.disposed = true;
    this.player?.destroy();
  }
}
