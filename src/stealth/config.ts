import type {
  Browser,
  BrowserContext,
  BrowserContextOptions,
  LaunchOptions,
  Page
} from 'playwright'

import type { PlaywrightPlugin } from '../types.js'

export const DEFAULT_ARGS_TO_IGNORE = [
  '--disable-extensions',
  '--disable-default-apps',
  '--disable-component-extensions-with-background-pages'
] as const

export const AVAILABLE_EVASIONS = [
  'chrome.app',
  'chrome.csi',
  'chrome.loadTimes',
  'chrome.runtime',
  'console.table',
  'defaultArgs',
  'iframe.contentWindow',
  'media.codecs',
  'navigator.deviceMemory',
  'navigator.hardwareConcurrency',
  'navigator.languages',
  'navigator.permissions',
  'navigator.plugins',
  'navigator.vendor',
  'navigator.webdriver',
  'speech.voices',
  'sourceurl',
  'user-agent-override',
  'webgl.vendor',
  'window.outerdimensions'
] as const

export type StealthEvasionName = (typeof AVAILABLE_EVASIONS)[number]

export interface StealthEvasionOptions {
  'chrome.runtime'?: {
    runOnInsecureOrigins?: boolean
  }
  'navigator.deviceMemory'?: {
    deviceMemory?: number
  }
  'navigator.hardwareConcurrency'?: {
    hardwareConcurrency?: number
  }
  'navigator.languages'?: {
    languages?: string[]
  }
  'navigator.vendor'?: {
    vendor?: string
  }
  'user-agent-override'?: {
    userAgent?: string | null
    locale?: string
    maskLinux?: boolean
  }
  'webgl.vendor'?: {
    vendor?: string
    renderer?: string
  }
  'window.outerdimensions'?: {
    width?: number
    height?: number
  }
}

export interface StealthPluginOptions {
  enabledEvasions?: Iterable<StealthEvasionName>
  disabledEvasions?: Iterable<StealthEvasionName>
  evasionOptions?: StealthEvasionOptions
}

export interface StealthPlugin extends PlaywrightPlugin {
  readonly availableEvasions: ReadonlySet<StealthEvasionName>
  readonly enabledEvasions: Set<StealthEvasionName>
  readonly _isPuppeteerExtraPlugin?: true
  readonly noPuppeteerShim?: true
}

export type EvasionHandler = {
  defaults?: Record<string, unknown>
  beforeLaunch?: (
    options: LaunchOptions & Partial<BrowserContextOptions>,
    evasionOptions: Record<string, unknown>
  ) =>
    | Promise<(LaunchOptions & Partial<BrowserContextOptions>) | void>
    | (LaunchOptions & Partial<BrowserContextOptions>)
    | void
  beforeConnect?: (
    options: Record<string, unknown>,
    evasionOptions: Record<string, unknown>
  ) => Promise<Record<string, unknown> | void> | Record<string, unknown> | void
  beforeContext?: (
    options: BrowserContextOptions,
    browser: Browser | null,
    evasionOptions: Record<string, unknown>
  ) => Promise<BrowserContextOptions | void> | BrowserContextOptions | void
  onContextCreated?: (
    context: BrowserContext,
    browser: Browser | null,
    evasionOptions: Record<string, unknown>
  ) => Promise<void> | void
  onPageCreated?: (
    page: Page,
    context: BrowserContext,
    browser: Browser | null,
    evasionOptions: Record<string, unknown>
  ) => Promise<void> | void
}
