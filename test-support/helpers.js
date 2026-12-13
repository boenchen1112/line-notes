import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const FAKE = { line_auth_token: 'FAKE_AUTH_TOKEN_xyz', line_mid: 'u_fake_mid', line_line_app: 'DESKTOPWIN\t1.0\tWindows\t10', line_user_agent: 'FakeUA/1.0' };
export const FAKE_CHANNEL = 'FAKE_CHANNEL_TOKEN_abc';

export function writeCreds(obj = FAKE) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ln-'));
  const f = path.join(dir, 'creds.json');
  fs.writeFileSync(f, JSON.stringify(obj));
  return f;
}

const str = (s) => { const b = Buffer.from(s); return Buffer.concat([Buffer.from([b.length]), b]); };

/** Synthetic TCompact REPLY: result struct at field 0; its field 1 = id, field 5 = channel token. */
export function replyBytes(token) {
  const name = Buffer.from('approveChannelAndIssueChannelToken');
  return Buffer.concat([
    Buffer.from([0x82, 0x41, 0x01, name.length]), name,
    Buffer.from([0x0c, 0x00]),          // field 0 (long form, id 0), struct
    Buffer.from([0x18]), str('chid'),   // inner field 1 string
    Buffer.from([0x48]), str(token),    // inner field 5 string
    Buffer.from([0x00, 0x00]),          // stop inner, stop outer
  ]);
}

export const okTokenResponse = (token = FAKE_CHANNEL) => new Response(replyBytes(token), { status: 200 });
