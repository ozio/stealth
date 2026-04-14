import { expect, test } from '@playwright/test'
import { chromium } from 'playwright'

import { addExtra, stealth, withStealth } from '../src/index.js'

test('ports legacy stealth evasions onto modern Playwright', async () => {
  const launcher = addExtra(chromium).use(
    stealth({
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
  )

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

test('withStealth applies user-agent overrides on a plain Playwright browser type', async () => {
  const launcher = withStealth(chromium, {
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

test('chrome.runtime.connect keeps legacy native-looking shape', async () => {
  const browser = await addExtra(chromium).use(
    stealth({
      enabledEvasions: ['chrome.runtime']
    })
  ).launch({ headless: true })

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
  const browser = await addExtra(chromium).use(
    stealth({
      enabledEvasions: ['navigator.deviceMemory', 'speech.voices']
    })
  ).launch({ headless: true })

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
