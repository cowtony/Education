import { ProgressStore, STORAGE_KEY } from './lib/storage.mjs';
import { currentRecord, formatTime, youtubeLink, own } from './lib/model.mjs';
import { loadYouTube } from './lib/youtube.mjs';
import { PlaybackSession } from './lib/player.mjs';
import { PlayerPresentation } from './lib/presentation.mjs';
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
let wasExpanded = false;
let pageOverflow = '';
const presentation = new PlayerPresentation({
  host: $('player-stage'), document, orientation: window.screen?.orientation,
  onChange({ open, pending }) {
    if (open && !wasExpanded) {
      pageOverflow = document.documentElement.style.overflow;
      document.documentElement.style.overflow = 'hidden';
    } else if (!open && wasExpanded) document.documentElement.style.overflow = pageOverflow;
    document.body.classList.toggle('player-expanded', open);
    $('player-stage').classList.toggle('is-expanded', open);
    document.querySelectorAll('[data-player-background]').forEach(element => { element.inert = open; });
    $('expand-player').setAttribute('aria-pressed', String(open));
    $('expand-player').setAttribute('aria-busy', String(pending));
    $('expand-player').setAttribute('aria-label', open ? '收起播放器' : '展开播放器');
    $('expand-player').title = open ? '收起播放器' : '展开播放器';
    $('expand-symbol').setAttribute('href', open ? '#icon-collapse' : '#icon-expand');
    if (!open && wasExpanded && view === 'watch') $('expand-player').focus();
    wasExpanded = open;
  },
});

function message(id, text) {
  $(id).textContent = text;
  $(id).hidden = !text;
}

function showStorage() {
  message('storage-notice', store.issue);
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
  const index = position?.index ?? 0;
  const title = selected.videos.find(video => video.id === position?.videoId)?.title || (!position?.videoId ? selected.videos[index]?.title : null) || session?.videoTitle();
  $('lesson-title').textContent = title || '第 ' + (index + 1) + ' 讲';
  $('playback-time').textContent = formatTime(position?.position || 0) + (position?.duration ? ' / ' + formatTime(position.duration) : '');
  $('progress-fill').style.width = (position?.duration ? Math.min(100, 100 * position.position / position.duration) : 0) + '%';
  $('youtube-link').href = youtubeLink(selected, position || saved);
  const usable = session?.ready && !session.restoring && !session.disposed;
  $('backward').disabled = !usable;
  $('forward').disabled = !usable;
  $('next-lesson').disabled = index + 1 >= queue().length;
  $('play-toggle').disabled = !!session && (!usable || session.unavailableRequested);
  const playLabel = session?.state === 1 ? '暂停' : (saved || position?.position > 0) ? '继续播放' : '播放';
  $('play-toggle').setAttribute('aria-label', playLabel);
  $('play-toggle').title = playLabel;
  if ($('play-label')) $('play-label').textContent = playLabel;
  $('play-symbol').setAttribute('href', session?.state === 1 ? '#icon-pause' : '#icon-play');
  const rates = session?.rates() || [];
  if (rates.length && [...$('playback-rate').options].map(option => Number(option.value)).join(',') !== rates.join(',')) {
    $('playback-rate').replaceChildren(...rates.map(rate => new Option(rate + '×', String(rate))));
  }
  const rate = String(position?.rate ?? store.state.settings.rate);
  if (![...$('playback-rate').options].some(option => option.value === rate)) $('playback-rate').append(new Option(rate + '×', rate));
  $('playback-rate').value = rate;
  $('playback-rate').disabled = !usable || rates.length < 2;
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
  const time = make('span', '', video.progress.time);
  status.hidden = !video.record;
  info.hidden = !video.record;
  info.append(status, time);
  const bar = progressBar(video.progress.percent);
  bar.hidden = !video.record || video.progress.percent === null;
  copy.append(make('span', 'lesson-title', video.title), info, bar);
  const marker = icon(video.progress.completed ? 'check' : 'play');
  button.append(make('span', 'lesson-number', number), copy, marker);
  button.addEventListener('click', () => selectCourse(course.id, video.id, true));
  item.append(button);
  if (track) lessonRows.push({ id: video.id, button, status, time, info, bar, marker: marker.firstElementChild });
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
    row.status.hidden = !record;
    row.info.hidden = !record;
    row.time.textContent = progress.time;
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
  $('queue-count').textContent = known ? videos.length + ' 集' : '';
  updateLessonRows();
}

function renderSelected() {
  $('course-author').textContent = selected.author;
  $('course-title').textContent = selected.title;
  $('course-meta').textContent = selected.topic + ' · ' + selected.language;
  $('course-description').textContent = selected.description;
  $('markdown-link').href = './' + selected.markdown;
  const saved = currentRecord(store.state, selected.id);
  $('start-label').textContent = saved ? '继续' : '播放';
  $('start-player').disabled = false;
  $('resource-links').replaceChildren();
  for (const resource of selected.resources) {
    const anchor = make('a', '', resource.title);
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

function selectCourse(id, videoId = null, autoplay = false, { expand = false } = {}) {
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
  $('youtube-link').hidden = true;
  $('course-resources').open = false;
  message('player-message', '');
  renderSelected();
  setView('watch');
  if (expand) void presentation.enter();
  preparePlayer(autoplay);
}

const playbackErrors = {
  2: '视频链接无效',
  5: '播放失败，请重试。',
  100: '视频已删除或不可访问。',
  101: '此视频只能在 YouTube 播放。',
  150: '此视频只能在 YouTube 播放。',
  153: 'YouTube 拒绝连接，请在原站打开。',
};

async function preparePlayer(wantsPlay) {
  if (!selected) return;
  if (session) { if (wantsPlay) session.play(); return; }
  const sequence = ++loadSequence;
  const active = new PlaybackSession({
    course: selected, store, requestedVideoId: previewVideoId, wantsPlay,
    notify(event) {
      if (session !== active || active.disposed) return;
      if (event.type === 'warning' || event.type === 'error') {
        message('player-message', event.message);
        $('youtube-link').hidden = false;
      }
      if (event.type === 'state' || event.type === 'queue') {
        if (!active.restoring) previewVideoId = null;
        renderQueue();
        if (event.state === 1) {
          message('player-message', '');
          $('youtube-link').hidden = true;
        }
      }
      renderNow();
    },
  });
  session = active;
  $('player-cover').hidden = true;
  $('youtube-mount').hidden = false;
  $('retry-player').hidden = true;
  message('player-message', '');
  const mount = make('div');
  mount.id = 'youtube-frame-' + sequence;
  $('youtube-mount').replaceChildren(mount);
  renderNow();
  const mountPlayer = YT => {
    if (sequence !== loadSequence || active.disposed) return;
    readyTimer = setTimeout(() => {
      if (session !== active || active.ready) return;
      message('player-message', '连接超时，请重试。');
      $('retry-player').hidden = false;
      $('youtube-link').hidden = false;
    }, 18000);
    const player = new YT.Player(mount.id, {
      width: '100%', height: '100%',
      playerVars: { playsinline: 1, controls: 1, fs: 1, autoplay: wantsPlay ? 1 : 0, origin: location.origin },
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
          renderNow();
        },
        onError(event) {
          if (session !== active || active.disposed) return;
          active.wantsPlay = false;
          message('player-message', playbackErrors[event.data] || '播放失败，请重试。');
          $('retry-player').hidden = false;
          $('youtube-link').hidden = false;
        },
      },
    });
    active.player = player;
  };
  try {
    // Keep player creation inside the click gesture when the YouTube API is already warm.
    if (window.YT?.Player) mountPlayer(window.YT);
    else mountPlayer(await loadYouTube());
  } catch (error) {
    if (sequence !== loadSequence || active.disposed) return;
    message('player-message', error.message);
    $('retry-player').hidden = false;
    $('youtube-link').hidden = false;
  }
}

function renderResume() {
  const latest = latestPlayback(courses, store.state);
  $('resume-banner').hidden = view === 'watch' || resumeDismissed || !latest;
  if (!latest) return;
  const video = courseVideos(latest.course, store.state).find(item => item.id === latest.record.videoId);
  $('resume-title').textContent = latest.course.title;
  $('resume-detail').textContent = latest.course.author + ' · ' + (latest.record.completed ? '本讲已结束' : formatTime(latest.record.position)) + ' · ' + (video?.title || '上次的视频');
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
        info.append(make('span', 'series-status', progress.finished ? '已完成' : location + formatTime(saved.position)));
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
  $('backup-summary').textContent = videos ? records.length + ' 门课程 · ' + videos + ' 个视频' : '暂无记录';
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
  showStorage();
  renderResume();
}

function setView(next) {
  if (view === 'watch' && next !== 'watch') {
    session?.pause();
    void presentation.exit();
  }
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
  renderNow();
});
$('expand-player').addEventListener('click', () => presentation.toggle());
$('rewind-setting').addEventListener('change', event => {
  store.settings({ rewind: Number(event.target.value) });
  showStorage();
});
$('course-search').addEventListener('input', renderLibrary);
$('back-to-library').addEventListener('click', () => setView('catalog'));
$('dismiss-resume').addEventListener('click', () => { resumeDismissed = true; renderResume(); });
$('resume-open').addEventListener('click', () => {
  const latest = latestPlayback(courses, store.state);
  if (latest) selectCourse(latest.course.id, null, true, { expand: true });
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
    message('data-message', store.issue || '已导入');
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
    message('data-message', '已清除');
  } catch (error) { message('data-message', error.message); }
});
$('persist-storage').addEventListener('click', async () => {
  try {
    const granted = await navigator.storage?.persist?.();
    message('data-message', granted ? '已开启' : '浏览器不支持，请导出备份。');
  } catch { message('data-message', '设置失败，请导出备份。'); }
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
    if (navigator.onLine) loadYouTube().catch(() => {});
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
