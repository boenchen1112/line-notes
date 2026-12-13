#!/usr/bin/env node
import { runCli } from '../src/cli.js';

process.exitCode = await runCli({ argv: process.argv.slice(2), stdout: process.stdout, stderr: process.stderr, env: process.env });
