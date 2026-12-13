#!/usr/bin/env node
// Live smoke check against real groups. Manual; not part of npm test.
// Config lives in smoke.local.json (gitignored): {"groups":[{"id","label","minPosts","imagesOnEveryPost"?,"commentPost"?,"commentCount"?}]}
// Writes only under smoke-out/ (gitignored). Prints only counts and pass/fail, never content or tokens.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exportNotes } from '../src/export.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'smoke-out');
const cfgPath = path.join(root, 'smoke.local.json');
if (!fs.existsSync(cfgPath)) {
  console.error('Missing smoke.local.json (see header of scripts/smoke.js for the format)');
  process.exit(1);
}
const { groups } = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
fs.mkdirSync(outDir, { recursive: true });

let failed = 0;
const check = (label, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${detail ? ' ' + detail : ''}`); if (!ok) failed++; };

for (const g of groups) {
  try {
    const doc = await exportNotes({ chatId: g.id });
    fs.writeFileSync(path.join(outDir, `${g.label}.json`), JSON.stringify(doc, null, 2));
    check(`${g.label} has >=${g.minPosts} posts`, doc.posts.length >= g.minPosts, `(got ${doc.posts.length}, reported ${doc.postCount})`);
    if (g.imagesOnEveryPost) check(`${g.label} every post has an image`, doc.posts.every((p) => p.images.length > 0));
    if (g.commentPost) {
      const p = doc.posts.find((x) => x.id === g.commentPost);
      check(`${g.label} post ${g.commentPost} has ${g.commentCount} comments`, p?.comments.length === g.commentCount, `(got ${p?.comments.length ?? 'post missing'})`);
    }
  } catch (e) {
    check(`${g.label} live export`, false, `(${e.message})`);
  }
}
process.exitCode = failed ? 1 : 0;
