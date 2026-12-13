import { obsUrl } from './notes-api.js';

const TZ_OFFSET_MS = 8 * 3600 * 1000;

/** Epoch milliseconds -> ISO 8601 with +08:00 (null when absent). */
export function toIso(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return null;
  return new Date(ms + TZ_OFFSET_MS).toISOString().replace(/\.\d{3}Z$/, '+08:00');
}

const author = (u) => ({ mid: u?.mid ?? null, name: u?.nickname ?? null });

export function normalizeComment(c) {
  return { id: c.commentId, author: author(c.userInfo), createdAt: toIso(c.createdTime), text: c.commentText ?? '' };
}

export function normalizePost(post) {
  const info = post.postInfo ?? {};
  const media = post.contents?.media ?? [];
  const add = post.additionalContents;
  // LINE returns comments out of order; sort oldest-first (stable for equal times).
  const comments = [...(post.comments ?? [])].sort((a, b) => (a.createdTime ?? 0) - (b.createdTime ?? 0)).map(normalizeComment);
  return {
    id: info.postId,
    author: author(post.userInfo),
    createdAt: toIso(info.createdTime),
    updatedAt: toIso(info.updatedTime),
    text: post.contents?.text ?? '',
    images: media.map((m) => ({ objectId: m.objectId, width: m.width, height: m.height, size: m.size, url: obsUrl(m) })),
    links: add?.url?.targetUrl ? [{ url: add.url.targetUrl, title: add.title ?? null, description: add.main ?? null }] : [],
    commentCount: info.commentCount ?? comments.length,
    comments,
  };
}

/** Build the output document from a raw post-list "result" object. */
export function buildDocument({ chatId, result, now = new Date() }) {
  const info = result.homeInfo ?? {};
  const posts = (result.feeds ?? []).map((f) => normalizePost(f.post)).sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0)); // newest first
  const postCount = info.postCount ?? posts.length;
  const warnings = [];
  if (posts.length < postCount) warnings.push(`Fetched ${posts.length} of ${postCount} posts reported by LINE; export may be incomplete`);
  return {
    group: { id: chatId, name: info.groupHome?.name ?? null },
    fetchedAt: toIso(now.getTime()),
    postCount,
    warnings,
    posts,
  };
}
