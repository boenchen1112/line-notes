import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { toIso, normalizePost, buildDocument } from '../src/normalize.js';
import { exportNotes } from '../src/export.js';
import { writeCreds, okTokenResponse } from '../test-support/helpers.js';

const fixture = JSON.parse(fs.readFileSync(new URL('./fixtures/list-mixed.json', import.meta.url), 'utf8'));
const feeds = fixture.result.feeds;

test('toIso renders epoch ms as +08:00', () => {
  assert.equal(toIso(0), '1970-01-01T08:00:00+08:00');
  assert.equal(toIso(1765600000000), '2025-12-13T12:26:40+08:00');
  assert.equal(toIso(undefined), null);
});

test('mixed post: text, image, link, comments', () => {
  const p = normalizePost(feeds[0].post);
  assert.equal(p.id, '1000000000000000004');
  assert.deepEqual(p.author, { mid: 'u_alice', name: 'Alice Fake' });
  assert.equal(p.createdAt, '2025-12-13T12:26:40+08:00');
  assert.equal(p.updatedAt, '2025-12-13T13:26:40+08:00');
  assert.equal(p.text, 'Hello mixed');
  assert.deepEqual(p.images, [{ objectId: 'obj_mixed_1', width: 640, height: 480, size: 12345, url: 'https://obs.line-apps.com/r/privnote/post/obj_mixed_1' }]);
  assert.deepEqual(p.links, [{ url: 'https://example.com/doc', title: 'Fake Doc', description: 'A fake description' }]);
  assert.equal(p.commentCount, 2);
  assert.deepEqual(p.comments[0], { id: 'c1', author: { mid: 'u_bob', name: 'Bob Fake' }, createdAt: '2025-12-13T12:27:40+08:00', text: 'First!' });
  assert.equal(p.comments.length, 2);
});

test('text-only post has no images/links', () => {
  const p = normalizePost(feeds[1].post);
  assert.equal(p.text, 'Text only');
  assert.deepEqual(p.images, []);
  assert.deepEqual(p.links, []);
  assert.deepEqual(p.comments, []);
});

test('photo-only post yields empty-string text', () => {
  const p = normalizePost(feeds[2].post);
  assert.equal(p.text, '');
  assert.equal(p.images.length, 1);
  assert.equal(p.images[0].objectId, 'obj_photo_1');
});

test('link-only preview without sub/thumbnail', () => {
  const p = normalizePost(feeds[3].post);
  assert.deepEqual(p.links, [{ url: 'https://example.org/', title: 'Only Link', description: 'Preview body' }]);
});

test('uses string postInfo.postId, never media postId', () => {
  const p = normalizePost(feeds[0].post);
  assert.equal(typeof p.id, 'string');
  assert.ok(!JSON.stringify(p).includes('1000000000000000000,'));
});

test('buildDocument keeps order, schema keys, and warns when fewer posts than reported', () => {
  const doc = buildDocument({ chatId: 'cabc', result: fixture.result, now: new Date('2025-12-13T05:00:00Z') });
  assert.deepEqual(Object.keys(doc), ['group', 'fetchedAt', 'postCount', 'warnings', 'posts']);
  assert.deepEqual(doc.group, { id: 'cabc', name: 'Synthetic Group' });
  assert.equal(doc.fetchedAt, '2025-12-13T13:00:00+08:00');
  assert.equal(doc.postCount, 4);
  assert.deepEqual(doc.warnings, []);
  assert.deepEqual(doc.posts.map((p) => p.id), ['1000000000000000004', '1000000000000000003', '1000000000000000002', '1000000000000000001']);
  const short = buildDocument({ chatId: 'c', result: { ...fixture.result, homeInfo: { postCount: 9, groupHome: {} } } });
  assert.equal(short.warnings.length, 1);
  assert.match(short.warnings[0], /4 of 9/);
  assert.equal(short.group.name, null);
});

test('exportNotes returns the normalized document end to end', async () => {
  const fetch = async (url) => String(url).includes('/CH4') ? okTokenResponse() : new Response(JSON.stringify(fixture), { status: 200 });
  const doc = await exportNotes({ chatId: 'cabc', fetch, credentialsPath: writeCreds() });
  assert.equal(doc.posts.length, 4);
  assert.equal(doc.posts[0].text, 'Hello mixed');
});
