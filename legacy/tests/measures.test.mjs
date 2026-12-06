import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHANNELS, MEASURE_KEYS, FRAME_KEYS } from '../site/js/config.js';
import { normalizeView } from '../site/js/state.js';
import { measureFor, kindsFor, orderedCountries, seqBreaks, stanceColor, fmtShort, fmtLong, hasValue, usable, jsd, normFrames } from '../site/js/measures.js';
import { loadData } from './helpers.mjs';

const data = loadData();
const view = (patch = {}) => normalizeView(patch, data.isoList);
const KINDS = ['ok', 'unvalidated', 'suppressed', 'na'];

test('every country, channel and measure gives a known kind', () => {
  for (const measure of MEASURE_KEYS) for (const channel of CHANNELS) for (const c of data.countries) {
    const m = measureFor(data, view({ measure, channel }), c.iso3);
    assert.ok(KINDS.includes(m.kind), `${measure}/${channel}/${c.iso3}: ${m.kind}`);
    if (hasValue(m)) assert.ok(Number.isFinite(m.value));
    if (m.kind === 'na') assert.ok(m.reason && m.reason.length > 5);
  }
});

test('withheld cells show as suppressed, never as a value', () => {
  for (const c of data.countries) for (const ch of CHANNELS) {
    const cell = data.cells[c.iso3][ch];
    if (cell && cell.status === 'suppressed') assert.equal(measureFor(data, view({ channel: ch }), c.iso3).kind, 'suppressed');
  }
});

test('feeds never show salience', () => {
  for (const c of data.countries) assert.notEqual(measureFor(data, view({ measure: 'salience', channel: 'feeds' }), c.iso3).kind, 'ok');
});

test('unknown country is outside the study', () => {
  assert.equal(measureFor(data, view(), 'XXX').kind, 'outside');
});

test('ordering puts values first, highest first', () => {
  const v = view({ measure: 'stance', channel: 'forums' });
  const kinds = kindsFor(data, v);
  const order = orderedCountries(data, v, kinds);
  assert.equal(order.length, data.countries.length);
  const vals = order.map(i => kinds[i]).filter(hasValue).map(m => m.value);
  for (let i = 1; i < vals.length; i++) assert.ok(vals[i - 1] >= vals[i]);
});

test('quantity breaks are increasing and do not depend on the channel', () => {
  for (const measure of ['salience', 'frame', 'gap']) for (const frame of FRAME_KEYS) {
    const br = seqBreaks(data, measure, frame);
    assert.ok(br.length >= 1 && br.length <= 4);
    for (let i = 1; i < br.length; i++) assert.ok(br[i] > br[i - 1]);
    if (measure !== 'frame') break;
  }
});

test('stance colours follow the fixed breaks', () => {
  assert.equal(stanceColor(-0.5), '#B4541A');
  assert.equal(stanceColor(-0.01), '#F2C6A2');
  assert.equal(stanceColor(0), '#BCD2EC');
  assert.equal(stanceColor(0.31), '#2C5FA8');
});

test('formatting uses a true minus sign and units', () => {
  assert.equal(fmtShort(-0.123, 'stance'), '\u221212');
  assert.equal(fmtShort(0.123, 'stance'), '+12');
  assert.equal(fmtShort(0, 'stance'), '0');
  assert.equal(fmtLong(0.2, 'stance'), '+20 pts');
  assert.equal(fmtShort(0.0425, 'salience'), '4.3%');
  assert.equal(fmtShort(0.31, 'frame'), '31%');
  assert.equal(fmtShort(0.0412, 'gap'), '0.041');
});

test('Reddit-only forum cells below the author rule are not usable', () => {
  const country = { coverage: { forums: 'reddit' } };
  const meta = { thresholds: { reddit_min_authors: 50 } };
  assert.equal(usable({ channel: 'forums', status: 'ok', n_authors: 40 }, country, meta), false);
  assert.equal(usable({ channel: 'forums', status: 'ok', n_authors: 60 }, country, meta), true);
  assert.equal(usable({ channel: 'forums', status: 'suppressed', n_authors: 5 }, country, meta), false);
});

test('Jensen-Shannon divergence is 0 for identical profiles and bounded by 1', () => {
  const f = Object.fromEntries(FRAME_KEYS.map((k, i) => [k, i + 1]));
  const g = Object.fromEntries(FRAME_KEYS.map((k, i) => [k, 8 - i]));
  assert.equal(jsd(normFrames(f), normFrames(f)), 0);
  const d = jsd(normFrames(f), normFrames(g));
  assert.ok(d > 0 && d <= 1);
});
