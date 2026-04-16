import path from 'node:path'

import {
  createBenchmarkRunContext,
  parseCliArgs,
  writeEnvironmentSnapshot,
  writeJsonFile,
  writeTextFile
} from './benchmark-harness.mjs'
import { externalArtifactsRoot } from './run-external-benchmarks.mjs'
import {
  loadJsonFile,
  summarizeManualReportCompare
} from './run-external-manual-report-compare.mjs'

const EXTERNAL_MANUAL_COHORT_ROUTE_ID = 'external-manual-report-cohort-v1'
const EXTERNAL_MANUAL_COHORT_SCENARIO_KEY = 'external__manual_report_cohort'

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

function normalizeSourceList(value) {
  if (Array.isArray(value)) {
    return value.flatMap(entry => normalizeSourceList(entry))
  }

  if (typeof value !== 'string') {
    return []
  }

  return value
    .split(',')
    .map(entry => entry.trim())
    .filter(Boolean)
}

async function loadManualReport(source) {
  return source.startsWith('http')
    ? await fetch(source).then(response => response.json())
    : await loadJsonFile(source)
}

function getManualBrowserSnapshot(manualReport) {
  return manualReport?.payload?.browser ?? {}
}

function getAutomationPrimaryProbe(automationResult) {
  return (
    automationResult?.interactionResults?.find(result => result.status === 'ok')?.snapshot ??
    {}
  )
}

function stableValue(value) {
  return JSON.stringify(value ?? null)
}

function inferBrowserFamily(browser = {}) {
  const userAgent = String(browser.userAgent ?? '')
  const uaData = browser.uaData ?? {}
  const brands = normalizeBrands(uaData.brands)
  const brandNames = brands.map(entry => entry.brand)

  if (/Safari\//.test(userAgent) && !/Chrome\//.test(userAgent)) {
    return 'safari'
  }
  if (uaData.mobile === true || /Android/i.test(userAgent)) {
    return brandNames.includes('Google Chrome') ? 'chrome-android' : 'android-browser'
  }
  if (brandNames.includes('Google Chrome')) {
    return 'chrome'
  }
  if (brandNames.includes('Chromium')) {
    return 'chromium'
  }
  return 'unknown'
}

const cohortFields = [
  {
    label: 'navigator.userAgent',
    getValue: browser => String(browser.userAgent ?? '')
  },
  {
    label: 'navigator.languages',
    getValue: browser => normalizeStringArray(browser.languages)
  },
  {
    label: 'uaData.mobile',
    getValue: browser => browser.uaData?.mobile ?? null
  },
  {
    label: 'uaData.architecture',
    getValue: browser => browser.uaData?.architecture ?? null
  },
  {
    label: 'uaData.platform',
    getValue: browser => browser.uaData?.platform ?? null
  },
  {
    label: 'uaData.platformVersion',
    getValue: browser => browser.uaData?.platformVersion ?? null
  },
  {
    label: 'uaData.brands',
    getValue: browser => normalizeBrands(browser.uaData?.brands)
  },
  {
    label: 'uaData.fullVersionList',
    getValue: browser => normalizeBrands(browser.uaData?.fullVersionList)
  }
]

function summarizeCohortField(field, manualReports, automationResult) {
  const entries = manualReports.map(report => {
    const browser = getManualBrowserSnapshot(report)
    const value = field.getValue(browser)
    return {
      reportId: report.id,
      value,
      stableValue: stableValue(value)
    }
  })

  const distinctValues = []
  for (const entry of entries) {
    const existing = distinctValues.find(
      candidate => candidate.stableValue === entry.stableValue
    )
    if (existing) {
      existing.reportIds.push(entry.reportId)
      continue
    }
    distinctValues.push({
      stableValue: entry.stableValue,
      value: entry.value,
      reportIds: [entry.reportId]
    })
  }

  const automationValue =
    automationResult == null
      ? undefined
      : field.getValue(getAutomationPrimaryProbe(automationResult))
  const automationStableValue =
    automationResult == null ? null : stableValue(automationValue)
  const automationMatch = automationResult == null
    ? null
    : distinctValues.some(entry => entry.stableValue === automationStableValue)

  return {
    label: field.label,
    distinctValueCount: distinctValues.length,
    distinctValues: distinctValues.map(entry => ({
      value: entry.value,
      reportIds: entry.reportIds
    })),
    automationValue,
    automationMatch
  }
}

export function summarizeManualReportCohort({ manualReports, automationResult }) {
  const reportSummaries = manualReports.map(report => {
    const browser = getManualBrowserSnapshot(report)
    return {
      id: report.id,
      createdAt: report.createdAt,
      hostname: report.hostname,
      routeId: report.routeId,
      browserFamily: inferBrowserFamily(browser),
      userAgent: String(browser.userAgent ?? ''),
      languages: normalizeStringArray(browser.languages),
      uaData: browser.uaData ?? null
    }
  })

  const fieldSummaries = cohortFields.map(field =>
    summarizeCohortField(field, manualReports, automationResult)
  )

  const pairwiseComparisons =
    automationResult == null
      ? []
      : manualReports.map(report => {
          const summary = summarizeManualReportCompare({
            manualReport: report,
            automationResult
          })
          return {
            reportId: report.id,
            mismatchCount: summary.mismatchCount,
            mismatchLabels: summary.mismatchLabels,
            personaMismatchCount: summary.personaMismatchCount,
            personaMismatchLabels: summary.personaMismatchLabels
          }
        })

  return {
    reportCount: manualReports.length,
    browserFamilies: [...new Set(reportSummaries.map(report => report.browserFamily))],
    fieldSummaries,
    pairwiseComparisons,
    zeroPersonaMismatchReportIds: pairwiseComparisons
      .filter(entry => entry.personaMismatchCount === 0)
      .map(entry => entry.reportId)
  }
}

function formatCell(value) {
  const text = JSON.stringify(value ?? null)
  if (text.length <= 96) {
    return text
  }
  return `${text.slice(0, 93)}...`
}

export function renderManualReportCohortSummary(report) {
  const lines = [
    '# External Manual Report Cohort',
    '',
    `- Run ID: \`${report.runId}\``,
    `- Run family: \`${report.runFamily}\``,
    `- Manual report count: \`${report.summary.reportCount}\``,
    `- Browser families: \`${report.summary.browserFamilies.join(', ')}\``,
    report.automationResult
      ? `- Automation target: \`${report.automationResult.id}\``
      : null,
    report.automationResult
      ? `- Zero persona mismatch reports: \`${report.summary.zeroPersonaMismatchReportIds.length > 0 ? report.summary.zeroPersonaMismatchReportIds.join(', ') : 'none'}\``
      : null,
    ''
  ].filter(Boolean)

  lines.push('| Report | Browser family | Languages | User agent |')
  lines.push('| --- | --- | --- | --- |')
  for (const manualReport of report.manualReports) {
    lines.push(
      `| ${manualReport.id} | ${manualReport.browserFamily} | ${formatCell(manualReport.languages)} | ${formatCell(manualReport.userAgent)} |`
    )
  }
  lines.push('')

  lines.push('| Field | Distinct values | Automation matches cohort |')
  lines.push('| --- | --- | --- |')
  for (const field of report.summary.fieldSummaries) {
    lines.push(
      `| ${field.label} | ${field.distinctValueCount} | ${field.automationMatch == null ? '-' : field.automationMatch ? 'yes' : 'no'} |`
    )
  }
  lines.push('')

  if (report.summary.pairwiseComparisons.length > 0) {
    lines.push('| Manual report | Persona mismatches | Persona mismatch count |')
    lines.push('| --- | --- | --- |')
    for (const comparison of report.summary.pairwiseComparisons) {
      lines.push(
        `| ${comparison.reportId} | ${comparison.personaMismatchLabels.length > 0 ? comparison.personaMismatchLabels.join(', ') : 'none'} | ${comparison.personaMismatchCount} |`
      )
    }
    lines.push('')
  }

  return `${lines.join('\n')}\n`
}

async function main() {
  const cliArgs = parseCliArgs(process.argv.slice(2))
  const manualReportSources = normalizeSourceList(cliArgs.manualReport)
  const automationResultPath =
    typeof cliArgs.automationResult === 'string' &&
    cliArgs.automationResult.trim().length > 0
      ? path.resolve(cliArgs.automationResult)
      : null

  if (manualReportSources.length === 0) {
    throw new Error(
      'Manual report cohort requires --manual-report <path-or-url[,path-or-url,...]>.'
    )
  }

  const manualReports = await Promise.all(
    manualReportSources.map(source => loadManualReport(source))
  )
  const automationResult = automationResultPath
    ? await loadJsonFile(automationResultPath)
    : null

  const runContext = await createBenchmarkRunContext({
    artifactsRoot: externalArtifactsRoot,
    runFamily: cliArgs.runFamily,
    runId: cliArgs.runId,
    routeId: cliArgs.routeId ?? EXTERNAL_MANUAL_COHORT_ROUTE_ID,
    profileId: cliArgs.profileId ?? 'manual-cohort',
    networkCohortId: cliArgs.networkCohortId ?? 'manual-reference',
    scenarioKey: EXTERNAL_MANUAL_COHORT_SCENARIO_KEY
  })

  const summary = summarizeManualReportCohort({
    manualReports,
    automationResult
  })

  const report = {
    ...runContext.metadata,
    manualReports: summary.reportCount === 0
      ? []
      : manualReports.map(manualReport => {
          const browser = getManualBrowserSnapshot(manualReport)
          return {
            id: manualReport.id,
            createdAt: manualReport.createdAt,
            hostname: manualReport.hostname,
            routeId: manualReport.routeId,
            browserFamily: inferBrowserFamily(browser),
            userAgent: String(browser.userAgent ?? ''),
            languages: normalizeStringArray(browser.languages)
          }
        }),
    automationResult: automationResult
      ? {
          id: automationResult.id,
          finalUrl: automationResult.finalUrl,
          title: automationResult.title
        }
      : null,
    summary
  }

  await writeJsonFile(path.join(runContext.runDir, 'report.json'), report)
  await writeTextFile(
    path.join(runContext.runDir, 'summary.md'),
    renderManualReportCohortSummary(report)
  )
  await writeEnvironmentSnapshot(runContext.runDir, runContext.environment)

  console.log(`External manual report cohort written to ${runContext.runDir}`)
  console.log(`Manual report count: ${summary.reportCount}`)
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main()
}
