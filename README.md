# playwright-stealth

Modern stealth plugin support for current `playwright`, ported from the legacy `puppeteer-extra-plugin-stealth` evasions.

## Project layout

- `src/`: library source.
- `tests/`: local regression suite.
- `scripts/`: detector runners and report generation helpers.
- `benchmarks/`: legacy stack comparison harness.
- `docs/`: checked-in benchmark summaries.

## Ongoing Research

This repo is also set up for repeated stealth research runs, not just one-off fixes.

- `docs/research-loop.md`: the default agent workflow for hypothesis-driven runs.
- `docs/hypotheses.md`: the active queue and compact experiment log.
- `docs/benchmark-radar.md`: what we already measure and what should be added next.

## Install

```bash
npm install playwright
```

This package itself is set up as a library project in this repo. Rename the package before publishing if you need a unique npm name.

## Usage

```ts
import { chromium } from 'playwright'
import { addExtra, stealth } from 'playwright-stealth'

const browser = await addExtra(chromium).use(stealth()).launch({
  headless: true
})

const context = await browser.newContext()
const page = await context.newPage()
await page.goto('https://example.com')
```

Or use the convenience helper:

```ts
import { chromium } from 'playwright'
import { withStealth } from 'playwright-stealth'

const browser = await withStealth(chromium).launch()
```

## Migration

Old setup:

```ts
import { chromium } from 'playwright-extra'
import stealth from 'puppeteer-extra-plugin-stealth'

chromium.use(stealth())
```

New setup:

```ts
import { chromium } from 'playwright'
import { addExtra, stealth } from 'playwright-stealth'

const launcher = addExtra(chromium).use(stealth())
```

## Notes

- Chromium-focused: CDP-backed evasions such as user-agent override only apply on Chromium.
- `sourceurl` is kept as a no-op for config compatibility because Playwright does not expose Puppeteer's old identifying sourceURL path.
- The wrapper makes `context.newPage()` wait for page-level stealth hooks so CDP-based patches apply before the first navigation.

## Verification

Quick local regression suite:

```bash
npm test
```

Full verification loop:

```bash
npm run verify
```

External detector run with screenshots and JSON report:

```bash
npm run detectors
```

Artifacts are written to `artifacts/detectors/<timestamp>/`.
The checked-in summary lives in `docs/benchmarks.md`.

The detector runner supports matrix inputs through environment variables:

```bash
DETECTOR_HEADLESS=true,false \
DETECTOR_CHANNEL=default,chrome \
DETECTOR_PERSISTENT=false,true \
node scripts/run-detectors.mjs
```

Opt-in external challenge lane bootstrap:

```bash
npm run benchmark:external:init
```

That bootstrap now creates both `scripts/external-benchmark-targets.local.json` and `.env.local` if they do not already exist.

Planning the external lane with the local catalog:

```bash
npm run benchmark:external:proxy -- --server http://127.0.0.1:8080 --cohort proxy-cohort-a
npm run benchmark:external -- --list --include-disabled
npm run benchmark:external -- --dry-run --include-disabled
npm run benchmark:external:validate
npm run benchmark:external:validate -- --target cloudflare-owned-lab --strict
```

Updating one local target without hand-editing JSON:

```bash
npm run benchmark:external:target -- \
  --target cloudflare-owned-lab \
  --url https://example.com/owned-route \
  --enable true \
  --approval approved \
  --owner team-stealth \
  --proxy-cohort proxy-cohort-a
```

Promoting one target to live-ready and failing fast if anything is still missing:

```bash
npm run benchmark:external:target -- \
  --target cloudflare-owned-lab \
  --url https://owned-or-approved.example \
  --owner team-stealth \
  --proxy-cohort proxy-cohort-a \
  --ready \
  --strict
```

First live external run, after replacing local placeholder URLs with owned or approved targets:

```bash
BENCHMARK_PROXY_SERVER=http://127.0.0.1:8080 \
BENCHMARK_PROXY_USERNAME=my-user \
BENCHMARK_PROXY_PASSWORD=my-pass \
BENCHMARK_PROXY_COHORT=proxy-cohort-a \
npm run benchmark:external -- --target cloudflare-owned-lab
```

The runner prefers `scripts/external-benchmark-targets.local.json` when it exists and refuses live runs against disabled or placeholder `example.invalid` targets.
The checked-in `.env.example` shows the proxy variable names used by the external lane.
`benchmark:external:validate` now also tells you whether the current proxy config and proxy cohort make any live-ready target actually runnable.

Current baseline from this repo:

- `bot.sannysoft.com`: key stealth rows pass.
- `rebrowser-bot-detector`: improves from `5 red / 4 green / 1 neutral` in vanilla Playwright to `0 red / 9 green / 1 neutral` with stealth; the only remaining neutral is the safe `mainWorldExecution` path.
- `creepjs`: now reports `0% headless`, `6% like headless`, and `100% stealth` on the current public-detector route.
- `areyouheadless`: reports `You are not Chrome headless`.

Legacy parity notes are tracked in `docs/legacy-parity.md`.

## Tuning

```ts
const plugin = stealth({
  disabledEvasions: ['navigator.plugins'],
  evasionOptions: {
    'navigator.languages': {
      languages: ['de-DE', 'de']
    },
    'webgl.vendor': {
      vendor: 'Intel Inc.',
      renderer: 'Intel Iris OpenGL Engine'
    }
  }
})
```
