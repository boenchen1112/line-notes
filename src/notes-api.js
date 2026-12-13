import { AuthError, NoNotesError } from './errors.js';

/** Notes API errors arrive as HTTP 200 with code != 0: 401 = bad channel token (session), others = no Notes/access. */
function apiError(json) {
  if (json.code === 401) return new AuthError('Notes API rejected the channel token');
  // 101 (bad parameter) and 500 (legacy/temporary) indicate a bug or API change, not missing access.
  if (json.code === 101 || json.code === 500) {
    const e = new Error(`LINE Notes API error (code ${json.code}); the endpoint may have changed`);
    e.exitCode = 1;
    return e;
  }
  return new NoNotesError(`LINE code ${json.code}`);
}

const POST_LIMIT = 20;
const BASE = 'https://gw.line.naver.jp/ext/note/nt/api/v57';
const OBS_BASE = 'https://obs.line-apps.com/r';

/**
 * Fetch URL of a media item on LINE's OBS store (verified live: `Authorization: Bearer <channel token>`
 * returns the JPEG; the bare URL needs auth). Null when the media lacks serviceName/obsNamespace/objectId.
 */
export function obsUrl(m) {
  if (!m?.serviceName || !m.obsNamespace || !m.objectId) return null;
  return `${OBS_BASE}/${m.serviceName}/${m.obsNamespace}/${m.objectId}`;
}

export function noteHeaders(creds, channelToken) {
  return {
    'X-Line-ChannelToken': channelToken,
    'X-Line-Mid': creds.mid,
    'X-Line-Application': creds.lineApp,
    'User-Agent': creds.userAgent,
    'x-lal': 'zh_TW',
    'x-lpv': '1',
  };
}

/** Fetch one Notes page for a group (after = scrollInfo of the previous page). Returns the JSON "result" object. */
export async function fetchPostList({ homeId, creds, channelToken, fetch = globalThis.fetch, after }) {
  let url = `${BASE}/post/list.json?homeId=${encodeURIComponent(homeId)}&sourceType=TALKROOM&postLimit=${POST_LIMIT}&commentLimit=10&likeLimit=0`;
  if (after) url += `&postId=${encodeURIComponent(after.postId)}&updatedTime=${encodeURIComponent(after.updatedTime)}`;
  let res;
  try {
    res = await fetch(url, { headers: noteHeaders(creds, channelToken) });
  } catch {
    throw new Error('Notes request failed (network)');
  }
  if (res.status === 401 || res.status === 403) throw new AuthError(`Notes request rejected (HTTP ${res.status})`);
  if (!res.ok) throw new Error(`Notes request failed (HTTP ${res.status})`);
  let json;
  try { json = await res.json(); } catch { throw new Error('Notes reply was not JSON'); }
  if (json.code !== 0) throw apiError(json);
  return json.result ?? {};
}

const COMMENT_LIMIT = 50;
const MAX_COMMENT_PAGES = 100;

/** Fetch one page of comments for a post (contentId = post id; postId would give code 101). */
export async function fetchCommentPage({ homeId, contentId, scrollId, creds, channelToken, fetch = globalThis.fetch }) {
  let url = `${BASE}/comment/getList.json?homeId=${encodeURIComponent(homeId)}&contentId=${encodeURIComponent(contentId)}&sourceType=TALKROOM&commentLimit=${COMMENT_LIMIT}`;
  if (scrollId) url += `&scrollId=${encodeURIComponent(scrollId)}`;
  let res;
  try {
    res = await fetch(url, { headers: noteHeaders(creds, channelToken) });
  } catch {
    throw new Error('Comments request failed (network)');
  }
  if (res.status === 401 || res.status === 403) throw new AuthError(`Comments request rejected (HTTP ${res.status})`);
  if (!res.ok) throw new Error(`Comments request failed (HTTP ${res.status})`);
  let json;
  try { json = await res.json(); } catch { throw new Error('Comments reply was not JSON'); }
  if (json.code !== 0) throw apiError(json);
  return json.result ?? {};
}

/** All raw comments of a post, following nextScrollId while existNext; stops on a page with nothing new. */
export async function fetchAllComments({ homeId, contentId, creds, channelToken, fetch = globalThis.fetch }) {
  const seen = new Set();
  const out = [];
  let scrollId;
  for (let i = 0; i < MAX_COMMENT_PAGES; i++) {
    const r = await fetchCommentPage({ homeId, contentId, scrollId, creds, channelToken, fetch });
    let added = 0;
    for (const c of r.commentList ?? []) {
      if (seen.has(c.commentId)) continue;
      seen.add(c.commentId);
      out.push(c);
      added++;
    }
    if (!added || !r.existNext || !r.nextScrollId) break;
    scrollId = r.nextScrollId;
  }
  return out;
}

/** For posts whose commentCount exceeds the inline comments, replace them with the full list (sequential). */
export async function completeComments({ homeId, feeds, creds, channelToken, fetch = globalThis.fetch }) {
  for (const feed of feeds) {
    const post = feed.post;
    if (!post) continue;
    const inline = post.comments ?? [];
    if ((post.postInfo?.commentCount ?? 0) <= inline.length) continue;
    const all = await fetchAllComments({ homeId, contentId: post.postInfo.postId, creds, channelToken, fetch });
    if (all.length > inline.length) post.comments = all;
  }
}

const MAX_PAGES = 500;

/** Fetch every page, following scrollInfo; stops when a page adds no new post ids. De-duplicates by postInfo.postId. */
export async function fetchAllPosts({ homeId, creds, channelToken, fetch = globalThis.fetch }) {
  const seen = new Set();
  const feeds = [];
  let homeInfo;
  let after;
  for (let i = 0; i < MAX_PAGES; i++) {
    const result = await fetchPostList({ homeId, creds, channelToken, fetch, after });
    homeInfo ??= result.homeInfo;
    let added = 0;
    for (const feed of result.feeds ?? []) {
      const id = feed.post?.postInfo?.postId;
      if (id === undefined || seen.has(id)) continue;
      seen.add(id);
      feeds.push(feed);
      added++;
    }
    const s = result.scrollInfo;
    if (!added || !s || s.postId === undefined) break;
    after = s;
  }
  return { homeInfo, feeds };
}
