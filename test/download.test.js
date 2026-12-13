import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { downloadImages } from '../src/download.js';
import { obsUrl } from '../src/notes-api.js';
import { exportNotes } from '../src/export.js';
import { writeCreds, FAKE, FAKE_CHANNEL, okTokenResponse } from '../test-support/helpers.js';

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(20, 1), Buffer.from([0xff, 0xd9])]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(20, 2)]);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ln-dl-'));
const doc = () => ({ posts: [
  { id: 'p1', images: [{ objectId: 'oA', url: obsUrl({ serviceName: 'privnote', obsNamespace: 'post', objectId: 'oA' }) }, { objectId: 'oB', url: 'https://obs.example/r/privnote/post/oB' }] },
  { id: 'p2', images: [] },
  { id: 'p3', images: [{ objectId: 'oC', url: 'https://obs.example/r/privnote/post/oC' }] },
] });

test('obsUrl builds the verified OBS pattern, null without parts', () => {
  assert.equal(obsUrl({ serviceName: 'privnote', obsNamespace: 'post', objectId: 'abc' }), 'https://obs.line-apps.com/r/privnote/post/abc');
  assert.equal(obsUrl({ objectId: 'abc' }), null);
});

test('saves files named by post id and 1-based index, extension from magic bytes, bearer channel token', async () => {
  const dir = tmp();
  const calls = [];
  const fetch = async (url, init) => { calls.push({ url, init }); return new Response(String(url).endsWith('oB') ? PNG : JPEG, { status: 200 }); };
  const r = await downloadImages({ document: doc(), dir, channelToken: FAKE_CHANNEL, fetch });
  assert.deepEqual(fs.readdirSync(dir).sort(), ['p1-1.jpg', 'p1-2.png', 'p3-1.jpg']);
  assert.deepEqual(fs.readFileSync(path.join(dir, 'p1-1.jpg')), JPEG);
  assert.equal(r.saved, 3);
  assert.deepEqual(r.failed, []);
  assert.equal(calls[0].url, 'https://obs.line-apps.com/r/privnote/post/oA');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer ' + FAKE_CHANNEL);
  assert.ok(!fs.readdirSync(dir).join().includes(FAKE_CHANNEL));
});

test('failures are collected without stopping, bad bytes are not written, token never appears', async () => {
  const dir = tmp();
  const fetch = async (url) => {
    if (String(url).endsWith('oA')) return new Response('nope', { status: 404 });
    if (String(url).endsWith('oB')) return new Response('<html>not an image</html>', { status: 200 });
    return new Response(JPEG, { status: 200 });
  };
  const r = await downloadImages({ document: doc(), dir, channelToken: FAKE_CHANNEL, fetch });
  assert.equal(r.saved, 1);
  assert.deepEqual(fs.readdirSync(dir), ['p3-1.jpg']);
  assert.deepEqual(r.failed.map((f) => [f.postId, f.index]), [['p1', 1], ['p1', 2]]);
  assert.match(r.failed[0].reason, /HTTP 404/);
  assert.match(r.failed[1].reason, /not a JPEG or PNG/);
  assert.ok(!JSON.stringify(r).includes(FAKE_CHANNEL));
});

test('network error is a failure entry; images without url fail clearly', async () => {
  const d = { posts: [{ id: 'p9', images: [{ objectId: 'x', url: 'https://obs.example/x' }, { objectId: 'y', url: null }] }] };
  const r = await downloadImages({ document: d, dir: tmp(), channelToken: FAKE_CHANNEL, fetch: async () => { throw new Error('boom ' + FAKE_CHANNEL); } });
  assert.equal(r.saved, 0);
  assert.match(r.failed[0].reason, /network/);
  assert.match(r.failed[1].reason, /no URL/);
  assert.ok(!JSON.stringify(r).includes(FAKE_CHANNEL));
});

test('401/403 aborts with an auth error (exit 2), no token in message', async () => {
  const fetch = async () => new Response('', { status: 401 });
  await assert.rejects(downloadImages({ document: doc(), dir: tmp(), channelToken: FAKE_CHANNEL, fetch }), (e) => e.exitCode === 2 && !e.message.includes(FAKE_CHANNEL));
});

test('exportNotes with downloadDir downloads and reports; without it makes no OBS calls', async () => {
  const feed = { post: { postInfo: { postId: 'p1', createdTime: 1, updatedTime: 1, commentCount: 0 }, userInfo: { mid: 'u', nickname: 'F' }, contents: { text: 't', media: [{ type: 'PHOTO', objectId: 'oZ', serviceName: 'privnote', obsNamespace: 'post' }] } } };
  const urls = [];
  const fetch = async (url, init) => {
    const u = String(url);
    if (u.includes('/CH4')) return okTokenResponse();
    urls.push(u);
    if (u.includes('obs.line-apps.com')) return new Response(JPEG, { status: 200 });
    return new Response(JSON.stringify({ code: 0, result: { homeInfo: { postCount: 1, groupHome: { name: 'S' } }, feeds: [feed] } }), { status: 200 });
  };
  const dir = tmp();
  const out = await exportNotes({ chatId: 'c', fetch, credentialsPath: writeCreds(), downloadDir: dir });
  assert.equal(out.posts[0].images[0].url, 'https://obs.line-apps.com/r/privnote/post/oZ');
  assert.deepEqual(fs.readdirSync(dir), ['p1-1.jpg']);
  assert.equal(out.downloads.saved, 1);
  assert.ok(!JSON.stringify(out).includes(FAKE_CHANNEL) && !JSON.stringify(out).includes(FAKE.line_auth_token));
  urls.length = 0;
  const out2 = await exportNotes({ chatId: 'c', fetch, credentialsPath: writeCreds() });
  assert.ok(!urls.some((u) => u.includes('obs.line-apps.com')));
  assert.equal(out2.downloads, undefined);
});
