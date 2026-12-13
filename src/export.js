import { loadCredentials } from './credentials.js';
import { getChannelToken } from './channel-token.js';
import { fetchAllPosts, completeComments } from './notes-api.js';
import { buildDocument } from './normalize.js';
import { downloadImages } from './download.js';
import { NoNotesError } from './errors.js';

/** Wrap fetch so every Notes API JSON body is recorded (bodies only: no URLs with tokens, no headers). */
function recordingFetch(fetch, sink) {
  return async (url, init) => {
    const res = await fetch(url, init);
    if (String(url).includes('/ext/note/')) {
      try { sink.push({ endpoint: new URL(String(url)).pathname.split('/').pop(), body: await res.clone().json() }); } catch { /* not JSON: ignore */ }
    }
    return res;
  };
}

const redact = (text, secrets) => secrets.reduce((t, s) => (s ? t.split(s).join('[redacted]') : t), text);

/**
 * Export seam: fetch is injectable; credentials come from the Yomi file (or credentialsPath).
 * With raw=true returns { raw: <JSON text of LINE's original bodies, secrets redacted> } instead of the document.
 */
export async function exportNotes({ chatId, fetch = globalThis.fetch, credentialsPath, now, downloadDir, raw = false }) {
  const creds = loadCredentials(credentialsPath);
  const channelToken = await getChannelToken({ creds, fetch });
  const responses = [];
  const f = raw ? recordingFetch(fetch, responses) : fetch;
  const result = await fetchAllPosts({ homeId: chatId, creds, channelToken, fetch: f });
  if (!result.homeInfo) throw new NoNotesError('LINE returned no group Notes');
  await completeComments({ homeId: chatId, feeds: result.feeds, creds, channelToken, fetch: f });
  if (raw) return { raw: redact(JSON.stringify({ responses }, null, 2), [channelToken, creds.authToken]) };
  const doc = buildDocument({ chatId, result, now });
  if (downloadDir) {
    doc.downloads = await downloadImages({ document: doc, dir: downloadDir, channelToken, fetch });
    for (const f2 of doc.downloads.failed) doc.warnings.push(`Image ${f2.postId}-${f2.index} not saved: ${f2.reason}`);
  }
  return doc;
}
