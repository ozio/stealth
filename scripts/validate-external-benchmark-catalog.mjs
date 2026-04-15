import {
  detectExternalEnvStatus,
  filterExternalRuntimeReadinessSummary,
  loadExternalBenchmarkCatalog,
  renderExternalCatalogValidation,
  resolveExternalProxyConfig,
  resolveExternalBenchmarkCatalogPath,
  summarizeExternalCatalogReadiness,
  summarizeExternalRuntimeReadiness
} from './run-external-benchmarks.mjs'
import { parseCliArgs } from './benchmark-harness.mjs'

async function main() {
  const cliArgs = parseCliArgs(process.argv.slice(2))
  const catalogPath = await resolveExternalBenchmarkCatalogPath(cliArgs.config)
  const catalog = await loadExternalBenchmarkCatalog(catalogPath)
  const proxyConfig = await resolveExternalProxyConfig()
  const envStatus = await detectExternalEnvStatus()
  const summary = filterExternalRuntimeReadinessSummary(
    summarizeExternalRuntimeReadiness(
      summarizeExternalCatalogReadiness(catalog),
      proxyConfig,
      envStatus
    ),
    cliArgs.target ?? cliArgs.targets
  )
  console.log(renderExternalCatalogValidation(summary))

  if (cliArgs.strict === true && summary.runReadyTargets !== summary.targetSummaries.length) {
    process.exitCode = 1
  }
}

await main()
