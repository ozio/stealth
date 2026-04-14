# Benchmark Radar

This file keeps the benchmark strategy explicit so future agent runs do not optimize only for the current three public pages.

## Current Baseline

| Benchmark | Type | Why it matters | Status |
| --- | --- | --- | --- |
| `bot.sannysoft.com` | classic fingerprint sanity check | Fast signal for `webdriver`, `plugins`, `chrome.*`, WebGL, and other old-but-still-useful surfaces. | integrated |
| `arh.antoinevastel.com/bots/areyouheadless` | compact headless detector | Good guardrail against obvious Chromium headless regressions. | integrated |
| `bot-detector.rebrowser.net` | automation-leak detector | High-signal checks for Playwright/Puppeteer execution leaks such as `Runtime.enable`, `__pwInitScripts`, default viewport, and UA-CH shape. | integrated |
| `abrahamjuliot.github.io/creepjs` | deep browser consistency test | Best current high-signal page in this repo for main-context and worker consistency drift. | integrated |

## Next Benchmarks To Add

| Benchmark | What it adds | Integration note |
| --- | --- | --- |
| [`deviceandbrowserinfo.com/are_you_a_bot`](https://deviceandbrowserinfo.com/are_you_a_bot) | Explicit fingerprint bot signals, iframe checks, CDP checks, worker inconsistency checks, and a separate behavioral bot test. | High priority next addition. |
| [`pixelscan.net`](https://pixelscan.net) | All-in-one fingerprint, bot, DNS, WebRTC, and proxy consistency view. | Useful as a wider “does the whole browser look coherent?” signal. |
| proxy-backed target suite | Real challenge pages such as Cloudflare or DataDome-backed flows. | Should live behind a separate opt-in harness because it adds proxy and site-flakiness concerns. |

## External Reference

The public [`techinz/browsers-benchmark`](https://github.com/techinz/browsers-benchmark) repo is useful as a map of broader benchmark categories: protection-system bypass, performance, reCAPTCHA, CreepJS, IP, and WebRTC leak checks.

## Selection Rules

- Keep the default detector set fast and public.
- Add heavier or flaky targets behind a separate opt-in path.
- Prefer benchmarks that can produce stable text or JSON artifacts.
- Do not optimize for a single public detector at the cost of obvious regressions elsewhere.
