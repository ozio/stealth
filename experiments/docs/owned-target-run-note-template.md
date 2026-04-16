# Owned-Target Run Note Template

Copy this file when starting a fresh owned-target family run.

Use it together with:

- [external-evaluation-ledger.md](./external-evaluation-ledger.md)
- [external-evaluation-ledger-owned-example.md](./external-evaluation-ledger-owned-example.md)
- [request-control-lane.md](./request-control-lane.md)

## Run Header

- Run family:
- Date:
- Owner:
- Goal:
- Target route:
- Owned or explicitly approved: owned stand
- Hypothesis:
- Related roadmap card:
- Related hypothesis id:

## Planned Variants

| Variant | Planned | Actual artifact | Notes |
| --- | --- | --- | --- |
| `request-control-basic` |  |  |  |
| `playwright-vanilla` |  |  |  |
| `playwright-stealth` |  |  |  |
| `manual-browser` |  |  |  |
| `saved-state replay` |  |  |  |

## Commands

### Browser Lane

```bash
npm run benchmark:external -- --target <target-id> --config experiments/scripts/external-benchmark-targets.local.json
```

```bash
npm run benchmark:external:compare -- --target <target-id>
```

```bash
npm run benchmark:external:clearance -- --target <target-id> --clearance-wait-ms 20000
```

```bash
npm run benchmark:external:manual-handoff -- \
  --open-url https://challenge.example.com/clearance-gate-v1 \
  --hostname challenge.example.com \
  --route-id post-clearance-probes-v1 \
  --wait-ms 180000
```

### Request-Control Lane

```bash
npm run benchmark:external:request-control -- \
  --target <target-id> \
  --config experiments/scripts/external-benchmark-targets.local.json \
  --no-proxy
```

For the first owned-target pass, prefer direct owned-host comparisons before trying to add proxy parity.

## Fast Outcome Table

| Variant | Challenge seen | Cleared | Final route reached | Persona mismatch count | Notes |
| --- | --- | --- | --- | --- | --- |
| `request-control-basic` |  |  |  | n/a |  |
| `playwright-vanilla` |  |  |  |  |  |
| `playwright-stealth` |  |  |  |  |  |
| `manual-browser` |  |  |  | baseline |  |
| `saved-state replay` |  |  |  |  |  |

## Blind-Spot Ledger

| Factor | Controlled | Observed | Unknown | Notes |
| --- | --- | --- | --- | --- |
| TLS or JA4 profile |  |  |  |  |
| HTTP/2 signature |  |  |  |  |
| IP reputation |  |  |  |  |
| ASN reputation |  |  |  |  |
| proxy health |  |  |  |  |
| proxy cohort alignment |  |  |  |  |
| cookie continuity |  |  |  |  |
| vendor reputation |  |  |  |  |

## Decision Boundary Read

- Browser-surface evidence:
- Session-history evidence:
- Network or proxy evidence:
- Edge or vendor-intel evidence:
- Unknowns:
- Provisional read:

## Recommended Next Move

- If request-control and browser runs fail the same way:
  prioritize blind-spot logging and edge or network interpretation.
- If request-control fails earlier than browser:
  prioritize browser or session realism.
- If same-host post-clearance remains at `Mismatch count: 0`:
  treat default browser-surface persona coherence as "good enough for this route family" and move up-stack.
