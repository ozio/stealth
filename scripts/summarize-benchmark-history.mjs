import fs from 'node:fs/promises'
import path from 'node:path'

import {
  DEFAULT_SCENARIO_KEY,
  detectorArtifactsRoot,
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
const reports = await loadFamilyReports(familyDir)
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

async function loadFamilyReports(familyDir) {
  const entries = await fs.readdir(familyDir, { withFileTypes: true })
  const reports = []

  for (const entry of entries.filter(candidate => candidate.isDirectory()).sort((left, right) => left.name.localeCompare(right.name))) {
    const reportPath = path.join(familyDir, entry.name, 'report.json')
    try {
      const report = JSON.parse(await fs.readFile(reportPath, 'utf8'))
      reports.push(report)
    } catch (error) {
      if (error?.code !== 'ENOENT') {
        throw error
      }
    }
  }

  if (reports.length === 0) {
    throw new Error(`No report.json files found under ${familyDir}`)
  }

  return reports
}
