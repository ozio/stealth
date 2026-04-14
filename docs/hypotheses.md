# Hypotheses

Use this file as the queue for future agent runs and as a compact experiment log.

## Active Queue

| ID | Status | Hypothesis | Expected Signal | Primary Check |
| --- | --- | --- | --- | --- |
| H-001 | queued | Restore legacy-style `Accept-Language` on request paths without breaking `AreYouHeadless`. | `docs/legacy-parity.md` should lose the `accept-language` diff while `AreYouHeadless` stays green. | `npm run verify` |
| H-002 | queued | Revisit page `userAgentData.fullVersionList` to reduce the remaining page parity gap. | One fewer `page` diff in `docs/legacy-parity.md`; no regression on `CreepJS stealth`. | `npm run verify` |
| H-003 | queued | Narrow dedicated worker defaults so they help `CreepJS` without overfitting legacy parity. | `worker` diff count goes down or `CreepJS` headless score improves below `56%`. | `npm run verify` |
| H-004 | done | Add Rebrowser Bot Detector as a fourth detector. | New detector report lands in `artifacts/detectors` and is included in the checked-in comparison summary. | `npm run verify` |
| H-005 | queued | Add Device & Browser Info fingerprint bot test as another detector. | New detector report lands in `artifacts/detectors` and can distinguish vanilla vs stealth. | `npm run detectors` |
| H-006 | queued | Add Pixelscan as a broader consistency check for bot, fingerprint, and proxy leaks. | New detector report lands in `artifacts/detectors` with stable machine-readable output. | `npm run detectors` |
| H-007 | queued | Add a proxy-backed external benchmark lane for Cloudflare/DataDome-style targets. | A reproducible benchmark plan exists beyond pure fingerprint pages. | manual research + scoped harness |
| H-008 | queued | Reduce `rebrowser` `sourceUrlLeak` without breaking the existing Playwright wrapper ergonomics. | `rebrowser` drops from `2 red` to `1 red` or better while `AreYouHeadless` and `CreepJS` stay stable. | `npm run detectors` |
| H-009 | queued | Explore isolated-world execution for `rebrowser` `mainWorldExecution` without breaking normal page APIs. | `rebrowser` `mainWorldExecution` turns green or becomes opt-in with a clear tradeoff. | research + prototype |

## Experiment Template

Copy this block when starting a new run:

```md
### H-xxx - short title

- Date:
- Owner:
- Goal:
- Change set:
- Baseline:
- Result:
- Follow-up:
```

## Notes

- Prefer updating an existing hypothesis over creating duplicates.
- If an experiment is abandoned, mark it as `parked` and explain why.
- If a benchmark is flaky, write down the failure mode before trying to optimize for it.
