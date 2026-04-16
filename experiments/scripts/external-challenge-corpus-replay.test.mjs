import assert from 'node:assert/strict'
import { promisify } from 'node:util'
import { execFile as execFileCallback } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  assertChallengeCorpusReplayMatches,
  listChallengeCorpusReplayFailures,
  renderChallengeCorpusReplaySummary,
  replayChallengeFixture,
  summarizeChallengeCorpusReplay
} from './run-external-challenge-corpus-replay.mjs'
import {
  cloudflareBenignBrandFixture,
  datadomeDocsFixture,
  datadomeOverlapChallengeFixture,
  blockedChallengeFixture,
  cloudflareEnglishChallengeFixture
} from './external-challenge-fixtures.mjs'

const execFile = promisify(execFileCallback)
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

test('replayChallengeFixture compares expected and actual indicators', () => {
  const row = replayChallengeFixture(cloudflareEnglishChallengeFixture)

  assert.equal(row.corpusRole, 'positive')
  assert.equal(row.status, 'match')
  assert.equal(row.replayPolicy, 'exact')
  assert.deepEqual(row.expectedIndicators, ['captcha', 'cloudflare'])
  assert.deepEqual(row.actualIndicators, ['captcha', 'cloudflare'])
  assert.deepEqual(row.missingIndicators, [])
  assert.deepEqual(row.unexpectedIndicators, [])
})

test('replayChallengeFixture keeps benign fixtures challenge-free', () => {
  const cloudflareRow = replayChallengeFixture(cloudflareBenignBrandFixture)
  const datadomeRow = replayChallengeFixture(datadomeDocsFixture)

  assert.equal(cloudflareRow.corpusRole, 'negative')
  assert.equal(cloudflareRow.status, 'match')
  assert.deepEqual(cloudflareRow.expectedIndicators, [])
  assert.deepEqual(cloudflareRow.actualIndicators, [])

  assert.equal(datadomeRow.corpusRole, 'negative')
  assert.equal(datadomeRow.status, 'match')
  assert.deepEqual(datadomeRow.expectedIndicators, [])
  assert.deepEqual(datadomeRow.actualIndicators, [])
})

test('replayChallengeFixture allows approved overlap under superset policy', () => {
  const row = replayChallengeFixture(datadomeOverlapChallengeFixture)

  assert.equal(row.replayPolicy, 'superset')
  assert.equal(row.status, 'match')
  assert.deepEqual(row.expectedIndicators, ['datadome'])
  assert.deepEqual(row.actualIndicators, ['blocked', 'datadome'])
  assert.deepEqual(row.missingIndicators, [])
  assert.deepEqual(row.unexpectedIndicators, ['blocked'])
})

test('summarizeChallengeCorpusReplay counts matches and mismatches', () => {
  const summary = summarizeChallengeCorpusReplay([
    cloudflareEnglishChallengeFixture,
    {
      ...blockedChallengeFixture,
      expectedIndicators: ['blocked', 'cloudflare']
    }
  ])

  assert.equal(summary.fixtureCount, 2)
  assert.equal(summary.matchCount, 1)
  assert.equal(summary.mismatchCount, 1)
  assert.equal(summary.rows[1].status, 'mismatch')
  assert.deepEqual(summary.rows[1].missingIndicators, ['cloudflare'])
})

test('listChallengeCorpusReplayFailures returns only mismatched rows', () => {
  const summary = summarizeChallengeCorpusReplay([
    cloudflareEnglishChallengeFixture,
    {
      ...blockedChallengeFixture,
      expectedIndicators: ['blocked', 'cloudflare']
    }
  ])

  const failures = listChallengeCorpusReplayFailures(summary)
  assert.equal(failures.length, 1)
  assert.equal(failures[0].id, blockedChallengeFixture.id)
})

test('assertChallengeCorpusReplayMatches throws on mismatch summaries', () => {
  const summary = summarizeChallengeCorpusReplay([
    {
      ...blockedChallengeFixture,
      expectedIndicators: ['blocked', 'cloudflare']
    }
  ])

  assert.throws(
    () => assertChallengeCorpusReplayMatches(summary),
    /Challenge corpus replay has 1 mismatch\(es\): generic\.en\.blocked/
  )
})

test('assertChallengeCorpusReplayMatches accepts fully matching summaries', () => {
  const summary = summarizeChallengeCorpusReplay([cloudflareEnglishChallengeFixture])
  assert.doesNotThrow(() => assertChallengeCorpusReplayMatches(summary))
})

test('renderChallengeCorpusReplaySummary emits replay table', () => {
  const markdown = renderChallengeCorpusReplaySummary(
    summarizeChallengeCorpusReplay([cloudflareEnglishChallengeFixture])
  )

  assert.match(markdown, /External Challenge Corpus Replay/)
  assert.match(markdown, /\| ID \| Role \| Policy \| Status \| Expected \| Actual \| Missing \| Unexpected \|/)
  assert.match(markdown, /cloudflare\.en\.interstitial/)
  assert.match(markdown, /\| cloudflare\.en\.interstitial \| positive \| exact \| match \| captcha, cloudflare \| captcha, cloudflare \| none \| none \|/)
})

test('run-external-challenge-corpus-replay writes markdown snapshot when requested', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'challenge-corpus-replay-'))
  const outputPath = path.join(tempDir, 'external-challenge-corpus-replay.md')

  await execFile(process.execPath, [
    'experiments/scripts/run-external-challenge-corpus-replay.mjs',
    '--write',
    outputPath
  ], {
    cwd: repoRoot
  })

  const markdown = await fs.readFile(outputPath, 'utf8')
  assert.match(markdown, /External Challenge Corpus Replay/)
  assert.match(markdown, /Matches: `9`/)
  assert.match(markdown, /Mismatches: `0`/)
  assert.match(markdown, /cloudflare\.en\.benign \| negative \| exact \| match \| none \| none \| none \| none/)
  assert.match(markdown, /datadome\.en\.overlap \| positive \| superset \| match \| datadome \| blocked, datadome \| none \| blocked/)
})
