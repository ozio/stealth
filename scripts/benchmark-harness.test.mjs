import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import {
  createBenchmarkRunContext,
  normalizeDetectorResults,
  renderHistorySummary,
  renderRunSummary,
  summarizeRunFamily,
  writeEnvironmentSnapshot,
  writeJsonFile,
  writeScenarioArtifacts,
  writeTextFile
} from './benchmark-harness.mjs'

test('normalizeDetectorResults computes scores and first suspicion from canned detector payloads', () => {
  const analysis = normalizeDetectorResults([
    {
      id: 'sannysoft',
      ok: true,
      rows: [
        ['User Agent (Old)', 'Mozilla/5.0 Chrome/131.0.6778.33 Safari/537.36'],
        ['WebDriver (New)', 'missing (passed)'],
        ['Chrome (New)', 'present (passed)'],
        ['Permissions (New)', 'prompt'],
        ['Plugins Length (Old)', '3'],
        ['Plugins is of type PluginArray', 'passed'],
        ['WebGL Vendor', 'Intel Inc.'],
        ['WebGL Renderer', 'Intel Iris OpenGL Engine']
      ]
    },
    {
      id: 'areyouheadless',
      ok: true,
      headline: 'You are not Chrome headless'
    },
    {
      id: 'rebrowser',
      ok: true,
      tests: [
        { testId: 'runtimeEnableLeak', statusKind: 'green', notes: '', timeSinceLoad: '10ms' },
        { testId: 'pwInitScripts', statusKind: 'neutral', notes: '', timeSinceLoad: '20ms' },
        { testId: 'sourceUrlLeak', statusKind: 'red', notes: '', timeSinceLoad: '30ms' }
      ],
      greenCount: 1,
      neutralCount: 1
    },
    {
      id: 'deviceandbrowserinfo',
      ok: true,
      isBot: false,
      details: {
        hasBotUserAgent: false,
        hasWebdriverTrue: false,
        hasWebdriverInFrameTrue: false,
        isPlaywright: false,
        hasInconsistentChromeObject: false,
        isPhantom: false,
        isNightmare: false,
        isSequentum: false,
        isSeleniumChromeDefault: false,
        isHeadlessChrome: false,
        isWebGLInconsistent: false,
        isAutomatedWithCDP: true,
        isAutomatedWithCDPInWebWorker: true,
        hasInconsistentClientHints: false,
        hasInconsistentGPUFeatures: false,
        isIframeOverridden: false,
        hasInconsistentWorkerValues: false,
        hasHighHardwareConcurrency: false,
        hasHeadlessChromeDefaultScreenResolution: false,
        hasSuspiciousWeakSignals: false
      }
    },
    {
      id: 'pixelscan',
      ok: true,
      headline: 'Bot Behavior Detected',
      isBot: true,
      summaryTabs: [
        {
          title: 'Navigator',
          status: 'Detected',
          count: '73 parameters',
          text: 'Navigator Detected 73 parameters'
        },
        {
          title: 'Webdriver',
          status: 'Clear',
          count: '37 parameters',
          text: 'Webdriver Clear 37 parameters'
        },
        {
          title: 'CDP',
          status: 'Detected',
          count: '2 parameters',
          text: 'CDP Detected 2 parameters'
        },
        {
          title: 'User Agent',
          status: 'Clear',
          count: '5 parameters',
          text: 'User Agent Clear 5 parameters'
        }
      ],
      detailRows: [
        {
          label: 'Plugins',
          status: 'Detected',
          text: 'Plugins Detected'
        },
        {
          label: 'Languages',
          status: 'Clear',
          text: 'Languages Clear'
        },
        {
          label: 'navigatorWebdriver',
          status: 'Clear',
          text: 'navigatorWebdriver Clear'
        },
        {
          label: 'isDevtoolOpen',
          status: 'Detected',
          text: 'isDevtoolOpen Detected'
        }
      ]
    },
    {
      id: 'creepjs',
      ok: true,
      headlessLine: '0% headless: 52defe05',
      likeHeadlessLine: '40% like headless: 9821f92a',
      stealthLine: '100% stealth: abc123'
    }
  ])

  assert.equal(analysis.detectorScores.find(entry => entry.detectorId === 'sannysoft')?.score, 100)
  assert.equal(analysis.detectorScores.find(entry => entry.detectorId === 'areyouheadless')?.score, 100)
  assert.equal(analysis.detectorScores.find(entry => entry.detectorId === 'rebrowser')?.score, 50)
  assert.equal(
    analysis.detectorScores.find(
      entry => entry.detectorId === 'deviceandbrowserinfo'
    )?.score,
    90
  )
  assert.equal(
    analysis.detectorScores.find(entry => entry.detectorId === 'pixelscan')?.score,
    33.33
  )
  assert.equal(analysis.detectorScores.find(entry => entry.detectorId === 'creepjs')?.score, 100)
  assert.equal(
    analysis.normalizedMetrics.find(
      metric =>
        metric.detectorId === 'deviceandbrowserinfo' &&
        metric.metricId === 'isAutomatedWithCDP'
    )?.normalizedValue,
    0
  )
  assert.equal(
    analysis.normalizedMetrics.find(
      metric => metric.detectorId === 'pixelscan' && metric.metricId === 'verdict'
    )?.normalizedValue,
    0
  )
  assert.equal(
    analysis.normalizedMetrics.find(
      metric => metric.detectorId === 'creepjs' && metric.metricId === 'headlessResistance'
    )?.normalizedValue,
    100
  )
  assert.equal(
    analysis.normalizedMetrics.find(
      metric => metric.detectorId === 'creepjs' && metric.metricId === 'likeHeadlessPressure'
    )?.normalizedValue,
    60
  )
  assert.equal(analysis.totalScore, 78.89)
  assert.equal(analysis.firstSuspicion?.detectorId, 'deviceandbrowserinfo')
  assert.equal(analysis.firstSuspicion?.metricId, 'isAutomatedWithCDP')
})

test('pixelscan treats all-clear summary tabs as a human verdict when headline is empty', () => {
  const analysis = normalizeDetectorResults([
    {
      id: 'pixelscan',
      ok: true,
      headline: '',
      isBot: null,
      detectedSignals: [],
      summaryTabs: [
        { title: 'Navigator', status: 'Clear', count: '73 parameters', text: '' },
        { title: 'Webdriver', status: 'Clear', count: '37 parameters', text: '' },
        { title: 'CDP', status: 'Clear', count: '2 parameters', text: '' },
        { title: 'User Agent', status: 'Clear', count: '5 parameters', text: '' }
      ],
      detailRows: [{ label: 'isDevtoolOpen', status: 'Clear', text: '' }]
    }
  ])

  assert.equal(
    analysis.detectorScores.find(entry => entry.detectorId === 'pixelscan')?.score,
    100
  )
  assert.equal(
    analysis.normalizedMetrics.find(
      metric => metric.detectorId === 'pixelscan' && metric.metricId === 'verdict'
    )?.status,
    'pass'
  )
  assert.equal(
    analysis.normalizedMetrics.find(
      metric => metric.detectorId === 'pixelscan' && metric.metricId === 'verdict'
    )?.rawValue,
    'All checks clear'
  )
})

test('artifact writers create the expected run bundle files', async () => {
  const artifactsRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'benchmark-harness-'))

  try {
    const runContext = await createBenchmarkRunContext({
      artifactsRoot,
      runFamily: 'family-1',
      runId: 'run-1'
    })
    runContext.environment.browserVersion = 'Chrome/131.0.6778.33'

    const analysis = normalizeDetectorResults([
      {
        id: 'areyouheadless',
        ok: true,
        headline: 'You are not Chrome headless'
      }
    ])

    const scenario = {
      key: 'stealth__headless__default__context',
      normalizedMetrics: analysis.normalizedMetrics,
      detectorScores: analysis.detectorScores,
      timeline: [{ type: 'scenario.finished', at: '2026-04-15T00:00:00.000Z' }]
    }

    await writeEnvironmentSnapshot(runContext.runDir, runContext.environment)
    await writeScenarioArtifacts(runContext.runDir, scenario)

    const report = {
      ...runContext.metadata,
      environment: runContext.environment,
      scenarios: [
        {
          ...scenario,
          totalScore: analysis.totalScore,
          firstSuspicion: analysis.firstSuspicion,
          detectors: []
        }
      ]
    }

    await writeJsonFile(path.join(runContext.runDir, 'report.json'), report)
    await writeTextFile(
      path.join(runContext.runDir, 'summary.md'),
      renderRunSummary(report)
    )

    await assertFile(path.join(runContext.runDir, 'environment.json'))
    await assertFile(path.join(runContext.runDir, 'report.json'))
    await assertFile(path.join(runContext.runDir, 'summary.md'))
    await assertFile(
      path.join(
        runContext.runDir,
        scenario.key,
        'normalized-metrics.json'
      )
    )
    await assertFile(
      path.join(runContext.runDir, scenario.key, 'detector-scores.json')
    )
    await assertFile(path.join(runContext.runDir, scenario.key, 'timeline.json'))
  } finally {
    await fs.rm(artifactsRoot, { recursive: true, force: true })
  }
})

test('summarizeRunFamily reports variance and metric deltas for a run family', () => {
  const reportA = {
    scenarios: [
      {
        key: 'stealth__headless__default__context',
        totalScore: 80,
        firstSuspicion: { detectorId: 'creepjs', metricId: 'headlessResistance' },
        detectorScores: [
          { detectorId: 'sannysoft', score: 100 },
          { detectorId: 'areyouheadless', score: 100 },
          { detectorId: 'rebrowser', score: 40 },
          { detectorId: 'creepjs', score: 80 }
        ],
        normalizedMetrics: [
          {
            detectorId: 'creepjs',
            metricId: 'headlessResistance',
            normalizedValue: 60
          }
        ]
      }
    ]
  }

  const reportB = {
    scenarios: [
      {
        key: 'stealth__headless__default__context',
        totalScore: 90,
        firstSuspicion: null,
        detectorScores: [
          { detectorId: 'sannysoft', score: 100 },
          { detectorId: 'areyouheadless', score: 100 },
          { detectorId: 'rebrowser', score: 60 },
          { detectorId: 'creepjs', score: 100 }
        ],
        normalizedMetrics: [
          {
            detectorId: 'creepjs',
            metricId: 'headlessResistance',
            normalizedValue: 100
          }
        ]
      }
    ]
  }

  const summary = summarizeRunFamily({
    runFamily: 'family-1',
    scenarioKey: 'stealth__headless__default__context',
    reports: [reportA, reportB]
  })

  assert.equal(summary.runCount, 2)
  assert.equal(summary.totalScoreVariance, 25)
  assert.equal(summary.metricDeltas[0]?.delta, 40)
  assert.match(renderHistorySummary(summary), /Benchmark History Summary/)
})

async function assertFile(filePath) {
  const stats = await fs.stat(filePath)
  assert.equal(stats.isFile(), true)
}
