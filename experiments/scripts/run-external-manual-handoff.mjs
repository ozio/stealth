import fs from 'node:fs/promises'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

import {
  createBenchmarkRunContext,
  parseCliArgs,
  recordTimelineEvent,
  writeEnvironmentSnapshot,
  writeJsonFile,
  writeTextFile
} from './benchmark-harness.mjs'
import { externalArtifactsRoot } from './run-external-benchmarks.mjs'
import {
  loadJsonFile,
  renderManualReportCompareSummary,
  summarizeManualReportCompare
} from './run-external-manual-report-compare.mjs'

const execFileAsync = promisify(execFile)

const EXTERNAL_MANUAL_HANDOFF_ROUTE_ID = 'external-manual-handoff-v1'
const EXTERNAL_MANUAL_HANDOFF_SCENARIO_KEY = 'external__manual_handoff'
const DEFAULT_WAIT_MS = 180_000
const DEFAULT_POLL_INTERVAL_MS = 2_000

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

export function deriveManualReportsIndexUrl(openUrl, manualReportsUrl) {
  if (typeof manualReportsUrl === 'string' && manualReportsUrl.trim().length > 0) {
    return manualReportsUrl.trim()
  }

  if (typeof openUrl !== 'string' || openUrl.trim().length === 0) {
    throw new Error(
      'Manual handoff requires either --manual-reports-url <url> or --open-url <url>.'
    )
  }

  const url = new URL(openUrl)
  url.pathname = '/api/manual-reports'
  url.search = ''
  url.hash = ''
  return url.toString()
}

export function selectLatestMatchingManualReport(
  reports,
  { hostname, routeId, createdAfter, excludeReportId } = {}
) {
  const createdAfterMs =
    typeof createdAfter === 'string' && createdAfter.length > 0
      ? Date.parse(createdAfter)
      : null

  return [...(Array.isArray(reports) ? reports : [])]
    .filter(report => {
      if (hostname && report?.hostname !== hostname) {
        return false
      }
      if (routeId && report?.routeId !== routeId) {
        return false
      }
      if (excludeReportId && report?.id === excludeReportId) {
        return false
      }
      if (createdAfterMs && Number.isFinite(createdAfterMs)) {
        const createdAtMs = Date.parse(String(report?.createdAt ?? ''))
        if (!Number.isFinite(createdAtMs) || createdAtMs < createdAfterMs) {
          return false
        }
      }
      return true
    })
    .sort((left, right) =>
      String(right?.createdAt ?? '').localeCompare(String(left?.createdAt ?? ''))
    )[0] ?? null
}

function normalizeManualReportIndexPayload(payload) {
  if (Array.isArray(payload)) {
    return payload
  }

  if (payload && typeof payload === 'object' && Array.isArray(payload.reports)) {
    return payload.reports
  }

  return []
}

export async function fetchManualReportsIndex(indexUrl, fetchImpl = fetch) {
  const response = await fetchImpl(indexUrl)
  if (!response.ok) {
    throw new Error(
      `Manual report index request failed with ${response.status} ${response.statusText}.`
    )
  }

  return normalizeManualReportIndexPayload(await response.json())
}

export async function resolveManualReportWatermark(
  { indexUrl, hostname, routeId, createdAfter },
  fetchImpl = fetch
) {
  if (typeof createdAfter === 'string' && createdAfter.trim().length > 0) {
    return {
      baselineReport: null,
      createdAfter: createdAfter.trim(),
      excludeReportId: null
    }
  }

  const reports = await fetchManualReportsIndex(indexUrl, fetchImpl)
  const baselineReport = selectLatestMatchingManualReport(reports, {
    hostname,
    routeId
  })

  return {
    baselineReport,
    createdAfter: baselineReport?.createdAt ?? new Date().toISOString(),
    excludeReportId: baselineReport?.id ?? null
  }
}

export async function waitForManualReport(
  {
    indexUrl,
    hostname,
    routeId,
    createdAfter,
    excludeReportId,
    waitMs = DEFAULT_WAIT_MS,
    pollIntervalMs = DEFAULT_POLL_INTERVAL_MS
  },
  fetchImpl = fetch
) {
  const startedAtMs = Date.now()
  let attempt = 0

  while (true) {
    attempt += 1
    const reports = await fetchManualReportsIndex(indexUrl, fetchImpl)
    const matchedReport = selectLatestMatchingManualReport(reports, {
      hostname,
      routeId,
      createdAfter,
      excludeReportId
    })

    if (matchedReport) {
      return {
        report: matchedReport,
        elapsedMs: Date.now() - startedAtMs,
        attempts: attempt
      }
    }

    const elapsedMs = Date.now() - startedAtMs
    if (elapsedMs >= waitMs) {
      throw new Error(
        `Timed out waiting for a manual report after ${elapsedMs}ms.`
      )
    }

    await new Promise(resolve =>
      setTimeout(resolve, Math.min(pollIntervalMs, waitMs - elapsedMs))
    )
  }
}

export async function openUrlInDefaultBrowser(openUrl) {
  if (typeof openUrl !== 'string' || openUrl.trim().length === 0) {
    return false
  }

  const command =
    process.platform === 'darwin'
      ? 'open'
      : process.platform === 'win32'
        ? 'cmd'
        : 'xdg-open'
  const args =
    process.platform === 'win32' ? ['/c', 'start', '', openUrl] : [openUrl]

  await execFileAsync(command, args)
  return true
}

export function createManualHandoffSummary(report) {
  return {
    manualReportId: report.manualReport.id,
    manualReportHostname: report.manualReport.hostname,
    manualReportRouteId: report.manualReport.routeId,
    waitElapsedMs: report.wait.elapsedMs,
    waitAttempts: report.wait.attempts,
    compare:
      report.compareSummary == null
        ? null
        : {
            mismatchCount: report.compareSummary.mismatchCount,
            mismatchLabels: report.compareSummary.mismatchLabels,
            personaMismatchCount: report.compareSummary.personaMismatchCount,
            personaMismatchLabels: report.compareSummary.personaMismatchLabels
          }
  }
}

export function renderExternalManualHandoffSummary(report) {
  const lines = [
    '# External Manual Handoff',
    '',
    `- Run ID: \`${report.runId}\``,
    `- Run family: \`${report.runFamily}\``,
    `- Manual report id: \`${report.manualReport.id}\``,
    `- Manual report host: \`${report.manualReport.hostname}\``,
    `- Manual report route: \`${report.manualReport.routeId}\``,
    `- Wait elapsed: \`${report.summary.waitElapsedMs}ms\``,
    `- Wait attempts: \`${report.summary.waitAttempts}\``,
    report.openUrl ? `- Open URL: \`${report.openUrl}\`` : null,
    report.manualReportsIndexUrl
      ? `- Manual reports index: \`${report.manualReportsIndexUrl}\``
      : null
  ].filter(Boolean)

  if (report.summary.compare) {
    lines.push(
      `- Compare mismatch count: \`${report.summary.compare.mismatchCount}\``,
      `- Compare mismatches: \`${report.summary.compare.mismatchLabels.length > 0 ? report.summary.compare.mismatchLabels.join(', ') : 'none'}\``,
      `- Persona mismatch count: \`${report.summary.compare.personaMismatchCount}\``,
      `- Persona mismatches: \`${report.summary.compare.personaMismatchLabels.length > 0 ? report.summary.compare.personaMismatchLabels.join(', ') : 'none'}\``
    )
  }

  lines.push('')
  return `${lines.join('\n')}\n`
}

async function main() {
  const cliArgs = parseCliArgs(process.argv.slice(2))
  const openUrl = typeof cliArgs.openUrl === 'string' ? cliArgs.openUrl.trim() : null
  const manualReportsIndexUrl = deriveManualReportsIndexUrl(
    openUrl,
    cliArgs.manualReportsUrl
  )
  const hostname =
    typeof cliArgs.hostname === 'string' && cliArgs.hostname.trim().length > 0
      ? cliArgs.hostname.trim()
      : openUrl
        ? new URL(openUrl).hostname
        : null
  const routeId =
    typeof cliArgs.routeId === 'string' && cliArgs.routeId.trim().length > 0
      ? cliArgs.routeId.trim()
      : null
  const waitMs = normalizePositiveInteger(cliArgs.waitMs, DEFAULT_WAIT_MS)
  const pollIntervalMs = normalizePositiveInteger(
    cliArgs.pollIntervalMs,
    DEFAULT_POLL_INTERVAL_MS
  )
  const compareAutomationResult =
    typeof cliArgs.compareAutomationResult === 'string' &&
    cliArgs.compareAutomationResult.trim().length > 0
      ? path.resolve(cliArgs.compareAutomationResult)
      : null

  const runContext = await createBenchmarkRunContext({
    artifactsRoot: externalArtifactsRoot,
    runFamily: cliArgs.runFamily,
    runId: cliArgs.runId,
    routeId: cliArgs.routeId ?? EXTERNAL_MANUAL_HANDOFF_ROUTE_ID,
    profileId: cliArgs.profileId ?? 'manual-handoff',
    networkCohortId: cliArgs.networkCohortId ?? 'manual-reference',
    scenarioKey: EXTERNAL_MANUAL_HANDOFF_SCENARIO_KEY
  })

  const watermark = await resolveManualReportWatermark({
    indexUrl: manualReportsIndexUrl,
    hostname,
    routeId,
    createdAfter: cliArgs.createdAfter
  })

  recordTimelineEvent(runContext.timeline, 'manual-handoff.started', {
    openUrl,
    manualReportsIndexUrl,
    hostname,
    routeId,
    createdAfter: watermark.createdAfter,
    excludeReportId: watermark.excludeReportId,
    baselineReportId: watermark.baselineReport?.id ?? null
  })

  if (openUrl && cliArgs.open !== 'false') {
    await openUrlInDefaultBrowser(openUrl)
    recordTimelineEvent(runContext.timeline, 'browser.opened', { openUrl })
  }

  const waitResult = await waitForManualReport({
    indexUrl: manualReportsIndexUrl,
    hostname,
    routeId,
    createdAfter: watermark.createdAfter,
    excludeReportId: watermark.excludeReportId,
    waitMs,
    pollIntervalMs
  })
  const reportUrl = `${manualReportsIndexUrl.replace(/\/$/, '')}/${waitResult.report.id}`
  const response = await fetch(reportUrl)
  if (!response.ok) {
    throw new Error(
      `Manual report fetch failed with ${response.status} ${response.statusText}.`
    )
  }
  const manualReport = await response.json()
  recordTimelineEvent(runContext.timeline, 'manual-report.captured', {
    reportId: manualReport.id,
    reportUrl,
    elapsedMs: waitResult.elapsedMs,
    attempts: waitResult.attempts
  })

  let compareReport = null
  if (compareAutomationResult) {
    const automationResult = await loadJsonFile(compareAutomationResult)
    const compareSummary = summarizeManualReportCompare({
      manualReport,
      automationResult
    })
    compareReport = {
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
      summary: compareSummary
    }

    await writeJsonFile(
      path.join(runContext.runDir, 'compare-report.json'),
      compareReport
    )
    await writeTextFile(
      path.join(runContext.runDir, 'compare-summary.md'),
      renderManualReportCompareSummary(compareReport)
    )
  }

  const report = {
    ...runContext.metadata,
    openUrl,
    manualReportsIndexUrl,
    manualReport: {
      id: manualReport.id,
      hostname: manualReport.hostname,
      routeId: manualReport.routeId,
      createdAt: manualReport.createdAt,
      reportUrl
    },
    wait: {
      createdAfter: watermark.createdAfter,
      excludeReportId: watermark.excludeReportId,
      baselineReportId: watermark.baselineReport?.id ?? null,
      waitMs,
      pollIntervalMs,
      elapsedMs: waitResult.elapsedMs,
      attempts: waitResult.attempts
    },
    compareSummary: compareReport?.summary ?? null,
    summary: createManualHandoffSummary({
      ...runContext.metadata,
      openUrl,
      manualReportsIndexUrl,
      manualReport,
      wait: {
        elapsedMs: waitResult.elapsedMs,
        attempts: waitResult.attempts
      },
      compareSummary: compareReport?.summary ?? null
    })
  }

  await fs.writeFile(
    path.join(runContext.runDir, 'manual-report.json'),
    JSON.stringify(manualReport, null, 2)
  )
  await writeJsonFile(path.join(runContext.runDir, 'report.json'), report)
  await writeJsonFile(path.join(runContext.runDir, 'timeline.json'), runContext.timeline)
  await writeTextFile(
    path.join(runContext.runDir, 'summary.md'),
    renderExternalManualHandoffSummary(report)
  )
  await writeEnvironmentSnapshot(runContext.runDir, runContext.environment)

  console.log(`External manual handoff written to ${runContext.runDir}`)
  console.log(`Manual report id: ${manualReport.id}`)
  if (report.summary.compare) {
    console.log(
      `Persona mismatch count: ${report.summary.compare.personaMismatchCount}`
    )
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main()
}
