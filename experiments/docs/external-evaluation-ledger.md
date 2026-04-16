# External Evaluation Ledger

Use this document when a run needs to explain more than "the detector page looked green" or "the challenge page blocked us".

This ledger is the default note-taking template for the external benchmark lane, especially for:

- `EXP-041` Browser Versus Edge Decision Boundary
- `EXP-042` Persona Drift Timeline
- `EXP-043` Request-Bot Control Lane
- `EXP-044` Honeysite Evasion-Rate Harness
- `EXP-045` Network Blind-Spot Ledger
- `H-025` through `H-028`

The goal is to keep browser-surface evidence, network conditions, and challenge outcomes in one place so the next run does not need to reconstruct the story from raw artifacts alone.

Worked example:

- [`experiments/docs/external-evaluation-ledger-owned-example.md`](./external-evaluation-ledger-owned-example.md) shows how this template looks when filled with the currently documented owned-target runs.

## How To Use It

1. Copy the templates you need into the run notes or the hypothesis entry for the family.
2. Mark unknowns as `unknown`, not as empty cells.
3. Separate what was measured from what was inferred.
4. If the run used a real browser handoff or saved storage state, record that explicitly.
5. If the target was owned or explicitly approved, say so. If not, stop and fix that before going further.

## Run Family Ledger Template

```md
## External Run Family Ledger

- Run family:
- Date:
- Owner:
- Target id:
- Target URL family:
- Owned or explicitly approved:
- Route type:
  browser-only | challenge | post-clearance | honeysite | mixed
- Goal:
- Hypothesis:

### Variants

| Variant | Description | Network cohort | Browser state | Result artifact |
| --- | --- | --- | --- | --- |
| vanilla | fresh Playwright without stealth |  |  |  |
| stealth | current package defaults |  |  |  |
| manual-browser | real user browser or handoff |  |  |  |
| saved-state | replayed cleared state if used |  |  |  |
| request-control | non-browser client if used |  |  |  |

### Browser Coherence Summary

| Variant | Page drift | Worker drift | Cross-context drift | Persona mismatch count | Notes |
| --- | --- | --- | --- | --- | --- |
| vanilla |  |  |  |  |  |
| stealth |  |  |  |  |  |
| manual-browser | n/a | n/a | n/a | baseline |  |
| saved-state |  |  |  |  |  |
| request-control | n/a | n/a | n/a | n/a |  |

### Challenge And Session Outcomes

| Variant | Challenge outcome | First challenge step | Cleared | Session survival | Final route reached | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| vanilla |  |  |  |  |  |  |
| stealth |  |  |  |  |  |  |
| manual-browser |  |  |  |  |  |  |
| saved-state |  |  |  |  |  |  |
| request-control |  |  |  |  |  |  |

### Decision Boundary Read

- Browser-surface evidence:
- Session-history evidence:
- Network or proxy evidence:
- Edge or vendor-intel evidence:
- Unknowns that still block interpretation:
- Provisional read:
  browser-shaped | session-shaped | edge-shaped | mixed | inconclusive
```

## Network Blind-Spot Checklist

Use this checklist for every external family, even when the answer is `unknown`.

```md
## Network Blind-Spot Checklist

| Factor | Controlled | Observed | Unknown | Notes |
| --- | --- | --- | --- | --- |
| TLS or JA4 profile |  |  |  |  |
| HTTP/2 signature or priority behavior |  |  |  |  |
| IP reputation |  |  |  |  |
| ASN reputation |  |  |  |  |
| geolocation consistency |  |  |  |  |
| proxy health and stability |  |  |  |  |
| proxy cohort alignment |  |  |  |  |
| cookie or token continuity |  |  |  |  |
| vendor-side historical reputation |  |  |  |  |
| target-side allowlists or denylists |  |  |  |  |
```

Interpretation rule:

- If two or more high-impact rows are still `unknown`, do not describe the result as a pure browser-stealth win or loss.

## Persona Drift Timeline Template

Use this when the same persona is being checked across steps, restarts, same-day reruns, or cross-day reuse.

```md
## Persona Drift Timeline

| Checkpoint | Variant | Interval | Drifted fields | Contexts affected | Challenge pressure changed | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| first load | stealth | same-session |  |  |  |  |
| post-interaction | stealth | same-session |  |  |  |  |
| restart replay | stealth | same-day |  |  |  |  |
| saved-state replay | stealth | same-day |  |  |  |  |
| cross-day replay | stealth | cross-day |  |  |  |  |
```

Useful drift buckets:

- `page-only`
- `worker-only`
- `cross-context`
- `UA-CH`
- `languages or locale`
- `storage or session continuity`
- `host-only drift`

## Honeysite Evaluation Sheet

Use this for controlled black-box evaluation on owned or explicitly approved targets.

```md
## Honeysite Evaluation Sheet

- Honeysite route:
- Threat model:
  scraping | fake signup | ATO | payment abuse | mixed
- Primary decision:
  allow | challenge | block | score-only
- Ground-truth traffic source:
- Evaluation window:

### Variant Matrix

| Variant | Runs | Allowed | Challenged | Blocked | Completed target action | Notes |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| vanilla |  |  |  |  |  |  |
| stealth |  |  |  |  |  |  |
| manual-browser |  |  |  |  |  |  |
| hybrid handoff |  |  |  |  |  |  |
| request-control |  |  |  |  |  |  |

### Summary Metrics

| Metric | Value | Notes |
| --- | --- | --- |
| challenge rate |  |  |
| clearance success rate |  |  |
| session survival rate |  |  |
| evasion rate |  |  |
| false-positive cost |  |  |
| conversion impact |  |  |
| drift over time |  |  |
```

Metric notes:

- `session survival rate`: how often the session reaches the intended post-clearance or post-action state.
- `evasion rate`: how often known automation flows are treated as legitimate on the owned or ethical test route.
- `false-positive cost`: how often known-good or manual-browser flows are challenged or blocked.

## Evidence Inventory

Before closing an external run family, make sure the notes point to:

- the run family directory
- the exact target config used
- any manual report URLs or downloaded artifacts
- any storage state file used or created
- the summary markdown produced by the runner
- the network cohort or proxy settings in effect
- the hypothesis or roadmap card this run was meant to advance

## Minimal Conclusion Template

```md
## Conclusion

- What changed at the browser surface:
- What changed at the challenge or session level:
- What still looks network-shaped:
- What remains unknown:
- Recommended next move:
```

Good conclusions are specific enough that the next run can start from them without re-reading every raw JSON artifact.
