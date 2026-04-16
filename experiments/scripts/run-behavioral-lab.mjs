import fs from 'node:fs/promises'
import http from 'node:http'
import path from 'node:path'

import { chromium } from 'playwright'

import { stealth } from '../../dist/index.js'
import {
  createBenchmarkRunContext,
  parseCliArgs,
  projectRoot,
  recordTimelineEvent,
  writeEnvironmentSnapshot,
  writeJsonFile,
  writeScenarioArtifacts,
  writeTextFile
} from './benchmark-harness.mjs'

export const behavioralArtifactsRoot = path.join(
  projectRoot,
  'artifacts',
  'behavioral-lab'
)

export function createBehavioralActionPlan() {
  return [
    {
      id: 'navigate',
      label: 'Load behavioral lab page'
    },
    {
      id: 'hover-cta',
      label: 'Hover the primary CTA'
    },
    {
      id: 'click-storage',
      label: 'Write local and session storage'
    },
    {
      id: 'type-notes',
      label: 'Type into the notes field'
    },
    {
      id: 'scroll-feed',
      label: 'Scroll down the feed'
    },
    {
      id: 'spawn-worker',
      label: 'Spawn a dedicated worker probe'
    },
    {
      id: 'spawn-shared-worker',
      label: 'Spawn a shared worker probe'
    },
    {
      id: 'inject-iframe',
      label: 'Inject a same-origin iframe probe'
    },
    {
      id: 'inject-cross-origin-iframe',
      label: 'Inject a cross-origin iframe probe'
    },
    {
      id: 'open-popup',
      label: 'Open a popup probe'
    }
  ]
}

export function buildBehavioralCheckpointMetrics(snapshot) {
  const fingerprint = snapshot?.fingerprint ?? {}
  const windowState = fingerprint.window ?? {}
  const workerSnapshot = snapshot?.pageState?.workerSnapshot ?? null
  const sharedWorkerSnapshot = snapshot?.pageState?.sharedWorkerSnapshot ?? null
  const iframeSnapshot = snapshot?.pageState?.iframeSnapshot ?? null
  const crossOriginFrameSnapshot =
    snapshot?.pageState?.crossOriginFrameSnapshot ?? null
  const popupSnapshot = snapshot?.pageState?.popupSnapshot ?? null

  return [
    buildMetric(
      'webdriverFalse',
      'navigator.webdriver is false',
      'fingerprint',
      fingerprint.webdriver,
      fingerprint.webdriver !== true
    ),
    buildMetric(
      'headlessUaHidden',
      'HeadlessChrome removed from UA',
      'fingerprint',
      fingerprint.userAgent ?? '',
      !fingerprint.hasHeadlessChrome
    ),
    buildMetric(
      'languagesPresent',
      'navigator.languages is populated',
      'fingerprint',
      fingerprint.languages ?? [],
      Array.isArray(fingerprint.languages) && fingerprint.languages.length > 0
    ),
    buildMetric(
      'pluginsPresent',
      'navigator.plugins is populated',
      'fingerprint',
      fingerprint.pluginsLength ?? 0,
      Number(fingerprint.pluginsLength ?? 0) > 0
    ),
    buildMetric(
      'pdfViewerEnabled',
      'navigator.pdfViewerEnabled looks headed',
      'fingerprint',
      fingerprint.pdfViewerEnabled ?? null,
      fingerprint.pdfViewerEnabled === true
    ),
    buildMetric(
      'outerDimensionsPresent',
      'window.outer dimensions are present',
      'fingerprint',
      {
        outerWidth: windowState.outerWidth,
        outerHeight: windowState.outerHeight
      },
      Number(windowState.outerWidth ?? 0) > 0 &&
        Number(windowState.outerHeight ?? 0) > 0
    ),
    ...buildContextSnapshotMetrics({
      prefix: 'worker',
      label: 'Worker',
      group: 'worker',
      snapshot: workerSnapshot
    }),
    ...buildContextSnapshotMetrics({
      prefix: 'sharedWorker',
      label: 'Shared worker',
      group: 'shared-worker',
      snapshot: sharedWorkerSnapshot
    }),
    ...buildContextSnapshotMetrics({
      prefix: 'iframe',
      label: 'Same-origin iframe',
      group: 'iframe',
      snapshot: iframeSnapshot
    }),
    ...buildContextSnapshotMetrics({
      prefix: 'crossOriginFrame',
      label: 'Cross-origin iframe',
      group: 'cross-origin-iframe',
      snapshot: crossOriginFrameSnapshot
    }),
    ...buildContextSnapshotMetrics({
      prefix: 'popup',
      label: 'Popup',
      group: 'popup',
      snapshot: popupSnapshot
    })
  ]
}

export function summarizeBehavioralCheckpoints(checkpoints) {
  const ranked = checkpoints.map((checkpoint, index) => {
    const failures = checkpoint.metrics
      .filter(metric => metric.status === 'fail')
      .map(metric => metric.metricId)
    const previousFailures =
      index > 0
        ? checkpoints[index - 1].metrics
            .filter(metric => metric.status === 'fail')
            .map(metric => metric.metricId)
        : []
    const newFailures = failures.filter(
      metricId => !previousFailures.includes(metricId)
    )

    return {
      actionId: checkpoint.actionId,
      label: checkpoint.label,
      score: checkpoint.score,
      firstFailure: failures[0] ?? 'none',
      failures,
      newFailures
    }
  })

  const firstRegression =
    ranked.find(
      (checkpoint, index) =>
        index > 0 && checkpoint.score < ranked[index - 1].score
    ) ?? null

  return {
    checkpointCount: ranked.length,
    bestScore: Math.max(...ranked.map(entry => entry.score)),
    worstScore: Math.min(...ranked.map(entry => entry.score)),
    finalScore: ranked.at(-1)?.score ?? 0,
    firstRegression,
    checkpoints: ranked
  }
}

export function renderBehavioralSummary(report) {
  const scenario = report.scenario
  const lines = [
    '# Behavioral Lab Summary',
    '',
    `- Run ID: \`${report.runId}\``,
    `- Run family: \`${report.runFamily}\``,
    `- Route ID: \`${report.routeId}\``,
    `- Scenario key: \`${scenario.key}\``,
    `- Final score: \`${scenario.summary.finalScore.toFixed(2)}\``,
    `- Best score: \`${scenario.summary.bestScore.toFixed(2)}\``,
    `- Worst score: \`${scenario.summary.worstScore.toFixed(2)}\``,
    `- First regression: \`${scenario.summary.firstRegression?.actionId ?? 'none'}\``,
    ''
  ]

  lines.push('| Action | Score | First failure | New failures |')
  lines.push('| --- | --- | --- | --- |')

  for (const checkpoint of scenario.summary.checkpoints) {
    lines.push(
      `| ${checkpoint.actionId} | ${checkpoint.score.toFixed(2)} | ${checkpoint.firstFailure} | ${checkpoint.newFailures.length > 0 ? checkpoint.newFailures.join(', ') : 'none'} |`
    )
  }

  lines.push('')
  return `${lines.join('\n')}\n`
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main()
}

async function main() {
  const cliArgs = parseCliArgs(process.argv.slice(2))
  const runContext = await createBenchmarkRunContext({
    artifactsRoot: behavioralArtifactsRoot,
    runFamily: cliArgs.runFamily,
    routeId: cliArgs.routeId ?? 'behavioral-lab-v1',
    profileId: cliArgs.profileId ?? 'ephemeral',
    networkCohortId: cliArgs.networkCohortId ?? 'local-default',
    scenarioKey: cliArgs.scenarioKey ?? 'stealth__headless__behavioral_lab'
  })
  const actionPlan = createBehavioralActionPlan()
  const scenarioTimeline = []
  const checkpoints = []
  const server = await startBehavioralLabServer()

  recordTimelineEvent(runContext.timeline, 'run.started', {
    runId: runContext.metadata.runId
  })

  const browser = await stealth(chromium).launch({ headless: true })
  const context = await browser.newContext()
  const page = await context.newPage()

  try {
    runContext.environment.browserVersion = browser.version()
    recordScenarioEvent(runContext.timeline, scenarioTimeline, 'browser.launched', {
      browserVersion: runContext.environment.browserVersion
    })

    for (const [index, action] of actionPlan.entries()) {
      const startedAt = Date.now()
      recordScenarioEvent(
        runContext.timeline,
        scenarioTimeline,
        'behavior.action.started',
        {
          actionId: action.id,
          stepIndex: index
        }
      )

      await performAction(page, server.origin, action.id)
      await page.waitForTimeout(100)

      const snapshot = await page.evaluate(() => window.__behaviorLab.snapshot())
      const metrics = buildBehavioralCheckpointMetrics(snapshot)
      const score = scoreBehavioralMetrics(metrics)
      const screenshotPath = path.join(
        runContext.runDir,
        'checkpoints',
        `${String(index + 1).padStart(2, '0')}-${action.id}.png`
      )
      await fs.mkdir(path.dirname(screenshotPath), { recursive: true })
      await page.screenshot({ path: screenshotPath, fullPage: true })

      checkpoints.push({
        actionId: action.id,
        label: action.label,
        stepIndex: index,
        elapsedMs: Date.now() - startedAt,
        score,
        metrics,
        snapshot,
        screenshotPath
      })

      recordScenarioEvent(
        runContext.timeline,
        scenarioTimeline,
        'behavior.action.finished',
        {
          actionId: action.id,
          stepIndex: index,
          elapsedMs: Date.now() - startedAt,
          score
        }
      )
    }
  } finally {
    await context.close().catch(() => {})
    await browser.close().catch(() => {})
    await server.close().catch(() => {})
  }

  const summary = summarizeBehavioralCheckpoints(checkpoints)
  const finalMetrics = checkpoints.at(-1)?.metrics ?? []
  const scenario = {
    key: runContext.metadata.scenarioKey,
    routePlan: actionPlan,
    checkpoints,
    timeline: scenarioTimeline,
    normalizedMetrics: finalMetrics,
    detectorScores: [
      {
        detectorId: 'behavioral-lab',
        score: summary.finalScore,
        weight: 1,
        metricCount: finalMetrics.length,
        passCount: finalMetrics.filter(metric => metric.status === 'pass').length,
        failCount: finalMetrics.filter(metric => metric.status === 'fail').length,
        neutralCount: finalMetrics.filter(metric => metric.status === 'neutral').length
      }
    ],
    summary
  }

  await writeScenarioArtifacts(runContext.runDir, scenario)
  const environmentPath = await writeEnvironmentSnapshot(
    runContext.runDir,
    runContext.environment
  )
  const report = {
    ...runContext.metadata,
    outputDir: runContext.runDir,
    environment: runContext.environment,
    actionPlan,
    scenario
  }
  const reportPath = path.join(runContext.runDir, 'report.json')
  const summaryPath = path.join(runContext.runDir, 'summary.md')
  await writeJsonFile(reportPath, report)
  await writeTextFile(summaryPath, renderBehavioralSummary(report))

  console.log(`Behavioral lab report written to ${reportPath}`)
  console.log(`Environment snapshot written to ${environmentPath}`)
  console.log(`Behavioral lab summary written to ${summaryPath}`)
  console.log(`Final score: ${summary.finalScore}`)
  console.log(
    `First regression: ${summary.firstRegression?.actionId ?? 'none'}`
  )
}

function buildMetric(metricId, label, group, rawValue, passed) {
  if (passed === null) {
    return {
      metricId,
      label,
      group,
      rawValue,
      normalizedValue: 50,
      status: 'neutral'
    }
  }

  return {
    metricId,
    label,
    group,
    rawValue,
    normalizedValue: passed ? 100 : 0,
    status: passed ? 'pass' : 'fail'
  }
}

function buildContextSnapshotMetrics({ prefix, label, group, snapshot }) {
  return [
    buildMetric(
      `${prefix}HeadlessUaHidden`,
      `${label} UA hides HeadlessChrome`,
      group,
      snapshot?.userAgent ?? null,
      snapshot
        ? !String(snapshot.userAgent ?? '').includes('HeadlessChrome')
        : null
    ),
    buildMetric(
      `${prefix}WebdriverFalse`,
      `${label} webdriver is false`,
      group,
      snapshot?.webdriver ?? null,
      snapshot ? snapshot.webdriver !== true : null
    )
  ]
}

function scoreBehavioralMetrics(metrics) {
  const weighted = metrics.map(metric => metric.normalizedValue)
  return Number(
    (
      weighted.reduce((sum, value) => sum + value, 0) /
      Math.max(weighted.length, 1)
    ).toFixed(2)
  )
}

function recordScenarioEvent(runTimeline, scenarioTimeline, type, details) {
  const event = recordTimelineEvent(runTimeline, type, details)
  scenarioTimeline.push(event)
  return event
}

async function performAction(page, origin, actionId) {
  switch (actionId) {
    case 'navigate':
      await page.goto(`${origin}/lab`, { waitUntil: 'domcontentloaded' })
      return
    case 'hover-cta':
      await page.hover('#cta-button')
      return
    case 'click-storage':
      await page.click('#storage-button')
      return
    case 'type-notes':
      await page.fill('#notes-input', 'behavioral-lab-note')
      return
    case 'scroll-feed':
      await page.mouse.wheel(0, 1200)
      return
    case 'spawn-worker':
      await page.click('#worker-button')
      await page.waitForFunction(() => window.__behaviorLab.state.workerSnapshot !== null)
      return
    case 'spawn-shared-worker':
      await page.click('#shared-worker-button')
      await page.waitForFunction(
        () => window.__behaviorLab.state.sharedWorkerSnapshot !== null
      )
      return
    case 'inject-iframe':
      await page.click('#iframe-button')
      await page.waitForFunction(
        () => window.__behaviorLab.state.iframeSnapshot !== null
      )
      return
    case 'inject-cross-origin-iframe':
      await page.click('#cross-origin-iframe-button')
      await page.waitForFunction(
        () => window.__behaviorLab.state.crossOriginFrameSnapshot !== null
      )
      return
    case 'open-popup':
      await page.click('#popup-button')
      await page.waitForFunction(() => window.__behaviorLab.state.popupSnapshot !== null)
      return
    default:
      throw new Error(`Unsupported behavioral action "${actionId}".`)
  }
}

async function startBehavioralLabServer() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')

    if (url.pathname === '/behavior-worker.js') {
      res.writeHead(200, {
        'content-type': 'application/javascript; charset=utf-8',
        'cache-control': 'no-store'
      })
      res.end(renderDedicatedWorkerSource())
      return
    }

    if (url.pathname === '/behavior-shared-worker.js') {
      res.writeHead(200, {
        'content-type': 'application/javascript; charset=utf-8',
        'cache-control': 'no-store'
      })
      res.end(renderSharedWorkerSource())
      return
    }

    if (url.pathname === '/popup') {
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store'
      })
      res.end(
        renderEmbeddedProbeHtml({
          title: 'Popup Probe',
          messageType: 'popup-snapshot'
        })
      )
      return
    }

    if (url.pathname === '/frame-probe') {
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store'
      })
      res.end(
        renderEmbeddedProbeHtml({
          title: 'Frame Probe',
          messageType: 'iframe-snapshot'
        })
      )
      return
    }

    if (url.pathname === '/cross-origin-frame') {
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store'
      })
      res.end(
        renderEmbeddedProbeHtml({
          title: 'Cross-Origin Frame Probe',
          messageType: 'cross-origin-frame-snapshot'
        })
      )
      return
    }

    if (url.pathname === '/lab') {
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store'
      })
      res.end(renderBehavioralLabHtml())
      return
    }

    res.writeHead(404, {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store'
    })
    res.end('not found')
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })

  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Unable to determine behavioral lab server address')
  }

  return {
    origin: `http://127.0.0.1:${address.port}`,
    close() {
      return new Promise((resolve, reject) => {
        server.close(error => {
          if (error) {
            reject(error)
            return
          }
          resolve()
        })
      })
    }
  }
}

function renderBehavioralLabHtml() {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Behavioral Lab</title>
    <style>
      body {
        margin: 0;
        font-family: Georgia, serif;
        background: linear-gradient(180deg, #f4efe4 0%, #fdfaf5 40%, #e3dccb 100%);
        color: #1f1b16;
      }
      .shell {
        max-width: 960px;
        margin: 0 auto;
        padding: 32px 24px 1200px;
      }
      .panel {
        position: sticky;
        top: 16px;
        display: grid;
        gap: 12px;
        padding: 20px;
        background: rgba(255, 250, 240, 0.88);
        border: 1px solid rgba(78, 59, 39, 0.18);
        backdrop-filter: blur(18px);
      }
      button,
      input {
        font: inherit;
        padding: 12px 14px;
        border: 1px solid rgba(78, 59, 39, 0.2);
        background: #fffdfa;
      }
      .feed {
        margin-top: 24px;
        display: grid;
        gap: 16px;
      }
      .card {
        min-height: 140px;
        padding: 18px;
        background: rgba(255, 255, 255, 0.7);
        border: 1px solid rgba(78, 59, 39, 0.12);
      }
      iframe {
        width: 100%;
        height: 120px;
        border: 1px solid rgba(78, 59, 39, 0.2);
      }
    </style>
  </head>
  <body>
    <main class="shell">
      <section class="panel">
        <button id="cta-button">Hover CTA</button>
        <button id="storage-button">Write Storage</button>
        <input id="notes-input" placeholder="Type a note" />
        <button id="worker-button">Spawn Worker</button>
        <button id="shared-worker-button">Spawn Shared Worker</button>
        <button id="iframe-button">Inject Same-Origin Iframe</button>
        <button id="cross-origin-iframe-button">Inject Cross-Origin Iframe</button>
        <button id="popup-button">Open Popup</button>
        <div id="iframe-slot"></div>
      </section>
      <section class="feed">
        <article class="card">Card 1</article>
        <article class="card">Card 2</article>
        <article class="card">Card 3</article>
        <article class="card">Card 4</article>
        <article class="card">Card 5</article>
        <article class="card">Card 6</article>
      </section>
    </main>
    <script>
      const state = {
        pointerMoves: 0,
        clicks: 0,
        keydowns: 0,
        scrollEvents: 0,
        inputValue: '',
        storageWrites: 0,
        iframeCount: 0,
        iframeSnapshot: null,
        crossOriginFrameCount: 0,
        crossOriginFrameSnapshot: null,
        workerMessages: 0,
        workerSnapshot: null,
        sharedWorkerMessages: 0,
        sharedWorkerSnapshot: null,
        popupCount: 0,
        popupSnapshot: null,
        actionLog: []
      }
      const alternateOrigin =
        location.hostname === '127.0.0.1'
          ? location.origin.replace('127.0.0.1', 'localhost')
          : location.origin.replace('localhost', '127.0.0.1')

      const pushAction = name => {
        state.actionLog.push({
          name,
          at: Date.now()
        })
      }

      window.addEventListener('mousemove', () => {
        state.pointerMoves += 1
      })
      window.addEventListener('click', () => {
        state.clicks += 1
      })
      window.addEventListener('keydown', () => {
        state.keydowns += 1
      })
      window.addEventListener('scroll', () => {
        state.scrollEvents += 1
      }, { passive: true })
      window.addEventListener('message', event => {
        const payload = event.data
        if (!payload || typeof payload !== 'object') {
          return
        }

        if (payload.type === 'iframe-snapshot') {
          state.iframeCount += 1
          state.iframeSnapshot = payload.snapshot
          pushAction('iframe-message')
          return
        }

        if (payload.type === 'cross-origin-frame-snapshot') {
          state.crossOriginFrameCount += 1
          state.crossOriginFrameSnapshot = {
            ...payload.snapshot,
            eventOrigin: event.origin
          }
          pushAction('cross-origin-iframe-message')
          return
        }

        if (payload.type === 'popup-snapshot') {
          state.popupCount += 1
          state.popupSnapshot = payload.snapshot
          pushAction('popup-message')
        }
      })

      document.getElementById('storage-button').addEventListener('click', () => {
        localStorage.setItem('behavioral-lab-local', 'written')
        sessionStorage.setItem('behavioral-lab-session', 'written')
        state.storageWrites += 1
        pushAction('storage')
      })

      document.getElementById('notes-input').addEventListener('input', event => {
        state.inputValue = event.target.value
        pushAction('input')
      })

      document.getElementById('worker-button').addEventListener('click', () => {
        const worker = new Worker('/behavior-worker.js')
        worker.onmessage = event => {
          state.workerMessages += 1
          state.workerSnapshot = event.data
          pushAction('worker-message')
        }
        worker.postMessage('snapshot')
        pushAction('worker-start')
      })

      document.getElementById('shared-worker-button').addEventListener('click', () => {
        const worker = new SharedWorker('/behavior-shared-worker.js')
        worker.port.onmessage = event => {
          state.sharedWorkerMessages += 1
          state.sharedWorkerSnapshot = event.data
          pushAction('shared-worker-message')
        }
        worker.port.start()
        worker.port.postMessage('snapshot')
        pushAction('shared-worker-start')
      })

      document.getElementById('iframe-button').addEventListener('click', () => {
        const iframe = document.createElement('iframe')
        iframe.src = '/frame-probe'
        document.getElementById('iframe-slot').appendChild(iframe)
        pushAction('iframe')
      })

      document.getElementById('cross-origin-iframe-button').addEventListener('click', () => {
        const iframe = document.createElement('iframe')
        iframe.src = alternateOrigin + '/cross-origin-frame'
        document.getElementById('iframe-slot').appendChild(iframe)
        pushAction('cross-origin-iframe')
      })

      document.getElementById('popup-button').addEventListener('click', () => {
        window.open('/popup', 'behavioral-lab-popup', 'popup,width=480,height=320')
        pushAction('popup-open')
      })

      window.__behaviorLab = {
        state,
        async snapshot() {
          let notifications = 'unsupported'
          try {
            notifications = await navigator.permissions.query({ name: 'notifications' }).then(result => result.state)
          } catch {}

          let uaData = null
          if (navigator.userAgentData?.getHighEntropyValues) {
            uaData = await navigator.userAgentData.getHighEntropyValues([
              'architecture',
              'brands',
              'fullVersionList',
              'platform',
              'platformVersion'
            ])
          }

          return {
            pageState: {
              ...state,
              scrollY: window.scrollY,
              localStorageKeys: Object.keys(localStorage),
              sessionStorageKeys: Object.keys(sessionStorage)
            },
            fingerprint: {
              webdriver: navigator.webdriver,
              userAgent: navigator.userAgent,
              hasHeadlessChrome: navigator.userAgent.includes('HeadlessChrome'),
              languages: navigator.languages,
              pluginsLength: navigator.plugins.length,
              pdfViewerEnabled: navigator.pdfViewerEnabled,
              hardwareConcurrency: navigator.hardwareConcurrency,
              deviceMemory: navigator.deviceMemory,
              permissions: {
                notifications
              },
              userAgentData: uaData,
              screen: {
                width: screen.width,
                height: screen.height,
                availWidth: screen.availWidth,
                availHeight: screen.availHeight
              },
              window: {
                innerWidth: window.innerWidth,
                innerHeight: window.innerHeight,
                outerWidth: window.outerWidth,
                outerHeight: window.outerHeight
              }
            }
          }
        }
      }
    </script>
  </body>
</html>`
}

function renderDedicatedWorkerSource() {
  return `
async function collectSnapshot() {
  let uaData = null
  if (navigator.userAgentData?.getHighEntropyValues) {
    uaData = await navigator.userAgentData.getHighEntropyValues([
      'architecture',
      'brands',
      'fullVersionList',
      'platform',
      'platformVersion'
    ])
  }

  return {
    userAgent: navigator.userAgent,
    webdriver: navigator.webdriver,
    languages: navigator.languages,
    hardwareConcurrency: navigator.hardwareConcurrency,
    uaData
  }
}

self.onmessage = async () => {
  self.postMessage(await collectSnapshot())
}
  `.trim()
}

function renderSharedWorkerSource() {
  return `
async function collectSnapshot() {
  let uaData = null
  if (navigator.userAgentData?.getHighEntropyValues) {
    uaData = await navigator.userAgentData.getHighEntropyValues([
      'architecture',
      'brands',
      'fullVersionList',
      'platform',
      'platformVersion'
    ])
  }

  return {
    userAgent: navigator.userAgent,
    webdriver: navigator.webdriver,
    languages: navigator.languages,
    hardwareConcurrency: navigator.hardwareConcurrency,
    uaData
  }
}

self.onconnect = event => {
  const port = event.ports[0]
  port.onmessage = async () => {
    port.postMessage(await collectSnapshot())
  }
  port.start()
}
  `.trim()
}

function renderEmbeddedProbeHtml({ title, messageType }) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>${title}</title>
    <style>
      body {
        margin: 0;
        font-family: Georgia, serif;
        background: linear-gradient(180deg, #fffaf1 0%, #f0e6d7 100%);
        color: #1f1b16;
      }
      main {
        padding: 20px;
      }
    </style>
  </head>
  <body>
    <main>${title}</main>
    <script>
      async function collectSnapshot() {
        let uaData = null
        if (navigator.userAgentData?.getHighEntropyValues) {
          uaData = await navigator.userAgentData.getHighEntropyValues([
            'architecture',
            'brands',
            'fullVersionList',
            'platform',
            'platformVersion'
          ])
        }

        return {
          origin: location.origin,
          userAgent: navigator.userAgent,
          webdriver: navigator.webdriver,
          languages: navigator.languages,
          uaData
        }
      }

      window.addEventListener('load', async () => {
        const target = window.opener ?? (window.parent !== window ? window.parent : null)
        if (!target) {
          return
        }

        target.postMessage({
          type: ${JSON.stringify(messageType)},
          snapshot: await collectSnapshot()
        }, '*')
      }, { once: true })
    </script>
  </body>
</html>`
}
