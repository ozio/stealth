# Playwright Stealth

`@mr_ozio/playwright-stealth` is a stealth plugin for `playwright`. It patches common automation leaks in Chromium, applies fixes before the first navigation, and helps Playwright sessions look less synthetic on public bot detectors and real sites.

It focuses on the parts that usually matter in practice: request headers and client hints, worker contexts, Playwright-specific bindings, and browser surfaces that still light up on modern detection pages.

## Requirements

- Node.js `>=18`
- `playwright` `^1.59.1`
- ESM-only package surface via `import`, not CommonJS `require()`
- Chromium-focused stealth coverage; non-Chromium browsers can still use the wrapper, but CDP-backed evasions only apply on Chromium

## Benchmarks

Checked-in benchmark snapshot from this repo, last updated on `2026-04-15`:

| Detector | Baseline | `@mr_ozio/playwright-stealth` |
| --- | --- | --- |
| Rebrowser bot detector | vanilla Playwright: `5 red / 4 green / 1 neutral` | `0 red / 9 green / 1 neutral` |
| AreYouHeadless | fresh headless Chromium is detected | `You are not Chrome headless` |
| Device & Browser Info | baseline not tracked | `You are human! (0 signals)` |
| Pixelscan bot check | baseline not tracked | `You're Definitely a Human (0 signals)` |
| CreepJS headless line | previous reference: `50% like headless` | `0% headless`, `6% like headless`, `100% stealth` |
| Sannysoft key rows | baseline passes key rows | current package also passes key rows |

What that means in practice:

- It closes the obvious fresh-Playwright leaks that public detectors still catch.
- It stays clean on the important Sannysoft and AreYouHeadless checks.
- It performs strongly on the current Rebrowser and CreepJS routes.

Treat this table as a reproducible snapshot, not a standing promise that every detector will stay unchanged over time.

Full checked-in comparison: [benchmark docs](./docs/benchmarks.md)

## What This Package Covers

The package is built around the leaks that still show up in real Playwright runs.

- First-request correctness: the package fixes the very first document request, modern UA-CH headers, `fullVersionList`, and `Accept-Language`, so pages do not see a patched JS surface with stale network headers. Basis: [`tests/network.spec.ts`](./tests/network.spec.ts)
- Real Playwright lifecycle coverage: stealth is bound through `browser.newPage()`, `browser.newContext()`, `launchPersistentContext()`, `connect()`, and `connectOverCDP()` paths, instead of assuming a Puppeteer-style plugin lifecycle. Basis: [`src/add-extra.ts`](./src/add-extra.ts), [`tests/network.spec.ts`](./tests/network.spec.ts), [`tests/stealth.spec.ts`](./tests/stealth.spec.ts)
- Worker coverage: dedicated workers, shared workers, service workers, and worker blobs inherit the stealth payload instead of leaking a cleaner browser surface only on the main page. Basis: [`src/stealth/workers.ts`](./src/stealth/workers.ts), [`tests/workers.spec.ts`](./tests/workers.spec.ts)
- Playwright binding hardening: it hides obvious Playwright globals and makes `context.exposeFunction()` bindings look much less synthetic, including non-enumerable bindings and native-looking `toString()`. Basis: [`src/stealth/expose-function.ts`](./src/stealth/expose-function.ts), [`tests/stealth.spec.ts`](./tests/stealth.spec.ts)
- Cleaner stack traces: it strips `UtilityScript` and related evaluation frames from page-visible errors, which are specific to Playwright's execution model rather than old Puppeteer fingerprints. Basis: [`src/stealth.ts`](./src/stealth.ts), [`tests/stealth.spec.ts`](./tests/stealth.spec.ts)
- Updated headless-adjacent surfaces: beyond classic `webdriver` and `navigator.plugins`, it also normalizes modern surfaces like speech voices, device memory, screen and outer window dimensions, PDF viewer exposure, media state, and more. Basis: [`tests/stealth.spec.ts`](./tests/stealth.spec.ts)

## Install

```bash
npm install playwright @mr_ozio/playwright-stealth
```

## Usage

```ts
import { chromium } from 'playwright'
import { stealth } from '@mr_ozio/playwright-stealth'

const browser = await stealth(chromium).launch({
  headless: true
})

const context = await browser.newContext()
const page = await context.newPage()
await page.goto('https://example.com')
```

With `playwright-extra`:

```ts
import { chromium } from 'playwright-extra'
import { StealthPlugin } from '@mr_ozio/playwright-stealth'

chromium.use(StealthPlugin())

const browser = await chromium.launch({
  headless: true
})
```

## Notes

- `stealth(chromium, options)` is the native Playwright wrapper API.
- `StealthPlugin(options)` is the explicit plugin factory for `playwright-extra` and `chromium.use(...)`.
- `sourceurl` is kept as a no-op for config compatibility because Playwright does not expose Puppeteer's old identifying sourceURL path.
- The wrapper makes `context.newPage()` wait for page-level stealth hooks so CDP-based patches apply before the first navigation.

## Tuning

```ts
import { chromium } from 'playwright'
import { stealth } from '@mr_ozio/playwright-stealth'

const browser = await stealth(chromium, {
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
}).launch()
```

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
The checked-in summary lives in [benchmark docs](./docs/benchmarks.md).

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
npm run benchmark:external:validate -- --target managed-challenge-lab --strict
```

Updating one local target without hand-editing JSON:

```bash
npm run benchmark:external:target -- \
  --target managed-challenge-lab \
  --url https://example.com/approved-route \
  --enable true \
  --approval approved \
  --owner maintainer-team \
  --proxy-cohort proxy-cohort-a
```

Promoting one target to live-ready and failing fast if anything is still missing:

```bash
npm run benchmark:external:target -- \
  --target managed-challenge-lab \
  --url https://owned-or-approved.example \
  --owner maintainer-team \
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
npm run benchmark:external -- --target managed-challenge-lab
```

The runner prefers `scripts/external-benchmark-targets.local.json` when it exists and refuses live runs against disabled or placeholder `example.invalid` targets.
The checked-in `.env.example` shows the proxy variable names used by the external lane.
`benchmark:external:validate` now also tells you whether the current proxy config and proxy cohort make any live-ready target actually runnable.

## Roadmap

This repo is also set up for repeatable stealth experiments, not just one-off fixes.

- [`docs/research-loop.md`](./docs/research-loop.md): the default workflow for focused hypothesis-driven runs.
- [`docs/hypotheses.md`](./docs/hypotheses.md): the active queue and compact experiment log.
- [`docs/benchmark-radar.md`](./docs/benchmark-radar.md): what is already measured and what should be added next.

## Community

- [Contributing](./CONTRIBUTING.md)
- [Security policy](./SECURITY.md)
- [Code of conduct](./CODE_OF_CONDUCT.md)
- [Changelog](./CHANGELOG.md)

## License

MIT. See [LICENSE](./LICENSE).
