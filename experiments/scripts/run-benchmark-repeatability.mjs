import { spawnSync } from 'node:child_process'

import {
  DEFAULT_NETWORK_COHORT_ID,
  DEFAULT_PROFILE_ID,
  DEFAULT_ROUTE_ID,
  DEFAULT_SCENARIO_KEY,
  createRunId,
  parseCliArgs
} from './benchmark-harness.mjs'

const cliArgs = parseCliArgs(process.argv.slice(2))

const count = Number.parseInt(cliArgs.count ?? '1', 10)
const spacing = cliArgs.spacing ?? 'back-to-back'
const runFamily = cliArgs.runFamily ?? cliArgs.family ?? `repeatability-${createRunId()}`
const scenarioKey = cliArgs.scenarioKey ?? DEFAULT_SCENARIO_KEY
const profileId = cliArgs.profileId ?? DEFAULT_PROFILE_ID
const networkCohortId =
  cliArgs.networkCohortId ?? DEFAULT_NETWORK_COHORT_ID
const routeId = cliArgs.routeId ?? DEFAULT_ROUTE_ID

if (!Number.isInteger(count) || count <= 0) {
  throw new Error('Expected --count to be a positive integer.')
}

if (spacing !== 'back-to-back') {
  throw new Error('Only --spacing back-to-back is supported in this slice.')
}

for (let index = 0; index < count; index += 1) {
  console.log(`\n[repeatability ${index + 1}/${count}]`)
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
    routeId
  ])
}

runNodeScript('experiments/scripts/summarize-benchmark-history.mjs', [
  '--family',
  runFamily,
  '--scenario-key',
  scenarioKey
])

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
