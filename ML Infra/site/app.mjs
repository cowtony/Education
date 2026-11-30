import { ProgressStore, STORAGE_KEY } from './lib/storage.mjs';
import { currentRecord, formatTime, youtubeLink, own } from './lib/model.mjs';
import { loadYouTube } from './lib/youtube.mjs';
import { PlaybackSession } from './lib/player.mjs';

const $ = id => document.getElementById(id);
const make = (tag, className, text) => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
};
let browserStorage;
try { browserStorage = window.localStorage; } catch { /* ProgressStore explains the fallback. */ }
const store = new ProgressStore(browserStorage);
let courses = [];
let selected;
let session;
let loadSequence = 0;
let readyTimer;
let view = 'watch';
let topic = 'all';
let previewIndex = null;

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
  return session?.queue.length ? session.queue : (selected?.videos.map(video => video.id) || []);
}

function currentPosition() {
  const live = session?.ready && !session.restoring ? session.snapshot() : null;
  if (live) return live;
  if (previewIndex !== null) {
    const id = queue()[previewIndex];
    const course = own(store.state.courses, selected.id);
    return { videoId: id, index: previewIndex, ...(course && id ? own(course.videos, id) : { position: 0, duration: 0 }) };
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
  const title = selected.videos.find(video => video.id === position?.videoId)?.title || selected.videos[index]?.title;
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
  $('play-toggle').textContent = session?.state === 1 ? '暂停一下' : session && !usable ? '正在连接…' : saved ? '继续播放 ↗' : '开始学习 ↗';
  const labels = { '-1': 'READY WHEN YOU ARE', 0: 'LECTURE COMPLETE', 1: 'NOW PLAYING', 2: 'PAUSED', 3: 'BUFFERING', 5: 'READY TO CONTINUE' };
  $('transport-state').textContent = labels[session?.state ?? -1] || 'READY';
  const rate = String(store.state.settings.rate);
  if (![...$('playback-rate').options].some(option => option.value === rate)) $('playback-rate').append(new Option(rate + '×', rate));
  $('playback-rate').value = rate;
  showStorage();
}

function renderQueue() {
  const ids = queue();
  const index = currentPosition()?.index ?? 0;
  $('queue-count').textContent = ids.length ? ids.length + ' LECTURES' : 'YOUTUBE PLAYLIST';
  $('lesson-list').replaceChildren();
  const saved = own(store.state.courses, selected.id);
  ids.forEach((id, itemIndex) => {
    const item = make('li');
    const button = make('button', 'lesson-button');
    const title = selected.videos.find(video => video.id === id)?.title || '第 ' + (itemIndex + 1) + ' 讲';
    button.setAttribute('aria-current', String(itemIndex === index));
    button.append(make('span', 'number', String(itemIndex + 1).padStart(2, '0')), make('span', 'title', title));
    const record = saved && own(saved.videos, id);
    button.append(make('span', 'check', record?.completed ? '已看' : itemIndex === index ? '▷' : ''));
    button.addEventListener('click', () => selectCourse(selected.id, itemIndex, true));
    item.append(button);
    $('lesson-list').append(item);
  });
  $('queue-hint').textContent = !ids.length
    ? '连接播放器后，从 YouTube 读取合集目录。首次从第一讲开始。'
    : !selected.videos.length ? '讲次取自 YouTube 当前合集；具体标题在官方播放器中显示。' : '播放顺序来自这门课的 Markdown 清单。';
}

function renderSelected() {
  $('course-number').textContent = String(courses.indexOf(selected) + 1).padStart(2, '0');
  $('course-topic').textContent = selected.topic;
  $('course-title').textContent = selected.title;
  $('course-meta').textContent = selected.author + ' / ' + selected.language;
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

function selectCourse(id, index = null, autoplay = false) {
  const course = courses.find(item => item.id === id);
  if (!course) return;
  stopSession();
  selected = course;
  previewIndex = index;
  store.activate(id);
  $('youtube-mount').replaceChildren();
  $('youtube-mount').hidden = true;
  $('player-cover').hidden = false;
  $('retry-player').hidden = true;
  message('player-message', '');
  renderSelected();
  setView('watch');
  if (autoplay || currentRecord(store.state, id)) preparePlayer(autoplay);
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
    course: selected, store, explicitIndex: previewIndex, wantsPlay,
    notify(event) {
      if (session !== active || active.disposed) return;
      if (event.type === 'warning' || event.type === 'error') message('player-message', event.message);
      if (event.type === 'state' || event.type === 'queue') {
        previewIndex = null;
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

function renderLibrary() {
  const term = $('course-search').value.trim().toLocaleLowerCase();
  $('course-list').replaceChildren();
  let count = 0;
  courses.forEach((course, index) => {
    if (topic !== 'all' && course.topic !== topic) return;
    if (term && !(course.title + ' ' + course.author + ' ' + course.topic + ' ' + course.description).toLocaleLowerCase().includes(term)) return;
    count++;
    const button = make('button', 'library-card');
    button.dataset.topic = course.topic;
    button.append(make('span', 'course-stripe'), make('span', 'eyebrow', String(index + 1).padStart(2, '0') + ' / ' + course.topic));
    button.append(make('h2', '', course.title), make('p', 'meta', course.author + ' · ' + course.language));
    const bottom = make('span', 'card-bottom');
    const progress = currentRecord(store.state, course.id);
    bottom.append(make('strong', '', progress ? '接着看 · 第 ' + (progress.index + 1) + ' 讲 / ' + formatTime(progress.position) : course.videos.length ? course.videos.length + ' 讲 · 尚未开始' : 'YouTube 合集 · 尚未开始'), make('span', 'arrow', '↗'));
    button.append(bottom);
    button.addEventListener('click', () => selectCourse(course.id));
    $('course-list').append(button);
  });
  $('empty-search').hidden = count !== 0;
  $('catalog-count').textContent = courses.length + ' CURATED COLLECTIONS';
}

function renderData() {
  $('rewind-setting').value = String(store.state.settings.rewind);
  const records = Object.values(store.state.courses);
  const videos = records.reduce((count, course) => count + Object.keys(course.videos).length, 0);
  $('backup-summary').textContent = videos ? '已保存 ' + records.length + ' 门课程、' + videos + ' 个视频的位置。备份文件仅包含进度和播放设置。' : '还没有观看进度。开始播放后，会自动保存在此设备。';
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) $('install-status').textContent = '当前已从主屏幕应用模式打开。';
  showStorage();
}

function setView(next) {
  if (view === 'watch' && next !== 'watch') session?.pause();
  view = next;
  for (const name of ['watch', 'catalog', 'data']) $(name + '-view').hidden = name !== next;
  document.querySelectorAll('[data-view]').forEach(button => {
    if (button.dataset.view === next) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  if (next === 'catalog') renderLibrary();
  if (next === 'data') renderData();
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
  previewIndex = null;
  preparePlayer(true);
});
$('backward').addEventListener('click', () => session?.seek(-15));
$('forward').addEventListener('click', () => session?.seek(15));
$('next-lesson').addEventListener('click', () => {
  const index = currentPosition()?.index ?? 0;
  if (index + 1 < queue().length) selectCourse(selected.id, index + 1, true);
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
    if (selected) {
      const restored = courses.find(course => course.id === store.state.active?.courseId) || selected;
      selectCourse(restored.id);
      setView('data');
    }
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
    selectCourse(courses[0].id);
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
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) session?.pause();
  else { store.refresh(); renderNow(); }
});
window.addEventListener('pagehide', () => session?.pause());
setInterval(() => {
  if (!document.hidden) { session?.save(); renderNow(); }
}, 2000);

async function boot() {
  try {
    const response = await fetch('./catalog.json');
    if (!response.ok) throw new Error('课程清单返回 HTTP ' + response.status);
    const catalog = await response.json();
    if (catalog.version !== 1 || !catalog.courses?.length) throw new Error('课程清单格式不正确');
    courses = catalog.courses;
    for (const label of ['all', ...new Set(courses.map(course => course.topic))]) {
      const button = make('button', '', label === 'all' ? '全部' : label);
      button.setAttribute('aria-pressed', String(label === topic));
      button.addEventListener('click', () => {
        topic = label;
        for (const sibling of $('topic-filters').children) sibling.setAttribute('aria-pressed', String(sibling === button));
        renderLibrary();
      });
      $('topic-filters').append(button);
    }
    const initial = courses.find(course => course.id === store.state.active?.courseId) || courses[0];
    selectCourse(initial.id);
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
