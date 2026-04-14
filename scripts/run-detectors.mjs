import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { chromium } from 'playwright'

import { addExtra, stealth } from '../dist/index.js'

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
    id: 'rebrowser',
    url: 'https://bot-detector.rebrowser.net/',
    waitMs: 2_000,
    prepare: async page => {
      await page.evaluate(() => {
        try {
          window.dummyFn?.()
        } catch {}
        try {
          document.getElementById('detections-json')
        } catch {}
        try {
          document.getElementsByClassName('div')
        } catch {}
      })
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
        const lines = text.split('\n')
        return {
          title: document.title,
          headlessLine: lines.find(line => line.includes('headless')) ?? '',
          stealthLine: lines.find(line => line.includes('stealth')) ?? '',
          userAgentLine: lines.find(line => line.startsWith('Mozilla/5.0')) ?? '',
          bodySnippet: text.slice(0, 3000)
        }
      })
    }
  }
]

const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
const outputDir = path.join(process.cwd(), 'artifacts', 'detectors', timestamp)
await fs.mkdir(outputDir, { recursive: true })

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

const report = {
  generatedAt: new Date().toISOString(),
  outputDir,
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

        const scenarioDir = path.join(outputDir, scenarioKey)
        await fs.mkdir(scenarioDir, { recursive: true })

        const launcher = scenario.stealthEnabled
          ? addExtra(chromium).use(stealth())
          : chromium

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
          detectors: []
        }

        let browser
        let context
        let userDataDir

        try {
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

          for (const detector of detectors) {
            const page = context.pages()[0] ?? (await context.newPage())
            const detectorDir = path.join(scenarioDir, detector.id)
            await fs.mkdir(detectorDir, { recursive: true })

            let result
            try {
              await page.goto(detector.url, {
                waitUntil: 'domcontentloaded',
                timeout: 60_000
              })
              await page.waitForTimeout(detector.waitMs)
              await detector.prepare?.(page)
              await page.waitForTimeout(250)
              const screenshotPath = path.join(detectorDir, 'page.png')
              await page.screenshot({ path: screenshotPath, fullPage: true })
              result = {
                id: detector.id,
                url: detector.url,
                ok: true,
                screenshotPath,
                ...(await detector.evaluate(page))
              }
            } catch (error) {
              result = {
                id: detector.id,
                url: detector.url,
                ok: false,
                error: String(error)
              }
            }

            scenarioResult.detectors.push(result)
            await page.close().catch(() => {})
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

        report.scenarios.push(scenarioResult)
      }
    }
  }
}

const reportPath = path.join(outputDir, 'report.json')
await fs.writeFile(reportPath, JSON.stringify(report, null, 2))

console.log(`Detector report written to ${reportPath}`)
for (const scenario of report.scenarios) {
  console.log(`\n[${scenario.key}]`)
  for (const detector of scenario.detectors) {
    console.log(`- ${detector.id}: ${detector.ok ? 'ok' : detector.error}`)
    if (detector.ok && detector.headline) {
      console.log(`  ${detector.headline}`)
    }
    if (detector.ok && detector.headlessLine) {
      console.log(`  ${detector.headlessLine}`)
    }
  }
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
