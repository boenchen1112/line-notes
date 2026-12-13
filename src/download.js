import fs from 'node:fs';
import path from 'node:path';
import { AuthError } from './errors.js';

const kind = (b) => {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.length > 3 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  return null;
};

/**
 * Save every image of a normalized document into dir as <postId>-<index>.<ext> (index is 1-based).
 * The channel token is sent only as a Bearer header; it never reaches file names, results or errors.
 * Per-image problems are collected in `failed`; an auth rejection (401/403) aborts with an AuthError.
 */
export async function downloadImages({ document, dir, channelToken, fetch = globalThis.fetch }) {
  fs.mkdirSync(dir, { recursive: true });
  let saved = 0;
  const failed = [];
  for (const post of document.posts) {
    for (const [i, img] of post.images.entries()) {
      const index = i + 1;
      const fail = (reason) => failed.push({ postId: post.id, index, reason });
      if (!img.url) { fail('no URL for this image'); continue; }
      let res;
      try {
        res = await fetch(img.url, { headers: { Authorization: `Bearer ${channelToken}` } });
      } catch {
        fail('download failed (network)');
        continue;
      }
      if (res.status === 401 || res.status === 403) throw new AuthError(`Image download rejected (HTTP ${res.status})`);
      if (!res.ok) { fail(`download failed (HTTP ${res.status})`); continue; }
      const bytes = Buffer.from(await res.arrayBuffer());
      const ext = kind(bytes);
      if (!ext) { fail('response was not a JPEG or PNG image'); continue; }
      fs.writeFileSync(path.join(dir, `${post.id}-${index}.${ext}`), bytes);
      saved++;
    }
  }
  return { saved, failed };
}
