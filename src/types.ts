import type {
  Browser,
  BrowserContext,
  BrowserContextOptions,
  BrowserType,
  ConnectOptions,
  LaunchOptions,
  Page
} from 'playwright'

export type MaybePromise<T> = T | Promise<T>

export interface PlaywrightPlugin {
  name: string
  onBrowser?(browser: Browser): MaybePromise<void>
  beforeLaunch?(
    options: LaunchOptions & Partial<BrowserContextOptions>
  ): MaybePromise<(LaunchOptions & Partial<BrowserContextOptions>) | void>
  beforeConnect?(options: Record<string, unknown>): MaybePromise<Record<string, unknown> | void>
  beforeContext?(
    options: BrowserContextOptions,
    browser: Browser | null
  ): MaybePromise<BrowserContextOptions | void>
  onContextCreated?(
    context: BrowserContext,
    browser: Browser | null
  ): MaybePromise<void>
  onPageCreated?(
    page: Page,
    context: BrowserContext,
    browser: Browser | null
  ): MaybePromise<void>
  afterLaunch?(target: Browser | BrowserContext): MaybePromise<void>
  afterConnect?(browser: Browser): MaybePromise<void>
}

export type ExtraBrowserType<T extends BrowserType = BrowserType> = T & {
  readonly plugins: readonly PlaywrightPlugin[]
  use(plugin: PlaywrightPlugin): ExtraBrowserType<T>
  launch: T['launch']
  launchPersistentContext: T['launchPersistentContext']
  connect: T['connect']
  connectOverCDP: T extends { connectOverCDP: (...args: any[]) => any }
    ? T['connectOverCDP']
    : never
}

export type StealthBrowserType<T extends BrowserType = BrowserType> = ExtraBrowserType<T>

export type BrowserConnectParams =
  | [wsEndpoint: string, options?: ConnectOptions]
  | [options: ConnectOptions & { wsEndpoint?: string }]

export type CdpConnectParams =
  | [endpointURL: string, options?: Record<string, unknown>]
  | [options: Record<string, unknown> & { endpointURL?: string }]
