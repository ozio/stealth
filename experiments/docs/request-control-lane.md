# Request-Control Lane

This document turns `EXP-043` from a roadmap card into a concrete comparison protocol.

The purpose of the request-control lane is simple:

- tell whether an external target is reacting to browser behavior at all
- separate browser-surface stealth wins from request-layer or network-layer outcomes
- keep external challenge analysis honest when the browser and request client fail in the same way

Use this only on owned or explicitly approved targets.

## What The Lane Is

The request-control lane is a non-browser control client that hits the same target family as:

- vanilla Playwright
- stealth Playwright
- manual-browser or handoff flows

It should not execute page JavaScript, open a real browser context, or rely on browser-only storage surfaces.

It is a diagnostic lane, not a bypass tool.

## Main Question It Answers

If the request-control client and the browser runs fail in the same way, then the target may care mostly about:

- network position
- IP or ASN reputation
- TLS or JA4
- HTTP or transport shape
- server-side allowlists, denylists, or prior session history

If the request-control client fails clearly earlier or differently than the browser runs, then browser behavior or browser-surface coherence likely matters.

## Scope Rules

- Do not run this lane on unapproved third-party targets.
- Do not use it to brute-force or escalate against challenge pages.
- Prefer read-only or low-impact owned routes first.
- Do not reuse manual-browser tokens or cookies unless the owned stand explicitly allows that experiment.

## Minimal Variant Set

Every family does not need every variant, but this is the default comparison set:

| Variant | Purpose |
| --- | --- |
| `request-control-basic` | plain non-browser request path |
| `request-control-cookie-replay` | optional cookie continuity check on owned routes |
| `playwright-vanilla` | browser baseline without stealth |
| `playwright-stealth` | current package baseline |
| `manual-browser` | human reference if available |

## Minimum Evidence To Record

For each request-control run, capture:

- request URL
- method
- proxy or direct network path
- response status
- redirect chain
- final URL
- response headers of interest
- response body signature:
  challenge page, app page, interstitial, error page, redirect page
- any known challenge markers in returned HTML
- whether cookies were set
- whether the route progressed to the expected page family

Do not describe the lane as meaningful if the result is only "it got HTML".

## Suggested First Implementation Shape

Start with the smallest possible client:

1. a Node-based fetch client
2. optional redirect tracking
3. optional cookie jar for owned experiments
4. the same proxy cohort knobs used by the external benchmark lane where possible
5. a small summary JSON plus markdown output under `experiments/artifacts/external-benchmarks`

Current repo command:

```bash
npm run benchmark:external:request-control -- --target <target-id> --no-proxy
```

Replay an already-saved browser storage state on an owned route:

```bash
npm run benchmark:external:request-control -- \
  --target <target-id> \
  --storage-state experiments/artifacts/external-benchmarks/manual-clearance-state.json \
  --no-proxy
```

That path reuses the Playwright storage-state cookie set as a request-only continuity check. It is intentionally narrower than browser replay: the request-control lane only seeds cookies and does not attempt to restore localStorage, IndexedDB, or browser-only state.
It also filters the storage-state cookie list down to cookies that are actually applicable to the target URL, so summary counts do not confuse unrelated vendor cookies with target-relevant continuity state.

Import a host-only cookie export from a real browser after manual clearance:

```bash
npm run benchmark:external:cookie-import -- \
  --input ~/Downloads/challenge-oyaebu-cookies.json \
  --hostname challenge.oyaebu.ru \
  --output experiments/artifacts/external-benchmarks/oyaebu-imported-state.json
```

Accepted input shapes:

- Playwright storage-state JSON
- plain JSON cookie arrays copied from DevTools or cookie extensions
- Netscape `cookies.txt`

That importer is meant to keep the extraction workflow narrow and reviewable: only cookies relevant to the requested hostname are carried into the generated storage-state file.

If the route only clears in a normal Chrome session and you want a fuller live session snapshot than a manual cookie export, use the CDP capture helper:

```bash
open -na "Google Chrome" --args --remote-debugging-port=9222

npm run benchmark:external:cdp-state -- \
  --cdp-url http://127.0.0.1:9222 \
  --hostname challenge.oyaebu.ru \
  --url-contains post-clearance-probes-v1 \
  --output experiments/artifacts/external-benchmarks/oyaebu-cdp-state.json \
  --summary experiments/artifacts/external-benchmarks/oyaebu-cdp-state-summary.md
```

That path attaches to the live Chrome tab through `connectOverCDP()`, finds the matching page by hostname or URL fragment, and then writes a reduced host-relevant storage-state bundle from the actual cleared browser context.

Current fixture corpus references:

- checked-in snapshot: [external-challenge-corpus.md](./external-challenge-corpus.md)
- replay snapshot: [external-challenge-corpus-replay.md](./external-challenge-corpus-replay.md)
- short alias: `npm run check:heuristics`
- CI-friendly bundle: `npm run verify:heuristics`
- refresh command: `npm run benchmark:external:challenge-corpus:update`
- replay command: `npm run benchmark:external:challenge-corpus:replay:update`
- strict gate: `npm run benchmark:external:challenge-corpus:check`

The first version does not need:

- browser impersonation
- JS execution
- challenge solving
- complex header spoofing
- token minting

If the first version grows into "build a fake browser", the lane has lost its point.

## Comparison Protocol

Use this order unless the experiment needs something narrower:

1. run `request-control-basic`
2. run browser `vanilla`
3. run browser `stealth`
4. run `manual-browser` or `manual-handoff` if available
5. fill the external evaluation ledger

Key comparison questions:

- Which variant first sees a challenge page?
- Which variant reaches the final route?
- Which variant gets cookies or session continuity signals?
- Do the request-control and browser variants fail on the same boundary or different ones?
- Does post-clearance browser coherence explain the difference, or does the difference remain after browser drift is near zero?

## Interpretation Matrix

| Pattern | Likely read |
| --- | --- |
| request-control fails immediately, stealth browser succeeds | browser behavior or browser-surface coherence matters |
| request-control fails immediately, vanilla and stealth browser both fail the same way | network or target policy may dominate |
| request-control and vanilla fail, stealth succeeds | stealth layer likely matters |
| request-control succeeds farther than browser | browser-side leakage or session behavior may be the bottleneck |
| request-control and post-clearance browser both succeed, pre-clearance browser fails | challenge passage may depend on session continuity or browser-only decisioning |

These are hints, not proofs. Fill the blind-spot checklist before drawing strong conclusions.

## Owned-Target First-Pass Plan

The first owned-target plan for this repo should stay modest:

### Route Family

- `lab.oyaebu.ru/context-probes-v1`
- `challenge.oyaebu.ru/context-probes-v1`
- later, if useful:
  `challenge.oyaebu.ru/post-clearance-probes-v1`

### First Questions

1. Does `request-control-basic` get the same Cloudflare interstitial as pre-clearance browser automation?
2. Does `request-control-basic` differ between `lab` and `challenge` hostnames in the same way as browser automation?
3. Once automation reaches same-host post-clearance and has `Mismatch count: 0`, does the request-control lane still fail earlier?

### First Success Condition

A good first run is not "the request client got through".

A good first run means:

- the route family was exercised safely on the owned stand
- the result was logged in the external ledger
- the outcome changed how we interpret at least one existing `oyaebu` result

## Output Template

Use this block in the run note:

```md
## Request-Control Summary

- Client type:
- Target:
- Network path:
- Final status:
- Final URL:
- Redirect count:
- Challenge markers seen:
- Cookies set:
- Route progression:
- Comparison read:
```

## Relationship To Other Docs

- Use [external-evaluation-ledger.md](./external-evaluation-ledger.md) to record the run family.
- Use [external-evaluation-ledger-owned-example.md](./external-evaluation-ledger-owned-example.md) as the current interpretation baseline.
- Treat this lane as the practical next step for `EXP-043` in [benchmark-experiment-roadmap.md](./benchmark-experiment-roadmap.md).
