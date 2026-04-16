# Research Loop

This repo is set up for repeated stealth experiments. The goal is to let a maintainer or contributor pick one hypothesis, implement it, run the same verification loop, and leave behind enough evidence for the next run.

## Default Loop

1. Start from the checked-in baseline in `experiments/docs/benchmarks.md` and `experiments/docs/legacy-parity.md`.
2. Pick exactly one primary hypothesis for the run.
3. Define the expected signal before changing code.
4. Make the smallest change that can test the hypothesis.
5. Run `npm test`.
6. Run `npm run verify` if the change looks promising, or at least `npm run detectors` if the change is clearly detector-facing.
7. Record the outcome in `experiments/docs/hypotheses.md`.
8. Keep the change only if it improves detector results, closes a known parity gap, or unlocks a cleaner next experiment.

## Rules For Focused Runs

- Prefer one variable at a time. Do not mix unrelated evasions in a single experiment.
- Treat `experiments/docs/benchmarks.md` as the external outcome board.
- Treat `experiments/docs/legacy-parity.md` as the low-level diff board.
- Treat `experiments/docs/hypotheses.md` as the experiment queue and log.
- If a change improves one detector but regresses another, write down the tradeoff explicitly.
- If a hypothesis is inconclusive, keep the notes and move on instead of repeatedly poking the same branch.

## Interpretation Guardrails

- Separate browser-surface wins from edge or server-side wins. A cleaner page, worker, or UA-CH profile does not prove anything about TLS/JA4, HTTP/2 signatures, IP or ASN reputation, or vendor-side threat intelligence.
- Treat Cloudflare, DataDome, and similar challenge outcomes as cross-layer results. Use the external lane to decide whether a failure looks like browser incoherence, network reputation, proxy health, or session-history pressure.
- Prefer time-aware comparisons when persona coherence is the question. The interesting signal is often not one static snapshot, but whether the same persona stays believable across steps, restarts, same-day reruns, and cross-day reuse.
- Keep a request-bot control in mind when planning new external work. If a route can be reached by a non-browser client, that control helps separate "browser stealth mattered" from "the target mostly cared about network position or allowlists."
- Do not promote a tweak just because one public detector page turns greener. Keep changes only when the benefit survives either repeatability checks or a cleaner external experiment.

## What Counts As A Good Hypothesis

- It targets one concrete detector surface.
- It predicts a measurable effect.
- It has a clear rollback path.

Good examples:

- Match legacy `Accept-Language` formatting on first and second requests.
- Split dedicated worker `userAgentData` defaults from page defaults.
- Add a detector for inconsistent worker values and optimize only for that signal.

Bad examples:

- "Make it less detectable somehow."
- "Try a bunch of random stealth tweaks."

## Standard Verification Levels

- Fast check: `npm test`
- Heuristics check: `npm run check:heuristics`
- Heuristics bundle: `npm run verify:heuristics`
- Script harness check: `npm run test:scripts`
- External detector check: `npm run detectors`
- Checkpointed detector run: `node experiments/scripts/run-detectors.mjs --seed exp-004-a --route-mode seeded --wait-jitter-ms 750`
- Explicit route A/B run: `node experiments/scripts/run-detectors.mjs --detector-order deviceandbrowserinfo,areyouheadless,creepjs,sannysoft,pixelscan,rebrowser`
- Seed sweep: `npm run benchmark:seeds -- --count 5 --seed-prefix exp-002 --wait-jitter-ms 750`
- Behavioral lab run: `npm run benchmark:behavior`
  This now checkpoints a local route across dedicated worker, shared worker, same-origin iframe, cross-origin iframe, and popup transitions.
- Repeatability pass: `npm run benchmark:repeatability -- --count 3 --spacing back-to-back`
- Run-family summary: `npm run benchmark:history -- --family <runFamily>`
- External lane plan: `npm run benchmark:external -- --list --include-disabled`
- External lane dry run: `npm run benchmark:external -- --dry-run --include-disabled`
- External lane proxy edit: `npm run benchmark:external:proxy -- --server <url> --cohort <id>`
- External lane target edit: `npm run benchmark:external:target -- --target <id> ...`
- External lane target with context probes: `npm run benchmark:external:target -- --target <id> --interaction-profile context-probes-v1`
- External lane A/B compare: `npm run benchmark:external:compare -- --target <id>`
- External run ledger review: copy the template from `experiments/docs/external-evaluation-ledger.md`
- Strict target promotion: `npm run benchmark:external:target -- --target <id> ... --ready --strict`
- External lane validation: `npm run benchmark:external:validate`
- Strict target validation: `npm run benchmark:external:validate -- --target <id> --strict`
- Full loop: `npm run verify`

## When To Add A New Benchmark

Add one when at least one of these is true:

- It measures a detector surface we do not already cover.
- It is commonly used by bot operators or antidetect browser users.
- It exposes a regression that `Sannysoft`, `AreYouHeadless`, and `CreepJS` miss.
- It helps separate browser-level stealth from IP or behavioral noise.
- It gives us a cleaner read on where browser-surface coherence stops and edge or server-side decisioning begins.

## External Lane Notes

- Use `npm run benchmark:external` only for opt-in proxy-backed targets, not for the default public detector route.
- The runner prefers `experiments/scripts/external-benchmark-targets.local.json` when it exists, so real challenge targets can stay local and out of git.
- `npm run benchmark:external:init` bootstraps both the local catalog and `.env.local` template when they are missing.
- `npm run benchmark:external:proxy` updates `.env.local` without hand-editing env files.
- `npm run benchmark:external:target` lets you update one local target without hand-editing JSON.
- `.env.example` documents the `BENCHMARK_PROXY_*` variables for the external lane.
- The checked-in example catalog is intentionally disabled until a run has owned or explicitly approved target URLs.
- Live external runs reject disabled targets and `example.invalid` placeholders; use `--list` or `--dry-run` for planning against the example catalog.
- `benchmark:external:validate` also checks runtime readiness, so a target that is structurally ready but still lacks proxy config or the expected proxy cohort shows up as not run-ready.
- Treat external-lane results as a separate benchmark family because proxy health and challenge flakiness change the noise model.
- Autogenerated benchmark run ids now uniquify themselves on directory collision; if you pass an explicit `--run-id`, reuse is treated as an error instead of overwriting an older bundle.
- `benchmark:external:clearance` is the lower-noise option for challenge routes that need one long-lived session: it waits for challenge indicators to disappear and only then runs popup/iframe probes inside that same page context.
- `benchmark:external:clearance` also accepts `--save-storage-state` and `--storage-state`, which is useful when a manual headed session can clear a challenge but the fully automated run still cannot.
- `benchmark:external:manual-compare` compares one saved manual-browser report against one automation artifact, which is useful when challenge clearance itself is not reproducible but post-clearance HTML is.
- `benchmark:external:manual-cohort` is the cohort version of that flow: it takes several manual reports, summarizes which browser fields naturally vary across the real-browser sample, and optionally shows which reports still match the current automation artifact with zero persona drift.
- The manual compare summary now breaks out `persona mismatch count`, which excludes expected host-only drift like `page.href` and `page.title`.
- `benchmark:external:manual-handoff` is the higher-level version of that flow: it can open the challenge route in the default browser, treat the latest matching report as a baseline watermark, wait for the next manual report, and optionally emit a compare bundle automatically.
- `experiments/docs/external-evaluation-ledger.md` is the default template for interpreting those runs. Use it whenever an external result needs to separate browser-surface drift from network or challenge outcomes.
- `experiments/docs/external-evaluation-ledger-oyaebu-example.md` is the worked example for that template, based on the currently documented `oyaebu` runs.
- `experiments/docs/request-control-lane.md` is the design note for the next practical step in `EXP-043`.
- `experiments/docs/external-challenge-corpus.md` and `experiments/docs/external-challenge-corpus-replay.md` are the current heuristic-safety snapshots for positive, negative, and overlap challenge fixtures.
- `npm run check:heuristics` is the shortest fail-fast command for that safety net; `npm run verify:heuristics` is the CI-friendly bundle version.
- `experiments/docs/oyaebu-run-note-template.md` is the copyable note shell for the next owned-target `oyaebu` run family.
- The `oyaebu-challenge-post-clearance-probes` target is the same-host version of that compare loop. Because it runs on `challenge.oyaebu.ru/post-clearance-probes-v1`, it can reach a full `Mismatch count: 0` against a manual post-clearance report instead of stopping at host-only drift.
- On macOS, the default stealth persona now prefers Chromium-family `accept_languages` from a local browser profile and uses the host `sw_vers -productVersion` for UA-CH `platformVersion`, which makes manual-report compare artifacts much more actionable.
- The current baseline should now be treated as `desktop-chromium first`. The real-browser cohort already includes Android Chrome, Safari, and Firefox-like profiles, but those are comparison cohorts, not near-term parity targets for the default stealth output.
- If a future run wants to chase mobile, Safari, or Firefox families, frame that as a separate explicit persona branch instead of broadening the current default baseline implicitly.
- Public detector runs now emit `route-plan.json` and `checkpoints.json` per scenario, which makes seeded route changes and cumulative detector deltas inspectable without diffing the full report.
- Seed sweeps emit `seed-sweep-summary.json` and `seed-sweep-summary.md` at the run-family root so best/worst seeds and route-order diversity are visible without hand-aggregating runs.
- Behavioral lab runs emit one local route with `checkpoints.json` plus per-action screenshots, which is useful when you need to see after which exact interaction a browser or worker surface changes.
