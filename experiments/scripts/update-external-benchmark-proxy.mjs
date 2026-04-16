import {
  createLocalExternalBenchmarkEnv,
  detectExternalEnvStatus,
  localDotEnvPath,
  renderExternalCatalogValidation,
  resolveExternalBenchmarkCatalogPath,
  resolveExternalProxyConfig,
  updateExternalBenchmarkEnv,
  loadExternalBenchmarkCatalog,
  summarizeExternalCatalogReadiness,
  summarizeExternalRuntimeReadiness
} from './run-external-benchmarks.mjs'
import { parseCliArgs } from './benchmark-harness.mjs'

async function main() {
  await createLocalExternalBenchmarkEnv()

  const cliArgs = parseCliArgs(process.argv.slice(2))
  const updates = {}

  if (typeof cliArgs.server === 'string') {
    updates.BENCHMARK_PROXY_SERVER = cliArgs.server
  }
  if (typeof cliArgs.username === 'string') {
    updates.BENCHMARK_PROXY_USERNAME = cliArgs.username
  }
  if (typeof cliArgs.password === 'string') {
    updates.BENCHMARK_PROXY_PASSWORD = cliArgs.password
  }
  if (typeof cliArgs.cohort === 'string') {
    updates.BENCHMARK_PROXY_COHORT = cliArgs.cohort
  }

  if (Object.keys(updates).length === 0) {
    throw new Error(
      'Usage: npm run benchmark:external:proxy -- --server <url> [--username <value>] [--password <value>] [--cohort <id>]'
    )
  }

  await updateExternalBenchmarkEnv(localDotEnvPath, updates)

  const catalogPath = await resolveExternalBenchmarkCatalogPath()
  const catalog = await loadExternalBenchmarkCatalog(catalogPath)
  const proxyConfig = await resolveExternalProxyConfig()
  const envStatus = await detectExternalEnvStatus()
  const summary = summarizeExternalRuntimeReadiness(
    summarizeExternalCatalogReadiness(catalog),
    proxyConfig,
    envStatus
  )

  console.log(`Updated external benchmark proxy config in ${localDotEnvPath}`)
  console.log(
    `Proxy summary: server=${proxyConfig.proxyServer ?? 'none'}, username=${proxyConfig.proxyUsername ? 'set' : 'none'}, password=${proxyConfig.proxyPassword ? 'set' : 'none'}, cohort=${proxyConfig.proxyCohortId ?? 'none'}`
  )
  console.log(renderExternalCatalogValidation(summary))
}

await main()
