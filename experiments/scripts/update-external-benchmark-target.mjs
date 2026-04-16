import {
  createLocalExternalBenchmarkCatalog,
  detectExternalEnvStatus,
  filterExternalRuntimeReadinessSummary,
  loadExternalBenchmarkCatalog,
  localCatalogPath,
  renderExternalCatalogValidation,
  resolveExternalProxyConfig,
  saveExternalBenchmarkCatalog,
  summarizeExternalCatalogReadiness,
  summarizeExternalRuntimeReadiness,
  updateExternalBenchmarkTarget,
  validateExternalLiveTargets
} from './run-external-benchmarks.mjs'
import { parseCliArgs } from './benchmark-harness.mjs'

function parseBooleanFlag(value) {
  if (value === true) {
    return true
  }
  if (typeof value !== 'string') {
    return null
  }

  const normalized = value.trim().toLowerCase()
  if (['true', '1', 'yes', 'on'].includes(normalized)) {
    return true
  }
  if (['false', '0', 'no', 'off'].includes(normalized)) {
    return false
  }
  throw new Error(`Expected a boolean value, received "${value}".`)
}

async function main() {
  await createLocalExternalBenchmarkCatalog()

  const cliArgs = parseCliArgs(process.argv.slice(2))
  const targetId = cliArgs.target
  if (typeof targetId !== 'string' || targetId.trim().length === 0) {
    throw new Error('Usage: npm run benchmark:external:target -- --target <id> [--url ...] [--enable true|false] [--approval approved|planned] [--owner ...] [--proxy-cohort ...] [--interaction-profile none|context-probes-v1] [--ready] [--strict]')
  }

  const catalog = await loadExternalBenchmarkCatalog(localCatalogPath)
  const updates = {}
  const ready = cliArgs.ready === true
  const strict = cliArgs.strict === true

  if (typeof cliArgs.url === 'string') {
    updates.url = cliArgs.url
  }
  if (typeof cliArgs.label === 'string') {
    updates.label = cliArgs.label
  }
  if (typeof cliArgs.owner === 'string') {
    updates.owner = cliArgs.owner
  }
  if (typeof cliArgs.approval === 'string') {
    updates.approvalStatus = cliArgs.approval
  }
  if (typeof cliArgs.proxyCohort === 'string') {
    updates.proxyCohortId = cliArgs.proxyCohort
  }
  if (typeof cliArgs.notes === 'string') {
    updates.notes = cliArgs.notes
  }
  if (typeof cliArgs.interactionProfile === 'string') {
    updates.interactionProfile = cliArgs.interactionProfile
  }

  const enabled = parseBooleanFlag(cliArgs.enable)
  if (enabled !== null) {
    updates.enabled = enabled
  }

  const requiresProxy = parseBooleanFlag(cliArgs.requiresProxy)
  if (requiresProxy !== null) {
    updates.requiresProxy = requiresProxy
  }

  if (ready) {
    if (updates.enabled === undefined) {
      updates.enabled = true
    }
    if (updates.approvalStatus === undefined) {
      updates.approvalStatus = 'approved'
    }
  }

  const nextCatalog = updateExternalBenchmarkTarget(catalog, targetId, updates)
  const updatedTarget = nextCatalog.targets.find(target => target.id === targetId)
  if (!updatedTarget) {
    throw new Error(`Unknown external benchmark target: ${targetId}`)
  }

  if (ready) {
    validateExternalLiveTargets([updatedTarget])
  }

  await saveExternalBenchmarkCatalog(localCatalogPath, nextCatalog)

  const proxyConfig = await resolveExternalProxyConfig()
  const envStatus = await detectExternalEnvStatus()
  const summary = filterExternalRuntimeReadinessSummary(
    summarizeExternalRuntimeReadiness(
      summarizeExternalCatalogReadiness(nextCatalog),
      proxyConfig,
      envStatus
    ),
    targetId
  )

  console.log(`Updated external benchmark target "${targetId}" in ${localCatalogPath}`)
  console.log(renderExternalCatalogValidation(summary))

  if (strict === true && summary.runReadyTargets !== summary.targetSummaries.length) {
    process.exitCode = 1
  }
}

await main()
