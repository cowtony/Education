import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { parseCourse, parseYouTube, createCatalog } from '../scripts/catalog.mjs';
import { groupCourses } from '../site/lib/library.mjs';
import { emptyState, recordProgress } from '../site/lib/model.mjs';

const markdown = [
  '---', 'id: test-course', 'title: Test Course', 'author: Teacher',
  'topic: Systems', 'language: English', 'order: 1', '---', '',
  'A course.', '', '## Videos', '- [First](https://youtu.be/aircAruvnKk)',
  '', '## Resources', '- [Notes](https://example.com/notes)',
].join('\n');

test('YouTube links accept only known hosts and valid IDs', () => {
  assert.equal(parseYouTube('https://youtu.be/aircAruvnKk?t=3').videoId, 'aircAruvnKk');
  assert.equal(parseYouTube('https://www.youtube.com/watch?v=aircAruvnKk&list=PLZHQObOWTQDNU6R1_67000Dx_ZCJB-3pi').playlistId, 'PLZHQObOWTQDNU6R1_67000Dx_ZCJB-3pi');
  for (const value of ['javascript:alert(1)', 'https://youtube.com.evil.test/watch?v=aircAruvnKk', 'https://www.youtube.com/watch?v=no', 'http://youtu.be/aircAruvnKk']) {
    assert.throws(() => parseYouTube(value));
  }
});

test('Markdown parses human-readable video and resource links', () => {
  const course = parseCourse(markdown, 'test.md');
  assert.equal(course.id, 'test-course');
  assert.equal(course.description, 'A course.');
  assert.deepEqual(course.videos, [{ id: 'aircAruvnKk', title: 'First' }]);
  assert.equal(course.markdown, 'collections/test.md');
  assert.equal(course.resources[0].url, 'https://example.com/notes');
  assert.equal(parseCourse(markdown.replaceAll('\n', '\r\n'), 'test.md').id, course.id);
  const timed = parseCourse(markdown.replace('(https://youtu.be/aircAruvnKk)', '(https://youtu.be/aircAruvnKk) · 1:02:05'), 'timed.md');
  assert.equal(timed.videos[0].duration, 3725);
  assert.throws(() => parseCourse(markdown.replace('(https://youtu.be/aircAruvnKk)', '(https://youtu.be/aircAruvnKk) · 1:65'), 'bad.md'));
  assert.throws(() => parseCourse(markdown.replace('(https://youtu.be/aircAruvnKk)', '(https://youtu.be/aircAruvnKk) · 0:00'), 'zero.md'));
});

test('Catalog validation catches typo, duplicate IDs, broken links, and missing sources', () => {
  assert.throws(() => parseCourse(markdown.replace('topic:', 'tpoic:'), 'x.md'));
  assert.throws(() => parseCourse(markdown.replace('order: 1', 'order: nope'), 'x.md'));
  assert.throws(() => parseCourse(markdown.replace('- [First](https://youtu.be/aircAruvnKk)', ''), 'x.md'));
  assert.throws(() => parseCourse(markdown.replace('https://example.com/notes', 'https://user:password@example.com/notes'), 'x.md'));
  assert.throws(() => createCatalog([{ name: 'a.md', content: markdown }, { name: 'b.md', content: markdown }]));
});

test('All thirteen checked-in collections build without network or secrets', async () => {
  const directory = new URL('../collections/', import.meta.url);
  const files = [];
  for (const name of await readdir(directory)) files.push({ name, content: await readFile(new URL(name, directory), 'utf8') });
  const catalog = createCatalog(files);
  assert.equal(catalog.courses.length, 13);
  assert.deepEqual(groupCourses(catalog.courses, emptyState()).map(group => group.author), [
    '王树森', '李宏毅', '李沐', '3Blue1Brown', 'Andrew Ng', 'Stanford',
  ]);
  const stanford = groupCourses(catalog.courses, emptyState()).find(group => group.author === 'Stanford');
  assert.deepEqual(stanford.courses.map(item => item.course.id), ['stanford-cs221', 'stanford-cs229-2019', 'stanford-cs229-2026', 'stanford-cs336']);
  assert.equal(catalog.courses.find(course => course.id === 'wangshusen-distributed-ml').videos.length, 4);
  assert.equal(catalog.courses.find(course => course.id === 'three-blue-one-brown').videos.length, 10);
  for (const [id, count] of [
    ['hungyi-ml-2021', 40],
    ['hungyi-ml-2022', 13],
    ['stanford-cs221', 60],
    ['stanford-cs229-2019', 23],
    ['stanford-cs229-2026', 17],
    ['andrew-ng-structuring-ml', 22],
    ['stanford-cs336', 17],
    ['dive-into-deep-learning', 97],
  ]) {
    const item = catalog.courses.find(course => course.id === id);
    assert.equal(item.videos.length, count, id + ' video count');
    assert.ok(item.videos.every(video => video.title.trim().length > 0), id + ' titles');
  }
  assert.ok(catalog.courses.every(course => course.videos.length > 0));
  assert.ok(catalog.courses.every(course => course.videos.every(video => Number.isInteger(video.duration) && video.duration > 0)));
  const wang = groupCourses(catalog.courses, emptyState()).find(group => group.author === '王树森');
  assert.deepEqual(wang.courses.map(item => [item.course.id, item.course.videos.length]), [
    ['wangshusen-recommender-systems', 45],
    ['wangshusen-rnn-transformer', 13],
    ['wangshusen-distributed-ml', 4],
    ['wangshusen-reinforcement-learning', 21],
  ]);
  assert.equal(wang.courses.reduce((count, item) => count + item.course.videos.length, 0), 83);
  const state = recordProgress(emptyState(), 'wangshusen-distributed-ml', {
    videoId: 'gVcnOe6_c6Q', index: 0, position: 100, duration: 1500, rate: 1, completed: false,
  });
  const restored = groupCourses(catalog.courses, state).find(group => group.author === '王树森');
  assert.equal(restored.courses.find(item => item.course.id === 'wangshusen-distributed-ml').progress.started, 1);
  assert.equal(restored.courses.find(item => item.course.id === 'wangshusen-recommender-systems').progress.started, 0);
  assert.ok(!JSON.stringify(catalog).includes('larkoffice'));
});
