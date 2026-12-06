#!/usr/bin/env python3
"""Recompute each shard's top terms in site/data/manifest.json, without stopwords.

The toolkit that built the site data (1.7.0) is not in this repository. Its top_terms field
ranks words by document frequency and drops only words found in more than 35% of a shard's
posts, so common words such as "the", "que" and "and" stayed in most lists. This script
rebuilds the field from the post texts that ship in site/data/shards/, with the same counting
rules plus four filters:

  1. Stopwords for English, the country's languages and every language that makes up at least
     1% of the shard's posts (stopwords-iso, MIT licence, vendored in pipeline/stopwords/).
  2. Project words (pipeline/stopwords/project.json): page furniture such as "discussion",
     "forum", "subscribe" and the privacy placeholders ([URL], [USER]); the general words for AI,
     which every post matched by design; and chat filler the stopword lists miss ("lol", "bro",
     colloquial Indonesian and Egyptian Arabic). Work and job words are always kept.
  3. Words of 2 characters or fewer, except in Chinese, Japanese and Korean, where most words
     are 2 characters long.
  4. Chinese and Japanese, written without spaces, are split by script: Japanese keeps runs of
     kanji or katakana and drops hiragana; Chinese is read as character pairs, and a pair with
     a function character (的, 了, 是...) is dropped.

Counting rules kept from the toolkit: a document is one post's text plus its title, NFKC
normalised and lower-cased; a term counts once per post; terms in more than 35% of posts or in
fewer than 2 posts are dropped; the 25 most frequent remain, ties in alphabetical order. With
the filters switched off (--no-filter) this reproduces the toolkit's lists exactly for 68 of
the 74 shards; the 6 that differ are the Chinese, Japanese and Korean ones.

Only the top_terms field changes. Every other byte of manifest.json is kept.

  python3 pipeline/top_terms.py              rewrite site/data/manifest.json
  python3 pipeline/top_terms.py --check      exit 1 if the file is out of date
  python3 pipeline/top_terms.py --show ARG   print the old and new lists for one country
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import unicodedata
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "site" / "data"
WORDS = Path(__file__).resolve().parent / "stopwords"

TOP_N = 25
MAX_DF = 0.35
MIN_DF = 2
LANG_SHARE = 0.01

# Letters plus combining marks, so that Hindi, Bengali, Thai or vowelled Arabic stay whole words.
_MARKS = "".join(chr(c) for c in range(0x300, 0x10000) if unicodedata.category(chr(c)).startswith("M"))
WORD = re.compile(r"(?:[^\W\d_]|[" + re.escape(_MARKS) + r"])+")
HIRA = "぀-ゟ"
KATA = "゠-ヿㇰ-ㇿ"
HAN = "㐀-䶿一-鿿豈-﫿"
HANGUL = "가-힯ᄀ-ᇿ㄰-㆏"
SPLIT = re.compile(f"([{HIRA}]+)|([{KATA}]+)|([{HAN}]+)|([{HANGUL}]+)|([^{HIRA}{KATA}{HAN}{HANGUL}]+)")
HAS_KANA = re.compile(f"[{HIRA}{KATA}]")


def load_lists():
    iso = json.loads((WORDS / "stopwords-iso.json").read_text(encoding="utf-8"))
    project = json.loads((WORDS / "project.json").read_text(encoding="utf-8"))
    drop = {w for words in project["drop"].values() for w in words}
    return iso, drop, set(project["keep"]), set(project["zh_function_chars"])


def tokens(text: str, zh_function: set[str]) -> set[str]:
    """The distinct terms in one document."""
    text = unicodedata.normalize("NFKC", text).lower()
    japanese = bool(HAS_KANA.search(text))
    out: set[str] = set()
    for word in WORD.findall(text):
        for hira, kata, han, hangul, other in SPLIT.findall(word):
            if hira:
                continue
            if kata or hangul:
                if len(kata or hangul) >= 2:
                    out.add(kata or hangul)
            elif han:
                if japanese:
                    if len(han) >= 2:
                        out.add(han)
                else:
                    out.update(han[i:i + 2] for i in range(len(han) - 1)
                               if not (han[i] in zh_function or han[i + 1] in zh_function))
            elif len(other) >= 3:
                out.add(other)
    return out


def raw_tokens(text: str) -> set[str]:
    """The toolkit's own tokenizer, for --no-filter (Latin, Cyrillic, Arabic and similar only)."""
    return set(re.findall(r"[^\W\d_]{3,}", unicodedata.normalize("NFKC", text).lower()))


def shard_languages(posts: list[dict], country_langs: list[str]) -> set[str]:
    counts = Counter(p.get("sl") for p in posts)
    n = max(1, len(posts))
    return {"en", *country_langs, *(l for l, c in counts.items() if l and c / n >= LANG_SHARE)}


def top_terms(posts: list[dict], stop: set[str] | None, keep: set[str], zh_function: set[str]) -> list[list]:
    df: Counter = Counter()
    for p in posts:
        doc = (p.get("x") or "") + " " + (p.get("ti") or "")
        df.update(raw_tokens(doc) if stop is None else tokens(doc, zh_function))
    n = len(posts)
    rows = [(t, c) for t, c in df.items()
            if c >= MIN_DF and c / n <= MAX_DF and (stop is None or t in keep or t not in stop)]
    rows.sort(key=lambda r: (-r[1], r[0]))
    return [[t, c] for t, c in rows[:TOP_N]]


def rebuild(manifest: dict, filtered: bool = True) -> dict[str, list]:
    iso, generic, keep, zh_function = load_lists()
    out = {}
    for meta in manifest["shards"]:
        shard = json.loads((DATA / "shards" / meta["file"]).read_text(encoding="utf-8"))
        posts = [p for t in shard["threads"] for p in t["posts"]]
        if not filtered:
            out[meta["file"]] = top_terms(posts, None, keep, zh_function)
            continue
        langs = shard_languages(posts, manifest["countries"].get(meta["country"], {}).get("languages", []))
        stop = set(generic)
        for lang in langs:
            stop.update(w.lower() for w in iso.get(lang, []))
        out[meta["file"]] = top_terms(posts, stop, keep, zh_function)
    return out


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--check", action="store_true", help="exit 1 if manifest.json is out of date")
    ap.add_argument("--show", metavar="ISO", help="print old and new lists for one country, change nothing")
    ap.add_argument("--no-filter", action="store_true", help="rebuild with the toolkit's rules only (for comparison)")
    args = ap.parse_args(argv)

    path = DATA / "manifest.json"
    text = path.read_text(encoding="utf-8")
    manifest = json.loads(text)
    if json.dumps(manifest, ensure_ascii=False) != text:
        print("manifest.json is not in the expected format; refusing to rewrite it", file=sys.stderr)
        return 2
    new = rebuild(manifest, filtered=not args.no_filter)

    if args.show:
        for meta in manifest["shards"]:
            if meta["country"] == args.show.upper():
                print(f"{meta['file']}\n  before: {', '.join(t for t, _ in meta['top_terms'][:12])}\n  after:  {', '.join(t for t, _ in new[meta['file']][:12])}")
        return 0
    if args.no_filter:
        same = sum(new[m["file"]] == m["top_terms"] for m in manifest["shards"])
        print(f"toolkit rules reproduce {same} of {len(manifest['shards'])} shards")
        return 0

    stale = [m["file"] for m in manifest["shards"] if m["top_terms"] != new[m["file"]]]
    if args.check:
        if stale:
            print(f"top_terms out of date in {len(stale)} shards; run python3 pipeline/top_terms.py", file=sys.stderr)
            return 1
        print("top_terms up to date")
        return 0
    for meta in manifest["shards"]:
        meta["top_terms"] = new[meta["file"]]
    path.write_text(json.dumps(manifest, ensure_ascii=False), encoding="utf-8")
    print(f"rewrote top_terms for {len(stale)} of {len(manifest['shards'])} shards")
    return 0


if __name__ == "__main__":
    sys.exit(main())
