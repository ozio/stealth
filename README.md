# Playwright Stealth

[![CI](https://github.com/ozio/stealth/actions/workflows/ci.yml/badge.svg)](https://github.com/ozio/stealth/actions/workflows/ci.yml)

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

Full checked-in comparison: [benchmark docs](./experiments/docs/benchmarks.md)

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

Keep the package-level checks in the root README:

```bash
npm run check
npm test
npm run smoke:package
```

For the detector, heuristics, and owned-target research workflow, see [experiments/docs/verification.md](./experiments/docs/verification.md).

## Roadmap

This repo is also set up for repeatable stealth experiments, not just one-off fixes.

- [`experiments/docs/research-loop.md`](./experiments/docs/research-loop.md): the default workflow for focused hypothesis-driven runs.
- [`experiments/docs/hypotheses.md`](./experiments/docs/hypotheses.md): the active queue and compact experiment log.
- [`experiments/docs/benchmark-radar.md`](./experiments/docs/benchmark-radar.md): what is already measured and what should be added next.
- [`experiments/docs/verification.md`](./experiments/docs/verification.md): the heavier detector, heuristics, and owned-target verification workflow.
- [`experiments/docs/benchmark-experiment-roadmap.md`](./experiments/docs/benchmark-experiment-roadmap.md): the broader experiment backlog, ordered by what should build trust and insight next.
- [`experiments/docs/external-evaluation-ledger.md`](./experiments/docs/external-evaluation-ledger.md): a practical template for external run families, blind-spot checklists, and honeysite-style evaluation notes.
- [`experiments/docs/external-evaluation-ledger-owned-example.md`](./experiments/docs/external-evaluation-ledger-owned-example.md): a worked example based on the current owned-target challenge and post-clearance runs.
- [`experiments/docs/external-challenge-corpus.md`](./experiments/docs/external-challenge-corpus.md): the checked-in snapshot of current challenge fixtures by vendor, locale, and page class.
- [`experiments/docs/external-challenge-corpus-replay.md`](./experiments/docs/external-challenge-corpus-replay.md): the checked-in replay snapshot comparing fixture `expectedIndicators` against the current detection heuristics.
- [`experiments/docs/request-control-lane.md`](./experiments/docs/request-control-lane.md): the protocol for adding a non-browser control client to external target families.
- [`experiments/docs/owned-target-run-note-template.md`](./experiments/docs/owned-target-run-note-template.md): a copyable run note template for the next owned-target family.

## Community

- [Contributing](./CONTRIBUTING.md)
- [Security policy](./SECURITY.md)
- [Code of conduct](./CODE_OF_CONDUCT.md)
- [Changelog](./CHANGELOG.md)

## License

MIT. See [LICENSE](./LICENSE).
