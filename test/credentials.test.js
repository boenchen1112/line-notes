import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadCredentials } from '../src/credentials.js';
import { writeCreds, FAKE } from '../test-support/helpers.js';

test('loads credentials and does not modify the file', () => {
  const f = writeCreds();
  const before = fs.statSync(f).mtimeMs, content = fs.readFileSync(f, 'utf8');
  const c = loadCredentials(f);
  assert.equal(c.authToken, FAKE.line_auth_token);
  assert.equal(c.mid, FAKE.line_mid);
  assert.equal(fs.statSync(f).mtimeMs, before);
  assert.equal(fs.readFileSync(f, 'utf8'), content);
});

test('missing file -> exit code 2 with re-login hint, no secrets', () => {
  assert.throws(() => loadCredentials('/nonexistent/creds.json'), (e) => e.exitCode === 2 && /re-login via Yomi/.test(e.message));
});

test('missing key -> exit code 2, token not in message', () => {
  const f = writeCreds({ ...FAKE, line_mid: '' });
  assert.throws(() => loadCredentials(f), (e) => e.exitCode === 2 && !e.message.includes(FAKE.line_auth_token));
});
