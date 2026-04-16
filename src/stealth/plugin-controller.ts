import type {
  Browser,
  BrowserContext,
  BrowserContextOptions,
  LaunchOptions,
  Page
} from 'playwright'

import { AVAILABLE_EVASIONS } from './config.js'
import type {
  StealthEvasionName,
  StealthEvasionOptions,
  StealthPlugin as StealthPluginInstance,
  StealthPluginOptions
} from './config.js'
import { evasionHandlers } from './evasion-handlers.js'
import { installExposeFunctionStealthOnContext } from './expose-function.js'
import {
  buildFullVersionList,
  buildUserAgentOverride,
  getDefaultStealthLocale,
  getHostDeviceMemory,
  getHostHardwareConcurrency,
  isChromiumBrowser,
  isMobile,
  resolveLanguagesFromLocale
} from './user-agent.js'
import {
  buildWorkerStealthPayload,
  createWorkerStealthInitPayload,
  installWorkerStealthBindingsOnPage,
  installWorkerStealthInfrastructure
} from './workers.js'
import type { WorkerStealthPayload } from './workers.js'

export class ModernStealthPlugin implements StealthPluginInstance {
  public readonly name = 'stealth'
  public readonly availableEvasions = new Set<StealthEvasionName>(
    AVAILABLE_EVASIONS
  )
  public readonly enabledEvasions: Set<StealthEvasionName>

  constructor(private readonly options: StealthPluginOptions = {}) {
    this.enabledEvasions = new Set(
      options.enabledEvasions
        ? Array.from(options.enabledEvasions)
        : AVAILABLE_EVASIONS
    )

    if (options.disabledEvasions) {
      for (const evasion of options.disabledEvasions) {
        this.enabledEvasions.delete(evasion)
      }
    }
  }

  public async beforeLaunch(
    options: LaunchOptions & Partial<BrowserContextOptions>
  ) {
    let nextOptions = { ...options }
    for (const evasionName of this.enabledEvasions) {
      const handler = evasionHandlers[evasionName]
      const result = await handler.beforeLaunch?.(
        nextOptions,
        this.resolveOptions(evasionName)
      )
      if (result) {
        nextOptions = result
      }
    }
    return nextOptions
  }

  public async beforeConnect(options: Record<string, unknown>) {
    let nextOptions = { ...options }
    for (const evasionName of this.enabledEvasions) {
      const handler = evasionHandlers[evasionName]
      const result = await handler.beforeConnect?.(
        nextOptions,
        this.resolveOptions(evasionName)
      )
      if (result) {
        nextOptions = result
      }
    }
    return nextOptions
  }

  public async beforeContext(
    options: BrowserContextOptions,
    browser: Browser | null
  ) {
    let nextOptions = { ...options }
    for (const evasionName of this.enabledEvasions) {
      const handler = evasionHandlers[evasionName]
      const result = await handler.beforeContext?.(
        nextOptions,
        browser,
        this.resolveOptions(evasionName)
      )
      if (result) {
        nextOptions = { ...nextOptions, ...result }
      }
    }
    return nextOptions
  }

  public async onContextCreated(
    context: BrowserContext,
    browser: Browser | null
  ) {
    for (const evasionName of this.enabledEvasions) {
      const handler = evasionHandlers[evasionName]
      await handler.onContextCreated?.(
        context,
        browser,
        this.resolveOptions(evasionName)
      )
    }

    const workerPayload = this.buildWorkerPayload(browser)
    await installExposeFunctionStealthOnContext(context)
    await installWorkerStealthInfrastructure({
      context,
      browser,
      payload: workerPayload,
      isChromiumBrowser
    })
  }

  public async onPageCreated(
    page: Page,
    context: BrowserContext,
    browser: Browser | null
  ) {
    for (const evasionName of this.enabledEvasions) {
      const handler = evasionHandlers[evasionName]
      await handler.onPageCreated?.(
        page,
        context,
        browser,
        this.resolveOptions(evasionName)
      )
    }

    const workerPayload = this.buildWorkerPayload(browser)
    await installWorkerStealthBindingsOnPage(
      page,
      createWorkerStealthInitPayload(workerPayload)
    )
  }

  private buildWorkerPayload(browser: Browser | null): WorkerStealthPayload {
    const explicitLanguages = this.options.evasionOptions?.['navigator.languages']
      ?.languages
    const explicitHardwareConcurrency =
      this.options.evasionOptions?.['navigator.hardwareConcurrency']
        ?.hardwareConcurrency
    const explicitDeviceMemory =
      this.options.evasionOptions?.['navigator.deviceMemory']?.deviceMemory
    const explicitNavigatorVendor =
      this.options.evasionOptions?.['navigator.vendor']?.vendor
    const explicitWebGLVendor =
      this.options.evasionOptions?.['webgl.vendor']?.vendor
    const explicitWebGLRenderer =
      this.options.evasionOptions?.['webgl.vendor']?.renderer
    const locale = String(
      this.resolveOptions('user-agent-override').locale ??
        getDefaultStealthLocale()
    )

    return buildWorkerStealthPayload({
      browser,
      languages: Array.isArray(explicitLanguages)
        ? explicitLanguages.map(value => String(value))
        : resolveLanguagesFromLocale(locale),
      hardwareConcurrency: Number(
        explicitHardwareConcurrency ?? getHostHardwareConcurrency()
      ),
      deviceMemory: Number(explicitDeviceMemory ?? getHostDeviceMemory()),
      vendor:
        typeof explicitNavigatorVendor === 'string'
          ? explicitNavigatorVendor
          : undefined,
      webglVendor:
        typeof explicitWebGLVendor === 'string'
          ? explicitWebGLVendor
          : 'Intel Inc.',
      webglRenderer:
        typeof explicitWebGLRenderer === 'string'
          ? explicitWebGLRenderer
          : 'Intel Iris OpenGL Engine',
      overrideOptions: this.resolveOptions('user-agent-override'),
      buildUserAgentOverride,
      buildFullVersionList,
      isMobile
    })
  }

  private resolveOptions(evasionName: StealthEvasionName): Record<string, unknown> {
    const handlerDefaults = evasionHandlers[evasionName].defaults ?? {}
    const explicit =
      (this.options.evasionOptions?.[
        evasionName as keyof StealthEvasionOptions
      ] as Record<string, unknown> | undefined) ?? {}

    if (evasionName === 'navigator.languages') {
      const languages = Array.isArray(explicit.languages)
        ? explicit.languages
        : String(
            (this.options.evasionOptions?.['user-agent-override']?.locale ??
              getDefaultStealthLocale())
          )
            .split(',')
            .filter(Boolean)

      return {
        ...handlerDefaults,
        ...explicit,
        languages
      }
    }

    if (evasionName === 'user-agent-override') {
      return {
        ...handlerDefaults,
        ...explicit,
        languages: this.resolveOptions('navigator.languages').languages
      }
    }

    return {
      ...handlerDefaults,
      ...explicit
    }
  }
}

export function createStealthController(
  options: StealthPluginOptions = {}
): ModernStealthPlugin {
  return new ModernStealthPlugin(options)
}
