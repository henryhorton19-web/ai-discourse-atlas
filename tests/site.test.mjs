// Light checks on the published site and its headline numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync('site/index.html', 'utf8');
const manifest = JSON.parse(fs.readFileSync('site/data/manifest.json', 'utf8'));

test('the page loads its data from a relative path', () => {
  assert.match(html, /const DATA_URL = "data\/manifest\.json"/);
  assert.doesNotMatch(html, /(href|src)="\/(?!\/)/);
});

test('the manifest describes one week of real data in three channels', () => {
  assert.equal(manifest.weeks.length, 1);
  assert.ok(!manifest.synthetic);
  assert.deepEqual([...new Set(manifest.shards.map(s => s.channel))].sort(), ['forums', 'news', 'social']);
  assert.equal(manifest.records, manifest.shards.reduce((a, s) => a + s.posts, 0));
});
