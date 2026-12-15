export const COURSE_ID = /^[a-z][a-z0-9-]{1,79}$/;
export const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
export const own = (object, key) => Object.hasOwn(object, key) ? object[key] : undefined;
const map = () => Object.create(null);
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const finite = (value, min = 0, max = Number.MAX_SAFE_INTEGER) =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const validCourseId = value => typeof value === 'string' && COURSE_ID.test(value);
const validVideoId = value => typeof value === 'string' && VIDEO_ID.test(value);

export function isNearEnd(position, duration) {
  if (!finite(position) || !finite(duration) || duration <= 0) return false;
  return duration - position <= Math.min(30, duration * 0.05);
}

export function emptyState() {
  return { version: 1, active: null, settings: { rate: 1, rewind: 10 }, settingsAt: 0, courses: map(), queues: map() };
}

export function normalizeState(input) {
  assert(object(input) && input.version === 1, '不支持的进度文件版本');
  assert(object(input.courses) && Object.keys(input.courses).length <= 500, '无效的课程进度');
  const state = emptyState();
  assert(object(input.settings) && finite(input.settings.rate, .25, 4) && [0, 10, 15].includes(input.settings.rewind), '无效的播放设置');
  assert(finite(input.settingsAt), '无效的设置时间');
  state.settings = { rate: input.settings.rate, rewind: input.settings.rewind };
  state.settingsAt = input.settingsAt;
  if (input.queues !== undefined) {
    assert(object(input.queues) && Object.keys(input.queues).length <= 500, '无效的课程目录缓存');
    let entries = 0;
    for (const [id, queue] of Object.entries(input.queues)) {
      assert(validCourseId(id) && object(queue) && typeof queue.source === 'string' && /^[A-Za-z0-9_-]{10,100}$/.test(queue.source), '无效的合集来源');
      assert(Array.isArray(queue.ids) && queue.ids.length > 0 && queue.ids.every(validVideoId) && finite(queue.updatedAt), '无效的视频目录');
      entries += queue.ids.length;
      assert(entries <= 10000, '课程目录过大');
      state.queues[id] = { source: queue.source, ids: [...queue.ids], updatedAt: queue.updatedAt };
    }
  }
  if (input.active !== null) {
    assert(object(input.active) && validCourseId(input.active.courseId) && finite(input.active.updatedAt), '无效的当前课程');
    state.active = { courseId: input.active.courseId, updatedAt: input.active.updatedAt };
  }
  let count = 0;
  for (const [id, course] of Object.entries(input.courses)) {
    assert(COURSE_ID.test(id) && object(course) && object(course.videos), '无效的课程 ID');
    const videos = map();
    for (const [videoId, record] of Object.entries(course.videos)) {
      assert(++count <= 10000 && VIDEO_ID.test(videoId) && object(record), '无效的视频进度');
      assert(finite(record.position) && finite(record.duration) && finite(record.rate, .25, 4) && finite(record.updatedAt) && typeof record.completed === 'boolean', '无效的播放位置');
      assert(record.everCompleted === undefined || typeof record.everCompleted === 'boolean', '无效的完成状态');
      assert(record.index === undefined || record.index === null || Number.isInteger(record.index) && finite(record.index, 0, 9999), '无效的视频序号');
      const position = record.duration > 0 ? Math.min(record.position, record.duration) : record.position;
      const completed = record.completed || isNearEnd(position, record.duration);
      videos[videoId] = {
        position,
        duration: record.duration, rate: record.rate, updatedAt: record.updatedAt, completed,
        everCompleted: completed || !!record.everCompleted, index: record.index ?? null,
      };
    }
    assert(object(course.current) && validVideoId(course.current.videoId) && own(videos, course.current.videoId), '无效的当前视频');
    assert(Number.isInteger(course.current.index) && finite(course.current.index, 0, 9999) && finite(course.current.updatedAt), '无效的合集位置');
    if (videos[course.current.videoId].index === null) videos[course.current.videoId].index = course.current.index;
    state.courses[id] = {
      current: { videoId: course.current.videoId, index: course.current.index, updatedAt: course.current.updatedAt },
      videos,
    };
  }
  return state;
}

export function mergeStates(left, right) {
  const merged = normalizeState(left);
  const incoming = normalizeState(right);
  if (incoming.active && (!merged.active || incoming.active.updatedAt >= merged.active.updatedAt)) merged.active = incoming.active;
  if (incoming.settingsAt >= merged.settingsAt) {
    merged.settings = incoming.settings;
    merged.settingsAt = incoming.settingsAt;
  }
  for (const [id, queue] of Object.entries(incoming.queues)) {
    if (!own(merged.queues, id) || queue.updatedAt >= merged.queues[id].updatedAt) merged.queues[id] = queue;
  }
  for (const [id, course] of Object.entries(incoming.courses)) {
    const existing = own(merged.courses, id);
    if (!existing) { merged.courses[id] = course; continue; }
    for (const [videoId, record] of Object.entries(course.videos)) {
      const previous = own(existing.videos, videoId);
      const latest = !previous || record.updatedAt >= previous.updatedAt ? record : previous;
      existing.videos[videoId] = { ...latest, everCompleted: !!(previous?.everCompleted || record.everCompleted) };
    }
    if (course.current.updatedAt >= existing.current.updatedAt) existing.current = course.current;
  }
  return merged;
}

export function recordProgress(state, courseId, snapshot, now = Date.now()) {
  assert(validCourseId(courseId) && validVideoId(snapshot.videoId), 'Invalid progress identity');
  assert(finite(snapshot.position) && finite(snapshot.duration) && finite(snapshot.rate, .25, 4), 'Invalid player snapshot');
  assert(Number.isInteger(snapshot.index) && finite(snapshot.index, 0, 9999), 'Invalid playlist index');
  const next = normalizeState(state);
  const course = own(next.courses, courseId) || { current: null, videos: map() };
  const previous = own(course.videos, snapshot.videoId);
  course.current = { videoId: snapshot.videoId, index: snapshot.index, updatedAt: now };
  const position = snapshot.duration > 0 ? Math.min(snapshot.position, snapshot.duration) : snapshot.position;
  const completed = !!snapshot.completed || isNearEnd(position, snapshot.duration);
  course.videos[snapshot.videoId] = {
    position,
    duration: snapshot.duration, rate: snapshot.rate, updatedAt: now, completed,
    everCompleted: !!(completed || previous?.everCompleted), index: snapshot.index,
  };
  next.courses[courseId] = course;
  next.active = { courseId, updatedAt: now };
  return next;
}

export function resumePlan(course, state, queue, explicitIndex = null, requestedVideoId = null) {
  const saved = own(state.courses, course.id);
  let index = explicitIndex ?? 0;
  let missing = false;
  if (requestedVideoId || explicitIndex === null && saved) {
    const found = queue.indexOf(requestedVideoId || saved.current.videoId);
    if (found >= 0) index = found;
    else if (!queue.length) index = saved?.current.index || 0;
    else missing = true;
  }
  index = Math.max(0, Math.min(index, Math.max(0, queue.length - 1)));
  const videoId = queue[index];
  const record = saved && videoId ? own(saved.videos, videoId) : null;
  let position = record && !record.completed ? Math.max(0, record.position - state.settings.rewind) : 0;
  if (!requestedVideoId && explicitIndex === null && record?.completed && index + 1 < queue.length) {
    index += 1;
    position = 0;
  }
  return { index, position, missing };
}

export function currentRecord(state, courseId) {
  const course = own(state.courses, courseId);
  return course ? { ...course.current, ...own(course.videos, course.current.videoId) } : null;
}

export function formatTime(seconds) {
  const value = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const hours = Math.floor(value / 3600);
  const minutes = Math.floor(value / 60) % 60;
  const tail = String(value % 60).padStart(2, '0');
  return hours ? hours + ':' + String(minutes).padStart(2, '0') + ':' + tail : minutes + ':' + tail;
}

export function formatDuration(seconds) {
  const value = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  if (value === 0) return '0m';
  if (value < 60) return '<1m';
  const totalMinutes = Math.floor(value / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (!hours) return minutes + 'm';
  return minutes ? hours + 'h ' + minutes + 'm' : hours + 'h';
}

export function youtubeLink(course, record) {
  const videoId = record?.videoId || course.videos[0]?.id;
  const url = new URL(videoId ? 'https://www.youtube.com/watch' : 'https://www.youtube.com/playlist');
  if (videoId) url.searchParams.set('v', videoId);
  if (course.playlistId) url.searchParams.set('list', course.playlistId);
  if (videoId && record?.position) url.searchParams.set('t', Math.floor(record.position) + 's');
  return url.href;
}
