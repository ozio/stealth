import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))

export const projectRoot = path.resolve(scriptDir, '..')
export const detectorArtifactsRoot = path.join(
  projectRoot,
  'artifacts',
  'detectors'
)

export const DEFAULT_SUITE_VERSION = 'public-detectors-v1'
export const DEFAULT_ROUTE_ID = 'public-detectors-v1'
export const DEFAULT_PROFILE_ID = 'ephemeral'
export const DEFAULT_NETWORK_COHORT_ID = 'local-default'
export const DEFAULT_SCENARIO_KEY = 'stealth__headless__default__context'

export const DETECTOR_ORDER = [
  'sannysoft',
  'areyouheadless',
  'deviceandbrowserinfo',
  'pixelscan',
  'rebrowser',
  'creepjs'
]

export const DETECTOR_WEIGHTS = Object.freeze({
  sannysoft: 1,
  areyouheadless: 1,
  rebrowser: 1,
  deviceandbrowserinfo: 1,
  pixelscan: 1,
  creepjs: 1
})

let packageInfoPromise

export async function loadPackageInfo() {
  if (!packageInfoPromise) {
    packageInfoPromise = fs
      .readFile(path.join(projectRoot, 'package.json'), 'utf8')
      .then(contents => JSON.parse(contents))
  }
  return packageInfoPromise
}

export function createRunId(now = new Date()) {
  return now.toISOString().replace(/[:.]/g, '-')
}

export function parseCliArgs(argv) {
  const args = {}
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]
    if (!token.startsWith('--')) {
      continue
    }

    const [rawKey, inlineValue] = token.slice(2).split('=', 2)
    const key = rawKey
      .replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())
      .trim()

    if (inlineValue !== undefined) {
      args[key] = inlineValue
      continue
    }

    const next = argv[index + 1]
    if (!next || next.startsWith('--')) {
      args[key] = true
      continue
    }

    args[key] = next
    index += 1
  }

  return args
}

export async function createBenchmarkRunContext(options = {}) {
  const packageInfo = await loadPackageInfo()
  const generatedAt = new Date().toISOString()
  const runId = options.runId ?? createRunId(new Date(generatedAt))
  const runFamily = options.runFamily ?? runId
  const artifactsRoot = options.artifactsRoot ?? detectorArtifactsRoot
  const runDir = path.join(artifactsRoot, runFamily, runId)

  await fs.mkdir(runDir, { recursive: true })

  const environment = {
    osPlatform: os.platform(),
    osRelease: os.release(),
    osVersion: `${os.platform()} ${os.release()}`,
    osArch: os.arch(),
    nodeVersion: process.version,
    browserVersion: null
  }

  const metadata = {
    generatedAt,
    runId,
    runFamily,
    suiteVersion: options.suiteVersion ?? DEFAULT_SUITE_VERSION,
    routeId: options.routeId ?? DEFAULT_ROUTE_ID,
    profileId: options.profileId ?? DEFAULT_PROFILE_ID,
    networkCohortId:
      options.networkCohortId ?? DEFAULT_NETWORK_COHORT_ID,
    seed: normalizeSeed(options.seed ?? null),
    scenarioKey: options.scenarioKey ?? null,
    codeRevision: packageInfo.version,
    packageVersion: packageInfo.version
  }

  const timeline = []

  return {
    artifactsRoot,
    runDir,
    environment,
    metadata,
    timeline
  }
}

export function recordTimelineEvent(timeline, type, details = {}) {
  const event = {
    type,
    at: new Date().toISOString(),
    ...details
  }
  timeline.push(event)
  return event
}

export async function writeJsonFile(filePath, value) {
  await fs.mkdir(path.dirname(filePath), { recursive: true })
  await fs.writeFile(filePath, JSON.stringify(value, null, 2))
}

export async function writeTextFile(filePath, value) {
  await fs.mkdir(path.dirname(filePath), { recursive: true })
  await fs.writeFile(filePath, value)
}

export async function writeEnvironmentSnapshot(runDir, environment) {
  const filePath = path.join(runDir, 'environment.json')
  await writeJsonFile(filePath, environment)
  return filePath
}

export async function writeScenarioArtifacts(runDir, scenario) {
  const scenarioDir = path.join(runDir, scenario.key)
  await fs.mkdir(scenarioDir, { recursive: true })

  const normalizedMetricsPath = path.join(scenarioDir, 'normalized-metrics.json')
  const detectorScoresPath = path.join(scenarioDir, 'detector-scores.json')
  const timelinePath = path.join(scenarioDir, 'timeline.json')

  await Promise.all([
    writeJsonFile(normalizedMetricsPath, scenario.normalizedMetrics),
    writeJsonFile(detectorScoresPath, scenario.detectorScores),
    writeJsonFile(timelinePath, scenario.timeline)
  ])

  return {
    scenarioDir,
    normalizedMetricsPath,
    detectorScoresPath,
    timelinePath
  }
}

export function normalizeDetectorResults(detectors) {
  const resultsById = new Map(detectors.map(detector => [detector.id, detector]))
  const normalizedMetrics = []
  const detectorScores = []

  for (const detectorId of DETECTOR_ORDER) {
    const detector = resultsById.get(detectorId)
    const normalized = normalizeSingleDetector(detectorId, detector)
    normalizedMetrics.push(...normalized.metrics)
    detectorScores.push(normalized.score)
  }

  const weightedEntries = detectorScores.filter(entry => entry.weight > 0)
  const totalWeight = weightedEntries.reduce(
    (sum, entry) => sum + entry.weight,
    0
  )
  const totalScore = totalWeight
    ? round(
        weightedEntries.reduce(
          (sum, entry) => sum + entry.score * entry.weight,
          0
        ) / totalWeight
      )
    : 0

  const firstSuspicion =
    normalizedMetrics.find(metric => metric.status === 'fail') ?? null

  return {
    normalizedMetrics,
    detectorScores,
    totalScore,
    firstSuspicion
  }
}

export function renderRunSummary(report) {
  const lines = [
    '# Benchmark Run Summary',
    '',
    `- Run ID: \`${report.runId}\``,
    `- Run family: \`${report.runFamily}\``,
    `- Suite version: \`${report.suiteVersion}\``,
    `- Route ID: \`${report.routeId}\``,
    `- Profile ID: \`${report.profileId}\``,
    `- Network cohort ID: \`${report.networkCohortId}\``,
    `- Seed: \`${report.seed ?? 'null'}\``,
    `- Package version: \`${report.packageVersion}\``,
    `- Browser version: \`${report.environment.browserVersion ?? 'unknown'}\``,
    `- OS version: \`${report.environment.osVersion}\``,
    ''
  ]

  for (const scenario of report.scenarios) {
    lines.push(`## Scenario: \`${scenario.key}\``)
    lines.push('')
    lines.push(`- Total score: \`${formatScore(scenario.totalScore)}\``)
    lines.push(
      `- First suspicion: ${formatFirstSuspicion(scenario.firstSuspicion)}`
    )
    lines.push('')
    lines.push('| Detector | Score | Weight | Pass | Fail | Neutral |')
    lines.push('| --- | --- | --- | --- | --- | --- |')

    for (const entry of scenario.detectorScores) {
      lines.push(
        `| ${entry.detectorId} | ${formatScore(entry.score)} | ${entry.weight} | ${entry.passCount} | ${entry.failCount} | ${entry.neutralCount} |`
      )
    }

    lines.push('')
  }

  return `${lines.join('\n')}\n`
}

export function renderHistorySummary(summary) {
  const lines = [
    '# Benchmark History Summary',
    '',
    `- Run family: \`${summary.runFamily}\``,
    `- Scenario key: \`${summary.scenarioKey}\``,
    `- Run count: \`${summary.runCount}\``,
    `- Total score variance: \`${formatScore(summary.totalScoreVariance)}\``,
    `- First suspicion consensus: ${formatSuspicionConsensus(
      summary.firstSuspicionCounts
    )}`,
    '',
    '| Detector | Mean | Min | Max | Variance |',
    '| --- | --- | --- | --- | --- |'
  ]

  for (const entry of summary.detectorVariance) {
    lines.push(
      `| ${entry.detectorId} | ${formatScore(entry.mean)} | ${formatScore(entry.min)} | ${formatScore(entry.max)} | ${formatScore(entry.variance)} |`
    )
  }

  lines.push('')
  lines.push('| Metric | Baseline | Latest | Delta |')
  lines.push('| --- | --- | --- | --- |')

  for (const metric of summary.metricDeltas.slice(0, 20)) {
    lines.push(
      `| ${metric.detectorId}.${metric.metricId} | ${formatScore(
        metric.baseline
      )} | ${formatScore(metric.latest)} | ${formatSignedScore(metric.delta)} |`
    )
  }

  lines.push('')
  return `${lines.join('\n')}\n`
}

export function summarizeRunFamily({
  runFamily,
  scenarioKey,
  reports
}) {
  const scenarios = reports
    .map(report => ({
      report,
      scenario: report.scenarios.find(entry => entry.key === scenarioKey) ?? null
    }))
    .filter(entry => entry.scenario)

  if (scenarios.length === 0) {
    throw new Error(
      `No scenario "${scenarioKey}" found in run family "${runFamily}".`
    )
  }

  const baseline = scenarios[0].scenario
  const latest = scenarios.at(-1).scenario
  const totalScores = scenarios.map(entry => entry.scenario.totalScore)

  const detectorVariance = DETECTOR_ORDER.map(detectorId => {
    const scores = scenarios.map(entry => {
      const detector = entry.scenario.detectorScores.find(
        candidate => candidate.detectorId === detectorId
      )
      return detector?.score ?? 0
    })
    return {
      detectorId,
      mean: round(mean(scores)),
      min: round(Math.min(...scores)),
      max: round(Math.max(...scores)),
      variance: round(variance(scores))
    }
  })

  const baselineMetrics = new Map(
    baseline.normalizedMetrics.map(metric => [
      `${metric.detectorId}.${metric.metricId}`,
      metric
    ])
  )
  const latestMetrics = new Map(
    latest.normalizedMetrics.map(metric => [
      `${metric.detectorId}.${metric.metricId}`,
      metric
    ])
  )

  const metricDeltas = Array.from(baselineMetrics.keys())
    .map(key => {
      const baselineMetric = baselineMetrics.get(key)
      const latestMetric = latestMetrics.get(key)
      return {
        detectorId: baselineMetric.detectorId,
        metricId: baselineMetric.metricId,
        baseline: baselineMetric.normalizedValue ?? 0,
        latest: latestMetric?.normalizedValue ?? 0,
        delta: round(
          (latestMetric?.normalizedValue ?? 0) -
            (baselineMetric.normalizedValue ?? 0)
        )
      }
    })
    .sort((left, right) => Math.abs(right.delta) - Math.abs(left.delta))

  const firstSuspicionCounts = {}
  for (const entry of scenarios) {
    const key = entry.scenario.firstSuspicion
      ? `${entry.scenario.firstSuspicion.detectorId}.${entry.scenario.firstSuspicion.metricId}`
      : 'none'
    firstSuspicionCounts[key] = (firstSuspicionCounts[key] ?? 0) + 1
  }

  return {
    runFamily,
    scenarioKey,
    runCount: scenarios.length,
    totalScoreVariance: round(variance(totalScores)),
    detectorVariance,
    metricDeltas,
    firstSuspicionCounts
  }
}

function normalizeSingleDetector(detectorId, detector) {
  if (!detector?.ok) {
    const metric = {
      detectorId,
      metricId: 'executionError',
      label: 'Execution error',
      group: 'runtime',
      rawValue: detector?.error ?? 'missing detector result',
      normalizedValue: 0,
      status: 'fail',
      weight: 1
    }
    return {
      metrics: [metric],
      score: buildDetectorScore(detectorId, 0, [metric])
    }
  }

  switch (detectorId) {
    case 'sannysoft':
      return normalizeSannysoft(detector)
    case 'areyouheadless':
      return normalizeAreYouHeadless(detector)
    case 'rebrowser':
      return normalizeRebrowser(detector)
    case 'deviceandbrowserinfo':
      return normalizeDeviceAndBrowserInfo(detector)
    case 'pixelscan':
      return normalizePixelscan(detector)
    case 'creepjs':
      return normalizeCreepJs(detector)
    default: {
      const metric = {
        detectorId,
        metricId: 'unsupported',
        label: 'Unsupported detector',
        group: 'runtime',
        rawValue: detector,
        normalizedValue: 0,
        status: 'neutral',
        weight: 1
      }
      return {
        metrics: [metric],
        score: buildDetectorScore(detectorId, 0, [metric])
      }
    }
  }
}

function normalizeSannysoft(detector) {
  const rows = new Map(detector.rows.map(([name, value]) => [name, value]))
  const definitions = [
    {
      metricId: 'userAgentChrome',
      label: 'User Agent (Old)',
      group: 'browser',
      expected: value =>
        typeof value === 'string' &&
        value.includes('Chrome/') &&
        !value.includes('HeadlessChrome')
    },
    {
      metricId: 'webdriverMissing',
      label: 'WebDriver (New)',
      group: 'automation',
      expected: value => typeof value === 'string' && value.includes('missing')
    },
    {
      metricId: 'chromePresent',
      label: 'Chrome (New)',
      group: 'browser',
      expected: value => typeof value === 'string' && value.includes('present')
    },
    {
      metricId: 'permissionsPrompt',
      label: 'Permissions (New)',
      group: 'browser',
      expected: value => value === 'prompt'
    },
    {
      metricId: 'pluginsLengthPositive',
      label: 'Plugins Length (Old)',
      group: 'fingerprint',
      expected: value => Number.parseInt(value ?? '0', 10) > 0
    },
    {
      metricId: 'pluginArrayPassed',
      label: 'Plugins is of type PluginArray',
      group: 'fingerprint',
      expected: value => value === 'passed'
    },
    {
      metricId: 'webglVendorPresent',
      label: 'WebGL Vendor',
      group: 'fingerprint',
      expected: value => typeof value === 'string' && value.length > 0
    },
    {
      metricId: 'webglRendererPresent',
      label: 'WebGL Renderer',
      group: 'fingerprint',
      expected: value => typeof value === 'string' && value.length > 0
    }
  ]

  const metrics = definitions.map(definition => {
    const rawValue = rows.get(definition.label) ?? null
    const passed = definition.expected(rawValue)
    return {
      detectorId: 'sannysoft',
      metricId: definition.metricId,
      label: definition.label,
      group: definition.group,
      rawValue,
      normalizedValue: passed ? 100 : 0,
      status: passed ? 'pass' : 'fail',
      weight: 1
    }
  })

  return {
    metrics,
    score: buildDetectorScore(
      'sannysoft',
      round(mean(metrics.map(metric => metric.normalizedValue))),
      metrics
    )
  }
}

function normalizeAreYouHeadless(detector) {
  const notHeadless = /not chrome headless/i.test(detector.headline ?? '')
  const metrics = [
    {
      detectorId: 'areyouheadless',
      metricId: 'notChromeHeadless',
      label: 'Not Chrome headless',
      group: 'automation',
      rawValue: detector.headline ?? '',
      normalizedValue: notHeadless ? 100 : 0,
      status: notHeadless ? 'pass' : 'fail',
      weight: 1
    }
  ]

  return {
    metrics,
    score: buildDetectorScore(
      'areyouheadless',
      notHeadless ? 100 : 0,
      metrics
    )
  }
}

function normalizeRebrowser(detector) {
  const metrics = (detector.tests ?? []).map(test => {
    const normalizedValue =
      test.statusKind === 'green'
        ? 100
        : test.statusKind === 'neutral'
          ? 50
          : 0
    const status =
      test.statusKind === 'green'
        ? 'pass'
        : test.statusKind === 'neutral'
          ? 'neutral'
          : 'fail'

    return {
      detectorId: 'rebrowser',
      metricId: test.testId,
      label: test.testId,
      group: 'automation',
      rawValue: {
        status: test.statusKind,
        notes: test.notes,
        timeSinceLoad: test.timeSinceLoad
      },
      normalizedValue,
      status,
      weight: 1
    }
  })

  const total = detector.tests?.length ?? 0
  const green = detector.greenCount ?? 0
  const neutral = detector.neutralCount ?? 0
  const score =
    total > 0 ? round(((green + neutral * 0.5) / total) * 100) : 0

  return {
    metrics,
    score: buildDetectorScore('rebrowser', score, metrics)
  }
}

function normalizeCreepJs(detector) {
  const headlessPercent = parsePercent(detector.headlessLine)
  const likeHeadlessPercent = parsePercent(detector.likeHeadlessLine)
  const stealthPercent = parsePercent(detector.stealthLine)
  const headlessResistance = headlessPercent === null ? 0 : 100 - headlessPercent
  const likeHeadlessResistance =
    likeHeadlessPercent === null ? 0 : 100 - likeHeadlessPercent
  const effectiveStealthScore =
    detector.stealthLine?.includes('100%') ? 100 : (stealthPercent ?? 0)

  const metrics = [
    {
      detectorId: 'creepjs',
      metricId: 'headlessResistance',
      label: 'Headless resistance',
      group: 'fingerprint',
      rawValue: detector.headlessLine ?? '',
      normalizedValue: round(headlessResistance),
      status: headlessResistance >= 50 ? 'pass' : 'fail',
      weight: 1
    },
    {
      detectorId: 'creepjs',
      metricId: 'likeHeadlessPressure',
      label: 'Like-headless pressure',
      group: 'fingerprint',
      rawValue: detector.likeHeadlessLine ?? '',
      normalizedValue: round(likeHeadlessResistance),
      status: likeHeadlessResistance >= 50 ? 'pass' : 'fail',
      weight: 1
    },
    {
      detectorId: 'creepjs',
      metricId: 'stealthScore',
      label: 'Stealth score',
      group: 'fingerprint',
      rawValue: detector.stealthLine ?? '',
      normalizedValue: round(effectiveStealthScore),
      status: effectiveStealthScore >= 100 ? 'pass' : 'fail',
      weight: 1
    }
  ]

  return {
    metrics,
    score: buildDetectorScore(
      'creepjs',
      round(mean([headlessResistance, effectiveStealthScore])),
      metrics
    )
  }
}

function normalizeDeviceAndBrowserInfo(detector) {
  const detailGroups = {
    hasBotUserAgent: 'browser',
    hasWebdriverTrue: 'automation',
    hasWebdriverInFrameTrue: 'automation',
    isPlaywright: 'automation',
    hasInconsistentChromeObject: 'browser',
    isPhantom: 'automation',
    isNightmare: 'automation',
    isSequentum: 'automation',
    isSeleniumChromeDefault: 'automation',
    isHeadlessChrome: 'automation',
    isWebGLInconsistent: 'fingerprint',
    isAutomatedWithCDP: 'automation',
    isAutomatedWithCDPInWebWorker: 'automation',
    hasInconsistentClientHints: 'browser',
    hasInconsistentGPUFeatures: 'fingerprint',
    isIframeOverridden: 'automation',
    hasInconsistentWorkerValues: 'fingerprint',
    hasHighHardwareConcurrency: 'fingerprint',
    hasHeadlessChromeDefaultScreenResolution: 'fingerprint',
    hasSuspiciousWeakSignals: 'fingerprint'
  }

  const details = detector.details ?? {}
  const metrics = Object.entries(detailGroups).map(([metricId, group]) => {
    const rawValue = details[metricId]
    const passed = rawValue === false
    return {
      detectorId: 'deviceandbrowserinfo',
      metricId,
      label: metricId,
      group,
      rawValue: rawValue ?? null,
      normalizedValue: passed ? 100 : 0,
      status: passed ? 'pass' : 'fail',
      weight: 1
    }
  })

  return {
    metrics,
    score: buildDetectorScore(
      'deviceandbrowserinfo',
      round(mean(metrics.map(metric => metric.normalizedValue))),
      metrics
    )
  }
}

function normalizePixelscan(detector) {
  const summaryTabs = Array.isArray(detector.summaryTabs) ? detector.summaryTabs : []
  const detailRows = Array.isArray(detector.detailRows)
    ? detector.detailRows.filter(row => row?.label && row?.status)
    : []
  const detectedSignals = Array.isArray(detector.detectedSignals)
    ? detector.detectedSignals.filter(Boolean)
    : []
  const hasOnlyClearSummaryTabs =
    summaryTabs.length > 0 &&
    summaryTabs.every(tab => normalizePixelscanStatus(tab.status).status === 'pass')
  const hasDetectedDetailRows = detailRows.some(
    row => normalizePixelscanStatus(row.status).status === 'fail'
  )
  const inferredHumanVerdict =
    detector.isBot === null &&
    hasOnlyClearSummaryTabs &&
    !hasDetectedDetailRows &&
    detectedSignals.length === 0

  const verdictMetric = {
    detectorId: 'pixelscan',
    metricId: 'verdict',
    label: 'Pixelscan verdict',
    group: 'automation',
    rawValue:
      detector.headline ||
      detector.failedText ||
      detector.successText ||
      (inferredHumanVerdict ? 'All checks clear' : ''),
    normalizedValue:
      inferredHumanVerdict || detector.isBot === false
        ? 100
        : detector.isBot === null
          ? 50
          : 0,
    status:
      inferredHumanVerdict || detector.isBot === false
        ? 'pass'
        : detector.isBot === null
          ? 'neutral'
          : 'fail',
    weight: 1
  }

  const summaryMetrics = summaryTabs.map((tab, index) => {
    const status = normalizePixelscanStatus(tab.status)
    return {
      detectorId: 'pixelscan',
      metricId: `summary_${index}_${slugMetricId(tab.title || 'group')}`,
      label: tab.title || tab.text || `Summary ${index + 1}`,
      group: classifyPixelscanGroup(tab.title),
      rawValue: {
        status: tab.status,
        count: tab.count,
        text: tab.text
      },
      normalizedValue: status.normalizedValue,
      status: status.status,
      weight: 1
    }
  })

  const detailMetrics = detailRows.map((row, index) => {
    const status = normalizePixelscanStatus(row.status)
    return {
      detectorId: 'pixelscan',
      metricId: `detail_${index}_${slugMetricId(row.label)}`,
      label: row.label,
      group: classifyPixelscanGroup(row.label),
      rawValue: {
        status: row.status,
        text: row.text
      },
      normalizedValue: status.normalizedValue,
      status: status.status,
      weight: 1
    }
  })

  const metrics = [verdictMetric, ...summaryMetrics, ...detailMetrics]
  const summaryScore = mean(summaryMetrics.map(metric => metric.normalizedValue))
  const detailScore = mean(detailMetrics.map(metric => metric.normalizedValue))
  const score = round(
    mean([verdictMetric.normalizedValue, summaryScore, detailScore])
  )

  return {
    metrics,
    score: buildDetectorScore('pixelscan', score, metrics)
  }
}

function buildDetectorScore(detectorId, score, metrics) {
  const passCount = metrics.filter(metric => metric.status === 'pass').length
  const failCount = metrics.filter(metric => metric.status === 'fail').length
  const neutralCount = metrics.filter(
    metric => metric.status === 'neutral'
  ).length

  return {
    detectorId,
    score: round(score),
    weight: DETECTOR_WEIGHTS[detectorId] ?? 1,
    metricCount: metrics.length,
    passCount,
    failCount,
    neutralCount
  }
}

function normalizePixelscanStatus(statusText) {
  const normalized = String(statusText ?? '').trim().toLowerCase()
  if (normalized === 'clear') {
    return {
      normalizedValue: 100,
      status: 'pass'
    }
  }
  if (normalized === 'detected') {
    return {
      normalizedValue: 0,
      status: 'fail'
    }
  }
  return {
    normalizedValue: 50,
    status: 'neutral'
  }
}

function classifyPixelscanGroup(label) {
  const normalized = String(label ?? '').toLowerCase()
  if (
    /webdriver|cdp|selenium|chromedriver|electron|phantom|awesomium|cef|fminer|coaches|bornagent|rhino|phantomas|headless|devtool|tampered|unusualwindowproperties|advancedbotdetection/.test(
      normalized
    )
  ) {
    return 'automation'
  }
  if (
    /useragent|appversion|platform|vendor|language|languages|plugins|mimetypes|hardwareconcurrency|devicememory|gpu|connection|pdfviewerenabled|useragentdata|webgl/.test(
      normalized
    )
  ) {
    return 'fingerprint'
  }
  if (
    /navigator|permissions|geolocation|serviceworker|mediadevices|storage|usb|serial|bluetooth|clipboard|presentation|virtualkeyboard|wakelock|media/.test(
      normalized
    )
  ) {
    return 'browser'
  }
  return 'fingerprint'
}

function slugMetricId(value) {
  return String(value ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase() || 'metric'
}

function normalizeSeed(seed) {
  if (seed === null || seed === undefined || seed === '' || seed === 'null') {
    return null
  }
  return seed
}

function parsePercent(text) {
  if (!text) {
    return null
  }
  const match = text.match(/(\d+(?:\.\d+)?)%/)
  return match ? Number.parseFloat(match[1]) : null
}

function mean(values) {
  if (values.length === 0) {
    return 0
  }
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function variance(values) {
  if (values.length <= 1) {
    return 0
  }
  const average = mean(values)
  return mean(values.map(value => (value - average) ** 2))
}

function round(value) {
  return Math.round(value * 100) / 100
}

function formatScore(value) {
  return Number.isFinite(value) ? value.toFixed(2) : '0.00'
}

function formatSignedScore(value) {
  const rounded = formatScore(value)
  return value > 0 ? `+${rounded}` : rounded
}

function formatFirstSuspicion(firstSuspicion) {
  if (!firstSuspicion) {
    return 'none'
  }
  return `\`${firstSuspicion.detectorId}.${firstSuspicion.metricId}\``
}

function formatSuspicionConsensus(counts) {
  const entries = Object.entries(counts).sort((left, right) => right[1] - left[1])
  if (entries.length === 0) {
    return 'none'
  }
  const [key, count] = entries[0]
  return `\`${key}\` (${count})`
}
