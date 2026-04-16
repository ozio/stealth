import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { chromium } from 'playwright'

import { stealth } from '../../dist/index.js'
import {
  captureClearanceObservationWithRetry,
  loadExternalStorageState,
  renderExternalClearanceSessionSummary,
  resolveExternalRuntimePath,
  resolveExternalStorageStatePath,
  runExternalClearanceSession,
  saveExternalStorageState,
  summarizeExternalClearanceSession
} from './run-external-clearance-session.mjs'

test('summarizeExternalClearanceSession reports timeout and final indicators', () => {
  const summary = summarizeExternalClearanceSession({
    status: 'ok',
    url: 'https://example.com/clearance',
    finalUrl: 'https://example.com/clearance',
    title: 'Just a moment...',
    heading: 'Just a moment...',
    challengeIndicators: ['cloudflare'],
    interactionProfile: 'context-probes-v1',
    interactionSummary: {
      profile: 'context-probes-v1',
      stepCount: 0,
      okCount: 0,
      failedStepIds: []
    },
    clearance: {
      cleared: false,
      timedOut: true,
      observations: [
        {
          elapsedMs: 500,
          challengeIndicators: ['cloudflare'],
          url: 'https://example.com/clearance',
          title: 'Just a moment...'
        }
      ],
      finalObservation: {
        challengeIndicators: ['cloudflare']
      }
    }
  })

  assert.equal(summary.cleared, false)
  assert.equal(summary.timedOut, true)
  assert.equal(summary.finalChallengeIndicators[0], 'cloudflare')
})

test('renderExternalClearanceSessionSummary emits observation ladder', () => {
  const markdown = renderExternalClearanceSessionSummary({
    runId: 'run-1',
    runFamily: 'family-1',
    target: {
      id: 'oyaebu-challenge-clearance-gate'
    },
    summary: {
      status: 'ok',
      cleared: true,
      timedOut: false,
      interactionProfile: 'context-probes-v1',
      interactionSummary: {
        okCount: 2,
        stepCount: 2,
        failedStepIds: []
      },
      finalChallengeIndicators: [],
      finalUrl: 'https://example.com/post-clearance-probes-v1'
    },
    clearance: {
      observations: [
        {
          elapsedMs: 100,
          challengeIndicators: ['cloudflare'],
          url: 'https://example.com/clearance-gate-v1',
          title: 'Just a moment...'
        },
        {
          elapsedMs: 900,
          challengeIndicators: [],
          url: 'https://example.com/post-clearance-probes-v1',
          title: 'Post-clearance probes'
        }
      ]
    }
  })

  assert.match(markdown, /External Clearance Session/)
  assert.match(markdown, /oyaebu-challenge-clearance-gate/)
  assert.match(markdown, /post-clearance-probes-v1/)
  assert.match(markdown, /cloudflare/)
})

test('storage-state helpers resolve, save, and reload state files', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'external-storage-state-'))
  const browser = await stealth(chromium).launch({ headless: true })
  const context = await browser.newContext()
  const page = await context.newPage()
  const storageStatePath = resolveExternalStorageStatePath(
    './state.json',
    tempDir
  )

  try {
    await page.goto('data:text/html,<title>state</title>', {
      waitUntil: 'domcontentloaded'
    })
    await context.addCookies([
      {
        name: 'cf_clearance',
        value: 'token-value',
        domain: 'example.com',
        path: '/',
        httpOnly: true,
        secure: true,
        sameSite: 'Lax'
      }
    ])

    await saveExternalStorageState(context, storageStatePath)
    const storageState = await loadExternalStorageState(storageStatePath)

    assert.equal(storageStatePath, path.join(tempDir, 'state.json'))
    assert.ok(
      storageState.cookies.some(cookie => cookie.name === 'cf_clearance')
    )
  } finally {
    await context.close().catch(() => {})
    await browser.close().catch(() => {})
  }
})

test('resolveExternalRuntimePath returns absolute paths and null for empty input', () => {
  assert.equal(resolveExternalRuntimePath('', '/tmp/example'), null)
  assert.equal(
    resolveExternalRuntimePath('./chrome-profile', '/tmp/example'),
    path.join('/tmp/example', 'chrome-profile')
  )
})

test('captureClearanceObservationWithRetry tolerates one transient navigation error', async () => {
  const page = {
    waitForLoadState: async () => {},
    waitForTimeout: async () => {},
    url: () => 'https://example.com/post-clearance-probes-v1',
    evaluate: async () => {
      evaluateCallCount += 1
      if (evaluateCallCount === 1) {
        throw new Error(
          'page.evaluate: Execution context was destroyed, most likely because of a navigation'
        )
      }

      return {
        title: 'Post-clearance probes',
        bodyText: 'Ready.',
        heading: 'Post-clearance probes'
      }
    }
  }
  let evaluateCallCount = 0

  const observation = await captureClearanceObservationWithRetry(
    page,
    {
      challengePatterns: [
        {
          id: 'cloudflare',
          pattern: 'just a moment|performing security verification'
        }
      ]
    },
    Date.now(),
    {
      maxAttempts: 2,
      retryDelayMs: 1
    }
  )

  assert.equal(evaluateCallCount, 2)
  assert.equal(observation.title, 'Post-clearance probes')
  assert.deepEqual(observation.challengeIndicators, [])
})

test('runExternalClearanceSession waits through a challenge-like page and then runs probes', async () => {
  const server = http.createServer((req, res) => {
    if (req.url === '/clearance-gate-v1') {
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store'
      })
      res.end(`<!doctype html>
        <html>
          <head>
            <title>Just a moment...</title>
            <script>
              setTimeout(() => {
                window.location.href = '/post-clearance-probes-v1'
              }, 150)
            </script>
          </head>
          <body>
            <h1>Just a moment...</h1>
            <p>Performing security verification</p>
          </body>
        </html>`)
      return
    }

    res.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store'
    })
    res.end(`<!doctype html><html><head><title>Post-clearance probes</title></head><body><h1>Post-clearance probes</h1><p>Ready.</p></body></html>`)
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })

  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Failed to determine local test server address')
  }

  const browser = await stealth(chromium).launch({ headless: true })
  const context = await browser.newContext()
  const page = await context.newPage()
  const artifactsDir = await fs.mkdtemp(
    path.join(os.tmpdir(), 'external-clearance-session-artifacts-')
  )

  try {
    const result = await runExternalClearanceSession(
      page,
      {
        id: 'owned-clearance-gate',
        label: 'Owned clearance gate',
        vendor: 'internal',
        url: `http://127.0.0.1:${address.port}/clearance-gate-v1`,
        enabled: true,
        approvalStatus: 'approved',
        owner: 'team-stealth',
        proxyCohortId: null,
        requiresProxy: false,
        interactionProfile: 'none',
        settleMs: 500,
        timeoutMs: 5_000,
        notes: '',
        tags: [],
        challengePatterns: [
          {
            id: 'cloudflare',
            pattern: 'just a moment|performing security verification'
          }
        ]
      },
      {
        targetDir: artifactsDir,
        interactionProfile: 'context-probes-v1',
        clearanceWaitMs: 3_000,
        pollIntervalMs: 50
      }
    )

    assert.equal(result.status, 'ok')
    assert.equal(result.clearance.cleared, true)
    assert.match(result.finalUrl, /post-clearance-probes-v1$/)
    assert.equal(result.interactionSummary.okCount, 2)
    assert.equal(result.interactionSummary.stepCount, 2)
    assert.ok(result.clearance.observations.some(entry => entry.challengeIndicators.includes('cloudflare')))
    assert.deepEqual(result.challengeIndicators, [])
    await fs.access(path.join(artifactsDir, 'interactions', '01-cross-origin-iframe-probe.json'))
    await fs.access(path.join(artifactsDir, 'interactions', '02-popup-probe.json'))
  } finally {
    await context.close().catch(() => {})
    await browser.close().catch(() => {})
    await new Promise((resolve, reject) => {
      server.close(error => {
        if (error) {
          reject(error)
          return
        }
        resolve()
      })
    })
  }
})
