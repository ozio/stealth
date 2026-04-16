import fs from 'node:fs/promises'
import path from 'node:path'

import { chromium } from 'playwright'

import { stealth } from '../../dist/index.js'
import {
  createBenchmarkRunContext,
  projectRoot,
  parseCliArgs,
  recordTimelineEvent,
  writeEnvironmentSnapshot,
  writeJsonFile,
  writeTextFile
} from './benchmark-harness.mjs'
import {
  buildExternalBrowserLaunchOptions,
  collectExternalPageSnapshot,
  detectExternalChallengeIndicators,
  externalArtifactsRoot,
  loadExternalStorageState,
  loadExternalBenchmarkCatalog,
  renderExternalBenchmarkPlan,
  resolveExternalBrowserRuntimeOptions,
  resolveExternalBenchmarkCatalogPath,
  resolveExternalProxyConfig,
  resolveExternalRuntimePath,
  resolveExternalStorageStatePath,
  runExternalInteractionProfile,
  saveExternalStorageState,
  selectExternalTargets,
  validateExternalLiveTargets
} from './run-external-benchmarks.mjs'

const DEFAULT_INTERACTION_PROFILE = 'context-probes-v1'
const DEFAULT_POLL_INTERVAL_MS = 500
const EXTERNAL_CLEARANCE_ROUTE_ID = 'external-target-clearance-session-v1'
const EXTERNAL_CLEARANCE_SCENARIO_KEY = 'external__headless__clearance_session'

function normalizePositiveInteger(value, fallback) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.floor(value)
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number.parseInt(value, 10)
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed
    }
  }
  return fallback
}

export function summarizeExternalClearanceSession(result) {
  return {
    status: result.status,
    cleared: result.clearance.cleared,
    timedOut: result.clearance.timedOut === true,
    observationCount: result.clearance.observations.length,
    interactionProfile: result.interactionProfile,
    interactionSummary:
      result.interactionSummary ?? {
        profile: result.interactionProfile,
        stepCount: 0,
        okCount: 0,
        failedStepIds: []
      },
    finalUrl: result.finalUrl ?? result.url,
    finalTitle: result.title ?? '',
    finalHeading: result.heading ?? '',
    finalChallengeIndicators:
      result.challengeIndicators ?? result.clearance.finalObservation?.challengeIndicators ?? []
  }
}

export {
  loadExternalStorageState,
  resolveExternalRuntimePath,
  resolveExternalStorageStatePath,
  saveExternalStorageState
} from './run-external-benchmarks.mjs'

export function renderExternalClearanceSessionSummary(report) {
  const lines = [
    '# External Clearance Session',
    '',
    `- Run ID: \`${report.runId}\``,
    `- Run family: \`${report.runFamily}\``,
    `- Target: \`${report.target.id}\``,
    `- Status: \`${report.summary.status}\``,
    `- Clearance: \`${report.summary.cleared ? 'cleared' : report.summary.timedOut ? 'timed-out' : 'blocked'}\``,
    `- Interaction profile: \`${report.summary.interactionProfile}\``,
    `- Interaction steps: \`${report.summary.interactionSummary.okCount}/${report.summary.interactionSummary.stepCount}\``,
    `- Final challenge indicators: \`${report.summary.finalChallengeIndicators.length > 0 ? report.summary.finalChallengeIndicators.join(', ') : 'none'}\``,
    `- Final URL: \`${report.summary.finalUrl}\``,
    ''
  ]

  lines.push('| Observation | Elapsed ms | Challenge | URL | Title |')
  lines.push('| --- | --- | --- | --- | --- |')

  for (const [index, observation] of report.clearance.observations.entries()) {
    lines.push(
      `| ${index + 1} | ${observation.elapsedMs} | ${observation.challengeIndicators.length > 0 ? observation.challengeIndicators.join(', ') : 'none'} | ${observation.url} | ${observation.title || '-'} |`
    )
  }

  lines.push('')
  return `${lines.join('\n')}\n`
}

async function captureClearanceObservation(page, target, startedAtMs) {
  const snapshot = await collectExternalPageSnapshot(page)
  const challengeIndicators = detectExternalChallengeIndicators(target, snapshot)

  return {
    at: new Date().toISOString(),
    elapsedMs: Date.now() - startedAtMs,
    url: page.url(),
    title: snapshot.title,
    heading: snapshot.heading,
    challengeIndicators,
    bodySnippet: snapshot.bodyText.slice(0, 2_000)
  }
}

function isTransientNavigationError(error) {
  if (!(error instanceof Error)) {
    return false
  }

  return (
    error.message.includes('Execution context was destroyed') ||
    error.message.includes('Target page, context or browser has been closed') ||
    error.message.includes('Frame was detached')
  )
}

export async function captureClearanceObservationWithRetry(
  page,
  target,
  startedAtMs,
  options = {}
) {
  const maxAttempts = normalizePositiveInteger(options.maxAttempts, 3)
  const retryDelayMs = normalizePositiveInteger(options.retryDelayMs, 150)

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await captureClearanceObservation(page, target, startedAtMs)
    } catch (error) {
      if (!isTransientNavigationError(error) || attempt === maxAttempts) {
        throw error
      }

      await page.waitForLoadState('domcontentloaded', {
        timeout: retryDelayMs
      }).catch(() => {})
      await page.waitForTimeout(retryDelayMs)
    }
  }

  throw new Error('Failed to capture a clearance observation after multiple retries.')
}

export async function runExternalClearanceSession(page, target, options = {}) {
  const startedAt = new Date().toISOString()
  const clearanceWaitMs = normalizePositiveInteger(
    options.clearanceWaitMs,
    target.settleMs
  )
  const pollIntervalMs = normalizePositiveInteger(
    options.pollIntervalMs,
    DEFAULT_POLL_INTERVAL_MS
  )
  const interactionProfile = options.interactionProfile ?? target.interactionProfile
  const startedAtMs = Date.now()
  const observations = []

  try {
    await page.goto(target.url, {
      waitUntil: 'domcontentloaded',
      timeout: target.timeoutMs
    })

    while (true) {
      const observation = await captureClearanceObservationWithRetry(
        page,
        target,
        startedAtMs,
        {
          maxAttempts: options.observationRetryCount,
          retryDelayMs: options.observationRetryDelayMs
        }
      )
      observations.push(observation)

      if (observation.challengeIndicators.length === 0) {
        const interactionTarget = {
          ...target,
          interactionProfile
        }
        const interactionResults = await runExternalInteractionProfile(page, interactionTarget, {
          targetDir: options.targetDir
        })
        const okCount = interactionResults.filter(result => result.status === 'ok').length
        const interactionSummary = {
          profile: interactionProfile,
          stepCount: interactionResults.length,
          okCount,
          failedStepIds: interactionResults
            .filter(result => result.status !== 'ok')
            .map(result => result.id)
        }

        return {
          id: target.id,
          label: target.label,
          vendor: target.vendor,
          url: target.url,
          status: 'ok',
          startedAt,
          finishedAt: new Date().toISOString(),
          finalUrl: page.url(),
          title: observation.title,
          heading: observation.heading,
          challengeIndicators: observation.challengeIndicators,
          interactionProfile,
          interactionResults,
          interactionSummary,
          clearance: {
            cleared: true,
            timedOut: false,
            waitMs: clearanceWaitMs,
            pollIntervalMs,
            observations,
            finalObservation: observation
          },
          bodySnippet: observation.bodySnippet
        }
      }

      const elapsedMs = Date.now() - startedAtMs
      if (elapsedMs >= clearanceWaitMs) {
        return {
          id: target.id,
          label: target.label,
          vendor: target.vendor,
          url: target.url,
          status: 'ok',
          startedAt,
          finishedAt: new Date().toISOString(),
          finalUrl: page.url(),
          title: observation.title,
          heading: observation.heading,
          challengeIndicators: observation.challengeIndicators,
          interactionProfile,
          interactionResults: [],
          interactionSummary: {
            profile: interactionProfile,
            stepCount: 0,
            okCount: 0,
            failedStepIds: []
          },
          clearance: {
            cleared: false,
            timedOut: true,
            waitMs: clearanceWaitMs,
            pollIntervalMs,
            observations,
            finalObservation: observation
          },
          bodySnippet: observation.bodySnippet
        }
      }

      await page.waitForTimeout(Math.min(pollIntervalMs, clearanceWaitMs - elapsedMs))
    }
  } catch (error) {
    return {
      id: target.id,
      label: target.label,
      vendor: target.vendor,
      url: target.url,
      status: 'error',
      startedAt,
      finishedAt: new Date().toISOString(),
      error: error instanceof Error ? error.message : String(error),
      challengeIndicators: [],
      interactionProfile,
      interactionResults: [],
      interactionSummary: {
        profile: interactionProfile,
        stepCount: 0,
        okCount: 0,
        failedStepIds: []
      },
      clearance: {
        cleared: false,
        timedOut: false,
        waitMs: clearanceWaitMs,
        pollIntervalMs,
        observations,
        finalObservation:
          observations.length > 0 ? observations[observations.length - 1] : null
      }
    }
  }
}

async function main() {
  const cliArgs = parseCliArgs(process.argv.slice(2))
  const catalogPath = await resolveExternalBenchmarkCatalogPath(cliArgs.config)
  const catalog = await loadExternalBenchmarkCatalog(catalogPath)
  const selectedTargets = selectExternalTargets(catalog, {
    targetIds: cliArgs.target ?? cliArgs.targets,
    includeDisabled: cliArgs.includeDisabled === true
  })

  if (selectedTargets.length !== 1) {
    throw new Error(
      'External clearance session requires exactly one selected target. Use --target <id>.'
    )
  }

  const baseTarget = selectedTargets[0]
  validateExternalLiveTargets([baseTarget])

  const proxyConfig = await resolveExternalProxyConfig(cliArgs)
  const { proxyServer, proxyUsername, proxyPassword } = proxyConfig
  const routeId = cliArgs.routeId ?? EXTERNAL_CLEARANCE_ROUTE_ID
  const interactionProfile =
    cliArgs.interactionProfile ?? DEFAULT_INTERACTION_PROFILE
  const runtimeOptions = resolveExternalBrowserRuntimeOptions(cliArgs)
  const storageStatePath = runtimeOptions.storageStatePath
  const saveStorageStatePath = runtimeOptions.saveStorageStatePath
  const userDataDir = runtimeOptions.userDataDir
  const executablePath = runtimeOptions.executablePath
  const browserChannel = runtimeOptions.browserChannel
  const clearanceWaitMs = normalizePositiveInteger(
    cliArgs.clearanceWaitMs,
    Math.max(baseTarget.settleMs, 15_000)
  )
  const pollIntervalMs = normalizePositiveInteger(
    cliArgs.pollIntervalMs,
    DEFAULT_POLL_INTERVAL_MS
  )

  const plan = renderExternalBenchmarkPlan({
    catalogPath,
    catalog,
    selectedTargets: [
      {
        ...baseTarget,
        interactionProfile
      }
    ],
    profileId: cliArgs.profileId ?? 'ephemeral',
    networkCohortId: cliArgs.networkCohortId ?? 'local-default',
    routeId,
    listOnly: false,
    dryRun: cliArgs.dryRun === true,
    proxyServer
  })

  if (cliArgs.dryRun === true) {
    console.log(plan)
    return
  }

  const runContext = await createBenchmarkRunContext({
    artifactsRoot: externalArtifactsRoot,
    runFamily: cliArgs.runFamily,
    runId: cliArgs.runId,
    suiteVersion: catalog.suiteVersion,
    routeId,
    profileId: cliArgs.profileId ?? 'ephemeral',
    networkCohortId: cliArgs.networkCohortId ?? 'local-default',
    scenarioKey: EXTERNAL_CLEARANCE_SCENARIO_KEY
  })

  const launchOptions = buildExternalBrowserLaunchOptions(runtimeOptions, {
    proxyServer,
    proxyUsername,
    proxyPassword
  })

  const targetDir = path.join(runContext.runDir, baseTarget.id)
  await fs.mkdir(targetDir, { recursive: true })

  let result
  const stealthChromium = stealth(chromium)

  if (userDataDir) {
    const context = await stealthChromium.launchPersistentContext(userDataDir, {
      ...launchOptions,
      ...(storageStatePath
        ? { storageState: await loadExternalStorageState(storageStatePath) }
        : {})
    })

    try {
      runContext.environment.browserVersion = context.browser()?.version() ?? 'persistent-context'
      recordTimelineEvent(runContext.timeline, 'browser.launched', {
        browserVersion: runContext.environment.browserVersion,
        targetId: baseTarget.id,
        interactionProfile,
        clearanceWaitMs,
        browserChannel,
        executablePath,
        userDataDir
      })

      const page = context.pages()[0] ?? (await context.newPage())
      result = await runExternalClearanceSession(page, baseTarget, {
        targetDir,
        interactionProfile,
        clearanceWaitMs,
        pollIntervalMs
      })

      await page.screenshot({
        path: path.join(targetDir, 'page.png'),
        fullPage: true
      })

      if (saveStorageStatePath) {
        await saveExternalStorageState(context, saveStorageStatePath)
      }
    } finally {
      await context.close().catch(() => {})
    }
  } else {
    const browser = await stealthChromium.launch(launchOptions)

    try {
      runContext.environment.browserVersion = browser.version()
      recordTimelineEvent(runContext.timeline, 'browser.launched', {
        browserVersion: runContext.environment.browserVersion,
        targetId: baseTarget.id,
        interactionProfile,
        clearanceWaitMs,
        browserChannel,
        executablePath,
        userDataDir: null
      })

      const context = await browser.newContext({
        ...(storageStatePath
          ? { storageState: await loadExternalStorageState(storageStatePath) }
          : {})
      })

      try {
        const page = await context.newPage()
        result = await runExternalClearanceSession(page, baseTarget, {
          targetDir,
          interactionProfile,
          clearanceWaitMs,
          pollIntervalMs
        })

        await page.screenshot({
          path: path.join(targetDir, 'page.png'),
          fullPage: true
        })

        if (saveStorageStatePath) {
          await saveExternalStorageState(context, saveStorageStatePath)
        }
      } finally {
        await context.close().catch(() => {})
      }
    } finally {
      await browser.close().catch(() => {})
    }
  }

  recordTimelineEvent(runContext.timeline, 'clearance.completed', {
    status: result.status,
    cleared: result.clearance.cleared,
    timedOut: result.clearance.timedOut,
    finalUrl: result.finalUrl,
    finalChallengeIndicators: result.challengeIndicators
  })

  const summary = summarizeExternalClearanceSession(result)
  const report = {
    ...runContext.metadata,
    target: {
      id: baseTarget.id,
      label: baseTarget.label,
      vendor: baseTarget.vendor,
      url: baseTarget.url
    },
    storageStatePath,
    savedStorageStatePath: saveStorageStatePath,
    browserChannel,
    executablePath,
    userDataDir,
    proxyServer,
    environment: runContext.environment,
    clearance: result.clearance,
    interactionResults: result.interactionResults,
    summary
  }

  await writeJsonFile(path.join(targetDir, 'result.json'), result)
  await writeJsonFile(path.join(runContext.runDir, 'report.json'), report)
  await writeJsonFile(path.join(runContext.runDir, 'timeline.json'), runContext.timeline)
  await writeTextFile(
    path.join(runContext.runDir, 'summary.md'),
    renderExternalClearanceSessionSummary(report)
  )
  await writeEnvironmentSnapshot(runContext.runDir, runContext.environment)

  console.log(`External clearance session written to ${runContext.runDir}`)
  console.log(
    `Clearance result: ${summary.cleared ? 'cleared' : summary.timedOut ? 'timed-out' : summary.status}`
  )
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main()
}
