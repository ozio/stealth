# Research Loop

This repo is set up for repeated stealth experiments. The goal is to let an agent pick one hypothesis, implement it, run the same verification loop, and leave behind enough evidence for the next run.

## Default Loop

1. Start from the checked-in baseline in `docs/benchmarks.md` and `docs/legacy-parity.md`.
2. Pick exactly one primary hypothesis for the run.
3. Define the expected signal before changing code.
4. Make the smallest change that can test the hypothesis.
5. Run `npm test`.
6. Run `npm run verify` if the change looks promising, or at least `npm run detectors` if the change is clearly detector-facing.
7. Record the outcome in `docs/hypotheses.md`.
8. Keep the change only if it improves detector results, closes a known parity gap, or unlocks a cleaner next experiment.

## Rules For Agent Runs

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
- External detector check: `npm run detectors`
- Full loop: `npm run verify`

## When To Add A New Benchmark

Add one when at least one of these is true:

- It measures a detector surface we do not already cover.
- It is commonly used by bot operators or antidetect browser users.
- It exposes a regression that `Sannysoft`, `AreYouHeadless`, and `CreepJS` miss.
- It helps separate browser-level stealth from IP or behavioral noise.
