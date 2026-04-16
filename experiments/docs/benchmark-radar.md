# Benchmark Radar

This file keeps the benchmark strategy explicit so future agent runs do not optimize only for the current public detector route.

## Current Baseline

| Benchmark | Type | Why it matters | Status |
| --- | --- | --- | --- |
| `bot.sannysoft.com` | classic fingerprint sanity check | Fast signal for `webdriver`, `plugins`, `chrome.*`, WebGL, and other old-but-still-useful surfaces. | integrated |
| `arh.antoinevastel.com/bots/areyouheadless` | compact headless detector | Good guardrail against obvious Chromium headless regressions. | integrated |
| `bot-detector.rebrowser.net` | automation-leak detector | High-signal checks for Playwright/Puppeteer execution leaks such as `Runtime.enable`, `__pwInitScripts`, default viewport, and UA-CH shape. | integrated |
| `abrahamjuliot.github.io/creepjs` | deep browser consistency test | Best current high-signal page in this repo for main-context and worker consistency drift. | integrated |
| [`deviceandbrowserinfo.com/are_you_a_bot`](https://deviceandbrowserinfo.com/are_you_a_bot) | fingerprint bot test | Explicit fingerprint, iframe, CDP, and worker-consistency signals that catch leaks the older four pages can miss. | integrated |
| [`pixelscan.net`](https://pixelscan.net/bot-check) | all-in-one fingerprint and bot scan | Wider consistency view for navigator, webdriver, CDP, user-agent, and proxy-adjacent signals. | integrated |

## Opt-In And External Lanes

| Benchmark | What it adds | Integration note |
| --- | --- | --- |
| proxy-backed target suite | Real challenge pages such as Cloudflare or DataDome-backed flows. | Now scaffolded behind `npm run benchmark:external`; the runner prefers a local non-git catalog and keeps the checked-in example catalog disabled until we plug in owned or explicitly approved targets plus a proxy cohort. |

## Blind Spots And Missing Lanes

| Gap | Why it matters | Current status |
| --- | --- | --- |
| edge and network decisioning | Many commercial systems score on signals this repo does not directly control, such as TLS or JA4, HTTP/2 shape, IP or ASN reputation, and cross-site threat intelligence. | explicitly out of scope for the package surface; should be measured in the external lane |
| request-bot control runs | A non-browser control helps show whether a target is reacting to browser stealth at all, instead of mostly reacting to network position, allowlists, or generic request heuristics. | integrated via `benchmark:external:request-control`; now part of the owned-target evaluation toolbox |
| heuristic false-positive guardrail | Challenge heuristics can silently drift into matching benign vendor mentions unless there is a dedicated regression corpus. | integrated via the external challenge corpus, replay snapshots, and strict `check:heuristics` / `verify:heuristics` paths |
| owned honeysite or black-box evasion harness | Public detector pages are useful, but they are not the same as measuring evasion rate, false-positive cost, and drift on a target we control. | planned, not yet integrated |
| time-aware persona drift tracking | Static compare artifacts already help, but many anti-bot systems care about cross-step or cross-day consistency more than one perfect snapshot. | partially covered by checkpoints and manual compare; longer-horizon lane still missing |

## External Reference

The public [`techinz/browsers-benchmark`](https://github.com/techinz/browsers-benchmark) repo is useful as a map of broader benchmark categories: protection-system bypass, performance, reCAPTCHA, CreepJS, IP, and WebRTC leak checks.

Useful supporting references, even when they are not direct benchmark targets for this repo:

- `FoxIO JA4` and `JA4DB` as references for request-layer and TLS fingerprinting work.
- `BotD`, `fpScanner`, and similar client-side tools as sanity checks for obvious automation leaks.
- `OpenWPM` and `VisibleV8` as instrumentation references when we need to inspect third-party anti-bot scripts rather than only score against them.
- `BORDaR` and `BeCAPTCHA-Mouse` as reminders that behavioral realism and evasiveness can be studied with datasets, not only live detector pages.
- `experiments/docs/external-evaluation-ledger.md` as the house template for recording decision-boundary reads and network blind spots on external runs.

## Selection Rules

- Keep the default detector set fast and public.
- Add heavier or flaky targets behind a separate opt-in path.
- Prefer benchmarks that can produce stable text or JSON artifacts.
- Do not optimize for a single public detector at the cost of obvious regressions elsewhere.
- Keep external challenge targets disabled by default unless the route and proxy setup are explicitly approved for the run.
- Name cross-layer blind spots explicitly instead of silently folding them into one browser-only stealth score.
