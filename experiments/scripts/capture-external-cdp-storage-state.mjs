import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { chromium } from 'playwright'

import {
  parseCliArgs,
  writeJsonFile,
  writeTextFile
} from './benchmark-harness.mjs'
import { resolveExternalStorageStatePath } from './run-external-benchmarks.mjs'
import {
  buildStorageStateFromCookies,
  filterCookiesForHostname
} from './import-external-cookie-state.mjs'

const scriptPath = fileURLToPath(import.meta.url)

const DEFAULT_CDP_URL = 'http://127.0.0.1:9222'

function safePageUrl(page) {
  try {
    return typeof page?.url === 'function' ? page.url() : String(page?.url ?? '')
  } catch {
    return ''
  }
}

export function listCdpCaptureCandidates(browser) {
  const rows = []
  for (const [contextIndex, context] of browser.contexts().entries()) {
    for (const [pageIndex, page] of context.pages().entries()) {
      rows.push({
        contextIndex,
        pageIndex,
        context,
        page,
        url: safePageUrl(page)
      })
    }
  }
  return rows
}

function hostnameMatches(url, hostname) {
  if (!url || !hostname) {
    return false
  }

  try {
    const parsed = new URL(url)
    const normalizedHostname = hostname.trim().toLowerCase()
    const actual = parsed.hostname.toLowerCase()
    return actual === normalizedHostname || actual.endsWith(`.${normalizedHostname}`)
  } catch {
    return false
  }
}

export function selectCdpCaptureCandidate(
  browser,
  { hostname, urlContains, pageIndex } = {}
) {
  const candidates = listCdpCaptureCandidates(browser)

  if (typeof pageIndex === 'number' && Number.isFinite(pageIndex)) {
    return candidates[pageIndex] ?? null
  }

  const filtered = candidates.filter(candidate => {
    if (hostname && !hostnameMatches(candidate.url, hostname)) {
      return false
    }
    if (
      typeof urlContains === 'string' &&
      urlContains.trim().length > 0 &&
      !candidate.url.includes(urlContains.trim())
    ) {
      return false
    }
    return true
  })

  return filtered[0] ?? null
}

export function summarizeCapturedCdpStorageState({
  cdpUrl,
  hostname,
  matchedPageUrl,
  totalCookies,
  hostRelevantCookies,
  outputPath
}) {
  const lines = [
    '# External CDP Storage State Capture',
    '',
    `- CDP URL: \`${cdpUrl}\``,
    `- Hostname: \`${hostname}\``,
    `- Matched page: \`${matchedPageUrl}\``,
    `- Total cookies in context: \`${totalCookies}\``,
    `- Host-relevant cookies: \`${hostRelevantCookies.length}\``,
    `- Output: \`${outputPath}\``,
    ''
  ]

  lines.push('| Cookie | Domain | Path | Secure | HttpOnly | SameSite |')
  lines.push('| --- | --- | --- | --- | --- | --- |')
  for (const cookie of hostRelevantCookies) {
    lines.push(
      `| ${cookie.name} | ${cookie.domain} | ${cookie.path} | ${cookie.secure ? 'yes' : 'no'} | ${cookie.httpOnly ? 'yes' : 'no'} | ${cookie.sameSite ?? '-'} |`
    )
  }
  lines.push('')

  return `${lines.join('\n')}\n`
}

export async function captureExternalCdpStorageState(
  {
    cdpUrl = DEFAULT_CDP_URL,
    hostname,
    urlContains,
    pageIndex,
    outputPath,
    summaryPath
  },
  dependencies = {}
) {
  if (typeof hostname !== 'string' || hostname.trim().length === 0) {
    throw new Error('CDP storage-state capture requires --hostname <hostname>.')
  }
  if (typeof outputPath !== 'string' || outputPath.trim().length === 0) {
    throw new Error('CDP storage-state capture requires --output <path>.')
  }

  const connectOverCDP =
    dependencies.connectOverCDP ??
    (async url => chromium.connectOverCDP(url))

  const browser = await connectOverCDP(cdpUrl)
  try {
    const candidate = selectCdpCaptureCandidate(browser, {
      hostname,
      urlContains,
      pageIndex
    })

    if (!candidate) {
      const available = listCdpCaptureCandidates(browser)
        .map(
          entry => `[${entry.contextIndex}:${entry.pageIndex}] ${entry.url || '<blank>'}`
        )
        .join('\n')
      throw new Error(
        `No CDP page matched hostname "${hostname}"${urlContains ? ` and url fragment "${urlContains}"` : ''}.\nAvailable pages:\n${available}`
      )
    }

    const storageState = await candidate.context.storageState()
    const hostRelevantCookies = filterCookiesForHostname(
      storageState.cookies ?? [],
      hostname
    )
    const reducedState = buildStorageStateFromCookies(hostRelevantCookies)

    await writeJsonFile(outputPath, reducedState)

    const summary = summarizeCapturedCdpStorageState({
      cdpUrl,
      hostname,
      matchedPageUrl: candidate.url,
      totalCookies: storageState.cookies?.length ?? 0,
      hostRelevantCookies,
      outputPath
    })

    if (summaryPath) {
      await writeTextFile(summaryPath, summary)
    }

    return {
      matchedPageUrl: candidate.url,
      totalCookies: storageState.cookies?.length ?? 0,
      hostRelevantCookies,
      outputPath,
      summary
    }
  } finally {
    await browser.close().catch(() => {})
  }
}

async function main() {
  const cliArgs = parseCliArgs(process.argv.slice(2))
  const hostname =
    typeof cliArgs.hostname === 'string' && cliArgs.hostname.trim().length > 0
      ? cliArgs.hostname.trim()
      : null
  const urlContains =
    typeof cliArgs.urlContains === 'string' && cliArgs.urlContains.trim().length > 0
      ? cliArgs.urlContains.trim()
      : null
  const pageIndex =
    typeof cliArgs.pageIndex === 'string' && cliArgs.pageIndex.trim().length > 0
      ? Number.parseInt(cliArgs.pageIndex, 10)
      : null
  const cdpUrl =
    typeof cliArgs.cdpUrl === 'string' && cliArgs.cdpUrl.trim().length > 0
      ? cliArgs.cdpUrl.trim()
      : DEFAULT_CDP_URL
  const outputPath = resolveExternalStorageStatePath(cliArgs.output)
  const summaryPath = resolveExternalStorageStatePath(cliArgs.summary)

  const result = await captureExternalCdpStorageState({
    cdpUrl,
    hostname,
    urlContains,
    pageIndex,
    outputPath,
    summaryPath
  })

  if (!summaryPath) {
    console.log(result.summary)
  }

  console.log(`CDP storage state written to ${outputPath}`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === scriptPath) {
  await main()
}
