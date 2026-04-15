import fs from 'node:fs/promises'

import {
  createLocalExternalBenchmarkCatalog,
  createLocalExternalBenchmarkEnv,
  localDotEnvPath,
  localCatalogPath
} from './run-external-benchmarks.mjs'

async function main() {
  const catalogResult = await createLocalExternalBenchmarkCatalog()
  const envResult = await createLocalExternalBenchmarkEnv()

  if (catalogResult.created) {
    console.log(`Created local external benchmark catalog at ${catalogResult.catalogPath}`)
  } else {
    const contents = await fs.readFile(localCatalogPath, 'utf8')
    const parsed = JSON.parse(contents)
    const targetCount = Array.isArray(parsed.targets) ? parsed.targets.length : 0
    console.log(
      `Local external benchmark catalog already exists at ${catalogResult.catalogPath} (${targetCount} target${targetCount === 1 ? '' : 's'})`
    )
  }

  if (envResult.created) {
    console.log(`Created local external env template at ${envResult.envPath}`)
    return
  }

  await fs.access(localDotEnvPath)
  console.log(`Local external env template already exists at ${envResult.envPath}`)
}

await main()
