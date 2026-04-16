import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import {
  buildStorageStateFromCookies,
  filterCookiesForHostname,
  loadCookieImportCandidates,
  normalizeImportedCookies,
  parseCookieJson,
  parseNetscapeCookies,
  renderImportedCookieStateSummary
} from './import-external-cookie-state.mjs'

test('parseCookieJson accepts array and storage-state object formats', () => {
  const arrayCookies = parseCookieJson(
    JSON.stringify([{ name: 'cf_clearance', value: 'token', domain: '.example.com' }])
  )
  const stateCookies = parseCookieJson(
    JSON.stringify({
      cookies: [{ name: 'cf_clearance', value: 'token', domain: '.example.com' }],
      origins: []
    })
  )

  assert.equal(arrayCookies.length, 1)
  assert.equal(stateCookies.length, 1)
})

test('parseNetscapeCookies reads tab-separated cookie files', () => {
  const cookies = parseNetscapeCookies(
    [
      '# Netscape HTTP Cookie File',
      '.example.com\tTRUE\t/\tTRUE\t1893456000\tcf_clearance\ttoken'
    ].join('\n')
  )

  assert.deepEqual(cookies, [
    {
      name: 'cf_clearance',
      value: 'token',
      domain: '.example.com',
      path: '/',
      secure: true,
      expires: '1893456000'
    }
  ])
})

test('normalizeImportedCookies keeps only valid unique cookies', () => {
  const cookies = normalizeImportedCookies([
    {
      name: 'cf_clearance',
      value: 'token',
      domain: '.example.com',
      path: '/',
      secure: true,
      sameSite: 'none'
    },
    {
      name: 'cf_clearance',
      value: 'other-token',
      domain: '.example.com',
      path: '/',
      secure: true
    },
    {
      value: 'missing-name',
      domain: '.example.com'
    }
  ])

  assert.deepEqual(cookies, [
    {
      name: 'cf_clearance',
      value: 'token',
      domain: '.example.com',
      path: '/',
      expires: -1,
      httpOnly: false,
      secure: true,
      sameSite: 'None'
    }
  ])
})

test('filterCookiesForHostname keeps only matching host cookies', () => {
  const filtered = filterCookiesForHostname(
    normalizeImportedCookies([
      {
        name: 'cf_clearance',
        value: 'token',
        domain: '.challenge.oyaebu.ru'
      },
      {
        name: 'other',
        value: 'token',
        domain: '.dash.cloudflare.com'
      }
    ]),
    'challenge.oyaebu.ru'
  )

  assert.deepEqual(filtered.map(cookie => cookie.name), ['cf_clearance'])
})

test('loadCookieImportCandidates auto-detects json and netscape input', () => {
  const jsonCandidates = loadCookieImportCandidates(
    JSON.stringify([{ name: 'cookie-a', value: '1', domain: '.example.com' }]),
    'auto'
  )
  const netscapeCandidates = loadCookieImportCandidates(
    '.example.com\tTRUE\t/\tFALSE\t1893456000\tcookie-b\t2',
    'auto'
  )

  assert.equal(jsonCandidates.length, 1)
  assert.equal(netscapeCandidates.length, 1)
})

test('buildStorageStateFromCookies creates a minimal playwright state object', () => {
  const storageState = buildStorageStateFromCookies([
    {
      name: 'cf_clearance',
      value: 'token',
      domain: '.example.com',
      path: '/',
      expires: -1,
      httpOnly: false,
      secure: true,
      sameSite: 'Lax'
    }
  ])

  assert.deepEqual(storageState, {
    cookies: [
      {
        name: 'cf_clearance',
        value: 'token',
        domain: '.example.com',
        path: '/',
        expires: -1,
        httpOnly: false,
        secure: true,
        sameSite: 'Lax'
      }
    ],
    origins: []
  })
})

test('renderImportedCookieStateSummary lists the host-relevant cookie set', () => {
  const markdown = renderImportedCookieStateSummary({
    inputPath: '/tmp/cookies.json',
    format: 'json',
    hostname: 'challenge.oyaebu.ru',
    totalImported: 3,
    applicableCookies: [
      {
        name: 'cf_clearance',
        domain: '.challenge.oyaebu.ru',
        path: '/',
        secure: true,
        httpOnly: true,
        sameSite: 'None'
      }
    ],
    outputPath: '/tmp/state.json'
  })

  assert.match(markdown, /Imported External Cookie State/)
  assert.match(markdown, /challenge\.oyaebu\.ru/)
  assert.match(markdown, /cf_clearance/)
})

test('imported cookie state can be written as a minimal storage-state file', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'import-cookie-state-'))
  const outputPath = path.join(tempDir, 'state.json')

  try {
    const storageState = buildStorageStateFromCookies(
      filterCookiesForHostname(
        normalizeImportedCookies([
          {
            name: 'cf_clearance',
            value: 'token',
            domain: '.challenge.oyaebu.ru'
          }
        ]),
        'challenge.oyaebu.ru'
      )
    )

    await fs.writeFile(outputPath, JSON.stringify(storageState, null, 2), 'utf8')
    const written = JSON.parse(await fs.readFile(outputPath, 'utf8'))

    assert.equal(written.cookies.length, 1)
    assert.equal(written.cookies[0].name, 'cf_clearance')
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true })
  }
})
