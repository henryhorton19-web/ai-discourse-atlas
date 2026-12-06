// Every shard's top terms in site/data/manifest.json must be free of stopwords and page furniture.
// The list below is written independently of pipeline/stopwords/, so it checks the result, not the code.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const manifest = JSON.parse(fs.readFileSync('site/data/manifest.json', 'utf8'));
const COMMON = {
  en: 'the and for that this with you are not have but was what they from your can will just about there their would been',
  es: 'que los las una por para con del como pero más este esta sus muy',
  pt: 'não com uma para por mas como dos das mais isso',
  fr: 'les des est une pour pas sur que dans qui avec mais sont',
  de: 'der die das und ist für nicht mit sich auch eine von',
  it: 'che per con una non del della sono anche più',
  ru: 'что как для это или его она они так',
  tr: 'bir için ile çok daha olarak',
  id: 'yang dan untuk dengan dari ini itu tidak',
  ar: 'على إلى التي الذي هذا هذه',
};
const STOP = new Set(Object.values(COMMON).flatMap(s => s.split(' ')));
const FURNITURE = new Set(['discussion', 'forum', 'url', 'user', 'subreddit', 'removed', 'artificial', 'intelligence']);
const CJK = /[぀-ヿ㐀-䶿一-鿿가-힯]/;

test('top terms contain no common stopwords', () => {
  const hits = manifest.shards.flatMap(s => s.top_terms.filter(([t]) => STOP.has(t)).map(([t]) => `${s.file}: ${t}`));
  assert.deepEqual(hits, []);
});

test('top terms contain no page furniture or generic AI words', () => {
  const hits = manifest.shards.flatMap(s => s.top_terms.filter(([t]) => FURNITURE.has(t)).map(([t]) => `${s.file}: ${t}`));
  assert.deepEqual(hits, []);
});

test('top terms outside Chinese, Japanese and Korean are longer than 2 characters', () => {
  const hits = manifest.shards.flatMap(s => s.top_terms.filter(([t]) => !CJK.test(t) && [...t].length <= 2).map(([t]) => `${s.file}: ${t}`));
  assert.deepEqual(hits, []);
});

test('most shards still have a full list of terms', () => {
  const full = manifest.shards.filter(s => s.top_terms.length === 25).length;
  assert.ok(full >= manifest.shards.length - 3, `only ${full} of ${manifest.shards.length} shards have 25 terms`);
});
