# Verification

Use the root `README.md` for package install and API usage. This document keeps the heavier validation and research workflow in one place.

## Package Checks

Quick regression suite:

```bash
npm test
```

Package smoke check against the tarball:

```bash
npm run smoke:package
```

Full local package validation:

```bash
npm run check
npm test
npm run smoke:package
npm pack --dry-run
```

## Heuristics Checks

Challenge-fixture and replay safety net:

```bash
npm run check:heuristics
```

Heuristics bundle with script tests plus replay validation:

```bash
npm run verify:heuristics
```

Checked-in corpus snapshots:

```bash
npm run benchmark:external:challenge-corpus:update
npm run benchmark:external:challenge-corpus:replay:update
```

## Detector Checks

Public detector run with screenshots and JSON report:

```bash
npm run detectors
```

Artifacts are written to `experiments/artifacts/detectors/<timestamp>/`.
The checked-in summary lives in [benchmark docs](./benchmarks.md).
Each scenario bundle also includes `route-plan.json` and `checkpoints.json` so seeded route changes and cumulative score deltas are inspectable after the run.

The detector runner supports matrix inputs through environment variables:

```bash
DETECTOR_HEADLESS=true,false \
DETECTOR_CHANNEL=default,chrome \
DETECTOR_PERSISTENT=false,true \
node experiments/scripts/run-detectors.mjs
```

Seeded route planning and additive wait jitter:

```bash
node experiments/scripts/run-detectors.mjs \
  --seed exp-004-a \
  --route-mode seeded \
  --wait-jitter-ms 750
```

Explicit detector ordering for route A/B experiments:

```bash
node experiments/scripts/run-detectors.mjs \
  --detector-order deviceandbrowserinfo,areyouheadless,creepjs,sannysoft,pixelscan,rebrowser
```

Small seed sweep with an aggregate summary:

```bash
npm run benchmark:seeds -- --count 5 --seed-prefix exp-002 --wait-jitter-ms 750
```

Local behavioral lab with per-action checkpoints:

```bash
npm run benchmark:behavior
```

That local route walks through dedicated worker, shared worker, same-origin iframe, cross-origin iframe, and popup probes so action-level context transitions can be inspected without re-running the public detector suite after every click.

## External Lane

Bootstrap the local external-target catalog and `.env.local` template:

```bash
npm run benchmark:external:init
```

Plan the external lane with the local catalog:

```bash
npm run benchmark:external:proxy -- --server http://127.0.0.1:8080 --cohort proxy-cohort-a
npm run benchmark:external -- --list --include-disabled
npm run benchmark:external -- --dry-run --include-disabled
npm run benchmark:external:validate
npm run benchmark:external:validate -- --target managed-challenge-lab --strict
```

Update one local target without hand-editing JSON:

```bash
npm run benchmark:external:target -- \
  --target managed-challenge-lab \
  --url https://example.com/approved-route \
  --enable true \
  --approval approved \
  --owner maintainer-team \
  --proxy-cohort proxy-cohort-a
```

Turn on the popup plus cross-origin iframe validation after load:

```bash
npm run benchmark:external:target -- \
  --target managed-challenge-lab \
  --interaction-profile context-probes-v1
```

Compare `load-only` versus `context-probes-v1` in one run:

```bash
npm run benchmark:external:compare -- --target managed-challenge-lab
```

Challenge routes that must survive the interstitial before running probes:

```bash
npm run benchmark:external:clearance -- \
  --target managed-challenge-lab \
  --clearance-wait-ms 20000
```

Preserve a manually cleared session and replay it later:

```bash
npm run benchmark:external:clearance -- \
  --target managed-challenge-lab \
  --headless false \
  --clearance-wait-ms 120000 \
  --save-storage-state experiments/artifacts/external-benchmarks/manual-clearance-state.json

npm run benchmark:external:clearance -- \
  --target managed-challenge-lab \
  --storage-state experiments/artifacts/external-benchmarks/manual-clearance-state.json \
  --clearance-wait-ms 5000
```

Compare a manual cleared-browser report against one automation artifact:

```bash
npm run benchmark:external:manual-compare -- \
  --manual-report https://challenge.example.com/api/manual-reports/<report-id> \
  --automation-result /absolute/path/to/probe/result.json
```

Summarize several manual reports as a cohort:

```bash
npm run benchmark:external:manual-cohort -- \
  --manual-report https://challenge.example.com/api/manual-reports/<id-1>,https://challenge.example.com/api/manual-reports/<id-2> \
  --automation-result /absolute/path/to/probe/result.json
```

If you want a same-host post-clearance compare on the owned stand, run the dedicated target for that family:

```bash
npm run benchmark:external -- \
  --target <same-host-post-clearance-target-id> \
  --no-proxy \
  --config experiments/scripts/external-benchmark-targets.local.json
```

If challenge clearance only works in a real browser, use the handoff helper:

```bash
npm run benchmark:external:manual-handoff -- \
  --open-url https://challenge.example.com/clearance-gate-v1 \
  --hostname challenge.example.com \
  --route-id post-clearance-probes-v1 \
  --wait-ms 180000 \
  --compare-automation-result /absolute/path/to/probe/result.json
```

To replay a previously saved browser storage state through the non-browser request-control lane:

```bash
npm run benchmark:external:request-control -- \
  --target managed-challenge-lab \
  --storage-state experiments/artifacts/external-benchmarks/manual-clearance-state.json \
  --no-proxy
```

To convert a cookie export into a minimal Playwright storage-state file:

```bash
npm run benchmark:external:cookie-import -- \
  --input ~/Downloads/challenge-cookies.json \
  --hostname challenge.example.com \
  --output experiments/artifacts/external-benchmarks/imported-state.json
```

Capture a reduced host-relevant storage state from a live manually cleared Chrome tab through CDP:

```bash
open -na "Google Chrome" --args --remote-debugging-port=9222

npm run benchmark:external:cdp-state -- \
  --cdp-url http://127.0.0.1:9222 \
  --hostname challenge.example.com \
  --url-contains post-clearance-probes-v1 \
  --output experiments/artifacts/external-benchmarks/cdp-state.json \
  --summary experiments/artifacts/external-benchmarks/cdp-state-summary.md
```

Promote one target to live-ready and fail fast if anything is still missing:

```bash
npm run benchmark:external:target -- \
  --target managed-challenge-lab \
  --url https://owned-or-approved.example \
  --owner maintainer-team \
  --proxy-cohort proxy-cohort-a \
  --ready \
  --strict
```

## CI Signals

- `heuristics`: lightweight safety net for challenge heuristics, corpus replay, and negative-fixture false-positive checks.
- `verify`: broader project validation path for typecheck, Playwright tests, package smoke checks, and tarball inspection.
