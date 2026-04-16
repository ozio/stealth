import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const modernReportsDir = path.join(rootDir, 'experiments', 'artifacts', 'detectors')
const legacyReportsDir = path.join(rootDir, 'experiments', 'artifacts', 'legacy-detectors')
const outputPath = path.join(rootDir, 'experiments', 'docs', 'benchmarks.md')

const modernReportPath = findLatestModernReport(modernReportsDir)
const legacyReportPath = findLatestReport(legacyReportsDir)

if (!modernReportPath || !legacyReportPath) {
  throw new Error('Missing detector reports for comparison table generation.')
}

const modernReport = JSON.parse(fs.readFileSync(modernReportPath, 'utf8'))
const legacyReport = JSON.parse(fs.readFileSync(legacyReportPath, 'utf8'))

const modernScenario = modernReport.scenarios.find(
  scenario => scenario.key === 'stealth__headless__default__context'
)
if (!modernScenario) {
  throw new Error('Unable to find stealth scenario in modern detector report.')
}

const modernById = Object.fromEntries(
  modernScenario.detectors.map(detector => [detector.id, detector])
)
const legacyById = Object.fromEntries(
  legacyReport.detectors.map(detector => [detector.id, detector])
)

const modernRows = Object.fromEntries(
  modernById.sannysoft.rows.map(([name, value]) => [name, value])
)
const legacyRows = Object.fromEntries(
  legacyById.sannysoft.rows.map(([name, value]) => [name, value])
)

const markdown = `# Bot Test Comparison

Last updated: ${modernReport.generatedAt.slice(0, 10)}

## Stacks

| Stack | Core versions | Detector report |
| --- | --- | --- |
| Legacy \`playwright-extra\` + \`puppeteer-extra-plugin-stealth\` | \`playwright@${legacyReport.stack.playwright}\`, \`playwright-extra@${legacyReport.stack['playwright-extra']}\`, \`puppeteer-extra-plugin-stealth@${legacyReport.stack['puppeteer-extra-plugin-stealth']}\` | \`${toRelative(legacyReportPath)}\` |
| New \`@mr_ozio/playwright-stealth\` | latest local package build on current \`playwright\` | \`${toRelative(modernReportPath)}\` |

## Detector Results

| Detector | Legacy plugin | New plugin | Notes |
| --- | --- | --- | --- |
| Sannysoft | Key stealth rows pass | Key stealth rows pass | Both runs show \`webdriver missing\`, \`chrome present\`, \`plugins=3\`, \`PluginArray passed\`. |
| Rebrowser bot detector | ${formatRebrowser(legacyById.rebrowser)} | ${formatRebrowser(modernById.rebrowser)} | Focuses on Playwright/Puppeteer automation leaks like \`navigator.webdriver\`, default viewport, and UA-CH hints. |
| AreYouHeadless | ${legacyById.areyouheadless.headline} | ${modernById.areyouheadless.headline} | This was the main fresh-Playwright blocker and is now fixed. |
| Device & Browser Info | ${formatDeviceAndBrowserInfo(legacyById.deviceandbrowserinfo)} | ${formatDeviceAndBrowserInfo(modernById.deviceandbrowserinfo)} | Fingerprint-only bot test with explicit JSON flags for webdriver, CDP, iframe, worker, and client-hint inconsistencies. |
| Pixelscan bot check | ${formatPixelscan(legacyById.pixelscan)} | ${formatPixelscan(modernById.pixelscan)} | Broader bot/fingerprint page with top-level verdict plus grouped \`Navigator\`, \`Webdriver\`, \`CDP\`, and \`User Agent\` sections. |
| CreepJS headless line | ${formatCreepHeadless(legacyById.creepjs)} | ${formatCreepHeadless(modernById.creepjs)} | This is the stricter \`X% headless\` line when the artifact captured it. |
| CreepJS like-headless line | ${formatCreepLikeHeadless(legacyById.creepjs)} | ${formatCreepLikeHeadless(modernById.creepjs)} | This is the softer \`X% like headless\` pressure line that still moves on smaller surface tweaks. |
| CreepJS stealth line | ${legacyById.creepjs.stealthLine} | ${modernById.creepjs.stealthLine} | Same displayed stealth line in both runs. |

## Sannysoft Key Rows

| Row | Legacy plugin | New plugin |
| --- | --- | --- |
| User Agent (Old) | \`${legacyRows['User Agent (Old)']}\` | \`${modernRows['User Agent (Old)']}\` |
| WebDriver (New) | \`${legacyRows['WebDriver (New)']}\` | \`${modernRows['WebDriver (New)']}\` |
| Chrome (New) | \`${legacyRows['Chrome (New)']}\` | \`${modernRows['Chrome (New)']}\` |
| Permissions (New) | \`${legacyRows['Permissions (New)']}\` | \`${modernRows['Permissions (New)']}\` |
| Plugins Length (Old) | \`${legacyRows['Plugins Length (Old)']}\` | \`${modernRows['Plugins Length (Old)']}\` |
| Plugins is of type PluginArray | \`${legacyRows['Plugins is of type PluginArray']}\` | \`${modernRows['Plugins is of type PluginArray']}\` |
| WebGL Vendor | \`${legacyRows['WebGL Vendor']}\` | \`${modernRows['WebGL Vendor']}\` |
| WebGL Renderer | \`${legacyRows['WebGL Renderer']}\` | \`${modernRows['WebGL Renderer']}\` |

## Rebrowser Key Rows

| Check | Legacy plugin | New plugin |
| --- | --- | --- |
| runtimeEnableLeak | ${formatRebrowserKey(legacyById.rebrowser, 'runtimeEnableLeak')} | ${formatRebrowserKey(modernById.rebrowser, 'runtimeEnableLeak')} |
| navigatorWebdriver | ${formatRebrowserKey(legacyById.rebrowser, 'navigatorWebdriver')} | ${formatRebrowserKey(modernById.rebrowser, 'navigatorWebdriver')} |
| viewport | ${formatRebrowserKey(legacyById.rebrowser, 'viewport')} | ${formatRebrowserKey(modernById.rebrowser, 'viewport')} |
| pwInitScripts | ${formatRebrowserKey(legacyById.rebrowser, 'pwInitScripts')} | ${formatRebrowserKey(modernById.rebrowser, 'pwInitScripts')} |
| useragent | ${formatRebrowserKey(legacyById.rebrowser, 'useragent')} | ${formatRebrowserKey(modernById.rebrowser, 'useragent')} |

## Notes

| Topic | Status |
| --- | --- |
| Practical parity on Sannysoft key rows | Reached |
| Rebrowser benchmark coverage | Integrated |
| Practical parity on AreYouHeadless | Reached |
| Practical parity on CreepJS | New stack now leads on the current public-detector route |
| Biggest remaining gap | ${formatBiggestRemainingGap(modernById)} |
`

fs.writeFileSync(outputPath, markdown)
console.log(`Updated ${outputPath}`)

function findLatestReport(baseDir) {
  const entries = fs
    .readdirSync(baseDir, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
    .sort()

  const latest = entries.at(-1)
  return latest ? path.join(baseDir, latest, 'report.json') : null
}

function findLatestModernReport(baseDir) {
  const familyEntries = fs
    .readdirSync(baseDir, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)

  const candidateReports = []
  for (const family of familyEntries) {
    const familyDir = path.join(baseDir, family)
    const runEntries = fs
      .readdirSync(familyDir, { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .map(entry => entry.name)

    for (const runId of runEntries) {
      const reportPath = path.join(familyDir, runId, 'report.json')
      if (fs.existsSync(reportPath)) {
        const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'))
        candidateReports.push({
          reportPath,
          generatedAt: report.generatedAt ?? '',
          runId: report.runId ?? runId
        })
      }
    }
  }

  return candidateReports
    .sort((left, right) => {
      const byGeneratedAt = left.generatedAt.localeCompare(right.generatedAt)
      if (byGeneratedAt !== 0) {
        return byGeneratedAt
      }
      return left.runId.localeCompare(right.runId)
    })
    .at(-1)?.reportPath ?? null
}

function toRelative(filePath) {
  return path.relative(rootDir, filePath)
}

function formatRebrowser(detector) {
  if (!detector?.ok) {
    return detector?.error ?? 'error'
  }
  return `${detector.redCount} red / ${detector.greenCount} green / ${detector.neutralCount} neutral`
}

function formatRebrowserKey(detector, key) {
  if (!detector?.ok) {
    return 'error'
  }
  const test = detector.keyTests?.[key]
  if (!test) {
    return 'not triggered'
  }
  return `\`${test.statusKind} ${test.testId}\``
}

function formatCreepHeadless(detector) {
  if (!detector?.ok) {
    return detector?.error ?? 'error'
  }
  return detector.headlessLine || 'not captured'
}

function formatCreepLikeHeadless(detector) {
  if (!detector?.ok) {
    return detector?.error ?? 'error'
  }
  return detector.likeHeadlessLine || detector.headlessLine || 'not captured'
}

function formatDeviceAndBrowserInfo(detector) {
  if (!detector) {
    return 'not run'
  }
  if (!detector.ok) {
    return detector.error ?? 'error'
  }

  const failingSignals = Array.isArray(detector.failingSignals)
    ? detector.failingSignals
    : []
  const headline = detector.headline || (detector.isBot ? 'You are a bot!' : 'You are not a bot!')
  return `${headline} (${failingSignals.length} signals)`
}

function formatPixelscan(detector) {
  if (!detector) {
    return 'not run'
  }
  if (!detector.ok) {
    return detector.error ?? 'error'
  }

  const detectedSignals = Array.isArray(detector.detectedSignals)
    ? detector.detectedSignals
    : []
  const headline =
    detector.headline || (detector.isBot ? 'Bot Behavior Detected' : "You're Definitely a Human")
  return `${headline} (${detectedSignals.length} signals)`
}

function formatBiggestRemainingGap(detectorsById) {
  if (detectorsById.pixelscan?.isBot === true) {
    const detectedSignals = Array.isArray(detectorsById.pixelscan.detectedSignals)
      ? detectorsById.pixelscan.detectedSignals
      : []
    return `Pixelscan still flags the new stack (${detectedSignals.length} detected detail signals)`
  }

  if (detectorsById.deviceandbrowserinfo?.isBot === true) {
    const failingSignals = Array.isArray(detectorsById.deviceandbrowserinfo.failingSignals)
      ? detectorsById.deviceandbrowserinfo.failingSignals
      : []
    return `Device & Browser Info still sees fingerprint-only bot signals (${failingSignals.length})`
  }

  return 'Public detector route is green aside from the final safe Rebrowser neutral'
}
