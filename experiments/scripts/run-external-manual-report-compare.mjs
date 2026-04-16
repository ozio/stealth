import fs from 'node:fs/promises'
import path from 'node:path'

import {
  createBenchmarkRunContext,
  parseCliArgs,
  writeEnvironmentSnapshot,
  writeJsonFile,
  writeTextFile
} from './benchmark-harness.mjs'
import { externalArtifactsRoot } from './run-external-benchmarks.mjs'

const EXTERNAL_MANUAL_COMPARE_ROUTE_ID = 'external-manual-report-compare-v1'
const EXTERNAL_MANUAL_COMPARE_SCENARIO_KEY = 'external__manual_report_compare'
const EXPECTED_PAGE_MISMATCH_LABELS = new Set(['page.href', 'page.title'])

function normalizeStringArray(value) {
  return Array.isArray(value) ? value.map(entry => String(entry)) : []
}

function normalizeBrands(value) {
  return Array.isArray(value)
    ? value.map(entry => ({
        brand: String(entry?.brand ?? ''),
        version: String(entry?.version ?? '')
      }))
    : []
}

export async function loadJsonFile(filePath) {
  const contents = await fs.readFile(filePath, 'utf8')
  return JSON.parse(contents)
}

export function summarizeManualReportCompare({ manualReport, automationResult }) {
  const manualBrowser = manualReport.payload?.browser ?? {}
  const automationPrimaryProbe =
    automationResult.interactionResults?.find(result => result.status === 'ok')?.snapshot ?? {}

  const comparisons = [
    compareValue('page.href', manualBrowser.href, automationResult.finalUrl),
    compareValue('page.title', manualBrowser.title, automationResult.title),
    compareValue('page.heading', manualBrowser.heading, automationResult.heading),
    compareValue('navigator.webdriver', manualBrowser.webdriver, automationPrimaryProbe.webdriver),
    compareValue('navigator.userAgent', manualBrowser.userAgent, automationPrimaryProbe.userAgent),
    compareValue(
      'navigator.languages',
      normalizeStringArray(manualBrowser.languages),
      normalizeStringArray(automationPrimaryProbe.languages)
    ),
    compareValue('uaData.architecture', manualBrowser.uaData?.architecture, automationPrimaryProbe.uaData?.architecture),
    compareValue('uaData.platform', manualBrowser.uaData?.platform, automationPrimaryProbe.uaData?.platform),
    compareValue(
      'uaData.platformVersion',
      manualBrowser.uaData?.platformVersion,
      automationPrimaryProbe.uaData?.platformVersion
    ),
    compareValue(
      'uaData.brands',
      normalizeBrands(manualBrowser.uaData?.brands),
      normalizeBrands(automationPrimaryProbe.uaData?.brands)
    ),
    compareValue(
      'uaData.fullVersionList',
      normalizeBrands(manualBrowser.uaData?.fullVersionList),
      normalizeBrands(automationPrimaryProbe.uaData?.fullVersionList)
    )
  ]

  const mismatches = comparisons.filter(entry => entry.match === false)
  const personaMismatches = mismatches.filter(
    entry => !EXPECTED_PAGE_MISMATCH_LABELS.has(entry.label)
  )

  return {
    mismatchCount: mismatches.length,
    mismatchLabels: mismatches.map(entry => entry.label),
    personaMismatchCount: personaMismatches.length,
    personaMismatchLabels: personaMismatches.map(entry => entry.label),
    comparisons
  }
}

function compareValue(label, manual, automation) {
  const manualJson = JSON.stringify(manual ?? null)
  const automationJson = JSON.stringify(automation ?? null)

  return {
    label,
    match: manualJson === automationJson,
    manual,
    automation
  }
}

export function renderManualReportCompareSummary(report) {
  const lines = [
    '# External Manual Report Compare',
    '',
    `- Run ID: \`${report.runId}\``,
    `- Run family: \`${report.runFamily}\``,
    `- Manual report: \`${report.manualReport.id}\``,
    `- Automation target: \`${report.automationResult.id}\``,
    `- Mismatch count: \`${report.summary.mismatchCount}\``,
    `- Mismatches: \`${report.summary.mismatchLabels.length > 0 ? report.summary.mismatchLabels.join(', ') : 'none'}\``,
    `- Persona mismatch count: \`${report.summary.personaMismatchCount}\``,
    `- Persona mismatches: \`${report.summary.personaMismatchLabels.length > 0 ? report.summary.personaMismatchLabels.join(', ') : 'none'}\``,
    ''
  ]

  lines.push('| Field | Match | Manual | Automation |')
  lines.push('| --- | --- | --- | --- |')

  for (const comparison of report.summary.comparisons) {
    lines.push(
      `| ${comparison.label} | ${comparison.match ? 'yes' : 'no'} | ${formatCell(comparison.manual)} | ${formatCell(comparison.automation)} |`
    )
  }

  lines.push('')
  return `${lines.join('\n')}\n`
}

function formatCell(value) {
  const text = JSON.stringify(value ?? null)
  if (text.length <= 96) {
    return text
  }
  return `${text.slice(0, 93)}...`
}

async function main() {
  const cliArgs = parseCliArgs(process.argv.slice(2))
  const manualReportPath = cliArgs.manualReport
  const automationResultPath = cliArgs.automationResult

  if (typeof manualReportPath !== 'string' || typeof automationResultPath !== 'string') {
    throw new Error(
      'Manual report compare requires --manual-report <path-or-url> and --automation-result <path>.'
    )
  }

  const manualReport = manualReportPath.startsWith('http')
    ? await fetch(manualReportPath).then(response => response.json())
    : await loadJsonFile(manualReportPath)
  const automationResult = await loadJsonFile(automationResultPath)

  const runContext = await createBenchmarkRunContext({
    artifactsRoot: externalArtifactsRoot,
    runFamily: cliArgs.runFamily,
    runId: cliArgs.runId,
    routeId: cliArgs.routeId ?? EXTERNAL_MANUAL_COMPARE_ROUTE_ID,
    profileId: cliArgs.profileId ?? 'manual-report',
    networkCohortId: cliArgs.networkCohortId ?? 'manual-reference',
    scenarioKey: EXTERNAL_MANUAL_COMPARE_SCENARIO_KEY
  })

  const summary = summarizeManualReportCompare({
    manualReport,
    automationResult
  })

  const report = {
    ...runContext.metadata,
    manualReport: {
      id: manualReport.id,
      hostname: manualReport.hostname,
      routeId: manualReport.routeId,
      createdAt: manualReport.createdAt
    },
    automationResult: {
      id: automationResult.id,
      url: automationResult.url,
      finalUrl: automationResult.finalUrl,
      title: automationResult.title
    },
    summary
  }

  await writeJsonFile(path.join(runContext.runDir, 'report.json'), report)
  await writeTextFile(
    path.join(runContext.runDir, 'summary.md'),
    renderManualReportCompareSummary(report)
  )
  await writeEnvironmentSnapshot(runContext.runDir, runContext.environment)

  console.log(`External manual report compare written to ${runContext.runDir}`)
  console.log(`Mismatch count: ${summary.mismatchCount}`)
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main()
}
