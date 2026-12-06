import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { applyFilters, facetCounts, sortRecords, summarise } from '../site/js/facets.js';
import { createSearchIndex, searchRecords } from '../site/js/search.js';
import { parseHash, serializeView, normalizeView } from '../site/js/state.js';

const records = JSON.parse(fs.readFileSync('site/data/records.json', 'utf8'));

test('OR within a facet and AND across facets', () => {
  // Country: JPN or USA, Stance: pos
  const filtered = applyFilters(records, {
    country: ['JPN', 'USA'],
    stance: ['pos']
  });

  assert.ok(filtered.length > 0);
  for (const r of filtered) {
    assert.ok(r.iso3 === 'JPN' || r.iso3 === 'USA');
    assert.equal(r.stance, 'pos');
  }
});

test('cross-filter count rule: each facet ignores its own selection', () => {
  const filters = {
    country: ['JPN'],
    source: ['news']
  };

  const counts = facetCounts(records, filters);

  // Country counts should reflect source: news, but NOT be restricted to JPN only!
  assert.ok(Object.keys(counts.country).length > 1, 'country facet counts should include other countries matching source: news');

  // Source counts should reflect country: JPN, but NOT be restricted to news only!
  assert.ok(counts.source.forums > 0, 'source facet counts should include forums for country: JPN');
});

test('has all of vs has any of for frames', () => {
  const sample = [
    { id: '1', frames: ['labour', 'econ'] },
    { id: '2', frames: ['labour'] },
    { id: '3', frames: ['gov'] }
  ];

  const anyMatch = applyFilters(sample, { frame: ['labour', 'econ'] }, [], 'any');
  assert.equal(anyMatch.length, 2); // ids 1 and 2

  const allMatch = applyFilters(sample, { frame: ['labour', 'econ'] }, [], 'all');
  assert.equal(allMatch.length, 1); // id 1 only
});

test('stable multi-level sort', () => {
  const sample = [
    { id: '1', attention_pct: 90, date: '2026-10-01' },
    { id: '2', attention_pct: 95, date: '2026-10-02' },
    { id: '3', attention_pct: 90, date: '2026-10-03' },
    { id: '4', attention_pct: 90, date: '2026-10-01' }
  ];

  // Sort by attention desc, then date desc
  const sorted = sortRecords(sample, ['att:desc', 'date:desc']);
  assert.equal(sorted[0].id, '2'); // 95%
  assert.equal(sorted[1].id, '3'); // 90%, 2026-10-03
  // 1 and 4 have identical attention and date; stability preserves 1 before 4
  assert.equal(sorted[2].id, '1');
  assert.equal(sorted[3].id, '4');
});

test('URL round trip of every Explore parameter', () => {
  const exploreState = {
    q: 'artificial intelligence',
    filters: {
      country: ['JPN', 'KOR'],
      source: ['news'],
      stance: ['pos', 'mixed'],
      frame: ['labour', 'econ']
    },
    matchMode: 'all',
    toggles: {
      has_thread: true,
      translated: true,
      reviewed: true
    },
    conditions: ['att>=80', 'date<=2026-10-02'],
    sorts: ['att:desc', 'date:desc'],
    mode: 'table',
    mapFollows: false
  };

  const view = normalizeView({
    sidebar: true,
    tab: 'explore',
    record: '1234567890abcdef',
    pulse: false,
    pulseMode: 'typical',
    explore: exploreState
  }, ['JPN', 'KOR', 'USA']);

  const serialized = serializeView(view);
  const parsed = parseHash('#' + serialized);
  const back = normalizeView(parsed, ['JPN', 'KOR', 'USA']);

  assert.equal(back.tab, 'explore');
  assert.equal(back.record, '1234567890abcdef');
  assert.equal(back.pulse, false);
  assert.equal(back.pulseMode, 'typical');
  assert.equal(back.explore.q, 'artificial intelligence');
  assert.deepEqual(back.explore.filters.country, ['JPN', 'KOR']);
  assert.deepEqual(back.explore.filters.source, ['news']);
  assert.deepEqual(back.explore.filters.stance, ['pos', 'mixed']);
  assert.deepEqual(back.explore.filters.frame, ['labour', 'econ']);
  assert.equal(back.explore.matchMode, 'all');
  assert.equal(back.explore.toggles.has_thread, true);
  assert.equal(back.explore.toggles.translated, true);
  assert.equal(back.explore.toggles.reviewed, true);
  assert.deepEqual(back.explore.conditions, ['att>=80', 'date<=2026-10-02']);
  assert.deepEqual(back.explore.sorts, ['att:desc', 'date:desc']);
  assert.equal(back.explore.mode, 'table');
  assert.equal(back.explore.mapFollows, false);
});

test('CJK bigram search finds a two-character substring in a Japanese headline', () => {
  const sample = [
    {
      id: 'jp1',
      title_original: '政府がAI基本計画を策定、産学連携の計算基盤整備へ',
      title_en: 'Government unveils AI basic plan and academic compute infrastructure',
      text_en: '',
      venue: 'NHK'
    },
    {
      id: 'us1',
      title_original: 'Federal agency announces safety consortium',
      title_en: 'Federal agency announces safety consortium',
      text_en: '',
      venue: 'The Washington Post'
    }
  ];

  const index = createSearchIndex(sample);

  // Searching for two-character CJK substring "基本" (basic)
  const { results: res1 } = searchRecords(index, '基本');
  assert.ok(res1.length > 0);
  assert.equal(res1[0].id, 'jp1');

  // Searching for two-character CJK substring "計画" (plan)
  const { results: res2 } = searchRecords(index, '計画');
  assert.ok(res2.length > 0);
  assert.equal(res2[0].id, 'jp1');
});

test('performance: 5,000 synthetic items filter, count and sort in under 50 ms in Node', () => {
  const bigList = [];
  const countries = ['JPN', 'USA', 'DEU', 'FRA', 'GBR', 'BRA', 'IND', 'CHN'];
  const stances = ['pos', 'neg', 'mixed', 'none'];
  const channels = ['news', 'forums'];
  const frames = ['econ', 'labour', 'useful', 'risk'];

  for (let i = 0; i < 5000; i++) {
    bigList.push({
      id: `id_${i}`,
      iso3: countries[i % countries.length],
      channel: channels[i % channels.length],
      venue: `Venue ${i % 10}`,
      stance: stances[i % stances.length],
      frames: [frames[i % frames.length]],
      actors: ['gov'],
      attention_pct: (i * 17) % 100,
      date: `2026-09-${28 + (i % 7)}`,
      language: 'en',
      author_type: 'individual',
      sample: i % 2 === 0 ? 'engaged' : 'typical',
      reviewed: true
    });
  }

  const start = performance.now();

  const filters = {
    country: ['JPN', 'USA'],
    stance: ['pos', 'mixed']
  };

  const filtered = applyFilters(bigList, filters);
  const counts = facetCounts(bigList, filters);
  const sorted = sortRecords(filtered, ['att:desc', 'date:desc']);
  const summary = summarise(sorted);

  const duration = performance.now() - start;
  assert.ok(duration < 50, `5,000 items operation took ${duration.toFixed(2)}ms (must be < 50ms)`);
  assert.ok(sorted.length > 0);
  assert.ok(summary.total > 0);
});
