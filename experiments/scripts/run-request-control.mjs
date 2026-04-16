import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  DEFAULT_NETWORK_COHORT_ID,
  DEFAULT_PROFILE_ID,
  createBenchmarkRunContext,
  parseCliArgs,
  recordTimelineEvent,
  writeEnvironmentSnapshot,
  writeJsonFile,
  writeTextFile
} from './benchmark-harness.mjs'
import {
  EXTERNAL_ROUTE_ID,
  EXTERNAL_SCENARIO_KEY,
  EXTERNAL_SUITE_VERSION,
  compileChallengePatterns,
  externalArtifactsRoot,
  loadExternalStorageState,
  loadExternalBenchmarkCatalog,
  resolveExternalBenchmarkCatalogPath,
  resolveExternalProxyConfig,
  resolveExternalStorageStatePath,
  selectExternalTargets,
  validateExternalLiveTargets
} from './run-external-benchmarks.mjs'

const scriptPath = fileURLToPath(import.meta.url)

export const REQUEST_CONTROL_SUITE_VERSION = 'external-request-control-v1'
export const REQUEST_CONTROL_ROUTE_ID = 'external-request-control-v1'
export const REQUEST_CONTROL_SCENARIO_KEY = 'external__request_control__default'

const MAX_REDIRECTS = 10
const DEFAULT_TIMEOUT_MS = 30_000

export function renderRequestControlPlan({
  catalogPath,
  catalog,
  selectedTargets,
  profileId,
  networkCohortId,
  routeId,
  cookieReplayMode,
  storageStatePath,
  storageStateCookieCount,
  seedCookieCount,
  listOnly,
  dryRun
}) {
  const mode = listOnly ? 'list' : dryRun ? 'dry-run' : 'live'
  const lines = [
    '# Request-Control Lane',
    '',
    `- Catalog: \`${catalogPath}\``,
    `- Suite version: \`${catalog.suiteVersion}\``,
    `- Route ID: \`${routeId}\``,
    `- Profile ID: \`${profileId}\``,
    `- Network cohort ID: \`${networkCohortId}\``,
    `- Cookie replay: \`${cookieReplayMode}\``,
    `- Storage state: \`${storageStatePath ?? '-'}\``,
    `- Storage-state cookies: \`${storageStateCookieCount ?? 0}\``,
    `- Applicable seed cookies: \`${seedCookieCount}\``,
    `- Mode: \`${mode}\``,
    ''
  ]

  if (selectedTargets.length === 0) {
    lines.push('No targets selected.')
    lines.push('')
    return `${lines.join('\n')}\n`
  }

  lines.push('| Target | Vendor | Proxy required | Enabled | Approval | Notes |')
  lines.push('| --- | --- | --- | --- | --- | --- |')
  for (const target of selectedTargets) {
    lines.push(
      `| ${target.id} | ${target.vendor} | ${target.requiresProxy ? 'yes' : 'no'} | ${target.enabled ? 'yes' : 'no'} | ${target.approvalStatus} | ${target.notes || '-'} |`
    )
  }
  lines.push('')

  return `${lines.join('\n')}\n`
}

export function renderRequestControlSummary(report) {
  const lines = [
    '# Request-Control Summary',
    '',
    `- Run ID: \`${report.runId}\``,
    `- Run family: \`${report.runFamily}\``,
    `- Suite version: \`${report.suiteVersion}\``,
    `- Route ID: \`${report.routeId}\``,
    `- Profile ID: \`${report.profileId}\``,
    `- Network cohort ID: \`${report.networkCohortId}\``,
    `- Proxy mode: \`${report.proxyMode}\``,
    `- Cookie replay: \`${report.cookieReplayMode ?? 'none'}\``,
    `- Storage state: \`${report.storageStatePath ?? '-'}\``,
    `- Storage-state cookies: \`${report.storageStateCookieCount ?? 0}\``,
    `- Applicable seed cookies: \`${report.seedCookieCount ?? 0}\``,
    ''
  ]

  lines.push('| Target | Status | HTTP | Challenge | Redirects | Cookies | Final URL |')
  lines.push('| --- | --- | --- | --- | --- | --- | --- |')
  for (const target of report.targets) {
    lines.push(
      `| ${target.id} | ${target.status} | ${target.responseStatus ?? '-'} | ${formatChallengeIndicators(target.challengeIndicators)} | ${target.redirectCount ?? 0} | ${target.cookieCount ?? 0} | ${target.finalUrl ?? target.url} |`
    )
  }
  lines.push('')

  return `${lines.join('\n')}\n`
}

function formatChallengeIndicators(indicators = []) {
  if (!Array.isArray(indicators) || indicators.length === 0) {
    return 'none'
  }
  return indicators.join(', ')
}

export function parseHtmlSnapshot(html) {
  const safeHtml = typeof html === 'string' ? html : ''
  const normalized = safeHtml
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')

  return {
    title: decodeHtmlEntities(extractFirstMatch(normalized, /<title[^>]*>([\s\S]*?)<\/title>/i)),
    heading: decodeHtmlEntities(
      extractFirstMatch(normalized, /<(h1|h2)\b[^>]*>([\s\S]*?)<\/\1>/i, 2)
    ),
    bodyText: decodeHtmlEntities(
      normalized
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .replace(/\s+([.,!?;:])/g, '$1')
        .trim()
    )
  }
}

function extractFirstMatch(value, regex, groupIndex = 1) {
  const match = regex.exec(value)
  return match?.[groupIndex]?.trim() ?? ''
}

function decodeHtmlEntities(value) {
  return value
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
}

export function splitCombinedSetCookieHeader(headerValue) {
  if (typeof headerValue !== 'string' || headerValue.trim().length === 0) {
    return []
  }

  const cookies = []
  let current = ''
  let inExpires = false

  for (let index = 0; index < headerValue.length; index += 1) {
    const char = headerValue[index]
    const nextSlice = headerValue.slice(index)

    if (!inExpires && /^expires=/i.test(nextSlice)) {
      inExpires = true
    }

    if (char === ';' && inExpires) {
      inExpires = false
    }

    if (char === ',' && !inExpires) {
      const remainder = headerValue.slice(index + 1)
      if (/^\s*[!#$%&'*+\-.^_`|~0-9A-Za-z]+=/.test(remainder)) {
        cookies.push(current.trim())
        current = ''
        continue
      }
    }

    current += char
  }

  if (current.trim()) {
    cookies.push(current.trim())
  }

  return cookies
}

function extractSetCookieHeaders(headers) {
  if (typeof headers?.getSetCookie === 'function') {
    return headers.getSetCookie()
  }

  const combined = headers?.get?.('set-cookie')
  return splitCombinedSetCookieHeader(combined)
}

function parseSetCookie(cookieHeader, requestUrl) {
  if (typeof cookieHeader !== 'string' || cookieHeader.trim().length === 0) {
    return null
  }

  const url = new URL(requestUrl)
  const segments = cookieHeader.split(';').map(segment => segment.trim())
  const [nameValue, ...attributeSegments] = segments
  const equalsIndex = nameValue.indexOf('=')
  if (equalsIndex <= 0) {
    return null
  }

  const name = nameValue.slice(0, equalsIndex).trim()
  const value = nameValue.slice(equalsIndex + 1)
  let domain = url.hostname
  let pathValue = '/'
  let secure = false

  for (const attribute of attributeSegments) {
    const [rawKey, ...rawRest] = attribute.split('=')
    const key = rawKey.trim().toLowerCase()
    const attrValue = rawRest.join('=').trim()

    if (key === 'domain' && attrValue) {
      domain = attrValue.replace(/^\./, '').toLowerCase()
    } else if (key === 'path' && attrValue) {
      pathValue = attrValue
    } else if (key === 'secure') {
      secure = true
    }
  }

  return {
    name,
    value,
    domain,
    path: pathValue,
    secure
  }
}

function upsertCookie(cookieJar, cookie) {
  const key = `${cookie.name}|${cookie.domain}|${cookie.path}`
  cookieJar.set(key, cookie)
}

export function normalizeRequestControlSeedCookie(cookie) {
  if (!cookie || typeof cookie !== 'object') {
    return null
  }

  const name =
    typeof cookie.name === 'string' && cookie.name.trim().length > 0
      ? cookie.name.trim()
      : null
  const value = typeof cookie.value === 'string' ? cookie.value : null
  const domain =
    typeof cookie.domain === 'string' && cookie.domain.trim().length > 0
      ? cookie.domain.trim().replace(/^\./, '').toLowerCase()
      : null

  if (!name || value === null || !domain) {
    return null
  }

  return {
    name,
    value,
    domain,
    path:
      typeof cookie.path === 'string' && cookie.path.trim().length > 0
        ? cookie.path.trim()
        : '/',
    secure: cookie.secure === true
  }
}

export function normalizeRequestControlSeedCookies(cookies = []) {
  if (!Array.isArray(cookies)) {
    return []
  }

  return cookies
    .map(cookie => normalizeRequestControlSeedCookie(cookie))
    .filter(Boolean)
}

export async function loadRequestControlSeedCookies(filePath) {
  if (!filePath) {
    return []
  }

  const storageState = await loadExternalStorageState(filePath)
  return normalizeRequestControlSeedCookies(storageState?.cookies)
}

export function selectRequestControlSeedCookiesForUrl(cookies = [], requestUrl) {
  if (typeof requestUrl !== 'string' || requestUrl.trim().length === 0) {
    return []
  }

  return normalizeRequestControlSeedCookies(cookies).filter(cookie => {
    const url = new URL(requestUrl)
    if (!domainMatches(url.hostname, cookie.domain)) {
      return false
    }
    if (!url.pathname.startsWith(cookie.path)) {
      return false
    }
    if (cookie.secure && url.protocol !== 'https:') {
      return false
    }
    return true
  })
}

export function seedRequestControlCookieJar(cookieJar, cookies = [], requestUrl) {
  const normalized = selectRequestControlSeedCookiesForUrl(cookies, requestUrl)
  for (const cookie of normalized) {
    upsertCookie(cookieJar, cookie)
  }
  return normalized
}

function buildCookieHeader(cookieJar, requestUrl) {
  if (cookieJar.size === 0) {
    return null
  }

  const url = new URL(requestUrl)
  const applicable = []

  for (const cookie of cookieJar.values()) {
    if (!domainMatches(url.hostname, cookie.domain)) {
      continue
    }
    if (!url.pathname.startsWith(cookie.path)) {
      continue
    }
    if (cookie.secure && url.protocol !== 'https:') {
      continue
    }
    applicable.push(`${cookie.name}=${cookie.value}`)
  }

  return applicable.length > 0 ? applicable.join('; ') : null
}

function domainMatches(hostname, domain) {
  const normalizedHostname = hostname.toLowerCase()
  const normalizedDomain = domain.toLowerCase()
  return (
    normalizedHostname === normalizedDomain ||
    normalizedHostname.endsWith(`.${normalizedDomain}`)
  )
}

function getTrackedResponseHeaders(headers) {
  const trackedKeys = ['content-type', 'server', 'location', 'cf-ray', 'set-cookie']
  return Object.fromEntries(
    trackedKeys
      .map(key => [key, key === 'set-cookie' ? extractSetCookieHeaders(headers) : headers.get(key)])
      .filter(([, value]) =>
        Array.isArray(value) ? value.length > 0 : typeof value === 'string' && value.length > 0
      )
  )
}

export async function runRequestControlTarget(target, options = {}) {
  const startedAt = new Date().toISOString()
  const timeoutMs = normalizePositiveInteger(options.timeoutMs, target.timeoutMs ?? DEFAULT_TIMEOUT_MS)
  const redirectLimit = normalizePositiveInteger(options.maxRedirects, MAX_REDIRECTS)
  const cookieJar = new Map()
  const redirectChain = []
  const storageStateCookieCount = normalizeRequestControlSeedCookies(
    options.seedCookies
  ).length
  const seedCookies = seedRequestControlCookieJar(cookieJar, options.seedCookies, target.url)

  let currentUrl = target.url
  let finalResponse = null

  try {
    for (let redirectCount = 0; redirectCount <= redirectLimit; redirectCount += 1) {
      const cookieHeader = buildCookieHeader(cookieJar, currentUrl)
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), timeoutMs)

      let response
      try {
        response = await fetch(currentUrl, {
          method: 'GET',
          redirect: 'manual',
          headers: {
            'cache-control': 'no-cache',
            pragma: 'no-cache',
            ...(cookieHeader ? { cookie: cookieHeader } : {})
          },
          signal: controller.signal
        })
      } finally {
        clearTimeout(timeout)
      }

      const setCookieHeaders = extractSetCookieHeaders(response.headers)
      for (const cookieHeaderValue of setCookieHeaders) {
        const parsedCookie = parseSetCookie(cookieHeaderValue, currentUrl)
        if (parsedCookie) {
          upsertCookie(cookieJar, parsedCookie)
        }
      }

      const location = response.headers.get('location')
      const entry = {
        url: currentUrl,
        status: response.status,
        location: location ? new URL(location, currentUrl).href : null
      }
      redirectChain.push(entry)

      if (
        location &&
        [301, 302, 303, 307, 308].includes(response.status)
      ) {
        currentUrl = new URL(location, currentUrl).href
        continue
      }

      finalResponse = response
      break
    }

    if (!finalResponse) {
      throw new Error(`Request-control exceeded redirect limit (${redirectLimit}).`)
    }

    const bodyText = await finalResponse.text()
    const snapshot = parseHtmlSnapshot(bodyText)
    const challengeIndicators = compileChallengePatterns(target)
      .filter(candidate =>
        candidate.regex.test([snapshot.title, snapshot.heading, snapshot.bodyText].join('\n'))
      )
      .map(candidate => candidate.id)

    return {
      id: target.id,
      label: target.label,
      vendor: target.vendor,
      url: target.url,
      status: 'ok',
      startedAt,
      finishedAt: new Date().toISOString(),
      finalUrl: currentUrl,
      responseStatus: finalResponse.status,
      redirectChain,
      redirectCount: Math.max(0, redirectChain.length - 1),
      challengeIndicators,
      title: snapshot.title,
      heading: snapshot.heading,
      bodySnippet: snapshot.bodyText.slice(0, 2_000),
      storageStateCookieCount,
      seedCookieCount: seedCookies.length,
      seedCookieNames: seedCookies.map(cookie => cookie.name),
      cookieCount: cookieJar.size,
      cookieNames: [...cookieJar.values()].map(cookie => cookie.name),
      responseHeaders: getTrackedResponseHeaders(finalResponse.headers)
    }
  } catch (error) {
    return {
      id: target.id,
      label: target.label,
      vendor: target.vendor,
      url: target.url,
      status: 'error',
      startedAt,
      finishedAt: new Date().toISOString(),
      finalUrl: currentUrl,
      redirectChain,
      redirectCount: Math.max(0, redirectChain.length - 1),
      challengeIndicators: [],
      storageStateCookieCount,
      seedCookieCount: seedCookies.length,
      seedCookieNames: seedCookies.map(cookie => cookie.name),
      cookieCount: cookieJar.size,
      cookieNames: [...cookieJar.values()].map(cookie => cookie.name),
      error: error instanceof Error ? error.message : String(error)
    }
  }
}

function normalizePositiveInteger(value, fallback) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.floor(value)
  }

  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number.parseInt(value, 10)
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed
    }
  }

  return fallback
}

async function main() {
  const cliArgs = parseCliArgs(process.argv.slice(2))
  const catalogPath = await resolveExternalBenchmarkCatalogPath(cliArgs.config)
  const catalog = await loadExternalBenchmarkCatalog(catalogPath)
  const selectedTargets = selectExternalTargets(catalog, {
    targetIds: cliArgs.target ?? cliArgs.targets,
    includeDisabled: cliArgs.includeDisabled === true
  })
  const dryRun = cliArgs.dryRun === true
  const listOnly = cliArgs.list === true
  const profileId = cliArgs.profileId ?? DEFAULT_PROFILE_ID
  const networkCohortId = cliArgs.networkCohortId ?? DEFAULT_NETWORK_COHORT_ID
  const routeId = cliArgs.routeId ?? REQUEST_CONTROL_ROUTE_ID
  const proxyConfig = await resolveExternalProxyConfig(cliArgs)
  const storageStatePath = resolveExternalStorageStatePath(cliArgs.storageState)
  const storageStateCookies = await loadRequestControlSeedCookies(storageStatePath)
  const cookieReplayMode = storageStatePath ? 'storage-state' : 'none'
  const applicableSeedCookieCount = selectedTargets.reduce(
    (maxCount, target) =>
      Math.max(
        maxCount,
        selectRequestControlSeedCookiesForUrl(storageStateCookies, target.url).length
      ),
    0
  )

  const plan = renderRequestControlPlan({
    catalogPath,
    catalog,
    selectedTargets,
    profileId,
    networkCohortId,
    routeId,
    cookieReplayMode,
    storageStatePath,
    storageStateCookieCount: storageStateCookies.length,
    seedCookieCount: applicableSeedCookieCount,
    listOnly,
    dryRun
  })

  if (listOnly || dryRun) {
    console.log(plan)
    return
  }

  if (selectedTargets.length === 0) {
    throw new Error('No request-control targets selected.')
  }

  if (proxyConfig.hasProxyServer) {
    throw new Error(
      'Request-control proxy support is not implemented yet. Re-run with `--no-proxy` or clear the BENCHMARK_PROXY_* settings.'
    )
  }

  validateExternalLiveTargets(selectedTargets)

  const runContext = await createBenchmarkRunContext({
    artifactsRoot: externalArtifactsRoot,
    runFamily: cliArgs.runFamily,
    runId: cliArgs.runId,
    suiteVersion: REQUEST_CONTROL_SUITE_VERSION,
    routeId,
    profileId,
    networkCohortId,
    scenarioKey: REQUEST_CONTROL_SCENARIO_KEY
  })

  recordTimelineEvent(runContext.timeline, 'request-control.started', {
    targetCount: selectedTargets.length
  })

  const targetResults = []
  for (const target of selectedTargets) {
    const targetDir = path.join(runContext.runDir, target.id)
    await fs.mkdir(targetDir, { recursive: true })

    if (target.requiresProxy) {
      const skipped = {
        id: target.id,
        label: target.label,
        vendor: target.vendor,
        url: target.url,
        status: 'skipped',
        reason: 'request-control proxy support is not implemented yet',
        challengeIndicators: [],
        redirectChain: [],
        redirectCount: 0,
        cookieCount: 0,
        cookieNames: []
      }
      targetResults.push(skipped)
      await writeJsonFile(path.join(targetDir, 'result.json'), skipped)
      continue
    }

    recordTimelineEvent(runContext.timeline, 'request-control.target.started', {
      targetId: target.id,
      storageStateCookieCount: storageStateCookies.length,
      seedCookieCount: selectRequestControlSeedCookiesForUrl(
        storageStateCookies,
        target.url
      ).length
    })

    const result = await runRequestControlTarget(target, {
      timeoutMs: cliArgs.timeoutMs,
      seedCookies: storageStateCookies
    })
    targetResults.push(result)
    await writeJsonFile(path.join(targetDir, 'result.json'), result)

    recordTimelineEvent(runContext.timeline, 'request-control.target.finished', {
      targetId: target.id,
      status: result.status,
      responseStatus: result.responseStatus ?? null,
      challengeIndicators: result.challengeIndicators
    })
  }

  const report = {
    ...runContext.metadata,
    proxyMode: 'direct-only',
    cookieReplayMode,
    storageStatePath,
    storageStateCookieCount: storageStateCookies.length,
    seedCookieCount: applicableSeedCookieCount,
    environment: runContext.environment,
    timeline: runContext.timeline,
    targets: targetResults
  }

  await writeEnvironmentSnapshot(runContext.runDir, runContext.environment)
  await writeJsonFile(path.join(runContext.runDir, 'report.json'), report)
  await writeTextFile(
    path.join(runContext.runDir, 'summary.md'),
    renderRequestControlSummary(report)
  )

  console.log(
    `Request-control report written to ${path.join(runContext.runDir, 'report.json')}`
  )
  console.log(
    `Request-control summary written to ${path.join(runContext.runDir, 'summary.md')}`
  )
}

if (process.argv[1] && path.resolve(process.argv[1]) === scriptPath) {
  await main()
}
