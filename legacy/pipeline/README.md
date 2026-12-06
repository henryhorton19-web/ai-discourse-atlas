# Pipeline: from analysis outputs to the website's data

> Version 1 of the site (to October 2026) read this exporter's output. Since version 1.7 the site reads data written by the upstream toolkit, so this folder is kept for reference only and is not part of `npm run verify`.

The collection pipelines (AIFrame, feedharvest, forumharvest) and the labelling and analysis notebooks live elsewhere. This folder holds only the last step: turning the analysis outputs into the JSON the website reads.

## What the analysis must hand over

A folder (call it `analysis-output/` and put it at the repository root) containing:

| File | Required | Contents |
|---|---|---|
| countries.csv | yes | one row per study country: name, income group, coverage per channel, notes |
| cells.csv | yes | one row per country and channel: counts, validation, stance, salience, frames, actors |
| gaps.csv | yes | one row per country and public channel: the media–public gap |
| benchmarks.csv | yes (header only is fine) | survey ranks |
| meta.json | yes | week, window, run ids, config hashes, codebook version, models, optional thresholds |
| findings.json | before the presentation | hypothesis cards with verdicts |
| stories.json | optional | the week's AI stories per country, paraphrased |
| downloads/ | optional | extra files to publish, described in downloads/downloads.json |

Every column and rule is in [../docs/DATA_CONTRACT.md](../docs/DATA_CONTRACT.md). `example-input/` is a complete synthetic example in exactly this format: copy it and replace the numbers.

## Commands

```bash
npm run export                          # analysis-output/ -> site/data (real data)
npm run check                           # validate site/data
python3 pipeline/test_export.py         # exporter tests
npm run synthetic                       # regenerate example-input/ and export it as synthetic data
```

Or call the exporter directly:

```bash
python3 pipeline/export_site_data.py --input analysis-output --output site/data
```

Add `--synthetic` only for test data: it turns on the watermark across the site.

## What the exporter decides

- **Withheld:** fewer than 10 distinct authors (configurable). Every value is set to null, so nothing small enough to identify people is published.
- **Validated:** macro-F1 at or above 0.70 on at least 100 hand-coded records (configurable). Anything else is shown hatched as "not yet validated".
- **Tier:** three channels with national forums, three with Reddit only, two, or one.
- **Salience shares:** computed as numerator divided by denominator.
- **Net stance:** computed as positive minus negative.
- **Gap status:** derived from its two cells.

## When the exporter fails

It lists every problem with the file name and line number, and writes nothing. Fix the CSV and run it again. Do not loosen the exporter to make bad data pass. If a rule is wrong, change it in all four contract places (see DATA_CONTRACT.md).

Only the Python standard library is used. On Windows, use `py` in place of `python3`.
