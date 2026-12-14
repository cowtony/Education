const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const PLAYLIST_ID = /^[A-Za-z0-9_-]{10,100}$/;
const FIELDS = new Set(['id', 'title', 'author', 'topic', 'language', 'order', 'playlist']);

export function parseYouTube(input) {
  const url = new URL(input);
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('YouTube links must use public HTTPS URLs');
  const host = url.hostname.toLowerCase();
  let videoId = null;
  if (host === 'youtu.be') videoId = url.pathname.slice(1);
  else if (['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(host)) {
    if (url.pathname === '/watch') videoId = url.searchParams.get('v');
    else if (/^\/(embed|shorts)\//.test(url.pathname)) videoId = url.pathname.split('/')[2];
    else if (url.pathname !== '/playlist') throw new Error('Unsupported YouTube URL');
  } else throw new Error('Expected a YouTube URL');
  const playlistId = url.searchParams.get('list');
  if (videoId && !VIDEO_ID.test(videoId)) throw new Error('Invalid YouTube video ID');
  if (playlistId && !PLAYLIST_ID.test(playlistId)) throw new Error('Invalid playlist ID');
  if (!videoId && !playlistId) throw new Error('Missing video or playlist ID');
  return { videoId, playlistId };
}

function parseDuration(input) {
  const parts = input.split(':').map(Number);
  if (parts.length < 2 || parts.length > 3 || parts.some(n => !Number.isInteger(n) || n < 0)) {
    throw new Error('Invalid video duration: ' + input);
  }
  const [first, second, third] = parts;
  if (parts.length === 2 && second >= 60) throw new Error('Invalid video duration: ' + input);
  if (parts.length === 3 && (second >= 60 || third >= 60)) throw new Error('Invalid video duration: ' + input);
  const seconds = parts.reduce((acc, value) => acc * 60 + value, 0);
  if (seconds <= 0) throw new Error('Invalid video duration: ' + input);
  return seconds;
}

function httpsLink(input) {
  const url = new URL(input);
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Expected a public HTTPS link');
  return url.href;
}

export function parseCourse(markdown, filename) {
  const source = markdown.replace(/\r\n/g, '\n');
  const match = source.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) throw new Error(filename + ': missing front matter');
  const meta = Object.create(null);
  for (const line of match[1].split('\n')) {
    const pair = line.match(/^([a-z]+):\s*(.*)$/);
    if (!pair || !FIELDS.has(pair[1]) || Object.hasOwn(meta, pair[1])) {
      throw new Error(filename + ': invalid or duplicate metadata field: ' + line);
    }
    meta[pair[1]] = pair[2].trim();
  }
  for (const key of ['id', 'title', 'author', 'topic', 'language', 'order']) {
    if (!meta[key]) throw new Error(filename + ': missing ' + key);
  }
  if (!/^[a-z][a-z0-9-]{1,79}$/.test(meta.id)) throw new Error(filename + ': invalid course ID');
  const order = Number(meta.order);
  if (!Number.isInteger(order) || order < 0) throw new Error(filename + ': invalid order');
  const playlistId = meta.playlist ? parseYouTube(meta.playlist).playlistId : null;
  if (meta.playlist && !playlistId) throw new Error(filename + ': playlist field needs a playlist');
  const videos = [];
  const resources = [];
  const description = [];
  let section = '';
  for (const line of match[2].split('\n')) {
    if (line.startsWith('## ')) { section = line.slice(3).trim(); continue; }
    if (!section && line.trim()) description.push(line.trim());
    if (section !== 'Videos' && section !== 'Resources') continue;
    if (!line.trim()) continue;
    const link = section === 'Videos'
      ? line.match(/^- \[([^\]]+)\]\((https:\/\/[^\s)]+)\)(?:\s+·\s+(\d+:\d{2}(?::\d{2})?))?$/)
      : line.match(/^- \[([^\]]+)\]\((https:\/\/[^\s]+)\)$/);
    if (!link) throw new Error(filename + ': expected a Markdown link: ' + line);
    if (section === 'Resources') resources.push({ title: link[1], url: httpsLink(link[2]) });
    else {
      const { videoId } = parseYouTube(link[2]);
      if (!videoId) throw new Error(filename + ': Videos must contain individual videos');
      if (videos.some(video => video.id === videoId)) throw new Error(filename + ': duplicate video');
      const duration = link[3] ? parseDuration(link[3]) : 0;
      videos.push(duration ? { id: videoId, title: link[1], duration } : { id: videoId, title: link[1] });
    }
  }
  if (!videos.length && !playlistId) throw new Error(filename + ': no playable source');
  return {
    id: meta.id, title: meta.title, author: meta.author, topic: meta.topic,
    language: meta.language, order, description: description.join(' '),
    playlistId, videos, resources, markdown: 'collections/' + filename,
  };
}

export function createCatalog(files) {
  const courses = files.map(file => parseCourse(file.content, file.name));
  const ids = new Set();
  for (const course of courses) {
    if (ids.has(course.id)) throw new Error('Duplicate course ID: ' + course.id);
    ids.add(course.id);
  }
  if (!courses.length) throw new Error('The catalog is empty');
  return { version: 1, courses: courses.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)) };
}
