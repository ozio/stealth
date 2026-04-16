import assert from 'node:assert/strict'
import { promisify } from 'node:util'
import { execFile as execFileCallback } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  cloudflareBenignBrandFixture,
  datadomeOverlapChallengeFixture,
  datadomeDocsFixture,
  listChallengeFixtureIds,
  renderChallengeFixtureCorpusSummary,
  summarizeChallengeFixtureCorpus
} from './external-challenge-fixtures.mjs'

const execFile = promisify(execFileCallback)
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

test('challenge fixture ids follow vendor.locale.class naming', () => {
  const fixtureIds = listChallengeFixtureIds()

  assert.equal(new Set(fixtureIds).size, fixtureIds.length)
  assert.ok(fixtureIds.every(id => /^[a-z0-9-]+\.[a-z0-9-]+\.[a-z0-9-]+$/.test(id)))
})

test('summarizeChallengeFixtureCorpus captures vendor locale and class coverage', () => {
  const summary = summarizeChallengeFixtureCorpus()

  assert.equal(summary.fixtureCount, 9)
  assert.equal(summary.vendorCount, 3)
  assert.equal(summary.localeCount, 3)
  assert.equal(summary.classCount, 6)
  assert.equal(summary.intentCount, 9)
  assert.equal(summary.indicatorCount, 4)
  assert.equal(summary.policyCount, 2)
  assert.equal(summary.roleCount, 2)
  assert.ok(summary.vendors.some(entry => entry.vendor === 'cloudflare' && entry.count === 4))
  assert.ok(summary.vendors.some(entry => entry.vendor === 'datadome' && entry.count === 4))
  assert.ok(summary.locales.some(entry => entry.locale === 'fr' && entry.count === 1))
  assert.ok(summary.classes.some(entry => entry.class === 'interstitial' && entry.count === 4))
  assert.ok(summary.classes.some(entry => entry.class === 'overlap' && entry.count === 1))
  assert.ok(summary.classes.some(entry => entry.class === 'benign' && entry.count === 1))
  assert.ok(summary.classes.some(entry => entry.class === 'docs' && entry.count === 1))
  assert.ok(
    summary.indicators.some(entry => entry.indicator === 'cloudflare' && entry.count === 3)
  )
  assert.ok(summary.policies.some(entry => entry.policy === 'superset' && entry.count === 1))
  assert.ok(summary.roles.some(entry => entry.role === 'negative' && entry.count === 2))
  assert.ok(
    summary.rows.some(
      row =>
        row.id === 'cloudflare.en.interstitial' &&
        row.corpusRole === 'positive' &&
        row.expectedIndicators === 'captcha, cloudflare' &&
        row.intent === 'english_cloudflare_interstitial_with_captcha_overlap' &&
        row.replayPolicy === 'exact'
    )
  )
  assert.ok(
    summary.rows.some(
      row =>
        row.id === datadomeOverlapChallengeFixture.id &&
        row.expectedIndicators === 'datadome' &&
        row.replayPolicy === 'superset'
    )
  )
  assert.ok(
    summary.rows.some(
      row =>
        row.id === cloudflareBenignBrandFixture.id &&
        row.corpusRole === 'negative' &&
        row.expectedIndicators === '' &&
        row.replayPolicy === 'exact'
    )
  )
  assert.ok(
    summary.rows.some(
      row =>
        row.id === datadomeDocsFixture.id &&
        row.corpusRole === 'negative' &&
        row.expectedIndicators === ''
    )
  )
})

test('renderChallengeFixtureCorpusSummary emits a coverage table', () => {
  const markdown = renderChallengeFixtureCorpusSummary(summarizeChallengeFixtureCorpus())

  assert.match(markdown, /External Challenge Fixture Corpus/)
  assert.match(markdown, /\| ID \| Role \| Vendor \| Locale \| Class \| Indicators \| Replay \| Intent \| Title \|/)
  assert.match(markdown, /cloudflare\.en\.benign/)
  assert.match(markdown, /cloudflare\.ru\.interstitial/)
  assert.match(markdown, /datadome\.en\.docs/)
  assert.match(markdown, /datadome\.en\.overlap/)
  assert.match(markdown, /datadome\.fr\.interstitial/)
  assert.match(markdown, /english_cloudflare_interstitial_with_captcha_overlap/)
  assert.match(markdown, /\| vendor \| cloudflare \(4\), datadome \(4\), generic \(1\) \|/)
  assert.match(markdown, /\| indicator \| blocked \(1\), captcha \(1\), cloudflare \(3\), datadome \(3\) \|/)
  assert.match(markdown, /\| replay-policy \| exact \(8\), superset \(1\) \|/)
  assert.match(markdown, /\| role \| negative \(2\), positive \(7\) \|/)
  assert.match(markdown, /Access denied \\| DataDome/)
})

test('render-external-challenge-corpus writes a markdown snapshot when requested', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'challenge-corpus-'))
  const outputPath = path.join(tempDir, 'external-challenge-corpus.md')

  await execFile(process.execPath, [
    'experiments/scripts/render-external-challenge-corpus.mjs',
    '--write',
    outputPath
  ], {
    cwd: repoRoot
  })

  const markdown = await fs.readFile(outputPath, 'utf8')
  assert.match(markdown, /External Challenge Fixture Corpus/)
  assert.match(markdown, /cloudflare\.en\.benign/)
  assert.match(markdown, /cloudflare\.en\.interstitial/)
  assert.match(markdown, /datadome\.en\.docs/)
  assert.match(markdown, /datadome\.en\.overlap/)
  assert.match(markdown, /generic\.en\.blocked/)
})
