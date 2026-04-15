import { expect, test } from '@playwright/test'
import { chromium } from 'playwright'
import { addExtra as addPlaywrightExtra } from 'playwright-extra'

import { StealthPlugin, stealth } from '../src/index.js'
import { startTestServer } from './helpers/test-server.js'

test('ports legacy stealth evasions onto modern Playwright', async () => {
  const launcher = stealth(chromium, {
    evasionOptions: {
      'chrome.runtime': {
        runOnInsecureOrigins: true
      },
      'navigator.hardwareConcurrency': {
        hardwareConcurrency: 8
      },
      'navigator.languages': {
        languages: ['fr-FR', 'fr']
      },
      'navigator.vendor': {
        vendor: 'Acme Browser Inc.'
      },
      'webgl.vendor': {
        vendor: 'Bob',
        renderer: 'Alice'
      }
    }
  })

  const browser = await launcher.launch({ headless: true })
  const context = await browser.newContext()
  const page = await context.newPage()

  await page.goto('data:text/html,<html><body>stealth</body></html>')

  const snapshot = await page.evaluate(() => {
    const video = document.createElement('video')
    const iframe = document.createElement('iframe')
    iframe.srcdoc = '<html><body>iframe</body></html>'
    document.body.appendChild(iframe)

    const gl = document.createElement('canvas').getContext('webgl') as any
    const debugInfo = gl?.getExtension('WEBGL_debug_renderer_info')

    return {
      chromeApp: typeof window.chrome?.app === 'object',
      chromeCsi: typeof window.chrome?.csi === 'function',
      chromeLoadTimes: typeof window.chrome?.loadTimes === 'function',
      chromeRuntime: typeof window.chrome?.runtime === 'object',
      hardwareConcurrency: navigator.hardwareConcurrency,
      iframeFrameElement: iframe.contentWindow?.frameElement === iframe,
      iframeSelfIsTop: iframe.contentWindow?.self === window.top,
      iframeSelfLoops: iframe.contentWindow?.self === iframe.contentWindow,
      languages: navigator.languages,
      mediaCodec: video.canPlayType('video/mp4; codecs="avc1.42E01E"'),
      outerDimensions: {
        width: window.outerWidth,
        height: window.outerHeight
      },
      pluginsLength: navigator.plugins.length,
      vendor: navigator.vendor,
      webdriver: navigator.webdriver,
      webgl:
        debugInfo && gl
          ? {
              vendor: gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL),
              renderer: gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL)
            }
          : null
    }
  })

  expect(snapshot.webdriver).not.toBe(true)
  expect(snapshot.languages).toEqual(['fr-FR', 'fr'])
  expect(snapshot.vendor).toBe('Acme Browser Inc.')
  expect(snapshot.hardwareConcurrency).toBe(8)
  expect(snapshot.chromeApp).toBe(true)
  expect(snapshot.chromeCsi).toBe(true)
  expect(snapshot.chromeLoadTimes).toBe(true)
  expect(snapshot.chromeRuntime).toBe(true)
  expect(snapshot.pluginsLength).toBeGreaterThan(0)
  expect(snapshot.mediaCodec).toBe('probably')
  expect(snapshot.outerDimensions.width).toBeGreaterThan(0)
  expect(snapshot.outerDimensions.height).toBeGreaterThan(0)
  expect(snapshot.iframeFrameElement).toBe(true)
  expect(snapshot.iframeSelfLoops).toBe(true)
  expect(snapshot.iframeSelfIsTop).toBe(false)
  expect(snapshot.webgl).toEqual({
    vendor: 'Bob',
    renderer: 'Alice'
  })

  await browser.close()
})

test('stealth wraps a plain Playwright browser type', async () => {
  const launcher = stealth(chromium, {
    enabledEvasions: ['user-agent-override'],
    evasionOptions: {
      'user-agent-override': {
        userAgent:
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.224 Safari/537.36',
        locale: 'en-US,en'
      }
    }
  })

  const browser = await launcher.launch({ headless: true })
  const context = await browser.newContext()
  const page = await context.newPage()

  await page.goto('data:text/html,<html><body>ua</body></html>')

  const snapshot = await page.evaluate(() => {
    return {
      language: navigator.language,
      userAgent: navigator.userAgent
    }
  })

  expect(snapshot.language).toBe('en-US')
  expect(snapshot.userAgent).toContain('Chrome/120.0.6099.224')
  expect(snapshot.userAgent).not.toContain('HeadlessChrome')

  await browser.close()
})

test('StealthPlugin works through playwright-extra chromium.use()', async () => {
  const extraChromium = addPlaywrightExtra(chromium)
  extraChromium.use(
    StealthPlugin({
      enabledEvasions: ['user-agent-override'],
      evasionOptions: {
        'user-agent-override': {
          userAgent:
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.224 Safari/537.36',
          locale: 'en-US,en'
        }
      }
    })
  )

  const browser = await extraChromium.launch({ headless: true })

  try {
    const page = await browser.newPage()
    await page.goto('data:text/html,<html><body>ua</body></html>')

    const snapshot = await page.evaluate(() => ({
      language: navigator.language,
      userAgent: navigator.userAgent
    }))

    expect(snapshot.language).toBe('en-US')
    expect(snapshot.userAgent).toContain('Chrome/120.0.6099.224')
    expect(snapshot.userAgent).not.toContain('HeadlessChrome')
  } finally {
    await browser.close()
  }
})

test('chrome.runtime.connect keeps legacy native-looking shape', async () => {
  const browser = await stealth(chromium, {
    enabledEvasions: ['chrome.runtime']
  }).launch({ headless: true })

  try {
    const page = await browser.newPage()
    await page.goto('https://example.com', { waitUntil: 'domcontentloaded' })

    const snapshot = await page.evaluate(() => {
      const runtime = (window as Window & {
        chrome: { runtime: { connect: () => unknown } }
      }).chrome.runtime
      const descriptor = Object.getOwnPropertyDescriptor(runtime, 'connect')
      return {
        name: runtime.connect.name,
        length: runtime.connect.length,
        source: String(runtime.connect),
        descriptor: {
          enumerable: descriptor?.enumerable,
          configurable: descriptor?.configurable,
          writable: descriptor?.writable
        }
      }
    })

    expect(snapshot.name).toBe('connect')
    expect(snapshot.length).toBe(0)
    expect(snapshot.source).toBe('function connect() { [native code] }')
    expect(snapshot.descriptor).toEqual({
      enumerable: true,
      configurable: true,
      writable: true
    })
  } finally {
    await browser.close()
  }
})

test('speech synthesis and device memory are not left in fresh-headless defaults', async () => {
  const browser = await stealth(chromium, {
    enabledEvasions: ['navigator.deviceMemory', 'speech.voices']
  }).launch({ headless: true })

  try {
    const page = await browser.newPage()
    await page.goto('data:text/html,<html><body>speech</body></html>')

    const snapshot = await page.evaluate(async () => {
      const nav = navigator as Navigator & { deviceMemory?: number }
      const voices = typeof speechSynthesis === 'undefined'
        ? []
        : speechSynthesis.getVoices().map(voice => ({
            name: voice.name,
            lang: voice.lang,
            default: voice.default,
            localService: voice.localService
          }))

      return {
        deviceMemory: nav.deviceMemory,
        voices
      }
    })

    expect(snapshot.deviceMemory).toBe(8)
    expect(snapshot.voices.length).toBeGreaterThan(0)
    expect(snapshot.voices.some(voice => voice.default)).toBe(true)
    expect(snapshot.voices.every(voice => voice.localService)).toBe(true)
  } finally {
    await browser.close()
  }
})

test('headless-adjacent navigator and screen surfaces avoid obvious defaults', async () => {
  const server = await startTestServer()
  const browser = await stealth(chromium).launch({
    headless: true
  })

  try {
    const page = await browser.newPage()
    await page.goto(`${server.origin}/`)

    const snapshot = await page.evaluate(() => {
      const nav = navigator as Navigator & {
        connection?: {
          downlinkMax?: number
        }
      }
      const serviceWorkerRegistrationCtor = globalThis as typeof globalThis & {
        ServiceWorkerRegistration?: {
          prototype: {
            index?: unknown
          }
        }
      }
      const connection = nav.connection
      return {
        pdfViewerEnabled: navigator.pdfViewerEnabled,
        downlinkMax: connection?.downlinkMax ?? null,
        share: typeof navigator.share,
        canShare: typeof navigator.canShare,
        contentIndex: typeof (window as Window & { ContentIndex?: unknown }).ContentIndex,
        contactsManager: typeof (globalThis as typeof globalThis & { ContactsManager?: unknown })
          .ContactsManager,
        contacts: typeof (navigator as Navigator & { contacts?: unknown }).contacts,
        serviceWorkerIndex:
          typeof serviceWorkerRegistrationCtor.ServiceWorkerRegistration === 'undefined'
            ? 'missing'
            : typeof serviceWorkerRegistrationCtor.ServiceWorkerRegistration
                .prototype.index,
        screen: {
          height: screen.height,
          availHeight: screen.availHeight,
          width: screen.width,
          availWidth: screen.availWidth
        },
        window: {
          innerHeight: window.innerHeight,
          outerHeight: window.outerHeight
        },
        visualViewport: {
          height: window.visualViewport?.height ?? null
        },
        activeText: (() => {
          const element = document.createElement('div')
          document.body.appendChild(element)
          element.style.backgroundColor = 'ActiveText'
          const style = getComputedStyle(element)
          const snapshot = {
            inline: element.style.backgroundColor,
            computed: style.backgroundColor,
            propertyValue: style.getPropertyValue('background-color')
          }
          element.remove()
          return snapshot
        })(),
        media: {
          light: matchMedia('(prefers-color-scheme: light)').matches,
          noPreference: matchMedia('(prefers-color-scheme: no-preference)').matches
        },
        console: {
          table: typeof console.table,
          tableString: String(console.table)
        }
      }
    })

    expect(snapshot.pdfViewerEnabled).toBe(true)
    expect(snapshot.downlinkMax).toBe(10)
    expect(snapshot.share).toBe('function')
    expect(snapshot.canShare).toBe('function')
    expect(snapshot.contentIndex).toBe('function')
    expect(snapshot.contactsManager).toBe('undefined')
    expect(snapshot.contacts).toBe('undefined')
    expect(snapshot.console.table).toBe('function')
    expect(snapshot.console.tableString).toContain('[native code]')
    if (snapshot.serviceWorkerIndex !== 'missing') {
      expect(snapshot.serviceWorkerIndex).toBe('object')
    }
    expect(snapshot.screen.availHeight).toBeLessThan(snapshot.screen.height)
    expect(snapshot.screen.availWidth).toBe(snapshot.screen.width)
    expect(snapshot.window.outerHeight).toBeGreaterThan(snapshot.window.innerHeight)
    expect(snapshot.visualViewport.height).toBe(snapshot.screen.availHeight)
    expect(snapshot.activeText.inline).toBe('activetext')
    expect(snapshot.activeText.computed).not.toBe('rgb(255, 0, 0)')
    expect(snapshot.activeText.propertyValue).not.toBe('rgb(255, 0, 0)')
    expect(snapshot.media.light).toBe(false)
    expect(snapshot.media.noPreference).toBe(true)
  } finally {
    await browser.close()
    await server.close()
  }
})

test('sourceurl evasion strips Playwright UtilityScript frames from page error stacks', async () => {
  const browser = await stealth(chromium, {
    enabledEvasions: ['sourceurl']
  }).launch({ headless: true })

  try {
    const page = await browser.newPage()
    await page.goto('data:text/html,<html><body>stack</body></html>')

    const stack = await page.evaluate(() => {
      try {
        throw new Error('probe')
      } catch (error) {
        const err = error as Error
        return String(err.stack || err)
      }
    })

    expect(stack).toContain('Error: probe')
    expect(stack).not.toContain('UtilityScript.evaluate')
    expect(stack).not.toContain('UtilityScript.<anonymous>')
    expect(stack).not.toContain('eval at evaluate')
  } finally {
    await browser.close()
  }
})

test('default stealth pages do not expose Playwright binding globals', async () => {
  const browser = await stealth(chromium).launch({
    headless: true
  })

  try {
    const page = await browser.newPage()
    await page.goto('data:text/html,<html><body>globals</body></html>')

    const snapshot = await page.evaluate(() => {
      const globalWindow = window as unknown as Window & Record<string, unknown>
      const enumerableKeys: string[] = []
      for (const key in window) {
        enumerableKeys.push(key)
      }

      const ownPropertyNames = Object.getOwnPropertyNames(window)

      return {
        enumerableKeys,
        ownPropertyNames,
        hasPwInitScripts: '__pwInitScripts' in globalWindow,
        hasPlaywrightBinding: '__playwright__binding__' in globalWindow,
        hasPlaywrightBindingController:
          '__playwright__binding__controller__' in globalWindow,
        hasStealthWorkerBinding:
          '__pwInstallStealthServiceWorkerRoute' in globalWindow
      }
    })

    expect(snapshot.hasPwInitScripts).toBe(false)
    expect(snapshot.hasPlaywrightBinding).toBe(false)
    expect(snapshot.hasPlaywrightBindingController).toBe(false)
    expect(snapshot.hasStealthWorkerBinding).toBe(false)
    expect(snapshot.enumerableKeys).not.toContain('__playwright__binding__')
    expect(snapshot.enumerableKeys).not.toContain(
      '__playwright__binding__controller__'
    )
    expect(snapshot.ownPropertyNames).not.toContain('__playwright__binding__')
    expect(snapshot.ownPropertyNames).not.toContain(
      '__playwright__binding__controller__'
    )
  } finally {
    await browser.close()
  }
})

test('context.exposeFunction hides obvious Playwright binding fingerprints', async () => {
  const browser = await stealth(chromium).launch({
    headless: true
  })

  try {
    const page = await browser.newPage()
    await page.goto('data:text/html,<html><body>binding</body></html>')
    await page.context().exposeFunction(
      'exposedFn',
      async (value: string) => `echo:${value}`
    )

    const snapshot = await page.evaluate(async () => {
      const enumerableKeys: string[] = []
      for (const key in window) {
        enumerableKeys.push(key)
      }

      const exposedFn = (window as Window & {
        exposedFn?: ((value: string) => Promise<string>) & {
          __installed?: boolean
        }
      }).exposedFn

      return {
        hasExposedFn: typeof exposedFn,
        callResult:
          typeof exposedFn === 'function' ? await exposedFn('ok') : null,
        toStringValue:
          typeof exposedFn === 'function' ? exposedFn.toString() : null,
        installed:
          typeof exposedFn === 'function' ? exposedFn.__installed : null,
        hasEnumerableBinding: enumerableKeys.includes('__playwright__binding__')
      }
    })

    expect(snapshot.hasExposedFn).toBe('function')
    expect(snapshot.callResult).toBe('echo:ok')
    expect(snapshot.toStringValue).toContain(
      'function exposedFn() { [native code] }'
    )
    expect(snapshot.toStringValue).not.toContain(
      'exposeBindingHandle supports a single argument'
    )
    expect(snapshot.installed).not.toBe(true)
    expect(snapshot.hasEnumerableBinding).toBe(false)
  } finally {
    await browser.close()
  }
})
