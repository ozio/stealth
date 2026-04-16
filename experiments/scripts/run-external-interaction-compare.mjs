import fs from 'node:fs/promises'
import path from 'node:path'

import { chromium } from 'playwright'

import { stealth } from '../../dist/index.js'
import {
  createBenchmarkRunContext,
  parseCliArgs,
  recordTimelineEvent,
  writeEnvironmentSnapshot,
  writeJsonFile,
  writeTextFile
} from './benchmark-harness.mjs'
import {
  buildExternalLaunchProxyOptions,
  externalArtifactsRoot,
  loadExternalBenchmarkCatalog,
  renderExternalBenchmarkPlan,
  resolveExternalBenchmarkCatalogPath,
  resolveExternalProxyConfig,
  runExternalTarget,
  selectExternalTargets,
  validateExternalLiveTargets
} from './run-external-benchmarks.mjs'

const DEFAULT_PROFILE_A = 'none'
const DEFAULT_PROFILE_B = 'context-probes-v1'
const EXTERNAL_COMPARE_ROUTE_ID = 'external-target-interaction-compare-v1'
const EXTERNAL_COMPARE_SCENARIO_KEY = 'external__headless__interaction_compare'

export function summarizeExternalInteractionCompare(variants) {
  const firstDivergence =
    variants.find(variant => variant.status !== 'ok') ??
    variants.find(
      variant =>
        (variant.interactionSummary?.okCount ?? 0) !==
        (variant.interactionSummary?.stepCount ?? 0)
    ) ??
    null

  return {
    variantCount: variants.length,
    firstDivergence: firstDivergence
      ? {
          label: firstDivergence.label,
          profile: firstDivergence.interactionProfile
        }
      : null,
    variants: variants.map(variant => ({
      label: variant.label,
      interactionProfile: variant.interactionProfile,
      status: variant.status,
      challengeIndicators: variant.challengeIndicators ?? [],
      interactionSummary: variant.interactionSummary ?? {
        profile: variant.interactionProfile,
        stepCount: 0,
        okCount: 0,
        failedStepIds: []
      },
      finalUrl: variant.finalUrl ?? variant.url
    }))
  }
}

export function renderExternalInteractionCompareSummary(report) {
  const lines = [
    '# External Interaction Compare',
    '',
    `- Run ID: \`${report.runId}\``,
    `- Run family: \`${report.runFamily}\``,
    `- Target: \`${report.target.id}\``,
    `- Variant count: \`${report.summary.variantCount}\``,
    `- First divergence: \`${report.summary.firstDivergence?.label ?? 'none'}\``,
    ''
  ]

  lines.push(
    '| Variant | Profile | Status | Challenge | Interaction steps | Failed steps | Final URL |'
  )
  lines.push('| --- | --- | --- | --- | --- | --- | --- |')

  for (const variant of report.summary.variants) {
    lines.push(
      `| ${variant.label} | ${variant.interactionProfile} | ${variant.status} | ${variant.challengeIndicators.length > 0 ? variant.challengeIndicators.join(', ') : 'none'} | ${variant.interactionSummary.okCount}/${variant.interactionSummary.stepCount} | ${variant.interactionSummary.failedStepIds.length > 0 ? variant.interactionSummary.failedStepIds.join(', ') : 'none'} | ${variant.finalUrl} |`
    )
  }

  lines.push('')
  return `${lines.join('\n')}\n`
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
      'External interaction compare requires exactly one selected target. Use --target <id>.'
    )
  }

  const baseTarget = selectedTargets[0]

  const interactionProfiles = [
    cliArgs.profileA ?? DEFAULT_PROFILE_A,
    cliArgs.profileB ?? DEFAULT_PROFILE_B
  ]
  const variants = [
    {
      label: 'control',
      interactionProfile: interactionProfiles[0]
    },
    {
      label: 'probe',
      interactionProfile: interactionProfiles[1]
    }
  ]

  const proxyConfig = await resolveExternalProxyConfig(cliArgs)
  const { proxyServer, proxyUsername, proxyPassword } = proxyConfig
  const routeId = cliArgs.routeId ?? EXTERNAL_COMPARE_ROUTE_ID

  const plan = renderExternalBenchmarkPlan({
    catalogPath,
    catalog,
    selectedTargets: variants.map(variant => ({
      ...baseTarget,
      id: `${baseTarget.id}:${variant.label}`,
      interactionProfile: variant.interactionProfile
    })),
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

  validateExternalLiveTargets([baseTarget])

  const runContext = await createBenchmarkRunContext({
    artifactsRoot: externalArtifactsRoot,
    runFamily: cliArgs.runFamily,
    runId: cliArgs.runId,
    suiteVersion: catalog.suiteVersion,
    routeId,
    profileId: cliArgs.profileId ?? 'ephemeral',
    networkCohortId: cliArgs.networkCohortId ?? 'local-default',
    scenarioKey: EXTERNAL_COMPARE_SCENARIO_KEY
  })

  const launchOptions = {
    headless: cliArgs.headless === 'false' ? false : true,
    ...buildExternalLaunchProxyOptions({
      proxyServer,
      proxyUsername,
      proxyPassword
    })
  }

  const browser = await stealth(chromium).launch(launchOptions)
  runContext.environment.browserVersion = browser.version()
  recordTimelineEvent(runContext.timeline, 'browser.launched', {
    browserVersion: runContext.environment.browserVersion,
    targetId: baseTarget.id
  })

  const variantResults = []

  try {
    for (const variant of variants) {
      const variantDir = path.join(runContext.runDir, variant.label)
      await fs.mkdir(variantDir, { recursive: true })
      const context = await browser.newContext()

      try {
        const page = await context.newPage()
        const result = await runExternalTarget(
          page,
          {
            ...baseTarget,
            interactionProfile: variant.interactionProfile
          },
          { targetDir: variantDir }
        )
        variantResults.push({
          label: variant.label,
          ...result
        })
        await writeJsonFile(path.join(variantDir, 'result.json'), result)
        await page.screenshot({
          path: path.join(variantDir, 'page.png'),
          fullPage: true
        })
      } finally {
        await context.close().catch(() => {})
      }
    }
  } finally {
    await browser.close().catch(() => {})
  }

  const summary = summarizeExternalInteractionCompare(variantResults)
  const report = {
    ...runContext.metadata,
    target: {
      id: baseTarget.id,
      label: baseTarget.label,
      vendor: baseTarget.vendor,
      url: baseTarget.url
    },
    variants: variantResults,
    summary
  }

  await writeJsonFile(path.join(runContext.runDir, 'report.json'), report)
  await writeTextFile(
    path.join(runContext.runDir, 'summary.md'),
    renderExternalInteractionCompareSummary(report)
  )
  await writeEnvironmentSnapshot(runContext.runDir, runContext.environment)

  console.log(`External interaction compare written to ${runContext.runDir}`)
  console.log(
    `First divergence: ${summary.firstDivergence?.label ?? 'none'}`
  )
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main()
}
