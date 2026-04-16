import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import {
  captureExternalCdpStorageState,
  listCdpCaptureCandidates,
  selectCdpCaptureCandidate,
  summarizeCapturedCdpStorageState
} from './capture-external-cdp-storage-state.mjs'

function createFakePage(url) {
  return {
    url() {
      return url
    }
  }
}

function createFakeContext(pages, storageState) {
  return {
    pages() {
      return pages
    },
    async storageState() {
      return storageState
    }
  }
}

test('listCdpCaptureCandidates flattens contexts and pages', () => {
  const browser = {
    contexts() {
      return [
        createFakeContext([createFakePage('https://example.com')], { cookies: [] }),
        createFakeContext([createFakePage('https://challenge.oyaebu.ru/post-clearance-probes-v1')], {
          cookies: []
        })
      ]
    }
  }

  const candidates = listCdpCaptureCandidates(browser)
  assert.equal(candidates.length, 2)
  assert.equal(candidates[1].url, 'https://challenge.oyaebu.ru/post-clearance-probes-v1')
})

test('selectCdpCaptureCandidate prefers hostname and url fragment matches', () => {
  const browser = {
    contexts() {
      return [
        createFakeContext(
          [
            createFakePage('https://example.com'),
            createFakePage('https://challenge.oyaebu.ru/post-clearance-probes-v1')
          ],
          { cookies: [] }
        )
      ]
    }
  }

  const candidate = selectCdpCaptureCandidate(browser, {
    hostname: 'challenge.oyaebu.ru',
    urlContains: 'post-clearance'
  })

  assert.equal(candidate?.url, 'https://challenge.oyaebu.ru/post-clearance-probes-v1')
})

test('summarizeCapturedCdpStorageState reports host-relevant cookies', () => {
  const markdown = summarizeCapturedCdpStorageState({
    cdpUrl: 'http://127.0.0.1:9222',
    hostname: 'challenge.oyaebu.ru',
    matchedPageUrl: 'https://challenge.oyaebu.ru/post-clearance-probes-v1',
    totalCookies: 5,
    hostRelevantCookies: [
      {
        name: 'cf_clearance',
        domain: '.oyaebu.ru',
        path: '/',
        secure: true,
        httpOnly: true,
        sameSite: 'None'
      }
    ],
    outputPath: '/tmp/state.json'
  })

  assert.match(markdown, /External CDP Storage State Capture/)
  assert.match(markdown, /cf_clearance/)
  assert.match(markdown, /Host-relevant cookies: `1`/)
})

test('captureExternalCdpStorageState writes reduced host-only storage state', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capture-cdp-state-'))
  const outputPath = path.join(tempDir, 'state.json')
  const summaryPath = path.join(tempDir, 'summary.md')

  const browser = {
    contexts() {
      return [
        createFakeContext(
          [createFakePage('https://challenge.oyaebu.ru/post-clearance-probes-v1')],
          {
            cookies: [
              {
                name: 'cf_clearance',
                value: 'token',
                domain: '.oyaebu.ru',
                path: '/',
                secure: true,
                httpOnly: true,
                sameSite: 'None'
              },
              {
                name: '__cf_bm',
                value: 'token',
                domain: '.dash.cloudflare.com',
                path: '/',
                secure: true,
                httpOnly: true,
                sameSite: 'None'
              }
            ],
            origins: []
          }
        )
      ]
    },
    async close() {}
  }

  try {
    const result = await captureExternalCdpStorageState(
      {
        cdpUrl: 'http://127.0.0.1:9222',
        hostname: 'challenge.oyaebu.ru',
        outputPath,
        summaryPath
      },
      {
        async connectOverCDP() {
          return browser
        }
      }
    )

    const written = JSON.parse(await fs.readFile(outputPath, 'utf8'))
    const summary = await fs.readFile(summaryPath, 'utf8')

    assert.equal(result.hostRelevantCookies.length, 1)
    assert.equal(written.cookies.length, 1)
    assert.equal(written.cookies[0].name, 'cf_clearance')
    assert.match(summary, /cf_clearance/)
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true })
  }
})
