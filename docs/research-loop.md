# Research Loop

This repo is set up for repeated stealth experiments. The goal is to let a maintainer or contributor pick one hypothesis, implement it, run the same verification loop, and leave behind enough evidence for the next run.

## Default Loop

1. Start from the checked-in baseline in `docs/benchmarks.md` and `docs/legacy-parity.md`.
2. Pick exactly one primary hypothesis for the run.
3. Define the expected signal before changing code.
4. Make the smallest change that can test the hypothesis.
5. Run `npm test`.
6. Run `npm run verify` if the change looks promising, or at least `npm run detectors` if the change is clearly detector-facing.
7. Record the outcome in `docs/hypotheses.md`.
8. Keep the change only if it improves detector results, closes a known parity gap, or unlocks a cleaner next experiment.

## Rules For Focused Runs

- Prefer one variable at a time. Do not mix unrelated evasions in a single experiment.
- Treat `docs/benchmarks.md` as the external outcome board.
- Treat `docs/legacy-parity.md` as the low-level diff board.
- Treat `docs/hypotheses.md` as the experiment queue and log.
- If a change improves one detector but regresses another, write down the tradeoff explicitly.
- If a hypothesis is inconclusive, keep the notes and move on instead of repeatedly poking the same branch.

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
- Script harness check: `npm run test:scripts`
- External detector check: `npm run detectors`
- Repeatability pass: `npm run benchmark:repeatability -- --count 3 --spacing back-to-back`
- Run-family summary: `npm run benchmark:history -- --family <runFamily>`
- External lane plan: `npm run benchmark:external -- --list --include-disabled`
- External lane dry run: `npm run benchmark:external -- --dry-run --include-disabled`
- External lane proxy edit: `npm run benchmark:external:proxy -- --server <url> --cohort <id>`
- External lane target edit: `npm run benchmark:external:target -- --target <id> ...`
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

## External Lane Notes

- Use `npm run benchmark:external` only for opt-in proxy-backed targets, not for the default public detector route.
- The runner prefers `scripts/external-benchmark-targets.local.json` when it exists, so real challenge targets can stay local and out of git.
- `npm run benchmark:external:init` bootstraps both the local catalog and `.env.local` template when they are missing.
- `npm run benchmark:external:proxy` updates `.env.local` without hand-editing env files.
- `npm run benchmark:external:target` lets you update one local target without hand-editing JSON.
- `.env.example` documents the `BENCHMARK_PROXY_*` variables for the external lane.
- The checked-in example catalog is intentionally disabled until a run has owned or explicitly approved target URLs.
- Live external runs reject disabled targets and `example.invalid` placeholders; use `--list` or `--dry-run` for planning against the example catalog.
- `benchmark:external:validate` also checks runtime readiness, so a target that is structurally ready but still lacks proxy config or the expected proxy cohort shows up as not run-ready.
- Treat external-lane results as a separate benchmark family because proxy health and challenge flakiness change the noise model.
