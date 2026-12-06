// scripts/check-data.mjs
// Checks that site/data is complete and consistent before it ships.
//   node scripts/check-data.mjs            checks site/data
//   node scripts/check-data.mjs --dir X    checks another folder
// Exit code 0 = valid, 1 = problems (listed).

import fs from 'node:fs';
import path from 'node:path';

const i = process.argv.indexOf('--dir');
const dir = path.resolve(i > -1 ? process.argv[i + 1] : 'site/data');
const CHANNELS = new Set(['news', 'social', 'forums']);
const problems = [];
const read = file => {
  try { return JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')); }
  catch (e) { problems.push(`${file}: ${e.code === 'ENOENT' ? 'missing' : 'not valid JSON (' + e.message + ')'}`); return null; }
};

const manifest = read('manifest.json');
const findings = read('findings.json');
const results = read('results.json');

let posts = 0;
const countries = new Set();
const channels = new Set();
if (manifest) {
  if (manifest.schema !== 'newsroom/1') problems.push(`manifest.json: schema is "${manifest.schema}", expected "newsroom/1"`);
  if (manifest.synthetic) problems.push('manifest.json: marked synthetic');
  if (!Array.isArray(manifest.shards) || !manifest.shards.length) problems.push('manifest.json: no shards');
  for (const meta of manifest.shards || []) {
    const where = `manifest.json: ${meta.file}`;
    if (!CHANNELS.has(meta.channel)) problems.push(`${where}: unknown channel "${meta.channel}"`);
    if (!(manifest.weeks || []).includes(meta.week)) problems.push(`${where}: week ${meta.week} is not in manifest.weeks`);
    const terms = meta.top_terms;
    if (!Array.isArray(terms) || terms.length > 25) problems.push(`${where}: top_terms must be a list of at most 25 terms`);
    else if (terms.some(([t, n], k) => typeof t !== 'string' || !Number.isInteger(n) || (k && n > terms[k - 1][1])))
      problems.push(`${where}: top_terms must be [term, count] pairs, most frequent first`);
    const shard = read(path.join('shards', meta.file));
    if (!shard) continue;
    for (const key of ['country', 'week', 'channel'])
      if (shard[key] !== meta[key]) problems.push(`${where}: ${key} is "${shard[key]}" in the shard file`);
    const n = shard.threads.reduce((a, t) => a + t.posts.length, 0);
    if (n !== meta.posts) problems.push(`${where}: manifest says ${meta.posts} posts, the shard file holds ${n}`);
    if (shard.threads.length !== meta.threads) problems.push(`${where}: manifest says ${meta.threads} threads, the shard file holds ${shard.threads.length}`);
    posts += meta.posts;
    countries.add(meta.country);
    channels.add(meta.channel);
  }
  if (posts !== manifest.records) problems.push(`manifest.json: records is ${manifest.records}, the shards add up to ${posts}`);
}
if (findings) {
  if (!Array.isArray(findings.findings) || !findings.findings.length) problems.push('findings.json: no findings');
  for (const f of findings.findings || []) if (!f.id || !f.statement) problems.push(`findings.json: finding "${f.id}" needs an id and a statement`);
}
if (results && !(results.net_stance && Array.isArray(results.net_stance.author))) problems.push('results.json: net_stance.author is missing');

const html = fs.readFileSync(path.join(dir, '..', 'index.html'), 'utf8');
if (/DATA_URL\s*=\s*["']\//.test(html)) problems.push('index.html: DATA_URL must be relative, or GitHub Pages cannot find the data');

if (problems.length) {
  console.error(`Data check FAILED for ${path.relative(process.cwd(), dir) || dir} (${problems.length} problem${problems.length > 1 ? 's' : ''}):`);
  problems.forEach(p => console.error('  - ' + p));
  process.exit(1);
}
const study = Object.keys(manifest.countries).filter(c => c !== 'UNK').length;
console.log(`Data check passed: ${manifest.shards.length} shards, ${study} study countries, ${channels.size} channels, ${manifest.records.toLocaleString('en-GB')} records, week ${manifest.latest_week}.`);
