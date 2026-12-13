import test from 'node:test';
import assert from 'node:assert/strict';
import { runCli } from '../src/cli.js';
import { exportNotes } from '../src/export.js';
import { writeCreds, FAKE, FAKE_CHANNEL, okTokenResponse } from '../test-support/helpers.js';

const cm = (id, t) => ({ commentId: id, commentText: 'text ' + id, userInfo: { mid: 'u_' + id, nickname: 'Fake' }, createdTime: t });
const listJson = { code: 0, result: { homeInfo: { postCount: 1, groupHome: { name: 'Synthetic' } }, feeds: [
  { post: { postInfo: { postId: 'p1', createdTime: 1700000000000, updatedTime: 1700000000000, commentCount: 3 }, userInfo: { mid: 'u1', nickname: 'Fake' }, contents: { text: 'hi' }, comments: [cm('c3', 3000), cm('c1', 1000), cm('c2', 2000)] } }] } };

const mkFetch = (list = listJson) => async (url) => {
  if (String(url).includes('/CH4')) return okTokenResponse();
  return new Response(JSON.stringify(list), { status: 200 });
};
function sink() { let s = ''; return { write: (x) => { s += x; }, get text() { return s; } }; }
async function cli(argv, fetch = mkFetch(), env = {}) {
  const stdout = sink(), stderr = sink();
  const code = await runCli({ argv: [...argv, '--creds', writeCreds()], fetch, stdout, stderr, env });
  return { code, out: stdout.text, err: stderr.text };
}
const noTokens = (s) => ![FAKE.line_auth_token, FAKE_CHANNEL].some((t) => s.includes(t));

test('default output is pretty JSON on stdout only; stderr empty', async () => {
  const r = await cli(['cx']);
  assert.equal(r.code, 0);
  assert.ok(r.out.includes('\n  '));
  assert.equal(JSON.parse(r.out).posts.length, 1);
  assert.equal(r.err, '');
});

test('--compact prints single-line JSON', async () => {
  const r = await cli(['cx', '--compact']);
  assert.equal(r.code, 0);
  assert.equal(r.out.trim().split('\n').length, 1);
  assert.equal(JSON.parse(r.out).group.id, 'cx');
});

test('comments are sorted oldest-first', async () => {
  const r = await cli(['cx']);
  assert.deepEqual(JSON.parse(r.out).posts[0].comments.map((c) => c.id), ['c1', 'c2', 'c3']);
});

test('--raw dumps only LINE JSON bodies, no tokens or headers', async () => {
  const r = await cli(['cx', '--raw']);
  assert.equal(r.code, 0);
  const raw = JSON.parse(r.out);
  assert.equal(raw.responses.length, 1);
  assert.deepEqual(raw.responses[0].body, listJson);
  assert.ok(noTokens(r.out));
  assert.ok(!/header|authorization/i.test(r.out));
});

test('--raw redacts a token that appears inside a body', async () => {
  const leaky = { ...listJson, message: 'x ' + FAKE_CHANNEL };
  const r = await cli(['cx', '--raw'], mkFetch(leaky));
  assert.ok(noTokens(r.out));
});

test('no-access group: clear message, exit 1, nothing on stdout', async () => {
  const r = await cli(['cx'], mkFetch({ code: 403, message: 'forbidden' }));
  assert.equal(r.code, 1);
  assert.match(r.err, /no Notes|no access/i);
  assert.equal(r.out, '');
  assert.ok(noTokens(r.err));
});

test('result without homeInfo is reported as no Notes (exit 1)', async () => {
  const r = await cli(['cx'], mkFetch({ code: 0, result: {} }));
  assert.equal(r.code, 1);
  assert.match(r.err, /no Notes|no access/i);
});

test('session failure exits 2, distinct from no-access', async () => {
  const f = async () => new Response('x', { status: 500 });
  const r = await cli(['cx'], f);
  assert.equal(r.code, 2);
  assert.match(r.err, /re-login via Yomi/);
  assert.equal(r.out, '');
});

test('notes code 401 (bad channel token) is a session failure', async () => {
  const r = await cli(['cx'], mkFetch({ code: 401, message: 'bad' }));
  assert.equal(r.code, 2);
});

test('missing chat id -> usage on stderr, exit 64', async () => {
  const stdout = sink(), stderr = sink();
  const code = await runCli({ argv: [], fetch: mkFetch(), stdout, stderr, env: {} });
  assert.equal(code, 64);
  assert.match(stderr.text, /usage/);
  assert.equal(stdout.text, '');
});

test('creds path may come from LINE_NOTES_CREDENTIALS env', async () => {
  const stdout = sink(), stderr = sink();
  const code = await runCli({ argv: ['cx'], fetch: mkFetch(), stdout, stderr, env: { LINE_NOTES_CREDENTIALS: writeCreds() } });
  assert.equal(code, 0);
});

test('final check: fake tokens never appear in any output or error', async () => {
  const outputs = [];
  for (const argv of [['cx'], ['cx', '--compact'], ['cx', '--raw']]) { const r = await cli(argv); outputs.push(r.out, r.err); }
  for (const l of [mkFetch({ code: 403 }), async () => new Response('x', { status: 500 }), async () => { throw new Error(FAKE.line_auth_token); }]) {
    const r = await cli(['cx'], l); outputs.push(r.out, r.err);
  }
  assert.ok(outputs.every(noTokens));
  await assert.rejects(exportNotes({ chatId: 'c', fetch: async () => { throw new Error(FAKE.line_auth_token); }, credentialsPath: writeCreds() }), (e) => noTokens(e.message));
});
