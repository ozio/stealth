import type {
  Browser,
  BrowserContext,
  BrowserContextOptions,
  BrowserType,
  LaunchOptions,
  Page
} from 'playwright'

import type {
  BrowserConnectParams,
  CdpConnectParams,
  ExtraBrowserType,
  PlaywrightPlugin
} from './types.js'

type Mutable<T> = {
  -readonly [K in keyof T]: T[K]
}

class ExtraBrowserTypeController<T extends BrowserType> {
  private readonly registeredPlugins: PlaywrightPlugin[] = []
  private readonly boundBrowsers = new WeakSet<Browser>()
  private readonly boundContexts = new WeakSet<BrowserContext>()
  private readonly boundPages = new WeakSet<Page>()

  constructor(private readonly browserType: T) {}

  public get plugins(): readonly PlaywrightPlugin[] {
    return this.registeredPlugins
  }

  public use(plugin: PlaywrightPlugin): ExtraBrowserType<T> {
    this.registeredPlugins.push(plugin)
    return this.proxy
  }

  public async launch(
    options: LaunchOptions = {}
  ): Promise<Awaited<ReturnType<T['launch']>>> {
    let nextOptions = { ...options }
    for (const plugin of this.registeredPlugins) {
      const result = await plugin.beforeLaunch?.(nextOptions)
      if (result) {
        nextOptions = result
      }
    }

    const browser = await this.browserType.launch(nextOptions as Parameters<T['launch']>[0])
    await this.bindBrowser(browser)

    for (const plugin of this.registeredPlugins) {
      await plugin.afterLaunch?.(browser)
    }

    return browser as Awaited<ReturnType<T['launch']>>
  }

  public async launchPersistentContext(
    ...args: Parameters<T['launchPersistentContext']>
  ): Promise<Awaited<ReturnType<T['launchPersistentContext']>>> {
    const [userDataDir, rawOptions] = args
    let nextOptions: LaunchOptions & Partial<BrowserContextOptions> = {
      ...(rawOptions ?? {})
    }

    for (const plugin of this.registeredPlugins) {
      const result = await plugin.beforeLaunch?.(nextOptions)
      if (result) {
        nextOptions = result
      }
    }

    for (const plugin of this.registeredPlugins) {
      const result = await plugin.beforeContext?.(
        nextOptions as BrowserContextOptions,
        null
      )
      if (result) {
        nextOptions = { ...nextOptions, ...result }
      }
    }

    const context = await this.browserType.launchPersistentContext(
      userDataDir,
      nextOptions as Parameters<T['launchPersistentContext']>[1]
    )

    await this.bindContext(context, context.browser())

    for (const plugin of this.registeredPlugins) {
      await plugin.afterLaunch?.(context)
    }

    return context as Awaited<ReturnType<T['launchPersistentContext']>>
  }

  public async connect(
    ...args: BrowserConnectParams
  ): Promise<Awaited<ReturnType<T['connect']>>> {
    const options = normalizeConnectArgs(args)
    const nextOptions = await this.runBeforeConnect(options)

    const browser = (typeof args[0] === 'string'
      ? await this.browserType.connect(args[0], nextOptions)
      : await this.browserType.connect(nextOptions)) as Browser

    await this.bindBrowser(browser)

    for (const plugin of this.registeredPlugins) {
      await plugin.afterConnect?.(browser)
    }

    return browser as Awaited<ReturnType<T['connect']>>
  }

  public async connectOverCDP(
    ...args: CdpConnectParams
  ): Promise<unknown> {
    const connectOverCDP = (this.browserType as BrowserType & {
      connectOverCDP?: (...params: any[]) => Promise<unknown>
    }).connectOverCDP

    if (!connectOverCDP) {
      throw new Error('This browser type does not support connectOverCDP().')
    }

    const options = normalizeConnectArgs(args)
    const nextOptions = await this.runBeforeConnect(options)

    const browser = (typeof args[0] === 'string'
      ? await connectOverCDP.call(this.browserType, args[0], nextOptions)
      : await connectOverCDP.call(this.browserType, nextOptions)) as Browser

    await this.bindBrowser(browser)

    for (const plugin of this.registeredPlugins) {
      await plugin.afterConnect?.(browser)
    }

    return browser
  }

  private readonly proxy = new Proxy(this as ExtraBrowserTypeController<T>, {
    get: (target, prop, receiver) => {
      if (prop in target) {
        return Reflect.get(target, prop, receiver)
      }

      const value = Reflect.get(target.browserType as object, prop)
      if (typeof value === 'function') {
        return value.bind(target.browserType)
      }
      return value
    }
  }) as unknown as ExtraBrowserType<T>

  private async runBeforeConnect(
    options: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    let nextOptions = { ...options }
    for (const plugin of this.registeredPlugins) {
      const result = await plugin.beforeConnect?.(nextOptions)
      if (result) {
        nextOptions = result
      }
    }
    return nextOptions
  }

  private async bindBrowser(browser: Browser): Promise<void> {
    if (this.boundBrowsers.has(browser)) {
      return
    }

    this.boundBrowsers.add(browser)

    const originalNewContext = browser.newContext.bind(browser)
    const originalNewPage = browser.newPage.bind(browser)
    ;(browser as Mutable<Browser>).newContext = (async (
      options: BrowserContextOptions = {}
    ) => {
      let nextOptions = { ...options }
      for (const plugin of this.registeredPlugins) {
        const result = await plugin.beforeContext?.(nextOptions, browser)
        if (result) {
          nextOptions = { ...nextOptions, ...result }
        }
      }

      const context = await originalNewContext(nextOptions)
      await this.bindContext(context, browser)
      return context
    }) as Browser['newContext']

    ;(browser as Mutable<Browser>).newPage = (async (
      options?: BrowserContextOptions
    ) => {
      let nextOptions = { ...(options ?? {}) }
      for (const plugin of this.registeredPlugins) {
        const result = await plugin.beforeContext?.(nextOptions, browser)
        if (result) {
          nextOptions = { ...nextOptions, ...result }
        }
      }

      const page = await originalNewPage(nextOptions)
      const context = page.context()
      await this.bindContext(context, browser)
      await this.bindPage(page, context, browser)
      return page
    }) as Browser['newPage']

    for (const context of browser.contexts()) {
      await this.bindContext(context, browser)
    }
  }

  private async bindContext(
    context: BrowserContext,
    browser: Browser | null
  ): Promise<void> {
    if (this.boundContexts.has(context)) {
      return
    }

    this.boundContexts.add(context)

    for (const plugin of this.registeredPlugins) {
      await plugin.onContextCreated?.(context, browser)
    }

    const originalNewPage = context.newPage.bind(context)
    ;(context as Mutable<BrowserContext>).newPage = (async () => {
      const page = await originalNewPage()
      await this.bindPage(page, context, browser)
      return page
    }) as BrowserContext['newPage']

    context.on('page', page => {
      void this.bindPage(page, context, browser)
    })

    for (const page of context.pages()) {
      await this.bindPage(page, context, browser)
    }
  }

  private async bindPage(
    page: Page,
    context: BrowserContext,
    browser: Browser | null
  ): Promise<void> {
    if (this.boundPages.has(page)) {
      return
    }

    this.boundPages.add(page)

    for (const plugin of this.registeredPlugins) {
      await plugin.onPageCreated?.(page, context, browser)
    }
  }
}

export function addExtra<T extends BrowserType>(browserType: T): ExtraBrowserType<T> {
  const controller = new ExtraBrowserTypeController(browserType)
  return controller['proxy']
}

function normalizeConnectArgs(args: BrowserConnectParams | CdpConnectParams) {
  if (typeof args[0] === 'string') {
    return { ...(args[1] ?? {}) }
  }
  return { ...(args[0] ?? {}) }
}
