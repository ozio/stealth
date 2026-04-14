import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { chromium } from 'playwright-extra'
import stealth from 'puppeteer-extra-plugin-stealth'

chromium.use(stealth())

const detectors = [
  {
    id: 'sannysoft',
    url: 'https://bot.sannysoft.com',
    waitMs: 4_000,
    evaluate: async page =>
      page.evaluate(() => {
        const rows = Array.from(document.querySelectorAll('tr'))
          .map(row =>
            Array.from(row.querySelectorAll('td,th')).map(
              cell => cell.textContent?.trim() ?? ''
            )
          )
          .filter(row => row.length >= 2)
          .slice(0, 40)

        return {
          title: document.title,
          rows,
          bodySnippet: document.body.innerText.slice(0, 2500)
        }
      })
  },
  {
    id: 'areyouheadless',
    url: 'https://arh.antoinevastel.com/bots/areyouheadless',
    waitMs: 3_000,
    evaluate: async page =>
      page.evaluate(() => ({
        title: document.title,
        headline:
          document.body.innerText
            .split('\n')
            .find(line => line.includes('You are')) ?? '',
        bodySnippet: document.body.innerText.slice(0, 2000)
      }))
  },
  {
    id: 'rebrowser',
    url: 'https://bot-detector.rebrowser.net/',
    waitMs: 2_000,
    prepare: async page =>
      page.evaluate(() => {
        try {
          window.dummyFn?.()
        } catch {}
        try {
          document.getElementById('detections-json')
        } catch {}
        try {
          document.getElementsByClassName('div')
        } catch {}
      }),
    evaluate: async page =>
      page.evaluate(() => {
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
  },
  {
    id: 'creepjs',
    url: 'https://abrahamjuliot.github.io/creepjs/',
    waitMs: 7_000,
    evaluate: async page =>
      page.evaluate(() => {
        const text = document.body.innerText
        const lines = text.split('\n')
        return {
          title: document.title,
          headlessLine: lines.find(line => line.includes('headless')) ?? '',
          stealthLine: lines.find(line => line.includes('stealth')) ?? '',
          userAgentLine:
            lines.find(line => line.startsWith('Mozilla/5.0')) ?? '',
          bodySnippet: text.slice(0, 3000)
        }
      })
  }
]

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const projectRoot = path.resolve(scriptDir, '../..')
const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
const outputDir = path.join(projectRoot, 'artifacts', 'legacy-detectors', timestamp)
await fs.mkdir(outputDir, { recursive: true })

const browser = await chromium.launch({ headless: true })
const context = await browser.newContext()

const report = {
  generatedAt: new Date().toISOString(),
  stack: {
    playwright: '1.49.1',
    'playwright-extra': '4.3.6',
    'puppeteer-extra-plugin-stealth': '2.11.2'
  },
  outputDir,
  detectors: []
}

try {
  for (const detector of detectors) {
    const page = await context.newPage()
    const detectorDir = path.join(outputDir, detector.id)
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

    report.detectors.push(result)
    await page.close().catch(() => {})
  }
} finally {
  await context.close().catch(() => {})
  await browser.close().catch(() => {})
}

const reportPath = path.join(outputDir, 'report.json')
await fs.writeFile(reportPath, JSON.stringify(report, null, 2))

console.log(`Legacy detector report written to ${reportPath}`)
for (const detector of report.detectors) {
  console.log(`- ${detector.id}: ${detector.ok ? 'ok' : detector.error}`)
  if (detector.ok && detector.headline) {
    console.log(`  ${detector.headline}`)
  }
  if (detector.ok && detector.headlessLine) {
    console.log(`  ${detector.headlessLine}`)
  }
}
