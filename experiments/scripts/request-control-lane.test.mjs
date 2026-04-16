import assert from 'node:assert/strict'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs/promises'
import test from 'node:test'

import {
  blockedChallengeFixture,
  cloudflareBenignBrandFixture,
  cloudflareEnglishChallengeFixture,
  cloudflareRussianChallengeFixture,
  datadomeChallengeFixture,
  datadomeDocsFixture,
  datadomeFrenchChallengeFixture
} from './external-challenge-fixtures.mjs'
import {
  loadRequestControlSeedCookies,
  normalizeRequestControlSeedCookies,
  parseHtmlSnapshot,
  renderRequestControlPlan,
  renderRequestControlSummary,
  runRequestControlTarget,
  selectRequestControlSeedCookiesForUrl,
  seedRequestControlCookieJar,
  splitCombinedSetCookieHeader
} from './run-request-control.mjs'

test('parseHtmlSnapshot extracts title, heading, and body text', () => {
  const snapshot = parseHtmlSnapshot(cloudflareEnglishChallengeFixture.html)

  assert.equal(snapshot.title, 'Just a moment...')
  assert.equal(snapshot.heading, 'Verify you are human')
  assert.match(snapshot.bodyText, /Enable JavaScript and cookies to continue\./)
})

test('splitCombinedSetCookieHeader preserves expires commas', () => {
  const cookies = splitCombinedSetCookieHeader(
    'cf_clearance=token; Expires=Wed, 21 Oct 2026 07:28:00 GMT; Path=/, session=abc; Path=/'
  )

  assert.deepEqual(cookies, [
    'cf_clearance=token; Expires=Wed, 21 Oct 2026 07:28:00 GMT; Path=/',
    'session=abc; Path=/'
  ])
})

test('normalizeRequestControlSeedCookies keeps valid storage-state cookies only', () => {
  const cookies = normalizeRequestControlSeedCookies([
    {
      name: 'cf_clearance',
      value: 'token-value',
      domain: '.example.com',
      path: '/',
      secure: true
    },
    {
      value: 'missing-name',
      domain: 'example.com'
    }
  ])

  assert.deepEqual(cookies, [
    {
      name: 'cf_clearance',
      value: 'token-value',
      domain: 'example.com',
      path: '/',
      secure: true
    }
  ])
})

test('seedRequestControlCookieJar inserts replay cookies into the jar', () => {
  const cookieJar = new Map()
  const seeded = seedRequestControlCookieJar(cookieJar, [
    {
      name: 'cf_clearance',
      value: 'seed-token',
      domain: 'example.com',
      path: '/',
      secure: true
    }
  ], 'https://example.com/post-clearance')

  assert.equal(seeded.length, 1)
  assert.equal(cookieJar.size, 1)
})

test('selectRequestControlSeedCookiesForUrl keeps only cookies applicable to the target url', () => {
  const seeded = selectRequestControlSeedCookiesForUrl(
    [
      {
        name: 'cf_clearance',
        value: 'token-value',
        domain: '.dash.cloudflare.com',
        path: '/',
        secure: true
      },
      {
        name: 'cf_chl_rc_ni',
        value: '1',
        domain: 'challenge.oyaebu.ru',
        path: '/',
        secure: true
      }
    ],
    'https://challenge.oyaebu.ru/clearance-gate-v1'
  )

  assert.deepEqual(
    seeded.map(cookie => cookie.name),
    ['cf_chl_rc_ni']
  )
})

test('loadRequestControlSeedCookies reads Playwright storage state cookies', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'request-control-storage-state-'))
  const storageStatePath = path.join(tempDir, 'state.json')

  try {
    await fs.writeFile(
      storageStatePath,
      JSON.stringify({
        cookies: [
          {
            name: 'cf_clearance',
            value: 'token-value',
            domain: '.example.com',
            path: '/',
            secure: true
          }
        ],
        origins: []
      }),
      'utf8'
    )

    const cookies = await loadRequestControlSeedCookies(storageStatePath)
    assert.deepEqual(cookies, [
      {
        name: 'cf_clearance',
        value: 'token-value',
        domain: 'example.com',
        path: '/',
        secure: true
      }
    ])
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true })
  }
})

test('runRequestControlTarget follows redirects, records cookies, and detects challenge markers', async () => {
  const server = http.createServer((req, res) => {
    if (req.url === '/start') {
      res.writeHead(302, {
        location: '/challenge',
        'set-cookie': 'cf_clearance=seed-token; Path=/'
      })
      res.end()
      return
    }

    res.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store'
    })
    res.end(cloudflareEnglishChallengeFixture.html)
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })

  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Failed to resolve local request-control test server.')
  }

  try {
    const result = await runRequestControlTarget({
      id: 'challenge-route',
      label: 'Challenge Route',
      vendor: 'cloudflare',
      url: `http://127.0.0.1:${address.port}/start`,
      timeoutMs: 5_000,
      challengePatterns: []
    })

    assert.equal(result.status, 'ok')
    assert.equal(result.responseStatus, 200)
    assert.equal(result.redirectCount, 1)
    assert.equal(result.finalUrl, `http://127.0.0.1:${address.port}/challenge`)
    assert.deepEqual(result.challengeIndicators, ['captcha', 'cloudflare'])
    assert.equal(result.cookieCount, 1)
    assert.deepEqual(result.cookieNames, ['cf_clearance'])
    assert.match(result.title, /Just a moment/)
    assert.match(result.heading, /Verify you are human/)
    assert.equal(result.redirectChain.length, 2)
  } finally {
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

test('runRequestControlTarget can replay storage-state cookies on owned routes', async () => {
  const server = http.createServer((req, res) => {
    if (req.headers.cookie?.includes('cf_clearance=seed-token')) {
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store'
      })
      res.end(
        '<!doctype html><html><head><title>Post-clearance probes</title></head><body><h1>Post-clearance probes</h1><p>Ready.</p></body></html>'
      )
      return
    }

    res.writeHead(403, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store'
    })
    res.end(cloudflareEnglishChallengeFixture.html)
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })

  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Failed to resolve seeded request-control test server.')
  }

  try {
    const result = await runRequestControlTarget(
      {
        id: 'seeded-post-clearance-route',
        label: 'Seeded Post-Clearance Route',
        vendor: 'internal',
        url: `http://127.0.0.1:${address.port}/post-clearance`,
        timeoutMs: 5_000,
        challengePatterns: []
      },
      {
        seedCookies: [
          {
            name: 'cf_clearance',
            value: 'seed-token',
            domain: '127.0.0.1',
            path: '/',
            secure: false
          }
        ]
      }
    )

    assert.equal(result.status, 'ok')
    assert.equal(result.responseStatus, 200)
    assert.deepEqual(result.challengeIndicators, [])
    assert.equal(result.storageStateCookieCount, 1)
    assert.equal(result.seedCookieCount, 1)
    assert.deepEqual(result.seedCookieNames, ['cf_clearance'])
    assert.equal(result.cookieCount, 1)
    assert.match(result.title, /Post-clearance probes/)
  } finally {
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

test('runRequestControlTarget detects localized cloudflare challenge pages', async () => {
  const server = http.createServer((req, res) => {
    res.writeHead(403, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store'
    })
    res.end(cloudflareRussianChallengeFixture.html)
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })

  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Failed to resolve localized request-control test server.')
  }

  try {
    const result = await runRequestControlTarget({
      id: 'localized-challenge-route',
      label: 'Localized Challenge Route',
      vendor: 'cloudflare',
      url: `http://127.0.0.1:${address.port}/localized`,
      timeoutMs: 5_000,
      challengePatterns: []
    })

    assert.equal(result.status, 'ok')
    assert.equal(result.responseStatus, 403)
    assert.deepEqual(result.challengeIndicators, ['cloudflare'])
    assert.match(result.title, /Один момент/)
    assert.match(result.bodySnippet, /веб-сайт проверяет, что вы не бот/i)
  } finally {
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

test('runRequestControlTarget detects datadome challenge pages', async () => {
  const server = http.createServer((req, res) => {
    res.writeHead(403, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store'
    })
    res.end(datadomeChallengeFixture.html)
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })

  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Failed to resolve DataDome request-control test server.')
  }

  try {
    const result = await runRequestControlTarget({
      id: 'datadome-challenge-route',
      label: 'DataDome Challenge Route',
      vendor: 'datadome',
      url: `http://127.0.0.1:${address.port}/datadome`,
      timeoutMs: 5_000,
      challengePatterns: []
    })

    assert.equal(result.status, 'ok')
    assert.equal(result.responseStatus, 403)
    assert.deepEqual(result.challengeIndicators, ['datadome'])
    assert.match(result.title, /DataDome/)
  } finally {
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

test('runRequestControlTarget detects localized datadome challenge pages', async () => {
  const server = http.createServer((req, res) => {
    res.writeHead(403, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store'
    })
    res.end(datadomeFrenchChallengeFixture.html)
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })

  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Failed to resolve localized DataDome request-control test server.')
  }

  try {
    const result = await runRequestControlTarget({
      id: 'datadome-fr-challenge-route',
      label: 'DataDome FR Challenge Route',
      vendor: 'datadome',
      url: `http://127.0.0.1:${address.port}/datadome-fr`,
      timeoutMs: 5_000,
      challengePatterns: []
    })

    assert.equal(result.status, 'ok')
    assert.equal(result.responseStatus, 403)
    assert.deepEqual(result.challengeIndicators, ['datadome'])
    assert.match(result.title, /DataDome/)
    assert.match(result.bodySnippet, /protection DataDome/i)
  } finally {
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

test('runRequestControlTarget detects generic blocked pages', async () => {
  const server = http.createServer((req, res) => {
    res.writeHead(403, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store'
    })
    res.end(blockedChallengeFixture.html)
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })

  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Failed to resolve blocked request-control test server.')
  }

  try {
    const result = await runRequestControlTarget({
      id: 'blocked-route',
      label: 'Blocked Route',
      vendor: 'internal',
      url: `http://127.0.0.1:${address.port}/blocked`,
      timeoutMs: 5_000,
      challengePatterns: []
    })

    assert.equal(result.status, 'ok')
    assert.equal(result.responseStatus, 403)
    assert.deepEqual(result.challengeIndicators, ['blocked'])
    assert.match(result.heading, /Access denied/)
  } finally {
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

test('runRequestControlTarget keeps benign cloudflare brand pages challenge-free', async () => {
  const server = http.createServer((req, res) => {
    res.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store'
    })
    res.end(cloudflareBenignBrandFixture.html)
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })

  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Failed to resolve benign Cloudflare request-control test server.')
  }

  try {
    const result = await runRequestControlTarget({
      id: 'benign-cloudflare-route',
      label: 'Benign Cloudflare Route',
      vendor: 'cloudflare',
      url: `http://127.0.0.1:${address.port}/cloudflare-benign`,
      timeoutMs: 5_000,
      challengePatterns: []
    })

    assert.equal(result.status, 'ok')
    assert.equal(result.responseStatus, 200)
    assert.deepEqual(result.challengeIndicators, [])
    assert.match(result.title, /Cloudflare-hosted stand/)
  } finally {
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

test('runRequestControlTarget keeps benign datadome docs pages challenge-free', async () => {
  const server = http.createServer((req, res) => {
    res.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store'
    })
    res.end(datadomeDocsFixture.html)
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })

  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Failed to resolve benign DataDome request-control test server.')
  }

  try {
    const result = await runRequestControlTarget({
      id: 'benign-datadome-route',
      label: 'Benign DataDome Route',
      vendor: 'datadome',
      url: `http://127.0.0.1:${address.port}/datadome-docs`,
      timeoutMs: 5_000,
      challengePatterns: []
    })

    assert.equal(result.status, 'ok')
    assert.equal(result.responseStatus, 200)
    assert.deepEqual(result.challengeIndicators, [])
    assert.match(result.heading, /Integration docs/)
  } finally {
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

test('renderRequestControlPlan and summary include key fields', async () => {
  const plan = renderRequestControlPlan({
    catalogPath: '/tmp/external-benchmark-targets.local.json',
    catalog: {
      suiteVersion: 'external-target-suite-v1'
    },
    selectedTargets: [
      {
        id: 'owned-lab',
        vendor: 'internal',
        requiresProxy: false,
        enabled: true,
        approvalStatus: 'approved',
        notes: 'owned target'
      }
    ],
    profileId: 'ephemeral',
    networkCohortId: 'local-default',
    routeId: 'external-request-control-v1',
    cookieReplayMode: 'storage-state',
    storageStatePath: '/tmp/state.json',
    storageStateCookieCount: 3,
    seedCookieCount: 1,
    listOnly: false,
    dryRun: true
  })

  assert.match(plan, /Request-Control Lane/)
  assert.match(plan, /owned-lab/)
  assert.match(plan, /dry-run/)
  assert.match(plan, /storage-state/)
  assert.match(plan, /\/tmp\/state\.json/)
  assert.match(plan, /Storage-state cookies: `3`/)
  assert.match(plan, /Applicable seed cookies: `1`/)

  const summary = renderRequestControlSummary({
    runId: 'run-1',
    runFamily: 'family-1',
    suiteVersion: 'external-request-control-v1',
    routeId: 'external-request-control-v1',
    profileId: 'ephemeral',
    networkCohortId: 'local-default',
    proxyMode: 'direct-only',
    cookieReplayMode: 'storage-state',
    storageStatePath: '/tmp/state.json',
    storageStateCookieCount: 3,
    seedCookieCount: 1,
    targets: [
      {
        id: 'owned-lab',
        status: 'ok',
        responseStatus: 200,
        challengeIndicators: [],
        redirectCount: 1,
        cookieCount: 2,
        finalUrl: 'https://example.com/final'
      }
    ]
  })

  assert.match(summary, /run-1/)
  assert.match(summary, /direct-only/)
  assert.match(summary, /storage-state/)
  assert.match(summary, /Storage-state cookies: `3`/)
  assert.match(summary, /Applicable seed cookies: `1`/)
  assert.match(summary, /owned-lab/)
  assert.match(summary, /https:\/\/example.com\/final/)
})
