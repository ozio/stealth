import assert from 'node:assert/strict'
import test from 'node:test'

import {
  createManualHandoffSummary,
  deriveManualReportsIndexUrl,
  resolveManualReportWatermark,
  renderExternalManualHandoffSummary,
  selectLatestMatchingManualReport,
  waitForManualReport
} from './run-external-manual-handoff.mjs'

test('deriveManualReportsIndexUrl prefers explicit url or derives from open url', () => {
  assert.equal(
    deriveManualReportsIndexUrl(
      'https://challenge.oyaebu.ru/clearance-gate-v1',
      undefined
    ),
    'https://challenge.oyaebu.ru/api/manual-reports'
  )
  assert.equal(
    deriveManualReportsIndexUrl(
      'https://challenge.oyaebu.ru/clearance-gate-v1',
      'https://lab.oyaebu.ru/api/manual-reports'
    ),
    'https://lab.oyaebu.ru/api/manual-reports'
  )
})

test('selectLatestMatchingManualReport filters by host route and createdAt', () => {
  const report = selectLatestMatchingManualReport(
    [
      {
        id: 'old',
        hostname: 'challenge.oyaebu.ru',
        routeId: 'post-clearance-probes-v1',
        createdAt: '2026-04-16T00:00:00.000Z'
      },
      {
        id: 'new',
        hostname: 'challenge.oyaebu.ru',
        routeId: 'post-clearance-probes-v1',
        createdAt: '2026-04-16T00:01:00.000Z'
      },
      {
        id: 'other-route',
        hostname: 'challenge.oyaebu.ru',
        routeId: 'context-probes-v1',
        createdAt: '2026-04-16T00:02:00.000Z'
      }
    ],
    {
      hostname: 'challenge.oyaebu.ru',
      routeId: 'post-clearance-probes-v1',
      createdAfter: '2026-04-16T00:00:30.000Z'
    }
  )

  assert.equal(report?.id, 'new')
})

test('selectLatestMatchingManualReport can exclude the baseline report id', () => {
  const report = selectLatestMatchingManualReport(
    [
      {
        id: 'baseline',
        hostname: 'challenge.oyaebu.ru',
        routeId: 'post-clearance-probes-v1',
        createdAt: '2026-04-16T00:01:00.000Z'
      },
      {
        id: 'fresh',
        hostname: 'challenge.oyaebu.ru',
        routeId: 'post-clearance-probes-v1',
        createdAt: '2026-04-16T00:01:00.000Z'
      }
    ],
    {
      hostname: 'challenge.oyaebu.ru',
      routeId: 'post-clearance-probes-v1',
      createdAfter: '2026-04-16T00:01:00.000Z',
      excludeReportId: 'baseline'
    }
  )

  assert.equal(report?.id, 'fresh')
})

test('resolveManualReportWatermark reuses the latest matching report as baseline', async () => {
  const watermark = await resolveManualReportWatermark(
    {
      indexUrl: 'https://challenge.oyaebu.ru/api/manual-reports',
      hostname: 'challenge.oyaebu.ru',
      routeId: 'post-clearance-probes-v1'
    },
    async () => ({
      ok: true,
      async json() {
        return {
          ok: true,
          reports: [
            {
              id: 'manual-1',
              hostname: 'challenge.oyaebu.ru',
              routeId: 'post-clearance-probes-v1',
              createdAt: '2026-04-16T00:01:00.000Z'
            }
          ]
        }
      }
    })
  )

  assert.equal(watermark.baselineReport?.id, 'manual-1')
  assert.equal(watermark.createdAfter, '2026-04-16T00:01:00.000Z')
  assert.equal(watermark.excludeReportId, 'manual-1')
})

test('waitForManualReport polls until a matching report appears', async () => {
  let requestCount = 0
  const response = await waitForManualReport(
    {
      indexUrl: 'https://challenge.oyaebu.ru/api/manual-reports',
      hostname: 'challenge.oyaebu.ru',
      routeId: 'post-clearance-probes-v1',
      createdAfter: '2026-04-16T00:00:30.000Z',
      waitMs: 2_000,
      pollIntervalMs: 1
    },
    async () => {
      requestCount += 1
      return {
        ok: true,
        async json() {
          if (requestCount === 1) {
            return { ok: true, reports: [] }
          }

          return {
            ok: true,
            reports: [
              {
                id: 'manual-1',
                hostname: 'challenge.oyaebu.ru',
                routeId: 'post-clearance-probes-v1',
                createdAt: '2026-04-16T00:01:00.000Z'
              }
            ]
          }
        }
      }
    }
  )

  assert.equal(response.report.id, 'manual-1')
  assert.equal(requestCount, 2)
  assert.ok(response.elapsedMs >= 0)
})

test('waitForManualReport ignores the baseline report id and waits for a newer one', async () => {
  let requestCount = 0
  const response = await waitForManualReport(
    {
      indexUrl: 'https://challenge.oyaebu.ru/api/manual-reports',
      hostname: 'challenge.oyaebu.ru',
      routeId: 'post-clearance-probes-v1',
      createdAfter: '2026-04-16T00:01:00.000Z',
      excludeReportId: 'manual-1',
      waitMs: 2_000,
      pollIntervalMs: 1
    },
    async () => {
      requestCount += 1
      return {
        ok: true,
        async json() {
          if (requestCount === 1) {
            return {
              ok: true,
              reports: [
                {
                  id: 'manual-1',
                  hostname: 'challenge.oyaebu.ru',
                  routeId: 'post-clearance-probes-v1',
                  createdAt: '2026-04-16T00:01:00.000Z'
                }
              ]
            }
          }

          return {
            ok: true,
            reports: [
              {
                id: 'manual-1',
                hostname: 'challenge.oyaebu.ru',
                routeId: 'post-clearance-probes-v1',
                createdAt: '2026-04-16T00:01:00.000Z'
              },
              {
                id: 'manual-2',
                hostname: 'challenge.oyaebu.ru',
                routeId: 'post-clearance-probes-v1',
                createdAt: '2026-04-16T00:01:00.000Z'
              }
            ]
          }
        }
      }
    }
  )

  assert.equal(response.report.id, 'manual-2')
  assert.equal(requestCount, 2)
})

test('createManualHandoffSummary surfaces persona mismatch counts', () => {
  const summary = createManualHandoffSummary({
    manualReport: {
      id: 'manual-1',
      hostname: 'challenge.oyaebu.ru',
      routeId: 'post-clearance-probes-v1'
    },
    wait: {
      elapsedMs: 1234,
      attempts: 2
    },
    compareSummary: {
      mismatchCount: 2,
      mismatchLabels: ['page.href', 'page.title'],
      personaMismatchCount: 0,
      personaMismatchLabels: []
    }
  })

  assert.equal(summary.manualReportId, 'manual-1')
  assert.equal(summary.compare?.personaMismatchCount, 0)
})

test('renderExternalManualHandoffSummary includes compare totals', () => {
  const markdown = renderExternalManualHandoffSummary({
    runId: 'run-1',
    runFamily: 'family-1',
    openUrl: 'https://challenge.oyaebu.ru/clearance-gate-v1',
    manualReportsIndexUrl: 'https://challenge.oyaebu.ru/api/manual-reports',
    manualReport: {
      id: 'manual-1',
      hostname: 'challenge.oyaebu.ru',
      routeId: 'post-clearance-probes-v1'
    },
    summary: {
      manualReportId: 'manual-1',
      manualReportHostname: 'challenge.oyaebu.ru',
      manualReportRouteId: 'post-clearance-probes-v1',
      waitElapsedMs: 1234,
      waitAttempts: 2,
      compare: {
        mismatchCount: 2,
        mismatchLabels: ['page.href', 'page.title'],
        personaMismatchCount: 0,
        personaMismatchLabels: []
      }
    }
  })

  assert.match(markdown, /External Manual Handoff/)
  assert.match(markdown, /Persona mismatch count/)
  assert.match(markdown, /manual-1/)
})
