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

export function emptyState() {
  return { version: 1, active: null, settings: { rate: 1, rewind: 10 }, settingsAt: 0, courses: map() };
}

export function normalizeState(input) {
  assert(object(input) && input.version === 1, '不支持的进度文件版本');
  assert(object(input.courses) && Object.keys(input.courses).length <= 500, '无效的课程进度');
  const state = emptyState();
  assert(object(input.settings) && finite(input.settings.rate, .25, 4) && [0, 10, 15].includes(input.settings.rewind), '无效的播放设置');
  assert(finite(input.settingsAt), '无效的设置时间');
  state.settings = { rate: input.settings.rate, rewind: input.settings.rewind };
  state.settingsAt = input.settingsAt;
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
      videos[videoId] = {
        position: record.duration > 0 ? Math.min(record.position, record.duration) : record.position,
        duration: record.duration, rate: record.rate, updatedAt: record.updatedAt, completed: record.completed,
      };
    }
    assert(object(course.current) && validVideoId(course.current.videoId) && own(videos, course.current.videoId), '无效的当前视频');
    assert(Number.isInteger(course.current.index) && finite(course.current.index, 0, 9999) && finite(course.current.updatedAt), '无效的合集位置');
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
  for (const [id, course] of Object.entries(incoming.courses)) {
    const existing = own(merged.courses, id);
    if (!existing) { merged.courses[id] = course; continue; }
    for (const [videoId, record] of Object.entries(course.videos)) {
      const previous = own(existing.videos, videoId);
      if (!previous || record.updatedAt >= previous.updatedAt) existing.videos[videoId] = record;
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
  course.current = { videoId: snapshot.videoId, index: snapshot.index, updatedAt: now };
  course.videos[snapshot.videoId] = {
    position: snapshot.duration > 0 ? Math.min(snapshot.position, snapshot.duration) : snapshot.position,
    duration: snapshot.duration, rate: snapshot.rate, updatedAt: now, completed: !!snapshot.completed,
  };
  next.courses[courseId] = course;
  next.active = { courseId, updatedAt: now };
  return next;
}

export function resumePlan(course, state, queue, explicitIndex = null) {
  const saved = own(state.courses, course.id);
  let index = explicitIndex ?? 0;
  let missing = false;
  if (explicitIndex === null && saved) {
    const found = queue.indexOf(saved.current.videoId);
    if (found >= 0) index = found;
    else if (!queue.length) index = saved.current.index;
    else missing = true;
  }
  index = Math.max(0, Math.min(index, Math.max(0, queue.length - 1)));
  const videoId = queue[index];
  const record = saved && videoId ? own(saved.videos, videoId) : null;
  let position = record && !record.completed ? Math.max(0, record.position - state.settings.rewind) : 0;
  if (explicitIndex === null && record?.completed && index + 1 < queue.length) {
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

export function youtubeLink(course, record) {
  const videoId = record?.videoId || course.videos[0]?.id;
  const url = new URL(videoId ? 'https://www.youtube.com/watch' : 'https://www.youtube.com/playlist');
  if (videoId) url.searchParams.set('v', videoId);
  if (course.playlistId) url.searchParams.set('list', course.playlistId);
  if (videoId && record?.position) url.searchParams.set('t', Math.floor(record.position) + 's');
  return url.href;
}
