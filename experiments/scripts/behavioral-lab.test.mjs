import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildBehavioralCheckpointMetrics,
  createBehavioralActionPlan,
  renderBehavioralSummary,
  summarizeBehavioralCheckpoints
} from './run-behavioral-lab.mjs'

test('createBehavioralActionPlan returns the expected local route', () => {
  const actions = createBehavioralActionPlan()
  assert.deepEqual(
    actions.map(action => action.id),
    [
      'navigate',
      'hover-cta',
      'click-storage',
      'type-notes',
      'scroll-feed',
      'spawn-worker',
      'spawn-shared-worker',
      'inject-iframe',
      'inject-cross-origin-iframe',
      'open-popup'
    ]
  )
})

test('buildBehavioralCheckpointMetrics keeps derived-context metrics neutral until probes exist', () => {
  const metrics = buildBehavioralCheckpointMetrics({
    pageState: {
      workerSnapshot: null,
      sharedWorkerSnapshot: null,
      iframeSnapshot: null,
      crossOriginFrameSnapshot: null,
      popupSnapshot: null
    },
    fingerprint: {
      webdriver: false,
      userAgent: 'Mozilla/5.0 Chrome/147.0.0.0 Safari/537.36',
      hasHeadlessChrome: false,
      languages: ['en-US', 'en'],
      pluginsLength: 3,
      pdfViewerEnabled: true,
      window: {
        outerWidth: 1366,
        outerHeight: 768
      }
    }
  })

  assert.equal(
    metrics.find(metric => metric.metricId === 'workerHeadlessUaHidden')?.status,
    'neutral'
  )
  assert.equal(
    metrics.find(metric => metric.metricId === 'workerWebdriverFalse')?.status,
    'neutral'
  )
  assert.equal(
    metrics.find(metric => metric.metricId === 'sharedWorkerHeadlessUaHidden')
      ?.status,
    'neutral'
  )
  assert.equal(
    metrics.find(metric => metric.metricId === 'iframeWebdriverFalse')?.status,
    'neutral'
  )
  assert.equal(
    metrics.find(metric => metric.metricId === 'crossOriginFrameWebdriverFalse')
      ?.status,
    'neutral'
  )
  assert.equal(
    metrics.find(metric => metric.metricId === 'popupHeadlessUaHidden')?.status,
    'neutral'
  )
})

test('summarizeBehavioralCheckpoints highlights the first score regression', () => {
  const summary = summarizeBehavioralCheckpoints([
    {
      actionId: 'navigate',
      label: 'Navigate',
      score: 100,
      metrics: [{ metricId: 'webdriverFalse', status: 'pass' }]
    },
    {
      actionId: 'spawn-worker',
      label: 'Spawn worker',
      score: 87.5,
      metrics: [
        { metricId: 'webdriverFalse', status: 'pass' },
        { metricId: 'workerWebdriverFalse', status: 'fail' }
      ]
    }
  ])

  assert.equal(summary.finalScore, 87.5)
  assert.equal(summary.firstRegression?.actionId, 'spawn-worker')
  assert.deepEqual(summary.checkpoints[1].newFailures, ['workerWebdriverFalse'])
})

test('renderBehavioralSummary emits the checkpoint table', () => {
  const markdown = renderBehavioralSummary({
    runId: 'run-1',
    runFamily: 'family-1',
    routeId: 'behavioral-lab-v1',
    scenario: {
      key: 'stealth__headless__behavioral_lab',
      summary: {
        finalScore: 100,
        bestScore: 100,
        worstScore: 87.5,
        firstRegression: { actionId: 'spawn-worker' },
        checkpoints: [
          {
            actionId: 'navigate',
            score: 100,
            firstFailure: 'none',
            newFailures: []
          }
        ]
      }
    }
  })

  assert.match(markdown, /Behavioral Lab Summary/)
  assert.match(markdown, /spawn-worker/)
  assert.match(markdown, /navigate/)
})
