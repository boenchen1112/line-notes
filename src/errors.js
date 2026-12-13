export class AuthError extends Error {
  constructor(message) {
    super(`${message} -- re-login via Yomi and try again`);
    this.name = 'AuthError';
    this.exitCode = 2;
  }
}

/** The group has no Notes, or this account may not read them (exit 1, not a session problem). */
export class NoNotesError extends Error {
  constructor(detail) {
    super(`This group has no Notes or you have no access to them${detail ? ` (${detail})` : ''}`);
    this.name = 'NoNotesError';
    this.exitCode = 1;
  }
}
