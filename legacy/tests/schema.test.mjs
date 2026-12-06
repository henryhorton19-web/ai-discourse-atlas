import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateBundle } from '../site/js/schema.js';
import { loadBundleFromDisk, clone } from './helpers.mjs';

const base = loadBundleFromDisk();

test('the committed site/data passes the contract', () => {
  assert.deepEqual(validateBundle(base), []);
});

test('a withheld cell that still carries values is rejected', () => {
  const b = clone(base);
  const cell = b.cells.find(c => c.status === 'suppressed');
  cell.stance = { neg: 0.3, mixed: 0.3, pos: 0.4, not_eval: 0.2, net: 0.1, ci: [0, 0.2] };
  assert.ok(validateBundle(b).some(e => e.includes('suppressed cells must have "stance": null')));
});

test('a cell with too few authors must be withheld', () => {
  const b = clone(base);
  const cell = b.cells.find(c => c.status === 'ok');
  cell.n_authors = 3;
  assert.ok(validateBundle(b).some(e => e.includes('must be "suppressed"')));
});

test('status must follow the validation threshold', () => {
  const b = clone(base);
  const cell = b.cells.find(c => c.status === 'ok');
  cell.validation.macro_f1 = 0.4;
  assert.ok(validateBundle(b).some(e => e.includes('status "ok" needs macro_f1')));
});

test('feeds cannot have salience', () => {
  const b = clone(base);
  const cell = b.cells.find(c => c.channel === 'feeds' && c.status !== 'suppressed');
  cell.salience = { share: 0.01, numerator: 1, denominator: 100, unit: 'posts' };
  assert.ok(validateBundle(b).some(e => e.includes('feeds have no denominator')));
});

test('a covered channel without a cell is reported', () => {
  const b = clone(base);
  const i = b.cells.findIndex(c => c.iso3 === 'JPN' && c.channel === 'news');
  b.cells.splice(i, 1);
  assert.ok(validateBundle(b).some(e => e.includes('JPN/news is covered')));
});

test('a finding view must set something', () => {
  const b = clone(base);
  b.findings[0].views.push({ label: 'Broken', view: 'nothing=here' });
  assert.ok(validateBundle(b).some(e => e.includes('sets nothing')));
});
