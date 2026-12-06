#!/usr/bin/env python3
"""Turn the analysis outputs into the JSON files the website reads.

Usage:
    python3 pipeline/export_site_data.py --input <folder> --output site/data [--synthetic]

The input folder must contain (formats in pipeline/README.md and docs/DATA_CONTRACT.md):
    countries.csv   one row per study country
    cells.csv       one row per country and channel that the channel covers
    gaps.csv        one row per country and public channel (feeds, forums) where News also exists
    benchmarks.csv  survey ranks (may have only a header row)
    meta.json       run ids, window, config hashes, codebook version, models (thresholds optional)
    findings.json   optional; hypothesis cards, copied as-is (an empty list if missing)
    stories.json    optional; the week's AI stories per country
    downloads/      optional; extra files to publish, described in downloads/downloads.json

This script owns the status rules, so the site never has to guess:
    suppressed   fewer than thresholds.min_authors distinct authors -> every value is null
    ok           macro_f1 >= thresholds.macro_f1 and n_coded >= thresholds.min_coded
    unvalidated  anything else

Only the Python standard library is used. Exit code 1 means the input is wrong; read the messages.
"""

import argparse
import csv
import datetime as dt
import json
import re
import shutil
import sys
from pathlib import Path

CHANNELS = ["news", "feeds", "forums"]
PUBLIC = ["feeds", "forums"]
FRAMES = ["econ", "labour", "useful", "risk", "gov", "geo", "culture", "ethics"]
ACTORS = ["gov", "bigtech", "domestic", "foreign", "users", "none"]
COVERAGE = {"news": {"full", "partial"}, "feeds": {"full", "partial"}, "forums": {"national", "reddit", "partial"}}
INCOME = {"HIC", "UMC", "LMC", "LIC"}
DEFAULT_THRESHOLDS = {"min_authors": 10, "reddit_min_authors": 50, "macro_f1": 0.70, "min_coded": 100}
DEFAULT_EXAMPLES = {"k_engaged": 20, "k_typical": 20, "extract_max": 150, "publish_feeds_examples": False}
UNIT = {"news": "articles", "forums": "posts"}

FORBIDDEN_TOKENS = ["[USER]", "[EMAIL]", "[URL]", "[PHONE]"]
HANDLE_RE = re.compile(r"(?:^|\s)(?:@[A-Za-z0-9_]{2,}|u/[A-Za-z0-9_]{2,}|\/u\/[A-Za-z0-9_]{2,})", re.IGNORECASE)
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
PHONE_RE = re.compile(r"\b\d{8,}\b")
URL_RE = re.compile(r"https?://", re.IGNORECASE)
QUOTE_RE = re.compile(r'["“\'][^"”\']+["”\']')
HEX_ID_RE = re.compile(r"^[0-9a-f]{16}$")

ERRORS = []


def fail(msg):
    ERRORS.append(msg)


def read_csv(path, required):
    if not path.exists():
        fail(f"{path.name}: file not found in the input folder")
        return []
    with path.open(newline="", encoding="utf-8-sig") as fh:
        reader = csv.DictReader(fh)
        missing = [c for c in required if c not in (reader.fieldnames or [])]
        if missing:
            fail(f"{path.name}: missing columns {', '.join(missing)}")
            return []
        return [(i + 2, row) for i, row in enumerate(reader)]


def num(row, col, where, kind=float, allow_blank=False):
    raw = (row.get(col) or "").strip()
    if raw == "":
        if allow_blank:
            return None
        fail(f"{where}: column '{col}' is blank")
        return None
    try:
        return kind(float(raw)) if kind is int else kind(raw)
    except ValueError:
        fail(f"{where}: column '{col}' is not a number ({raw!r})")
        return None


def r4(v):
    return None if v is None else round(v, 4)


def load_countries(folder):
    rows = read_csv(folder / "countries.csv", ["iso3", "name", "income", "coverage_news", "coverage_feeds", "coverage_forums", "notes"])
    out = {}
    for line, row in rows:
        where = f"countries.csv line {line}"
        iso = (row["iso3"] or "").strip().upper()
        if len(iso) != 3 or not iso.isalpha():
            fail(f"{where}: iso3 must be three letters")
            continue
        if iso in out:
            fail(f"{where}: duplicate country {iso}")
        if row["income"].strip() not in INCOME:
            fail(f"{where}: income must be one of {', '.join(sorted(INCOME))}")
        coverage = {}
        for ch in CHANNELS:
            v = (row[f"coverage_{ch}"] or "").strip() or None
            if v is not None and v not in COVERAGE[ch]:
                fail(f"{where}: coverage_{ch} must be blank or one of {', '.join(sorted(COVERAGE[ch]))}")
            coverage[ch] = v
        n = sum(1 for v in coverage.values() if v)
        if n == 3:
            tier = "tri_national" if coverage["forums"] == "national" else "tri_reddit"
        elif n == 2:
            tier = "two"
        else:
            tier = "one"
        notes = [s.strip() for s in (row["notes"] or "").split("|") if s.strip()]
        out[iso] = {"iso3": iso, "name": row["name"].strip(), "income": row["income"].strip(), "coverage": coverage, "tier": tier, "notes": notes}
    return out


def cell_columns():
    cols = ["iso3", "channel", "n_records", "n_authors", "macro_f1", "n_coded", "alpha",
            "stance_neg", "stance_mixed", "stance_pos", "stance_not_eval", "stance_ci_lo", "stance_ci_hi",
            "salience_numerator", "salience_denominator"]
    for k in FRAMES:
        cols += [f"frame_{k}", f"frame_{k}_lo", f"frame_{k}_hi"]
    cols += [f"actor_{k}" for k in ACTORS]
    return cols


def load_cells(folder, countries, th):
    rows = read_csv(folder / "cells.csv", cell_columns())
    out = {}
    for line, row in rows:
        where = f"cells.csv line {line}"
        iso = (row["iso3"] or "").strip().upper()
        ch = (row["channel"] or "").strip()
        if iso not in countries:
            fail(f"{where}: {iso} is not in countries.csv")
            continue
        if ch not in CHANNELS:
            fail(f"{where}: channel must be news, feeds or forums")
            continue
        if (iso, ch) in out:
            fail(f"{where}: duplicate cell {iso}/{ch}")
        if countries[iso]["coverage"][ch] is None:
            fail(f"{where}: countries.csv says {ch} does not cover {iso}, so this row must be removed")
        n_records = num(row, "n_records", where, int)
        n_authors = num(row, "n_authors", where, int)
        f1 = num(row, "macro_f1", where, float, allow_blank=True)
        n_coded = num(row, "n_coded", where, int, allow_blank=True) or 0
        alpha = num(row, "alpha", where, float, allow_blank=True)
        cell = {"iso3": iso, "channel": ch, "n_records": n_records, "n_authors": n_authors,
                "validation": {"macro_f1": r4(f1), "n_coded": n_coded, "alpha": r4(alpha)}}
        if n_authors is not None and n_authors < th["min_authors"]:
            cell.update({"status": "suppressed", "stance": None, "salience": None, "frames": None, "actors": None})
            out[(iso, ch)] = cell
            continue
        cell["status"] = "ok" if (f1 is not None and f1 >= th["macro_f1"] and n_coded >= th["min_coded"]) else "unvalidated"
        neg, mixed, pos = (num(row, f"stance_{k}", where) for k in ("neg", "mixed", "pos"))
        not_eval = num(row, "stance_not_eval", where)
        lo, hi = num(row, "stance_ci_lo", where), num(row, "stance_ci_hi", where)
        if None not in (neg, mixed, pos):
            total = neg + mixed + pos
            if abs(total - 1) > 0.02:
                fail(f"{where}: stance_neg + stance_mixed + stance_pos must sum to 1 (got {total:.3f})")
            net = pos - neg
            if lo is not None and hi is not None and not (lo - 1e-9 <= net <= hi + 1e-9):
                fail(f"{where}: the stance interval [{lo}, {hi}] does not contain net stance {net:.4f}")
            cell["stance"] = {"neg": r4(neg), "mixed": r4(mixed), "pos": r4(pos), "not_eval": r4(not_eval), "net": r4(net), "ci": [r4(lo), r4(hi)]}
        numerator = num(row, "salience_numerator", where, int, allow_blank=True)
        denominator = num(row, "salience_denominator", where, int, allow_blank=True)
        if ch == "feeds":
            if numerator is not None or denominator is not None:
                fail(f"{where}: feeds have no denominator, so leave the salience columns blank")
            cell["salience"] = None
        elif numerator is None or denominator is None:
            fail(f"{where}: {ch} needs salience_numerator and salience_denominator")
            cell["salience"] = None
        elif denominator <= 0:
            fail(f"{where}: salience_denominator must be positive")
            cell["salience"] = None
        else:
            cell["salience"] = {"share": r4(numerator / denominator), "numerator": numerator, "denominator": denominator, "unit": UNIT[ch]}
        frames = {}
        for k in FRAMES:
            frames[k] = {"share": r4(num(row, f"frame_{k}", where)), "ci": [r4(num(row, f"frame_{k}_lo", where)), r4(num(row, f"frame_{k}_hi", where))]}
        cell["frames"] = frames
        actors = {k: r4(num(row, f"actor_{k}", where)) for k in ACTORS}
        if None not in actors.values() and abs(sum(actors.values()) - 1) > 0.02:
            fail(f"{where}: actor shares must sum to 1")
        cell["actors"] = actors
        out[(iso, ch)] = cell
    for iso, c in countries.items():
        for ch in CHANNELS:
            if c["coverage"][ch] and (iso, ch) not in out:
                fail(f"cells.csv: missing row for {iso}/{ch} (countries.csv says {ch} covers {iso})")
    return out


def load_gaps(folder, cells):
    rows = read_csv(folder / "gaps.csv", ["iso3", "public", "jsd", "ci_lo", "ci_hi"])
    out = []
    for line, row in rows:
        where = f"gaps.csv line {line}"
        iso, pub = (row["iso3"] or "").strip().upper(), (row["public"] or "").strip()
        if pub not in PUBLIC:
            fail(f"{where}: public must be feeds or forums")
            continue
        a, b = cells.get((iso, "news")), cells.get((iso, pub))
        if not a or not b:
            fail(f"{where}: {iso} needs both a news cell and a {pub} cell for a gap")
            continue
        statuses = {a["status"], b["status"]}
        if "suppressed" in statuses:
            out.append({"iso3": iso, "public": pub, "jsd": None, "ci": None, "status": "suppressed"})
            continue
        status = "unvalidated" if "unvalidated" in statuses else "ok"
        out.append({"iso3": iso, "public": pub, "jsd": r4(num(row, "jsd", where)), "ci": [r4(num(row, "ci_lo", where)), r4(num(row, "ci_hi", where))], "status": status})
    return out


def load_benchmarks(folder, countries):
    rows = read_csv(folder / "benchmarks.csv", ["iso3", "source", "year", "metric", "value", "rank", "n_countries"])
    out = []
    for line, row in rows:
        where = f"benchmarks.csv line {line}"
        iso = (row["iso3"] or "").strip().upper()
        if iso not in countries:
            fail(f"{where}: {iso} is not in countries.csv")
            continue
        out.append({"iso3": iso, "source": row["source"].strip(), "year": num(row, "year", where, int), "metric": row["metric"].strip(),
                    "value": num(row, "value", where), "rank": num(row, "rank", where, int), "n_countries": num(row, "n_countries", where, int)})
    return out


def load_json(path, default):
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        fail(f"{path.name}: not valid JSON ({e})")
        return default


def write_aggregates_csv(path, countries, cells):
    cols = ["iso3", "country", "channel", "status", "n_records", "n_authors", "macro_f1", "n_coded",
            "stance_net", "stance_ci_lo", "stance_ci_hi", "stance_neg", "stance_mixed", "stance_pos",
            "salience_share", "salience_numerator", "salience_denominator"] + [f"frame_{k}" for k in FRAMES] + [f"actor_{k}" for k in ACTORS]
    with path.open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(cols)
        for (iso, ch), c in sorted(cells.items()):
            s, sa, fr, ac = c.get("stance"), c.get("salience"), c.get("frames"), c.get("actors")
            w.writerow([iso, countries[iso]["name"], ch, c["status"], c["n_records"], c["n_authors"], c["validation"]["macro_f1"], c["validation"]["n_coded"],
                        s and s["net"], s and s["ci"][0], s and s["ci"][1], s and s["neg"], s and s["mixed"], s and s["pos"],
                        sa and sa["share"], sa and sa["numerator"], sa and sa["denominator"]]
                       + [fr and fr[k]["share"] for k in FRAMES] + [ac and ac[k] for k in ACTORS])


def check_text(txt, where, field, is_paraphrase=False):
    if not txt:
        return
    for tok in FORBIDDEN_TOKENS:
        if tok in txt:
            fail(f"{where}: {field} contains scrub token {tok}")
    if HANDLE_RE.search(txt):
        fail(f"{where}: {field} contains handle-like string")
    if EMAIL_RE.search(txt):
        fail(f"{where}: {field} contains email address")
    if PHONE_RE.search(txt):
        fail(f"{where}: {field} contains phone-like sequence of 8+ digits")
    if URL_RE.search(txt):
        fail(f"{where}: {field} contains URL in text")
    if is_paraphrase:
        for q in QUOTE_RE.findall(txt):
            words = q[1:-1].strip().split()
            if len(words) >= 6:
                fail(f"{where}: paraphrase contains quoted span of 6+ words")


def load_replies(folder):
    path = folder / "replies.csv"
    if not path.exists():
        return {}
    cols = ["thread_id", "rank", "text_en", "stance", "attention_pct", "reviewed"]
    rows = read_csv(path, cols)
    out = {}
    for line, row in rows:
        where = f"replies.csv line {line}"
        tid = (row["thread_id"] or "").strip()
        if not tid:
            fail(f"{where}: thread_id is blank")
            continue
        rank = num(row, "rank", where, int)
        if rank is None or rank < 1 or rank > 5:
            fail(f"{where}: rank must be 1 to 5")
        text_en = (row["text_en"] or "").strip()
        if not text_en or len(text_en) > 200:
            fail(f"{where}: text_en must be non-empty and at most 200 chars")
        check_text(text_en, where, "text_en", is_paraphrase=True)
        stance = (row["stance"] or "").strip()
        if stance not in ("neg", "mixed", "pos", "none"):
            fail(f"{where}: stance must be neg, mixed, pos or none")
        att_pct = num(row, "attention_pct", where, float)
        if att_pct is None or not (0 <= att_pct <= 100):
            fail(f"{where}: attention_pct must be between 0 and 100")
        reviewed = (row["reviewed"] or "").strip().lower() in ("yes", "true", "1")
        item = {
            "rank": rank,
            "text_en": text_en,
            "stance": stance,
            "attention_pct": r4(att_pct),
            "reviewed": reviewed
        }
        out.setdefault(tid, []).append(item)
    for tid in out:
        out[tid].sort(key=lambda x: x["rank"])
        if len(out[tid]) > 5:
            fail(f"replies.csv: thread {tid} has more than 5 replies")
    return out


def load_withdrawn(folder):
    path = folder / "withdrawn.csv"
    if not path.exists():
        return set()
    rows = read_csv(path, ["id"])
    return {row["id"].strip() for _, row in rows if (row.get("id") or "").strip()}


def record_columns():
    return [
        "id", "iso3", "channel", "venue", "venue_type", "author_type", "date",
        "language", "sample", "title_original", "title_en", "extract_original",
        "text_en", "reviewed", "stance", "stance_agree", "human_coded",
        "frames", "actors", "attention_pct", "attention_basis",
        "metric1_name", "metric1_value", "metric2_name", "metric2_value",
        "url", "thread_id"
    ]


def load_records(folder, countries, cells, replies, withdrawn, ex_meta):
    path = folder / "records.csv"
    if not path.exists():
        return []
    rows = read_csv(path, record_columns())
    out = []
    seen_ids = set()
    counts = {}
    k_engaged = ex_meta.get("k_engaged", 20)
    k_typical = ex_meta.get("k_typical", 20)
    extract_max = ex_meta.get("extract_max", 150)
    allow_feeds = ex_meta.get("publish_feeds_examples", False)
    withdrawn_count = 0

    for line, row in rows:
        where = f"records.csv line {line}"
        r_id = (row["id"] or "").strip()
        if not HEX_ID_RE.match(r_id):
            fail(f"{where}: id must be 16 lowercase hex characters")
            continue
        if r_id in seen_ids:
            fail(f"{where}: duplicate id {r_id}")
            continue
        seen_ids.add(r_id)

        if r_id in withdrawn:
            withdrawn_count += 1
            continue

        iso = (row["iso3"] or "").strip().upper()
        if iso not in countries:
            fail(f"{where}: {iso} is not in countries.csv")
            continue
        ch = (row["channel"] or "").strip()
        if ch == "feeds" and not allow_feeds:
            fail(f"{where}: channel feeds is rejected for published examples")
            continue
        if ch not in ("news", "forums"):
            fail(f"{where}: channel must be news or forums")
            continue
        cell_key = (iso, ch)
        if cell_key not in cells:
            fail(f"{where}: no cell for {iso}/{ch}")
            continue
        if cells[cell_key]["status"] == "suppressed":
            fail(f"{where}: cell {iso}/{ch} is suppressed (withheld)")
            continue

        sample = (row["sample"] or "").strip()
        if sample not in ("engaged", "typical"):
            fail(f"{where}: sample must be engaged or typical")
            continue
        counts.setdefault((iso, ch, sample), 0)
        counts[(iso, ch, sample)] += 1

        author_type = (row["author_type"] or "").strip()
        if author_type not in ("outlet", "organisation", "individual"):
            fail(f"{where}: author_type must be outlet, organisation or individual")
            continue

        title_orig = (row["title_original"] or "").strip()
        title_en = (row["title_en"] or "").strip()
        extract_orig = (row["extract_original"] or "").strip()
        text_en = (row["text_en"] or "").strip()
        url = (row["url"] or "").strip()

        if author_type == "individual":
            if url:
                fail(f"{where}: individual record must not have url")
            if title_orig:
                fail(f"{where}: individual record must not have title_original")
            if extract_orig:
                fail(f"{where}: individual record must not have extract_original")
            if not text_en:
                fail(f"{where}: individual record requires text_en paraphrase")
            elif len(text_en) > 400:
                fail(f"{where}: individual text_en paraphrase exceeds 400 chars")
        elif ch == "news":
            if not url or not (url.startswith("http://") or url.startswith("https://")):
                fail(f"{where}: news record requires http(s) url")
            if extract_orig and len(extract_orig) > extract_max:
                fail(f"{where}: news extract_original exceeds {extract_max} chars")
            if title_orig and len(title_orig) > 200:
                fail(f"{where}: news title_original exceeds 200 chars")
            if text_en and len(text_en) > 300:
                fail(f"{where}: news summary text_en exceeds 300 chars")

        check_text(title_orig, where, "title_original")
        check_text(title_en, where, "title_en")
        check_text(extract_orig, where, "extract_original")
        check_text(text_en, where, "text_en", is_paraphrase=(author_type == "individual" or ch == "forums"))

        stance = (row["stance"] or "").strip()
        if stance not in ("neg", "mixed", "pos", "none"):
            fail(f"{where}: stance must be neg, mixed, pos or none")

        att_pct = num(row, "attention_pct", where, float)
        if att_pct is None or not (0 <= att_pct <= 100):
            fail(f"{where}: attention_pct must be between 0 and 100")

        frames = [f.strip() for f in (row["frames"] or "").split("|") if f.strip()]
        for f in frames:
            if f not in FRAMES:
                fail(f"{where}: unknown frame {f}")

        actors = [a.strip() for a in (row["actors"] or "").split("|") if a.strip()]
        for a in actors:
            if a not in ACTORS:
                fail(f"{where}: unknown actor {a}")

        metrics = {}
        m1_n = (row["metric1_name"] or "").strip()
        m1_v = (row["metric1_value"] or "").strip()
        if m1_n and m1_v:
            metrics[m1_n] = float(m1_v) if "." in m1_v else int(m1_v)
        m2_n = (row["metric2_name"] or "").strip()
        m2_v = (row["metric2_value"] or "").strip()
        if m2_n and m2_v:
            metrics[m2_n] = float(m2_v) if "." in m2_v else int(m2_v)

        thread_id = (row["thread_id"] or "").strip() or None

        rec = {
            "id": r_id,
            "iso3": iso,
            "channel": ch,
            "venue": (row["venue"] or "").strip(),
            "venue_type": (row["venue_type"] or "").strip(),
            "author_type": author_type,
            "date": (row["date"] or "").strip(),
            "language": (row["language"] or "").strip(),
            "sample": sample,
            "title_original": title_orig,
            "title_en": title_en,
            "extract_original": extract_orig,
            "text_en": text_en,
            "reviewed": (row["reviewed"] or "").strip().lower() in ("yes", "true", "1"),
            "stance": stance,
            "stance_agree": (row["stance_agree"] or "").strip().lower() in ("true", "1", "yes"),
            "human_coded": (row["human_coded"] or "").strip().lower() in ("true", "1", "yes"),
            "frames": frames,
            "actors": actors,
            "attention_pct": r4(att_pct),
            "attention_basis": (row["attention_basis"] or "").strip(),
            "metrics": metrics,
            "url": url,
            "thread_id": thread_id
        }
        if thread_id and thread_id in replies:
            rec["thread"] = replies[thread_id]
        out.append(rec)

    for (iso, ch, samp), count in counts.items():
        limit = k_engaged if samp == "engaged" else k_typical
        if count > limit:
            fail(f"records.csv: cell {iso}/{ch} has {count} {samp} items (max {limit})")

    if withdrawn_count > 0:
        print(f"Removed {withdrawn_count} withdrawn item(s) from export.")

    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--input", required=True, type=Path)
    ap.add_argument("--output", required=True, type=Path)
    ap.add_argument("--synthetic", action="store_true", help="mark the export as synthetic (shows the watermark on the site)")
    args = ap.parse_args()

    meta_in = load_json(args.input / "meta.json", None)
    if meta_in is None:
        fail("meta.json: file not found in the input folder")
        meta_in = {}
    th = dict(DEFAULT_THRESHOLDS)
    th.update(meta_in.get("thresholds", {}))

    ex_meta = dict(DEFAULT_EXAMPLES)
    ex_meta.update(meta_in.get("examples", {}))

    countries = load_countries(args.input)
    cells = load_cells(args.input, countries, th) if countries else {}
    gaps = load_gaps(args.input, cells) if cells else []
    benchmarks = load_benchmarks(args.input, countries) if countries else []
    findings = load_json(args.input / "findings.json", [])
    stories = load_json(args.input / "stories.json", {})

    replies = load_replies(args.input)
    withdrawn = load_withdrawn(args.input)
    records = load_records(args.input, countries, cells, replies, withdrawn, ex_meta) if cells else []

    for key in ("week", "window", "runs", "codebook_version"):
        if key not in meta_in:
            fail(f"meta.json: missing '{key}'")

    if ERRORS:
        print(f"Export failed with {len(ERRORS)} problem(s):", file=sys.stderr)
        for e in ERRORS:
            print("  - " + e, file=sys.stderr)
        sys.exit(1)

    out = args.output
    out.mkdir(parents=True, exist_ok=True)
    downloads_dir = out / "downloads"
    if downloads_dir.exists():
        shutil.rmtree(downloads_dir)
    downloads_dir.mkdir()
    write_aggregates_csv(downloads_dir / "country_aggregates.csv", countries, cells)
    downloads = [{"label": "Country aggregates", "file": "downloads/country_aggregates.csv", "description": "CSV, one row per country and channel"}]
    extra = args.input / "downloads"
    if extra.is_dir():
        manifest = {d["file"]: d for d in load_json(extra / "downloads.json", [])}
        for f in sorted(extra.iterdir()):
            if f.name == "downloads.json" or not f.is_file():
                continue
            shutil.copy2(f, downloads_dir / f.name)
            info = manifest.get(f.name, {})
            downloads.append({"label": info.get("label", f.name), "file": f"downloads/{f.name}", "description": info.get("description", "")})

    meta = {
        "week": meta_in["week"],
        "window": meta_in["window"],
        "generated_at": dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "synthetic": bool(args.synthetic),
        "runs": meta_in["runs"],
        "config_hashes": meta_in.get("config_hashes", {}),
        "codebook_version": meta_in["codebook_version"],
        "models": meta_in.get("models", []),
        "thresholds": th,
        "examples": ex_meta,
        "downloads": downloads,
    }

    def dump(name, obj):
        (out / f"{name}.json").write_text(json.dumps(obj, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    dump("meta", meta)
    dump("countries", sorted(countries.values(), key=lambda c: c["iso3"]))
    dump("cells", [cells[k] for k in sorted(cells)])
    dump("gaps", sorted(gaps, key=lambda g: (g["iso3"], g["public"])))
    dump("benchmarks", benchmarks)
    dump("findings", findings)
    dump("stories", stories)
    dump("records", records)
    n_sup = sum(1 for c in cells.values() if c["status"] == "suppressed")
    n_unv = sum(1 for c in cells.values() if c["status"] == "unvalidated")
    print(f"Exported {len(countries)} countries, {len(cells)} cells ({n_unv} unvalidated, {n_sup} suppressed), {len(gaps)} gaps, {len(records)} records to {out}"
          + (" [SYNTHETIC]" if args.synthetic else ""))
    print("Next: npm run check")


if __name__ == "__main__":
    main()

