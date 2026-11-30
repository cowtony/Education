import { own, currentRecord, formatTime } from './model.mjs';

const AUTHOR_POSITION = new Map([['王树森', 0], ['李宏毅', 1], ['Stanford', 3]]);

export function courseQueue(course, state) {
  if (course.videos.length) return course.videos.map(video => video.id);
  const saved = own(state.queues || {}, course.id);
  return saved?.source === course.playlistId ? [...saved.ids] : [];
}

export function videoProgress(record) {
  if (!record) return { status: '未开始', time: '', percent: 0, completed: false };
  const completed = record.completed || !!record.everCompleted;
  const percent = record.duration > 0 ? Math.min(100, Math.floor(record.position / record.duration * 100)) : null;
  return {
    status: completed ? '已完成' : '学习中',
    time: formatTime(record.position) + (record.duration > 0 ? ' / ' + formatTime(record.duration) : ''),
    percent, completed,
  };
}

export function courseVideos(course, state) {
  const ids = courseQueue(course, state);
  const records = own(state.courses, course.id)?.videos || {};
  // Without a known catalog, show recorded IDs, but never invent a total or an order.
  const entries = ids.length
    ? ids.map((id, index) => ({ id, index }))
    : Object.entries(records).map(([id, record]) => ({ id, index: record.index ?? null }))
      .sort((a, b) => (a.index ?? Infinity) - (b.index ?? Infinity) || a.id.localeCompare(b.id));
  return entries.map(({ id, index }) => {
    const record = own(records, id);
    return {
      id, index, record, progress: videoProgress(record),
      title: course.videos.find(video => video.id === id)?.title || (index !== null ? '第 ' + (index + 1) + ' 讲' : '视频 ' + id),
    };
  });
}

export function courseProgress(course, state) {
  const ids = courseQueue(course, state);
  const records = own(state.courses, course.id)?.videos || {};
  const relevant = ids.length ? [...new Set(ids)].map(id => own(records, id)).filter(Boolean) : Object.values(records);
  const completed = relevant.filter(record => record.completed || record.everCompleted).length;
  const total = ids.length ? new Set(ids).size : null;
  return {
    started: relevant.length, completed, total,
    finished: total !== null && completed === total,
    percent: total !== null ? Math.floor(completed / total * 100) : null,
    label: total !== null ? completed + ' / ' + total + ' 视频完成' : relevant.length ? '已记录 ' + relevant.length + ' 个视频 · 总数待载入' : '尚未开始 · 在线合集',
  };
}

export function groupCourses(courses, state, query = '', filter = 'all') {
  const term = query.trim().toLocaleLowerCase();
  const groups = new Map();
  for (const course of courses) {
    const progress = courseProgress(course, state);
    if (filter === 'started' && (!progress.started || progress.finished)) continue;
    if (filter === 'completed' && !progress.finished) continue;
    if (term && !(course.title + ' ' + course.author + ' ' + course.topic + ' ' + course.description).toLocaleLowerCase().includes(term)) continue;
    if (!groups.has(course.author)) groups.set(course.author, { author: course.author, courses: [] });
    groups.get(course.author).courses.push({ course, progress });
  }
  // Stable sorting keeps unlisted authors in their existing relative order.
  return [...groups.values()].sort((a, b) =>
    (AUTHOR_POSITION.get(a.author) ?? 2) - (AUTHOR_POSITION.get(b.author) ?? 2));
}

export function latestPlayback(courses, state) {
  const entries = courses.map(course => ({ course, record: currentRecord(state, course.id) })).filter(entry => entry.record);
  return entries.sort((a, b) => b.record.updatedAt - a.record.updatedAt)[0] || null;
}
