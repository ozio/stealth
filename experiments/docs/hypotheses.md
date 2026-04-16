# Hypotheses

Use this file as the queue for future agent runs and as a compact experiment log.

## Active Queue

| ID | Status | Hypothesis | Expected Signal | Primary Check |
| --- | --- | --- | --- | --- |
| H-001 | parked | Restore legacy-style `Accept-Language` on request paths without breaking `AreYouHeadless`. | Live request formatting is easy to change, but trying to carry legacy-style request shaping into the detector loop flips `AreYouHeadless` back to `You are Chrome headless`, so the current approach is not shippable. | experiment log + `npm run detectors` |
| H-002 | parked | Revisit page `userAgentData.fullVersionList` to reduce the remaining page parity gap. | The old page-only legacy special case was removable, but the remaining gap lives in the intentional CDP user-agent metadata path. Matching legacy here would mean reintroducing `HeadlessChrome` page UA-CH values, so this is parked until we explicitly want that tradeoff. | experiment log + `npm run compare:legacy` |
| H-003 | parked | Narrow dedicated worker defaults so they help `CreepJS` without overfitting legacy parity. | Dedicated worker tweaks alone do not move `CreepJS`; broad worker normalization flips the worker UA to `Chrome` and `0% headless`, but drops `stealth` from `100%` to `80%` and lowers the total benchmark score. | experiment log + `npm run detectors` |
| H-004 | done | Add Rebrowser Bot Detector as a fourth detector. | New detector report lands in `experiments/artifacts/detectors` and is included in the checked-in comparison summary. | `npm run verify` |
| H-005 | done | Add Device & Browser Info fingerprint bot test as another detector. | New detector report lands in `experiments/artifacts/detectors` and can distinguish vanilla vs stealth. | `npm run detectors` |
| H-006 | done | Add Pixelscan as a broader consistency check for bot, fingerprint, and proxy leaks. | New detector report lands in `experiments/artifacts/detectors` with stable machine-readable output. | `npm run detectors` |
| H-007 | done | Add a proxy-backed external benchmark lane for Cloudflare/DataDome-style targets. | A reproducible benchmark plan exists beyond pure fingerprint pages. | `npm run test:scripts` + `npm run benchmark:external -- --dry-run --include-disabled` |
| H-008 | done | Reduce `rebrowser` `sourceUrlLeak` without breaking the existing Playwright wrapper ergonomics. | `rebrowser` drops from `2 red` to `1 red` or better while `AreYouHeadless` and `CreepJS` stay stable. | `npm run detectors` |
| H-009 | done | Explore isolated-world execution for `rebrowser` `mainWorldExecution` without breaking normal page APIs. | `rebrowser` `mainWorldExecution` turns green or becomes opt-in with a clear tradeoff. | research + prototype |
| H-010 | done | Reduce `CreepJS` `like headless` pressure by patching low-risk headless-adjacent APIs instead of mutating the worker UA profile. | `CreepJS` drops below the legacy plugin while `AreYouHeadless` and `Rebrowser` stay green. | `npm run detectors` |
| H-011 | done | Patch `context.exposeFunction` fingerprints enough to turn `rebrowser` `exposeFunctionLeak` green without reviving `pwInitScripts` or source-url leaks. | `rebrowser` moves from `0 red / 8 green / 2 neutral` to `0 red / 9 green / 1 neutral` on the public route. | `npm run detectors` |
| H-012 | done | Add seeded detector-route planning and cumulative checkpoint artifacts so route/seed experiments are inspectable instead of anecdotal. | A detector run can now emit deterministic `route-plan` and per-detector cumulative score checkpoints under one scenario bundle. | `npm run test:scripts` |
| H-013 | done | Add a seed-sweep runner so `EXP-002` can be executed as one repeatable command with aggregate best/worst seed reporting. | A seed sweep can fan out detector runs across generated or explicit seeds and emit a family-level summary with ranked runs and route-order diversity. | `npm run test:scripts` |
| H-014 | done | Confirm whether `Device & Browser Info` only regresses when it runs after `Rebrowser`, instead of treating the seed sweep as mere noise. | A fixed-order A/B run should keep DBI green before `rebrowser` and flip only `isPlaywright` after `rebrowser`. | `node experiments/scripts/run-detectors.mjs --detector-order ...` |
| H-015 | done | Stop `rebrowser` from contaminating later detector pages through context-level setup such as `exposeFunction`. | The previously bad route should recover to the same clean DBI result once Rebrowser runs in an isolated context. | `node experiments/scripts/run-detectors.mjs --detector-order ...` |
| H-016 | done | Add a local behavioral-lab route with per-action checkpoints so `EXP-004` can start without paying the cost of re-running external detectors after every click. | A single local run should emit action-by-action snapshots, scores, screenshots, and the first score regression if any surface changes mid-route. | `npm run benchmark:behavior` |
| H-017 | done | Make worker stealth bindings idempotent so repeated page-level installs do not corrupt dedicated worker bootstrap. | Re-installing worker bindings on the same page should still allow a dedicated worker probe to boot and report fingerprint state. | `playwright test tests/workers.spec.ts` |
| H-018 | done | Expand the local behavioral lab so `EXP-004` can watch more context transitions than a single worker and iframe. | One local route should now step through dedicated worker, shared worker, same-origin iframe, cross-origin iframe, and popup probes while keeping action-by-action checkpoint artifacts readable. | `npm run benchmark:behavior` |
| H-019 | done | Carry the most interesting `EXP-004` context probes into the external benchmark lane so approved targets can opt into popup and cross-origin iframe checks. | An external target should be able to declare an interaction profile that runs popup plus cross-origin iframe probes after load and stores those probe results in its target artifact. | `npm run test:scripts` + `npm run benchmark:external -- --dry-run --include-disabled` |
| H-020 | done | Add a one-command A/B compare for approved external targets so `load-only` and `context-probes-v1` can be evaluated side by side. | A single compare run should emit both variants plus a compact summary that calls out the first divergence between control and probe modes. | `npm run test:scripts` |
| H-021 | done | Add a single-session challenge-clearance runner so post-clearance probes can be executed without the noise of two fresh visits to the same protected route. | One run should wait through the interstitial, artifact the clearance observations, and then execute popup plus iframe probes in the same page context after challenge indicators disappear. | `npm run test:scripts` |
| H-022 | done | Compare a real post-clearance manual-browser report against one automation artifact so persona drift is explicit instead of anecdotal. | One compare command should emit a compact mismatch table for page, navigator, and UA-CH fields between a saved manual report and an automation result bundle. | `npm run test:scripts` |
| H-023 | done | Align the default macOS persona with the host browser profile before changing the riskier UA string or brand family. | Manual compare should stop disagreeing on `navigator.languages`, `uaData.architecture`, `uaData.platform`, and `uaData.platformVersion`, leaving only host/title drift plus UA-string or brand-family gaps. | `npm run check` + `playwright test tests/network.spec.ts tests/workers.spec.ts` |
| H-024 | done | Add a human-in-the-loop handoff path so real-browser clearance can feed benchmark artifacts without manual JSON juggling. | One command should wait for a fresh manual report from the stand and optionally emit an immediate compare summary against an automation artifact. | `npm run test:scripts` |
| H-025 | queued | Make external experiment summaries explicitly separate browser-surface drift from network or challenge outcomes. | Future external runs should be able to say whether a failure looks page-shaped, session-shaped, or edge-shaped instead of blaming all misses on stealth. | docs update + next external run family |
| H-026 | done | Add a request-bot control lane for owned or approved targets. | The same external family should show whether a non-browser client fails for the same reason as vanilla and stealth browser runs, clarifying how much the browser layer matters. | `node --test experiments/scripts/request-control-lane.test.mjs` + owned direct run families |
| H-027 | queued | Add a honeysite or controlled black-box evaluation lane that can report evasion rate and false-positive cost. | We should be able to compare `vanilla`, `stealth`, hybrid handoff, and manual-browser flows on a route we control without relying only on public detector pages. | design note + owned target plan |
| H-028 | queued | Extend manual-report analysis from one-time parity to time-aware persona drift tracking. | Same persona artifacts should be comparable across same-session, restart, and cross-day intervals, making drift easier to correlate with challenge pressure. | docs update + cohort follow-up |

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
- For external-lane work, prefer using `experiments/docs/external-evaluation-ledger.md` so challenge outcomes, blind spots, and browser-surface evidence stay comparable across runs.

## Experiment Log

### H-026 - request-control lane first pass

- Date: 2026-04-16
- Owner: Codex
- Goal: Add a non-browser control lane so external target results can be compared against a plain request client instead of only against other browser flows.
- Change set: Added `experiments/scripts/run-request-control.mjs`, `benchmark:external:request-control`, and regression coverage in `experiments/scripts/request-control-lane.test.mjs`. The runner follows redirects manually, records cookies, parses lightweight HTML snapshots, applies the same challenge-pattern heuristics as the external browser lane, and writes `report.json`, per-target `result.json`, and `summary.md` under `experiments/artifacts/external-benchmarks`.
- Baseline: The `oyaebu` docs already showed that browser automation on `challenge.oyaebu.ru/context-probes-v1` had previously stayed on the Cloudflare interstitial, but there was no non-browser control to tell whether that route itself was universally challenge-gated or whether the browser path was surfacing a different signal.
- Result: The first owned direct runs under `experiments/artifacts/external-benchmarks/2026-04-15T18-47-20-757Z` and `experiments/artifacts/external-benchmarks/2026-04-15T18-47-33-567Z` reached final HTML with `200` and no challenge indicators on both `lab` and `challenge` hostnames for both `load-only` and `context-probes-v1`. A fresh same-window stealth browser rerun under `experiments/artifacts/external-benchmarks/2026-04-15T18-48-45-847Z` then also reached final HTML on `oyaebu-challenge-stand-probes`, which means the older Cloudflare interstitial on that route is no longer reproducible on the current direct path.
- Follow-up: Keep the conclusion narrow. The new lane is working and useful, but `challenge.oyaebu.ru/context-probes-v1` should now be treated as a time-varying route, not a stable browser-versus-request split. The next useful `EXP-043` run should either align proxy parity more explicitly or move to a route family that still preserves a stronger decision boundary.

### H-026a - localized cloudflare challenge detection fix

- Date: 2026-04-16
- Owner: Codex
- Goal: Make the external browser and request-control lanes recognize localized Cloudflare interstitials instead of only English variants.
- Change set: Expanded the default Cloudflare challenge heuristics in `experiments/scripts/run-external-benchmarks.mjs`, changed target-level `challengePatterns` to extend the default signal set rather than replace it, and added regression coverage in `experiments/scripts/external-benchmark-lane.test.mjs` plus `experiments/scripts/request-control-lane.test.mjs`.
- Baseline: A live rerun on `oyaebu-challenge-clearance-gate` reached a Russian Cloudflare interstitial (`Один момент…`, `Выполнение проверки безопасности`), but the external browser lane still wrote `challengeIndicators: []` because the target-local pattern set only matched English text and suppressed the updated defaults.
- Result: Tests now cover both localized detection and the target-override merge behavior. The fresh rerun under `experiments/artifacts/external-benchmarks/2026-04-15T18-54-21-192Z` correctly reports `cloudflare` in both `report.json` and `summary.md` for `oyaebu-challenge-clearance-gate`.
- Follow-up: Treat localized vendor challenge copy as a first-class regression surface. The next useful hardening step is to capture one or two more non-English challenge variants in fixtures before adding more vendors.

### H-026b - challenge fixture corpus bootstrap

- Date: 2026-04-16
- Owner: Codex
- Goal: Turn challenge detection tests into a reusable mini corpus instead of scattering vendor snippets across individual test files.
- Change set: Added `experiments/scripts/external-challenge-fixtures.mjs` with reusable Cloudflare, DataDome, and generic blocked-page fixtures, then rewired `experiments/scripts/external-benchmark-lane.test.mjs` and `experiments/scripts/request-control-lane.test.mjs` to consume them. Followed up by giving fixtures explicit `vendor.locale.class` ids and adding a localized French DataDome case.
- Baseline: After the localized Cloudflare fix, challenge-page strings were still duplicated ad hoc across tests, which made it easy to drift the request-control and browser-lane coverage apart.
- Result: Both lanes now share the same fixture corpus and regression coverage spans Cloudflare (localized plus alternate English copy), DataDome (English plus French), and generic blocked pages. The fixture ids are now checked for `vendor.locale.class` shape, which makes future additions more mechanical and easier to audit.
- Follow-up: The next useful addition is a tiny corpus index or summary renderer, so future runs can show which vendor/locale/class combinations are already covered and which blind spots are still missing.

### H-026c - challenge corpus summary renderer

- Date: 2026-04-16
- Owner: Codex
- Goal: Make the challenge corpus readable as coverage data instead of only as exports plus test assertions.
- Change set: Added `summarizeChallengeFixtureCorpus(...)` and `renderChallengeFixtureCorpusSummary(...)` to `experiments/scripts/external-challenge-fixtures.mjs`, a tiny CLI entrypoint in `experiments/scripts/render-external-challenge-corpus.mjs`, package scripts `benchmark:external:challenge-corpus` and `benchmark:external:challenge-corpus:update`, a checked-in snapshot at `experiments/docs/external-challenge-corpus.md`, and dedicated renderer coverage in `experiments/scripts/external-challenge-fixtures.test.mjs`.
- Baseline: Even after the corpus bootstrap, it was still easier to inspect coverage by reading fixture code than by asking the repo for a compact answer.
- Result: `npm run benchmark:external:challenge-corpus` now prints a markdown index with counts by vendor, locale, class, role, replay policy, and expected indicator coverage plus a sorted fixture table, and `npm run benchmark:external:challenge-corpus:update` refreshes the checked-in snapshot. The current corpus reads as `9` fixtures across `3` vendors, `3` locales, `6` page classes, `2` corpus roles, `2` replay policies, `9` intents, and `4` expected indicators.
- Follow-up: The next useful extension is to compare `expectedIndicators` against actual detector outcomes from a small local replay harness, so the corpus can eventually catch false positives and missed indicators instead of only describing intended coverage.

### H-026d - challenge corpus replay harness

- Date: 2026-04-16
- Owner: Codex
- Goal: Turn the fixture corpus into an actual heuristic-validation harness by comparing `expectedIndicators` with live `detectExternalChallengeIndicators(...)` results.
- Change set: Added `experiments/scripts/run-external-challenge-corpus-replay.mjs`, package scripts `benchmark:external:challenge-corpus:replay` and `benchmark:external:challenge-corpus:replay:update`, a checked-in replay snapshot at `experiments/docs/external-challenge-corpus-replay.md`, and dedicated replay coverage in `experiments/scripts/external-challenge-corpus-replay.test.mjs`. Followed up by adding per-fixture `replayPolicy`, with `exact` as the default and one explicit `superset` overlap case on `datadome.en.overlap`.
- Baseline: The corpus already described intended coverage, but there was still no single command that answered whether the current heuristics actually matched those expectations.
- Result: The replay harness now emits `match / mismatch / missing / unexpected` per fixture, and the current snapshot reports `9/9` matches with `0` mismatches across the corpus. The overlap case shows why policy matters: `datadome.en.overlap` is allowed to return `blocked, datadome` while still only requiring `datadome` as the expected core signal.
- Follow-up: The next useful step is to add a deliberately failing fixture or a stricter negative corpus, so replay can exercise both accepted overlap and true false-positive detection in one place.

### H-026e - negative corpus and false-positive hardening

- Date: 2026-04-16
- Owner: Codex
- Goal: Add benign fixtures that should stay challenge-free, so the corpus can catch false positives instead of only missed detections.
- Change set: Added negative fixtures `cloudflare.en.benign` and `datadome.en.docs`, extended the corpus model with `corpusRole`, tightened the default `captcha` and `datadome` patterns in `experiments/scripts/run-external-benchmarks.mjs`, added no-match coverage in both `experiments/scripts/external-benchmark-lane.test.mjs` and `experiments/scripts/request-control-lane.test.mjs`, added `benchmark:external:challenge-corpus:check` as a strict replay gate, then exposed it as `check:heuristics` and wired the gate into `verify` through `test:scripts`.
- Baseline: The corpus only covered positive or overlap challenge pages, so overbroad patterns could still look “green” even if they matched benign vendor mentions. In particular, `datadome` was previously broad enough to match any plain `DataDome` documentation page.
- Result: The corpus now contains both positive and negative fixtures, the current replay snapshot shows that benign Cloudflare brand copy and benign DataDome docs remain challenge-free while the positive fixtures still match as expected, `npm run benchmark:external:challenge-corpus:check` fails fast if replay mismatches appear, the same gate now rides along with the standard script-test and `verify` paths, `npm run verify:heuristics` provides a lighter CI-friendly bundle for just the heuristic safety net, and `.github/workflows/ci.yml` now runs that bundle as a dedicated `heuristics` job.
- Follow-up: The next useful extension is a small intentionally failing negative fixture set or making the `heuristics` job a required status check so heuristic drift is blocked before the heavier detector jobs even start.

### H-026f - request-control storage-state replay

- Date: 2026-04-16
- Owner: Codex
- Goal: Let the non-browser request-control lane replay a previously saved browser storage-state cookie set, so owned-route experiments can separate plain cookie continuity from full browser-session continuity.
- Change set: Extended `experiments/scripts/run-request-control.mjs` with storage-state loading via the shared external-lane helpers, cookie normalization and seeding helpers, plan and summary reporting for cookie replay mode, and per-target seed-cookie metadata. Added request-control coverage for storage-state parsing and seeded cookie replay in `experiments/scripts/request-control-lane.test.mjs`, then updated `README.md`, `experiments/docs/request-control-lane.md`, and `experiments/docs/owned-target-request-control-first-pass.md` to document the new `--storage-state` workflow.
- Baseline: The request-control lane already kept cookies set during its own redirect chain, but `request-control-cookie-replay` only existed as a planned comparison variant in docs and could not yet consume a saved browser clearance state.
- Result: `npm run benchmark:external:request-control -- --storage-state <path> --no-proxy` now reuses cookies from a Playwright storage-state file and records that replay mode in both the plan and the final summary, which makes it possible to compare full browser clearance replay against a reduced request-only cookie continuity pass on the same owned route. Follow-up hardening narrowed replay counts to cookies actually applicable to the target URL, so a large browser state file no longer looks like dozens of meaningful continuity cookies when only one or two are relevant to the owned host.
- Live note: The first `oyaebu-challenge-clearance-gate` replay with `experiments/artifacts/external-benchmarks/oyaebu-clearance-state.json` stayed on the Cloudflare interstitial, but the corrected interpretation is now clearer: the headed clearance run itself timed out, and after target-url filtering only `1` cookie (`cf_chl_rc_ni`) was actually applicable to `challenge.oyaebu.ru`. So this was a challenge-state replay, not yet a true post-clearance continuity replay.
- Follow-up hardening: Added `experiments/scripts/import-external-cookie-state.mjs` plus `benchmark:external:cookie-import` so a manually cleared real-browser session can be reduced to a host-only cookie export and then converted into a minimal Playwright storage-state file. The importer accepts Playwright storage-state JSON, plain JSON cookie arrays, or Netscape `cookies.txt`, then filters to the requested hostname before writing the reduced state bundle.
- Stronger live result: A real-browser cookie export from `challenge.oyaebu.ru` was imported into `experiments/artifacts/external-benchmarks/oyaebu-imported-state.json` with exactly one host-relevant cookie, `cf_clearance` for `.oyaebu.ru`. Replaying that reduced state through `request-control` still produced `403` and `cloudflare` under `experiments/artifacts/external-benchmarks/2026-04-15T22-37-15-676Z`. That is the clearest checked-in evidence so far that the `clearance-gate` route is not unlocked by host cookie continuity alone.
- Next stronger path: Added `experiments/scripts/capture-external-cdp-storage-state.mjs` plus `benchmark:external:cdp-state`, which can attach to a live manually cleared Chrome tab over `connectOverCDP()`, locate the matching hostname or post-clearance page, and write a reduced host-relevant storage-state bundle from the real browser context. This gives us a way to test “more than cookies, less than full profile cloning” on the next `oyaebu` pass.
- Follow-up: Run the first live `oyaebu-challenge-clearance-gate` storage-state replay family and compare whether cookie-only continuity reaches farther than plain request-control but still falls short of full browser-state replay.

### H-012 - seeded route planning and checkpoints

- Date: 2026-04-15
- Owner: Codex
- Goal: Make `EXP-002` and `EXP-004` cheaper to run by giving the public detector route a deterministic planning layer plus cumulative checkpoints after each detector step.
- Change set: Extended the benchmark harness with seeded execution planning, deterministic RNG, partial detector normalization, and richer scenario artifact writing. Updated `experiments/scripts/run-detectors.mjs` to support `--route-mode seeded`, additive `--wait-jitter-ms`, serializable `routePlan` metadata, elapsed detector timing, and cumulative per-detector checkpoints. Added script tests and documented the new workflow in `README.md` plus the research docs.
- Baseline: Detector runs only stored the final scenario score and timeline; `seed` was recorded in metadata but did not actually drive the route plan, and there was no intermediate checkpoint score to explain where a run diverged.
- Result: Detector runs can now replay the same seeded order and additive waits, and each scenario writes `route-plan.json` plus `checkpoints.json` so cumulative score movement and first-suspicion drift are inspectable after each detector completes.
- Follow-up: The next layer is true per-action checkpointing inside a richer behavioral route, plus longer-horizon repeatability work for same-day and cross-day families.

### H-013 - seed sweep runner

- Date: 2026-04-15
- Owner: Codex
- Goal: Turn `EXP-002` from a manual notebook exercise into one command that can generate seeds, execute runs, and emit an aggregate summary for best/worst cases.
- Change set: Added family-report loading plus seed-sweep summarization helpers to the benchmark harness, created `experiments/scripts/run-benchmark-seed-sweep.mjs`, wired `benchmark:seeds` into `package.json`, extended script tests, and documented the new command in the README and research docs.
- Baseline: We could store `seed` and run seeded detector passes, but comparing 5 to 20 seeds still meant manually invoking `run-detectors` and then reading the resulting family by hand.
- Result: A seed sweep can now generate or accept explicit seeds, run them under one family, and write `seed-sweep-summary.json` / `.md` with ranked runs, best/worst seed, score range, and unique route-order count.
- Follow-up: Use the new runner to gather a first real seed-sensitivity dataset, then decide whether route order, wait jitter, or specific detector placements are driving most of the variance.

### H-014 - DBI versus Rebrowser route order

- Date: 2026-04-15
- Owner: Codex
- Goal: Separate route-order causality from generic seed noise by testing whether `deviceandbrowserinfo` only regresses when it comes after `rebrowser`.
- Change set: Added explicit `--detector-order` support to `experiments/scripts/run-detectors.mjs`, validated it in script tests, and ran a fixed-order A/B family under `experiments/artifacts/detectors/route-ab-dbi-rebrowser-2026-04-15`.
- Baseline: The 20-seed sweep split cleanly into `10` green runs and `10` DBI failures, with the strongest correlation showing up whenever `rebrowser` came before `deviceandbrowserinfo`.
- Result: The A/B run confirmed causality. Route `deviceandbrowserinfo -> areyouheadless -> creepjs -> sannysoft -> pixelscan -> rebrowser` stayed at `99.17` with `✅ You are human!`, while route `rebrowser -> pixelscan -> deviceandbrowserinfo -> creepjs -> areyouheadless -> sannysoft` dropped to `98.33` and flipped only `deviceandbrowserinfo.isPlaywright`.
- Follow-up: The next useful experiment is narrower than another seed sweep: inspect what `rebrowser` leaves behind that DBI interprets as Playwright and decide whether the public route should permanently pin DBI before Rebrowser or whether we should harden the post-Rebrowser state itself.

### H-015 - isolate Rebrowser detector context

- Date: 2026-04-15
- Owner: Codex
- Goal: Remove the harness-level contamination path where `rebrowser` mutates the shared context and causes later detector pages to inherit Playwright-like traces.
- Change set: Marked `rebrowser` as an isolated-context detector inside `experiments/scripts/run-detectors.mjs`, so its `context.exposeFunction(...)` and related trigger setup run inside a throwaway browser context instead of the scenario's shared one.
- Baseline: The fixed-order A/B run had already shown a clean/dirty split driven only by order: DBI was green before Rebrowser and failed on `isPlaywright` after Rebrowser.
- Result: Re-running the previously bad route `rebrowser -> pixelscan -> deviceandbrowserinfo -> creepjs -> areyouheadless -> sannysoft` now returns to `99.17` with `✅ You are human!`, matching the good route and confirming the issue was harness contamination rather than an inherent detector-order weakness in the stealth layer. A follow-up 5-seed post-fix sweep also stayed clean on all 5 runs, with `99.17`, `first suspicion: none`, and zero DBI regressions despite five unique route orders.
- Follow-up: Keep detector isolation as a benchmark invariant for intrusive pages like Rebrowser, then only revisit route sensitivity once the harness itself is no longer biasing the result.

### H-016 - local behavioral lab checkpoints

- Date: 2026-04-15
- Owner: Codex
- Goal: Start `EXP-004` with a cheap local route that can checkpoint after every action, instead of trying to re-run full external detectors after each interaction.
- Change set: Added `experiments/scripts/run-behavioral-lab.mjs`, a local HTTP behavioral lab page, per-action screenshots, checkpoint scoring helpers, summary rendering, a new `benchmark:behavior` package script, script tests, and documentation updates.
- Baseline: The harness could already checkpoint after each detector page, but not inside one interactive session, so there was still no good answer to “which exact action changed the state?”
- Result: We now have a local behavioral route that records checkpoints after load, hover, storage write, typing, scroll, worker spawn, and iframe injection. Each checkpoint stores snapshot JSON, a compact fingerprint score, and a screenshot, with the run summary calling out the first score regression if one appears.
- Follow-up: Use the local lab to prototype action-level regressions first, then decide which checkpoint transitions are worth validating on external detector pages.

### H-017 - idempotent worker bindings

- Date: 2026-04-15
- Owner: Codex
- Goal: Prevent repeated worker-binding installation on one page from double-wrapping `URL.createObjectURL(...)` and breaking dedicated worker bootstrap.
- Change set: Added a one-time global guard inside `src/stealth/workers.ts` so `installWorkerStealthBindings(...)` becomes idempotent, then added a regression in `tests/workers.spec.ts` that explicitly installs worker bindings twice on the same page before spawning a dedicated worker.
- Baseline: The first live `npm run benchmark:behavior` smoke run failed at `spawn-worker` with `Identifier '__pwStealthPayload' has already been declared`, caused by the behavioral lab path exercising a repeated worker-binding install that normal detector runs did not surface.
- Result: The dedicated worker bootstrap stays intact after duplicate installs, the new Playwright regression passes, and the behavioral lab smoke run now completes with `Final score: 100`, `First regression: none`, and full checkpoint artifacts under `experiments/artifacts/behavioral-lab/2026-04-15T12-31-59-956Z`.
- Follow-up: Keep the behavioral lab as a canary for action-level worker/iframe regressions, because it surfaced a real stealth-runtime bug that the detector-only route had previously missed.

### H-018 - richer behavioral context route

- Date: 2026-04-15
- Owner: Codex
- Goal: Make the local `EXP-004` route more informative by checkpointing additional context transitions that are common automation weak points, not just one dedicated worker and one iframe.
- Change set: Expanded `experiments/scripts/run-behavioral-lab.mjs` with new route steps for `SharedWorker`, same-origin iframe probe messaging, cross-origin iframe probing via `127.0.0.1` versus `localhost`, and popup probing. Added metric families for shared-worker, iframe, cross-origin iframe, and popup snapshots, updated the script tests, and refreshed the docs.
- Baseline: The local behavioral lab could already pinpoint regressions across load, hover, storage, typing, scroll, dedicated worker spawn, and a simple iframe insert, but it still left several meaningful multi-context transitions unexercised.
- Result: The enriched route now emits a ten-step action ladder that climbs cleanly from `68.75` at page-only state to `100.00` once worker, shared-worker, same-origin iframe, cross-origin iframe, and popup probes have all reported clean snapshots. The smoke run stayed green with `First regression: none`, and the checkpoint bundle under `experiments/artifacts/behavioral-lab/2026-04-15T12-36-24-773Z` now shows exactly which context family becomes observable at each step.
- Follow-up: Use this richer local ladder to choose which one or two transitions are worth replaying against external detector or challenge pages, instead of trying to validate every action on every target.

### H-019 - external lane context probes

- Date: 2026-04-15
- Owner: Codex
- Goal: Move the most informative local `EXP-004` transitions into the external benchmark lane so owned or approved challenge targets can opt into a small post-load context validation pass.
- Change set: Added per-target `interactionProfile` support to `experiments/scripts/run-external-benchmarks.mjs`, with a built-in `context-probes-v1` profile that runs a sandboxed cross-origin-like iframe probe plus an `about:blank` popup probe after the target finishes loading. The external lane summary now reports interaction status, the target-edit CLI accepts `--interaction-profile`, and script tests include a live local integration that verifies both probes actually run and report clean snapshots.
- Baseline: The external lane could only do `goto + settle + observe`, which meant the new action-level findings from the behavioral lab could not be replayed against approved external targets without writing one-off scripts.
- Result: External targets can now opt into `context-probes-v1`, and the local integration test confirms that one run records both `cross-origin-iframe-probe` and `popup-probe` with clean snapshots. The dry-run plan also surfaces the chosen interaction profile so the extra behavior is visible before a live run.
- Follow-up: When the first approved target is ready, enable `context-probes-v1` for it and compare whether popup or cross-origin iframe probes reveal inconsistencies that the base load-only external lane would miss.

### H-020 - external target A/B compare runner

- Date: 2026-04-15
- Owner: Codex
- Goal: Remove the manual comparison step for the first approved external target by packaging `load-only` versus `context-probes-v1` into one runner and one summary.
- Change set: Added `experiments/scripts/run-external-interaction-compare.mjs`, a small compare harness that reuses the external lane target execution twice against one selected target, once with `interactionProfile=none` and once with `interactionProfile=context-probes-v1`. Added a compact markdown summary renderer, script tests, and the `benchmark:external:compare` package script. Followed up by hardening `createBenchmarkRunContext(...)` so autogenerated run ids reserve unique directories instead of silently colliding when two compare runs start in the same millisecond; explicit `--run-id` reuse now fails fast instead of overwriting artifacts.
- Baseline: The external lane could already run context probes and store their artifacts, but comparing a control run to a probe run still meant invoking the lane twice and hand-diffing the result bundles. The first live owned-target smoke also exposed a real artifact bug: two compare runs launched in parallel on the `oyaebu` stand could land in the same timestamp directory and one would overwrite the other.
- Result: We now have a one-command compare path that survives real owned-target usage. Script tests cover both the compare summary and run-id collision behavior. On the owned `oyaebu` stand, `lab.oyaebu.ru/context-probes-v1` stays challenge-free and the probe variant completes `2/2` interaction steps cleanly, while `challenge.oyaebu.ru/context-probes-v1` stays on the Cloudflare interstitial but still completes the same `2/2` probe steps with no failed interactions. In both live compares, `first divergence` stays `none`; the useful difference is the page surface itself (`none` challenge versus `cloudflare` challenge), not the probe execution path.
- Follow-up: The next useful owned-target experiment is no longer "can the compare harness run?" but "what changes after challenge clearance?" Either add a protected route that clears into app HTML after the interstitial or extend the stand with a post-clearance probe page so popup and iframe transitions can be compared before and after Cloudflare verification.

### H-021 - single-session post-clearance runner

- Date: 2026-04-15
- Owner: Codex
- Goal: Replace the noisy two-visit compare flow for challenge routes with one long-lived session that can observe the interstitial, wait for clearance, and only then run context probes on the post-clearance page.
- Change set: Exported the external-lane challenge detection and interaction helpers from `experiments/scripts/run-external-benchmarks.mjs`, then added `experiments/scripts/run-external-clearance-session.mjs` plus `benchmark:external:clearance`. The new runner keeps one browser context alive, polls the page until challenge indicators disappear or a configurable timeout expires, writes the full observation ladder into the run bundle, and then executes `context-probes-v1` in that same cleared session. Followed up with `--save-storage-state` and `--storage-state`, so a manually cleared headed session can be captured once and replayed later for post-clearance probe runs. Added script tests for the summary renderer, storage-state helpers, and a local challenge-like redirect flow that clears into a post-clearance page before running both probes.
- Baseline: The `benchmark:external:compare` path was good enough for load-only versus probe comparisons on normal pages, but on `oyaebu-challenge-clearance-gate` the second branch often added noise and proxy-backed compare runs could even end in `net::ERR_CONNECTION_RESET` on the second visit. Manual browser testing already showed that the route itself can clear into `/post-clearance-probes-v1`; the missing piece was a benchmark path that behaves like one session instead of two separate challenges.
- Result: We now have a lower-noise challenge runner that can artifact each observation while waiting for clearance and then run popup plus cross-origin iframe probes after the interstitial is gone. Local script coverage confirms the session sees the challenge page first, transitions into the post-clearance page, and records both probe artifacts from the final page context.
- Follow-up: Use `benchmark:external:clearance --headless false --save-storage-state ...` on `oyaebu-challenge-clearance-gate`, clear the challenge manually once, and then replay the saved state through `--storage-state ...` to isolate post-clearance probes from the clearance step itself.

### H-022 - manual report versus automation compare

- Date: 2026-04-16
- Owner: Codex
- Goal: Turn the first successful real-browser post-clearance report into a reusable comparison tool so persona mismatches are visible as a concrete table, not a narrative impression.
- Change set: Added `experiments/scripts/run-external-manual-report-compare.mjs`, summary helpers, script tests, and the `benchmark:external:manual-compare` package script. The comparer loads one saved manual report plus one automation artifact and emits a compact mismatch table across page URL/title/heading, `navigator.webdriver`, `navigator.userAgent`, `navigator.languages`, and key UA-CH fields (`architecture`, `platform`, `platformVersion`, `brands`, `fullVersionList`).
- Baseline: We finally had a real post-clearance report from a manually cleared `Arc` session on `challenge.oyaebu.ru/post-clearance-probes-v1`, but comparing it to automation still meant reading two different JSON files and eyeballing the differences.
- Result: We now have a one-command diff for manual-browser versus automation persona. The first `Arc` report made the core drift explicit: post-clearance browser behavior itself was healthy, but the automation persona still diverged on `languages`, `architecture`, `platformVersion`, and UA-CH brand/version shape even before considering Cloudflare challenge clearance.
- Follow-up: Use the compare output as the prioritization list for persona-coherence work in the stealth layer, starting with `languages`, `architecture`, and UA-CH metadata rather than with more challenge retries. The compare summary now also exposes a `persona mismatch count`, so expected host-only drift does not pollute the core browser-surface signal.

### H-023 - host-aligned macOS persona defaults

- Date: 2026-04-16
- Owner: Codex
- Goal: Eliminate the lower-risk macOS persona drift before touching the more detector-sensitive `navigator.userAgent` string and UA-CH brand family.
- Change set: Added host-derived defaults in `src/stealth/user-agent.ts` so the plugin now prefers Chromium-family `intl.accept_languages` from the best local browser profile match, reports `macOS` in UA-CH, uses `sw_vers -productVersion` for macOS `platformVersion`, maps Apple Silicon hosts to `uaData.architecture = "arm"`, and separates the public `navigator.userAgent` Chrome token (`147.0.0.0`) from the higher-entropy `fullVersionList` value. Default Arc/Chromium-like profiles now use a Chromium-only brand family (`Chromium` + `Not.A/Brand`) instead of `Google Chrome`. Also stopped truncating locale-derived worker languages to a single entry and added regression coverage in `tests/network.spec.ts` plus `tests/workers.spec.ts`.
- Baseline: The first manual compare against the cleared Arc report showed `9` mismatches, including `navigator.languages`, `uaData.architecture`, `uaData.platform`, and `uaData.platformVersion`.
- Result: The first pass dropped the compare to `5` mismatches in `experiments/artifacts/external-benchmarks/2026-04-15T15-40-36-826Z/2026-04-15T15-40-36-826Z/summary.md`, leaving only `page.href`, `page.title`, `navigator.userAgent`, `uaData.brands`, and `uaData.fullVersionList`. The follow-up pass then aligned the default UA token and Chromium-family brands/fullVersionList against the same Arc reference, and the compare now sits at only `2` mismatches in `experiments/artifacts/external-benchmarks/2026-04-15T15-50-35-542Z/2026-04-15T15-50-35-542Z/summary.md`: `page.href` and `page.title`, both expected because the automation baseline is still running on `lab.oyaebu.ru` while the manual report came from `challenge.oyaebu.ru`.
- Follow-up: Persona-coherence against the cleared Arc reference is now effectively done for this route. The next useful work should move back up a level: either same-host post-clearance compare on `challenge.oyaebu.ru`, or renewed work on reproducible challenge clearance rather than more default persona tuning.

### H-024 - manual handoff bridge

- Date: 2026-04-16
- Owner: Codex
- Goal: Replace the current “open Arc, save a manual report, then manually feed that id back into compare” workflow with one reproducible handoff command that watches the stand and records the result as a benchmark artifact.
- Change set: Added `experiments/scripts/run-external-manual-handoff.mjs`, `benchmark:external:manual-handoff`, and script coverage in `experiments/scripts/external-manual-handoff.test.mjs`. The new command can derive the manual-report index from an `--open-url`, optionally launch the route in the default browser, wait for a fresh matching manual report by hostname/route, download the full report into the benchmark artifacts tree, and optionally emit an immediate compare summary against an automation artifact.
- Baseline: Real Arc clearance worked, but feeding the result back into the repo still required copying a report id by hand and then running a separate compare command.
- Result: The handoff path now works end-to-end against the live `oyaebu` stand. A live run under `experiments/artifacts/external-benchmarks/2026-04-15T15-57-54-143Z` captured manual report `7490b66a-c75b-4b5e-8ddf-dacf4798b681` and produced `Persona mismatch count: 0` against the current `oyaebu-lab-post-clearance-probes` automation artifact.
- Follow-up result: `manual-handoff` now snapshots the latest matching manual report before opening the browser and waits for the next report id instead of timing out against an already-existing report that happened to arrive near command start.
- Follow-up: Use `benchmark:external:manual-handoff` as the default bridge whenever clearance is only reproducible in a real user browser, and reserve the fully automated clearance runner for experiments where challenge passage itself is the research target.

## H-014 - same-host post-clearance compare closes the last expected drift

- Date: 2026-04-16
- Owner: Codex
- Goal: Remove the last two expected compare mismatches (`page.href`, `page.title`) by running automation on the same `challenge.oyaebu.ru` post-clearance route as the manual Arc report.
- Change set: Added the `oyaebu-challenge-post-clearance-probes` target to `experiments/scripts/external-benchmark-targets.local.json` and documented the same-host compare flow in the README and research loop notes.
- Baseline: Manual-vs-automation compare had already reached `Persona mismatch count: 0`, but total mismatch count still stayed at `2` because automation was running on `lab.oyaebu.ru/post-clearance-probes-v1` while the manual report came from `challenge.oyaebu.ru/post-clearance-probes-v1`.
- Result: The new same-host automation run under `experiments/artifacts/external-benchmarks/2026-04-15T16-35-00-010Z` stayed challenge-free and completed `context-probes-v1 (2/2 ok)` on `https://challenge.oyaebu.ru/post-clearance-probes-v1`. Comparing that artifact against manual report `c892b11b-1ca8-4164-a326-be6bd0e8f78e` produced `Mismatch count: 0` in `experiments/artifacts/external-benchmarks/2026-04-15T16-35-15-571Z`.
- Follow-up: The `oyaebu` stand now gives us a true golden reference: same host, same route, zero drift. The next useful work should move back to challenge/session automation rather than any additional persona tuning.

## H-015 - real-browser cohort summary

- Date: 2026-04-16
- Owner: Codex
- Goal: Turn multiple saved manual reports into a reusable real-browser cohort summary instead of treating each report as an isolated one-off compare.
- Change set: Added `experiments/scripts/run-external-manual-report-cohort.mjs`, `benchmark:external:manual-cohort`, and script coverage in `experiments/scripts/external-manual-report-cohort.test.mjs`. The new summary groups manual reports by browser-family heuristics, reports which browser fields vary across the cohort, and optionally compares each real report against one automation artifact to show where zero persona drift still holds and where it breaks.
- Baseline: A single same-host Arc report already produced `Mismatch count: 0`, but once new reports started arriving from other real profiles there was no compact way to tell whether automation still sat inside the real-world spread or only matched one narrow persona.
- Result: The `oyaebu` cohort grew beyond the original Arc report into Android Chrome, Safari, iPhone Safari, and Firefox-like samples. Across the 8-report cohort, the current automation artifact still matches exactly one report with `Mismatch count: 0`, while the rest diverge by the same core persona fields (`navigator.userAgent`, `navigator.languages`, and UA-CH metadata). That confirms the baseline is not “browser average”; it is one believable desktop Chromium cluster.
- Follow-up result: Two newer same-host post-clearance reports from `2026-04-15T18:51:31.580Z` (`236d1925-ff5d-4dd2-92ed-aca13c87debd`, iPhone `CriOS`) and `2026-04-15T18:53:10.986Z` (`b49b5a8d-c621-4e56-9ce8-0a7cd6342c01`, Windows Chrome) both produced `Mismatch count: 7` and `Persona mismatch count: 7` against the current `oyaebu-challenge-post-clearance-probes` automation artifact. The mismatch set was identical in both compares: `navigator.userAgent`, `navigator.languages`, `uaData.architecture`, `uaData.platform`, `uaData.platformVersion`, `uaData.brands`, and `uaData.fullVersionList`.
- Follow-up: Use the cohort summary whenever new manual reports arrive from different devices or browsers. It should become the quickest way to tell whether a stealth persona is still “one believable member of the crowd” versus “overfit to one reference browser”.

## H-016 - explicit desktop-chromium persona contract

- Date: 2026-04-16
- Owner: Codex
- Goal: Turn the current baseline from an implicit “default UA/UA-CH combo” into an explicit persona contract that says what family of browser we are actually emulating.
- Change set: Added `personaProfile` to `buildUserAgentOverride(...)` in `src/stealth/user-agent.ts`, mirrored it into `WorkerStealthPayload` in `src/stealth/workers.ts`, and added tests covering the default desktop persona plus explicit Android Chrome classification in `tests/network.spec.ts` and `tests/workers.spec.ts`.
- Baseline: The `oyaebu` cohort work already showed that the current stealth output matches one Chromium/macOS cluster cleanly, but that fact only existed in research artifacts and not as an explicit runtime concept.
- Result: The default baseline is now explicitly labeled as either `desktop-chromium` or `desktop-chrome` depending on the host brand profile, while Android Chrome overrides classify as `mobile-chrome-android`. That makes the current design choice visible in code and testable instead of inferred after the fact.
- Follow-up: Keep the default scope narrow. Android, Safari, and Firefox-like reports are now valuable comparison cohorts, but they should not silently expand the responsibilities of the default persona. Any work on those families should begin as an explicit alternative persona branch rather than more tuning on the current baseline.

### H-007 - external benchmark lane scaffold

- Date: 2026-04-15
- Owner: Codex
- Goal: Add a separate opt-in benchmark path for proxy-backed challenge targets so Cloudflare/DataDome-style checks can be planned and artifacted without contaminating the default public detector route.
- Change set: Added `experiments/scripts/run-external-benchmarks.mjs`, an example disabled catalog under `experiments/scripts/external-benchmark-targets.example.json`, a small script test file for catalog selection and plan rendering, and a new `npm run benchmark:external` package script. The lane writes the same style of report, environment snapshot, per-target JSON, and screenshots under `experiments/artifacts/external-benchmarks`, but stays inert unless targets are explicitly enabled or included.
- Baseline: The public detector route was already stable and green, but there was no reproducible harness for challenge-backed targets beyond ad hoc manual probing.
- Result: The external lane now supports `--list` and `--dry-run --include-disabled`, with the example catalog staying disabled by default so routine runs do not accidentally hit placeholder or unapproved targets. Script tests pass, the dry-run output makes the selected proxy requirements explicit, and live runs now reject disabled targets plus `example.invalid` placeholders. The runner also prefers `experiments/scripts/external-benchmark-targets.local.json` when it exists, so real routes can stay local instead of being committed.
- Follow-up: Replace the example catalog entries with owned or explicitly approved routes plus a real proxy cohort before treating this as a live benchmark lane. Keep its artifacts and summaries separate from `public-detectors-v1`.

### H-002 - page fullVersionList parity

- Date: 2026-04-15
- Owner: Codex
- Goal: Check whether the remaining `page.userAgentData.fullVersionList` diff in `experiments/docs/legacy-parity.md` is still caused by our init-script layer and whether it can be removed without touching the public benchmark wins.
- Change set: Removed the dead page-only `buildLegacyHeadlessFullVersionList(...)` special case from the navigator handler, added a regression test that asserts a default stealth page exposes a modern `fullVersionList`, and re-ran both `npm run detectors` and `npm run compare:legacy`.
- Baseline: Public detector route was already at `99.17` with `first suspicion: none`, while `experiments/docs/legacy-parity.md` still showed a page-only `fullVersionList` mismatch against the old plugin.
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
