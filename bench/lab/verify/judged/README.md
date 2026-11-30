# Judging and report tooling

How the blind judging and the final report were produced.

- `rerun.mjs`, `rerun-ids.mjs`: re-run methods on both image sets and keep a copy of the renders per set in `renders/<set>/<id>/` (git-ignored), with per-image rows in `rerun.json`.
- `sheets.mjs`, `sheets2.mjs`, `sheets3.mjs`: build the blind contact sheets of the three judging rounds. Columns are shuffled and lettered; the keys are `key-round*.json`.
- `collect.py`: unblinds the judges' structured results into `scores-*.json` (per method) and `judges-*.json` (summaries and rankings).
- `adjust.py`: puts scores from different line-ups on one scale (`adjusted.json`).
- `metrics.mjs`: extended metrics for judged methods and a least-squares fit of scores against them.
- `stats.mjs`: paired bootstrap of per-image dE differences.
- `assemble.py`: one table of the headline methods (`summary.json`, `summary.md`) from harness results, wire cost (`wire-round*.json`, `bench/lab/tchigh/frontier.json`), style cost (`perf-audit.json`, `perf-round*.out`) and judge scores.
- `report.py`, `chart.py`, `report.css`, `report.body.html`, `report-sheets.mjs`: the report page. `bench/FINDINGS.md` is the same content in plain text.

`scores-round1-first.json` holds the first four judges, who ran on a different model; the report uses the Opus judges only.
