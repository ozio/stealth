# External Evaluation Ledger Example: Owned Target Stand

This is a worked example of [external evaluation ledger](./external-evaluation-ledger.md) filled from already documented owned-target runs.

It is intentionally based only on outcomes already captured in [experiments/docs/hypotheses.md](./hypotheses.md), [README.md](../../README.md), and the referenced artifact summaries. The current checked-in artifacts happen to use the `oyaebu` hostnames; where the repo does not yet have hard evidence, the field is marked `unknown`.

## Why This Example Matters

The `oyaebu` stand is useful because it already shows two different stories:

- browser-surface coherence can be excellent on the post-clearance route
- challenge outcomes before clearance can still differ in ways that are not explained by page-surface drift alone

That makes it a good example for `EXP-041`, `EXP-042`, and `EXP-045`.

## External Run Family Ledger

- Run family: mixed `oyaebu` external validation families from 2026-04-15 to 2026-04-16
- Date: 2026-04-16
- Owner: Codex
- Target id: `oyaebu-lab-post-clearance-probes`, `oyaebu-challenge-post-clearance-probes`, `oyaebu-challenge-clearance-gate`
- Target URL family: `lab.oyaebu.ru` and `challenge.oyaebu.ru`
- Owned or explicitly approved: owned stand
- Route type: mixed
- Goal: separate browser-surface progress from challenge-boundary progress
- Hypothesis: once the route reaches the same-host post-clearance page, browser coherence is strong enough that remaining failures are more likely session, challenge, or edge-shaped than page-shaped

### Variants

| Variant | Description | Network cohort | Browser state | Result artifact |
| --- | --- | --- | --- | --- |
| `stealth-lab-host` | automation on `lab.oyaebu.ru/context-probes-v1` | local / direct on owned stand | fresh automation state | documented in `H-020` |
| `stealth-challenge-host` | automation on `challenge.oyaebu.ru/context-probes-v1` on the direct owned stand | local / direct on owned stand | fresh automation state | older result documented in `H-020`; fresh rerun now documented in `H-026` |
| `manual-browser` | real browser report on `challenge.oyaebu.ru/post-clearance-probes-v1` | user browser network path | real cleared browser | documented in `H-022`, `H-024`, `H-014` |
| `stealth-same-host-post-clearance` | automation on `challenge.oyaebu.ru/post-clearance-probes-v1` | local / direct on owned stand | fresh automation state | `experiments/artifacts/external-benchmarks/2026-04-15T16-35-00-010Z` and compare family `2026-04-15T16-35-15-571Z` |
| `saved-state` | replayed cleared state | unknown | not yet documented on the live stand | none yet |
| `request-control` | non-browser control client on direct owned-host runs | local / direct on owned stand | no browser state | `experiments/artifacts/external-benchmarks/2026-04-15T18-47-20-757Z` and `experiments/artifacts/external-benchmarks/2026-04-15T18-47-33-567Z` |

### Browser Coherence Summary

| Variant | Page drift | Worker drift | Cross-context drift | Persona mismatch count | Notes |
| --- | --- | --- | --- | --- | --- |
| `stealth-lab-host` | low by the end of the manual-handoff flow | unknown | popup and iframe probes reported clean in context-probes runs | `0` against the current manual-handoff baseline | `H-024` says the handoff produced `Persona mismatch count: 0` against the current `oyaebu-lab-post-clearance-probes` automation artifact |
| `stealth-challenge-host` | none observed on the fresh direct rerun | unknown | no fresh interaction-profile rerun in this pass, but the page itself reached final HTML | n/a in the direct rerun | `H-026` direct rerun reached final HTML on `challenge.oyaebu.ru/context-probes-v1`; older `H-020` interstitial should now be treated as time-varying evidence rather than the current stable baseline |
| `manual-browser` | baseline | baseline | baseline | baseline | real cleared-browser reference |
| `stealth-same-host-post-clearance` | none observed in the final compare | none observed in the final compare | none observed in the final compare | `0` | `H-014` reports `Mismatch count: 0` on same host and same route |
| `saved-state` | unknown | unknown | unknown | unknown | lane exists, but no checked-in live result is documented here |
| `request-control` | n/a | n/a | n/a | n/a | direct request-control runs on both `load-only` and `context-probes-v1` reached final HTML on the owned stand; no browser-surface persona applies |

Additional cohort note:

- Later same-host manual reports widened the real-browser sample without changing the core read. An iPhone `CriOS` report (`236d1925-ff5d-4dd2-92ed-aca13c87debd`, created `2026-04-15T18:51:31.580Z`) and a Windows Chrome report (`b49b5a8d-c621-4e56-9ce8-0a7cd6342c01`, created `2026-04-15T18:53:10.986Z`) both stayed at `Persona mismatch count: 7` against the current `oyaebu-challenge-post-clearance-probes` automation artifact. That means the `Mismatch count: 0` result is still best read as one well-matched desktop Chromium cluster, not as generic parity across all real post-clearance browsers.

### Challenge And Session Outcomes

| Variant | Challenge outcome | First challenge step | Cleared | Session survival | Final route reached | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| `stealth-lab-host` | no challenge observed | none | yes | yes | yes | `H-020` says `lab.oyaebu.ru/context-probes-v1` stayed challenge-free and completed `2/2` interaction steps cleanly |
| `stealth-challenge-host` | none on the current direct rerun | none | yes | yes | yes | fresh rerun under `experiments/artifacts/external-benchmarks/2026-04-15T18-48-45-847Z` reached final HTML; older interstitial result is now historical, not the current route baseline |
| `manual-browser` | challenge can be cleared by a real browser | unknown | yes | yes | yes | manual reports were captured after clearance on the post-clearance route |
| `stealth-same-host-post-clearance` | no challenge observed on the direct post-clearance route | none | yes | yes | yes | `H-014` says the same-host automation run stayed challenge-free and completed `context-probes-v1 (2/2 ok)` |
| `saved-state` | unknown | unknown | unknown | unknown | unknown | no checked-in live example yet |
| `request-control` | no challenge observed on the current direct runs | none | yes for the tested direct routes | yes | yes | first pass reached `load-only` and `context-probes-v1` on both `lab` and `challenge` hostnames without an interstitial |

### Decision Boundary Read

- Browser-surface evidence:
  Same-host post-clearance compare reached `Mismatch count: 0`, which is the strongest signal in the repo that the default desktop Chromium persona can be believable once the session is on the right page and host.
- Cohort boundary evidence:
  Newer same-host Windows Chrome and iPhone `CriOS` reports both diverged on the exact same persona fields (`navigator.userAgent`, `navigator.languages`, and UA-CH metadata), which reinforces that the current baseline is intentionally narrow rather than “browser average.”
- Session-history evidence:
  The repo already needed manual handoff and explicit post-clearance workflows, which suggests that getting into the cleared state is a distinct problem from matching the final browser surface.
- Network or proxy evidence:
  The new direct request-control runs reached both `challenge.oyaebu.ru/load-only` and `challenge.oyaebu.ru/context-probes-v1` with `200` and no challenge indicators. That reduces the chance that the challenge hostname itself is simply blocking every non-manual client on the current direct path, but it still does not isolate proxy or TLS-level effects.
- Edge or vendor-intel evidence:
  The repo now has conflicting observations across time for `challenge.oyaebu.ru/context-probes-v1`: an older run stayed on the interstitial, while the fresh direct rerun reached final HTML. That points toward a time-varying challenge policy on the stand rather than a clean stable boundary on this route alone.
- Unknowns that still block interpretation:
  proxy-parity request-control runs, saved-state replay on the live stand, explicit TLS or JA4 observations, explicit proxy-health ledger for the challenge runs, and a fresh same-window browser rerun for the exact same target.
- Provisional read:
  `mixed`, but the `challenge/context-probes-v1` route should no longer be treated as the primary stable evidence for a browser-versus-request split. The stronger current evidence is still the post-clearance browser-surface parity work, while pre-clearance behavior on this route family now looks time-varying.

## Network Blind-Spot Checklist

| Factor | Controlled | Observed | Unknown | Notes |
| --- | --- | --- | --- | --- |
| TLS or JA4 profile |  |  | yes | still not logged in the checked-in notes |
| HTTP/2 signature or priority behavior |  |  | yes | still not logged in the checked-in notes |
| IP reputation | partial | partial |  | direct request-control runs on the owned stand succeeded on both hostnames, so the current direct path is at least not trivially blocked |
| ASN reputation |  |  | yes | not recorded |
| geolocation consistency |  |  | yes | not recorded |
| proxy health and stability | partial | partial |  | direct request-control runs succeeded, but proxy-backed parity is still untested |
| proxy cohort alignment |  |  | yes | not recorded for this worked example |
| cookie or token continuity | partial | partial |  | manual handoff and storage-state flows exist, but only parts of that story are documented in checked-in results |
| vendor-side historical reputation |  |  | yes | opaque by design |
| target-side allowlists or denylists | partial |  | partial | owned stand knowledge exists, but the exact policy is not part of this repo snapshot |

Interpretation rule applied here:

- the request-control lane reduced one major unknown, but there are still too many transport and proxy unknowns to call the pre-clearance browser result a pure browser-stealth miss

## Persona Drift Timeline

| Checkpoint | Variant | Interval | Drifted fields | Contexts affected | Challenge pressure changed | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| first manual compare | `stealth` vs `manual-browser` | same-day | `languages`, `architecture`, `platformVersion`, UA-CH brand or version shape | page plus UA-CH | no | documented in `H-022` |
| host-aligned follow-up | `stealth` vs `manual-browser` | same-day | reduced to `page.href`, `page.title`, `navigator.userAgent`, `uaData.brands`, `uaData.fullVersionList` | page plus UA-CH | no | documented in `H-023` first pass |
| same-host post-clearance compare | `stealth-same-host-post-clearance` vs `manual-browser` | same-day | none observed | none observed | no | documented in `H-014` |
| manual handoff compare | `oyaebu-lab-post-clearance-probes` artifact vs fresh manual report | same-day | none observed in `persona mismatch count` | none observed in the browser-surface comparison | no | documented in `H-024` |
| cross-day replay | any | cross-day | unknown | unknown | unknown | not yet documented |

## Honeysite Evaluation Sheet

This repo does not yet have a fully populated honeysite sheet for `oyaebu`, but the stand already suggests what one would look like.

- Honeysite route: not yet formalized as a dedicated evaluation sheet
- Threat model: challenge-boundary session realism
- Primary decision: `allow` versus `challenge`
- Ground-truth traffic source: mixed
- Evaluation window: same-day owned-target runs

### Variant Matrix

| Variant | Runs | Allowed | Challenged | Blocked | Completed target action | Notes |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| `stealth-lab-host` | at least 1 documented | yes | no | no | yes | completed `2/2` interaction steps cleanly |
| `stealth-challenge-host` | at least 1 documented | no | yes | no | partial | stayed on Cloudflare interstitial but still ran probes |
| `manual-browser` | at least 1 documented | yes after clearance | yes before clearance | no | yes | manual report captured post-clearance |
| `hybrid handoff` | at least 1 documented | yes | mixed | no | yes | handoff produced `Persona mismatch count: 0` against the current automation artifact |
| `request-control` | 2 documented families | yes on the tested routes | no on the tested routes | no | yes | direct request-control reached final HTML on both `load-only` and `context-probes-v1` for `lab` and `challenge` hostnames |

### Summary Metrics

| Metric | Value | Notes |
| --- | --- | --- |
| challenge rate | not yet normalized | the currently rerun direct path no longer shows a stable split on `context-probes-v1`; older and newer observations now differ |
| clearance success rate | not yet normalized | real browser and direct post-clearance automation both succeeded |
| session survival rate | high on post-clearance route | both manual and same-host automation reached the intended route |
| evasion rate | not yet computed | no dedicated honeysite scoring sheet yet |
| false-positive cost | not yet computed | no formal good-traffic baseline table yet |
| conversion impact | not yet computed | not tracked in the repo today |
| drift over time | low same-day after persona alignment | cross-day still missing |

## Minimal Conclusion

- What changed at the browser surface:
  manual compare plus host-aligned persona work reduced browser drift from a meaningful mismatch set to zero on the same-host post-clearance route.
- What changed at the challenge or session level:
  the repo now has lower-noise ways to observe and reuse cleared sessions, but pre-clearance challenge passage is still a separate problem.
- What still looks network-shaped:
  proxy and transport effects are still open, but the current direct path on `context-probes-v1` no longer offers a stable challenge boundary by itself.
- What remains unknown:
  proxy-parity request-control behavior, explicit TLS or JA4 observations, and a fuller blind-spot ledger on the live stand.
- Recommended next move:
  move the next time-aligned browser versus request-control comparison to a route family that still has a stable split, or force parity conditions such as proxy cohort and repeat timing more explicitly.
