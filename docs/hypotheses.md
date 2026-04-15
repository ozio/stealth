# Hypotheses

Use this file as the queue for future agent runs and as a compact experiment log.

## Active Queue

| ID | Status | Hypothesis | Expected Signal | Primary Check |
| --- | --- | --- | --- | --- |
| H-001 | parked | Restore legacy-style `Accept-Language` on request paths without breaking `AreYouHeadless`. | Live request formatting is easy to change, but trying to carry legacy-style request shaping into the detector loop flips `AreYouHeadless` back to `You are Chrome headless`, so the current approach is not shippable. | experiment log + `npm run detectors` |
| H-002 | parked | Revisit page `userAgentData.fullVersionList` to reduce the remaining page parity gap. | The old page-only legacy special case was removable, but the remaining gap lives in the intentional CDP user-agent metadata path. Matching legacy here would mean reintroducing `HeadlessChrome` page UA-CH values, so this is parked until we explicitly want that tradeoff. | experiment log + `npm run compare:legacy` |
| H-003 | parked | Narrow dedicated worker defaults so they help `CreepJS` without overfitting legacy parity. | Dedicated worker tweaks alone do not move `CreepJS`; broad worker normalization flips the worker UA to `Chrome` and `0% headless`, but drops `stealth` from `100%` to `80%` and lowers the total benchmark score. | experiment log + `npm run detectors` |
| H-004 | done | Add Rebrowser Bot Detector as a fourth detector. | New detector report lands in `artifacts/detectors` and is included in the checked-in comparison summary. | `npm run verify` |
| H-005 | done | Add Device & Browser Info fingerprint bot test as another detector. | New detector report lands in `artifacts/detectors` and can distinguish vanilla vs stealth. | `npm run detectors` |
| H-006 | done | Add Pixelscan as a broader consistency check for bot, fingerprint, and proxy leaks. | New detector report lands in `artifacts/detectors` with stable machine-readable output. | `npm run detectors` |
| H-007 | done | Add a proxy-backed external benchmark lane for Cloudflare/DataDome-style targets. | A reproducible benchmark plan exists beyond pure fingerprint pages. | `npm run test:scripts` + `npm run benchmark:external -- --dry-run --include-disabled` |
| H-008 | done | Reduce `rebrowser` `sourceUrlLeak` without breaking the existing Playwright wrapper ergonomics. | `rebrowser` drops from `2 red` to `1 red` or better while `AreYouHeadless` and `CreepJS` stay stable. | `npm run detectors` |
| H-009 | done | Explore isolated-world execution for `rebrowser` `mainWorldExecution` without breaking normal page APIs. | `rebrowser` `mainWorldExecution` turns green or becomes opt-in with a clear tradeoff. | research + prototype |
| H-010 | done | Reduce `CreepJS` `like headless` pressure by patching low-risk headless-adjacent APIs instead of mutating the worker UA profile. | `CreepJS` drops below the legacy plugin while `AreYouHeadless` and `Rebrowser` stay green. | `npm run detectors` |
| H-011 | done | Patch `context.exposeFunction` fingerprints enough to turn `rebrowser` `exposeFunctionLeak` green without reviving `pwInitScripts` or source-url leaks. | `rebrowser` moves from `0 red / 8 green / 2 neutral` to `0 red / 9 green / 1 neutral` on the public route. | `npm run detectors` |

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

## Experiment Log

### H-007 - external benchmark lane scaffold

- Date: 2026-04-15
- Owner: Codex
- Goal: Add a separate opt-in benchmark path for proxy-backed challenge targets so Cloudflare/DataDome-style checks can be planned and artifacted without contaminating the default public detector route.
- Change set: Added `scripts/run-external-benchmarks.mjs`, an example disabled catalog under `scripts/external-benchmark-targets.example.json`, a small script test file for catalog selection and plan rendering, and a new `npm run benchmark:external` package script. The lane writes the same style of report, environment snapshot, per-target JSON, and screenshots under `artifacts/external-benchmarks`, but stays inert unless targets are explicitly enabled or included.
- Baseline: The public detector route was already stable and green, but there was no reproducible harness for challenge-backed targets beyond ad hoc manual probing.
- Result: The external lane now supports `--list` and `--dry-run --include-disabled`, with the example catalog staying disabled by default so routine runs do not accidentally hit placeholder or unapproved targets. Script tests pass, the dry-run output makes the selected proxy requirements explicit, and live runs now reject disabled targets plus `example.invalid` placeholders. The runner also prefers `scripts/external-benchmark-targets.local.json` when it exists, so real routes can stay local instead of being committed.
- Follow-up: Replace the example catalog entries with owned or explicitly approved routes plus a real proxy cohort before treating this as a live benchmark lane. Keep its artifacts and summaries separate from `public-detectors-v1`.

### H-002 - page fullVersionList parity

- Date: 2026-04-15
- Owner: Codex
- Goal: Check whether the remaining `page.userAgentData.fullVersionList` diff in `docs/legacy-parity.md` is still caused by our init-script layer and whether it can be removed without touching the public benchmark wins.
- Change set: Removed the dead page-only `buildLegacyHeadlessFullVersionList(...)` special case from the navigator handler, added a regression test that asserts a default stealth page exposes a modern `fullVersionList`, and re-ran both `npm run detectors` and `npm run compare:legacy`.
- Baseline: Public detector route was already at `99.17` with `first suspicion: none`, while `docs/legacy-parity.md` still showed a page-only `fullVersionList` mismatch against the old plugin.
- Result: The detector route stayed clean, and the new page-level regression test passes, but `compare:legacy` still reports the same page diff. The underlying reason is that the compare lane's page UA-CH values are coming from the intentional CDP `Network.setUserAgentOverride` metadata path, not from the init-script override we removed. In other words, the old special case was dead code for the parity report.
- Follow-up: Park this for now. Closing the remaining parity gap would mean intentionally putting `HeadlessChrome` back into page-level UA-CH metadata, which conflicts with the current modern stealth direction that keeps the public detector route green.

### H-006 - Pixelscan detector

- Date: 2026-04-15
- Owner: Codex
- Goal: Add Pixelscan's bot-check page as a stricter public detector so the benchmark route can catch broader fingerprint and CDP-style issues beyond the existing four/five detector set.
- Change set: Added `pixelscan` to the detector runner for `https://pixelscan.net/bot-check`, parsing the page into a stable artifact with top-level verdict, grouped summary tabs, and detail rows. Extended the benchmark harness with Pixelscan normalization/scoring and updated the comparison board to show the new detector. The public detector order now places strict fingerprint pages ahead of the `rebrowser` expose-function trigger so route artifacts are easier to interpret. Followed up by removing the artificial `ContactsManager` / `navigator.contacts` polyfill, adding a narrow `console.table` evasion for the page-side devtools probe, and teaching the harness to treat all-clear summary tabs as a human verdict when Pixelscan leaves the headline empty.
- Baseline: The five-detector public route had reached `99.0` on `stealth` with `first suspicion: none`, and Device & Browser Info was already green.
- Result: The detector first landed as a real new bottleneck, dropping the six-detector route to `90.73` with failures in `verdict`, `Navigator`, `CDP`, `contacts`, and `isDevtoolOpen`. After the follow-up fixes, the same route now reaches `99.17` with `first suspicion: none`; Pixelscan reports `You're Definitely a Human`, all grouped sections are `Clear`, and no detail signals remain.
- Follow-up: Pixelscan is now green on the public route. The remaining ceiling is again the single safe `Rebrowser` neutral rather than any Pixelscan-specific leak.

### H-005 - Device & Browser Info detector

- Date: 2026-04-15
- Owner: Codex
- Goal: Add Device & Browser Info's fingerprint-only bot test as a fifth public detector so the benchmark route covers another independent set of automation and worker-consistency checks.
- Change set: Added `deviceandbrowserinfo` to the detector runner for `https://deviceandbrowserinfo.com/are_you_a_bot`, parsing the page's `#jsonResult` payload into stable machine-readable JSON. Extended the benchmark harness with normalization/scoring for the new detector and updated the comparison board to show the new row. Followed up by moving Device & Browser Info ahead of the `rebrowser` expose-function trigger in the public route, removing the legacy headless-style fallback from dedicated/shared worker payloads, and sanitizing worker-console `Error` logging so the worker-side CDP probe no longer trips.
- Baseline: Public route had four detectors and a `stealth` total score of `98.75` with no first suspicion on the previous route.
- Result: The detector first landed as a useful new bottleneck, dropping the five-detector `stealth` score to `96.0` with three failing signals: `isPlaywright`, `isAutomatedWithCDPInWebWorker`, and `hasInconsistentWorkerValues`. After the follow-up fixes, the same route now reports `✅ You are human!` with no failing signals, and the total `stealth` score rises to `99.0` with `first suspicion: none`.
- Follow-up: Device & Browser Info is now green on the current public route. The remaining ceiling on this route is again the single safe `Rebrowser` neutral rather than DBI worker leakage.

### H-011 - context exposeFunction fingerprints

- Date: 2026-04-15
- Owner: Codex
- Goal: Turn `rebrowser` `exposeFunctionLeak` from a safe-but-untriggered neutral into a green result without taking on the known `page.exposeFunction` leak shape.
- Change set: Patched `context.exposeFunction` to hide the obvious Playwright binding traces that `rebrowser` checks: the exposed function `toString()` shape, the enumerable `window.__playwright__binding__` key, and the `__installed` marker. Updated the benchmark runner to trigger the check through `context.exposeFunction('exposedFn', ...)`.
- Baseline: `stealth` total `97.5`, `Rebrowser` `0 red / 8 green / 2 neutral`, `CreepJS` already at `0% headless`, `0% like headless`, `100% stealth`.
- Result: The follow-up run moved `Rebrowser` to `0 red / 9 green / 1 neutral`, increased the total benchmark score to `98.75`, and kept `first suspicion` at `none`.
- Follow-up: The last remaining `Rebrowser` neutral is `mainWorldExecution`, and the detector itself treats the isolated-world path as safe. The next meaningful gains are more likely to come from new detector targets than from forcing that check to green.

### H-010 - headless-adjacent browser surfaces

- Date: 2026-04-15
- Owner: Codex
- Goal: Reduce `CreepJS` `like headless` without paying the `stealth` penalties that came from worker-profile normalization.
- Change set: Added targeted patches for `navigator.pdfViewerEnabled`, `navigator.connection.downlinkMax`, `navigator.share`/`navigator.canShare`, `ServiceWorkerRegistration.prototype.index`/`ContentIndex`, `window.ContactsManager`, more headed-like outer/visual viewport sizing, a non-light `prefers-color-scheme` surface, and a narrow `getComputedStyle(...).backgroundColor` normalization for `background-color: ActiveText`.
- Baseline: `stealth` total `90.5`, `CreepJS` `56% like headless`, `100% stealth`, first suspicion `creepjs.headlessResistance`.
- Result: The follow-up run now reaches `0% headless`, `0% like headless`, and `100% stealth` on `CreepJS` while keeping `AreYouHeadless` green and `Rebrowser` unchanged. The total benchmark score stays at `97.5` because the current composite score intentionally uses the stricter `headless` line plus `stealth`, and `first suspicion` remains `none`.
- Follow-up: `CreepJS` is no longer the limiting detector on the current public route. Future work should shift to new detector targets or to the remaining `Rebrowser` neutral paths rather than reopening the worker-profile regression path captured in `H-003`.

### H-001 - request-layer Accept-Language parity

- Date: 2026-04-15
- Owner: Codex
- Goal: Recover the legacy-style `Accept-Language` request shape without giving back the fresh-Playwright `AreYouHeadless` win.
- Change set: Tried restoring legacy-formatted request headers and earlier page-level header installation so `browser.newPage()` and follow-up requests could carry `en-US,en;q=0.9` style values.
- Baseline: `stealth` total `90.5`, `AreYouHeadless` green, first suspicion `creepjs.headlessResistance`.
- Result: Network-level tests could be made to pass, but the real detector loop regressed to `You are Chrome headless` and the total score dropped to `65.5`. The request-layer change set was reverted.
- Follow-up: Any future `Accept-Language` parity work should be treated as a detector-sensitive experiment, not a safe transport-layer cleanup. We likely need a narrower path than “legacy headers everywhere”.

### H-003 - worker profile scope

- Date: 2026-04-15
- Owner: Codex
- Goal: Check whether the remaining `CreepJS` bottleneck is driven by default worker UA/profile shaping.
- Change set: Tried two branches. First, dedicated worker normalization only. Second, broad worker normalization that disabled the legacy `HeadlessChrome` fallback for service/shared/dedicated workers.
- Baseline: `stealth` total `90.5`, `CreepJS` `56% like headless`, `100% stealth`, first suspicion `creepjs.headlessResistance`.
- Result: Dedicated worker-only normalization did not change the `CreepJS` raw output. Broad worker normalization changed the `CreepJS` worker section from `HeadlessChrome` to `Chrome` and flipped the page to `0% headless`, but `stealth` fell to `80%` and the total benchmark score dropped to `88.0`, so the change was reverted.
- Follow-up: The broad worker-normalization branch should stay parked. A narrower cleanup later removed the obvious headless worker UA signal without reviving this regression path, so future worker work should focus only on soft-signal consistency.
