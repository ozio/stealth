import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import {
  applyExplicitDetectorOrder,
  buildSeededExecutionPlan,
  createDeterministicRng,
  createBenchmarkRunContext,
  loadRunFamilyReports,
  normalizeDetectorResults,
  renderHistorySummary,
  renderSeedSweepSummary,
  renderRunSummary,
  summarizeSeedSweep,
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

test('buildSeededExecutionPlan is deterministic for seeded route changes', () => {
  const entries = [
    { id: 'a', waitMs: 1000 },
    { id: 'b', waitMs: 2000 },
    { id: 'c', waitMs: 3000 }
  ]

  const planA = buildSeededExecutionPlan(entries, {
    routeMode: 'seeded',
    seed: 'lab-seed-1',
    waitJitterMs: 250
  })
  const planB = buildSeededExecutionPlan(entries, {
    routeMode: 'seeded',
    seed: 'lab-seed-1',
    waitJitterMs: 250
  })
  const planC = buildSeededExecutionPlan(entries, {
    routeMode: 'seeded',
    seed: 'lab-seed-2',
    waitJitterMs: 250
  })

  assert.deepEqual(planA, planB)
  assert.notDeepEqual(
    planA.map(entry => `${entry.id}:${entry.waitMs}`),
    planC.map(entry => `${entry.id}:${entry.waitMs}`)
  )
  assert.equal(planA.every(entry => entry.waitMs >= entry.baseWaitMs), true)
  assert.equal(planA.every(entry => entry.routeMode === 'seeded'), true)
})

test('applyExplicitDetectorOrder reorders detectors and validates coverage', () => {
  const entries = [
    { id: 'sannysoft' },
    { id: 'areyouheadless' },
    { id: 'rebrowser' }
  ]

  const ordered = applyExplicitDetectorOrder(entries, [
    'rebrowser',
    'sannysoft',
    'areyouheadless'
  ])

  assert.deepEqual(
    ordered.map(entry => entry.id),
    ['rebrowser', 'sannysoft', 'areyouheadless']
  )
  assert.throws(
    () => applyExplicitDetectorOrder(entries, ['rebrowser', 'sannysoft']),
    /include every detector exactly once/
  )
  assert.throws(
    () => applyExplicitDetectorOrder(entries, ['rebrowser', 'rebrowser', 'sannysoft']),
    /must not contain duplicates/
  )
})

test('createDeterministicRng yields repeatable sequences', () => {
  const rngA = createDeterministicRng('repeatable-seed')
  const rngB = createDeterministicRng('repeatable-seed')

  const valuesA = [rngA(), rngA(), rngA()]
  const valuesB = [rngB(), rngB(), rngB()]

  assert.deepEqual(valuesA, valuesB)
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
      routePlan: [
        {
          detectorId: 'areyouheadless',
          routeIndex: 0,
          canonicalIndex: 0,
          waitMs: 3000
        }
      ],
      checkpoints: [
        {
          id: 'checkpoint-01-areyouheadless',
          detectorId: 'areyouheadless',
          routeIndex: 0,
          totalScore: analysis.totalScore
        }
      ],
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
    await assertFile(path.join(runContext.runDir, scenario.key, 'checkpoints.json'))
    await assertFile(path.join(runContext.runDir, scenario.key, 'route-plan.json'))
  } finally {
    await fs.rm(artifactsRoot, { recursive: true, force: true })
  }
})

test('createBenchmarkRunContext uniquifies autogenerated run ids on collision', async () => {
  const artifactsRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'benchmark-harness-'))

  try {
    const now = new Date('2026-04-15T13:39:46.654Z')
    const firstRun = await createBenchmarkRunContext({
      artifactsRoot,
      now
    })
    const secondRun = await createBenchmarkRunContext({
      artifactsRoot,
      now
    })

    assert.equal(firstRun.metadata.runId, '2026-04-15T13-39-46-654Z')
    assert.equal(firstRun.metadata.runFamily, '2026-04-15T13-39-46-654Z')
    assert.equal(secondRun.metadata.runId, '2026-04-15T13-39-46-654Z-01')
    assert.equal(secondRun.metadata.runFamily, '2026-04-15T13-39-46-654Z-01')
    assert.equal((await fs.stat(firstRun.runDir)).isDirectory(), true)
    assert.equal((await fs.stat(secondRun.runDir)).isDirectory(), true)
  } finally {
    await fs.rm(artifactsRoot, { recursive: true, force: true })
  }
})

test('createBenchmarkRunContext rejects duplicate explicit run ids', async () => {
  const artifactsRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'benchmark-harness-'))

  try {
    await createBenchmarkRunContext({
      artifactsRoot,
      runFamily: 'family-1',
      runId: 'run-1'
    })

    await assert.rejects(
      () =>
        createBenchmarkRunContext({
          artifactsRoot,
          runFamily: 'family-1',
          runId: 'run-1'
        }),
      /Run directory already exists/
    )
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

test('summarizeSeedSweep ranks runs and reports seed spread', () => {
  const reportA = {
    runId: 'run-a',
    seed: 'seed-01',
    scenarios: [
      {
        key: 'stealth__headless__default__context',
        totalScore: 91,
        firstSuspicion: null,
        routePlan: [
          { detectorId: 'rebrowser' },
          { detectorId: 'pixelscan' }
        ],
        checkpoints: [{ id: 'checkpoint-01' }, { id: 'checkpoint-02' }],
        detectorScores: [
          { detectorId: 'rebrowser', score: 95 },
          { detectorId: 'pixelscan', score: 87 }
        ],
        normalizedMetrics: []
      }
    ]
  }

  const reportB = {
    runId: 'run-b',
    seed: 'seed-02',
    scenarios: [
      {
        key: 'stealth__headless__default__context',
        totalScore: 74,
        firstSuspicion: {
          detectorId: 'deviceandbrowserinfo',
          metricId: 'isPlaywright'
        },
        routePlan: [
          { detectorId: 'pixelscan' },
          { detectorId: 'rebrowser' }
        ],
        checkpoints: [{ id: 'checkpoint-01' }],
        detectorScores: [
          { detectorId: 'rebrowser', score: 60 },
          { detectorId: 'pixelscan', score: 88 }
        ],
        normalizedMetrics: [
          {
            detectorId: 'deviceandbrowserinfo',
            metricId: 'isPlaywright',
            normalizedValue: 0
          }
        ]
      }
    ]
  }

  const summary = summarizeSeedSweep({
    runFamily: 'seed-sweep-1',
    scenarioKey: 'stealth__headless__default__context',
    reports: [reportA, reportB]
  })

  assert.equal(summary.runCount, 2)
  assert.equal(summary.uniqueSeedCount, 2)
  assert.equal(summary.uniqueRouteCount, 2)
  assert.equal(summary.bestRun?.seed, 'seed-01')
  assert.equal(summary.worstRun?.seed, 'seed-02')
  assert.equal(summary.rankedRuns[0]?.checkpointCount, 2)
  assert.match(renderSeedSweepSummary(summary), /Seed Sweep Summary/)
  assert.match(renderSeedSweepSummary(summary), /seed-01/)
})

test('loadRunFamilyReports loads report bundles from a family directory', async () => {
  const artifactsRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'benchmark-family-'))

  try {
    const familyDir = path.join(artifactsRoot, 'family-a')
    await fs.mkdir(path.join(familyDir, 'run-1'), { recursive: true })
    await fs.mkdir(path.join(familyDir, 'run-2'), { recursive: true })
    await fs.writeFile(
      path.join(familyDir, 'run-1', 'report.json'),
      JSON.stringify({ runId: 'run-1', scenarios: [] })
    )
    await fs.writeFile(
      path.join(familyDir, 'run-2', 'report.json'),
      JSON.stringify({ runId: 'run-2', scenarios: [] })
    )

    const reports = await loadRunFamilyReports(familyDir)
    assert.deepEqual(
      reports.map(report => report.runId),
      ['run-1', 'run-2']
    )
  } finally {
    await fs.rm(artifactsRoot, { recursive: true, force: true })
  }
})

async function assertFile(filePath) {
  const stats = await fs.stat(filePath)
  assert.equal(stats.isFile(), true)
}
