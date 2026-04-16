# Owned-Target Request-Control First Pass

Date: 2026-04-16  
Owner: Codex

This note records the first live `request-control` comparison on the current owned-target stand.
The checked-in artifact names and hostnames in this first pass still use the historical `oyaebu` identifiers.

Related docs:

- [request-control-lane.md](./request-control-lane.md)
- [owned-target-run-note-template.md](./owned-target-run-note-template.md)
- [external-evaluation-ledger-owned-example.md](./external-evaluation-ledger-owned-example.md)

## Goal

Test whether a non-browser client sees the same challenge boundary as browser automation on the current owned-target stand.

## Commands

Load-only family:

```bash
npm run benchmark:external:request-control -- \
  --target oyaebu-lab-load-only,oyaebu-challenge-load-only \
  --no-proxy
```

Artifacts:

- `experiments/artifacts/external-benchmarks/2026-04-15T18-47-20-757Z/2026-04-15T18-47-20-757Z`

Probe family:

```bash
npm run benchmark:external:request-control -- \
  --target oyaebu-lab-stand-probes,oyaebu-challenge-stand-probes \
  --no-proxy
```

Artifacts:

- `experiments/artifacts/external-benchmarks/2026-04-15T18-47-33-567Z/2026-04-15T18-47-33-567Z`

Time-aligned browser rerun:

```bash
npm run benchmark:external -- \
  --target oyaebu-lab-stand-probes,oyaebu-challenge-stand-probes \
  --no-proxy
```

Artifacts:

- `experiments/artifacts/external-benchmarks/2026-04-15T18-48-45-847Z/2026-04-15T18-48-45-847Z`

Clearance-gate family:

```bash
npm run benchmark:external:request-control -- \
  --target oyaebu-challenge-clearance-gate \
  --no-proxy

npm run benchmark:external -- \
  --target oyaebu-challenge-clearance-gate \
  --no-proxy
```

Artifacts:

- `experiments/artifacts/external-benchmarks/2026-04-15T18-50-22-724Z/2026-04-15T18-50-22-724Z`
- `experiments/artifacts/external-benchmarks/2026-04-15T18-54-21-192Z/2026-04-15T18-54-21-192Z`

Storage-state replay family:

```bash
npm run benchmark:external:clearance -- \
  --target oyaebu-challenge-clearance-gate \
  --headless false \
  --clearance-wait-ms 120000 \
  --save-storage-state experiments/artifacts/external-benchmarks/oyaebu-clearance-state.json \
  --no-proxy

npm run benchmark:external:request-control -- \
  --target oyaebu-challenge-clearance-gate \
  --storage-state experiments/artifacts/external-benchmarks/oyaebu-clearance-state.json \
  --no-proxy
```

Artifacts:

- `experiments/artifacts/external-benchmarks/2026-04-15T19-25-21-152Z/2026-04-15T19-25-21-152Z`
- `experiments/artifacts/external-benchmarks/2026-04-15T19-33-07-649Z/2026-04-15T19-33-07-649Z`

Manual browser cookie replay family:

```bash
npm run benchmark:external:cookie-import -- \
  --input experiments/artifacts/external-benchmarks/challenge-oyaebu-cookies.json \
  --hostname challenge.oyaebu.ru \
  --output experiments/artifacts/external-benchmarks/oyaebu-imported-state.json

npm run benchmark:external:request-control -- \
  --target oyaebu-challenge-clearance-gate \
  --storage-state experiments/artifacts/external-benchmarks/oyaebu-imported-state.json \
  --no-proxy
```

Artifacts:

- `experiments/artifacts/external-benchmarks/oyaebu-imported-state-summary.md`
- `experiments/artifacts/external-benchmarks/2026-04-15T22-37-15-676Z/2026-04-15T22-37-15-676Z`

## Fast Outcome Table

| Variant | Target | HTTP | Challenge seen | Final route reached | Notes |
| --- | --- | --- | --- | --- | --- |
| `request-control-basic` | `oyaebu-lab-load-only` | `200` | no | yes | plain HTML returned |
| `request-control-basic` | `oyaebu-challenge-load-only` | `200` | no | yes | plain HTML returned |
| `request-control-basic` | `oyaebu-lab-stand-probes` | `200` | no | yes | plain HTML returned |
| `request-control-basic` | `oyaebu-challenge-stand-probes` | `200` | no | yes | plain HTML returned |
| `request-control-basic` | `oyaebu-challenge-clearance-gate` | `403` | yes | no | localized Cloudflare interstitial |
| `request-control-storage-state` | `oyaebu-challenge-clearance-gate` | `403` | yes | no | storage state had `64` cookies total but only `1` applicable cookie for `challenge.oyaebu.ru` |
| `request-control-manual-cookie` | `oyaebu-challenge-clearance-gate` | `403` | yes | no | imported real-browser cookie export reduced to one host-relevant `cf_clearance` cookie, but the gate still returned the Cloudflare interstitial |
| `playwright-stealth` | `oyaebu-lab-stand-probes` | `200` | no | yes | fresh same-window browser rerun also reached final HTML |
| `playwright-stealth` | `oyaebu-challenge-stand-probes` | `200` | no | yes | fresh same-window browser rerun also reached final HTML |
| `playwright-stealth` | `oyaebu-challenge-clearance-gate` | `200` page load on challenge route | yes | no | localized Cloudflare interstitial now detected correctly in the live summary |

## Comparison Read

The key comparison changed during this pass.

At first, `request-control` on `challenge.oyaebu.ru/context-probes-v1` looked important because older browser notes had shown a Cloudflare interstitial there.

But the fresh same-window stealth browser rerun also reached final HTML on the same route.

So the strongest current read is:

- the older interstitial on `challenge.oyaebu.ru/context-probes-v1` was not a stable route property
- the direct current path for both `request-control` and stealth browser reaches final HTML on both `lab` and `challenge` stand-probe routes
- the `clearance-gate` family remains a better direct-path boundary because both lanes still land on the Cloudflare challenge surface before any manual clearance step
- the `oyaebu` stand still remains useful, but this particular route family no longer demonstrates a stable browser-versus-request split

## What This Changes

This first pass rules out two lazy interpretations:

- "the `challenge.oyaebu.ru/context-probes-v1` route is universally challenge-gated for every non-manual client"
- "request-control currently succeeds where stealth browser currently fails on this exact route family"

On the current direct-network setup, both lanes reached final HTML.

By contrast, `oyaebu-challenge-clearance-gate` still gives a useful challenge boundary:

- `request-control` gets `403` plus a localized Cloudflare interstitial
- `playwright-stealth` also lands on the localized Cloudflare interstitial
- the external browser lane now labels that page as `cloudflare` in `summary.md` instead of silently reporting `none`

That shifts the next question upward:

- which `oyaebu` route family still offers a stable decision boundary worth measuring, if any?

## Blind Spots Still Open

- no proxy-parity run yet
- no cross-day repeat
- the current direct same-minute browser rerun is now available, but proxy-parity and cross-day reruns are still missing
- no explicit TLS or JA4 logging in the repo

## Storage-State Replay Read

The first storage-state replay produced a useful negative result, but not yet the one we ultimately want.

- the headed clearance run in `2026-04-15T19-25-21-152Z` timed out on the Cloudflare interstitial and never reached a post-clearance route
- the saved state file contained `64` cookies overall, but only `1` was actually applicable to `https://challenge.oyaebu.ru/clearance-gate-v1`
- that one applicable cookie was `cf_chl_rc_ni`, which still looks like challenge-stage state rather than a real post-clearance continuity token
- the filtered replay in `2026-04-15T19-33-07-649Z` therefore stayed on the same `403` Cloudflare interstitial with `Applicable seed cookies: 1`

So the current read is not "cookie-only continuity is insufficient."

The current read is narrower:

- the saved state was not a successful cleared-browser state for `challenge.oyaebu.ru`
- this replay compared challenge-stage request state against challenge-stage browser state
- a real post-clearance replay still needs a state file that actually contains target-relevant cleared-session cookies

The manual browser cookie import moved this one step farther:

- the imported state now contains exactly one host-relevant cookie: `cf_clearance` for `.oyaebu.ru`
- replaying that reduced real-browser cookie state still returned `403` and the Cloudflare interstitial
- so the gate is not unlocked by cookie continuity alone, at least not by the exported `cf_clearance` cookie without the rest of the real browser session

That is the first strong checked-in signal that `challenge.oyaebu.ru/clearance-gate-v1` depends on something more than just a surviving host clearance cookie.

## Manual Browser Cookie Path

If `challenge.oyaebu.ru` clears only in a normal user browser, the safer next path is:

1. clear the route manually in that browser
2. export only cookies for `challenge.oyaebu.ru`
3. import them into a minimal storage-state file
4. replay that reduced state through `request-control`

Example:

```bash
npm run benchmark:external:cookie-import -- \
  --input ~/Downloads/challenge-oyaebu-cookies.json \
  --hostname challenge.oyaebu.ru \
  --output experiments/artifacts/external-benchmarks/oyaebu-imported-state.json

npm run benchmark:external:request-control -- \
  --target oyaebu-challenge-clearance-gate \
  --storage-state experiments/artifacts/external-benchmarks/oyaebu-imported-state.json \
  --no-proxy
```

The point of this path is not to copy an entire browser profile. It is to ask the narrowest useful question:

- if a real manually cleared browser yields one or two host-relevant cookies, does request-only continuity get past the gate?

If we need more than exported cookies but still want to avoid copying the whole browser profile, the next stronger path is CDP capture from a live manually cleared Chrome tab:

```bash
open -na "Google Chrome" --args --remote-debugging-port=9222

npm run benchmark:external:cdp-state -- \
  --cdp-url http://127.0.0.1:9222 \
  --hostname challenge.oyaebu.ru \
  --url-contains post-clearance-probes-v1 \
  --output experiments/artifacts/external-benchmarks/oyaebu-cdp-state.json \
  --summary experiments/artifacts/external-benchmarks/oyaebu-cdp-state-summary.md
```

That should let us test a fuller reduced state from the real cleared browser context, not just an exported `cf_clearance` cookie.

## Recommended Next Move

Pick a route family on `oyaebu` that still has a stable outcome split, then repeat the same back-to-back browser and request-control comparison there.

If no such split remains on the current direct path, move the next `EXP-043` pass to:

- a proxy-backed family
- the `clearance-gate` family with browser storage-state capture plus `request-control --storage-state ...` replay after manual clearance
- or a new owned route designed to preserve a stronger decision boundary

## Next Live Pass Sketch

Capture a manually cleared browser state once:

```bash
npm run benchmark:external:clearance -- \
  --target oyaebu-challenge-clearance-gate \
  --headless false \
  --clearance-wait-ms 120000 \
  --save-storage-state experiments/artifacts/external-benchmarks/oyaebu-clearance-state.json \
  --no-proxy
```

Then replay only the cookie continuity through the request-control lane:

```bash
npm run benchmark:external:request-control -- \
  --target oyaebu-challenge-clearance-gate \
  --storage-state experiments/artifacts/external-benchmarks/oyaebu-clearance-state.json \
  --no-proxy
```

That pair should give the cleanest first read on whether `oyaebu` post-clearance continuity depends on:

- full browser state and browser-side decisioning
- or just the surviving clearance cookie set
