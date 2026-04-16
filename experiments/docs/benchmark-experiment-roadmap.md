# Benchmark Experiment Roadmap

Last updated: 2026-04-16

## Goal

This document turns the broad question of "what modern software interprets as human-like versus bot-like" into a concrete research backlog.

The goal is not to optimize for a single detector page in isolation. The goal is to build a repeatable experiment loop that tells us which surfaces, inconsistencies, timing patterns, session properties, and environmental traits move our benchmark score, and by how much.

Each experiment below is written as a to-do card:

- what to prepare
- how to run the experiment
- what variations to test
- when to run the benchmark
- what outcome would count as progress

## Core Principles

1. Change one variable at a time.
2. Keep the route, site set, and benchmark suite fixed unless the experiment explicitly tests them.
3. Re-run the benchmark after every meaningful step, not only at the end.
4. Save raw artifacts, not only top-line scores.
5. Prefer reproducible lab conditions over anecdotal "this felt more human".
6. Treat lower detectability as only one output. Stability, repeatability, and interpretability matter just as much.

## Standard Benchmark Loop

Use this loop for every experiment unless the card says otherwise.

1. Run the current baseline.
2. Save:
   - overall score
   - per-detector score
   - first point of suspicion if available
   - raw browser fingerprint dump
   - raw network metadata
   - action timeline
   - environment snapshot
3. Apply exactly one experiment step.
4. Re-run the benchmark.
5. Log the delta.
6. Repeat for the next step or variation.
7. Do a repeatability pass:
   - 3 runs same session
   - 10 runs same day
   - 3 runs on different days

## Common Artifact Checklist

Before starting the backlog, make sure every run can save the same evidence bundle.

- [ ] `run_id`
- [ ] code revision or package version
- [ ] benchmark suite version
- [ ] browser version
- [ ] OS version
- [ ] profile identifier
- [ ] network cohort identifier
- [ ] route identifier
- [ ] seed
- [ ] timestamp
- [ ] raw detector output
- [ ] raw DOM and JS probe snapshot
- [ ] raw event timeline
- [ ] raw request and response metadata
- [ ] summary markdown for human review
- [ ] external evaluation ledger or equivalent note when the run used the external lane

## Priority Map

| Priority | Meaning |
| --- | --- |
| P0 | Foundational. We should do this early because later experiments depend on it. |
| P1 | High-value. Strong chance of explaining benchmark movement. |
| P2 | Secondary. Useful once the foundation and main sensitivities are known. |

## Experiment Tracks

- Track A: Baseline and benchmark quality
- Track B: Browser and JS surface
- Track C: Behavior and interaction dynamics
- Track D: Session history and temporal continuity
- Track E: Network and transport
- Track F: Detector strategy and evaluation quality
- Track G: External challenge realism and decision-boundary mapping

## Current Baseline Snapshot

As of 2026-04-15, the foundational benchmark harness is now in place for the public detector route.

- Canonical route: `public-detectors-v1`
- Canonical suite version: `public-detectors-v1`
- Current stealth baseline:
  - total score `99.17`
  - first suspicion `none`
- Current `Device & Browser Info` status:
  - `✅ You are human!`
  - no failing fingerprint signals on the current public route
- Current `Pixelscan` status:
  - `You're Definitely a Human`
  - grouped `Navigator`, `Webdriver`, `CDP`, and `User Agent` sections are all `Clear`
  - no detected detail signals on the current public route
- Current `CreepJS` signal split:
  - `0% headless`
  - `6% like headless`
  - `100% stealth`
- Remaining detector-route ceiling:
  - `Rebrowser` still reports `1 neutral` check
  - the remaining neutral is `mainWorldExecution`, which is safe by design when routed through an isolated world
- Confirmed current repeatability signal:
  - 3 back-to-back stealth runs
  - total score variance `0.00`
  - same first-suspicion point on all 3 runs

The six-detector public route is now back above the old five-detector baseline after fixing the two Pixelscan-specific bottlenecks: the artificial `contacts` surface and the page-side `console.table` / devtools probe path that was surfacing as `isDevtoolOpen`.

This means the detector-route foundation for `EXP-001`, `EXP-035`, and `EXP-036` is no longer purely hypothetical.

An external benchmark lane is also now scaffolded behind `benchmark:external`, but it is intentionally separate from the default public route and ships with only disabled example targets until we wire in owned or explicitly approved proxy-backed challenge pages.

What is still not done:

- same-day and cross-day repeatability for `EXP-001`
- external validation of the local `EXP-004` action-level signals on real detector or challenge pages
- live proxy-backed target coverage in the new external lane
- an explicit measurement lane for where browser-surface stealth stops helping and edge or server-side scoring takes over
- a request-bot control path to keep browser-stealth wins honest on owned or approved targets
- a black-box honeysite workflow that can measure evasion rate and false-positive cost, not only detector-page cleanliness

## Experiment Cards

### EXP-001 - Baseline Repeatability Audit

- Priority: `P0`
- Hypothesis: if the benchmark itself is noisy, we will over-interpret later gains.
- Current status:
  - Foundation landed for run families, normalized scoring, first-suspicion tracking, and repeatability summaries.
  - Back-to-back repeatability has been validated on `public-detectors-v1`.
  - Same-day and cross-day passes are still pending.
  - Seed-aware route planning and cumulative per-detector checkpoints are now available for follow-up experiments.
- Preparation:
  - [x] Freeze browser version, OS, profile, network cohort, route, and seed policy for the current detector-route baseline.
  - [x] Define one canonical route for all baseline runs.
  - [x] Ensure artifacts are stored under one run family.
- Experiment:
  - [x] Prove the back-to-back repeatability loop works on a smaller 3-run pass.
  - [ ] Run the baseline 10 times back-to-back.
  - [ ] Run the baseline 10 times spread across one day.
  - [ ] Run the baseline once per day for 7 days.
  - [x] Benchmark after each run.
- Variations:
  - [ ] Fixed seed.
  - [ ] Random seed with identical route.
  - [ ] Random seed with route jitter disabled.
- Success signal:
  - Small variance in total score and per-detector score.
  - Stable first-suspicion point across repeats.

### EXP-002 - Seed Sensitivity

- Priority: `P0`
- Hypothesis: some benchmark movement may come from stochastic scheduling rather than meaningful human-like properties.
- Preparation:
  - [x] Expose seed control for detector-route planning plus wait jitter.
  - [ ] Keep everything except the seed fixed.
- Experiment:
  - [ ] Run 20 seeds on the same profile and route.
  - [x] Benchmark after each seed.
  - [x] Rank seeds by best and worst score.
- Variations:
  - [ ] Full route fixed, only timing seed changes.
  - [ ] Timing and path-choice seed changes.
  - [ ] Seeded idle pauses only.
- Success signal:
  - We can quantify how much score movement is pure seed noise.

### EXP-003 - Route Determinism Versus Route Diversity

- Priority: `P1`
- Hypothesis: some detectors reward route diversity while others reward consistency.
- Preparation:
  - [ ] Define one canonical route.
  - [ ] Define three alternative but legitimate routes to the same end state.
- Experiment:
  - [ ] Run the canonical route 5 times.
  - [ ] Run a round-robin of 4 routes 5 times each.
  - [ ] Benchmark after every run.
- Variations:
  - [ ] Linear route.
  - [ ] Search-first route.
  - [ ] Menu-first route.
  - [ ] Backtrack-heavy route.
- Success signal:
  - We learn whether the benchmark prefers route regularity or route plausibility.

### EXP-004 - Per-Step Score Timeline

- Priority: `P0`
- Hypothesis: the most valuable information is not only final score, but the exact step where the session starts looking robotic.
- Preparation:
  - [x] Add checkpoint hooks after each action on a local behavioral-lab route.
  - [x] Add a light-weight partial benchmark mode for cumulative per-detector checkpoints.
- Experiment:
  - [ ] Recompute score after every interaction in the canonical route.
  - [ ] Repeat on three different seeds.
  - [ ] Benchmark after each step.
- Variations:
  - [ ] Per-action checkpoints.
  - [ ] Per-page checkpoints.
  - [ ] Per-request checkpoints.
- Success signal:
  - First-suspicion step becomes visible and repeatable.

### EXP-005 - Profile Age Ladder

- Priority: `P1`
- Hypothesis: profile age and accumulated storage strongly affect perceived legitimacy.
- Preparation:
  - [ ] Create profile cohorts: fresh, 1 day old, 7 days old, 30 days old.
  - [ ] Define how each cohort is "aged" on the lab site.
- Experiment:
  - [ ] Run the same route on each cohort.
  - [ ] Benchmark after every cohort run.
- Variations:
  - [ ] Cookies only.
  - [ ] Cookies plus local storage.
  - [ ] Full browser profile state.
- Success signal:
  - Clear map of how much "lived-in state" changes the score.

### EXP-006 - Storage Surface Decomposition

- Priority: `P1`
- Hypothesis: not all persisted state matters equally; some storage layers may dominate the score.
- Preparation:
  - [ ] Add the ability to restore cookies, localStorage, IndexedDB, cache, and history independently.
- Experiment:
  - [ ] Start from a clean profile.
  - [ ] Add one storage layer at a time.
  - [ ] Benchmark after each added layer.
- Variations:
  - [ ] Cookies only.
  - [ ] Cookies plus cache.
  - [ ] Cookies plus localStorage plus IndexedDB.
  - [ ] Full state.
- Success signal:
  - We identify the highest-impact persistence layers.

### EXP-007 - Entry Source Plausibility

- Priority: `P1`
- Hypothesis: entering every session directly may look less natural than arriving through plausible referrers or internal navigation.
- Preparation:
  - [ ] Define allowed lab entry sources.
  - [ ] Ensure referral state is visible in logs.
- Experiment:
  - [ ] Run the route from direct entry.
  - [ ] Run from internal navigation.
  - [ ] Run from search-like entry on the lab site.
  - [ ] Benchmark after each source type.
- Variations:
  - [ ] Direct open.
  - [ ] Internal link.
  - [ ] Search results page.
  - [ ] Bookmark-like revisit.
- Success signal:
  - We know whether "appearing from nowhere" is being penalized.

### EXP-008 - Browser Version Cohort Audit

- Priority: `P1`
- Hypothesis: some scores are driven by version novelty or mismatch rather than behavior.
- Preparation:
  - [ ] Prepare a version matrix across stable, beta, and previous stable if available.
  - [ ] Keep profile and route fixed.
- Experiment:
  - [ ] Run the canonical route on each version.
  - [ ] Benchmark after each version.
- Variations:
  - [ ] Same OS, different browser versions.
  - [ ] Same version, different OS release.
- Success signal:
  - We can isolate environment drift from actual behavior quality.

### EXP-009 - JS Surface Snapshot Diff

- Priority: `P1`
- Hypothesis: the benchmark may rely on a small subset of JS surface inconsistencies.
- Preparation:
  - [ ] Build a probe that snapshots key browser APIs and descriptors.
  - [ ] Save snapshots before and after every run.
- Experiment:
  - [ ] Compare snapshot diffs across high-score and low-score runs.
  - [ ] Benchmark each compared run.
- Variations:
  - [ ] Page context only.
  - [ ] Worker context.
  - [ ] Cross-origin iframe context where possible on the lab site.
- Success signal:
  - We get a ranked list of JS surface diffs correlated with score changes.

### EXP-010 - Cross-Context Consistency Audit

- Priority: `P1`
- Hypothesis: the benchmark may reward consistency between page, worker, iframe, and navigator-exposed values more than any single value.
- Preparation:
  - [ ] Extend probes to page, dedicated worker, shared worker if available, and iframe.
- Experiment:
  - [ ] Record values from every context in one session.
  - [ ] Benchmark the run.
  - [ ] Repeat across multiple environments.
- Variations:
  - [ ] Same profile, different browser version.
  - [ ] Same browser, different profile age.
- Success signal:
  - We can express a context-consistency score and compare it with benchmark output.

### EXP-011 - Restart Stability

- Priority: `P1`
- Hypothesis: unstable outputs across browser restarts may look more suspicious than slightly imperfect but stable outputs.
- Preparation:
  - [ ] Capture canvas, WebGL, audio, fonts, and key API outputs per restart.
- Experiment:
  - [ ] Restart the browser 20 times on the same machine and profile.
  - [ ] Run the same short route each time.
  - [ ] Benchmark after every restart.
- Variations:
  - [ ] Warm restarts.
  - [ ] Full machine restarts.
  - [ ] Idle machine versus loaded machine.
- Success signal:
  - We can measure restart-to-restart drift and correlate it with score changes.

### EXP-012 - Input Modality Matrix

- Priority: `P1`
- Hypothesis: different legitimate input styles may produce different benchmark interpretations of "human-like".
- Preparation:
  - [ ] Build route variants for mouse-heavy, keyboard-heavy, mixed, and scroll-heavy interaction.
- Experiment:
  - [ ] Run the same task through each modality.
  - [ ] Benchmark after every modality run.
- Variations:
  - [ ] Mouse dominant.
  - [ ] Keyboard dominant.
  - [ ] Mixed.
  - [ ] Minimal interaction.
- Success signal:
  - We learn whether the benchmark assumes one preferred modality.

### EXP-013 - Interaction Density Ladder

- Priority: `P1`
- Hypothesis: robotic sessions may be flagged partly because they are too sparse or too dense in emitted events.
- Preparation:
  - [ ] Define sparse, medium, and dense action profiles.
  - [ ] Keep the same route end state.
- Experiment:
  - [ ] Run each density profile on the same route.
  - [ ] Benchmark after each density level.
- Variations:
  - [ ] Even spacing.
  - [ ] Bursty clusters.
  - [ ] Mixed clusters with idle spans.
- Success signal:
  - We identify event-density regimes that the benchmark rewards or punishes.

### EXP-014 - Think-Time Distribution Study

- Priority: `P1`
- Hypothesis: the shape of pauses matters more than the average pause length.
- Preparation:
  - [ ] Support configurable pause distributions.
  - [ ] Collect real dwell-time baselines from the lab site if available.
- Experiment:
  - [ ] Run the route with fixed pauses.
  - [ ] Run with log-normal pauses.
  - [ ] Run with a two-mode mixture of short and long pauses.
  - [ ] Benchmark after each distribution.
- Variations:
  - [ ] Fixed.
  - [ ] Log-normal.
  - [ ] Gamma.
  - [ ] Mixture model.
- Success signal:
  - We see whether score is driven by temporal regularity versus temporal plausibility.

### EXP-015 - Scroll Dynamics Study

- Priority: `P1`
- Hypothesis: scroll behavior may be one of the easiest ways for the benchmark to separate scripted from unscripted usage.
- Preparation:
  - [ ] Define pages that require meaningful reading and scanning.
  - [ ] Log scroll deltas, velocity, pauses, and direction changes.
- Experiment:
  - [ ] Run the route with minimal scroll.
  - [ ] Run with section-based scroll and pauses.
  - [ ] Run with highly regular scroll.
  - [ ] Benchmark after each run.
- Variations:
  - [ ] No scroll.
  - [ ] Burst scroll.
  - [ ] Section pause scroll.
  - [ ] Back-and-forth review scroll.
- Success signal:
  - We quantify which scroll families the benchmark treats as more human-like.

### EXP-016 - Mouse Trajectory Family Study

- Priority: `P1`
- Hypothesis: the benchmark may be more sensitive to movement geometry and stopping patterns than to raw click timing.
- Preparation:
  - [ ] Save full cursor trajectories for every run.
  - [ ] Define trajectory families on the lab route.
- Experiment:
  - [ ] Compare minimal motion, direct-target motion, exploratory motion, and hover-rich motion.
  - [ ] Benchmark after each family.
- Variations:
  - [ ] Straight target acquisition.
  - [ ] Curved target acquisition.
  - [ ] Exploratory pre-click movement.
  - [ ] Hover before commit.
- Success signal:
  - We can map score deltas to trajectory families.

### EXP-017 - Typing Dynamics and Correction Behavior

- Priority: `P1`
- Hypothesis: benchmarks may expect not just typing cadence but also correction and revision behavior.
- Preparation:
  - [ ] Choose one short form and one long form on the lab site.
  - [ ] Record keydown, keyup, paste, delete, and correction events.
- Experiment:
  - [ ] Run direct typing.
  - [ ] Run typing with occasional corrections.
  - [ ] Run paste-only input.
  - [ ] Benchmark after each input style.
- Variations:
  - [ ] Type-only.
  - [ ] Type plus backspace corrections.
  - [ ] Paste plus small edits.
  - [ ] Search-box versus form-field behavior.
- Success signal:
  - We understand whether the benchmark models text entry as a behavioral signal.

### EXP-018 - Error and Recovery Study

- Priority: `P1`
- Hypothesis: perfectly efficient sessions may look less human than sessions with small legitimate mistakes and recovery paths.
- Preparation:
  - [ ] Define safe mistakes on the lab route: wrong click, back navigation, re-open, field correction.
- Experiment:
  - [ ] Run a perfect route.
  - [ ] Run the same route with one controlled mistake.
  - [ ] Run with several mistakes.
  - [ ] Benchmark after each route.
- Variations:
  - [ ] One mistake near the start.
  - [ ] One mistake near the end.
  - [ ] Multiple mistakes.
- Success signal:
  - We learn whether controlled imperfection helps, hurts, or has no effect.

### EXP-019 - Focus, Blur, and Background Life

- Priority: `P1`
- Hypothesis: always staying perfectly focused on one tab may be less typical than realistic focus changes.
- Preparation:
  - [ ] Add instrumentation for focus, blur, visibility, and idle events.
- Experiment:
  - [ ] Run a fully focused route.
  - [ ] Run a route with occasional tab switches.
  - [ ] Run a route with brief backgrounding.
  - [ ] Benchmark after each pattern.
- Variations:
  - [ ] No blur.
  - [ ] Rare blur.
  - [ ] Frequent blur.
- Success signal:
  - We learn whether lifecycle realism moves the score.

### EXP-020 - Session Length Ladder

- Priority: `P1`
- Hypothesis: some sessions are only flagged after enough interactions accumulate.
- Preparation:
  - [ ] Define short, medium, long, and extra-long routes.
- Experiment:
  - [ ] Run all route lengths on the same profile.
  - [ ] Benchmark after each route length.
- Variations:
  - [ ] 30-second route.
  - [ ] 2-minute route.
  - [ ] 10-minute route.
  - [ ] 30-minute route.
- Success signal:
  - We see whether suspicion is immediate or cumulative.

### EXP-021 - Cross-Day Continuity

- Priority: `P1`
- Hypothesis: a benchmark may reward continuity over time even when per-session behavior is unchanged.
- Preparation:
  - [ ] Reserve one persistent profile.
  - [ ] Define a daily route with minor variation.
- Experiment:
  - [ ] Run one session per day for 14 days.
  - [ ] Benchmark after each daily run.
- Variations:
  - [ ] Same time every day.
  - [ ] Naturally varying times.
  - [ ] Missed day inserted.
- Success signal:
  - We can observe continuity effects and temporal drift.

### EXP-022 - Time-of-Day and Day-of-Week Study

- Priority: `P2`
- Hypothesis: temporal plausibility may be a hidden prior in some systems.
- Preparation:
  - [ ] Schedule runs across morning, afternoon, evening, and night.
- Experiment:
  - [ ] Run the same route in each slot.
  - [ ] Benchmark after every time slot.
- Variations:
  - [ ] Weekday.
  - [ ] Weekend.
  - [ ] Same local timezone, different slot.
- Success signal:
  - We learn whether the benchmark is sensitive to calendar rhythm.

### EXP-023 - Network Cohort Matrix

- Priority: `P1`
- Hypothesis: network cohort may dominate score even when browser and behavior are fixed.
- Preparation:
  - [ ] Define network cohorts available in the lab.
  - [ ] Keep browser and route fixed.
- Experiment:
  - [ ] Run the same route on each cohort.
  - [ ] Benchmark after every cohort run.
- Variations:
  - [ ] Home-like network.
  - [ ] Office-like network.
  - [ ] Mobile-like network.
  - [ ] VPN-like lab network.
- Success signal:
  - We can quantify how much score movement is network-driven.

### EXP-024 - IP Stickiness and Continuity

- Priority: `P1`
- Hypothesis: continuity of network identity across and within sessions may affect the human/bot interpretation.
- Preparation:
  - [ ] Ability to hold or rotate network identity in the lab.
- Experiment:
  - [ ] Run fixed-IP sessions.
  - [ ] Run per-session IP changes.
  - [ ] Run mid-session IP changes if the lab allows it safely.
  - [ ] Benchmark after each pattern.
- Variations:
  - [ ] Sticky across days.
  - [ ] Rotate per day.
  - [ ] Rotate per session.
  - [ ] Rotate mid-session.
- Success signal:
  - We learn whether continuity is scored independently of behavior.

### EXP-025 - Latency and Jitter Envelope

- Priority: `P2`
- Hypothesis: unusually stable or unusually synthetic timing may be detectable even when actions look reasonable.
- Preparation:
  - [ ] Add network shaping in the lab.
- Experiment:
  - [ ] Run baseline latency.
  - [ ] Run high latency.
  - [ ] Run high jitter.
  - [ ] Benchmark after each shaping profile.
- Variations:
  - [ ] Low latency stable.
  - [ ] Medium latency.
  - [ ] High latency with jitter.
  - [ ] Burst loss and retry.
- Success signal:
  - We see whether transport realism changes benchmark judgment.

### EXP-026 - Failure and Retry Handling

- Priority: `P1`
- Hypothesis: recovery behavior after errors may reveal robotic orchestration more clearly than steady-state success paths.
- Preparation:
  - [ ] Introduce controlled lab errors: `429`, `5xx`, timeout, slow response.
- Experiment:
  - [ ] Run the route with one induced failure.
  - [ ] Compare retry, abandon, and delayed retry policies.
  - [ ] Benchmark after each policy.
- Variations:
  - [ ] Immediate retry.
  - [ ] Delayed retry.
  - [ ] Alternate path.
  - [ ] Stop and exit.
- Success signal:
  - We learn which recovery patterns the benchmark rewards or penalizes.

### EXP-027 - Concurrency and Burstiness

- Priority: `P1`
- Hypothesis: orchestration style may look robotic even when individual events seem plausible.
- Preparation:
  - [ ] Add controls for parallel page work, parallel requests, and burst scheduling.
- Experiment:
  - [ ] Run fully sequentially.
  - [ ] Run with limited concurrency.
  - [ ] Run with bursts.
  - [ ] Benchmark after each mode.
- Variations:
  - [ ] Sequential.
  - [ ] Low parallelism.
  - [ ] Burst clusters.
  - [ ] Background prefetch-like behavior.
- Success signal:
  - We understand whether burst structure is a major benchmark input.

### EXP-028 - Honeypot and Decoy Sensitivity

- Priority: `P1`
- Hypothesis: interaction with hidden or irrelevant elements is a strong separator and should be measured explicitly.
- Preparation:
  - [ ] Add safe honeypots to the lab site.
  - [ ] Log all interactions with decoy elements.
- Experiment:
  - [ ] Run the route without decoys.
  - [ ] Run with DOM decoys.
  - [ ] Run with off-screen decoys.
  - [ ] Benchmark after each setup.
- Variations:
  - [ ] Hidden field.
  - [ ] Off-screen link.
  - [ ] Inert button.
  - [ ] Honey property probe.
- Success signal:
  - We can tell whether the agent is over-reading or over-interacting with the page.

### EXP-029 - Content-Coherence Navigation

- Priority: `P2`
- Hypothesis: content-aware detectors may look at whether page transitions make semantic sense.
- Preparation:
  - [ ] Label the lab routes by semantic coherence.
- Experiment:
  - [ ] Run a coherent task-oriented route.
  - [ ] Run a structurally valid but semantically incoherent route.
  - [ ] Benchmark after each route.
- Variations:
  - [ ] Read article then related article.
  - [ ] Read article then unrelated category.
  - [ ] Search then open relevant result.
  - [ ] Search then open random result.
- Success signal:
  - We learn whether content coherence matters to the benchmark.

### EXP-030 - Environment Load and Resource Pressure

- Priority: `P2`
- Hypothesis: CPU, memory, and render pressure may create or remove suspicious regularity in timing.
- Preparation:
  - [ ] Add load profiles on the lab machine.
- Experiment:
  - [ ] Run the route idle.
  - [ ] Run under CPU load.
  - [ ] Run under memory pressure.
  - [ ] Benchmark after each load profile.
- Variations:
  - [ ] CPU only.
  - [ ] Memory only.
  - [ ] Combined load.
- Success signal:
  - We can separate timing realism from machine-state artifacts.

### EXP-031 - Accessibility-Style Usage Audit

- Priority: `P1`
- Hypothesis: a benchmark may incorrectly treat legitimate accessibility-heavy usage as robotic.
- Preparation:
  - [ ] Build routes for keyboard-only and reduced-motion interaction on the lab site.
- Experiment:
  - [ ] Run keyboard-only navigation.
  - [ ] Run reduced-motion style pacing.
  - [ ] Benchmark after each run.
- Variations:
  - [ ] Keyboard-only.
  - [ ] Mixed keyboard and mouse.
  - [ ] Reduced-motion route.
- Success signal:
  - We know whether the benchmark confuses accessibility with automation.

### EXP-032 - Hard Negative Cohorts

- Priority: `P0`
- Hypothesis: "robotic-looking" does not always mean non-human; benchmark quality depends on hard negative coverage.
- Preparation:
  - [ ] Define legitimate but unusual cohorts: QA users, admins, power users, accessibility users.
  - [ ] Collect a small but clean set of traces from each cohort on the lab site.
- Experiment:
  - [ ] Run the benchmark across every hard negative cohort.
  - [ ] Compare against the standard baseline.
- Variations:
  - [ ] Repetitive admin flows.
  - [ ] Very fast expert flows.
  - [ ] Accessibility-heavy flows.
  - [ ] Long-form research flows.
- Success signal:
  - False-positive-like benchmark behavior becomes visible early.

### EXP-033 - Hybrid Human Plus Automation Sessions

- Priority: `P2`
- Hypothesis: mixed-control sessions may expose where the benchmark places the human/bot boundary.
- Preparation:
  - [ ] Define safe handoff points in the lab route.
- Experiment:
  - [ ] Human start, automated finish.
  - [ ] Automated start, human finish.
  - [ ] Benchmark after every handoff layout.
- Variations:
  - [ ] Handoff after login.
  - [ ] Handoff after first content page.
  - [ ] Handoff just before form submit.
- Success signal:
  - We identify whether the benchmark is front-loaded or dominated by later steps.

### EXP-034 - Cross-Site Generalization

- Priority: `P2`
- Hypothesis: an apparent gain on one site class may not generalize to another.
- Preparation:
  - [ ] Stand up or select three internal lab surfaces: content site, search/listing site, form-heavy site.
- Experiment:
  - [ ] Run the same experiment family on all three sites.
  - [ ] Benchmark after each site run.
- Variations:
  - [ ] Same route shape, different site.
  - [ ] Site-specific route adapted to each surface.
- Success signal:
  - We learn which findings are universal versus site-specific.

### EXP-035 - Detector Weight Decomposition

- Priority: `P0`
- Hypothesis: progress is easier to reason about when we know which detectors or sub-scores actually move.
- Current status:
  - Initial detector normalization and equal-weight composite scoring are now implemented.
  - Run-family summaries can already report per-detector variance and score movement.
  - Weight experimentation itself is still pending.
- Preparation:
  - [x] Normalize detector outputs into one comparable report.
  - [x] Track sub-score deltas per run.
- Experiment:
  - [ ] Re-run the last 20 experiment results through one summary board.
  - [ ] Inspect which detectors move together and which disagree.
- Variations:
  - [ ] Equal detector weights.
  - [ ] Detector-family weights by surface.
  - [ ] Stability-adjusted weights.
- Success signal:
  - We stop treating one composite score as the only truth.

### EXP-036 - Feature Attribution Pass

- Priority: `P0`
- Hypothesis: the benchmark becomes far more useful once every score change can be traced back to contributing features.
- Current status:
  - Initial feature attribution now exists as normalized per-metric diffs plus a first-suspicion heuristic.
  - Deeper grouped attribution across browser, behavior, session, and network is still pending.
- Preparation:
  - [x] Add per-run feature attribution or at least feature diff summaries.
- Experiment:
  - [ ] For every high delta run, inspect which measured features changed.
  - [ ] Benchmark after each instrumentation update.
- Variations:
  - [ ] Raw diff report.
  - [ ] Top changed features only.
  - [ ] Grouped by browser, behavior, session, network.
- Success signal:
  - Every improvement claim can point to likely causal features.

### EXP-037 - Factorial Interaction Study

- Priority: `P1`
- Hypothesis: the benchmark may respond mostly to interactions between variables rather than single variables.
- Preparation:
  - [ ] Pick 4 high-impact factors from earlier P0 and P1 experiments.
  - [ ] Design a fractional factorial plan.
- Experiment:
  - [ ] Run the interaction matrix.
  - [ ] Benchmark after every cell.
- Variations:
  - [ ] Browser surface x network cohort.
  - [ ] Behavior density x profile age.
  - [ ] Think-time x session length.
- Success signal:
  - We identify interaction effects that one-variable experiments miss.

### EXP-038 - Threshold and Calibration Sweep

- Priority: `P1`
- Hypothesis: good ranking may still produce poor decisions if thresholds are miscalibrated.
- Preparation:
  - [ ] Build labeled cohorts: standard baseline, hard negatives, clearly automated lab traces.
- Experiment:
  - [ ] Sweep decision thresholds over historical run data.
  - [ ] Recompute separation quality.
- Variations:
  - [ ] One global threshold.
  - [ ] Per-site threshold.
  - [ ] Per-session-age threshold.
- Success signal:
  - We get an operating region, not just a raw score.

### EXP-039 - Ground Truth Audit

- Priority: `P0`
- Hypothesis: noisy labels can make the benchmark look smarter or dumber than it really is.
- Preparation:
  - [ ] Sample runs across high, medium, and low scores.
  - [ ] Create a manual review rubric: human, automation, hybrid, unknown.
- Experiment:
  - [ ] Re-label a review subset.
  - [ ] Compare benchmark outputs against reviewed labels.
  - [ ] Benchmark after every re-labeled batch if thresholding changes.
- Variations:
  - [ ] Strict labeling.
  - [ ] Soft labeling with unknown class.
- Success signal:
  - We know how much of benchmark behavior is explainable by label noise.

### EXP-040 - Benchmark Robustness to Cosmetic Change

- Priority: `P2`
- Hypothesis: a good benchmark should not swing wildly on irrelevant cosmetic differences.
- Preparation:
  - [ ] Prepare small harmless lab changes: text edits, layout shifts, non-semantic DOM changes.
- Experiment:
  - [ ] Run the same route before and after cosmetic changes.
  - [ ] Benchmark after each change.
- Variations:
  - [ ] Text-only changes.
  - [ ] Small layout changes.
  - [ ] DOM reorder without behavior change.
- Success signal:
  - We learn whether the benchmark is stable enough to trust over time.

### EXP-041 - Browser Versus Edge Decision Boundary

- Priority: `P0`
- Hypothesis: a meaningful share of challenge outcomes now comes from signals outside the browser-surface stealth layer, so the experiment loop needs to separate those causes explicitly.
- Preparation:
  - [ ] Define a per-run ledger that splits browser coherence, session continuity, network cohort, and challenge outcome.
  - [ ] Start from `experiments/docs/external-evaluation-ledger.md` instead of inventing an ad-hoc note format.
  - [ ] Choose one owned or explicitly approved target with stable enough routing for repeated runs.
- Experiment:
  - [ ] Run `vanilla`, `stealth`, manual-browser, and saved-storage-state variants against the same target family.
  - [ ] Record which branch changes page-surface drift versus which branch changes challenge outcome.
  - [ ] Benchmark after every branch.
- Variations:
  - [ ] Same proxy cohort.
  - [ ] No proxy versus proxy.
  - [ ] Fresh state versus carried state.
- Success signal:
  - We can say which failures still look browser-shaped and which are more likely network, proxy, or vendor-intel shaped.

### EXP-042 - Persona Drift Timeline

- Priority: `P1`
- Hypothesis: some sessions only become suspicious when the same persona is observed across time, restarts, or reused state, not on the first page snapshot.
- Preparation:
  - [ ] Pick one canonical persona artifact schema across page, worker, iframe, popup, and post-clearance states.
  - [ ] Decide the comparison intervals: same session, same day, and cross-day.
- Experiment:
  - [ ] Re-run the same persona through short and long gaps.
  - [ ] Compare drift after restart, after storage-state reuse, and after real-browser handoff.
  - [ ] Benchmark after each interval family.
- Variations:
  - [ ] Same-session checkpoints.
  - [ ] Restarted browser with same state.
  - [ ] Cross-day replay.
- Success signal:
  - We can rank which fields or contexts drift first, and whether that drift correlates with challenge pressure.

### EXP-043 - Request-Bot Control Lane

- Priority: `P1`
- Hypothesis: some external targets mostly care about request-layer or network-layer features, so a browser-only comparison hides the real decision boundary.
- Preparation:
  - [ ] Define a minimal non-browser control client for owned or explicitly approved routes.
  - [ ] Align request logging so browser and request-bot runs can be compared on the same target.
- Experiment:
  - [ ] Run the same target family with a request client, vanilla Playwright, and stealth Playwright.
  - [ ] Compare challenge outcome, route progression, and any server-visible response metadata.
  - [ ] Benchmark after each lane.
- Variations:
  - [ ] Shared proxy cohort.
  - [ ] Direct network path.
  - [ ] Token or cookie reuse where allowed on the owned stand.
- Success signal:
  - We stop attributing request-layer or network-only failures to browser stealth gaps.

### EXP-044 - Honeysite Evasion-Rate Harness

- Priority: `P0`
- Hypothesis: detector pages are useful guardrails, but the most decision-useful metric for future work is controlled evasion rate on an owned or ethical honeysite route.
- Preparation:
  - [ ] Stand up one honeysite or controlled challenge route with auditable outcomes.
  - [ ] Define one evaluation sheet for challenge rate, false-positive cost, conversion impact, and evasion rate.
  - [ ] Reuse the honeysite sheet in `experiments/docs/external-evaluation-ledger.md` so runs stay comparable.
- Experiment:
  - [ ] Run repeated A/B families across `vanilla`, `stealth`, hybrid handoff, and manual browser flows.
  - [ ] Log per-step outcome and final decision.
  - [ ] Re-run on multiple days.
- Variations:
  - [ ] Browser-only route.
  - [ ] Challenge route.
  - [ ] Post-clearance route with follow-up actions.
- Success signal:
  - We can talk about controlled evasion rate and session survival instead of only "this detector page looked green."

### EXP-045 - Network Blind-Spot Ledger

- Priority: `P0`
- Hypothesis: explicitly naming what the package cannot influence will make external results easier to interpret and future work easier to scope.
- Preparation:
  - [ ] Define a checklist for TLS or JA4, HTTP/2, IP or ASN reputation, proxy health, geolocation, and vendor reputation.
  - [ ] Add a place in experiment notes to mark each item as controlled, observed, or unknown.
  - [ ] Reuse the blind-spot checklist in `experiments/docs/external-evaluation-ledger.md`.
- Experiment:
  - [ ] Apply the checklist to every external target family run.
  - [ ] Compare whether "unknown" blind spots correlate with noisy or contradictory outcomes.
- Variations:
  - [ ] Public detector route.
  - [ ] Owned challenge route.
  - [ ] Proxy-backed external route.
- Success signal:
  - External experiment summaries become more honest and less likely to blame browser stealth for cross-layer unknowns.

### EXP-046 - Real-Browser Cohort Stratification

- Priority: `P1`
- Hypothesis: "manual browser parity" is more useful when the cohort is explicitly stratified by browser family, locale, device class, and route timing instead of treated as one undifferentiated pile.
- Preparation:
  - [ ] Extend the manual-report cohort summary with family, locale, and device-group buckets.
  - [ ] Define which comparisons count as desktop-baseline, comparison cohort, and out-of-scope branch.
- Experiment:
  - [ ] Re-summarize the existing manual cohort under explicit buckets.
  - [ ] Compare one automation artifact against each bucket separately.
  - [ ] Benchmark after each new cohort update if acceptance criteria move.
- Variations:
  - [ ] Desktop Chromium family.
  - [ ] Mobile Chrome family.
  - [ ] Safari or Firefox comparison cohorts.
- Success signal:
  - We can tell whether a "match" means believable within the intended baseline or merely close to one lucky manual report.

## Suggested Execution Order

### Phase 1 - Instrumentation and trust building

- [ ] EXP-001 Baseline Repeatability Audit
- [ ] EXP-004 Per-Step Score Timeline
- [ ] EXP-041 Browser Versus Edge Decision Boundary
- [ ] EXP-044 Honeysite Evasion-Rate Harness
- [ ] EXP-045 Network Blind-Spot Ledger
- [ ] EXP-032 Hard Negative Cohorts
- [x] EXP-035 Detector Weight Decomposition
- [x] EXP-036 Feature Attribution Pass
- [ ] EXP-039 Ground Truth Audit

### Phase 2 - Main sensitivity mapping

- [ ] EXP-002 Seed Sensitivity
- [ ] EXP-005 Profile Age Ladder
- [ ] EXP-006 Storage Surface Decomposition
- [ ] EXP-009 JS Surface Snapshot Diff
- [ ] EXP-010 Cross-Context Consistency Audit
- [ ] EXP-012 Input Modality Matrix
- [ ] EXP-013 Interaction Density Ladder
- [ ] EXP-014 Think-Time Distribution Study
- [ ] EXP-018 Error and Recovery Study
- [ ] EXP-023 Network Cohort Matrix
- [ ] EXP-024 IP Stickiness and Continuity
- [ ] EXP-043 Request-Bot Control Lane
- [ ] EXP-026 Failure and Retry Handling
- [ ] EXP-027 Concurrency and Burstiness

### Phase 3 - Higher-order modeling

- [ ] EXP-011 Restart Stability
- [ ] EXP-015 Scroll Dynamics Study
- [ ] EXP-016 Mouse Trajectory Family Study
- [ ] EXP-017 Typing Dynamics and Correction Behavior
- [ ] EXP-019 Focus, Blur, and Background Life
- [ ] EXP-020 Session Length Ladder
- [ ] EXP-021 Cross-Day Continuity
- [ ] EXP-042 Persona Drift Timeline
- [ ] EXP-028 Honeypot and Decoy Sensitivity
- [ ] EXP-031 Accessibility-Style Usage Audit
- [ ] EXP-037 Factorial Interaction Study
- [ ] EXP-038 Threshold and Calibration Sweep

### Phase 4 - Generalization and robustness

- [ ] EXP-003 Route Determinism Versus Route Diversity
- [ ] EXP-007 Entry Source Plausibility
- [ ] EXP-008 Browser Version Cohort Audit
- [ ] EXP-022 Time-of-Day and Day-of-Week Study
- [ ] EXP-025 Latency and Jitter Envelope
- [ ] EXP-029 Content-Coherence Navigation
- [ ] EXP-030 Environment Load and Resource Pressure
- [ ] EXP-033 Hybrid Human Plus Automation Sessions
- [ ] EXP-034 Cross-Site Generalization
- [ ] EXP-046 Real-Browser Cohort Stratification
- [ ] EXP-040 Benchmark Robustness to Cosmetic Change

## Experiment Log Template

Copy this block when starting an experiment:

```md
### EXP-xxx - title

- Date:
- Owner:
- Priority:
- Hypothesis:
- Environment:
- Baseline score:
- Steps run:
- Benchmark checkpoints:
- Result:
- Interpretation:
- Follow-up:
- Artifacts:
```

## What A Good Outcome Looks Like

A good outcome is not just "score improved".

A good outcome means at least one of the following became clearer:

- a benchmark surface is now measurable and attributable
- a source of noise was removed
- a false positive risk was exposed
- one detector family was separated from another
- a new stable research axis was added to the loop
- the first-suspicion point became easier to localize
- an interaction effect became visible

If a run improves one score but makes the system less stable or less interpretable, write that down as a tradeoff instead of counting it as a clean win.
