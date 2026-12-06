import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TAB_KEYS } from '../site/js/config.js';
import { preprocess } from '../site/js/shortcodes.js';
import { parseViewString } from '../site/js/state.js';

const files = TAB_KEYS.map(k => [k, fs.readFileSync(`site/content/${k}.md`, 'utf8')]);

test('every tab has a content file that starts with a heading', () => {
  for (const [k, md] of files) assert.ok(md.trim().startsWith('## '), `${k}.md should start with "## Title"`);
});

test('shortcodes are all known', () => {
  for (const [k, md] of files) assert.deepEqual(preprocess(md).unknown, [], `${k}.md has an unknown shortcode`);
});

test('every Show-on-map button sets a valid view', () => {
  for (const [k, md] of files) for (const s of preprocess(md).shows) {
    assert.ok(Object.keys(parseViewString(s.view)).length > 0, `${k}.md: "${s.label}" view "${s.view}" sets nothing`);
  }
});

test('house style: no em dashes in site copy', () => {
  const extra = ['site/index.html', 'site/js/sheet.js', 'site/js/sidebar.js', 'site/js/controls.js', 'site/js/legend.js', 'site/js/tooltip.js', 'site/js/table.js'];
  for (const [k, md] of files) assert.ok(!md.includes('\u2014'), `${k}.md contains an em dash`);
  for (const f of extra) assert.ok(!fs.readFileSync(f, 'utf8').includes('\u2014'), `${f} contains an em dash`);
});

test('internal links use relative paths so the site works under a GitHub Pages sub-path', () => {
  const html = fs.readFileSync('site/index.html', 'utf8');
  assert.ok(!/(src|href)="\/(?!\/)/.test(html), 'index.html must not use root-absolute paths like "/assets/..."');
});
