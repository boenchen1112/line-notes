import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AuthError } from './errors.js';

export const DEFAULT_CREDENTIALS_PATH = path.join(
  os.homedir(), 'Library', 'Application Support', 'yomi', 'line-credentials.json');

const KEYS = ['line_auth_token', 'line_mid', 'line_line_app', 'line_user_agent'];

/** Read Yomi's credentials file (read-only). Never includes values in errors. */
export function loadCredentials(file = DEFAULT_CREDENTIALS_PATH) {
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch {
    throw new AuthError('Cannot read Yomi credentials');
  }
  let json;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new AuthError('Yomi credentials are not valid JSON');
  }
  const missing = KEYS.filter((k) => typeof json?.[k] !== 'string' || !json[k]);
  if (missing.length) throw new AuthError(`Yomi credentials lack: ${missing.join(', ')}`);
  return {
    authToken: json.line_auth_token,
    mid: json.line_mid,
    lineApp: json.line_line_app,
    userAgent: json.line_user_agent,
  };
}
