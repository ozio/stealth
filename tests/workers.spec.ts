import { expect, test } from '@playwright/test'
import { chromium } from 'playwright'

import { stealth } from '../src/index.js'
import {
  buildWorkerStealthPayload,
  createWorkerStealthInitPayload,
  installWorkerStealthBindingsOnPage
} from '../src/stealth/workers.js'
import {
  buildFullVersionList,
  buildUserAgentOverride,
  isMobile
} from '../src/stealth/user-agent.js'
import { startTestServer } from './helpers/test-server.js'

type WorkerSnapshot = {
  userAgent: string
  appVersion: string
  userAgentData?: {
    brands?: Array<{ brand: string; version: string }>
    fullVersionList?: Array<{ brand: string; version: string }>
    platform?: string
  }
  vendor?: string
  language?: string
  languages?: string[]
  hardwareConcurrency?: number
  deviceMemory?: number
  webdriver?: boolean
  webgl?: {
    vendor?: string
    renderer?: string
  }
}

test('dedicated worker inherits stealth user agent data and webgl patches', async () => {
  const server = await startTestServer()
  const browser = await stealth(chromium, {
    enabledEvasions: [
      'user-agent-override',
      'navigator.hardwareConcurrency',
      'navigator.languages',
      'navigator.vendor',
      'navigator.webdriver',
      'webgl.vendor'
    ],
    evasionOptions: {
      'navigator.deviceMemory': {
        deviceMemory: 8
      },
      'navigator.hardwareConcurrency': {
        hardwareConcurrency: 4
      },
      'navigator.languages': {
        languages: ['en-US', 'en']
      },
      'navigator.vendor': {
        vendor: 'Google Inc.'
      },
      'user-agent-override': {
        userAgent:
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.33 Safari/537.36',
        locale: 'en-US,en'
      },
      'webgl.vendor': {
        vendor: 'Intel Inc.',
        renderer: 'Intel Iris OpenGL Engine'
      }
    }
  }).launch({ headless: true })

  try {
    const page = await browser.newPage()
    await page.goto(`${server.origin}/`)
    const snapshot = (await page.evaluate(async origin => {
      return await new Promise((resolve, reject) => {
        const worker = new Worker(`${origin}/probe-worker.js`)
        worker.onmessage = event => resolve(event.data)
        worker.onerror = event => reject(new Error(event.message))
        worker.postMessage('snapshot')
      })
    }, server.origin)) as WorkerSnapshot

    expect(snapshot.userAgent).toContain('Chrome/')
    expect(snapshot.userAgent).not.toContain('HeadlessChrome')
    expect(snapshot.appVersion).toContain('Chrome/')
    expect(snapshot.appVersion).not.toContain('HeadlessChrome')
    expect(snapshot.webdriver).not.toBe(true)
    expect(Array.isArray(snapshot.languages)).toBe(true)
  } finally {
    await browser.close()
    await server.close()
  }
})

test('shared worker inherits stealth user agent data and webgl patches', async () => {
  const server = await startTestServer()
  const browser = await stealth(chromium, {
    enabledEvasions: [
      'user-agent-override',
      'navigator.hardwareConcurrency',
      'navigator.languages',
      'navigator.vendor',
      'navigator.webdriver',
      'webgl.vendor'
    ],
    evasionOptions: {
      'navigator.deviceMemory': {
        deviceMemory: 8
      },
      'navigator.hardwareConcurrency': {
        hardwareConcurrency: 4
      },
      'navigator.languages': {
        languages: ['en-US', 'en']
      },
      'navigator.vendor': {
        vendor: 'Google Inc.'
      },
      'user-agent-override': {
        userAgent:
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.33 Safari/537.36',
        locale: 'en-US,en'
      },
      'webgl.vendor': {
        vendor: 'Intel Inc.',
        renderer: 'Intel Iris OpenGL Engine'
      }
    }
  }).launch({ headless: true })

  try {
    const page = await browser.newPage()
    await page.goto(`${server.origin}/`)
    const snapshot = (await page.evaluate(async origin => {
      return await new Promise((resolve, reject) => {
        const worker = new SharedWorker(`${origin}/probe-shared-worker.js`)
        worker.port.onmessage = event => resolve(event.data)
        worker.port.onmessageerror = () =>
          reject(new Error('Shared worker message error'))
        worker.port.start()
        worker.port.postMessage('snapshot')
      })
    }, server.origin)) as WorkerSnapshot

    expectWorkerSnapshot(snapshot)
  } finally {
    await browser.close()
    await server.close()
  }
})

test('dedicated worker still boots after worker bindings are installed twice on the same page', async () => {
  const server = await startTestServer()
  const browser = await stealth(chromium).launch({ headless: true })

  try {
    const page = await browser.newPage()
    await page.goto(`${server.origin}/`)

    const payload = buildWorkerStealthPayload({
      browser,
      buildUserAgentOverride,
      buildFullVersionList,
      isMobile
    })
    const initPayload = createWorkerStealthInitPayload(payload)

    await installWorkerStealthBindingsOnPage(page, initPayload)
    await installWorkerStealthBindingsOnPage(page, initPayload)

    const snapshot = (await page.evaluate(async origin => {
      return await new Promise((resolve, reject) => {
        const worker = new Worker(`${origin}/probe-worker.js`)
        worker.onmessage = event => resolve(event.data)
        worker.onerror = event => reject(new Error(event.message))
        worker.postMessage('snapshot')
      })
    }, server.origin)) as WorkerSnapshot

    expect(snapshot.userAgent).toContain('Chrome/')
    expect(snapshot.userAgent).not.toContain('HeadlessChrome')
    expect(snapshot.appVersion).toContain('Chrome/')
    expect(snapshot.appVersion).not.toContain('HeadlessChrome')
    expect(snapshot.webdriver).not.toBe(true)
    expect(Array.isArray(snapshot.languages)).toBe(true)
  } finally {
    await browser.close()
    await server.close()
  }
})

test('worker payload keeps the full locale-derived language list', async () => {
  const server = await startTestServer()
  const browser = await stealth(chromium, {
    enabledEvasions: ['user-agent-override', 'navigator.languages'],
    evasionOptions: {
      'user-agent-override': {
        userAgent:
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.33 Safari/537.36',
        locale: 'de-DE,de,en-US'
      }
    }
  }).launch({ headless: true })

  try {
    const page = await browser.newPage()
    await page.goto(`${server.origin}/`)

    const snapshot = (await page.evaluate(async origin => {
      return await new Promise((resolve, reject) => {
        const worker = new Worker(`${origin}/probe-worker.js`)
        worker.onmessage = event => resolve(event.data)
        worker.onerror = event => reject(new Error(event.message))
        worker.postMessage('snapshot')
      })
    }, server.origin)) as WorkerSnapshot

    expect(snapshot.language).toBe('de-DE')
    expect(snapshot.languages).toEqual(['de-DE', 'de', 'en-US'])
  } finally {
    await browser.close()
    await server.close()
  }
})

test('worker payload carries the explicit stealth persona profile', async () => {
  const payload = buildWorkerStealthPayload({
    browser: null,
    buildUserAgentOverride,
    buildFullVersionList,
    isMobile
  })

  expect(payload.personaProfile.family).toBe('desktop')
  expect(payload.personaProfile.displayName).toMatch(/Desktop/)
  expect(['desktop-chromium', 'desktop-chrome']).toContain(
    payload.personaProfile.id
  )
})

test('service worker inherits stealth user agent data and webgl patches', async () => {
  const server = await startTestServer()
  const browser = await stealth(chromium, {
    enabledEvasions: [
      'user-agent-override',
      'navigator.hardwareConcurrency',
      'navigator.languages',
      'navigator.vendor',
      'navigator.webdriver',
      'webgl.vendor'
    ],
    evasionOptions: {
      'navigator.deviceMemory': {
        deviceMemory: 8
      },
      'navigator.hardwareConcurrency': {
        hardwareConcurrency: 4
      },
      'navigator.languages': {
        languages: ['en-US', 'en']
      },
      'navigator.vendor': {
        vendor: 'Google Inc.'
      },
      'user-agent-override': {
        userAgent:
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.33 Safari/537.36',
        locale: 'en-US,en'
      },
      'webgl.vendor': {
        vendor: 'Intel Inc.',
        renderer: 'Intel Iris OpenGL Engine'
      }
    }
  }).launch({ headless: true })

  try {
    const page = await browser.newPage()
    await page.goto(`${server.origin}/`)
    const snapshot = (await page.evaluate(async origin => {
      const registration = await navigator.serviceWorker.register(
        `${origin}/probe-sw.js`
      )
      await navigator.serviceWorker.ready

      if (!navigator.serviceWorker.controller) {
        await new Promise<void>(resolve => {
          navigator.serviceWorker.addEventListener(
            'controllerchange',
            () => resolve(),
            { once: true }
          )
        })
      }

      const target =
        registration.active ??
        registration.waiting ??
        registration.installing ??
        navigator.serviceWorker.controller

      return await new Promise((resolve, reject) => {
        if (!target) {
          reject(new Error('Missing active service worker target'))
          return
        }

        const channel = new MessageChannel()
        channel.port1.onmessage = event => resolve(event.data)
        channel.port1.onmessageerror = () =>
          reject(new Error('Service worker message error'))
        target.postMessage('snapshot', [channel.port2])
      })
    }, server.origin)) as WorkerSnapshot

    expectWorkerSnapshot(snapshot)
  } finally {
    await browser.close()
    await server.close()
  }
})

test('default service worker does not expose a headless user agent string', async () => {
  const server = await startTestServer()
  const browser = await stealth(chromium).launch({
    headless: true
  })

  try {
    const page = await browser.newPage()
    await page.goto(`${server.origin}/`)
    const snapshot = (await page.evaluate(async origin => {
      const registration = await navigator.serviceWorker.register(
        `${origin}/probe-sw.js`
      )
      await navigator.serviceWorker.ready

      if (!navigator.serviceWorker.controller) {
        await new Promise<void>(resolve => {
          navigator.serviceWorker.addEventListener(
            'controllerchange',
            () => resolve(),
            { once: true }
          )
        })
      }

      const target =
        registration.active ??
        registration.waiting ??
        registration.installing ??
        navigator.serviceWorker.controller

      return await new Promise((resolve, reject) => {
        if (!target) {
          reject(new Error('Missing active service worker target'))
          return
        }

        const channel = new MessageChannel()
        channel.port1.onmessage = event => resolve(event.data)
        channel.port1.onmessageerror = () =>
          reject(new Error('Service worker message error'))
        target.postMessage('snapshot', [channel.port2])
      })
    }, server.origin)) as WorkerSnapshot

    expect(snapshot.userAgent).toContain('Chrome/')
    expect(snapshot.userAgent).not.toContain('HeadlessChrome')
    expect(snapshot.appVersion).toContain('Chrome/')
    expect(snapshot.appVersion).not.toContain('HeadlessChrome')
  } finally {
    await browser.close()
    await server.close()
  }
})

function expectWorkerSnapshot(snapshot: WorkerSnapshot) {
  expect(snapshot.userAgent).toContain('Chrome/131.0.6778.33')
  expect(snapshot.userAgent).not.toContain('HeadlessChrome')
  expect(snapshot.appVersion).toContain('Chrome/131.0.6778.33')
  expect(snapshot.appVersion).toMatch(/^5\.0 /)
  expect(snapshot.appVersion).not.toContain('HeadlessChrome')
  expect(snapshot.vendor).toBe('Google Inc.')
  expect(snapshot.language).toBe('en-US')
  expect(snapshot.languages).toEqual(['en-US', 'en'])
  expect(snapshot.hardwareConcurrency).toBe(4)
  expect(snapshot.deviceMemory).toBe(8)
  expect(snapshot.webdriver).not.toBe(true)
  expect(snapshot.userAgentData?.platform).toBe('Windows')
  expect(Array.isArray(snapshot.userAgentData?.brands)).toBe(true)
  expect(
    JSON.stringify(snapshot.userAgentData?.fullVersionList ?? [])
  ).toContain('131.0.6778.33')
  expect(snapshot.webgl?.vendor).toBe('Intel Inc.')
  expect(snapshot.webgl?.renderer).toBe('Intel Iris OpenGL Engine')
}
