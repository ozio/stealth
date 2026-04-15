import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { expect, test } from '@playwright/test'
import { chromium } from 'playwright'

import { addExtra, stealth } from '../src/index.js'
import { startTestServer } from './helpers/test-server.js'

test('user-agent override updates headers and client hints on live requests', async () => {
  const server = await startTestServer()
  const browser = await addExtra(chromium).use(
    stealth({
      enabledEvasions: ['user-agent-override', 'navigator.languages'],
      evasionOptions: {
        'user-agent-override': {
          userAgent:
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.224 Safari/537.36',
          locale: 'de-DE,de'
        }
      }
    })
  ).launch({ headless: true })

  try {
    const context = await browser.newContext()
    const page = await context.newPage()

    await page.goto(`${server.origin}/accept-ch`)
    await page.waitForTimeout(50)
    const headerSnapshot = await page.evaluate(async origin => {
      const response = await fetch(`${origin}/headers`, { cache: 'no-store' })
      return response.json()
    }, server.origin)

    const clientSnapshot = await page.evaluate(() => {
      const uaData = (navigator as Navigator & {
        userAgentData?: {
          brands: Array<{ brand: string; version: string }>
          mobile: boolean
          platform: string
        }
      }).userAgentData
      return {
        language: navigator.language,
        languages: navigator.languages,
        userAgent: navigator.userAgent,
        userAgentData: uaData
          ? {
              brands: uaData.brands,
              mobile: uaData.mobile,
              platform: uaData.platform
            }
          : null
      }
    })

    const headers = normalizeHeaders(headerSnapshot.headers)
    expect(headers['user-agent']).toContain('Chrome/120.0.6099.224')
    expect(headers['user-agent']).not.toContain('HeadlessChrome')
    expect(headers['accept-language']).toContain('de-DE')
    expect(headers['sec-ch-ua']).toContain('Chromium')
    expect(headers['sec-ch-ua-full-version'] ?? '"120.0.6099.224"').toBe(
      '"120.0.6099.224"'
    )
    if (headers['sec-ch-ua-full-version-list']) {
      expect(headers['sec-ch-ua-full-version-list']).toContain('120.0.6099.224')
    }
    expect(headers['sec-ch-ua-platform']).toContain('Windows')

    expect(clientSnapshot.language).toBe('de-DE')
    expect(clientSnapshot.languages).toEqual(['de-DE', 'de'])
    expect(clientSnapshot.userAgent).toContain('Chrome/120.0.6099.224')
    expect(clientSnapshot.userAgent).not.toContain('HeadlessChrome')
    expect(clientSnapshot.userAgentData?.platform).toBe('Windows')
  } finally {
    await browser.close()
    await server.close()
  }
})

test('default stealth page exposes modern fullVersionList brands', async () => {
  const server = await startTestServer()
  const browser = await addExtra(chromium).use(stealth()).launch({ headless: true })

  try {
    const page = await browser.newPage()
    await page.goto(`${server.origin}/`, { waitUntil: 'domcontentloaded' })

    const snapshot = await page.evaluate(async () => {
      const uaData = (navigator as Navigator & {
        userAgentData?: {
          brands: Array<{ brand: string; version: string }>
          getHighEntropyValues?: (
            hints: string[]
          ) => Promise<{ fullVersionList?: Array<{ brand: string; version: string }> }>
        }
      }).userAgentData

      const entropy = uaData?.getHighEntropyValues
        ? await uaData.getHighEntropyValues(['fullVersionList'])
        : null

      return {
        brands: uaData?.brands ?? [],
        fullVersionList: entropy?.fullVersionList ?? []
      }
    })

    expect(
      snapshot.fullVersionList.some(brand => brand.brand === 'Google Chrome')
    ).toBe(true)
    expect(
      snapshot.fullVersionList.some(brand => brand.brand === 'HeadlessChrome')
    ).toBe(false)
  } finally {
    await browser.close()
    await server.close()
  }
})

test('user-agent override fixes the very first document request headers', async () => {
  const server = await startTestServer()
  const browser = await addExtra(chromium).use(
    stealth({
      enabledEvasions: ['user-agent-override'],
      evasionOptions: {
        'user-agent-override': {
          userAgent:
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.33 Safari/537.36',
          locale: 'en-US,en'
        }
      }
    })
  ).launch({ headless: true })

  try {
    const page = await browser.newPage()
    await page.goto(`${server.origin}/headers`, { waitUntil: 'domcontentloaded' })
    const response = await page.textContent('body')
    const snapshot = JSON.parse(response ?? '{}')
    const headers = normalizeHeaders(snapshot.headers)

    expect(headers['user-agent']).toContain('Chrome/131.0.6778.33')
    expect(headers['user-agent']).not.toContain('HeadlessChrome')
    expect(headers['accept-language']).toContain('en-US')
    expect(headers['sec-ch-ua']).toContain('Chromium')
    expect(headers['sec-ch-ua-platform']).toContain('Mac OS X')
  } finally {
    await browser.close()
    await server.close()
  }
})

test('persistent context keeps stealth patches on the first page', async () => {
  const server = await startTestServer()
  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pw-stealth-'))
  const launcher = addExtra(chromium).use(
    stealth({
      enabledEvasions: [
        'navigator.webdriver',
        'user-agent-override',
        'window.outerdimensions'
      ],
      evasionOptions: {
        'user-agent-override': {
          userAgent:
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.6261.94 Safari/537.36',
          locale: 'en-US,en'
        }
      }
    })
  )

  let context
  try {
    context = await launcher.launchPersistentContext(userDataDir, {
      headless: true
    })
    const page = context.pages()[0] ?? (await context.newPage())
    await page.goto(`${server.origin}/headers`)
    const response = await page.textContent('body')
    const snapshot = JSON.parse(response ?? '{}')

    const pageState = await page.evaluate(() => ({
      webdriver: navigator.webdriver,
      userAgent: navigator.userAgent,
      outerWidth: window.outerWidth,
      outerHeight: window.outerHeight
    }))

    const headers = normalizeHeaders(snapshot.headers)
    expect(headers['user-agent']).toContain('Chrome/122.0.6261.94')
    expect(headers['user-agent']).not.toContain('HeadlessChrome')
    expect(pageState.webdriver).not.toBe(true)
    expect(pageState.userAgent).not.toContain('HeadlessChrome')
    expect(pageState.outerWidth).toBeGreaterThan(0)
    expect(pageState.outerHeight).toBeGreaterThan(0)
  } finally {
    await context?.close()
    await fs.rm(userDataDir, { recursive: true, force: true })
    await server.close()
  }
})

test('service worker registration still succeeds with stealth enabled', async () => {
  const server = await startTestServer()
  const browser = await addExtra(chromium).use(stealth()).launch({
    headless: true
  })

  try {
    const context = await browser.newContext()
    const page = await context.newPage()
    await page.goto(`${server.origin}/service-worker`)
    await expect(page.locator('#status')).toHaveText(/ready|registered/)
    await page.reload()
    await expect(page.locator('#status')).toHaveText(/ready|registered/)
  } finally {
    await browser.close()
    await server.close()
  }
})

test('browser.newPage path also receives stealth hooks', async () => {
  const browser = await addExtra(chromium).use(
    stealth({
      enabledEvasions: ['navigator.webdriver', 'user-agent-override'],
      evasionOptions: {
        'user-agent-override': {
          userAgent:
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.6312.122 Safari/537.36',
          locale: 'en-US,en'
        }
      }
    })
  ).launch({ headless: true })

  try {
    const page = await browser.newPage()
    await page.goto('data:text/html,<html><body>new-page</body></html>')
    const snapshot = await page.evaluate(() => ({
      webdriver: navigator.webdriver,
      userAgent: navigator.userAgent,
      language: navigator.language
    }))

    expect(snapshot.webdriver).not.toBe(true)
    expect(snapshot.userAgent).toContain('Chrome/123.0.6312.122')
    expect(snapshot.userAgent).not.toContain('HeadlessChrome')
    expect(snapshot.language).toBe('en-US')
  } finally {
    await browser.close()
  }
})

test('window.outerdimensions moves headless Chromium off the default Playwright viewport', async () => {
  const browser = await addExtra(chromium).use(
    stealth({
      enabledEvasions: ['window.outerdimensions']
    })
  ).launch({ headless: true })

  try {
    const page = await browser.newPage()
    await page.goto('data:text/html,<html><body>outer</body></html>')
    const snapshot = await page.evaluate(() => ({
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      outerWidth: window.outerWidth,
      outerHeight: window.outerHeight,
      availHeight: screen.availHeight,
      visualViewportHeight: window.visualViewport?.height ?? null,
      screenWidth: screen.width,
      screenHeight: screen.height
    }))

    expect(snapshot.innerWidth).toBe(1366)
    expect(snapshot.innerHeight).toBe(768)
    expect(snapshot.outerWidth).toBe(1366)
    expect(snapshot.outerHeight).toBeGreaterThan(snapshot.innerHeight)
    expect(snapshot.visualViewportHeight).toBe(snapshot.availHeight)
    expect(snapshot.screenWidth).toBe(1366)
    expect(snapshot.screenHeight).toBe(768)
  } finally {
    await browser.close()
  }
})

test('window.outerdimensions respects explicit user viewport settings', async () => {
  const browser = await addExtra(chromium).use(
    stealth({
      enabledEvasions: ['window.outerdimensions']
    })
  ).launch({ headless: true })

  try {
    const context = await browser.newContext({
      viewport: {
        width: 1440,
        height: 900
      },
      screen: {
        width: 1440,
        height: 900
      }
    })
    const page = await context.newPage()
    await page.goto('data:text/html,<html><body>outer-explicit</body></html>')
    const snapshot = await page.evaluate(() => ({
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      screenWidth: screen.width,
      screenHeight: screen.height
    }))

    expect(snapshot.innerWidth).toBe(1440)
    expect(snapshot.innerHeight).toBe(900)
    expect(snapshot.screenWidth).toBe(1440)
    expect(snapshot.screenHeight).toBe(900)
  } finally {
    await browser.close()
  }
})

function normalizeHeaders(headers: Record<string, string | string[] | undefined>) {
  return Object.fromEntries(
    Object.entries(headers).map(([key, value]) => [
      key.toLowerCase(),
      Array.isArray(value) ? value.join(', ') : value ?? ''
    ])
  )
}
