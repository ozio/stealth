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

## External Reference

The public [`techinz/browsers-benchmark`](https://github.com/techinz/browsers-benchmark) repo is useful as a map of broader benchmark categories: protection-system bypass, performance, reCAPTCHA, CreepJS, IP, and WebRTC leak checks.

## Selection Rules

- Keep the default detector set fast and public.
- Add heavier or flaky targets behind a separate opt-in path.
- Prefer benchmarks that can produce stable text or JSON artifacts.
- Do not optimize for a single public detector at the cost of obvious regressions elsewhere.
- Keep external challenge targets disabled by default unless the route and proxy setup are explicitly approved for the run.
