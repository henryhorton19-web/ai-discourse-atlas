// tests/pulse.test.mjs
// Unit tests for the pure Pulse scheduler logic (nextPulse and getPulsePool).

import test from 'node:test';
import assert from 'node:assert/strict';
import { createPulseState, nextPulse, getPulsePool } from '../site/js/pulse.js';

function makeMockPool() {
  const countries = ['JPN', 'DEU', 'FRA', 'USA', 'GBR'];
  const pool = [];
  let idCounter = 1;

  for (const iso3 of countries) {
    // 10 engaged items
    for (let i = 0; i < 10; i++) {
      pool.push({
        id: `eng_${iso3}_${idCounter++}`.padEnd(16, '0'),
        iso3,
        channel: i % 2 === 0 ? 'news' : 'forums',
        sample: 'engaged',
        attention_pct: 80 + i,
        frames: i % 2 === 0 ? ['labour', 'econ'] : ['risk', 'gov']
      });
    }
    // 10 typical items
    for (let i = 0; i < 10; i++) {
      pool.push({
        id: `typ_${iso3}_${idCounter++}`.padEnd(16, '0'),
        iso3,
        channel: i % 2 === 0 ? 'news' : 'forums',
        sample: 'typical',
        attention_pct: 30 + i,
        frames: i % 2 === 0 ? ['useful'] : ['culture']
      });
    }
  }

  return pool;
}

test('round-robin covers all countries before repeating', () => {
  const pool = makeMockPool();
  let state = createPulseState('engaged');

  const pickedCountries = [];
  // 5 countries in pool
  for (let i = 0; i < 5; i++) {
    const { record, nextState } = nextPulse(state, pool);
    assert.ok(record, 'should pick a record');
    pickedCountries.push(record.iso3);
    state = nextState;
  }

  const distinctInFirstRound = new Set(pickedCountries);
  assert.equal(distinctInFirstRound.size, 5, 'all 5 distinct countries must be picked in first round');

  // Next round can repeat
  const { record: round2First, nextState } = nextPulse(state, pool);
  assert.ok(round2First);
  assert.ok(distinctInFirstRound.has(round2First.iso3));
});

test('no record repeats within 30 cards', () => {
  const pool = makeMockPool(); // 100 items total
  let state = createPulseState('engaged');

  const pickedIds = [];
  for (let i = 0; i < 30; i++) {
    const { record, nextState } = nextPulse(state, pool);
    assert.ok(record);
    assert.ok(!pickedIds.includes(record.id), `record ${record.id} repeated within 30 picks (pick ${i})`);
    pickedIds.push(record.id);
    state = nextState;
  }

  assert.equal(pickedIds.length, 30);
  assert.equal(new Set(pickedIds).size, 30, '30 unique records picked');
});

test('"Typical" mode never returns engaged items', () => {
  const pool = makeMockPool();
  let state = createPulseState('typical');

  for (let i = 0; i < 25; i++) {
    const { record, nextState } = nextPulse(state, pool);
    assert.ok(record);
    assert.equal(record.sample, 'typical', 'must only return typical items');
    state = nextState;
  }
});

test('pool respects channel rules', () => {
  const pool = makeMockPool();

  const newsPool = getPulsePool(pool, { channel: 'news', measure: 'stance' });
  assert.ok(newsPool.length > 0);
  assert.ok(newsPool.every(r => r.channel === 'news'));

  const forumPool = getPulsePool(pool, { channel: 'forums', measure: 'stance' });
  assert.ok(forumPool.length > 0);
  assert.ok(forumPool.every(r => r.channel === 'forums'));

  const feedsPool = getPulsePool(pool, { channel: 'feeds', measure: 'stance' });
  assert.ok(feedsPool.length > 0);
  assert.ok(feedsPool.some(r => r.channel === 'news'));
  assert.ok(feedsPool.some(r => r.channel === 'forums'));

  const gapPool = getPulsePool(pool, { channel: 'forums', measure: 'gap' });
  assert.ok(gapPool.length > 0);
  assert.ok(gapPool.some(r => r.channel === 'news'));
  assert.ok(gapPool.some(r => r.channel === 'forums'));
});

test('pool prefers selected frame when measure is frame', () => {
  const pool = makeMockPool();
  const framePool = getPulsePool(pool, { channel: 'news', measure: 'frame', frame: 'labour' });
  assert.ok(framePool.length > 0);
  assert.ok(framePool.every(r => r.frames.includes('labour')));
});

test('pool respects filtered records when Map follows Explore is on', () => {
  const pool = makeMockPool();
  const filtered = [pool[0], pool[1]];
  const view = { explore: { mapFollows: true } };

  const res = getPulsePool(pool, view, filtered);
  assert.deepEqual(res, filtered);
});
