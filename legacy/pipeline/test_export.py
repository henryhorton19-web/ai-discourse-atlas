#!/usr/bin/env python3
"""Tests for export_site_data.py. Run: python3 pipeline/test_export.py

Exports the synthetic example input into a temporary folder, checks the status rules, then (if Node is
installed) runs the same contract check the site uses.
"""

import csv
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EXPORTER = ROOT / "pipeline" / "export_site_data.py"
EXAMPLE = ROOT / "pipeline" / "example-input"


def run_export(input_dir, output_dir, synthetic=True):
    cmd = [sys.executable, str(EXPORTER), "--input", str(input_dir), "--output", str(output_dir)]
    if synthetic:
        cmd.append("--synthetic")
    return subprocess.run(cmd, capture_output=True, text=True)


class ExportTests(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.out = self.tmp / "data"

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_example_exports_cleanly(self):
        r = run_export(EXAMPLE, self.out)
        self.assertEqual(r.returncode, 0, r.stderr)
        for name in ["meta", "countries", "cells", "gaps", "benchmarks", "findings", "stories", "records"]:
            self.assertTrue((self.out / f"{name}.json").exists(), name)
        self.assertTrue((self.out / "downloads" / "country_aggregates.csv").exists())
        meta = json.loads((self.out / "meta.json").read_text())
        self.assertTrue(meta["synthetic"])
        records = json.loads((self.out / "records.json").read_text())
        self.assertGreater(len(records), 0)

    def test_withdrawn_items_removed(self):
        run_export(EXAMPLE, self.out)
        records = json.loads((self.out / "records.json").read_text())
        ids = {rec["id"] for rec in records}
        self.assertNotIn("deadbeef00000001", ids)

    def test_records_rejected_for_feeds(self):
        bad = self.tmp / "bad_feeds"
        shutil.copytree(EXAMPLE, bad)
        with (bad / "records.csv").open("a", newline="") as fh:
            w = csv.writer(fh)
            w.writerow(["a1b2c3d4e5f60001", "USA", "feeds", "YouTube", "feeds", "individual", "2026-09-30", "en", "typical", "", "Title", "", "[Synthetic] Paraphrase text", "yes", "pos", "true", "false", "econ", "gov", 50.0, "score", "score", 10, "replies", 2, "", ""])
        r = run_export(bad, self.out)
        self.assertEqual(r.returncode, 1)
        self.assertIn("channel feeds is rejected for published examples", r.stderr)

    def test_records_rejected_for_individual_with_url(self):
        bad = self.tmp / "bad_ind_url"
        shutil.copytree(EXAMPLE, bad)
        with (bad / "records.csv").open("a", newline="") as fh:
            w = csv.writer(fh)
            w.writerow(["a1b2c3d4e5f60002", "USA", "forums", "Reddit", "subreddit", "individual", "2026-09-30", "en", "typical", "", "Title", "", "[Synthetic] Paraphrase text", "yes", "pos", "true", "false", "econ", "gov", 50.0, "score", "score", 10, "replies", 2, "https://example.com/post", ""])
        r = run_export(bad, self.out)
        self.assertEqual(r.returncode, 1)
        self.assertIn("individual record must not have url", r.stderr)

    def test_records_rejected_for_long_extract(self):
        bad = self.tmp / "bad_extract"
        shutil.copytree(EXAMPLE, bad)
        with (bad / "records.csv").open("a", newline="") as fh:
            w = csv.writer(fh)
            long_extract = "[Synthetic] " + "x" * 145  # total 157 chars > 150
            w.writerow(["a1b2c3d4e5f60003", "USA", "news", "NYT", "outlet", "outlet", "2026-09-30", "en", "typical", "Headline", "Headline", long_extract, "[Synthetic] Summary", "yes", "pos", "true", "false", "econ", "gov", 50.0, "outlets", "outlets", 5, "reach_tier", 1, "https://example.org/news", ""])
        r = run_export(bad, self.out)
        self.assertEqual(r.returncode, 1)
        self.assertIn("news extract_original exceeds 150 chars", r.stderr)

    def test_records_rejected_for_handle_in_paraphrase(self):
        bad = self.tmp / "bad_handle"
        shutil.copytree(EXAMPLE, bad)
        with (bad / "records.csv").open("a", newline="") as fh:
            w = csv.writer(fh)
            w.writerow(["a1b2c3d4e5f60004", "USA", "forums", "Reddit", "subreddit", "individual", "2026-09-30", "en", "typical", "", "Title", "", "[Synthetic] A post mentioned u/someone in discussion", "yes", "pos", "true", "false", "econ", "gov", 50.0, "score", "score", 10, "replies", 2, "", ""])
        r = run_export(bad, self.out)
        self.assertEqual(r.returncode, 1)
        self.assertIn("text_en contains handle-like string", r.stderr)

    def test_records_rejected_for_withheld_cell(self):
        bad = self.tmp / "bad_withheld"
        shutil.copytree(EXAMPLE, bad)
        with (bad / "records.csv").open("a", newline="") as fh:
            w = csv.writer(fh)
            # CHN:forums is withheld/suppressed
            w.writerow(["a1b2c3d4e5f60005", "CHN", "forums", "Weibo", "forum", "individual", "2026-09-30", "zh", "typical", "", "Title", "", "[Synthetic] Paraphrase text", "yes", "pos", "true", "false", "econ", "gov", 50.0, "score", "score", 10, "replies", 2, "", ""])
        r = run_export(bad, self.out)
        self.assertEqual(r.returncode, 1)
        self.assertIn("cell CHN/forums is suppressed (withheld)", r.stderr)

    def test_records_rejected_for_duplicate_id(self):
        bad = self.tmp / "bad_dup"
        shutil.copytree(EXAMPLE, bad)
        with (bad / "records.csv").open("a", newline="") as fh:
            w = csv.writer(fh)
            w.writerow(["a1b2c3d4e5f60006", "USA", "forums", "Reddit", "subreddit", "individual", "2026-09-30", "en", "typical", "", "Title", "", "[Synthetic] Paraphrase text 1", "yes", "pos", "true", "false", "econ", "gov", 50.0, "score", "score", 10, "replies", 2, "", ""])
            w.writerow(["a1b2c3d4e5f60006", "USA", "forums", "Reddit", "subreddit", "individual", "2026-09-30", "en", "typical", "", "Title", "", "[Synthetic] Paraphrase text 2", "yes", "pos", "true", "false", "econ", "gov", 50.0, "score", "score", 10, "replies", 2, "", ""])
        r = run_export(bad, self.out)
        self.assertEqual(r.returncode, 1)
        self.assertIn("duplicate id a1b2c3d4e5f60006", r.stderr)

    def test_status_rules(self):
        run_export(EXAMPLE, self.out)
        meta = json.loads((self.out / "meta.json").read_text())
        th = meta["thresholds"]
        for c in json.loads((self.out / "cells.json").read_text()):
            if c["n_authors"] < th["min_authors"]:
                self.assertEqual(c["status"], "suppressed")
                for k in ("stance", "salience", "frames", "actors"):
                    self.assertIsNone(c[k], f"{c['iso3']}/{c['channel']} {k}")
            else:
                ok = c["validation"]["macro_f1"] is not None and c["validation"]["macro_f1"] >= th["macro_f1"] and c["validation"]["n_coded"] >= th["min_coded"]
                self.assertEqual(c["status"], "ok" if ok else "unvalidated")
            if c["channel"] == "feeds":
                self.assertIsNone(c["salience"])

    def test_bad_input_fails_loudly(self):
        bad = self.tmp / "bad"
        shutil.copytree(EXAMPLE, bad)
        with (bad / "cells.csv").open("r", encoding="utf-8") as f:
            rows = list(csv.reader(f))
        header, first = rows[0], rows[1]
        first[header.index("channel")] = "tv"
        with (bad / "cells.csv").open("w", newline="", encoding="utf-8") as fh:
            csv.writer(fh).writerows(rows)
        r = run_export(bad, self.out)
        self.assertEqual(r.returncode, 1)
        self.assertIn("channel must be news, feeds or forums", r.stderr)

    def test_contract_check_with_node(self):
        node = shutil.which("node")
        if not node:
            self.skipTest("Node is not installed")
        run_export(EXAMPLE, self.out)
        r = subprocess.run([node, str(ROOT / "scripts" / "check-data.mjs"), "--dir", str(self.out)], capture_output=True, text=True, cwd=ROOT)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)


if __name__ == "__main__":
    unittest.main(verbosity=2)

