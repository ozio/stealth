import fs from 'node:fs/promises'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { chromium as vanillaChromium } from 'playwright'
import { chromium as extraChromium } from 'playwright-extra'
import legacyStealth from 'puppeteer-extra-plugin-stealth'
import { stealth } from '../../../dist/index.js'

extraChromium.use(legacyStealth())

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const projectRoot = path.resolve(scriptDir, '../../..')
const artifactsRoot = path.join(
  projectRoot,
  'experiments',
  'artifacts',
  'compare-legacy'
)
const latestSummaryPath = path.join(
  projectRoot,
  'experiments',
  'docs',
  'legacy-parity.md'
)

const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
const outputDir = path.join(artifactsRoot, timestamp)
await fs.mkdir(outputDir, { recursive: true })

const server = await startServer()

const scenarios = [
  {
    id: 'legacy',
    launcher: extraChromium
  },
  {
    id: 'modern',
    launcher: stealth(vanillaChromium)
  }
]

const report = {
  generatedAt: new Date().toISOString(),
  outputDir,
  origin: server.origin,
  scenarios: {}
}

try {
  for (const scenario of scenarios) {
    report.scenarios[scenario.id] = await collectScenario(
      scenario.launcher,
      server.origin
    )
  }
} finally {
  await server.close()
}

const diff = buildDiffReport(report.scenarios.legacy, report.scenarios.modern)
report.diff = diff

const reportPath = path.join(outputDir, 'report.json')
const summaryPath = path.join(outputDir, 'summary.md')

await fs.writeFile(reportPath, JSON.stringify(report, null, 2))
await fs.writeFile(summaryPath, renderMarkdownSummary(report, diff))
await fs.writeFile(latestSummaryPath, renderMarkdownSummary(report, diff))

console.log(`Old-stack compare report written to ${reportPath}`)
console.log(`Old-stack compare summary written to ${summaryPath}`)
console.log(`Updated ${latestSummaryPath}`)

console.log('\n[highlights]')
for (const line of summarizeHighlights(diff)) {
  console.log(`- ${line}`)
}

async function collectScenario(launcher, origin) {
  const browser = await launcher.launch({ headless: true })
  try {
    const context = await browser.newContext()
    const page = await context.newPage()

    await page.goto(`${origin}/accept-ch`, {
      waitUntil: 'domcontentloaded'
    })
    await page.waitForTimeout(50)
    const firstHeaders = normalizeHeaders(
      await page.evaluate(async base => {
        const response = await fetch(`${base}/headers`, { cache: 'no-store' })
        return (await response.json()).headers
      }, origin)
    )

    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(50)
    const secondHeaders = normalizeHeaders(
      await page.evaluate(async base => {
        const response = await fetch(`${base}/headers`, { cache: 'no-store' })
        return (await response.json()).headers
      }, origin)
    )

    const pageSnapshot = await page.evaluate(async () => {
      return await collectRuntimeFingerprint()
    })

    const workerSnapshot = await page.evaluate(async originValue => {
      return await new Promise((resolve, reject) => {
        const worker = new Worker(`${originValue}/probe-worker.js`)
        worker.onmessage = event => {
          resolve(event.data)
          worker.terminate()
        }
        worker.onerror = event => reject(new Error(event.message))
        worker.postMessage('fingerprint')
      })
    }, origin)

    const sharedWorkerSnapshot = await page.evaluate(async originValue => {
      return await new Promise((resolve, reject) => {
        const worker = new SharedWorker(`${originValue}/probe-shared-worker.js`)
        worker.port.onmessage = event => resolve(event.data)
        worker.port.onmessageerror = () =>
          reject(new Error('Shared worker message error'))
        worker.port.start()
        worker.port.postMessage('fingerprint')
      })
    }, origin)

    await page.goto(`${origin}/sw-client`, {
      waitUntil: 'domcontentloaded'
    })
    const serviceWorkerSnapshot = await page.evaluate(async originValue => {
      if (!('serviceWorker' in navigator)) {
        return null
      }

      const registration = await navigator.serviceWorker.register(
        `${originValue}/probe-sw.js`
      )
      await navigator.serviceWorker.ready

      if (!navigator.serviceWorker.controller) {
        await new Promise(resolve => {
          navigator.serviceWorker.addEventListener(
            'controllerchange',
            () => resolve(),
            { once: true }
          )
        })
      }

      const target =
        registration.active ??
        registration.waiting ??
        registration.installing ??
        navigator.serviceWorker.controller

      return await new Promise(resolve => {
        const timeout = setTimeout(() => {
          resolve({ error: 'timeout' })
        }, 5_000)

        const channel = new MessageChannel()
        channel.port1.onmessage = event => {
          clearTimeout(timeout)
          resolve(event.data)
        }
        target?.postMessage('fingerprint', [channel.port2])
      })
    }, origin)

    await context.close()

    return {
      headers: {
        first: firstHeaders,
        second: secondHeaders
      },
      page: pageSnapshot,
      worker: workerSnapshot,
      sharedWorker: sharedWorkerSnapshot,
      serviceWorker: serviceWorkerSnapshot
    }
  } finally {
    await browser.close().catch(() => {})
  }
}

async function startServer() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')

    if (url.pathname === '/headers') {
      res.writeHead(200, {
        'content-type': 'application/json',
        'cache-control': 'no-store',
        'access-control-allow-origin': '*'
      })
      res.end(JSON.stringify({ headers: req.headers }))
      return
    }

    if (url.pathname === '/accept-ch') {
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'accept-ch':
          'Sec-CH-UA, Sec-CH-UA-Full-Version, Sec-CH-UA-Full-Version-List, Sec-CH-UA-Platform, Sec-CH-UA-Platform-Version, Sec-CH-UA-Mobile, Sec-CH-UA-Arch, Sec-CH-UA-Model, Sec-CH-UA-Bitness',
        'critical-ch':
          'Sec-CH-UA, Sec-CH-UA-Full-Version, Sec-CH-UA-Full-Version-List, Sec-CH-UA-Platform, Sec-CH-UA-Platform-Version, Sec-CH-UA-Mobile, Sec-CH-UA-Arch, Sec-CH-UA-Model, Sec-CH-UA-Bitness'
      })
      res.end(`<!doctype html>
<html>
  <body>
    <script>
      ${collectRuntimeFingerprintSource()}
    </script>
    accept-ch
  </body>
</html>`)
      return
    }

    if (url.pathname === '/sw-client') {
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store'
      })
      res.end(`<!doctype html><html><body>sw-client</body></html>`)
      return
    }

    if (url.pathname === '/probe-worker.js') {
      res.writeHead(200, {
        'content-type': 'application/javascript; charset=utf-8',
        'cache-control': 'no-store'
      })
      res.end(buildWorkerProbeScript('worker'))
      return
    }

    if (url.pathname === '/probe-shared-worker.js') {
      res.writeHead(200, {
        'content-type': 'application/javascript; charset=utf-8',
        'cache-control': 'no-store'
      })
      res.end(buildWorkerProbeScript('shared-worker'))
      return
    }

    if (url.pathname === '/probe-sw.js') {
      res.writeHead(200, {
        'content-type': 'application/javascript; charset=utf-8',
        'cache-control': 'no-store'
      })
      res.end(buildServiceWorkerProbeScript())
      return
    }

    res.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store'
    })
    res.end(`<!doctype html>
<html>
  <body>
    <script>
      ${collectRuntimeFingerprintSource()}
    </script>
    ok
  </body>
</html>`)
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })

  const address = server.address()
  return {
    origin: `http://127.0.0.1:${address.port}`,
    close() {
      return new Promise((resolve, reject) => {
        server.close(error => (error ? reject(error) : resolve()))
      })
    }
  }
}

function normalizeHeaders(headers) {
  return Object.fromEntries(
    Object.entries(headers).map(([key, value]) => [
      key.toLowerCase(),
      Array.isArray(value) ? value.join(', ') : value ?? ''
    ])
  )
}

function buildWorkerProbeScript(kind) {
  const handshake =
    kind === 'shared-worker'
      ? `
self.onconnect = event => {
  const port = event.ports[0];
  port.start();
  port.onmessage = async () => {
    port.postMessage(await collectRuntimeFingerprint());
  };
};
      `.trim()
      : `
self.onmessage = async () => {
  self.postMessage(await collectRuntimeFingerprint());
};
      `.trim()

  return `
${collectRuntimeFingerprintSource()}
${handshake}
  `.trim()
}

function buildServiceWorkerProbeScript() {
  return `
${collectRuntimeFingerprintSource()}
self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});
self.addEventListener('message', event => {
  void collectRuntimeFingerprint().then(payload => {
    if (event.ports && event.ports[0]) {
      event.ports[0].postMessage(payload);
      return;
    }
    event.source?.postMessage(payload);
  });
});
  `.trim()
}

function collectRuntimeFingerprintSource() {
  return `
async function collectRuntimeFingerprint() {
  async function collectUAData() {
    const uaData = navigator.userAgentData;
    if (!uaData) {
      return null;
    }
    const highEntropy = await uaData.getHighEntropyValues([
      'architecture',
      'bitness',
      'brands',
      'fullVersionList',
      'mobile',
      'model',
      'platform',
      'platformVersion',
      'uaFullVersion',
      'wow64'
    ]);
    return {
      brands: uaData.brands,
      mobile: uaData.mobile,
      platform: uaData.platform,
      ...highEntropy
    };
  }

  function collectWebGL() {
    try {
      const canvas =
        typeof OffscreenCanvas !== 'undefined'
          ? new OffscreenCanvas(256, 256)
          : document.createElement('canvas');
      const gl = canvas.getContext('webgl') || canvas.getContext('webgl2');
      if (!gl) {
        return null;
      }
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      if (!info) {
        return null;
      }
      return {
        vendor: gl.getParameter(info.UNMASKED_VENDOR_WEBGL),
        renderer: gl.getParameter(info.UNMASKED_RENDERER_WEBGL)
      };
    } catch (error) {
      return { error: String(error) };
    }
  }

  return {
    userAgent: navigator.userAgent,
    appVersion: navigator.appVersion,
    language: navigator.language,
    languages: navigator.languages,
    platform: navigator.platform,
    vendor: navigator.vendor,
    webdriver: navigator.webdriver,
    hardwareConcurrency: navigator.hardwareConcurrency,
    deviceMemory: navigator.deviceMemory,
    pluginsLength:
      'plugins' in navigator && navigator.plugins ? navigator.plugins.length : null,
    hasChrome: typeof globalThis.chrome === 'object',
    webgl: collectWebGL(),
    userAgentData: await collectUAData()
  };
}
  `.trim()
}

function buildDiffReport(legacy, modern) {
  const sections = [
    'headers.first',
    'headers.second',
    'page',
    'worker',
    'sharedWorker',
    'serviceWorker'
  ].map(section => ({
    section,
    differences: diffSection(
      getPathValue(legacy, section),
      getPathValue(modern, section)
    )
  }))

  const differingPaths = sections.flatMap(section =>
    section.differences.map(entry => ({
      section: section.section,
      ...entry
    }))
  )

  return {
    differingPathCount: differingPaths.length,
    sections,
    differingPaths
  }
}

function diffSection(legacyValue, modernValue, basePath = '') {
  if (stableStringify(legacyValue) === stableStringify(modernValue)) {
    return []
  }

  const legacyIsObject = isPlainObject(legacyValue)
  const modernIsObject = isPlainObject(modernValue)
  if (legacyIsObject && modernIsObject) {
    const keys = new Set([
      ...Object.keys(legacyValue),
      ...Object.keys(modernValue)
    ])
    return Array.from(keys)
      .sort()
      .flatMap(key =>
        diffSection(
          legacyValue[key],
          modernValue[key],
          basePath ? `${basePath}.${key}` : key
        )
      )
  }

  return [
    {
      path: basePath || '(root)',
      legacy: legacyValue,
      modern: modernValue
    }
  ]
}

function renderMarkdownSummary(report, diff) {
  const latestReportPath = path.relative(projectRoot, path.join(outputDir, 'report.json'))

  const lines = [
    '# Legacy Fingerprint Diff',
    '',
    `Last updated: ${report.generatedAt.slice(0, 10)}`,
    '',
    `Latest report: \`${latestReportPath}\``,
    '',
    '## Highlights',
    ''
  ]

  for (const line of summarizeHighlights(diff)) {
    lines.push(`- ${line}`)
  }

  lines.push('', '## Section Diffs', '')
  lines.push('| Section | Differences |')
  lines.push('| --- | ---: |')
  for (const section of diff.sections) {
    lines.push(`| \`${section.section}\` | ${section.differences.length} |`)
  }

  for (const section of diff.sections) {
    lines.push('', `## ${section.section}`, '')
    if (!section.differences.length) {
      lines.push('No differences.')
      continue
    }

    lines.push('| Path | Legacy | Modern |')
    lines.push('| --- | --- | --- |')
    for (const entry of section.differences) {
      lines.push(
        `| \`${entry.path}\` | \`${formatValue(entry.legacy)}\` | \`${formatValue(entry.modern)}\` |`
      )
    }
  }

  return `${lines.join('\n')}\n`
}

function summarizeHighlights(diff) {
  const lines = []
  const interesting = [
    'headers.first.accept-language',
    'headers.second.accept-language',
    'page.userAgentData.fullVersionList',
    'worker.languages',
    'worker.hardwareConcurrency',
    'worker.webgl.vendor',
    'worker.webgl.renderer',
    'serviceWorker.userAgent',
    'serviceWorker.userAgentData.brands',
    'serviceWorker.userAgentData.fullVersionList',
    'serviceWorker.webgl.vendor',
    'serviceWorker.webgl.renderer',
    'sharedWorker.languages',
    'sharedWorker.hardwareConcurrency',
    'sharedWorker.webgl.vendor',
    'sharedWorker.webgl.renderer'
  ]

  for (const pathName of interesting) {
    const match = diff.differingPaths.find(
      entry => `${entry.section}.${entry.path}` === pathName
    )
    if (!match) {
      lines.push(`${pathName}: parity`)
      continue
    }
    lines.push(
      `${pathName}: legacy=${formatValue(match.legacy)} | modern=${formatValue(match.modern)}`
    )
  }

  lines.push(`total differing leaf paths: ${diff.differingPathCount}`)
  return lines
}

function getPathValue(value, dotPath) {
  return dotPath.split('.').reduce((current, key) => current?.[key], value)
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function stableStringify(value) {
  return JSON.stringify(sortValue(value))
}

function sortValue(value) {
  if (Array.isArray(value)) {
    return value.map(sortValue)
  }
  if (isPlainObject(value)) {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map(key => [key, sortValue(value[key])])
    )
  }
  return value
}

function formatValue(value) {
  const rendered =
    typeof value === 'string' ? value : JSON.stringify(sortValue(value))
  return String(rendered ?? 'undefined')
    .replaceAll('`', "'")
    .replaceAll('\n', ' ')
}
