#!/usr/bin/env node
// Final check: the real auth token must not appear in tracked files or git history. Prints only pass/fail.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { loadCredentials } from '../src/credentials.js';

const creds = loadCredentials(process.argv[2]);
const secrets = [creds.authToken, creds.mid].filter(Boolean);
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 28 });

const files = git('ls-files').split('\n').filter(Boolean);
const history = git('log', '-p', '--all');
let bad = 0;
secrets.forEach((s, i) => {
  const inFiles = files.filter((f) => fs.readFileSync(f, 'utf8').includes(s)).length;
  const inHistory = history.includes(s);
  console.log(`${inFiles || inHistory ? 'FAIL' : 'PASS'} secret #${i + 1}: tracked files ${inFiles}, history ${inHistory ? 'found' : 'clean'}`);
  if (inFiles || inHistory) bad++;
});
process.exitCode = bad ? 1 : 0;
