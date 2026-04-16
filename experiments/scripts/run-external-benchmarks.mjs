import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { chromium } from 'playwright'

import { stealth } from '../../dist/index.js'
import {
  DEFAULT_NETWORK_COHORT_ID,
  DEFAULT_PROFILE_ID,
  createBenchmarkRunContext,
  parseCliArgs,
  projectRoot,
  recordTimelineEvent,
  writeEnvironmentSnapshot,
  writeJsonFile,
  writeTextFile
} from './benchmark-harness.mjs'

const scriptPath = fileURLToPath(import.meta.url)
const scriptDir = path.dirname(scriptPath)
export const localCatalogPath = path.join(scriptDir, 'external-benchmark-targets.local.json')
export const defaultCatalogPath = path.join(
  scriptDir,
  'external-benchmark-targets.example.json'
)
export const localDotEnvPath = path.join(projectRoot, '.env.local')
export const exampleDotEnvPath = path.join(projectRoot, '.env.example')

export const externalArtifactsRoot = path.join(
  path.dirname(path.dirname(scriptPath)),
  'artifacts',
  'external-benchmarks'
)

export const EXTERNAL_SUITE_VERSION = 'external-target-suite-v1'
export const EXTERNAL_ROUTE_ID = 'external-target-suite-v1'
export const EXTERNAL_SCENARIO_KEY = 'external__headless__default__context'
const defaultDotEnvPaths = [
  path.join(projectRoot, '.env'),
  localDotEnvPath
]

const defaultChallengePatterns = [
  { id: 'captcha', pattern: /captcha|verify you are human/i },
  {
    id: 'cloudflare',
    pattern:
      /just a moment|attention required|performing security verification|enable javascript and cookies to continue|выполнение проверки безопасности|веб-сайт проверяет, что вы не бот|эта страница отображается, пока веб-сайт проверяет, что вы не бот/i
  },
  {
    id: 'datadome',
    pattern:
      /(?:datadome.{0,80}(?:protection|blocked|ad blocker|javascript|bloqueur))|(?:(?:protection|blocked).{0,80}datadome)|(?:page de protection.{0,40}datadome)/i
  },
  { id: 'blocked', pattern: /access denied|temporarily blocked|forbidden/i }
]

export async function loadExternalBenchmarkCatalog(catalogPath = defaultCatalogPath) {
  const contents = await fs.readFile(catalogPath, 'utf8')
  const parsed = JSON.parse(contents)
  const targets = Array.isArray(parsed.targets)
    ? parsed.targets.map(target => normalizeTarget(target))
    : []

  return {
    catalogPath,
    suiteVersion: String(parsed.suiteVersion ?? EXTERNAL_SUITE_VERSION),
    routeId: String(parsed.routeId ?? EXTERNAL_ROUTE_ID),
    targets
  }
}

export async function saveExternalBenchmarkCatalog(catalogPath, catalog) {
  const serializable = {
    suiteVersion: catalog.suiteVersion,
    routeId: catalog.routeId,
    targets: catalog.targets.map(target => ({
      id: target.id,
      label: target.label,
      vendor: target.vendor,
      url: target.url,
      enabled: target.enabled,
      approvalStatus: target.approvalStatus,
      owner: target.owner,
      proxyCohortId: target.proxyCohortId,
      requiresProxy: target.requiresProxy,
      interactionProfile: target.interactionProfile,
      settleMs: target.settleMs,
      timeoutMs: target.timeoutMs,
      notes: target.notes,
      tags: target.tags,
      challengePatterns: target.challengePatterns
    }))
  }

  const tempPath = `${catalogPath}.tmp-${process.pid}-${Date.now()}`
  await fs.writeFile(tempPath, JSON.stringify(serializable, null, 2))
  await fs.rename(tempPath, catalogPath)
}

export async function resolveExternalBenchmarkCatalogPath(requestedPath) {
  if (typeof requestedPath === 'string' && requestedPath.trim().length > 0) {
    return requestedPath
  }

  try {
    await fs.access(localCatalogPath)
    return localCatalogPath
  } catch {
    return defaultCatalogPath
  }
}

export async function createLocalExternalBenchmarkCatalog(options = {}) {
  const catalogPath = options.catalogPath ?? localCatalogPath
  const examplePath = options.examplePath ?? defaultCatalogPath

  try {
    await fs.access(catalogPath)
    return {
      created: false,
      catalogPath
    }
  } catch {
    await fs.copyFile(examplePath, catalogPath)
    return {
      created: true,
      catalogPath
    }
  }
}

export async function createLocalExternalBenchmarkEnv(options = {}) {
  const envPath = options.envPath ?? localDotEnvPath
  const examplePath = options.examplePath ?? exampleDotEnvPath

  try {
    await fs.access(envPath)
    return {
      created: false,
      envPath
    }
  } catch {
    await fs.copyFile(examplePath, envPath)
    return {
      created: true,
      envPath
    }
  }
}

export async function updateExternalBenchmarkEnv(envPath, updates = {}) {
  let contents = ''
  try {
    contents = await fs.readFile(envPath, 'utf8')
  } catch (error) {
    if (!error || typeof error !== 'object' || !('code' in error) || error.code !== 'ENOENT') {
      throw error
    }
  }

  const trackedKeys = new Set(Object.keys(updates))
  const nextLines = []
  const seenKeys = new Set()

  for (const line of contents.split(/\r?\n/)) {
    const separatorIndex = line.indexOf('=')
    if (separatorIndex === -1) {
      nextLines.push(line)
      continue
    }

    const key = line.slice(0, separatorIndex).trim()
    if (!trackedKeys.has(key)) {
      nextLines.push(line)
      continue
    }

    seenKeys.add(key)
    const nextValue = updates[key]
    if (typeof nextValue !== 'string' || nextValue.trim().length === 0) {
      continue
    }
    nextLines.push(`${key}=${nextValue}`)
  }

  for (const [key, value] of Object.entries(updates)) {
    if (seenKeys.has(key)) {
      continue
    }
    if (typeof value !== 'string' || value.trim().length === 0) {
      continue
    }
    nextLines.push(`${key}=${value}`)
  }

  const normalizedLines = trimTrailingEmptyLines(nextLines)
  const fileContents = `${normalizedLines.join('\n')}\n`
  const tempPath = `${envPath}.tmp-${process.pid}-${Date.now()}`
  await fs.writeFile(tempPath, fileContents)
  await fs.rename(tempPath, envPath)
}

export async function loadExternalBenchmarkEnv(envPaths = defaultDotEnvPaths) {
  const loaded = {}

  for (const envPath of envPaths) {
    try {
      const contents = await fs.readFile(envPath, 'utf8')
      Object.assign(loaded, parseDotEnv(contents))
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
        continue
      }
      throw error
    }
  }

  return loaded
}

export async function resolveExternalProxyConfig(cliArgs = {}) {
  if (cliArgs.noProxy === true) {
    return {
      proxyServer: null,
      proxyUsername: null,
      proxyPassword: null,
      proxyCohortId: null,
      hasProxyServer: false
    }
  }

  const fileEnv = await loadExternalBenchmarkEnv()
  const proxyServer =
    cliArgs.proxyServer ??
    process.env.BENCHMARK_PROXY_SERVER ??
    fileEnv.BENCHMARK_PROXY_SERVER ??
    null
  const proxyUsername =
    cliArgs.proxyUsername ??
    process.env.BENCHMARK_PROXY_USERNAME ??
    fileEnv.BENCHMARK_PROXY_USERNAME ??
    undefined
  const proxyPassword =
    cliArgs.proxyPassword ??
    process.env.BENCHMARK_PROXY_PASSWORD ??
    fileEnv.BENCHMARK_PROXY_PASSWORD ??
    undefined
  const proxyCohortId =
    cliArgs.proxyCohortId ??
    process.env.BENCHMARK_PROXY_COHORT ??
    fileEnv.BENCHMARK_PROXY_COHORT ??
    null

  return {
    proxyServer: normalizePlaceholderString(proxyServer),
    proxyUsername: normalizePlaceholderString(proxyUsername),
    proxyPassword: normalizePlaceholderString(proxyPassword),
    proxyCohortId: normalizePlaceholderString(proxyCohortId),
    hasProxyServer: Boolean(normalizePlaceholderString(proxyServer))
  }
}

export function buildExternalLaunchProxyOptions(proxyConfig = {}) {
  if (!proxyConfig.proxyServer) {
    return {}
  }

  return {
    proxy: {
      server: proxyConfig.proxyServer,
      ...(typeof proxyConfig.proxyUsername === 'string'
        ? { username: proxyConfig.proxyUsername }
        : {}),
      ...(typeof proxyConfig.proxyPassword === 'string'
        ? { password: proxyConfig.proxyPassword }
        : {})
    }
  }
}

export async function detectExternalEnvStatus(envPath = localDotEnvPath) {
  try {
    await fs.access(envPath)
    return {
      envPath,
      envFilePresent: true
    }
  } catch {
    return {
      envPath,
      envFilePresent: false
    }
  }
}

export function normalizeTarget(target) {
  if (!target || typeof target !== 'object') {
    throw new Error('Expected every external benchmark target to be an object.')
  }

  if (!target.id || !target.url) {
    throw new Error('Each external benchmark target must include "id" and "url".')
  }

  return {
    id: String(target.id),
    label: String(target.label ?? target.id),
    vendor: String(target.vendor ?? 'unknown'),
    url: String(target.url),
    enabled: target.enabled !== false,
    approvalStatus: String(target.approvalStatus ?? 'planned'),
    owner: typeof target.owner === 'string' ? target.owner : null,
    proxyCohortId:
      typeof target.proxyCohortId === 'string' && target.proxyCohortId.trim().length > 0
        ? target.proxyCohortId
        : null,
    requiresProxy: target.requiresProxy === true,
    interactionProfile: normalizeExternalInteractionProfile(
      target.interactionProfile
    ),
    settleMs: normalizePositiveInteger(target.settleMs, 5_000),
    timeoutMs: normalizePositiveInteger(target.timeoutMs, 30_000),
    notes: String(target.notes ?? ''),
    tags: Array.isArray(target.tags) ? target.tags.map(value => String(value)) : [],
    challengePatterns: Array.isArray(target.challengePatterns)
      ? target.challengePatterns
          .filter(candidate => candidate?.id && candidate?.pattern)
          .map(candidate => ({
            id: String(candidate.id),
            pattern: String(candidate.pattern)
          }))
      : []
  }
}

export function selectExternalTargets(catalog, options = {}) {
  const requestedIds = normalizeList(options.targetIds)
  const includeDisabled = options.includeDisabled === true
  const selected = catalog.targets.filter(target => {
    if (!includeDisabled && !target.enabled) {
      return false
    }
    if (requestedIds.length === 0) {
      return true
    }
    return requestedIds.includes(target.id)
  })

  if (requestedIds.length > 0) {
    const foundIds = new Set(selected.map(target => target.id))
    const missing = requestedIds.filter(id => !foundIds.has(id))
    if (missing.length > 0) {
      throw new Error(`Unknown external benchmark target(s): ${missing.join(', ')}`)
    }
  }

  return selected
}

export function isPlaceholderExternalTarget(target) {
  try {
    const url = new URL(target.url)
    return url.hostname === 'example.invalid'
  } catch {
    return true
  }
}

export function isPlaceholderMetadataValue(value) {
  if (typeof value !== 'string') {
    return false
  }

  const normalized = value.trim().toLowerCase()
  if (!normalized) {
    return false
  }

  return (
    normalized === 'replace-me' ||
    normalized.startsWith('replace-with-') ||
    normalized.startsWith('replace_') ||
    normalized.startsWith('replace-')
  )
}

export function validateExternalLiveTargets(targets) {
  const disabledTargets = targets.filter(target => target.enabled !== true)
  if (disabledTargets.length > 0) {
    throw new Error(
      `Live external benchmark runs require enabled targets. Disabled target(s): ${disabledTargets
        .map(target => target.id)
        .join(', ')}`
    )
  }

  const placeholderTargets = targets.filter(target => isPlaceholderExternalTarget(target))
  if (placeholderTargets.length > 0) {
    throw new Error(
      `Live external benchmark runs require real approved URLs. Placeholder target(s): ${placeholderTargets
        .map(target => target.id)
        .join(', ')}`
      )
  }

  const unapprovedTargets = targets.filter(target => target.approvalStatus !== 'approved')
  if (unapprovedTargets.length > 0) {
    throw new Error(
      `Live external benchmark runs require approved targets. Unapproved target(s): ${unapprovedTargets
        .map(target => target.id)
        .join(', ')}`
    )
  }

  const missingProxyCohortTargets = targets.filter(
    target =>
      target.requiresProxy === true &&
      (!target.proxyCohortId || isPlaceholderMetadataValue(target.proxyCohortId))
  )
  if (missingProxyCohortTargets.length > 0) {
    throw new Error(
      `Live external benchmark runs require proxyCohortId for proxy-backed targets. Missing proxy cohort target(s): ${missingProxyCohortTargets
        .map(target => target.id)
        .join(', ')}`
    )
  }

  const missingOwnerTargets = targets.filter(
    target => !target.owner || isPlaceholderMetadataValue(target.owner)
  )
  if (missingOwnerTargets.length > 0) {
    throw new Error(
      `Live external benchmark runs require a real owner for each target. Missing owner target(s): ${missingOwnerTargets
        .map(target => target.id)
        .join(', ')}`
    )
  }
}

export function describeExternalTargetReadiness(target) {
  const issues = []
  if (target.enabled !== true) {
    issues.push('disabled')
  }
  if (target.approvalStatus !== 'approved') {
    issues.push(`approval-${target.approvalStatus}`)
  }
  if (!target.owner) {
    issues.push('owner-unset')
  } else if (isPlaceholderMetadataValue(target.owner)) {
    issues.push('owner-placeholder')
  }
  if (isPlaceholderExternalTarget(target)) {
    issues.push('placeholder-url')
  }
  if (target.requiresProxy === true && !target.proxyCohortId) {
    issues.push('proxy-cohort-unset')
  } else if (
    target.requiresProxy === true &&
    target.proxyCohortId &&
    isPlaceholderMetadataValue(target.proxyCohortId)
  ) {
    issues.push('proxy-cohort-placeholder')
  }

  return {
    targetId: target.id,
    liveReady: issues.length === 0,
    requiresProxy: target.requiresProxy === true,
    issues
  }
}

export function summarizeExternalCatalogReadiness(catalog) {
  const targetSummaries = catalog.targets.map(target => ({
    id: target.id,
    label: target.label,
    vendor: target.vendor,
    enabled: target.enabled,
    approvalStatus: target.approvalStatus,
    owner: target.owner,
    proxyCohortId: target.proxyCohortId,
    url: target.url,
    ...describeExternalTargetReadiness(target)
  }))

  return {
    catalogPath: catalog.catalogPath,
    suiteVersion: catalog.suiteVersion,
    routeId: catalog.routeId,
    totalTargets: targetSummaries.length,
    liveReadyTargets: targetSummaries.filter(target => target.liveReady).length,
    targetSummaries
  }
}

export function updateExternalBenchmarkTarget(catalog, targetId, updates = {}) {
  if (typeof targetId !== 'string' || targetId.trim().length === 0) {
    throw new Error('Expected a non-empty target id.')
  }

  let found = false
  const nextTargets = catalog.targets.map(target => {
    if (target.id !== targetId) {
      return target
    }

    found = true
    return normalizeTarget({
      ...target,
      ...updates,
      id: target.id
    })
  })

  if (!found) {
    throw new Error(`Unknown external benchmark target: ${targetId}`)
  }

  return {
    ...catalog,
    targets: nextTargets
  }
}

export function summarizeExternalRuntimeReadiness(catalogSummary, proxyConfig, envStatus = {}) {
  const targetSummaries = catalogSummary.targetSummaries.map(target => {
    const runtimeIssues = [...target.issues]
    if (target.liveReady && target.requiresProxy && !proxyConfig.hasProxyServer) {
      runtimeIssues.push('proxy-config-missing')
    }
    if (target.liveReady && target.requiresProxy && !proxyConfig.proxyCohortId) {
      runtimeIssues.push('proxy-cohort-unset')
    }
    if (
      target.liveReady &&
      target.requiresProxy &&
      target.proxyCohortId &&
      proxyConfig.proxyCohortId &&
      target.proxyCohortId !== proxyConfig.proxyCohortId
    ) {
      runtimeIssues.push('proxy-cohort-mismatch')
    }

    return {
      ...target,
      runReady: runtimeIssues.length === 0,
      runtimeIssues
    }
  })

  return {
    ...catalogSummary,
    proxyConfigured: proxyConfig.hasProxyServer,
    configuredProxyCohortId: proxyConfig.proxyCohortId,
    envPath: envStatus.envPath ?? localDotEnvPath,
    envFilePresent: envStatus.envFilePresent === true,
    runReadyTargets: targetSummaries.filter(target => target.runReady).length,
    targetSummaries
  }
}

export function filterExternalRuntimeReadinessSummary(summary, targetIds = []) {
  const normalizedTargetIds = normalizeList(targetIds)
  if (normalizedTargetIds.length === 0) {
    return summary
  }

  const filteredTargets = summary.targetSummaries.filter(target =>
    normalizedTargetIds.includes(target.id)
  )
  const foundIds = new Set(filteredTargets.map(target => target.id))
  const missingIds = normalizedTargetIds.filter(targetId => !foundIds.has(targetId))
  if (missingIds.length > 0) {
    throw new Error(`Unknown external benchmark target(s): ${missingIds.join(', ')}`)
  }

  return {
    ...summary,
    totalTargets: filteredTargets.length,
    liveReadyTargets: filteredTargets.filter(target => target.liveReady).length,
    runReadyTargets: filteredTargets.filter(target => target.runReady).length,
    targetSummaries: filteredTargets
  }
}

export function renderExternalCatalogValidation(summary) {
  const lines = [
    '# External Benchmark Catalog Validation',
    '',
    `- Catalog: \`${summary.catalogPath}\``,
    `- Suite version: \`${summary.suiteVersion}\``,
    `- Route ID: \`${summary.routeId}\``,
    `- Total targets: \`${summary.totalTargets}\``,
    `- Live-ready targets: \`${summary.liveReadyTargets}\``,
    `- Local env file: \`${summary.envFilePresent ? 'present' : 'missing'}\``,
    `- Local env path: \`${summary.envPath}\``,
    `- Proxy configured: \`${summary.proxyConfigured ? 'yes' : 'no'}\``,
    `- Proxy cohort: \`${summary.configuredProxyCohortId ?? 'none'}\``,
    `- Run-ready targets: \`${summary.runReadyTargets}\``,
    ''
  ]

  if (summary.targetSummaries.length === 0) {
    lines.push('No targets configured.')
    lines.push('')
    return `${lines.join('\n')}\n`
  }

  lines.push('| Target | Vendor | Enabled | Approval | Proxy | Cohort | Live-ready | Run-ready | Issues |')
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- |')
  for (const target of summary.targetSummaries) {
    lines.push(
      `| ${target.id} | ${target.vendor} | ${target.enabled ? 'yes' : 'no'} | ${target.approvalStatus} | ${target.requiresProxy ? 'required' : 'optional'} | ${target.proxyCohortId ?? '-'} | ${target.liveReady ? 'yes' : 'no'} | ${target.runReady ? 'yes' : 'no'} | ${target.runtimeIssues.length > 0 ? target.runtimeIssues.join(', ') : 'none'} |`
    )
  }
  lines.push('')

  const suggestedActions = buildExternalReadinessActions(summary)
  if (suggestedActions.length > 0) {
    lines.push('## Next Actions')
    lines.push('')
    for (const action of suggestedActions) {
      lines.push(`- ${action}`)
    }
    lines.push('')
  }

  return `${lines.join('\n')}\n`
}

export function renderExternalBenchmarkPlan({
  catalogPath,
  catalog,
  selectedTargets,
  profileId,
  networkCohortId,
  routeId,
  listOnly,
  dryRun,
  proxyServer
}) {
  const mode = listOnly ? 'list' : dryRun ? 'dry-run' : 'live'
  const lines = [
    '# External Benchmark Lane',
    '',
    `- Catalog: \`${catalogPath}\``,
    `- Suite version: \`${catalog.suiteVersion}\``,
    `- Route ID: \`${routeId}\``,
    `- Profile ID: \`${profileId}\``,
    `- Network cohort ID: \`${networkCohortId}\``,
    `- Mode: \`${mode}\``,
    `- Proxy server: \`${proxyServer ?? 'none'}\``,
    ''
  ]

  if (selectedTargets.length === 0) {
    lines.push('No targets selected.')
    lines.push('')
    return `${lines.join('\n')}\n`
  }

  lines.push('| Target | Vendor | Proxy | Interactions | Enabled | Notes |')
  lines.push('| --- | --- | --- | --- | --- | --- |')
  for (const target of selectedTargets) {
    lines.push(
      `| ${target.id} | ${target.vendor} | ${target.requiresProxy ? 'required' : 'optional'} | ${target.interactionProfile} | ${target.enabled ? 'yes' : 'no'} | ${target.notes || '-'} |`
    )
  }
  lines.push('')

  return `${lines.join('\n')}\n`
}

export function renderExternalBenchmarkSummary(report) {
  const lines = [
    '# External Benchmark Summary',
    '',
    `- Run ID: \`${report.runId}\``,
    `- Run family: \`${report.runFamily}\``,
    `- Suite version: \`${report.suiteVersion}\``,
    `- Route ID: \`${report.routeId}\``,
    `- Profile ID: \`${report.profileId}\``,
    `- Network cohort ID: \`${report.networkCohortId}\``,
    `- Proxy server: \`${report.proxyServer ?? 'none'}\``,
    `- Browser version: \`${report.environment.browserVersion ?? 'unknown'}\``,
    ''
  ]

  lines.push('| Target | Status | Vendor | Challenge | Interactions | Final URL |')
  lines.push('| --- | --- | --- | --- | --- | --- |')
  for (const target of report.targets) {
    lines.push(
      `| ${target.id} | ${target.status} | ${target.vendor} | ${formatChallengeIndicators(
        target.challengeIndicators
      )} | ${formatInteractionSummary(target.interactionSummary)} | ${target.finalUrl ?? target.url} |`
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

function formatInteractionSummary(summary) {
  if (!summary || summary.profile === 'none') {
    return 'none'
  }

  return `${summary.profile} (${summary.okCount}/${summary.stepCount} ok)`
}

export function normalizeExternalInteractionProfile(value) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return 'none'
  }

  const normalized = value.trim()
  if (normalized === 'context-probes-v1') {
    return normalized
  }

  return 'none'
}

export function buildExternalInteractionPlan(profile = 'none') {
  if (profile !== 'context-probes-v1') {
    return []
  }

  return [
    {
      id: 'cross-origin-iframe-probe',
      label: 'Inject a sandboxed cross-origin-like iframe probe'
    },
    {
      id: 'popup-probe',
      label: 'Open an about:blank popup probe'
    }
  ]
}

function normalizeList(value) {
  if (Array.isArray(value)) {
    return value.flatMap(entry => normalizeList(entry))
  }
  if (typeof value !== 'string') {
    return []
  }
  return value
    .split(',')
    .map(entry => entry.trim())
    .filter(Boolean)
}

function normalizePositiveInteger(value, fallback) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.floor(value)
  }
  return fallback
}

export function resolveExternalRuntimePath(filePath, cwd = projectRoot) {
  if (typeof filePath !== 'string' || filePath.trim().length === 0) {
    return null
  }

  return path.resolve(cwd, filePath)
}

export function resolveExternalStorageStatePath(filePath, cwd = projectRoot) {
  return resolveExternalRuntimePath(filePath, cwd)
}

export async function loadExternalStorageState(filePath) {
  if (!filePath) {
    return undefined
  }

  const contents = await fs.readFile(filePath, 'utf8')
  return JSON.parse(contents)
}

export async function saveExternalStorageState(context, filePath) {
  if (!filePath) {
    return null
  }

  await fs.mkdir(path.dirname(filePath), { recursive: true })
  await context.storageState({ path: filePath })
  return filePath
}

export function resolveExternalBrowserRuntimeOptions(cliArgs = {}, cwd = projectRoot) {
  const browserChannel =
    typeof cliArgs.browserChannel === 'string' &&
    cliArgs.browserChannel.trim().length > 0
      ? cliArgs.browserChannel.trim()
      : null

  return {
    headless: cliArgs.headless === 'false' ? false : true,
    browserChannel,
    executablePath: resolveExternalRuntimePath(cliArgs.executablePath, cwd),
    userDataDir: resolveExternalRuntimePath(cliArgs.userDataDir, cwd),
    storageStatePath: resolveExternalStorageStatePath(cliArgs.storageState, cwd),
    saveStorageStatePath: resolveExternalStorageStatePath(
      cliArgs.saveStorageState,
      cwd
    )
  }
}

export function buildExternalBrowserLaunchOptions(
  runtimeOptions = {},
  proxyConfig = {}
) {
  return {
    headless: runtimeOptions.headless !== false,
    ...(runtimeOptions.browserChannel
      ? { channel: runtimeOptions.browserChannel }
      : {}),
    ...(runtimeOptions.executablePath
      ? { executablePath: runtimeOptions.executablePath }
      : {}),
    ...buildExternalLaunchProxyOptions(proxyConfig)
  }
}

function parseDotEnv(contents) {
  const values = {}
  for (const line of contents.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) {
      continue
    }

    const separatorIndex = trimmed.indexOf('=')
    if (separatorIndex === -1) {
      continue
    }

    const key = trimmed.slice(0, separatorIndex).trim()
    let value = trimmed.slice(separatorIndex + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    values[key] = value
  }
  return values
}

function normalizePlaceholderString(value) {
  if (typeof value !== 'string') {
    return value ?? null
  }

  const trimmed = value.trim()
  if (!trimmed || isPlaceholderMetadataValue(trimmed)) {
    return null
  }

  return trimmed
}

function trimTrailingEmptyLines(lines) {
  const nextLines = [...lines]
  while (nextLines.length > 0 && nextLines[nextLines.length - 1].trim() === '') {
    nextLines.pop()
  }
  return nextLines
}

function buildExternalReadinessActions(summary) {
  const actions = []

  if (!summary.proxyConfigured || !summary.configuredProxyCohortId) {
    actions.push(
      `Set proxy runtime config: \`npm run benchmark:external:proxy -- --server <proxy-url> --cohort <proxy-cohort-id>\``
    )
  }

  for (const target of summary.targetSummaries) {
    if (target.runReady) {
      continue
    }

    const commandParts = [
      'npm run benchmark:external:target --',
      `--target ${target.id}`
    ]

    if (target.runtimeIssues.includes('placeholder-url')) {
      commandParts.push('--url https://owned-or-approved.example')
    }
    if (target.runtimeIssues.includes('disabled')) {
      commandParts.push('--enable true')
    }
    if (target.runtimeIssues.some(issue => issue.startsWith('approval-'))) {
      commandParts.push('--approval approved')
    }
    if (
      target.runtimeIssues.includes('owner-unset') ||
      target.runtimeIssues.includes('owner-placeholder')
    ) {
      commandParts.push('--owner <team-or-owner>')
    }
    if (
      target.runtimeIssues.includes('proxy-cohort-unset') ||
      target.runtimeIssues.includes('proxy-cohort-placeholder') ||
      target.runtimeIssues.includes('proxy-cohort-mismatch')
    ) {
      commandParts.push('--proxy-cohort <proxy-cohort-id>')
    }

    actions.push(`Prepare \`${target.id}\`: \`${commandParts.join(' ')}\``)
  }

  return actions
}

export function compileChallengePatterns(target) {
  const mergedPatterns = new Map(
    defaultChallengePatterns.map(candidate => [candidate.id, candidate.pattern.source])
  )

  for (const candidate of target.challengePatterns) {
    const nextSource = String(candidate.pattern)
    const currentSource = mergedPatterns.get(candidate.id)
    if (typeof currentSource === 'string' && currentSource.length > 0) {
      mergedPatterns.set(candidate.id, `(?:${currentSource})|(?:${nextSource})`)
      continue
    }
    mergedPatterns.set(candidate.id, nextSource)
  }

  return [...mergedPatterns.entries()].map(([id, source]) => ({
    id,
    regex: new RegExp(source, 'i')
  }))
}

export async function collectExternalPageSnapshot(page) {
  return await page.evaluate(() => ({
    title: document.title,
    bodyText: document.body?.innerText ?? '',
    heading:
      document.querySelector('h1, h2, [role="heading"]')?.textContent?.trim() ?? ''
  }))
}

export function detectExternalChallengeIndicators(target, snapshot) {
  const combinedText = [snapshot.title, snapshot.heading, snapshot.bodyText]
    .filter(Boolean)
    .join('\n')

  return compileChallengePatterns(target)
    .filter(candidate => candidate.regex.test(combinedText))
    .map(candidate => candidate.id)
}

function summarizeInteractionResults(profile, results) {
  const stepCount = Array.isArray(results) ? results.length : 0
  const okCount = Array.isArray(results)
    ? results.filter(result => result.status === 'ok').length
    : 0

  return {
    profile,
    stepCount,
    okCount,
    failedStepIds: Array.isArray(results)
      ? results
          .filter(result => result.status !== 'ok')
          .map(result => result.id)
      : []
  }
}

async function ensureExternalInteractionArtifactsDir(targetDir) {
  const artifactsDir = path.join(targetDir, 'interactions')
  await fs.mkdir(artifactsDir, { recursive: true })
  return artifactsDir
}

function createInteractionArtifactBasename(stepIndex, stepId) {
  return `${String(stepIndex + 1).padStart(2, '0')}-${stepId}`
}

async function writeExternalInteractionResultArtifact(
  artifactsDir,
  stepIndex,
  result
) {
  const basename = createInteractionArtifactBasename(stepIndex, result.id)
  const artifactPath = path.join(artifactsDir, `${basename}.json`)
  await writeJsonFile(artifactPath, result)
  return path.relative(path.dirname(artifactsDir), artifactPath)
}

async function collectExternalContextSnapshot(frame) {
  return await frame.evaluate(async () => {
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
      href: location.href,
      origin: location.origin,
      title: document.title,
      userAgent: navigator.userAgent,
      hasHeadlessChrome: navigator.userAgent.includes('HeadlessChrome'),
      webdriver: navigator.webdriver,
      languages: navigator.languages,
      uaData
    }
  })
}

async function runCrossOriginIframeProbe(page, options = {}) {
  const probeId = `pw-stealth-external-cross-origin-${Date.now()}`
  await page.evaluate(id => {
    const iframe = document.createElement('iframe')
    iframe.dataset.stealthExternalProbe = id
    iframe.setAttribute('sandbox', 'allow-scripts')
    iframe.srcdoc =
      '<!doctype html><html><head><title>Cross-Origin Probe</title></head><body><p>probe</p></body></html>'
    document.body.appendChild(iframe)
  }, probeId)

  const frameHandle = await page.waitForSelector(
    `iframe[data-stealth-external-probe="${probeId}"]`,
    {
      timeout: 5_000
    }
  )
  const frame = await frameHandle.contentFrame()
  if (!frame) {
    throw new Error('Cross-origin iframe probe did not expose a frame handle.')
  }

  const snapshot = await collectExternalContextSnapshot(frame)
  let screenshotPath = null
  if (options.artifactsDir) {
    const basename = createInteractionArtifactBasename(
      options.stepIndex ?? 0,
      'cross-origin-iframe-probe'
    )
    const artifactPath = path.join(options.artifactsDir, `${basename}.png`)
    await page.screenshot({
      path: artifactPath,
      fullPage: true
    })
    screenshotPath = path.relative(path.dirname(options.artifactsDir), artifactPath)
  }

  return {
    id: 'cross-origin-iframe-probe',
    status: 'ok',
    snapshot,
    screenshotPath
  }
}

async function runPopupProbe(page, options = {}) {
  const popupPromise = page.waitForEvent('popup', { timeout: 5_000 })
  const opened = await page.evaluate(() => {
    const popup = window.open(
      'about:blank',
      '__pw_stealth_external_probe_popup__',
      'popup,width=480,height=320'
    )
    return popup !== null
  })

  if (!opened) {
    throw new Error('Popup probe was blocked by the page or browser.')
  }

  const popup = await popupPromise
  await popup.waitForLoadState('domcontentloaded', { timeout: 5_000 })
  const snapshot = await collectExternalContextSnapshot(popup)
  let screenshotPath = null
  if (options.artifactsDir) {
    const basename = createInteractionArtifactBasename(
      options.stepIndex ?? 0,
      'popup-probe'
    )
    const artifactPath = path.join(options.artifactsDir, `${basename}.png`)
    await popup.screenshot({
      path: artifactPath,
      fullPage: true
    })
    screenshotPath = path.relative(path.dirname(options.artifactsDir), artifactPath)
  }
  await popup.close().catch(() => {})

  return {
    id: 'popup-probe',
    status: 'ok',
    snapshot,
    screenshotPath
  }
}

export async function runExternalInteractionProfile(page, target, options = {}) {
  const steps = buildExternalInteractionPlan(target.interactionProfile)
  const results = []
  const artifactsDir = options.targetDir
    ? await ensureExternalInteractionArtifactsDir(options.targetDir)
    : null

  for (const [stepIndex, step] of steps.entries()) {
    const startedAt = new Date().toISOString()

    try {
      const result =
        step.id === 'cross-origin-iframe-probe'
          ? await runCrossOriginIframeProbe(page, {
              artifactsDir,
              stepIndex
            })
          : step.id === 'popup-probe'
            ? await runPopupProbe(page, {
                artifactsDir,
                stepIndex
              })
            : {
                id: step.id,
                status: 'error',
                error: `Unsupported external interaction step: ${step.id}`
              }

      const completedResult = {
        ...result,
        label: step.label,
        startedAt,
        finishedAt: new Date().toISOString()
      }
      if (artifactsDir) {
        completedResult.resultPath = await writeExternalInteractionResultArtifact(
          artifactsDir,
          stepIndex,
          completedResult
        )
      }
      results.push(completedResult)
    } catch (error) {
      const failedResult = {
        id: step.id,
        label: step.label,
        status: 'error',
        startedAt,
        finishedAt: new Date().toISOString(),
        error: error instanceof Error ? error.message : String(error)
      }
      if (artifactsDir) {
        failedResult.resultPath = await writeExternalInteractionResultArtifact(
          artifactsDir,
          stepIndex,
          failedResult
        )
      }
      results.push(failedResult)
    }
  }

  return results
}

export async function runExternalTarget(page, target, options = {}) {
  const startedAt = new Date().toISOString()

  try {
    await page.goto(target.url, {
      waitUntil: 'domcontentloaded',
      timeout: target.timeoutMs
    })
    await page.waitForTimeout(target.settleMs)

    const snapshot = await collectExternalPageSnapshot(page)
    const challengeIndicators = detectExternalChallengeIndicators(target, snapshot)
    const interactionResults = await runExternalInteractionProfile(page, target, options)
    const interactionSummary = summarizeInteractionResults(
      target.interactionProfile,
      interactionResults
    )

    return {
      id: target.id,
      label: target.label,
      vendor: target.vendor,
      url: target.url,
      status: 'ok',
      startedAt,
      finishedAt: new Date().toISOString(),
      finalUrl: page.url(),
      title: snapshot.title,
      heading: snapshot.heading,
      challengeIndicators,
      interactionProfile: target.interactionProfile,
      interactionResults,
      interactionSummary,
      bodySnippet: snapshot.bodyText.slice(0, 2_000)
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
      error: error instanceof Error ? error.message : String(error),
      challengeIndicators: [],
      interactionProfile: target.interactionProfile,
      interactionResults: [],
      interactionSummary: summarizeInteractionResults(
        target.interactionProfile,
        []
      )
    }
  }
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
  const routeId = cliArgs.routeId ?? catalog.routeId ?? EXTERNAL_ROUTE_ID
  const proxyConfig = await resolveExternalProxyConfig(cliArgs)
  const { proxyServer, proxyUsername, proxyPassword } = proxyConfig
  const runtimeOptions = resolveExternalBrowserRuntimeOptions(cliArgs)

  const plan = renderExternalBenchmarkPlan({
    catalogPath,
    catalog,
    selectedTargets,
    profileId,
    networkCohortId,
    routeId,
    listOnly,
    dryRun,
    proxyServer
  })

  if (listOnly || dryRun) {
    console.log(plan)
    return
  }

  if (selectedTargets.length === 0) {
    throw new Error('No external benchmark targets selected.')
  }

  validateExternalLiveTargets(selectedTargets)

  const runContext = await createBenchmarkRunContext({
    artifactsRoot: externalArtifactsRoot,
    runFamily: cliArgs.runFamily,
    runId: cliArgs.runId,
    suiteVersion: catalog.suiteVersion,
    routeId,
    profileId,
    networkCohortId,
    scenarioKey: EXTERNAL_SCENARIO_KEY
  })

  recordTimelineEvent(runContext.timeline, 'launch.started', {
    targetCount: selectedTargets.length
  })

  const launcher = stealth(chromium)
  const targetResults = []
  const launchOptions = buildExternalBrowserLaunchOptions(runtimeOptions, {
    proxyServer,
    proxyUsername,
    proxyPassword
  })
  let storageState = await loadExternalStorageState(runtimeOptions.storageStatePath)

  if (runtimeOptions.userDataDir) {
    const context = await launcher.launchPersistentContext(
      runtimeOptions.userDataDir,
      {
        ...launchOptions,
        ...(storageState ? { storageState } : {})
      }
    )

    runContext.environment.browserVersion =
      context.browser()?.version() ?? 'persistent-context'
    recordTimelineEvent(runContext.timeline, 'browser.launched', {
      browserVersion: runContext.environment.browserVersion,
      persistentContext: true,
      browserChannel: runtimeOptions.browserChannel,
      executablePath: runtimeOptions.executablePath,
      userDataDir: runtimeOptions.userDataDir,
      storageStatePath: runtimeOptions.storageStatePath,
      saveStorageStatePath: runtimeOptions.saveStorageStatePath
    })

    try {
      for (const target of selectedTargets) {
        const targetDir = path.join(runContext.runDir, target.id)
        await fs.mkdir(targetDir, { recursive: true })

        if (target.requiresProxy && !proxyServer) {
          const skipped = {
            id: target.id,
            label: target.label,
            vendor: target.vendor,
            url: target.url,
            status: 'skipped',
            reason: 'proxy required but --proxy-server was not provided',
            challengeIndicators: []
          }
          targetResults.push(skipped)
          await writeJsonFile(path.join(targetDir, 'result.json'), skipped)
          continue
        }

        recordTimelineEvent(runContext.timeline, 'context.created', {
          targetId: target.id,
          persistentContext: true
        })

        const page = await context.newPage()
        recordTimelineEvent(runContext.timeline, 'page.opened', {
          targetId: target.id,
          persistentContext: true
        })

        try {
          const result = await runExternalTarget(page, target, { targetDir })
          targetResults.push(result)
          await writeJsonFile(path.join(targetDir, 'result.json'), result)
          await page.screenshot({
            path: path.join(targetDir, 'page.png'),
            fullPage: true
          })

          if (runtimeOptions.saveStorageStatePath) {
            await saveExternalStorageState(context, runtimeOptions.saveStorageStatePath)
          }
        } finally {
          await page.close().catch(() => {})
        }
      }
    } finally {
      await context.close().catch(() => {})
      recordTimelineEvent(runContext.timeline, 'scenario.finished', {
        targetCount: targetResults.length
      })
    }
  } else {
    const browser = await launcher.launch(launchOptions)
    runContext.environment.browserVersion = browser.version()
    recordTimelineEvent(runContext.timeline, 'browser.launched', {
      browserVersion: runContext.environment.browserVersion,
      persistentContext: false,
      browserChannel: runtimeOptions.browserChannel,
      executablePath: runtimeOptions.executablePath,
      userDataDir: null,
      storageStatePath: runtimeOptions.storageStatePath,
      saveStorageStatePath: runtimeOptions.saveStorageStatePath
    })

    try {
      for (const target of selectedTargets) {
        const targetDir = path.join(runContext.runDir, target.id)
        await fs.mkdir(targetDir, { recursive: true })

        if (target.requiresProxy && !proxyServer) {
          const skipped = {
            id: target.id,
            label: target.label,
            vendor: target.vendor,
            url: target.url,
            status: 'skipped',
            reason: 'proxy required but --proxy-server was not provided',
            challengeIndicators: []
          }
          targetResults.push(skipped)
          await writeJsonFile(path.join(targetDir, 'result.json'), skipped)
          continue
        }

        const context = await browser.newContext(
          storageState ? { storageState } : {}
        )
        recordTimelineEvent(runContext.timeline, 'context.created', {
          targetId: target.id,
          persistentContext: false
        })

        try {
          const page = await context.newPage()
          recordTimelineEvent(runContext.timeline, 'page.opened', {
            targetId: target.id,
            persistentContext: false
          })
          const result = await runExternalTarget(page, target, { targetDir })
          targetResults.push(result)
          await writeJsonFile(path.join(targetDir, 'result.json'), result)
          await page.screenshot({
            path: path.join(targetDir, 'page.png'),
            fullPage: true
          })
        } finally {
          storageState = await context.storageState()
          if (runtimeOptions.saveStorageStatePath) {
            await saveExternalStorageState(context, runtimeOptions.saveStorageStatePath)
          }
          await context.close().catch(() => {})
        }
      }
    } finally {
      await browser.close().catch(() => {})
      recordTimelineEvent(runContext.timeline, 'scenario.finished', {
        targetCount: targetResults.length
      })
    }
  }

  const report = {
    ...runContext.metadata,
    proxyServer: proxyServer ?? null,
    runtime: {
      browserChannel: runtimeOptions.browserChannel,
      executablePath: runtimeOptions.executablePath,
      userDataDir: runtimeOptions.userDataDir,
      storageStatePath: runtimeOptions.storageStatePath,
      saveStorageStatePath: runtimeOptions.saveStorageStatePath
    },
    environment: runContext.environment,
    timeline: runContext.timeline,
    targets: targetResults
  }

  await writeEnvironmentSnapshot(runContext.runDir, runContext.environment)
  await writeJsonFile(path.join(runContext.runDir, 'report.json'), report)
  await writeTextFile(path.join(runContext.runDir, 'summary.md'), renderExternalBenchmarkSummary(report))

  console.log(`External benchmark report written to ${path.join(runContext.runDir, 'report.json')}`)
  console.log(`External benchmark summary written to ${path.join(runContext.runDir, 'summary.md')}`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === scriptPath) {
  await main()
}
