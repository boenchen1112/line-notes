# line-notes

Read-only CLI that exports a LINE group's 記事本 (Notes) as JSON: every post with text, images, links, author, timestamps and all comments.

> **Unofficial endpoint.** This tool calls LINE's private, undocumented Notes web API and an internal Thrift call.
> LINE may change or block them at any time without notice. If it stops working, run with `--raw` and compare LINE's responses with the shapes in `src/`.

> **Session sharing.** It borrows the LINE login that the Yomi MCP already holds, reading Yomi's credentials file read-only.
> It never writes to that file and never refreshes the session. Worst case, LINE revokes the shared session; you then re-login via Yomi.
> Tokens are never printed, logged, written to output or committed.

## Usage

Requires Node >= 22, no dependencies, and a logged-in Yomi.

```sh
node bin/line-notes.js <chatId> [--download <dir>] [--raw] [--compact] [--creds <path>]
```

Examples:

```sh
node bin/line-notes.js 0123456789abcdef0123456789abcdef0   # your group's chat id (LINE group mid, starts with c)
node bin/line-notes.js <chatId> --compact > notes.json
```

| Flag | Meaning |
| --- | --- |
| `--compact` | Single-line JSON instead of pretty-printed |
| `--raw` | Dump LINE's original JSON response bodies (`{responses:[{endpoint, body}]}`) instead of the normalized document. Only bodies: no headers, URLs or tokens; any token string is redacted |
| `--download <dir>` | Save images as `<postId>-<n>.jpg` in `<dir>` |
| `--creds <path>` | Yomi credentials file (default: `~/Library/Application Support/yomi/line-credentials.json`; env `LINE_NOTES_CREDENTIALS`) |

JSON goes to stdout; messages go to stderr only.

Exit codes: `0` ok; `1` failure or partial result (no Notes / no access to the group, failed image downloads, other errors); `2` session or token problem (re-login via Yomi); `64` bad usage.

## Output

`{ group:{id,name}, fetchedAt, postCount, warnings[], posts:[{ id, author:{mid,name}, createdAt, updatedAt, text, images:[{objectId,width,height,size,url}], links:[{url,title,description}], commentCount, comments:[{id,author,createdAt,text}] }] }`

Posts are newest first; times are ISO 8601 with +08:00. LINE returns comments out of order, so each post's comments are sorted **oldest-first by createdAt**.

## How it works

1. Read Yomi's credentials file (read-only).
2. Exchange the session for a timeline channel token (one Thrift TCompact call `approveChannelAndIssueChannelToken` to `/CH4`).
3. Page through `post/list.json` via `scrollInfo`, de-duplicating by post id.
4. For posts with more comments than returned inline, page `comment/getList.json` (by `contentId`) via `nextScrollId`.

## Caveats

- **Image URLs need auth.** The `url` of an image is a LINE OBS URL; fetching it requires `Authorization: Bearer <channel token>`. The token is not printed; use `--download` to save the files. OBS serves re-encoded images, so downloaded byte sizes differ from `media.size`.
- **Post-count gap (unresolved).** For one group LINE reports `postCount` 83 but the list endpoint returns 75 (all status NORMAL). Page size, sourceType and scroll parameters made no difference; the rest are probably deleted or hidden posts. The export adds a `warnings` entry when fewer posts are returned than reported.
- **Comment paging is unverified for more than 50 comments.** Following `nextScrollId` is implemented and tested on synthetic data, but no real post has needed a second page (largest seen: 15 comments).
- A group with no Notes or no access gives a clear message and exit 1, distinct from a session failure (exit 2).

## Development

```sh
npm test            # offline, synthetic fixtures only
npm run smoke       # LIVE: groups listed in gitignored smoke.local.json, asserts counts, writes only to gitignored smoke-out/
npm run token-scan  # checks the real auth token is absent from tracked files and git history (prints pass/fail only)
```
