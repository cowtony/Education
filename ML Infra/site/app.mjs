import { ProgressStore, STORAGE_KEY } from './lib/storage.mjs';
import { currentRecord, formatTime, youtubeLink, own } from './lib/model.mjs';
import { loadYouTube } from './lib/youtube.mjs';
import { PlaybackSession } from './lib/player.mjs';
import { courseQueue, courseVideos, courseProgress, groupCourses, latestPlayback, videoProgress } from './lib/library.mjs';

const $ = id => document.getElementById(id);
const make = (tag, className, text) => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
};
function icon(name, className = '') {
  const element = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  element.setAttribute('class', 'icon ' + className);
  element.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', '#icon-' + name);
  element.append(use);
  return element;
}
function progressBar(percent) {
  const track = make('div', 'progress-track');
  track.setAttribute('aria-hidden', 'true');
  const fill = make('span');
  fill.style.width = Math.max(0, Math.min(100, percent || 0)) + '%';
  track.append(fill);
  return track;
}
let browserStorage;
try { browserStorage = window.localStorage; } catch { /* ProgressStore explains the fallback. */ }
const store = new ProgressStore(browserStorage);
let courses = [];
let selected;
let session;
let loadSequence = 0;
let readyTimer;
let view = 'catalog';
let statusFilter = 'all';
let previewVideoId = null;
let resumeDismissed = false;
let queueSignature = '';
let lessonRows = [];
const expandedAuthors = new Set();
const expandedProgress = new Set();

function message(id, text) {
  $(id).textContent = text;
  $(id).hidden = !text;
}

function showStorage() {
  message('storage-notice', store.issue);
  $('storage-label').textContent = store.issue ? '仅临时保存 · 请备份' : '进度留在本机';
  $('export-recovery').hidden = !store.recoveryRaw;
}

function queue() {
  return session?.queue.length ? session.queue : selected ? courseQueue(selected, store.state) : [];
}

function currentPosition() {
  const live = session?.ready && !session.restoring ? session.snapshot() : null;
  if (live) return live;
  if (previewVideoId !== null) {
    const id = previewVideoId;
    const course = own(store.state.courses, selected.id);
    const record = course && own(course.videos, id);
    return { ...record, videoId: id, index: Math.max(0, queue().indexOf(id)), position: record?.position || 0, duration: record?.duration || 0 };
  }
  return selected ? currentRecord(store.state, selected.id) : null;
}

function renderNow() {
  if (!selected) return;
  const position = currentPosition();
  const saved = currentRecord(store.state, selected.id);
  const courseProgress = own(store.state.courses, selected.id);
  const savedHere = courseProgress && position?.videoId ? own(courseProgress.videos, position.videoId) : null;
  const index = position?.index ?? 0;
  const title = selected.videos.find(video => video.id === position?.videoId)?.title || (!position?.videoId ? selected.videos[index]?.title : null);
  $('lesson-title').textContent = title || '第 ' + (index + 1) + ' 讲 · YouTube 合集';
  $('playback-time').textContent = formatTime(position?.position || 0) + (position?.duration ? ' / ' + formatTime(position.duration) : '');
  $('progress-fill').style.width = (position?.duration ? Math.min(100, 100 * position.position / position.duration) : 0) + '%';
  $('save-label').textContent = store.issue ? '未写入本地，请导出备份' : savedHere ? '已存本机 · ' + formatTime(savedHere.position) : '播放后每 2 秒自动保存';
  $('youtube-link').href = youtubeLink(selected, position || saved);
  const usable = session?.ready && !session.restoring && !session.disposed;
  $('backward').disabled = !usable;
  $('forward').disabled = !usable;
  $('next-lesson').disabled = index + 1 >= queue().length;
  $('play-toggle').disabled = false;
  $('play-toggle').textContent = session?.state === 1 ? '暂停' : session && !usable ? '正在连接…' : saved ? '继续播放' : '播放';
  const labels = { '-1': '等待播放', 0: '本讲结束', 1: '播放中', 2: '已暂停', 3: '缓冲中', 5: '已就绪' };
  $('transport-state').textContent = labels[session?.state ?? -1] || '等待播放';
  const rate = String(store.state.settings.rate);
  if (![...$('playback-rate').options].some(option => option.value === rate)) $('playback-rate').append(new Option(rate + '×', rate));
  $('playback-rate').value = rate;
  updateLessonRows();
  showStorage();
}

function lessonRow(course, video, track = false) {
  const item = make('li');
  const button = make('button', 'lesson-button');
  const number = video.index === null ? '—' : String(video.index + 1).padStart(2, '0');
  const copy = make('span', 'lesson-copy');
  const info = make('span', 'lesson-progress');
  const status = make('span', '', video.progress.status);
  const time = make('span', '', video.progress.time ? '位置 ' + video.progress.time : '');
  info.append(status, time);
  const bar = progressBar(video.progress.percent);
  bar.hidden = !video.record || video.progress.percent === null;
  copy.append(make('span', 'lesson-title', video.title), info, bar);
  const marker = icon(video.progress.completed ? 'check' : 'play');
  button.append(make('span', 'lesson-number', number), copy, marker);
  button.addEventListener('click', () => selectCourse(course.id, video.id, true));
  item.append(button);
  if (track) lessonRows.push({ id: video.id, button, status, time, bar, marker: marker.firstElementChild });
  return item;
}

function updateLessonRows() {
  if (!selected) return;
  const records = own(store.state.courses, selected.id)?.videos || {};
  const activeId = currentPosition()?.videoId;
  for (const row of lessonRows) {
    const record = own(records, row.id);
    const progress = videoProgress(record);
    row.button.setAttribute('aria-current', String(row.id === activeId));
    row.status.textContent = progress.status;
    row.time.textContent = progress.time ? '位置 ' + progress.time : '';
    row.bar.hidden = !record || progress.percent === null;
    row.bar.firstElementChild.style.width = (progress.percent || 0) + '%';
    row.marker.setAttribute('href', '#icon-' + (progress.completed ? 'check' : 'play'));
  }
  const progress = courseProgress(selected, store.state);
  $('course-completion').replaceChildren(make('span', '', progress.label));
  if (progress.percent !== null) $('course-completion').append(progressBar(progress.percent));
}

function renderQueue() {
  const videos = courseVideos(selected, store.state);
  const known = courseQueue(selected, store.state).length > 0;
  const signature = selected.id + ':' + videos.map(video => video.id + ':' + video.index).join(',');
  if (signature !== queueSignature) {
    queueSignature = signature;
    lessonRows = [];
    $('lesson-list').replaceChildren(...videos.map(video => lessonRow(selected, video, true)));
  }
  $('queue-count').textContent = known ? videos.length + ' 个视频' : '目录待载入';
  $('queue-hint').textContent = !known
    ? '连接播放器后读取完整目录；已有的视频记录会保留，不把已记录数当作总数。'
    : !selected.videos.length ? '目录来自 YouTube，具体讲名可在官方播放器中查看。进度条表示各视频上次的播放位置。' : '目录来自 Markdown。进度条表示播放位置，不代表完整观看覆盖率。';
  updateLessonRows();
}

function renderSelected() {
  $('course-author').textContent = selected.author;
  $('course-title').textContent = selected.title;
  $('course-meta').textContent = selected.topic + ' · ' + selected.language;
  $('course-description').textContent = selected.description;
  $('markdown-link').href = './' + selected.markdown;
  const saved = currentRecord(store.state, selected.id);
  $('start-label').textContent = saved ? '从 ' + formatTime(saved.position) + ' 接着看' : '开始这一门课';
  $('start-player').disabled = false;
  $('resource-links').replaceChildren();
  for (const resource of selected.resources) {
    const anchor = make('a', '', resource.title + ' ↗');
    anchor.href = resource.url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    $('resource-links').append(anchor);
  }
  renderNow();
  renderQueue();
}

function stopSession() {
  loadSequence += 1;
  clearTimeout(readyTimer);
  session?.dispose();
  session = null;
}

function selectCourse(id, videoId = null, autoplay = false) {
  const course = courses.find(item => item.id === id);
  if (!course) return;
  stopSession();
  selected = course;
  previewVideoId = videoId;
  expandedAuthors.add(course.author);
  queueSignature = '';
  $('youtube-mount').replaceChildren();
  $('youtube-mount').hidden = true;
  $('player-cover').hidden = false;
  $('retry-player').hidden = true;
  message('player-message', '');
  renderSelected();
  setView('watch');
  preparePlayer(autoplay);
}

const playbackErrors = {
  2: '视频参数无效，请检查课程 Markdown 链接。',
  5: '浏览器暂时无法播放这个视频，请重试或在 YouTube 打开。',
  100: '视频可能已删除或设为私有，旧进度仍然保留。',
  101: '作者不允许嵌入播放，请在 YouTube 打开。原站观看的新进度不会回传。',
  150: '作者不允许嵌入播放，请在 YouTube 打开。原站观看的新进度不会回传。',
  153: 'YouTube 未收到有效的网站身份，请使用正常 HTTP(S) 网站，而不是直接打开 HTML 文件。',
};

async function preparePlayer(wantsPlay) {
  if (!selected) return;
  if (session) { if (wantsPlay) session.play(); return; }
  const sequence = ++loadSequence;
  const active = new PlaybackSession({
    course: selected, store, requestedVideoId: previewVideoId, wantsPlay,
    notify(event) {
      if (session !== active || active.disposed) return;
      if (event.type === 'warning' || event.type === 'error') message('player-message', event.message);
      if (event.type === 'state' || event.type === 'queue') {
        if (!active.restoring) previewVideoId = null;
        renderQueue();
        if (event.state === 1) message('player-message', '');
      }
      renderNow();
    },
  });
  session = active;
  $('player-cover').hidden = true;
  $('youtube-mount').hidden = false;
  $('retry-player').hidden = true;
  message('player-message', '正在连接 YouTube。若手机拦截自动播放，请再点视频中的播放按钮。');
  const mount = make('div');
  mount.id = 'youtube-frame-' + sequence;
  $('youtube-mount').replaceChildren(mount);
  renderNow();
  try {
    const YT = await loadYouTube();
    if (sequence !== loadSequence || active.disposed) return;
    readyTimer = setTimeout(() => {
      if (session !== active || active.ready) return;
      message('player-message', '播放器连接较慢。可重试，或使用下方 YouTube 原站链接。');
      $('retry-player').hidden = false;
    }, 18000);
    const player = new YT.Player(mount.id, {
      width: '100%', height: '100%',
      playerVars: { playsinline: 1, controls: 1, autoplay: 0, origin: location.origin },
      events: {
        onReady(event) {
          if (session !== active || active.disposed) { event.target.destroy(); return; }
          clearTimeout(readyTimer);
          $('retry-player').hidden = true;
          active.attach(event.target);
        },
        onStateChange: event => active.onState(event.data),
        onPlaybackRateChange: event => active.onRate(event.data),
        onAutoplayBlocked() {
          if (session !== active || active.disposed) return;
          active.wantsPlay = false;
          message('player-message', '已定位到播放位置。手机阻止了自动播放，请点视频中的播放按钮。');
          renderNow();
        },
        onError(event) {
          if (session !== active || active.disposed) return;
          active.wantsPlay = false;
          message('player-message', playbackErrors[event.data] || 'YouTube 播放失败，请重试或在原站打开。');
          $('retry-player').hidden = false;
        },
      },
    });
    active.player = player;
  } catch (error) {
    if (sequence !== loadSequence || active.disposed) return;
    message('player-message', error.message);
    $('retry-player').hidden = false;
  }
}

function renderResume() {
  const latest = latestPlayback(courses, store.state);
  $('resume-banner').hidden = view === 'watch' || resumeDismissed || !latest;
  if (!latest) return;
  const video = courseVideos(latest.course, store.state).find(item => item.id === latest.record.videoId);
  $('resume-title').textContent = latest.course.title;
  $('resume-detail').textContent = latest.course.author + ' · ' + (video?.title || '上次的视频') + ' · ' + (latest.record.completed ? '本讲已结束' : formatTime(latest.record.position));
}

function renderLibrary() {
  const query = $('course-search').value;
  const groups = groupCourses(courses, store.state, query, statusFilter);
  $('author-list').replaceChildren();
  for (const group of groups) {
    const details = make('details', 'author-group');
    details.open = !!query.trim() || expandedAuthors.has(group.author);
    const summary = make('summary', 'author-summary');
    const copy = make('span', 'author-copy');
    const started = group.courses.filter(item => item.progress.started && !item.progress.finished).length;
    copy.append(make('span', 'author-name', group.author), make('span', 'author-meta', group.courses.length + ' 个系列' + (started ? ' · ' + started + ' 个学习中' : '')));
    summary.append(icon('folder'), copy, icon('chevron', 'chevron'));
    const list = make('div', 'series-list');
    for (const { course, progress } of group.courses) {
      const button = make('button', 'series-row');
      const info = make('span', 'series-copy');
      info.append(make('span', 'series-title', course.title), make('span', 'series-meta', course.topic + ' · ' + course.language));
      const saved = currentRecord(store.state, course.id);
      if (saved) {
        const video = courseVideos(course, store.state).find(item => item.id === saved.videoId);
        const location = video?.index !== null && video?.index !== undefined ? '第 ' + (video.index + 1) + ' 讲 · ' : '';
        info.append(make('span', 'series-status', progress.finished ? '系列已完成' : location + '上次到 ' + formatTime(saved.position)));
      }
      const count = make('span', 'series-progress');
      count.append(make('span', '', progress.label));
      if (progress.percent !== null) count.append(progressBar(progress.percent));
      button.append(info, count, icon('chevron', 'chevron'));
      button.addEventListener('click', () => selectCourse(course.id));
      list.append(button);
    }
    details.append(summary, list);
    details.addEventListener('toggle', () => {
      if (!details.isConnected || $('course-search').value.trim()) return;
      if (details.open) expandedAuthors.add(group.author);
      else expandedAuthors.delete(group.author);
    });
    $('author-list').append(details);
  }
  $('empty-search').hidden = groups.length !== 0;
  $('catalog-count').textContent = new Set(courses.map(course => course.author)).size + ' 位作者 / 学校 · ' + courses.length + ' 个系列';
  renderResume();
}

function renderData() {
  $('rewind-setting').value = String(store.state.settings.rewind);
  const records = Object.values(store.state.courses);
  const videos = records.reduce((count, course) => count + Object.keys(course.videos).length, 0);
  $('backup-summary').textContent = videos ? '已保存 ' + records.length + ' 门课程、' + videos + ' 个视频的位置。备份文件仅包含进度和播放设置。' : '还没有观看进度。开始播放后，会自动保存在此设备。';
  const completed = records.reduce((count, course) => count + Object.values(course.videos).filter(record => record.completed || record.everCompleted).length, 0);
  $('progress-overview').textContent = records.length + ' 门课程 · ' + completed + ' 个视频已完成';
  const entries = courses.map(course => ({ course, record: currentRecord(store.state, course.id) })).filter(item => item.record).sort((a, b) => b.record.updatedAt - a.record.updatedAt);
  $('empty-progress').hidden = entries.length !== 0;
  $('progress-courses').replaceChildren();
  for (const { course } of entries) {
    const details = make('details', 'progress-course');
    details.open = expandedProgress.has(course.id);
    const summary = make('summary');
    const heading = make('span', 'history-heading');
    const progress = courseProgress(course, store.state);
    heading.append(make('strong', '', course.title), make('span', 'muted', course.author + ' · ' + progress.label));
    summary.append(heading, icon('chevron', 'chevron'));
    const list = make('ul', 'history-list');
    const currentVideos = courseVideos(course, store.state).filter(video => video.record);
    const visibleIds = new Set(currentVideos.map(video => video.id));
    // Retain records for videos removed from a newer playlist, without counting them toward completion.
    const archived = Object.entries(own(store.state.courses, course.id).videos).filter(([id]) => !visibleIds.has(id));
    list.append(...currentVideos.map(video => lessonRow(course, video)));
    for (const [id, record] of archived) {
      list.append(lessonRow(course, { id, index: null, title: '旧目录视频 ' + id, record, progress: videoProgress(record) }));
    }
    details.append(summary, list);
    details.addEventListener('toggle', () => {
      if (!details.isConnected) return;
      if (details.open) expandedProgress.add(course.id);
      else expandedProgress.delete(course.id);
    });
    $('progress-courses').append(details);
  }
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) $('install-status').textContent = '当前已从主屏幕应用模式打开。';
  showStorage();
  renderResume();
}

function setView(next) {
  if (view === 'watch' && next !== 'watch') session?.pause();
  view = next;
  for (const name of ['watch', 'catalog', 'data']) $(name + '-view').hidden = name !== next;
  document.querySelectorAll('[data-view]').forEach(button => {
    if (button.dataset.view === (next === 'watch' ? 'catalog' : next)) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  if (next === 'catalog') renderLibrary();
  if (next === 'data') renderData();
  showStorage();
  renderResume();
  document.title = (next === 'watch' ? selected.title : next === 'data' ? '学习进度' : '课程书架') + ' · ML Infra';
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function download(text, name) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = make('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$('start-player').addEventListener('click', () => preparePlayer(true));
$('play-toggle').addEventListener('click', () => {
  if (session?.state === 1) session.pause();
  else preparePlayer(true);
});
$('retry-player').addEventListener('click', () => {
  stopSession();
  previewVideoId = null;
  preparePlayer(true);
});
$('backward').addEventListener('click', () => session?.seek(-15));
$('forward').addEventListener('click', () => session?.seek(15));
$('next-lesson').addEventListener('click', () => {
  const index = currentPosition()?.index ?? 0;
  if (index + 1 < queue().length) selectCourse(selected.id, queue()[index + 1], true);
});
$('playback-rate').addEventListener('change', event => {
  const rate = Number(event.target.value);
  if (session) session.rate(rate);
  else store.settings({ rate });
  showStorage();
});
$('rewind-setting').addEventListener('change', event => {
  store.settings({ rewind: Number(event.target.value) });
  showStorage();
});
$('course-search').addEventListener('input', renderLibrary);
$('back-to-library').addEventListener('click', () => setView('catalog'));
$('dismiss-resume').addEventListener('click', () => { resumeDismissed = true; renderResume(); });
$('resume-open').addEventListener('click', () => {
  const latest = latestPlayback(courses, store.state);
  if (latest) selectCourse(latest.course.id, null, true);
});
document.querySelectorAll('[data-filter]').forEach(button => button.addEventListener('click', () => {
  statusFilter = button.dataset.filter;
  document.querySelectorAll('[data-filter]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
  renderLibrary();
}));
document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => setView(button.dataset.view)));
$('export-progress').addEventListener('click', () => {
  session?.save();
  download(store.backup(), 'ml-infra-progress-' + new Date().toISOString().slice(0, 10) + '.json');
});
$('export-recovery').addEventListener('click', () => {
  if (store.recoveryRaw) download(store.recoveryRaw, 'ml-infra-recovery.json');
});
$('import-progress').addEventListener('change', async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  try {
    if (file.size > 2 * 1024 * 1024) throw new Error('备份文件不能超过 2 MB');
    const text = await file.text();
    if (store.blocked && !confirm('原存档损坏。导入会替换它；请先下载原始存档。继续导入吗？')) return;
    stopSession();
    store.import(text);
    message('data-message', store.issue || '备份已合并。相同视频保留时间戳较新的进度。');
    selected = null;
    setView('data');
    renderData();
  } catch (error) {
    message('data-message', '导入未完成：' + error.message);
  }
});
$('clear-progress').addEventListener('click', () => {
  if (!confirm('清除本应用在此设备上的所有观看进度和设置？课程清单不受影响。建议先导出备份。')) return;
  stopSession();
  try {
    store.reset();
    selected = null;
    resumeDismissed = false;
    setView('data');
    message('data-message', '本应用的本地进度已清除。');
  } catch (error) { message('data-message', error.message); }
});
$('persist-storage').addEventListener('click', async () => {
  try {
    const granted = await navigator.storage?.persist?.();
    message('data-message', granted ? '浏览器已授予持久存储。手动清除网站数据仍会删除进度，请继续定期备份。' : '浏览器暂未授予持久存储，或不支持此功能。请通过导出备份保护进度。');
  } catch { message('data-message', '暂时无法申请持久存储，请使用导出备份。'); }
});

function networkStatus() { $('network-notice').hidden = navigator.onLine; }
window.addEventListener('online', networkStatus);
window.addEventListener('offline', networkStatus);
window.addEventListener('storage', event => {
  if (event.key !== STORAGE_KEY) return;
  store.refresh();
  if (view === 'catalog') renderLibrary();
  if (view === 'data') renderData();
  renderResume();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) session?.pause();
  else {
    store.refresh();
    if (view === 'watch') renderNow();
    else if (view === 'catalog') renderLibrary();
    else renderData();
  }
});
window.addEventListener('pagehide', () => session?.pause());
setInterval(() => {
  if (!document.hidden && view === 'watch') {
    if (session?.state === 1) session.save();
    renderNow();
  }
}, 2000);

async function boot() {
  try {
    const response = await fetch('./catalog.json');
    if (!response.ok) throw new Error('课程清单返回 HTTP ' + response.status);
    const catalog = await response.json();
    if (catalog.version !== 1 || !catalog.courses?.length) throw new Error('课程清单格式不正确');
    courses = catalog.courses;
    setView('catalog');
    networkStatus();
    // Local previews should not retain stale development assets.
    if ('serviceWorker' in navigator && !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
      const registration = await navigator.serviceWorker.register('./sw.js', { scope: './' });
      if (registration.waiting) $('update-notice').hidden = false;
      registration.addEventListener('updatefound', () => {
        const worker = registration.installing;
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) $('update-notice').hidden = false;
        });
      });
    }
  } catch (error) {
    message('storage-notice', '页面未完整载入：' + error.message + '。请联网后刷新，或重新运行构建。');
  }
}

boot();
