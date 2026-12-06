import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { validateRecords } from '../site/js/schema.js';

const cells = JSON.parse(fs.readFileSync('site/data/cells.json', 'utf8'));
const countries = JSON.parse(fs.readFileSync('site/data/countries.json', 'utf8'));
const meta = JSON.parse(fs.readFileSync('site/data/meta.json', 'utf8'));
const records = JSON.parse(fs.readFileSync('site/data/records.json', 'utf8'));

test('the committed site/data/records.json passes validateRecords', () => {
  const errors = validateRecords(records, cells, countries, meta);
  assert.deepEqual(errors, [], errors.join('\n'));
});

test('a feeds record is rejected for published examples', () => {
  const bad = [{
    id: '1234567890abcdef',
    iso3: 'USA',
    channel: 'feeds',
    venue: 'YouTube',
    venue_type: 'feeds',
    author_type: 'individual',
    date: '2026-09-30',
    language: 'en',
    sample: 'typical',
    title_original: '',
    title_en: 'Title',
    extract_original: '',
    text_en: '[Synthetic] Paraphrase text',
    reviewed: true,
    stance: 'pos',
    stance_agree: true,
    human_coded: false,
    frames: ['econ'],
    actors: ['gov'],
    attention_pct: 50,
    attention_basis: 'score',
    metrics: {},
    url: '',
    thread_id: null
  }];
  const errors = validateRecords(bad, cells, countries, meta);
  assert.ok(errors.some(e => e.includes('channel feeds is rejected for published examples')));
});

test('an individual record with a URL is rejected', () => {
  const bad = [{
    id: '1234567890abcdef',
    iso3: 'USA',
    channel: 'forums',
    venue: 'Reddit',
    venue_type: 'subreddit',
    author_type: 'individual',
    date: '2026-09-30',
    language: 'en',
    sample: 'typical',
    title_original: '',
    title_en: 'Title',
    extract_original: '',
    text_en: '[Synthetic] Paraphrase text',
    reviewed: true,
    stance: 'pos',
    stance_agree: true,
    human_coded: false,
    frames: ['econ'],
    actors: ['gov'],
    attention_pct: 50,
    attention_basis: 'score',
    metrics: {},
    url: 'https://reddit.com/post',
    thread_id: null
  }];
  const errors = validateRecords(bad, cells, countries, meta);
  assert.ok(errors.some(e => e.includes('individual record must not have a url')));
});

test('a 151-character extract is rejected', () => {
  const bad = [{
    id: '1234567890abcdef',
    iso3: 'USA',
    channel: 'news',
    venue: 'NYT',
    venue_type: 'outlet',
    author_type: 'outlet',
    date: '2026-09-30',
    language: 'en',
    sample: 'typical',
    title_original: 'Headline',
    title_en: 'Headline',
    extract_original: '[Synthetic] ' + 'a'.repeat(140), // 152 chars
    text_en: '[Synthetic] Summary',
    reviewed: true,
    stance: 'pos',
    stance_agree: true,
    human_coded: false,
    frames: ['econ'],
    actors: ['gov'],
    attention_pct: 50,
    attention_basis: 'outlets',
    metrics: {},
    url: 'https://example.org/news',
    thread_id: null
  }];
  const errors = validateRecords(bad, cells, countries, meta);
  assert.ok(errors.some(e => e.includes('exceeds 150 chars')));
});

test('a paraphrase containing u/someone is rejected', () => {
  const bad = [{
    id: '1234567890abcdef',
    iso3: 'USA',
    channel: 'forums',
    venue: 'Reddit',
    venue_type: 'subreddit',
    author_type: 'individual',
    date: '2026-09-30',
    language: 'en',
    sample: 'typical',
    title_original: '',
    title_en: 'Title',
    extract_original: '',
    text_en: '[Synthetic] User mentioned u/someone in post',
    reviewed: true,
    stance: 'pos',
    stance_agree: true,
    human_coded: false,
    frames: ['econ'],
    actors: ['gov'],
    attention_pct: 50,
    attention_basis: 'score',
    metrics: {},
    url: '',
    thread_id: null
  }];
  const errors = validateRecords(bad, cells, countries, meta);
  assert.ok(errors.some(e => e.includes('handle-like string')));
});

test('a record in a withheld cell is rejected', () => {
  const bad = [{
    id: '1234567890abcdef',
    iso3: 'CHN',
    channel: 'forums', // CHN:forums is suppressed
    venue: 'Weibo',
    venue_type: 'forum',
    author_type: 'individual',
    date: '2026-09-30',
    language: 'zh',
    sample: 'typical',
    title_original: '',
    title_en: 'Title',
    extract_original: '',
    text_en: '[Synthetic] Paraphrase text',
    reviewed: true,
    stance: 'pos',
    stance_agree: true,
    human_coded: false,
    frames: ['econ'],
    actors: ['gov'],
    attention_pct: 50,
    attention_basis: 'score',
    metrics: {},
    url: '',
    thread_id: null
  }];
  const errors = validateRecords(bad, cells, countries, meta);
  assert.ok(errors.some(e => e.includes('is withheld/suppressed')));
});

test('duplicate record IDs are rejected', () => {
  const bad = [
    {
      id: '1234567890abcdef',
      iso3: 'USA',
      channel: 'forums',
      venue: 'Reddit',
      venue_type: 'subreddit',
      author_type: 'individual',
      date: '2026-09-30',
      language: 'en',
      sample: 'typical',
      title_original: '',
      title_en: 'Title 1',
      extract_original: '',
      text_en: '[Synthetic] Paraphrase text 1',
      reviewed: true,
      stance: 'pos',
      stance_agree: true,
      human_coded: false,
      frames: ['econ'],
      actors: ['gov'],
      attention_pct: 50,
      attention_basis: 'score',
      metrics: {},
      url: '',
      thread_id: null
    },
    {
      id: '1234567890abcdef',
      iso3: 'USA',
      channel: 'forums',
      venue: 'Reddit',
      venue_type: 'subreddit',
      author_type: 'individual',
      date: '2026-09-30',
      language: 'en',
      sample: 'typical',
      title_original: '',
      title_en: 'Title 2',
      extract_original: '',
      text_en: '[Synthetic] Paraphrase text 2',
      reviewed: true,
      stance: 'pos',
      stance_agree: true,
      human_coded: false,
      frames: ['econ'],
      actors: ['gov'],
      attention_pct: 50,
      attention_basis: 'score',
      metrics: {},
      url: '',
      thread_id: null
    }
  ];
  const errors = validateRecords(bad, cells, countries, meta);
  assert.ok(errors.some(e => e.includes('duplicate id 1234567890abcdef')));
});

test('no forbidden scrub tokens in committed records', () => {
  const jsonStr = fs.readFileSync('site/data/records.json', 'utf8');
  for (const token of ['[USER]', '[EMAIL]', '[URL]', '[PHONE]']) {
    assert.ok(!jsonStr.includes(token), `records.json contains scrub token ${token}`);
  }
});
