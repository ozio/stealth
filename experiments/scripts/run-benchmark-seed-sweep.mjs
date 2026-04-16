import { spawnSync } from 'node:child_process'
import path from 'node:path'

import {
  DEFAULT_NETWORK_COHORT_ID,
  DEFAULT_PROFILE_ID,
  DEFAULT_ROUTE_ID,
  DEFAULT_SCENARIO_KEY,
  createRunId,
  detectorArtifactsRoot,
  loadRunFamilyReports,
  parseCliArgs,
  renderSeedSweepSummary,
  summarizeSeedSweep,
  writeJsonFile,
  writeTextFile
} from './benchmark-harness.mjs'

const cliArgs = parseCliArgs(process.argv.slice(2))

const scenarioKey = cliArgs.scenarioKey ?? DEFAULT_SCENARIO_KEY
const profileId = cliArgs.profileId ?? DEFAULT_PROFILE_ID
const networkCohortId =
  cliArgs.networkCohortId ?? DEFAULT_NETWORK_COHORT_ID
const routeId = cliArgs.routeId ?? DEFAULT_ROUTE_ID
const routeMode = cliArgs.routeMode ?? 'seeded'
const checkpointMode = cliArgs.checkpointMode ?? 'detector'
const waitJitterMs = parseNonNegativeInteger(cliArgs.waitJitterMs, 0)
const seedPrefix = cliArgs.seedPrefix ?? 'seed'
const count = parsePositiveInteger(cliArgs.count, 5)
const generatedRunId = createRunId()
const runFamily =
  cliArgs.runFamily ?? cliArgs.family ?? `seed-sweep-${generatedRunId}`

const seeds = resolveSeeds(cliArgs, {
  count,
  seedPrefix
})

for (const [index, seed] of seeds.entries()) {
  console.log(`\n[seed sweep ${index + 1}/${seeds.length}] seed=${seed}`)
  runNodeScript('experiments/scripts/run-detectors.mjs', [
    '--run-family',
    runFamily,
    '--scenario-key',
    scenarioKey,
    '--profile-id',
    profileId,
    '--network-cohort-id',
    networkCohortId,
    '--route-id',
    routeId,
    '--seed',
    seed,
    '--route-mode',
    routeMode,
    '--checkpoint-mode',
    checkpointMode,
    '--wait-jitter-ms',
    String(waitJitterMs)
  ])
}

const familyDir = path.join(detectorArtifactsRoot, runFamily)
const reports = await loadRunFamilyReports(familyDir)
const summary = summarizeSeedSweep({
  runFamily,
  scenarioKey,
  reports
})

const summaryJsonPath = path.join(familyDir, 'seed-sweep-summary.json')
const summaryMarkdownPath = path.join(familyDir, 'seed-sweep-summary.md')

await writeJsonFile(summaryJsonPath, summary)
await writeTextFile(summaryMarkdownPath, renderSeedSweepSummary(summary))

console.log(`\nSeed sweep summary written to ${summaryJsonPath}`)
console.log(`Seed sweep markdown written to ${summaryMarkdownPath}`)
console.log(`Best run: ${summary.bestRun?.seed ?? 'none'} (${summary.bestRun?.totalScore ?? 'n/a'})`)
console.log(`Worst run: ${summary.worstRun?.seed ?? 'none'} (${summary.worstRun?.totalScore ?? 'n/a'})`)
console.log(`Unique route orders: ${summary.uniqueRouteCount}`)

function resolveSeeds(cliArgs, options) {
  if (typeof cliArgs.seeds === 'string' && cliArgs.seeds.trim().length > 0) {
    const explicitSeeds = cliArgs.seeds
      .split(',')
      .map(seed => seed.trim())
      .filter(Boolean)

    if (explicitSeeds.length === 0) {
      throw new Error('Expected --seeds to contain at least one non-empty seed.')
    }

    return explicitSeeds
  }

  return Array.from({ length: options.count }, (_, index) => {
    const suffix = String(index + 1).padStart(2, '0')
    return `${options.seedPrefix}-${suffix}`
  })
}

function parsePositiveInteger(value, fallback) {
  if (value === undefined || value === null || value === '') {
    return fallback
  }

  const parsed = Number.parseInt(String(value), 10)
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Expected a positive integer, received "${value}".`)
  }

  return parsed
}

function parseNonNegativeInteger(value, fallback) {
  if (value === undefined || value === null || value === '') {
    return fallback
  }

  const parsed = Number.parseInt(String(value), 10)
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`Expected a non-negative integer, received "${value}".`)
  }

  return parsed
}

function runNodeScript(scriptPath, scriptArgs) {
  const result = spawnSync(process.execPath, [scriptPath, ...scriptArgs], {
    cwd: process.cwd(),
    stdio: 'inherit',
    env: process.env
  })

  if (result.status !== 0) {
    throw new Error(`${scriptPath} exited with status ${result.status}`)
  }
}
