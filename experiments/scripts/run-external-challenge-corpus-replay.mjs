import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { parseCliArgs, projectRoot } from './benchmark-harness.mjs'
import { challengeFixtures } from './external-challenge-fixtures.mjs'
import { detectExternalChallengeIndicators } from './run-external-benchmarks.mjs'

function normalizeIndicators(indicators) {
  return [...new Set((Array.isArray(indicators) ? indicators : []).map(String))].sort()
}

function createFixtureTarget(fixture) {
  return {
    id: fixture.id,
    challengePatterns: []
  }
}

export function replayChallengeFixture(fixture) {
  const replayPolicy = fixture.replayPolicy ?? 'exact'
  const expectedIndicators = normalizeIndicators(fixture.expectedIndicators)
  const actualIndicators = normalizeIndicators(
    detectExternalChallengeIndicators(createFixtureTarget(fixture), fixture.snapshot)
  )
  const missingIndicators = expectedIndicators.filter(
    indicator => !actualIndicators.includes(indicator)
  )
  const unexpectedIndicators = actualIndicators.filter(
    indicator => !expectedIndicators.includes(indicator)
  )
  const isMatch =
    replayPolicy === 'superset'
      ? missingIndicators.length === 0
      : missingIndicators.length === 0 && unexpectedIndicators.length === 0

  return {
    id: fixture.id,
    corpusRole: fixture.corpusRole ?? 'positive',
    vendor: fixture.vendor,
    locale: fixture.locale,
    class: fixture.class,
    title: fixture.snapshot.title,
    intent: fixture.intent,
    replayPolicy,
    expectedIndicators,
    actualIndicators,
    missingIndicators,
    unexpectedIndicators,
    status: isMatch ? 'match' : 'mismatch'
  }
}

export function summarizeChallengeCorpusReplay(fixtures = challengeFixtures) {
  const rows = fixtures.map(replayChallengeFixture)
  const matchCount = rows.filter(row => row.status === 'match').length
  const mismatchCount = rows.length - matchCount

  return {
    fixtureCount: rows.length,
    matchCount,
    mismatchCount,
    rows
  }
}

export function listChallengeCorpusReplayFailures(summary) {
  return summary.rows.filter(row => row.status !== 'match')
}

export function assertChallengeCorpusReplayMatches(summary) {
  const failures = listChallengeCorpusReplayFailures(summary)
  if (failures.length === 0) {
    return
  }

  const fixtureList = failures.map(row => row.id).join(', ')
  throw new Error(
    `Challenge corpus replay has ${failures.length} mismatch(es): ${fixtureList}`
  )
}

function formatIndicators(indicators) {
  return indicators.length > 0 ? indicators.join(', ') : 'none'
}

export function renderChallengeCorpusReplaySummary(summary) {
  const escapeCell = value => String(value).replace(/\|/g, '\\|')
  const lines = [
    '# External Challenge Corpus Replay',
    '',
    `- Fixtures: \`${summary.fixtureCount}\``,
    `- Matches: \`${summary.matchCount}\``,
    `- Mismatches: \`${summary.mismatchCount}\``,
    ''
  ]

  lines.push('| ID | Role | Policy | Status | Expected | Actual | Missing | Unexpected |')
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |')
  for (const row of summary.rows) {
    lines.push(
      `| ${escapeCell(row.id)} | ${escapeCell(row.corpusRole)} | ${escapeCell(row.replayPolicy)} | ${escapeCell(row.status)} | ${escapeCell(formatIndicators(row.expectedIndicators))} | ${escapeCell(formatIndicators(row.actualIndicators))} | ${escapeCell(formatIndicators(row.missingIndicators))} | ${escapeCell(formatIndicators(row.unexpectedIndicators))} |`
    )
  }
  lines.push('')

  return `${lines.join('\n')}\n`
}

function resolveOutputPath(value) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return null
  }

  if (path.isAbsolute(value)) {
    return value
  }

  return path.join(projectRoot, value)
}

async function main() {
  const cliArgs = parseCliArgs(process.argv.slice(2))
  const outputPath = resolveOutputPath(cliArgs.write)
  const summary = summarizeChallengeCorpusReplay()
  const markdown = renderChallengeCorpusReplaySummary(summary)

  if (outputPath) {
    await fs.mkdir(path.dirname(outputPath), { recursive: true })
    await fs.writeFile(outputPath, markdown)
  } else {
    process.stdout.write(markdown)
  }

  if (cliArgs.strict === true) {
    assertChallengeCorpusReplayMatches(summary)
  }
}

const isDirectRun =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isDirectRun) {
  await main()
}
