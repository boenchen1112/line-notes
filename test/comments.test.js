import test from 'node:test';
import assert from 'node:assert/strict';
import { exportNotes } from '../src/export.js';
import { writeCreds, okTokenResponse } from '../test-support/helpers.js';

const cm = (id, name = 'Fake Commenter') => ({ commentId: id, commentText: 'text ' + id, userInfo: { mid: 'u_' + id, nickname: name }, createdTime: 1700000000000 });
const feed = (id, commentCount, inline) => ({ post: { postInfo: { postId: id, createdTime: 1700000000000, updatedTime: 1700000000000, commentCount }, userInfo: { mid: 'u1', nickname: 'Fake' }, contents: { text: 'post ' + id }, comments: inline } });
const listPage = (feeds) => ({ code: 0, result: { homeInfo: { postCount: feeds.length, groupHome: { name: 'Synthetic' } }, feeds } });

function makeFetch(feeds, commentPages, calls) {
  let n = 0;
  return async (url) => {
    const u = String(url);
    if (u.includes('/CH4')) return okTokenResponse();
    calls.push(u);
    if (u.includes('/comment/getList.json')) {
      return new Response(JSON.stringify({ code: 0, result: commentPages[Math.min(n++, commentPages.length - 1)] }), { status: 200 });
    }
    return new Response(JSON.stringify(listPage(feeds)), { status: 200 });
  };
}
const run = (feeds, commentPages = [], calls = []) =>
  exportNotes({ chatId: 'cx', fetch: makeFetch(feeds, commentPages, calls), credentialsPath: writeCreds() });

test('inline-complete comments trigger no comment fetch', async () => {
  const calls = [];
  const out = await run([feed('p1', 2, [cm('a'), cm('b')])], [], calls);
  assert.equal(out.posts[0].comments.length, 2);
  assert.ok(!calls.some((c) => c.includes('/comment/')));
});

test('truncated inline comments are replaced by the full list (contentId, not postId)', async () => {
  const calls = [];
  const all = [cm('a'), cm('b'), cm('c'), cm('d')];
  const out = await run([feed('p1', 4, [cm('a'), cm('b')])], [{ commentList: all, existNext: false, nextScrollId: null, commentCount: 4 }], calls);
  assert.deepEqual(out.posts[0].comments.map((c) => c.id), ['a', 'b', 'c', 'd']);
  assert.equal(out.posts[0].comments[0].author.name, 'Fake Commenter');
  assert.match(out.posts[0].comments[0].createdAt, /\+08:00$/);
  const u = calls.find((c) => c.includes('/comment/getList.json'));
  assert.match(u, /homeId=cx/);
  assert.match(u, /contentId=p1/);
  assert.match(u, /sourceType=TALKROOM/);
  assert.match(u, /commentLimit=50/);
  assert.ok(!/[?&]postId=/.test(u));
});

test('pages via nextScrollId while existNext and de-duplicates', async () => {
  const calls = [];
  const out = await run([feed('p1', 5, [cm('a')])], [
    { commentList: [cm('a'), cm('b')], existNext: true, nextScrollId: 'S1', commentCount: 5 },
    { commentList: [cm('c'), cm('d')], existNext: true, nextScrollId: 'S2', commentCount: 5 },
    { commentList: [cm('e')], existNext: false, nextScrollId: null, commentCount: 5 },
  ], calls);
  assert.deepEqual(out.posts[0].comments.map((c) => c.id), ['a', 'b', 'c', 'd', 'e']);
  const cc = calls.filter((c) => c.includes('/comment/getList.json'));
  assert.equal(cc.length, 3);
  assert.ok(!cc[0].includes('S1'));
  assert.match(cc[1], /scrollId=S1/);
  assert.match(cc[2], /scrollId=S2/);
});

test('stops if a page adds nothing new even when existNext stays true', async () => {
  const calls = [];
  const out = await run([feed('p1', 3, [])], [
    { commentList: [cm('a')], existNext: true, nextScrollId: 'S1', commentCount: 3 },
    { commentList: [cm('a')], existNext: true, nextScrollId: 'S1', commentCount: 3 },
  ], calls);
  assert.equal(out.posts[0].comments.length, 1);
  assert.equal(calls.filter((c) => c.includes('/comment/')).length, 2);
});
