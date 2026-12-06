// scripts/check-data.mjs
// Validates the site's JSON data against the contract. CI runs this before every deploy.
//   node scripts/check-data.mjs            checks site/data
//   node scripts/check-data.mjs --dir X    checks another folder
// Exit code 0 = valid, 1 = problems (listed).

import fs from 'node:fs';
import path from 'node:path';
import { validateBundle, validateRecords } from '../site/js/schema.js';
import { DATA_FILES } from '../site/js/data.js';

const i = process.argv.indexOf('--dir');
const dir = path.resolve(i > -1 ? process.argv[i + 1] : 'site/data');
const bundle = {};
const problems = [];
for (const name of DATA_FILES) {
  const file = path.join(dir, `${name}.json`);
  try { bundle[name] = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { problems.push(`${name}.json: ${e.code === 'ENOENT' ? 'missing' : 'not valid JSON (' + e.message + ')'}`); }
}
if (!problems.length) problems.push(...validateBundle(bundle));

const recordsFile = path.join(dir, 'records.json');
if (fs.existsSync(recordsFile)) {
  try {
    const records = JSON.parse(fs.readFileSync(recordsFile, 'utf8'));
    problems.push(...validateRecords(records, bundle.cells, bundle.countries, bundle.meta));
  } catch (e) {
    problems.push(`records.json: not valid JSON (${e.message})`);
  }
}

for (const d of (bundle.meta && bundle.meta.downloads) || []) {
  if (!fs.existsSync(path.join(dir, d.file))) problems.push(`meta.json: download "${d.file}" does not exist in ${path.relative(process.cwd(), dir)}`);
}
if (problems.length) {
  console.error(`Data check FAILED for ${path.relative(process.cwd(), dir) || dir} (${problems.length} problem${problems.length > 1 ? 's' : ''}):`);
  problems.forEach(p => console.error('  - ' + p));
  process.exit(1);
}
const cells = bundle.cells;
const count = s => cells.filter(c => c.status === s).length;
console.log(`Data check passed: ${bundle.countries.length} countries, ${cells.length} cells (${count('ok')} validated, ${count('unvalidated')} not yet validated, ${count('suppressed')} withheld), ${bundle.gaps.length} gaps.${bundle.meta.synthetic ? ' Data is SYNTHETIC.' : ''}`);
