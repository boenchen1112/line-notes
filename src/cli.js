import { exportNotes } from './export.js';

const USAGE = 'usage: line-notes <chatId> [--download <dir>] [--raw] [--compact] [--creds <path>]';

/** Run the CLI. Returns the exit code; JSON goes to stdout, everything else to stderr. */
export async function runCli({ argv, fetch = globalThis.fetch, stdout, stderr, env = {} }) {
  let chatId, downloadDir, credentialsPath = env.LINE_NOTES_CREDENTIALS, raw = false, compact = false, bad = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--download') { downloadDir = argv[++i]; if (!downloadDir) bad = true; }
    else if (a === '--creds') { credentialsPath = argv[++i]; if (!credentialsPath) bad = true; }
    else if (a === '--raw') raw = true;
    else if (a === '--compact') compact = true;
    else if (a.startsWith('--') || chatId) bad = true;
    else chatId = a;
  }
  if (!chatId || bad) { stderr.write(USAGE + '\n'); return 64; }
  try {
    const out = await exportNotes({ chatId, fetch, credentialsPath, downloadDir, raw });
    if (out.raw !== undefined) {
      stdout.write((compact ? JSON.stringify(JSON.parse(out.raw)) : out.raw) + '\n');
      return 0;
    }
    stdout.write(JSON.stringify(out, null, compact ? 0 : 2) + '\n');
    if (out.downloads?.failed.length) {
      stderr.write(`line-notes: ${out.downloads.failed.length} image(s) could not be downloaded (see warnings)\n`);
      return 1;
    }
    return 0;
  } catch (e) {
    stderr.write(`line-notes: ${e.message}\n`);
    return e.exitCode ?? 1;
  }
}
