import fs from 'node:fs/promises'
import path from 'node:path'

import { parseCliArgs, projectRoot } from './benchmark-harness.mjs'
import {
  renderChallengeFixtureCorpusSummary,
  summarizeChallengeFixtureCorpus
} from './external-challenge-fixtures.mjs'

function resolveOutputPath(value) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return null
  }

  if (path.isAbsolute(value)) {
    return value
  }

  return path.join(projectRoot, value)
}

const cliArgs = parseCliArgs(process.argv.slice(2))
const outputPath = resolveOutputPath(cliArgs.write)
const summary = summarizeChallengeFixtureCorpus()
const markdown = renderChallengeFixtureCorpusSummary(summary)

if (outputPath) {
  await fs.mkdir(path.dirname(outputPath), { recursive: true })
  await fs.writeFile(outputPath, markdown)
} else {
  process.stdout.write(markdown)
}
