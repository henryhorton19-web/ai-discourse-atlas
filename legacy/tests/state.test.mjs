import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHash, serializeView, normalizeView, parseViewString } from '../site/js/state.js';
import { DEFAULT_VIEW } from '../site/js/config.js';

const ISOS = ['JPN', 'BRA'];

test('round trip: serialize then parse gives the same view', () => {
  const view = normalizeView({ measure: 'frame', channel: 'feeds', frame: 'risk', country: 'JPN', sidebar: true, tab: 'method', glyphs: true, values: false, table: true }, ISOS);
  const back = normalizeView(parseHash('#' + serializeView(view)), ISOS);
  assert.deepEqual(back, view);
});

test('defaults fill anything missing', () => {
  assert.deepEqual(normalizeView({}, ISOS), DEFAULT_VIEW);
});

test('invalid values fall back safely', () => {
  const v = normalizeView({ measure: 'nope', channel: 'tv', frame: 'x', country: 'ZZZ', tab: 'secret' }, ISOS);
  assert.equal(v.measure, 'stance');
  assert.equal(v.channel, 'forums');
  assert.equal(v.frame, 'labour');
  assert.equal(v.country, null);
  assert.equal(v.tab, 'overview');
});

test('the gap measure never uses News as the public channel', () => {
  assert.equal(normalizeView({ measure: 'gap', channel: 'news' }, ISOS).channel, 'forums');
});

test('tab in the hash opens the sidebar', () => {
  assert.deepEqual(parseHash('#tab=data'), { sidebar: true, tab: 'data' });
});

test('view strings for Show-on-map buttons never touch the sidebar', () => {
  assert.deepEqual(parseViewString('m=gap&ch=feeds&tab=about'), { measure: 'gap', channel: 'feeds' });
});
