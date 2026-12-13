import { encodeCall, decodeReply, stringField } from './tcompact.js';
import { AuthError } from './errors.js';

const ENDPOINT = 'https://ga2.line.naver.jp/CH4';
const NOTES_CHANNEL_ID = '1341209850';

/** Obtain a timeline channel token. Errors never contain token values. */
export async function getChannelToken({ creds, fetch = globalThis.fetch }) {
  const body = encodeCall('approveChannelAndIssueChannelToken', 1, [stringField(1, NOTES_CHANNEL_ID)]);
  let res;
  try {
    res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-thrift',
        'X-Line-Access': creds.authToken,
        'X-Line-Application': creds.lineApp,
        'User-Agent': creds.userAgent,
      },
      body,
    });
  } catch {
    throw new AuthError('Channel token request failed (network)');
  }
  if (!res.ok) throw new AuthError(`Channel token request failed (HTTP ${res.status})`);
  let reply;
  try {
    reply = decodeReply(Buffer.from(await res.arrayBuffer()));
  } catch {
    throw new AuthError('Channel token reply could not be decoded');
  }
  const token = reply.type === 2 ? reply.fields[0]?.[5] : undefined;
  if (typeof token !== 'string' || !token) throw new AuthError('LINE rejected the channel token request');
  return token;
}
