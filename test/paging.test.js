import test from 'node:test';
import assert from 'node:assert/strict';
import { exportNotes } from '../src/export.js';
import { writeCreds, okTokenResponse } from '../test-support/helpers.js';

const feed = (id, t) => ({ post: { postInfo: { postId: id, createdTime: t, updatedTime: t }, userInfo: { mid: 'u1', nickname: 'Fake' }, contents: { text: 'post ' + id } } });
const page = (ids, postCount, scroll) => ({ code: 0, result: { homeInfo: { postCount, groupHome: { name: 'Synthetic' } }, feeds: ids.map((id, i) => feed(id, 1700000000000 + i)), scrollInfo: scroll } });

function pagedFetch(pages, calls) {
  let n = 0;
  return async (url) => {
    const u = String(url);
    if (u.includes('/CH4')) return okTokenResponse();
    calls.push(u);
    const body = pages[Math.min(n++, pages.length - 1)];
    return new Response(JSON.stringify(body), { status: 200 });
  };
}
const run = (pages, calls = []) => exportNotes({ chatId: 'cx', fetch: pagedFetch(pages, calls), credentialsPath: writeCreds() });

test('follows scrollInfo across pages and stops on an empty page', async () => {
  const calls = [];
  const out = await run([
    page(['p1', 'p2'], 4, { postId: 'p2', updatedTime: 111 }),
    page(['p3', 'p4'], 4, { postId: 'p4', updatedTime: 222 }),
    page([], 4, undefined),
  ], calls);
  assert.deepEqual(out.posts.map((p) => p.id), ['p1', 'p2', 'p3', 'p4']);
  assert.deepEqual(out.warnings, []);
  assert.ok(!calls[0].includes('updatedTime='));
  assert.match(calls[1], /postId=p2&updatedTime=111/);
  assert.match(calls[2], /postId=p4&updatedTime=222/);
});

test('stops when a page yields no new ids and de-duplicates', async () => {
  const calls = [];
  const out = await run([
    page(['p1', 'p2'], 2, { postId: 'p2', updatedTime: 1 }),
    page(['p2', 'p1'], 2, { postId: 'p1', updatedTime: 2 }),
    page(['p9'], 2, { postId: 'p9', updatedTime: 3 }),
  ], calls);
  assert.deepEqual(out.posts.map((p) => p.id), ['p1', 'p2']);
  assert.equal(calls.length, 2);
});

test('stops when there is no scrollInfo', async () => {
  const calls = [];
  const out = await run([page(['p1'], 1, undefined), page(['p2'], 1, undefined)], calls);
  assert.equal(out.posts.length, 1);
  assert.equal(calls.length, 1);
});

test('warns with fetched vs reported counts when fewer posts return', async () => {
  const out = await run([
    page(['p1', 'p2'], 5, { postId: 'p2', updatedTime: 1 }),
    page([], 5, undefined),
  ]);
  assert.equal(out.posts.length, 2);
  assert.equal(out.warnings.length, 1);
  assert.match(out.warnings[0], /2/);
  assert.match(out.warnings[0], /5/);
});
