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

Current baseline from this repo:

- `bot.sannysoft.com`: key stealth rows pass.
- `rebrowser-bot-detector`: improves from `5 red / 4 green / 1 neutral` in vanilla Playwright to `3 red / 6 green / 1 neutral` with stealth; remaining red checks are currently `sourceUrlLeak`, `mainWorldExecution`, and `viewport`.
- `creepjs`: improves from `94% like headless` to `56% like headless`; `stealth` is back to `100%`, but the headless score is still worse than the legacy stack.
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
