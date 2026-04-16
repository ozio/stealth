import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { chromium } from 'playwright'

import { stealth } from '../../dist/index.js'
import {
  buildSeededExecutionPlan,
  createBenchmarkRunContext,
  normalizeDetectorResults,
  parseCliArgs,
  recordTimelineEvent,
  renderRunSummary,
  writeEnvironmentSnapshot,
  writeJsonFile,
  writeScenarioArtifacts,
  writeTextFile
} from './benchmark-harness.mjs'

const detectors = [
  {
    id: 'sannysoft',
    url: 'https://bot.sannysoft.com',
    waitMs: 4_000,
    evaluate: async page => {
      return page.evaluate(() => {
        const rows = Array.from(document.querySelectorAll('tr'))
          .map(row => Array.from(row.querySelectorAll('td,th')).map(cell => cell.textContent?.trim() ?? ''))
          .filter(row => row.length >= 2)
          .slice(0, 40)

        return {
          title: document.title,
          rows,
          bodySnippet: document.body.innerText.slice(0, 2500)
        }
      })
    }
  },
  {
    id: 'areyouheadless',
    url: 'https://arh.antoinevastel.com/bots/areyouheadless',
    waitMs: 3_000,
    evaluate: async page => {
      return page.evaluate(() => ({
        title: document.title,
        headline: document.body.innerText.split('\n').find(line => line.includes('You are')) ?? '',
        bodySnippet: document.body.innerText.slice(0, 2000)
      }))
    }
  },
  {
    id: 'deviceandbrowserinfo',
    url: 'https://deviceandbrowserinfo.com/are_you_a_bot',
    waitMs: 4_000,
    evaluate: async page => {
      return page.evaluate(() => {
        const rawJson =
          document.getElementById('jsonResult')?.textContent?.trim() ??
          document.querySelector('pre code')?.textContent?.trim() ??
          document.querySelector('pre')?.textContent?.trim() ??
          ''

        let parsed = null
        if (rawJson) {
          try {
            parsed = JSON.parse(rawJson)
          } catch {
            parsed = null
          }
        }

        const details = parsed?.details ?? {}
        const failingSignals = Object.entries(details)
          .filter(([, value]) => value === true)
          .map(([key]) => key)

        return {
          title: document.title,
          headline:
            document.getElementById('resultsBotTest')?.innerText
              .replace(/\s+/g, ' ')
              .trim() ?? '',
          isBot: parsed?.isBot ?? null,
          details,
          failingSignals,
          rawJson,
          bodySnippet: document.body.innerText.slice(0, 3000)
        }
      })
    }
  },
  {
    id: 'pixelscan',
    url: 'https://pixelscan.net/bot-check',
    waitMs: 5_000,
    evaluate: async page => {
      return page.evaluate(() => {
        const normalizeText = (value, fallback = '') =>
          typeof value === 'string'
            ? value.replace(/\s+/g, ' ').trim()
            : fallback

        const failedText = normalizeText(
          document.querySelector('.failed-bot-check')?.textContent ?? ''
        )
        const successText = normalizeText(
          document.querySelector(
            '.success-bot-check, .successful-bot-check, [class*="success"][class*="bot-check"]'
          )?.textContent ?? ''
        )

        const summaryTabs = Array.from(
          document.querySelectorAll('.bot-check-summary__tab')
        ).map(tab => ({
          title: normalizeText(
            tab.querySelector('.summary-section__title')?.textContent ?? ''
          ),
          status: normalizeText(
            tab.querySelector('.summary-section__status')?.textContent ?? ''
          ),
          count: normalizeText(
            tab.querySelector('.summary-section__count')?.textContent ?? ''
          ),
          text: normalizeText(tab.textContent ?? '')
        }))

        const detailRows = Array.from(
          document.querySelectorAll('.bot-check-accordion__row')
        ).map(row => ({
          label: normalizeText(
            row.querySelector('.bot-check-accordion__label')?.textContent ?? ''
          ),
          status: normalizeText(
            row.querySelector('.bot-check-accordion__status')?.textContent ?? ''
          ),
          text: normalizeText(row.textContent ?? '')
        }))

        const detectedSignals = detailRows
          .filter(row => row.status === 'Detected')
          .map(row => row.label)

        const isBot =
          failedText.length > 0 ? true : successText.length > 0 ? false : null
        const headline =
          isBot === true
            ? 'Bot Behavior Detected'
            : isBot === false
              ? "You're Definitely a Human"
              : ''

        return {
          title: document.title,
          headline,
          isBot,
          failedText,
          successText,
          summaryTabs,
          detailRows,
          detectedSignals,
          bodySnippet: document.body.innerText.slice(0, 3500)
        }
      })
    }
  },
  {
    id: 'rebrowser',
    url: 'https://bot-detector.rebrowser.net/',
    waitMs: 2_000,
    isolateContext: true,
    prepare: async page => {
      try {
        await page.context().exposeFunction('exposedFn', () => null)
      } catch {}

      await page.evaluate(() => {
        try {
          window.dummyFn?.()
        } catch {}
        try {
          document.getElementById('detections-json')
        } catch {}
      })

      try {
        await callInIsolatedWorld(
          page,
          `document.getElementsByClassName('div')`
        )
      } catch {
        // If isolated-world evaluation is unavailable, keep the detector run going.
      }
    },
    evaluate: async page => {
      return page.evaluate(() => {
        const classifyRebrowserStatus = name => {
          if (name.includes('🟢')) {
            return 'green'
          }
          if (name.includes('🔴')) {
            return 'red'
          }
          if (name.includes('⚪')) {
            return 'neutral'
          }
          return 'unknown'
        }

        const rows = Array.from(document.querySelectorAll('tr'))
          .map(row =>
            Array.from(row.querySelectorAll('td,th')).map(
              cell => cell.textContent?.trim() ?? ''
            )
          )
          .filter(row => row.length >= 3)

        const tests = rows.slice(1).map(([name, timeSinceLoad, notes]) => {
          const statusKind = classifyRebrowserStatus(name)
          const statusIcon = statusKind === 'green'
            ? '🟢'
            : statusKind === 'red'
              ? '🔴'
              : statusKind === 'neutral'
                ? '⚪️'
                : '?'
          const testId = name.replace(/^[^\p{L}\p{N}_]+/u, '')
          return {
            statusKind,
            statusIcon,
            testId,
            timeSinceLoad,
            notes
          }
        })

        const red = tests.filter(test => test.statusKind === 'red')
        const green = tests.filter(test => test.statusKind === 'green')
        const neutral = tests.filter(test => test.statusKind === 'neutral')

        const keyTests = Object.fromEntries(
          [
            'runtimeEnableLeak',
            'navigatorWebdriver',
            'viewport',
            'pwInitScripts',
            'useragent'
          ].map(testId => [
            testId,
            tests.find(test => test.testId === testId) ?? null
          ])
        )

        return {
          title: document.title,
          tests,
          redCount: red.length,
          greenCount: green.length,
          neutralCount: neutral.length,
          headline: `${red.length} red / ${green.length} green / ${neutral.length} neutral`,
          keyTests,
          bodySnippet: document.body.innerText.slice(0, 3000)
        }
      })
    }
  },
  {
    id: 'creepjs',
    url: 'https://abrahamjuliot.github.io/creepjs/',
    waitMs: 7_000,
    evaluate: async page => {
      return page.evaluate(() => {
        const text = document.body.innerText
        const lines = text
          .split('\n')
          .map(line => line.trim())
          .filter(Boolean)
        return {
          title: document.title,
          headlessLine:
            lines.find(line => /^\d+(?:\.\d+)?%\s+headless:/i.test(line)) ??
            lines.find(
              line =>
                /\bheadless\b/i.test(line) && !/like headless/i.test(line)
            ) ??
            '',
          likeHeadlessLine:
            lines.find(line => /like headless/i.test(line)) ?? '',
          stealthLine:
            lines.find(line => /^\d+(?:\.\d+)?%\s+stealth:/i.test(line)) ??
            lines.find(line => /\bstealth\b/i.test(line)) ??
            '',
          userAgentLine: lines.find(line => line.startsWith('Mozilla/5.0')) ?? '',
          bodySnippet: text.slice(0, 3000)
        }
      })
    }
  }
]

const cliArgs = parseCliArgs(process.argv.slice(2))

const runContext = await createBenchmarkRunContext({
  runFamily: cliArgs.runFamily,
  routeId: cliArgs.routeId,
  profileId: cliArgs.profileId,
  networkCohortId: cliArgs.networkCohortId,
  seed: cliArgs.seed,
  scenarioKey: cliArgs.scenarioKey
})

recordTimelineEvent(runContext.timeline, 'run.started', {
  runId: runContext.metadata.runId
})

const headlessModes = parseBooleanMatrix(
  process.env.DETECTOR_HEADLESS,
  [true]
)
const channels = parseList(process.env.DETECTOR_CHANNEL, ['default'])
const persistentModes = parseBooleanMatrix(
  process.env.DETECTOR_PERSISTENT,
  [false]
)

const scenarios = [
  {
    id: 'vanilla',
    stealthEnabled: false
  },
  {
    id: 'stealth',
    stealthEnabled: true
  }
]

const scenarioFilter = cliArgs.scenarioKey ?? null
const routeMode = cliArgs.routeMode ?? 'canonical'
const checkpointMode = cliArgs.checkpointMode ?? 'detector'
const waitJitterMs = parseNonNegativeInteger(cliArgs.waitJitterMs, 0)
const explicitDetectorOrder =
  typeof cliArgs.detectorOrder === 'string' && cliArgs.detectorOrder.trim().length > 0
    ? parseList(cliArgs.detectorOrder, [])
    : null

if (checkpointMode !== 'none' && checkpointMode !== 'detector') {
  throw new Error(
    `Unsupported checkpoint mode "${checkpointMode}". Use "none" or "detector".`
  )
}

const report = {
  generatedAt: runContext.metadata.generatedAt,
  outputDir: runContext.runDir,
  ...runContext.metadata,
  environment: runContext.environment,
  timeline: runContext.timeline,
  matrix: {
    headlessModes,
    channels,
    persistentModes
  },
  scenarios: []
}

for (const headless of headlessModes) {
  for (const channelName of channels) {
    for (const usePersistentContext of persistentModes) {
      for (const scenario of scenarios) {
        const scenarioKey = buildScenarioKey({
          id: scenario.id,
          headless,
          channel: channelName,
          usePersistentContext
        })

        if (scenarioFilter && scenarioKey !== scenarioFilter) {
          continue
        }

        const scenarioTimeline = []
        const launcher = scenario.stealthEnabled
          ? stealth(chromium)
          : chromium
        const detectorPlan = buildSeededExecutionPlan(detectors, {
          routeMode,
          seed: cliArgs.seed,
          waitJitterMs,
          detectorOrder: explicitDetectorOrder
        })

        const launchOptions = {
          headless,
          ...(channelName !== 'default' ? { channel: channelName } : {})
        }

        const scenarioResult = {
          id: scenario.id,
          key: scenarioKey,
          headless,
          channel: channelName,
          usePersistentContext,
          launchOptions,
          detectors: [],
          normalizedMetrics: [],
          detectorScores: [],
          totalScore: 0,
          firstSuspicion: null,
          routeMode,
          checkpointMode,
          routePlan: detectorPlan.map(detector => ({
            detectorId: detector.id,
            url: detector.url,
            routeIndex: detector.routeIndex,
            canonicalIndex: detector.canonicalIndex,
            baseWaitMs: detector.baseWaitMs,
            waitJitterMs: detector.waitJitterMs,
            waitMs: detector.waitMs,
            planSeed: detector.planSeed
          })),
          checkpoints: [],
          timeline: scenarioTimeline
        }

        let browser
        let context
        let userDataDir

        try {
          recordScenarioEvent(runContext.timeline, scenarioTimeline, 'launch.started', {
            scenarioKey
          })

          if (usePersistentContext) {
            userDataDir = await fs.mkdtemp(
              path.join(os.tmpdir(), `pw-${scenario.id}-`)
            )
            context = await launcher.launchPersistentContext(
              userDataDir,
              launchOptions
            )
          } else {
            browser = await launcher.launch(launchOptions)
            context = await browser.newContext()
          }

          runContext.environment.browserVersion =
            browser?.version() ?? context.browser()?.version() ?? 'unknown'
          recordScenarioEvent(runContext.timeline, scenarioTimeline, 'browser.launched', {
            scenarioKey,
            browserVersion: runContext.environment.browserVersion
          })
          recordScenarioEvent(
            runContext.timeline,
            scenarioTimeline,
            'context.created',
            {
              scenarioKey
            }
          )
          recordScenarioEvent(runContext.timeline, scenarioTimeline, 'route.planned', {
            scenarioKey,
            routeMode,
            checkpointMode,
            explicitDetectorOrder,
            detectorOrder: scenarioResult.routePlan.map(
              detector => detector.detectorId
            )
          })

          for (const detector of detectorPlan) {
            let detectorContext = context
            let isolatedContext = null
            if (detector.isolateContext) {
              const detectorBrowser = browser ?? context.browser()
              if (detectorBrowser) {
                isolatedContext = await detectorBrowser.newContext()
                detectorContext = isolatedContext
              }
            }

            const page = detector.isolateContext
              ? await detectorContext.newPage()
              : context.pages()[0] ?? (await context.newPage())
            const detectorDir = path.join(runContext.runDir, scenarioKey, detector.id)
            await fs.mkdir(detectorDir, { recursive: true })
            const detectorStartedAt = Date.now()

            recordScenarioEvent(runContext.timeline, scenarioTimeline, 'page.opened', {
              scenarioKey,
              detectorId: detector.id,
              routeIndex: detector.routeIndex
            })

            let result
            try {
              recordScenarioEvent(
                runContext.timeline,
                scenarioTimeline,
                'detector.navigation.started',
                {
                  scenarioKey,
                  detectorId: detector.id,
                  routeIndex: detector.routeIndex,
                  isolatedContext: Boolean(isolatedContext),
                  url: detector.url
                }
              )

              await page.goto(detector.url, {
                waitUntil: 'domcontentloaded',
                timeout: 60_000
              })
              await page.waitForTimeout(detector.waitMs)
              await detector.prepare?.(page)
              await page.waitForTimeout(250)

              recordScenarioEvent(
                runContext.timeline,
                scenarioTimeline,
                'detector.navigation.finished',
                {
                  scenarioKey,
                  detectorId: detector.id,
                  routeIndex: detector.routeIndex,
                  isolatedContext: Boolean(isolatedContext),
                  effectiveWaitMs: detector.waitMs
                }
              )

              const screenshotPath = path.join(detectorDir, 'page.png')
              await page.screenshot({ path: screenshotPath, fullPage: true })
              recordScenarioEvent(
                runContext.timeline,
                scenarioTimeline,
                'detector.screenshot.saved',
                {
                  scenarioKey,
                  detectorId: detector.id,
                  routeIndex: detector.routeIndex,
                  isolatedContext: Boolean(isolatedContext),
                  screenshotPath
                }
              )

              const payload = await detector.evaluate(page)
              result = {
                id: detector.id,
                url: detector.url,
                ok: true,
                routeIndex: detector.routeIndex,
                canonicalIndex: detector.canonicalIndex,
                baseWaitMs: detector.baseWaitMs,
                waitJitterMs: detector.waitJitterMs,
                waitMs: detector.waitMs,
                screenshotPath,
                rawPayloadPath: path.join(detectorDir, 'raw.json'),
                ...payload
              }
            } catch (error) {
              result = {
                id: detector.id,
                url: detector.url,
                ok: false,
                routeIndex: detector.routeIndex,
                canonicalIndex: detector.canonicalIndex,
                baseWaitMs: detector.baseWaitMs,
                waitJitterMs: detector.waitJitterMs,
                waitMs: detector.waitMs,
                rawPayloadPath: path.join(detectorDir, 'raw.json'),
                error: String(error)
              }
            }

            result.elapsedMs = Date.now() - detectorStartedAt

            await writeJsonFile(result.rawPayloadPath, result)
            recordScenarioEvent(
              runContext.timeline,
              scenarioTimeline,
              'detector.evaluation.finished',
              {
                scenarioKey,
                detectorId: detector.id,
                routeIndex: detector.routeIndex,
                isolatedContext: Boolean(isolatedContext),
                elapsedMs: result.elapsedMs,
                ok: result.ok
              }
            )

            scenarioResult.detectors.push(result)

            if (checkpointMode === 'detector') {
              const completedDetectorIds = scenarioResult.detectors
                .slice()
                .sort((left, right) => left.routeIndex - right.routeIndex)
                .map(entry => entry.id)
              const checkpointAnalysis = normalizeDetectorResults(
                scenarioResult.detectors,
                {
                  detectorOrder: completedDetectorIds,
                  includeMissing: false
                }
              )
              const checkpoint = {
                id: `checkpoint-${String(detector.routeIndex + 1).padStart(2, '0')}-${detector.id}`,
                detectorId: detector.id,
                routeIndex: detector.routeIndex,
                completedDetectors: completedDetectorIds,
                totalScore: checkpointAnalysis.totalScore,
                firstSuspicion: checkpointAnalysis.firstSuspicion,
                detectorScores: checkpointAnalysis.detectorScores,
                normalizedMetrics: checkpointAnalysis.normalizedMetrics
              }
              scenarioResult.checkpoints.push(checkpoint)
              recordScenarioEvent(
                runContext.timeline,
                scenarioTimeline,
                'checkpoint.recorded',
                {
                  scenarioKey,
                  detectorId: detector.id,
                  routeIndex: detector.routeIndex,
                  checkpointId: checkpoint.id,
                  totalScore: checkpoint.totalScore
                }
              )
            }

            await page.close().catch(() => {})
            await isolatedContext?.close().catch(() => {})
          }
        } finally {
          await context?.close().catch(() => {})
          await browser?.close().catch(() => {})
          if (userDataDir) {
            await fs
              .rm(userDataDir, { recursive: true, force: true })
              .catch(() => {})
          }
        }

        const analysis = normalizeDetectorResults(scenarioResult.detectors)
        scenarioResult.normalizedMetrics = analysis.normalizedMetrics
        scenarioResult.detectorScores = analysis.detectorScores
        scenarioResult.totalScore = analysis.totalScore
        scenarioResult.firstSuspicion = analysis.firstSuspicion

        recordScenarioEvent(runContext.timeline, scenarioTimeline, 'scenario.finished', {
          scenarioKey,
          totalScore: scenarioResult.totalScore
        })

        report.scenarios.push(scenarioResult)
        await writeScenarioArtifacts(runContext.runDir, scenarioResult)
      }
    }
  }
}

if (scenarioFilter && report.scenarios.length === 0) {
  throw new Error(`Scenario key "${scenarioFilter}" did not match any configured scenario.`)
}

const environmentPath = await writeEnvironmentSnapshot(
  runContext.runDir,
  runContext.environment
)
const reportPath = path.join(runContext.runDir, 'report.json')
const summaryPath = path.join(runContext.runDir, 'summary.md')

recordTimelineEvent(runContext.timeline, 'run.finished', {
  runId: runContext.metadata.runId,
  scenarioCount: report.scenarios.length
})

await writeJsonFile(reportPath, report)
await writeTextFile(summaryPath, renderRunSummary(report))

console.log(`Detector report written to ${reportPath}`)
console.log(`Environment snapshot written to ${environmentPath}`)
console.log(`Run summary written to ${summaryPath}`)
for (const scenario of report.scenarios) {
  console.log(`\n[${scenario.key}]`)
  console.log(`- total score: ${scenario.totalScore}`)
  console.log(
    `- first suspicion: ${
      scenario.firstSuspicion
        ? `${scenario.firstSuspicion.detectorId}.${scenario.firstSuspicion.metricId}`
        : 'none'
    }`
  )
  for (const detector of scenario.detectors) {
    console.log(`- ${detector.id}: ${detector.ok ? 'ok' : detector.error}`)
    if (detector.ok && detector.headline) {
      console.log(`  ${detector.headline}`)
    }
    if (detector.ok && detector.headlessLine) {
      console.log(`  ${detector.headlessLine}`)
    }
    if (detector.ok && detector.likeHeadlessLine) {
      console.log(`  ${detector.likeHeadlessLine}`)
    }
  }
}

function recordScenarioEvent(runTimeline, scenarioTimeline, type, details) {
  const event = recordTimelineEvent(runTimeline, type, details)
  scenarioTimeline.push(event)
}

function parseList(value, fallback) {
  if (!value) {
    return fallback
  }
  return value
    .split(',')
    .map(entry => entry.trim())
    .filter(Boolean)
}

function parseBooleanMatrix(value, fallback) {
  if (!value) {
    return fallback
  }
  return value
    .split(',')
    .map(entry => entry.trim().toLowerCase())
    .filter(Boolean)
    .map(entry => entry === 'true')
}

function buildScenarioKey({ id, headless, channel, usePersistentContext }) {
  return [
    id,
    headless ? 'headless' : 'headed',
    channel,
    usePersistentContext ? 'persistent' : 'context'
  ].join('__')
}

function parseNonNegativeInteger(value, fallback) {
  if (value === undefined || value === null || value === '') {
    return fallback
  }

  const parsed = Number.parseInt(String(value), 10)
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`Expected a non-negative integer, received "${value}".`)
  }

  return parsed
}

async function callInIsolatedWorld(page, expression) {
  const session = await page.context().newCDPSession(page)

  try {
    const frameTree = await session.send('Page.getFrameTree')
    const frameId = frameTree?.frameTree?.frame?.id
    if (!frameId) {
      throw new Error('Missing main-frame id for isolated-world execution.')
    }

    const { executionContextId } = await session.send('Page.createIsolatedWorld', {
      frameId,
      worldName: 'playwright-stealth-detector-world',
      grantUniveralAccess: false
    })

    await session.send('Runtime.evaluate', {
      expression,
      contextId: executionContextId,
      returnByValue: false,
      awaitPromise: true
    })
  } finally {
    await session.detach().catch(() => {})
  }
}
