import path from 'node:path'

import {
  DEFAULT_SCENARIO_KEY,
  detectorArtifactsRoot,
  loadRunFamilyReports,
  parseCliArgs,
  renderHistorySummary,
  summarizeRunFamily,
  writeJsonFile,
  writeTextFile
} from './benchmark-harness.mjs'

const cliArgs = parseCliArgs(process.argv.slice(2))
const runFamily = cliArgs.family ?? cliArgs.runFamily

if (!runFamily) {
  throw new Error('Expected --family <runFamily>.')
}

const scenarioKey = cliArgs.scenarioKey ?? DEFAULT_SCENARIO_KEY
const familyDir = path.join(detectorArtifactsRoot, runFamily)
const reports = await loadRunFamilyReports(familyDir)
const summary = summarizeRunFamily({
  runFamily,
  scenarioKey,
  reports
})

const summaryJsonPath = path.join(familyDir, 'history-summary.json')
const summaryMarkdownPath = path.join(familyDir, 'history-summary.md')

await writeJsonFile(summaryJsonPath, summary)
await writeTextFile(summaryMarkdownPath, renderHistorySummary(summary))

console.log(`History summary written to ${summaryJsonPath}`)
console.log(`History summary markdown written to ${summaryMarkdownPath}`)
console.log(`Run count: ${summary.runCount}`)
console.log(`Total score variance: ${summary.totalScoreVariance}`)
console.log(
  `Top first suspicion: ${
    Object.entries(summary.firstSuspicionCounts).sort((left, right) => right[1] - left[1])[0]?.[0] ?? 'none'
  }`
)
