import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { chromium } from 'playwright'

import {
  cloudflareBenignBrandFixture,
  blockedChallengeFixture,
  cloudflareAttentionRequiredFixture,
  cloudflareRussianChallengeFixture,
  datadomeChallengeFixture,
  datadomeDocsFixture,
  datadomeFrenchChallengeFixture
} from './external-challenge-fixtures.mjs'
import {
  buildExternalBrowserLaunchOptions,
  buildExternalLaunchProxyOptions,
  buildExternalInteractionPlan,
  createLocalExternalBenchmarkCatalog,
  createLocalExternalBenchmarkEnv,
  defaultCatalogPath,
  detectExternalChallengeIndicators,
  detectExternalEnvStatus,
  exampleDotEnvPath,
  filterExternalRuntimeReadinessSummary,
  isPlaceholderMetadataValue,
  isPlaceholderExternalTarget,
  localDotEnvPath,
  localCatalogPath,
  loadExternalStorageState,
  loadExternalBenchmarkEnv,
  loadExternalBenchmarkCatalog,
  resolveExternalProxyConfig,
  resolveExternalBrowserRuntimeOptions,
  resolveExternalRuntimePath,
  resolveExternalStorageStatePath,
  renderExternalCatalogValidation,
  renderExternalBenchmarkPlan,
  runExternalTarget,
  saveExternalStorageState,
  updateExternalBenchmarkEnv,
  saveExternalBenchmarkCatalog,
  selectExternalTargets,
  summarizeExternalCatalogReadiness,
  summarizeExternalRuntimeReadiness,
  updateExternalBenchmarkTarget,
  validateExternalLiveTargets
} from './run-external-benchmarks.mjs'
import { stealth } from '../../dist/index.js'

test('loadExternalBenchmarkCatalog normalizes targets from json', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'external-benchmark-catalog-'))
  const configPath = path.join(tempDir, 'catalog.json')
  await fs.writeFile(
    configPath,
    JSON.stringify({
      suiteVersion: 'external-target-suite-v1',
      targets: [
        {
          id: 'cloudflare-owned-lab',
          url: 'https://example.invalid/cf',
          vendor: 'cloudflare',
          enabled: false,
          approvalStatus: 'planned',
          proxyCohortId: 'proxy-lab',
          requiresProxy: true,
          interactionProfile: 'context-probes-v1',
          challengePatterns: [{ id: 'cloudflare', pattern: 'cloudflare' }]
        }
      ]
    })
  )

  const catalog = await loadExternalBenchmarkCatalog(configPath)
  assert.equal(catalog.suiteVersion, 'external-target-suite-v1')
  assert.equal(catalog.targets.length, 1)
  assert.equal(catalog.targets[0].id, 'cloudflare-owned-lab')
  assert.equal(catalog.targets[0].enabled, false)
  assert.equal(catalog.targets[0].approvalStatus, 'planned')
  assert.equal(catalog.targets[0].proxyCohortId, 'proxy-lab')
  assert.equal(catalog.targets[0].requiresProxy, true)
  assert.equal(catalog.targets[0].interactionProfile, 'context-probes-v1')
})

test('selectExternalTargets respects requested ids and disabled targets', () => {
  const catalog = {
    suiteVersion: 'external-target-suite-v1',
    routeId: 'external-target-suite-v1',
    targets: [
      {
        id: 'a',
        label: 'A',
        vendor: 'cloudflare',
        url: 'https://example.invalid/a',
        enabled: false,
        approvalStatus: 'planned',
        owner: 'team-a',
        proxyCohortId: 'proxy-a',
        requiresProxy: true,
        settleMs: 5_000,
        timeoutMs: 30_000,
        notes: '',
        tags: [],
        challengePatterns: []
      },
      {
        id: 'b',
        label: 'B',
        vendor: 'datadome',
        url: 'https://example.invalid/b',
        enabled: true,
        approvalStatus: 'approved',
        owner: 'team-b',
        proxyCohortId: null,
        requiresProxy: false,
        settleMs: 5_000,
        timeoutMs: 30_000,
        notes: '',
        tags: [],
        challengePatterns: []
      }
    ]
  }

  assert.deepEqual(
    selectExternalTargets(catalog, {}).map(target => target.id),
    ['b']
  )
  assert.deepEqual(
    selectExternalTargets(catalog, { includeDisabled: true }).map(target => target.id),
    ['a', 'b']
  )
  assert.deepEqual(
    selectExternalTargets(catalog, {
      includeDisabled: true,
      targetIds: 'a'
    }).map(target => target.id),
    ['a']
  )
})

test('renderExternalBenchmarkPlan includes proxy and target details', () => {
  const markdown = renderExternalBenchmarkPlan({
    catalogPath: '/tmp/external-benchmark-targets.local.json',
    catalog: {
      suiteVersion: 'external-target-suite-v1'
    },
    selectedTargets: [
      {
        id: 'cloudflare-owned-lab',
        vendor: 'cloudflare',
        requiresProxy: true,
        interactionProfile: 'context-probes-v1',
        enabled: true,
        approvalStatus: 'approved',
        proxyCohortId: 'proxy-cohort-a',
        notes: 'owned route'
      }
    ],
    profileId: 'ephemeral',
    networkCohortId: 'proxy-cohort',
    routeId: 'external-target-suite-v1',
    listOnly: true,
    dryRun: true,
    proxyServer: 'http://127.0.0.1:8080'
  })

  assert.match(markdown, /external-target-suite-v1/)
  assert.match(markdown, /external-benchmark-targets\.local\.json/)
  assert.match(markdown, /proxy-cohort/)
  assert.match(markdown, /cloudflare-owned-lab/)
  assert.match(markdown, /http:\/\/127\.0\.0\.1:8080/)
  assert.match(markdown, /context-probes-v1/)
  assert.match(markdown, /Mode: `list`/)
})

test('resolveExternalBrowserRuntimeOptions normalizes browser runtime flags', () => {
  const runtimeOptions = resolveExternalBrowserRuntimeOptions(
    {
      headless: 'false',
      browserChannel: 'chrome',
      executablePath: './Browsers/Chrome',
      userDataDir: './profiles/challenge',
      storageState: './state/in.json',
      saveStorageState: './state/out.json'
    },
    '/tmp/external-runtime'
  )

  assert.equal(runtimeOptions.headless, false)
  assert.equal(runtimeOptions.browserChannel, 'chrome')
  assert.equal(
    runtimeOptions.executablePath,
    path.join('/tmp/external-runtime', 'Browsers/Chrome')
  )
  assert.equal(
    runtimeOptions.userDataDir,
    path.join('/tmp/external-runtime', 'profiles/challenge')
  )
  assert.equal(
    runtimeOptions.storageStatePath,
    path.join('/tmp/external-runtime', 'state/in.json')
  )
  assert.equal(
    runtimeOptions.saveStorageStatePath,
    path.join('/tmp/external-runtime', 'state/out.json')
  )
})

test('buildExternalBrowserLaunchOptions combines runtime and proxy settings', () => {
  const launchOptions = buildExternalBrowserLaunchOptions(
    {
      headless: false,
      browserChannel: 'chrome',
      executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    },
    {
      proxyServer: 'http://127.0.0.1:8080',
      proxyUsername: 'alice',
      proxyPassword: 'secret'
    }
  )

  assert.equal(launchOptions.headless, false)
  assert.equal(launchOptions.channel, 'chrome')
  assert.match(String(launchOptions.executablePath), /Google Chrome/)
  assert.equal(launchOptions.proxy?.server, 'http://127.0.0.1:8080')
  assert.equal(launchOptions.proxy?.username, 'alice')
  assert.equal(launchOptions.proxy?.password, 'secret')
})

test('buildExternalInteractionPlan expands context-probes-v1', () => {
  assert.deepEqual(
    buildExternalInteractionPlan('context-probes-v1').map(step => step.id),
    ['cross-origin-iframe-probe', 'popup-probe']
  )
  assert.deepEqual(buildExternalInteractionPlan('none'), [])
})

test('external storage-state helpers resolve, save, and reload state files', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'external-storage-state-'))
  const browser = await stealth(chromium).launch({ headless: true })
  const context = await browser.newContext()
  const page = await context.newPage()
  const storageStatePath = resolveExternalStorageStatePath(
    './state.json',
    tempDir
  )

  try {
    assert.equal(resolveExternalRuntimePath('', tempDir), null)
    assert.equal(
      resolveExternalRuntimePath('./profile', tempDir),
      path.join(tempDir, 'profile')
    )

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

test('runExternalTarget records popup and cross-origin iframe interaction probes', async () => {
  const server = http.createServer((req, res) => {
    res.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store'
    })
    res.end(`<!doctype html><html><head><title>Owned Lab</title></head><body><h1>Welcome</h1><p>No challenge here.</p></body></html>`)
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
    path.join(os.tmpdir(), 'external-benchmark-target-artifacts-')
  )

  try {
    const result = await runExternalTarget(page, {
      id: 'owned-lab',
      label: 'Owned Lab',
      vendor: 'internal',
      url: `http://127.0.0.1:${address.port}/`,
      enabled: true,
      approvalStatus: 'approved',
      owner: 'team-stealth',
      proxyCohortId: null,
      requiresProxy: false,
      interactionProfile: 'context-probes-v1',
      settleMs: 50,
      timeoutMs: 5_000,
      notes: '',
      tags: [],
      challengePatterns: []
    }, { targetDir: artifactsDir })

    assert.equal(result.status, 'ok')
    assert.equal(result.interactionProfile, 'context-probes-v1')
    assert.deepEqual(
      result.interactionResults.map(step => step.id),
      ['cross-origin-iframe-probe', 'popup-probe']
    )
    assert.ok(result.interactionResults.every(step => step.status === 'ok'))
    assert.equal(result.interactionSummary.profile, 'context-probes-v1')
    assert.equal(result.interactionSummary.okCount, 2)
    assert.equal(result.interactionSummary.stepCount, 2)

    const crossOriginProbe = result.interactionResults.find(
      step => step.id === 'cross-origin-iframe-probe'
    )
    assert.equal(crossOriginProbe?.snapshot?.origin, 'null')
    assert.equal(crossOriginProbe?.snapshot?.hasHeadlessChrome, false)
    assert.match(String(crossOriginProbe?.resultPath), /^interactions\//)
    assert.match(String(crossOriginProbe?.screenshotPath), /^interactions\//)
    await fs.access(path.join(artifactsDir, String(crossOriginProbe?.resultPath)))
    await fs.access(path.join(artifactsDir, String(crossOriginProbe?.screenshotPath)))

    const popupProbe = result.interactionResults.find(
      step => step.id === 'popup-probe'
    )
    assert.match(String(popupProbe?.snapshot?.href), /^about:blank/)
    assert.equal(popupProbe?.snapshot?.hasHeadlessChrome, false)
    assert.match(String(popupProbe?.resultPath), /^interactions\//)
    assert.match(String(popupProbe?.screenshotPath), /^interactions\//)
    await fs.access(path.join(artifactsDir, String(popupProbe?.resultPath)))
    await fs.access(path.join(artifactsDir, String(popupProbe?.screenshotPath)))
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

test('runExternalTarget avoids false cloudflare challenge matches on owned lab copy', async () => {
  const server = http.createServer((req, res) => {
    res.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store'
    })
    res.end(
      '<!doctype html><html><head><title>Owned Lab</title></head><body><h1>Cloudflare-hosted stand</h1><p>No challenge here.</p></body></html>'
    )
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

  try {
    const result = await runExternalTarget(page, {
      id: 'owned-lab-copy',
      label: 'Owned Lab Copy',
      vendor: 'internal',
      url: `http://127.0.0.1:${address.port}/`,
      enabled: true,
      approvalStatus: 'approved',
      owner: 'team-stealth',
      proxyCohortId: null,
      requiresProxy: false,
      interactionProfile: 'none',
      settleMs: 50,
      timeoutMs: 5_000,
      notes: '',
      tags: [],
      challengePatterns: [
        {
          id: 'cloudflare',
          pattern: 'just a moment|attention required|performing security verification'
        }
      ]
    }, {})

    assert.equal(result.status, 'ok')
    assert.deepEqual(result.challengeIndicators, [])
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

test('detectExternalChallengeIndicators recognizes localized cloudflare interstitial text', () => {
  const indicators = detectExternalChallengeIndicators(
    {
      id: 'localized-cloudflare',
      challengePatterns: []
    },
    cloudflareRussianChallengeFixture.snapshot
  )

  assert.deepEqual(indicators, ['cloudflare'])
})

test('detectExternalChallengeIndicators keeps default cloudflare signals when target overrides patterns', () => {
  const indicators = detectExternalChallengeIndicators(
    {
      id: 'localized-cloudflare-with-custom-patterns',
      challengePatterns: [
        {
          id: 'cloudflare',
          pattern: 'just a moment|attention required|performing security verification'
        }
      ]
    },
    cloudflareRussianChallengeFixture.snapshot
  )

  assert.deepEqual(indicators, ['cloudflare'])
})

test('detectExternalChallengeIndicators recognizes alternate english cloudflare interstitial copy', () => {
  const indicators = detectExternalChallengeIndicators(
    {
      id: 'attention-required-cloudflare',
      challengePatterns: []
    },
    cloudflareAttentionRequiredFixture.snapshot
  )

  assert.deepEqual(indicators, ['cloudflare'])
})

test('detectExternalChallengeIndicators recognizes datadome challenge copy', () => {
  const indicators = detectExternalChallengeIndicators(
    {
      id: 'datadome-challenge',
      challengePatterns: []
    },
    datadomeChallengeFixture.snapshot
  )

  assert.deepEqual(indicators, ['datadome'])
})

test('detectExternalChallengeIndicators recognizes localized datadome challenge copy', () => {
  const indicators = detectExternalChallengeIndicators(
    {
      id: 'datadome-fr-challenge',
      challengePatterns: []
    },
    datadomeFrenchChallengeFixture.snapshot
  )

  assert.deepEqual(indicators, ['datadome'])
})

test('detectExternalChallengeIndicators recognizes blocked pages without vendor-specific copy', () => {
  const indicators = detectExternalChallengeIndicators(
    {
      id: 'blocked-challenge',
      challengePatterns: []
    },
    blockedChallengeFixture.snapshot
  )

  assert.deepEqual(indicators, ['blocked'])
})

test('detectExternalChallengeIndicators does not match benign cloudflare brand mentions', () => {
  const indicators = detectExternalChallengeIndicators(
    {
      id: 'benign-cloudflare-brand',
      challengePatterns: []
    },
    cloudflareBenignBrandFixture.snapshot
  )

  assert.deepEqual(indicators, [])
})

test('detectExternalChallengeIndicators does not match benign datadome docs mentions', () => {
  const indicators = detectExternalChallengeIndicators(
    {
      id: 'benign-datadome-docs',
      challengePatterns: []
    },
    datadomeDocsFixture.snapshot
  )

  assert.deepEqual(indicators, [])
})

test('placeholder targets are rejected for live runs', () => {
  const target = {
    id: 'cloudflare-owned-lab',
    label: 'Cloudflare',
    vendor: 'cloudflare',
    url: 'https://example.invalid/cloudflare-owned-lab',
    enabled: true,
    approvalStatus: 'approved',
    proxyCohortId: 'proxy-cohort-a',
    requiresProxy: true,
    settleMs: 5_000,
    timeoutMs: 30_000,
    notes: '',
    tags: [],
    challengePatterns: []
  }

  assert.equal(isPlaceholderExternalTarget(target), true)
  assert.throws(() => validateExternalLiveTargets([target]), /Placeholder target/)
})

test('disabled targets are rejected for live runs', () => {
  const target = {
    id: 'disabled-real-target',
    label: 'Disabled real target',
    vendor: 'cloudflare',
    url: 'https://example.com/owned-route',
    enabled: false,
    approvalStatus: 'approved',
    proxyCohortId: 'proxy-cohort-a',
    requiresProxy: true,
    settleMs: 5_000,
    timeoutMs: 30_000,
    notes: '',
    tags: [],
    challengePatterns: []
  }

  assert.equal(isPlaceholderExternalTarget(target), false)
  assert.throws(() => validateExternalLiveTargets([target]), /Disabled target/)
})

test('targets with placeholder owners are rejected for live runs', () => {
  const target = {
    id: 'owner-placeholder-target',
    label: 'Owner placeholder target',
    vendor: 'cloudflare',
    url: 'https://example.com/owned-route',
    enabled: true,
    approvalStatus: 'approved',
    owner: 'replace-with-owner',
    proxyCohortId: 'proxy-cohort-a',
    requiresProxy: true,
    settleMs: 5_000,
    timeoutMs: 30_000,
    notes: '',
    tags: [],
    challengePatterns: []
  }

  assert.equal(isPlaceholderMetadataValue(target.owner), true)
  assert.throws(() => validateExternalLiveTargets([target]), /Missing owner target/)
})

test('unapproved targets are rejected for live runs', () => {
  const target = {
    id: 'planned-real-target',
    label: 'Planned real target',
    vendor: 'cloudflare',
    url: 'https://example.com/owned-route',
    enabled: true,
    approvalStatus: 'planned',
    proxyCohortId: 'proxy-cohort-a',
    requiresProxy: true,
    settleMs: 5_000,
    timeoutMs: 30_000,
    notes: '',
    tags: [],
    challengePatterns: []
  }

  assert.throws(() => validateExternalLiveTargets([target]), /Unapproved target/)
})

test('proxy-backed targets without a cohort are rejected for live runs', () => {
  const target = {
    id: 'missing-cohort-target',
    label: 'Missing cohort target',
    vendor: 'cloudflare',
    url: 'https://example.com/owned-route',
    enabled: true,
    approvalStatus: 'approved',
    proxyCohortId: null,
    requiresProxy: true,
    settleMs: 5_000,
    timeoutMs: 30_000,
    notes: '',
    tags: [],
    challengePatterns: []
  }

  assert.throws(() => validateExternalLiveTargets([target]), /Missing proxy cohort/)
})

test('createLocalExternalBenchmarkCatalog copies the example catalog once', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'external-benchmark-local-'))
  const tempExamplePath = path.join(tempDir, path.basename(defaultCatalogPath))
  const tempLocalPath = path.join(tempDir, path.basename(localCatalogPath))

  await fs.copyFile(defaultCatalogPath, tempExamplePath)

  const result = await createLocalExternalBenchmarkCatalog({
    examplePath: tempExamplePath,
    catalogPath: tempLocalPath
  })
  assert.equal(result.created, true)
  assert.equal(result.catalogPath, tempLocalPath)

  const createdCatalog = JSON.parse(await fs.readFile(tempLocalPath, 'utf8'))
  assert.ok(Array.isArray(createdCatalog.targets))

  const secondResult = await createLocalExternalBenchmarkCatalog({
    examplePath: tempExamplePath,
    catalogPath: tempLocalPath
  })
  assert.equal(secondResult.created, false)
})

test('createLocalExternalBenchmarkEnv copies the example env once', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'external-benchmark-env-template-'))
  const tempExamplePath = path.join(tempDir, path.basename(exampleDotEnvPath))
  const tempEnvPath = path.join(tempDir, path.basename(localDotEnvPath))

  await fs.writeFile(
    tempExamplePath,
    ['BENCHMARK_PROXY_SERVER=http://127.0.0.1:8080', 'BENCHMARK_PROXY_COHORT=proxy-a'].join(
      '\n'
    )
  )

  const result = await createLocalExternalBenchmarkEnv({
    examplePath: tempExamplePath,
    envPath: tempEnvPath
  })
  assert.equal(result.created, true)
  assert.equal(result.envPath, tempEnvPath)

  const createdEnv = await fs.readFile(tempEnvPath, 'utf8')
  assert.match(createdEnv, /BENCHMARK_PROXY_COHORT=proxy-a/)

  const secondResult = await createLocalExternalBenchmarkEnv({
    examplePath: tempExamplePath,
    envPath: tempEnvPath
  })
  assert.equal(secondResult.created, false)
})

test('updateExternalBenchmarkEnv preserves unrelated lines and updates tracked keys', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'external-benchmark-env-update-'))
  const envPath = path.join(tempDir, '.env.local')
  await fs.writeFile(
    envPath,
    [
      '# local overrides',
      'BENCHMARK_PROXY_SERVER=http://127.0.0.1:8080',
      'CUSTOM_VAR=keep-me',
      ''
    ].join('\n')
  )

  await updateExternalBenchmarkEnv(envPath, {
    BENCHMARK_PROXY_SERVER: 'http://127.0.0.1:9090',
    BENCHMARK_PROXY_COHORT: 'proxy-cohort-a'
  })

  const nextContents = await fs.readFile(envPath, 'utf8')
  assert.match(nextContents, /BENCHMARK_PROXY_SERVER=http:\/\/127\.0\.0\.1:9090/)
  assert.match(nextContents, /BENCHMARK_PROXY_COHORT=proxy-cohort-a/)
  assert.match(nextContents, /CUSTOM_VAR=keep-me/)
})

test('updateExternalBenchmarkTarget updates approval and runtime fields', () => {
  const catalog = {
    suiteVersion: 'external-target-suite-v1',
    routeId: 'external-target-suite-v1',
    targets: [
      {
        id: 'cloudflare-owned-lab',
        label: 'Cloudflare owned lab',
        vendor: 'cloudflare',
        url: 'https://example.invalid/cloudflare-owned-lab',
        enabled: false,
        approvalStatus: 'planned',
        owner: 'replace-with-owner',
        proxyCohortId: 'replace-with-proxy-cohort',
        requiresProxy: true,
        settleMs: 5_000,
        timeoutMs: 30_000,
        notes: '',
        tags: [],
        challengePatterns: []
      }
    ]
  }

  const updated = updateExternalBenchmarkTarget(catalog, 'cloudflare-owned-lab', {
    url: 'https://example.com/owned-route',
    enabled: true,
    approvalStatus: 'approved',
    owner: 'team-stealth',
    proxyCohortId: 'proxy-cohort-a',
    interactionProfile: 'context-probes-v1'
  })

  assert.equal(updated.targets[0].url, 'https://example.com/owned-route')
  assert.equal(updated.targets[0].enabled, true)
  assert.equal(updated.targets[0].approvalStatus, 'approved')
  assert.equal(updated.targets[0].owner, 'team-stealth')
  assert.equal(updated.targets[0].proxyCohortId, 'proxy-cohort-a')
  assert.equal(updated.targets[0].interactionProfile, 'context-probes-v1')
})

test('saveExternalBenchmarkCatalog writes a reusable catalog file', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'external-benchmark-save-'))
  const catalogPath = path.join(tempDir, 'catalog.json')
  const catalog = {
    suiteVersion: 'external-target-suite-v1',
    routeId: 'external-target-suite-v1',
    targets: [
      {
        id: 'ready-target',
        label: 'Ready target',
        vendor: 'cloudflare',
        url: 'https://example.com/owned-route',
        enabled: true,
        approvalStatus: 'approved',
        owner: 'team-ready',
        proxyCohortId: 'proxy-cohort-a',
        requiresProxy: true,
        settleMs: 5_000,
        timeoutMs: 30_000,
        notes: '',
        tags: [],
        challengePatterns: []
      }
    ]
  }

  await saveExternalBenchmarkCatalog(catalogPath, catalog)
  const loaded = await loadExternalBenchmarkCatalog(catalogPath)
  assert.equal(loaded.targets[0].approvalStatus, 'approved')
  assert.equal(loaded.targets[0].owner, 'team-ready')
  assert.equal(loaded.targets[0].proxyCohortId, 'proxy-cohort-a')
})

test('loadExternalBenchmarkEnv reads .env-style files', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'external-benchmark-env-'))
  const envPath = path.join(tempDir, '.env')
  const envLocalPath = path.join(tempDir, '.env.local')

  await fs.writeFile(
    envPath,
    ['BENCHMARK_PROXY_SERVER=http://127.0.0.1:8080', 'IGNORED_LINE'].join('\n')
  )
  await fs.writeFile(
    envLocalPath,
    [
      'BENCHMARK_PROXY_USERNAME="local-user"',
      'BENCHMARK_PROXY_PASSWORD=local-pass',
      'BENCHMARK_PROXY_COHORT=proxy-cohort-a'
    ].join(
      '\n'
    )
  )

  const env = await loadExternalBenchmarkEnv([envPath, envLocalPath])
  assert.equal(env.BENCHMARK_PROXY_SERVER, 'http://127.0.0.1:8080')
  assert.equal(env.BENCHMARK_PROXY_USERNAME, 'local-user')
  assert.equal(env.BENCHMARK_PROXY_PASSWORD, 'local-pass')
  assert.equal(env.BENCHMARK_PROXY_COHORT, 'proxy-cohort-a')
  assert.equal(isPlaceholderMetadataValue('replace-with-owner'), true)
})

test('buildExternalLaunchProxyOptions omits placeholder proxy credentials', () => {
  assert.deepEqual(
    buildExternalLaunchProxyOptions({
      proxyServer: 'http://127.0.0.1:8080',
      proxyUsername: null,
      proxyPassword: null
    }),
    {
      proxy: {
        server: 'http://127.0.0.1:8080'
      }
    }
  )
})

test('resolveExternalProxyConfig prefers cli over process and file env', async () => {
  const originalServer = process.env.BENCHMARK_PROXY_SERVER
  const originalUsername = process.env.BENCHMARK_PROXY_USERNAME
  const originalPassword = process.env.BENCHMARK_PROXY_PASSWORD
  const originalCohort = process.env.BENCHMARK_PROXY_COHORT

  process.env.BENCHMARK_PROXY_SERVER = 'http://process-env:8080'
  process.env.BENCHMARK_PROXY_USERNAME = 'process-user'
  process.env.BENCHMARK_PROXY_PASSWORD = 'process-pass'
  process.env.BENCHMARK_PROXY_COHORT = 'process-cohort'

  try {
    const proxy = await resolveExternalProxyConfig({
      proxyServer: 'http://cli:8080',
      proxyUsername: 'cli-user',
      proxyPassword: 'cli-pass',
      proxyCohortId: 'cli-cohort'
    })

    assert.equal(proxy.proxyServer, 'http://cli:8080')
    assert.equal(proxy.proxyUsername, 'cli-user')
    assert.equal(proxy.proxyPassword, 'cli-pass')
    assert.equal(proxy.proxyCohortId, 'cli-cohort')
    assert.equal(proxy.hasProxyServer, true)
  } finally {
    restoreEnv('BENCHMARK_PROXY_SERVER', originalServer)
    restoreEnv('BENCHMARK_PROXY_USERNAME', originalUsername)
    restoreEnv('BENCHMARK_PROXY_PASSWORD', originalPassword)
    restoreEnv('BENCHMARK_PROXY_COHORT', originalCohort)
  }
})

test('resolveExternalProxyConfig supports explicit no-proxy mode', async () => {
  const proxy = await resolveExternalProxyConfig({
    noProxy: true,
    proxyServer: 'http://cli:8080',
    proxyUsername: 'cli-user',
    proxyPassword: 'cli-pass',
    proxyCohortId: 'cli-cohort'
  })

  assert.equal(proxy.proxyServer, null)
  assert.equal(proxy.proxyUsername, null)
  assert.equal(proxy.proxyPassword, null)
  assert.equal(proxy.proxyCohortId, null)
  assert.equal(proxy.hasProxyServer, false)
})

test('detectExternalEnvStatus reports presence of local env files', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'external-benchmark-env-status-'))
  const tempEnvPath = path.join(tempDir, '.env.local')

  const missingStatus = await detectExternalEnvStatus(tempEnvPath)
  assert.equal(missingStatus.envFilePresent, false)

  await fs.writeFile(tempEnvPath, 'BENCHMARK_PROXY_SERVER=http://127.0.0.1:8080\n')
  const presentStatus = await detectExternalEnvStatus(tempEnvPath)
  assert.equal(presentStatus.envFilePresent, true)
  assert.equal(presentStatus.envPath, tempEnvPath)
})

test('summarizeExternalCatalogReadiness marks only enabled real urls as live-ready', () => {
  const summary = summarizeExternalCatalogReadiness({
    catalogPath: '/tmp/external-benchmark-targets.local.json',
    suiteVersion: 'external-target-suite-v1',
    routeId: 'external-target-suite-v1',
    targets: [
      {
        id: 'ready-target',
        label: 'Ready target',
        vendor: 'cloudflare',
        url: 'https://example.com/owned-route',
        enabled: true,
        approvalStatus: 'approved',
        owner: 'team-ready',
        proxyCohortId: 'proxy-cohort-a',
        requiresProxy: true
      },
      {
        id: 'disabled-target',
        label: 'Disabled target',
        vendor: 'datadome',
        url: 'https://example.com/disabled-route',
        enabled: false,
        approvalStatus: 'approved',
        owner: 'team-disabled',
        proxyCohortId: 'proxy-cohort-b',
        requiresProxy: true
      },
      {
        id: 'placeholder-target',
        label: 'Placeholder target',
        vendor: 'cloudflare',
        url: 'https://example.invalid/placeholder',
        enabled: true,
        approvalStatus: 'planned',
        owner: 'replace-with-owner',
        proxyCohortId: 'replace-with-proxy-cohort',
        requiresProxy: false
      }
    ]
  })

  assert.equal(summary.totalTargets, 3)
  assert.equal(summary.liveReadyTargets, 1)
  assert.deepEqual(
    summary.targetSummaries.map(target => [target.id, target.liveReady, target.issues]),
    [
      ['ready-target', true, []],
      ['disabled-target', false, ['disabled']],
      [
        'placeholder-target',
        false,
        ['approval-planned', 'owner-placeholder', 'placeholder-url']
      ]
    ]
  )
})

test('summarizeExternalRuntimeReadiness accounts for missing proxy config', () => {
  const runtimeSummary = summarizeExternalRuntimeReadiness(
    summarizeExternalCatalogReadiness({
      catalogPath: '/tmp/external-benchmark-targets.local.json',
      suiteVersion: 'external-target-suite-v1',
      routeId: 'external-target-suite-v1',
      targets: [
        {
          id: 'proxy-target',
          label: 'Proxy target',
          vendor: 'cloudflare',
          url: 'https://example.com/owned-route',
          enabled: true,
          approvalStatus: 'approved',
          owner: 'team-proxy',
          proxyCohortId: 'proxy-cohort-a',
          requiresProxy: true
        },
        {
          id: 'direct-target',
          label: 'Direct target',
          vendor: 'datadome',
          url: 'https://example.com/direct-route',
          enabled: true,
          approvalStatus: 'approved',
          owner: 'team-direct',
          proxyCohortId: null,
          requiresProxy: false
        }
      ]
    }),
    {
      proxyServer: null,
      proxyUsername: undefined,
      proxyPassword: undefined,
      proxyCohortId: null,
      hasProxyServer: false
    },
    {
      envPath: '/tmp/.env.local',
      envFilePresent: false
    }
  )

  assert.equal(runtimeSummary.liveReadyTargets, 2)
  assert.equal(runtimeSummary.runReadyTargets, 1)
  assert.equal(runtimeSummary.proxyConfigured, false)
  assert.equal(runtimeSummary.envFilePresent, false)
  assert.deepEqual(
    runtimeSummary.targetSummaries.map(target => [target.id, target.runReady, target.runtimeIssues]),
    [
      ['proxy-target', false, ['proxy-config-missing', 'proxy-cohort-unset']],
      ['direct-target', true, []]
    ]
  )
})

test('summarizeExternalRuntimeReadiness catches proxy cohort mismatch', () => {
  const runtimeSummary = summarizeExternalRuntimeReadiness(
    summarizeExternalCatalogReadiness({
      catalogPath: '/tmp/external-benchmark-targets.local.json',
      suiteVersion: 'external-target-suite-v1',
      routeId: 'external-target-suite-v1',
      targets: [
        {
          id: 'proxy-target',
          label: 'Proxy target',
          vendor: 'cloudflare',
          url: 'https://example.com/owned-route',
          enabled: true,
          approvalStatus: 'approved',
          owner: 'team-proxy',
          proxyCohortId: 'proxy-cohort-a',
          requiresProxy: true
        }
      ]
    }),
    {
      proxyServer: 'http://127.0.0.1:8080',
      proxyUsername: 'user',
      proxyPassword: 'pass',
      proxyCohortId: 'proxy-cohort-b',
      hasProxyServer: true
    },
    {
      envPath: '/tmp/.env.local',
      envFilePresent: true
    }
  )

  assert.equal(runtimeSummary.runReadyTargets, 0)
  assert.equal(runtimeSummary.configuredProxyCohortId, 'proxy-cohort-b')
  assert.deepEqual(runtimeSummary.targetSummaries[0].runtimeIssues, ['proxy-cohort-mismatch'])
})

test('filterExternalRuntimeReadinessSummary narrows to requested targets', () => {
  const summary = filterExternalRuntimeReadinessSummary(
    {
      catalogPath: '/tmp/external-benchmark-targets.local.json',
      suiteVersion: 'external-target-suite-v1',
      routeId: 'external-target-suite-v1',
      totalTargets: 2,
      liveReadyTargets: 1,
      envPath: '/tmp/.env.local',
      envFilePresent: true,
      proxyConfigured: true,
      configuredProxyCohortId: 'proxy-cohort-a',
      runReadyTargets: 1,
      targetSummaries: [
        {
          id: 'ready-target',
          vendor: 'cloudflare',
          enabled: true,
          approvalStatus: 'approved',
          owner: 'team-ready',
          requiresProxy: true,
          proxyCohortId: 'proxy-cohort-a',
          liveReady: true,
          runReady: true,
          runtimeIssues: []
        },
        {
          id: 'blocked-target',
          vendor: 'datadome',
          enabled: false,
          approvalStatus: 'planned',
          owner: 'replace-with-owner',
          requiresProxy: true,
          proxyCohortId: 'replace-with-proxy-cohort',
          liveReady: false,
          runReady: false,
          runtimeIssues: ['disabled']
        }
      ]
    },
    'ready-target'
  )

  assert.equal(summary.totalTargets, 1)
  assert.equal(summary.liveReadyTargets, 1)
  assert.equal(summary.runReadyTargets, 1)
  assert.deepEqual(summary.targetSummaries.map(target => target.id), ['ready-target'])
})

test('filterExternalRuntimeReadinessSummary throws on unknown target ids', () => {
  assert.throws(
    () =>
      filterExternalRuntimeReadinessSummary(
        {
          catalogPath: '/tmp/external-benchmark-targets.local.json',
          suiteVersion: 'external-target-suite-v1',
          routeId: 'external-target-suite-v1',
          totalTargets: 0,
          liveReadyTargets: 0,
          envPath: '/tmp/.env.local',
          envFilePresent: true,
          proxyConfigured: false,
          configuredProxyCohortId: null,
          runReadyTargets: 0,
          targetSummaries: []
        },
        'missing-target'
      ),
    /Unknown external benchmark target/
  )
})

test('renderExternalCatalogValidation includes live-ready summary', () => {
  const markdown = renderExternalCatalogValidation({
    catalogPath: '/tmp/external-benchmark-targets.local.json',
    suiteVersion: 'external-target-suite-v1',
    routeId: 'external-target-suite-v1',
    totalTargets: 2,
    liveReadyTargets: 1,
    envPath: '/tmp/.env.local',
    envFilePresent: true,
    proxyConfigured: false,
    configuredProxyCohortId: null,
    runReadyTargets: 1,
    targetSummaries: [
      {
        id: 'ready-target',
        vendor: 'cloudflare',
        enabled: true,
        approvalStatus: 'approved',
        owner: 'team-ready',
        requiresProxy: true,
        proxyCohortId: 'proxy-cohort-a',
        liveReady: true,
        runReady: true,
        runtimeIssues: []
      },
      {
        id: 'placeholder-target',
        vendor: 'datadome',
        enabled: true,
        approvalStatus: 'planned',
        owner: 'replace-with-owner',
        requiresProxy: false,
        proxyCohortId: null,
        liveReady: false,
        runReady: false,
        runtimeIssues: ['approval-planned', 'owner-placeholder', 'placeholder-url']
      }
    ]
  })

  assert.match(markdown, /Live-ready targets: `1`/)
  assert.match(markdown, /Local env file: `present`/)
  assert.match(markdown, /Local env path: `\/tmp\/.env.local`/)
  assert.match(markdown, /Proxy configured: `no`/)
  assert.match(markdown, /Proxy cohort: `none`/)
  assert.match(markdown, /Run-ready targets: `1`/)
  assert.match(markdown, /ready-target/)
  assert.match(markdown, /proxy-cohort-a/)
  assert.match(markdown, /placeholder-url/)
  assert.match(markdown, /## Next Actions/)
  assert.match(markdown, /benchmark:external:proxy/)
  assert.match(markdown, /benchmark:external:target/)
})

function restoreEnv(key, value) {
  if (value === undefined) {
    delete process.env[key]
    return
  }
  process.env[key] = value
}
