import { own, currentRecord, formatTime, formatDuration, isNearEnd } from './model.mjs';

const AUTHOR_POSITION = new Map([['王树森', 0], ['李宏毅', 1], ['Stanford', 3]]);

export function courseQueue(course, state) {
  if (course.videos.length) return course.videos.map(video => video.id);
  const saved = own(state.queues || {}, course.id);
  return saved?.source === course.playlistId ? [...saved.ids] : [];
}

export function videoProgress(record, fallbackDuration = 0) {
  const knownDuration = fallbackDuration > 0 ? fallbackDuration : 0;
  if (!record) return { status: '未开始', time: knownDuration ? formatTime(knownDuration) : '', percent: 0, completed: false };
  const duration = record.duration > 0 ? record.duration : knownDuration;
  const nearEnd = isNearEnd(record.position, duration);
  const completed = record.completed || !!record.everCompleted || nearEnd;
  const percent = duration > 0 ? ((record.completed || nearEnd) ? 100 : Math.min(100, Math.floor(record.position / duration * 100))) : null;
  return {
    status: completed ? '已完成' : '学习中',
    time: formatTime(record.position) + (duration > 0 ? ' / ' + formatTime(duration) : ''),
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
    const meta = course.videos.find(video => video.id === id);
    return {
      id, index, record, duration: meta?.duration || 0,
      progress: videoProgress(record, meta?.duration || 0),
      title: meta?.title || (index !== null ? '第 ' + (index + 1) + ' 讲' : '视频 ' + id),
    };
  });
}

export function courseProgress(course, state) {
  const ids = courseQueue(course, state);
  const uniqueIds = ids.length ? [...new Set(ids)] : [];
  const records = own(state.courses, course.id)?.videos || {};
  const metaById = new Map(course.videos.map(video => [video.id, video]));
  const relevant = uniqueIds.length ? uniqueIds.map(id => own(records, id)).filter(Boolean) : Object.values(records);
  const total = uniqueIds.length || null;

  let completed = 0;
  let watchedSeconds = 0;
  let totalSeconds = uniqueIds.length ? 0 : null;
  if (uniqueIds.length) {
    for (const id of uniqueIds) {
      const record = own(records, id);
      const metaDuration = metaById.get(id)?.duration || 0;
      const duration = record?.duration > 0 ? record.duration : metaDuration;
      if (duration > 0 && totalSeconds !== null) totalSeconds += duration;
      else totalSeconds = null;
      if (record) {
        const done = record.completed || !!record.everCompleted || isNearEnd(record.position, duration);
        if (done) completed += 1;
        watchedSeconds += done && duration > 0 ? duration : (duration > 0 ? Math.min(record.position, duration) : record.position);
      }
    }
  } else {
    for (const record of relevant) {
      const done = record.completed || !!record.everCompleted || isNearEnd(record.position, record.duration);
      if (done) completed += 1;
      watchedSeconds += done && record.duration > 0 ? record.duration : (record.duration > 0 ? Math.min(record.position, record.duration) : record.position);
    }
  }
  watchedSeconds = Math.floor(watchedSeconds);
  const finished = total !== null && completed === total;
  const timeLabel = totalSeconds !== null
    ? formatDuration(watchedSeconds) + ' / ' + formatDuration(totalSeconds)
    : watchedSeconds > 0 ? '已看 ' + formatDuration(watchedSeconds) : '';
  const percent = totalSeconds !== null && totalSeconds > 0
    ? (finished ? 100 : Math.min(100, Math.floor(watchedSeconds / totalSeconds * 100)))
    : total !== null ? Math.floor(completed / total * 100) : null;
  const countLabel = total !== null ? completed + ' / ' + total + ' 已看' : relevant.length ? relevant.length + ' 个观看记录' : 'YouTube 合集';
  const label = timeLabel ? countLabel + ' · ' + timeLabel : countLabel;
  return { started: relevant.length, completed, total, watchedSeconds, totalSeconds, timeLabel, finished, percent, label };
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
