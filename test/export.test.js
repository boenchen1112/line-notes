import test from 'node:test';
import assert from 'node:assert/strict';
import { exportNotes } from '../src/export.js';
import { writeCreds, FAKE, FAKE_CHANNEL, okTokenResponse } from '../test-support/helpers.js';

const listJson = { code: 0, result: { homeInfo: { postCount: 2, groupHome: { name: 'Synthetic Group' } } } };

function fakeFetch(calls, { tokenRes = okTokenResponse(), listRes } = {}) {
  return async (url, init) => {
    calls.push({ url: String(url), init });
    if (String(url).includes('/CH4')) return tokenRes;
    return listRes ?? new Response(JSON.stringify(listJson), { status: 200 });
  };
}

test('prints group + postCount via channel token chain', async () => {
  const calls = [];
  const out = await exportNotes({ chatId: 'cabc', fetch: fakeFetch(calls), credentialsPath: writeCreds() });
  assert.deepEqual(out.group, { id: 'cabc', name: 'Synthetic Group' });
  assert.equal(out.postCount, 2);
  assert.equal(calls[0].init.headers['X-Line-Access'], FAKE.line_auth_token);
  assert.equal(calls[1].init.headers['X-Line-ChannelToken'], FAKE_CHANNEL);
  assert.match(calls[1].url, /homeId=cabc&sourceType=TALKROOM/);
});

test('failed channel-token call -> exit 2, hint, no tokens leaked', async () => {
  const calls = [];
  const f = fakeFetch(calls, { tokenRes: new Response('nope', { status: 500 }) });
  await assert.rejects(exportNotes({ chatId: 'c', fetch: f, credentialsPath: writeCreds() }), (e) => {
    assert.equal(e.exitCode, 2);
    assert.match(e.message, /re-login via Yomi/);
    assert.ok(!e.message.includes(FAKE.line_auth_token));
    return true;
  });
});

test('reply without field 5 -> exit 2', async () => {
  const f = fakeFetch([], { tokenRes: new Response(Buffer.from([0x82, 0x41, 0x01, 0x01, 0x78, 0x00]), { status: 200 }) });
  await assert.rejects(exportNotes({ chatId: 'c', fetch: f, credentialsPath: writeCreds() }), (e) => e.exitCode === 2);
});

test('notes API error code does not leak tokens', async () => {
  const f = fakeFetch([], { listRes: new Response(JSON.stringify({ code: 401, message: 'bad' }), { status: 200 }) });
  await assert.rejects(exportNotes({ chatId: 'c', fetch: f, credentialsPath: writeCreds() }), (e) => {
    assert.ok(![FAKE.line_auth_token, FAKE_CHANNEL].some((t) => e.message.includes(t)));
    return true;
  });
});
