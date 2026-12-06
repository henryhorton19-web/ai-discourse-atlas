// scripts/run-tests.mjs
// Runs every tests/*.test.mjs file with Node's built-in test runner. Works on Node 20 and later on
// any operating system (no shell globbing needed).
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const files = readdirSync('tests').filter(f => f.endsWith('.test.mjs')).map(f => `tests/${f}`);
const r = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' });
process.exit(r.status ?? 1);
