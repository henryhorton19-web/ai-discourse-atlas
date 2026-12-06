// scripts/make-synthetic.mjs
// Writes SYNTHETIC analysis outputs to pipeline/example-input/ in exactly the format the real analysis
// must produce (see pipeline/README.md). Then run the exporter to turn them into site/data:
//
//   node scripts/make-synthetic.mjs
//   python3 pipeline/export_site_data.py --input pipeline/example-input --output site/data --synthetic
//
// (`npm run synthetic` does both.) Deterministic: the same seed gives the same numbers.
// Never use these numbers for anything but layout checks.

import fs from 'node:fs';
import path from 'node:path';
import { FRAME_KEYS, ACTOR_KEYS } from '../site/js/config.js';
import { jsd, normFrames } from '../site/js/measures.js';

const OUT = path.resolve('pipeline/example-input');
fs.mkdirSync(OUT, { recursive: true });

const COUNTRIES = [
  ['ARG', 'Argentina', 'UMC'], ['AUS', 'Australia', 'HIC'], ['BRA', 'Brazil', 'UMC'], ['CAN', 'Canada', 'HIC'],
  ['CHN', 'China', 'UMC'], ['DEU', 'Germany', 'HIC'], ['EGY', 'Egypt', 'LMC'], ['ETH', 'Ethiopia', 'LIC'],
  ['FRA', 'France', 'HIC'], ['GBR', 'United Kingdom', 'HIC'], ['IDN', 'Indonesia', 'UMC'], ['IND', 'India', 'LMC'],
  ['ITA', 'Italy', 'HIC'], ['JPN', 'Japan', 'HIC'], ['KOR', 'South Korea', 'HIC'], ['MEX', 'Mexico', 'UMC'],
  ['NGA', 'Nigeria', 'LMC'], ['PAK', 'Pakistan', 'LMC'], ['RUS', 'Russia', 'HIC'], ['SAU', 'Saudi Arabia', 'HIC'],
  ['TUR', 'Turkey', 'UMC'], ['UGA', 'Uganda', 'LIC'], ['USA', 'United States', 'HIC'], ['VNM', 'Vietnam', 'UMC'],
  ['ZAF', 'South Africa', 'UMC']
];
const NEWS_NONE = new Set(['EGY', 'ETH', 'NGA', 'PAK', 'UGA', 'VNM']);
const FORUM_NATIONAL = new Set(['JPN', 'KOR', 'TUR', 'NGA']);
const UNVALIDATED = new Set(['ETH:feeds', 'UGA:feeds', 'NGA:forums', 'VNM:forums', 'EGY:forums', 'PAK:feeds']);
const SUPPRESSED = new Set(['ETH:forums', 'UGA:forums', 'CHN:forums']);
const NOTES = {
  CHN: 'Domestic platforms without open research access are excluded, and YouTube and Reddit are blocked in the mainland, so China-attributed feed and forum content mostly reflects state media and diaspora accounts.',
  RUS: 'Eight sanctioned state outlets are held out of the news frame, so news coverage is partial.',
  JPN: 'National forum venues: Yahoo! Chiebukuro and Yahoo! News Japan comments, alongside Reddit.',
  KOR: 'National forum venues: Naver and Daum news comments, alongside Reddit.',
  TUR: 'National forum venue: Ek\u015fi S\u00f6zl\u00fck, alongside Reddit.',
  NGA: 'National forum venue: Nairaland, alongside Reddit.'
};

function hash(s) { let h = 2166136261; for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r4 = v => Math.round(v * 10000) / 10000;
const INC_BASE = { HIC: -0.06, UMC: 0.12, LMC: 0.2, LIC: 0.24 };
const CH_OFF = { news: 0.06, feeds: 0.03, forums: -0.07 };
const FRAME_TILT = { news: { econ: 0.16, gov: 0.12, geo: 0.12 }, feeds: { useful: 0.12, labour: 0.10, culture: 0.06 }, forums: { labour: 0.14, risk: 0.08, useful: 0.06 } };

const countriesRows = [], cellRows = [], gapRows = [], benchRows = [];
const framesFor = {};

for (const [iso, name, income] of COUNTRIES) {
  const r = rng(hash(iso + '-w40'));
  const base = INC_BASE[income] + (r() - 0.5) * 0.26;
  const cov = {
    news: NEWS_NONE.has(iso) ? '' : (iso === 'RUS' ? 'partial' : 'full'),
    feeds: iso === 'RUS' ? '' : (iso === 'CHN' ? 'partial' : 'full'),
    forums: iso === 'CHN' ? 'partial' : (FORUM_NATIONAL.has(iso) ? 'national' : 'reddit')
  };
  countriesRows.push({ iso3: iso, name, income, coverage_news: cov.news, coverage_feeds: cov.feeds, coverage_forums: cov.forums, notes: NOTES[iso] || '' });
  for (const ch of ['news', 'feeds', 'forums']) {
    if (!cov[ch]) continue;
    const key = `${iso}:${ch}`;
    let authors = ch === 'news' ? Math.round(40 + r() * 180) : ch === 'feeds' ? Math.round(300 + r() * 2200)
      : (cov.forums === 'national' ? Math.round(2500 + r() * 7000) : Math.round(30 + r() * 2400));
    if (SUPPRESSED.has(key)) authors = 3 + Math.floor(r() * 6);
    const records = Math.round(authors * (ch === 'news' ? 1.6 : 1.8 + r() * 2.2));
    const net0 = clamp(base + CH_OFF[ch] + (r() - 0.5) * 0.18, -0.7, 0.7);
    const mixed = 0.14 + r() * 0.16, e = 1 - mixed;
    const pos = e * (0.5 + net0 / 2), neg = e * (0.5 - net0 / 2), net = pos - neg;
    const half = Math.min(0.25, 1.1 / Math.sqrt(Math.max(authors, 4)));
    const unval = UNVALIDATED.has(key);
    const row = {
      iso3: iso, channel: ch, n_records: records, n_authors: authors,
      macro_f1: r4(unval ? 0.52 + r() * 0.12 : 0.74 + r() * 0.16), n_coded: 150, alpha: r4(0.68 + r() * 0.2),
      stance_neg: r4(neg), stance_mixed: r4(mixed), stance_pos: r4(pos), stance_not_eval: r4(0.18 + r() * 0.2),
      stance_ci_lo: r4(net - half), stance_ci_hi: r4(net + half),
      salience_numerator: '', salience_denominator: ''
    };
    const frames = {};
    for (const k of FRAME_KEYS) {
      const share = clamp(0.08 + r() * 0.26 + ((FRAME_TILT[ch] || {})[k] || 0), 0.02, 0.78);
      const fh = Math.min(0.2, 0.9 / Math.sqrt(Math.max(authors, 4)));
      frames[k] = share;
      row[`frame_${k}`] = r4(share);
      row[`frame_${k}_lo`] = r4(clamp(share - fh, 0, 1));
      row[`frame_${k}_hi`] = r4(clamp(share + fh, 0, 1));
    }
    framesFor[key] = frames;
    const aw = ACTOR_KEYS.map(k => 0.2 + r() + (ch === 'news' && k === 'gov' ? 0.6 : 0) + (ch !== 'news' && k === 'bigtech' ? 0.5 : 0));
    const as = aw.reduce((a, b) => a + b, 0);
    ACTOR_KEYS.forEach((k, i) => { row[`actor_${k}`] = r4(aw[i] / as); });
    if (ch === 'news') {
      const den = Math.round(900 + r() * 3300), share = (income === 'HIC' || iso === 'CHN' ? 0.042 : 0.03) + r() * 0.028;
      row.salience_numerator = Math.round(share * den); row.salience_denominator = den;
    }
    if (ch === 'forums') {
      const den = cov.forums === 'national' ? Math.round(60000 + r() * 140000) : Math.round(4000 + r() * 60000), share = 0.005 + r() * 0.02;
      row.salience_numerator = Math.round(share * den); row.salience_denominator = den;
    }
    cellRows.push(row);
  }
  for (const pub of ['feeds', 'forums']) {
    const a = framesFor[`${iso}:news`], b = framesFor[`${iso}:${pub}`];
    if (!a || !b) continue;
    const v = jsd(normFrames(a), normFrames(b));
    gapRows.push({ iso3: iso, public: pub, jsd: r4(v), ci_lo: r4(Math.max(0, v * 0.82 - 0.004)), ci_hi: r4(v * 1.18 + 0.004) });
  }
}

// Placeholder survey benchmark: ranks derived from the synthetic stance plus noise.
const scores = COUNTRIES.map(([iso]) => {
  const rows = cellRows.filter(c => c.iso3 === iso && !SUPPRESSED.has(`${iso}:${c.channel}`));
  const mean = rows.reduce((a, c) => a + (c.stance_pos - c.stance_neg), 0) / rows.length;
  return { iso, v: mean + (rng(hash(iso + '-survey'))() - 0.5) * 0.22 };
}).sort((a, b) => b.v - a.v);
scores.forEach((s, i) => benchRows.push({ iso3: s.iso, source: 'Placeholder survey', year: 2025, metric: 'optimism index (synthetic)', value: r4(50 + s.v * 60), rank: i + 1, n_countries: scores.length }));

function writeCsv(file, rows) {
  if (!rows || rows.length === 0) return;
  const cols = Object.keys(rows[0]);
  const escCell = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  fs.writeFileSync(path.join(OUT, file), [cols.join(','), ...rows.map(r => cols.map(c => escCell(r[c])).join(','))].join('\n') + '\n');
}
writeCsv('countries.csv', countriesRows);
writeCsv('cells.csv', cellRows);
writeCsv('gaps.csv', gapRows);
writeCsv('benchmarks.csv', benchRows);

// Generate synthetic records and replies
const LANGS = {
  ARG: 'es', AUS: 'en', BRA: 'pt', CAN: 'en', CHN: 'zh', DEU: 'de', EGY: 'ar', ETH: 'am',
  FRA: 'fr', GBR: 'en', IDN: 'id', IND: 'hi', ITA: 'it', JPN: 'ja', KOR: 'ko', MEX: 'es',
  NGA: 'en', PAK: 'ur', RUS: 'ru', SAU: 'ar', TUR: 'tr', UGA: 'en', USA: 'en', VNM: 'vi',
  ZAF: 'en'
};
const NEWS_VENUES = {
  ARG: 'Clarín', AUS: 'Sydney Morning Herald', BRA: 'Folha de S.Paulo', CAN: 'Globe and Mail',
  CHN: 'Xinhua', DEU: 'Der Spiegel', EGY: 'Al-Ahram', ETH: 'Ethiopian Herald',
  FRA: 'Le Monde', GBR: 'The Guardian', IDN: 'Kompas', IND: 'The Hindu',
  ITA: 'Corriere della Sera', JPN: 'NHK', KOR: 'Yonhap', MEX: 'El Universal',
  NGA: 'Daily Trust', PAK: 'Dawn', RUS: 'Kommersant', SAU: 'Arab News',
  TUR: 'Hürriyet', UGA: 'New Vision', USA: 'The Washington Post', VNM: 'VnExpress',
  ZAF: 'Mail & Guardian'
};
const FORUM_VENUES = {
  JPN: ['Yahoo! Chiebukuro', 'Yahoo! News Japan comments'],
  KOR: ['Naver Cafe', 'Daum Cafe'],
  TUR: ['Ekşi Sözlük', 'r/turkey'],
  NGA: ['Nairaland', 'r/nigeria']
};
const DATES = ['2026-09-28', '2026-09-29', '2026-09-30', '2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04'];

const PARAPHRASES = {
  labour: {
    pos: '[Synthetic] A professional discusses how generative tools saved several hours weekly on routine drafting and created new software product roles.',
    neg: '[Synthetic] A worker questions whether junior administrative roles will be phased out within five years as enterprise automation expands.',
    mixed: '[Synthetic] A specialist notes that workplace automation speeds preliminary tasks while colleagues spend significant time verifying results.',
    none: '[Synthetic] A discussion outlines team reskilling initiatives across departmental offices without expressing a stance on automation.'
  },
  econ: {
    pos: '[Synthetic] Commentators highlight increased venture capital investment and infrastructure projects targeting regional technology hubs.',
    neg: '[Synthetic] Analysts warn that capital expenditure on server clusters is outrunning commercial returns for early enterprise adopters.',
    mixed: '[Synthetic] Observers argue computing investments will boost productivity in select sectors while causing market concentration.',
    none: '[Synthetic] A factual market overview lists quarterly hardware revenue figures for multinational supplier groups.'
  },
  useful: {
    pos: '[Synthetic] Students describe using assistive tools for weekly study schedules and translation across multiple regional languages.',
    neg: '[Synthetic] A community member remarks that consumer voice assistants frequently hallucinate basic scheduling details.',
    mixed: '[Synthetic] Users report summarisation features work reliably for simple notes but struggle with technical documentation.',
    none: '[Synthetic] An informational guide compares user interface settings across contemporary web assistants.'
  },
  risk: {
    pos: '[Synthetic] Engineers share defensive protocols for watermarking synthetic media and preventing automated credential misuse.',
    neg: '[Synthetic] Participants raise concerns regarding deceptive synthetic audio deployed in financial impersonation scams.',
    mixed: '[Synthetic] Researchers evaluate automated moderation filters, observing lower error rates alongside occasional false positives.',
    none: '[Synthetic] A technical overview documents benchmark test suites for vulnerability scanning.'
  },
  gov: {
    pos: '[Synthetic] Legal experts praise regional regulatory sandboxes that allow startups to test compliance before wide release.',
    neg: '[Synthetic] Commentators express scepticism that national oversight bodies have the resources to audit frontier models.',
    mixed: '[Synthetic] Policy researchers review cross-border reporting guidelines, noting clearer standards alongside administrative overhead.',
    none: '[Synthetic] An administrative notice announces parliamentary consultation hearings on algorithmic transparency.'
  },
  geo: {
    pos: '[Synthetic] A policy commentator argues domestic data centre expansion strengthens national sovereignty and technological autonomy.',
    neg: '[Synthetic] An observer cautions that dependence on foreign semiconductor supplies leaves domestic industries vulnerable.',
    mixed: '[Synthetic] Commentators balance the benefits of domestic model hosting against the immense energy requirements involved.',
    none: '[Synthetic] A diplomatic brief records bilateral research agreements between partnering universities.'
  },
  culture: {
    pos: '[Synthetic] Creators describe how image synthesis software assisted with concept art exploration for independent video productions.',
    neg: '[Synthetic] Illustrators voice frustration that scrapers ingest copyrighted visual portfolios without artist consent.',
    mixed: '[Synthetic] Writers acknowledge experimental interactive narratives while questioning whether literary quality can be sustained.',
    none: '[Synthetic] A catalogue entry describes contemporary digital artwork produced using algorithmic filters.'
  },
  ethics: {
    pos: '[Synthetic] Academics highlight open source validation benchmarks that enable civil society scrutiny of deployed models.',
    neg: '[Synthetic] Advocates argue biometric surveillance tools disproportionately impact marginalised neighbourhood communities.',
    mixed: '[Synthetic] Ethicists consider corporate transparency reports, welcoming public disclosures while noting gaps in training logs.',
    none: '[Synthetic] A conference proceedings index lists panel topics on fairness metrics in machine learning.'
  }
};

const NEWS_TITLES = {
  JPN: [
    ['[Synthetic] 政府がAI基本計画を策定、産学連携の計算基盤整備へ', '[Synthetic] Government unveils AI basic plan and academic compute infrastructure'],
    ['[Synthetic] 国内製造業での自動化導入が加速、人手不足の緩和に期待', '[Synthetic] Domestic manufacturing accelerates automation to address labour shortages'],
    ['[Synthetic] 生成ツールの著作権ガイドライン公表、クリエイター団体は慎重な姿勢', '[Synthetic] Copyright guidelines for generative tools published as artist groups urge caution'],
    ['[Synthetic] 地方自治体が窓口業務にAI窓口システムを試験導入', '[Synthetic] Municipal authorities pilot automated assistance for citizen services'],
    ['[Synthetic] 国内データセンター投資が拡大、電力供給の確保が課題に', '[Synthetic] Domestic data centre investments expand as power demand rises']
  ],
  USA: [
    ['[Synthetic] Federal agency announces safety consortium for frontier AI developers', '[Synthetic] Federal agency announces safety consortium for frontier AI developers'],
    ['[Synthetic] Silicon Valley startups compete for enterprise productivity contracts', '[Synthetic] Silicon Valley startups compete for enterprise productivity contracts'],
    ['[Synthetic] Medical centres pilot diagnostic screening algorithms in clinical trials', '[Synthetic] Medical centres pilot diagnostic screening algorithms in clinical trials'],
    ['[Synthetic] Semiconductor subsidies boost domestic fabrication plants in three states', '[Synthetic] Semiconductor subsidies boost domestic fabrication plants in three states'],
    ['[Synthetic] Senate committee examines automated hiring algorithms and bias auditing', '[Synthetic] Senate committee examines automated hiring algorithms and bias auditing']
  ]
};

const NEWS_EXTRACTS = [
  '[Synthetic] National authorities opened a consultation window regarding algorithmic accountability standards for essential public services.',
  '[Synthetic] Enterprise survey indicates gradual workflow adoption across regional software companies, with mixed commercial returns.',
  '[Synthetic] Academic consortium releases open evaluation benchmarks designed to measure factual accuracy in multilingual tools.',
  '[Synthetic] Industry summit delegates discussed energy infrastructure demands associated with modern computing facilities.',
  '[Synthetic] Regional court hears test case concerning scraping practices and intellectual property rights in digital datasets.'
];

const recordRows = [];
const replyRows = [];

for (const [iso] of COUNTRIES) {
  const r = rng(hash(iso + '-records'));
  const lang = LANGS[iso] || 'en';

  for (const ch of ['news', 'forums']) {
    const key = `${iso}:${ch}`;
    if (SUPPRESSED.has(key)) continue;
    // Coverage check:
    const cRow = countriesRows.find(c => c.iso3 === iso);
    if (!cRow || !cRow[`coverage_${ch}`]) continue;

    const venues = ch === 'news' ? [NEWS_VENUES[iso] || 'National Press']
      : (FORUM_VENUES[iso] || (cRow.coverage_forums === 'national' ? ['National Forum', 'Reddit'] : [`r/${iso.toLowerCase()}`, 'r/technology']));

    for (const sample of ['engaged', 'typical']) {
      const count = 5; // 5 engaged, 5 typical per cell = 10 items
      for (let i = 0; i < count; i++) {
        const idSeed = `${iso}-${ch}-${sample}-${i}`;
        const h1 = hash(idSeed).toString(16).padStart(8, '0');
        const h2 = hash(idSeed + '-salt').toString(16).padStart(8, '0');
        const recId = (h1 + h2).toLowerCase();

        const frame = FRAME_KEYS[Math.floor(r() * FRAME_KEYS.length)];
        const stanceKeys = ['pos', 'neg', 'mixed', 'none'];
        const stance = stanceKeys[Math.floor(r() * stanceKeys.length)];
        const actor = ACTOR_KEYS[Math.floor(r() * ACTOR_KEYS.length)];
        const date = DATES[(i + Math.floor(r() * 3)) % DATES.length];
        const venue = venues[i % venues.length];
        const venueType = ch === 'news' ? 'outlet' : (venue.startsWith('r/') ? 'subreddit' : 'forum');
        const authorType = ch === 'news' ? 'outlet' : 'individual';

        const attPct = sample === 'engaged' ? r4(80 + r() * 19.9) : r4(5 + r() * 70);
        const threadId = ch === 'forums' && sample === 'engaged' ? `th-${recId.slice(0, 8)}` : '';

        let titleOrig = '';
        let titleEn = '';
        let extractOrig = '';
        let textEn = '';
        let url = '';

        if (ch === 'news') {
          const titles = NEWS_TITLES[iso] || [
            [`[Synthetic] National technology briefing outlines ${frame} framework for domestic artificial intelligence`, `[Synthetic] National technology briefing outlines ${frame} framework for domestic artificial intelligence`],
            [`[Synthetic] Industry analysis explores enterprise adoption and productivity metrics across regional hubs`, `[Synthetic] Industry analysis explores enterprise adoption and productivity metrics across regional hubs`],
            [`[Synthetic] Ministerial conference discusses international standards and cross-border research cooperation`, `[Synthetic] Ministerial conference discusses international standards and cross-border research cooperation`],
            [`[Synthetic] Regional universities launch joint computational research laboratory with industry partners`, `[Synthetic] Regional universities launch joint computational research laboratory with industry partners`],
            [`[Synthetic] Consumer survey records changing attitudes towards algorithmic decision systems in workplace`, `[Synthetic] Consumer survey records changing attitudes towards algorithmic decision systems in workplace`]
          ];
          const tPair = titles[i % titles.length];
          titleOrig = tPair[0];
          titleEn = tPair[1];
          extractOrig = NEWS_EXTRACTS[i % NEWS_EXTRACTS.length];
          textEn = `[Synthetic] Summary of reporting by ${venue} regarding national technology initiatives.`;
          url = `https://example.org/synthetic/${recId}`;
        } else {
          titleEn = `[Synthetic] Community discussion on ${frame} in everyday workflows`;
          textEn = (PARAPHRASES[frame] && PARAPHRASES[frame][stance]) || PARAPHRASES.useful.pos;
        }

        const m1Name = ch === 'news' ? 'outlets' : 'score';
        const m1Val = ch === 'news' ? Math.round(3 + r() * 20) : Math.round(50 + r() * 2500);
        const m2Name = ch === 'news' ? 'reach_tier' : 'replies';
        const m2Val = ch === 'news' ? (r() > 0.5 ? 1 : 2) : Math.round(5 + r() * 120);

        recordRows.push({
          id: recId,
          iso3: iso,
          channel: ch,
          venue,
          venue_type: venueType,
          author_type: authorType,
          date,
          language: lang,
          sample,
          title_original: titleOrig,
          title_en: titleEn,
          extract_original: extractOrig,
          text_en: textEn,
          reviewed: 'yes',
          stance,
          stance_agree: r() > 0.2 ? 'true' : 'false',
          human_coded: r() > 0.7 ? 'true' : 'false',
          frames: `${frame}|${FRAME_KEYS[(FRAME_KEYS.indexOf(frame) + 1) % FRAME_KEYS.length]}`,
          actors: actor,
          attention_pct: attPct,
          attention_basis: ch === 'news' ? 'outlets' : 'score',
          metric1_name: m1Name,
          metric1_value: m1Val,
          metric2_name: m2Name,
          metric2_value: m2Val,
          url,
          thread_id: threadId
        });

        if (threadId) {
          const numReplies = Math.min(3, 1 + Math.floor(r() * 3));
          for (let rank = 1; rank <= numReplies; rank++) {
            const repStance = stanceKeys[Math.floor(r() * stanceKeys.length)];
            replyRows.push({
              thread_id: threadId,
              rank,
              text_en: `[Synthetic] Reply ${rank} offers a perspective on workplace tools and verification requirements.`,
              stance: repStance,
              attention_pct: r4(Math.max(10, attPct - rank * 12 + r() * 5)),
              reviewed: 'yes'
            });
          }
        }
      }
    }
  }
}

// Add one test withdrawn record to records.csv and withdrawn.csv
const dummyWithdrawnId = 'deadbeef00000001';
recordRows.push({
  id: dummyWithdrawnId,
  iso3: 'USA',
  channel: 'news',
  venue: 'Withdrawn Test Outlet',
  venue_type: 'outlet',
  author_type: 'outlet',
  date: '2026-09-29',
  language: 'en',
  sample: 'typical',
  title_original: '[Synthetic] Test story to be withdrawn upon export',
  title_en: '[Synthetic] Test story to be withdrawn upon export',
  extract_original: '[Synthetic] Short extract for removal verification test.',
  text_en: '[Synthetic] Summary for removal test.',
  reviewed: 'yes',
  stance: 'mixed',
  stance_agree: 'true',
  human_coded: 'false',
  frames: 'econ|risk',
  actors: 'gov',
  attention_pct: 50.0,
  attention_basis: 'outlets',
  metric1_name: 'outlets',
  metric1_value: 5,
  metric2_name: 'reach_tier',
  metric2_value: 2,
  url: `https://example.org/synthetic/${dummyWithdrawnId}`,
  thread_id: ''
});

writeCsv('records.csv', recordRows);
writeCsv('replies.csv', replyRows);

const withdrawnRows = [{ id: dummyWithdrawnId }];
writeCsv('withdrawn.csv', withdrawnRows);

fs.writeFileSync(path.join(OUT, 'meta.json'), JSON.stringify({
  week: '2026-W40',
  window: { start: '2026-09-28T00:00:00Z', end: '2026-10-05T00:00:00Z' },
  runs: { news: 'aiframe-synthetic', feeds: 'feedharvest-synthetic', forums: 'forumharvest-synthetic' },
  config_hashes: { queries: 'synthetic', codebook: 'synthetic' },
  codebook_version: '0.1-draft',
  models: [{ role: 'coder_a', name: 'to be recorded' }, { role: 'coder_b', name: 'to be recorded' }],
  examples: { k_engaged: 20, k_typical: 20, extract_max: 150, publish_feeds_examples: false }
}, null, 2) + '\n');

fs.writeFileSync(path.join(OUT, 'findings.json'), JSON.stringify([
  { id: 'H1', title: 'Middle-income optimism', hypothesis: 'Online stance towards AI is more positive in upper-middle and lower-middle income countries than in high-income countries.', test: 'Supported if the middle-income median exceeds the high-income median in at least two channels, with non-overlapping bootstrap intervals.', verdict: 'pending', summary: '', evidence: '', views: [{ label: 'Feeds', view: 'm=stance&ch=feeds' }, { label: 'Forums', view: 'm=stance&ch=forums' }] },
  { id: 'H2', title: 'Different frames', hypothesis: 'News leans on economic, governance and competition frames; public discussion leans on jobs, usefulness and risk.', test: 'Supported if frame shares differ in the predicted direction in most triangulated countries.', verdict: 'pending', summary: '', evidence: '', views: [{ label: 'Economic frame in news', view: 'm=frame&f=econ&ch=news' }, { label: 'Jobs frame in forums', view: 'm=frame&f=labour&ch=forums' }] },
  { id: 'H3', title: 'Industrial-priority gap', hypothesis: 'The media and public gap is larger where AI is framed as a national industrial priority.', test: 'Supported if gap ranks correlate with an index of national AI strategy prominence.', verdict: 'pending', summary: '', evidence: '', views: [{ label: 'Gap with forums', view: 'm=gap&ch=forums' }, { label: 'Gap with feeds', view: 'm=gap&ch=feeds' }] },
  { id: 'H4', title: 'Real or platform effect', hypothesis: 'Country differences shrink, but do not disappear, once channel and author type are held constant.', test: 'If differences vanish within channels, the cross-national pattern is a platform effect.', verdict: 'pending', summary: '', evidence: '', views: [{ label: 'Channel glyphs', view: 'm=stance&g=1' }] }
], null, 2) + '\n');

fs.writeFileSync(path.join(OUT, 'stories.json'), JSON.stringify({
  JPN: [{ date: '2026-09-30', summary: 'Placeholder: replace with a one-line paraphrase of the week\u2019s main AI story in Japan.', outlet: 'placeholder' }],
  BRA: [{ date: '2026-10-02', summary: 'Placeholder: replace with a one-line paraphrase of the week\u2019s main AI story in Brazil.', outlet: 'placeholder' }]
}, null, 2) + '\n');

console.log(`Wrote synthetic inputs to ${path.relative(process.cwd(), OUT)}: ${countriesRows.length} countries, ${cellRows.length} cells, ${gapRows.length} gaps, ${recordRows.length} records.`);

