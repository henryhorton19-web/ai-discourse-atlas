import { test } from 'node:test';
import assert from 'node:assert/strict';
import { preprocess, BLOCK_SHORTCODES } from '../site/js/shortcodes.js';

test('inline show becomes a button with the view string', () => {
  const { markdown, shows } = preprocess('Try [[show:Feeds|m=stance&ch=feeds]] now');
  assert.match(markdown, /<button class="show" data-view="m=stance&amp;ch=feeds">Feeds<\/button>/);
  assert.deepEqual(shows, [{ label: 'Feeds', view: 'm=stance&ch=feeds' }]);
});

test('block shortcode on its own line becomes a placeholder', () => {
  const { markdown, used } = preprocess('Intro\n\n[[coverage-grid]]\n\nMore');
  assert.match(markdown, /<div data-shortcode="coverage-grid"><\/div>/);
  assert.deepEqual(used, ['coverage-grid']);
});

test('unknown block shortcodes are flagged, not silently dropped', () => {
  const { unknown, markdown } = preprocess('[[made-up]]');
  assert.deepEqual(unknown, ['made-up']);
  assert.match(markdown, /Unknown shortcode/);
});

test('every block shortcode has a renderer in sidebar.js', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync('site/js/sidebar.js', 'utf8');
  for (const name of BLOCK_SHORTCODES) assert.ok(src.includes(`'${name}'`), `sidebar.js has no renderer for ${name}`);
});

test('a block shortcode keeps the blank line after it, so a following heading still renders', () => {
  const { markdown } = preprocess('[[map-key]]\n\n### Start here');
  assert.match(markdown, /<\/div>\n\n### Start here/);
});
