import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { chromium } from 'playwright'

import { addExtra, stealth } from '../dist/index.js'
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
  { id: 'captcha', pattern: /captcha|verify you are human|security check/i },
  { id: 'cloudflare', pattern: /cloudflare|attention required/i },
  { id: 'datadome', pattern: /datadome/i },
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

  lines.push('| Target | Vendor | Proxy | Enabled | Notes |')
  lines.push('| --- | --- | --- | --- | --- |')
  for (const target of selectedTargets) {
    lines.push(
      `| ${target.id} | ${target.vendor} | ${target.requiresProxy ? 'required' : 'optional'} | ${target.enabled ? 'yes' : 'no'} | ${target.notes || '-'} |`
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

  lines.push('| Target | Status | Vendor | Challenge | Final URL |')
  lines.push('| --- | --- | --- | --- | --- |')
  for (const target of report.targets) {
    lines.push(
      `| ${target.id} | ${target.status} | ${target.vendor} | ${formatChallengeIndicators(
        target.challengeIndicators
      )} | ${target.finalUrl ?? target.url} |`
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

function compileChallengePatterns(target) {
  const configured = target.challengePatterns.map(candidate => ({
    id: candidate.id,
    regex: new RegExp(candidate.pattern, 'i')
  }))

  return configured.length > 0
    ? configured
    : defaultChallengePatterns.map(candidate => ({
        id: candidate.id,
        regex: candidate.pattern
      }))
}

async function runExternalTarget(page, target) {
  const startedAt = new Date().toISOString()

  try {
    await page.goto(target.url, {
      waitUntil: 'domcontentloaded',
      timeout: target.timeoutMs
    })
    await page.waitForTimeout(target.settleMs)

    const snapshot = await page.evaluate(() => ({
      title: document.title,
      bodyText: document.body?.innerText ?? '',
      heading:
        document.querySelector('h1, h2, [role="heading"]')?.textContent?.trim() ?? ''
    }))

    const combinedText = [snapshot.title, snapshot.heading, snapshot.bodyText]
      .filter(Boolean)
      .join('\n')
    const challengeIndicators = compileChallengePatterns(target)
      .filter(candidate => candidate.regex.test(combinedText))
      .map(candidate => candidate.id)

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
      challengeIndicators: []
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

  const launchOptions = {
    headless: cliArgs.headless === 'false' ? false : true,
    ...(proxyServer
      ? {
          proxy: {
            server: proxyServer,
            username: proxyUsername,
            password: proxyPassword
          }
        }
      : {})
  }

  const launcher = addExtra(chromium).use(stealth())
  const browser = await launcher.launch(launchOptions)
  runContext.environment.browserVersion = browser.version()
  recordTimelineEvent(runContext.timeline, 'browser.launched', {
    browserVersion: runContext.environment.browserVersion
  })

  const targetResults = []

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

      const context = await browser.newContext()
      recordTimelineEvent(runContext.timeline, 'context.created', {
        targetId: target.id
      })

      try {
        const page = await context.newPage()
        recordTimelineEvent(runContext.timeline, 'page.opened', {
          targetId: target.id
        })
        const result = await runExternalTarget(page, target)
        targetResults.push(result)
        await writeJsonFile(path.join(targetDir, 'result.json'), result)
        await page.screenshot({
          path: path.join(targetDir, 'page.png'),
          fullPage: true
        })
      } finally {
        await context.close().catch(() => {})
      }
    }
  } finally {
    await browser.close().catch(() => {})
    recordTimelineEvent(runContext.timeline, 'scenario.finished', {
      targetCount: targetResults.length
    })
  }

  const report = {
    ...runContext.metadata,
    proxyServer: proxyServer ?? null,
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
