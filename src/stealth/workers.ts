import type { Browser, BrowserContext, Page } from 'playwright'

import { getDefaultStealthLocale, resolveLanguagesFromLocale } from './user-agent.js'

const workerRouteInstalled = new WeakSet<BrowserContext>()

const STEALTH_WRAPPER_PARAM = '__pw_stlth_wrapped'
const STEALTH_WRAPPER_KIND_PARAM = '__pw_stlth_kind'
const STEALTH_WRAPPER_MODULE_PARAM = '__pw_stlth_module'
const STEALTH_WRAPPER_SOURCE_PARAM = '__pw_stlth_source'

type UserAgentMetadata = {
  brands: Array<{ brand: string; version: string }>
  mobile: boolean
  platform: string
  architecture: string
  model: string
  platformVersion: string
  fullVersion?: string
}

type WorkerUserAgentData = UserAgentMetadata & {
  bitness: string
  wow64: boolean
  uaFullVersion: string
  fullVersionList: Array<{ brand: string; version: string }>
}

type UserAgentOverride = {
  userAgent: string
  platform: string
  userAgentMetadata: UserAgentMetadata
  personaProfile: {
    id: string
    family: string
    browserFamily: string
    displayName: string
  }
}

export type WorkerStealthPayload = {
  userAgent: string
  platform: string
  languages: string[]
  personaProfile: UserAgentOverride['personaProfile']
  vendor?: string
  hardwareConcurrency: number
  webglVendor?: string
  webglRenderer?: string
  preferLegacyServiceWorkerProfile?: boolean
  userAgentData: WorkerUserAgentData
  deviceMemory: number
}

export type WorkerStealthInitPayload = {
  pagePayload: WorkerStealthPayload
  payload: WorkerStealthPayload
  workerPayload: WorkerStealthPayload
  sharedWorkerPayload: WorkerStealthPayload
  serviceWorkerPayload: WorkerStealthPayload
  applyWorkerStealthSource: string
  wrapperParam: string
  wrapperKindParam: string
  wrapperModuleParam: string
  wrapperSourceParam: string
}

export function createWorkerStealthInitPayload(
  payload: WorkerStealthPayload
): WorkerStealthInitPayload {
  return {
    pagePayload: payload,
    payload: getWorkerPayloadForKind(payload, 'worker'),
    workerPayload: getWorkerPayloadForKind(payload, 'worker'),
    sharedWorkerPayload: getWorkerPayloadForKind(payload, 'shared-worker'),
    serviceWorkerPayload: getWorkerPayloadForKind(payload, 'service-worker'),
    applyWorkerStealthSource: applyWorkerStealthSource.toString(),
    wrapperParam: STEALTH_WRAPPER_PARAM,
    wrapperKindParam: STEALTH_WRAPPER_KIND_PARAM,
    wrapperModuleParam: STEALTH_WRAPPER_MODULE_PARAM,
    wrapperSourceParam: STEALTH_WRAPPER_SOURCE_PARAM
  }
}

export async function installWorkerStealthInfrastructure({
  context,
  browser,
  payload,
  isChromiumBrowser
}: {
  context: BrowserContext
  browser: Browser | null
  payload: WorkerStealthPayload
  isChromiumBrowser: (browser: Browser | null, context: BrowserContext) => boolean
}) {
  if (!isChromiumBrowser(browser, context)) {
    return
  }

  await installServiceWorkerStealthRoute(context, payload)

  const initPayload = createWorkerStealthInitPayload(payload)
  await context.addInitScript(installWorkerStealthBindings, initPayload)

  for (const page of context.pages()) {
    await installWorkerStealthBindingsOnPage(page, initPayload)
  }
}

export async function installWorkerStealthBindingsOnPage(
  page: Page,
  payload: WorkerStealthInitPayload
) {
  try {
    await page.evaluate(installWorkerStealthBindings, payload)
  } catch {
    // Existing pages may already be in the middle of a navigation; future loads
    // still receive the init script from the context-level installation.
  }
}

export function buildWorkerStealthPayload({
  browser,
  languages = resolveLanguagesFromLocale(getDefaultStealthLocale()),
  hardwareConcurrency = 4,
  deviceMemory = 8,
  vendor,
  webglVendor,
  webglRenderer,
  overrideOptions = {},
  buildUserAgentOverride,
  buildFullVersionList,
  isMobile
}: {
  browser: Browser | null
  languages?: string[]
  hardwareConcurrency?: number
  deviceMemory?: number
  vendor?: string
  webglVendor?: string
  webglRenderer?: string
  overrideOptions?: Record<string, unknown>
  buildUserAgentOverride: (
    browser: Browser | null,
    evasionOptions: Record<string, unknown>
  ) => UserAgentOverride
  buildFullVersionList: (
    brands: Array<{ brand: string; version: string }>,
    chromeVersion: string
  ) => Array<{ brand: string; version: string }>
  isMobile: (userAgent: string) => boolean
}): WorkerStealthPayload {
  const override = buildUserAgentOverride(browser, overrideOptions)
  const chromeVersion =
    override.userAgentMetadata.fullVersion ?? browser?.version() ?? '99.0.0.0'

  return {
    userAgent: override.userAgent,
    platform: override.platform,
    languages,
    personaProfile: override.personaProfile,
    vendor,
    hardwareConcurrency,
    deviceMemory,
    webglVendor,
    webglRenderer,
    preferLegacyServiceWorkerProfile:
      typeof overrideOptions.userAgent !== 'string',
    userAgentData: {
      ...override.userAgentMetadata,
      bitness: isMobile(override.userAgent) ? '' : '64',
      uaFullVersion: chromeVersion,
      fullVersionList: buildFullVersionList(
        override.userAgentMetadata.brands,
        chromeVersion
      ),
      wow64: false
    }
  }
}

function getWorkerPayloadForKind(
  payload: WorkerStealthPayload,
  kind: string
): WorkerStealthPayload {
  if (!payload.preferLegacyServiceWorkerProfile || kind !== 'service-worker') {
    return payload
  }

  const fullVersion = payload.userAgentData.uaFullVersion
  const majorVersion = fullVersion.split('.')[0] ?? '99'

  return {
    ...payload,
    deviceMemory: 8,
    webglVendor:
      process.platform === 'darwin' ? 'Google Inc. (Apple)' : payload.webglVendor,
    webglRenderer:
      process.platform === 'darwin' && process.arch === 'arm64'
        ? 'ANGLE (Apple, Apple M4 Max, OpenGL 4.1)'
        : payload.webglRenderer,
    userAgentData: {
      ...payload.userAgentData,
      brands: [
        { brand: 'HeadlessChrome', version: majorVersion },
        { brand: 'Chromium', version: majorVersion },
        { brand: 'Not_A Brand', version: '24' }
      ],
      fullVersionList: [
        { brand: 'HeadlessChrome', version: fullVersion },
        { brand: 'Chromium', version: fullVersion },
        { brand: 'Not_A Brand', version: '24.0.0.0' }
      ],
      platform:
        process.platform === 'darwin' ? 'macOS' : payload.userAgentData.platform,
      architecture:
        process.arch === 'arm64' ? 'arm' : payload.userAgentData.architecture,
      platformVersion:
        process.platform === 'darwin' && process.arch === 'arm64'
          ? '26.4.1'
          : payload.userAgentData.platformVersion
    }
  }
}

async function installServiceWorkerStealthRoute(
  context: BrowserContext,
  payload: WorkerStealthPayload
) {
  if (workerRouteInstalled.has(context)) {
    return
  }

  await context.route(
    new RegExp(`[?&]${STEALTH_WRAPPER_PARAM}=1(?:&|$)`),
    async route => {
      const requestUrl = new URL(route.request().url())
      if (requestUrl.searchParams.get(STEALTH_WRAPPER_PARAM) !== '1') {
        await route.continue()
        return
      }

      const source = requestUrl.searchParams.get(STEALTH_WRAPPER_SOURCE_PARAM)
      const kind =
        requestUrl.searchParams.get(STEALTH_WRAPPER_KIND_PARAM) ?? 'worker'
      const isModule =
        requestUrl.searchParams.get(STEALTH_WRAPPER_MODULE_PARAM) === '1'

      if (!source) {
        await route.fulfill({
          status: 400,
          contentType: 'text/plain; charset=utf-8',
          body: 'Missing stealth worker source URL.'
        })
        return
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/javascript; charset=utf-8',
        body: buildWrappedWorkerSource({
          kind,
          isModule,
          source,
          payload: getWorkerPayloadForKind(payload, kind)
        })
      })
    }
  )
  workerRouteInstalled.add(context)
}

function installWorkerStealthBindings(initPayload: WorkerStealthInitPayload) {
  const {
    pagePayload,
    payload,
    workerPayload,
    sharedWorkerPayload,
    serviceWorkerPayload,
    applyWorkerStealthSource,
    wrapperParam,
    wrapperKindParam,
    wrapperModuleParam,
    wrapperSourceParam
  } = initPayload
  const globalObject = globalThis as typeof globalThis & {
    Worker?: typeof Worker
    SharedWorker?: typeof SharedWorker
    ServiceWorkerContainer?: typeof ServiceWorkerContainer
    __pwStealthWorkerBindingsInstalled__?: boolean
  }

  if (globalObject.__pwStealthWorkerBindingsInstalled__) {
    return
  }

  Object.defineProperty(globalObject, '__pwStealthWorkerBindingsInstalled__', {
    configurable: false,
    enumerable: false,
    writable: false,
    value: true
  })

  const getPayloadForKind = (kind: string) =>
    kind === 'worker'
      ? workerPayload
      : kind === 'shared-worker'
        ? sharedWorkerPayload
        : kind === 'service-worker'
          ? serviceWorkerPayload
          : payload

  const wrappedScriptBlobs = new WeakSet<Blob>()
  const nativeCreateObjectURL = URL.createObjectURL.bind(URL)
  const nativeRevokeObjectURL = URL.revokeObjectURL.bind(URL)

  URL.createObjectURL = function createObjectURL(object: Blob | MediaSource) {
    if (
      object instanceof Blob &&
      !wrappedScriptBlobs.has(object) &&
      typeof object.type === 'string' &&
      /(java|ecma)script/i.test(object.type)
    ) {
      const bootstrapSource = `
const __pwStealthPayload = ${JSON.stringify(payload)};
(${applyWorkerStealthSource})(__pwStealthPayload);
//# sourceURL=worker-blob-bootstrap.js
`.trim()
      const wrappedBlob = new Blob([bootstrapSource, '\n', object], {
        type: object.type || 'application/javascript'
      })
      wrappedScriptBlobs.add(wrappedBlob)
      return nativeCreateObjectURL(wrappedBlob)
    }

    return nativeCreateObjectURL(object)
  }

  URL.revokeObjectURL = function revokeObjectURL(url: string) {
    return nativeRevokeObjectURL(url)
  }

  const buildWrappedWorkerBlobURL = (
    scriptURL: string | URL,
    kind: string,
    options?: { type?: string }
  ) => {
    const url = new URL(String(scriptURL), location.href)
    if (url.protocol === 'blob:' || url.protocol === 'data:') {
      return scriptURL
    }

    const runner =
      options?.type === 'module'
        ? `await import(${JSON.stringify(url.href)});`
        : `importScripts(${JSON.stringify(url.href)});`
    const source = `
const __pwStealthPayload = ${JSON.stringify(getPayloadForKind(kind))};
(${applyWorkerStealthSource})(__pwStealthPayload);
(async () => {
  ${runner}
})().catch(error => {
  setTimeout(() => {
    throw error;
  }, 0);
});
//# sourceURL=${kind}-stealth-wrapper.js
`.trim()
    const wrappedBlob = new Blob([source], {
      type: 'application/javascript'
    })
    wrappedScriptBlobs.add(wrappedBlob)
    return URL.createObjectURL(
      wrappedBlob
    )
  }

  const wrapServiceWorkerScriptURL = (
    scriptURL: string | URL,
    kind: string,
    options?: { type?: string }
  ) => {
    const url = new URL(String(scriptURL), location.href)
    if (!/^https?:$/.test(url.protocol)) {
      return scriptURL
    }

    if (url.searchParams.get(wrapperParam) === '1') {
      return scriptURL
    }

    const wrapped = new URL(url.href)
    wrapped.searchParams.set(wrapperParam, '1')
    wrapped.searchParams.set(wrapperKindParam, kind)
    wrapped.searchParams.set(
      wrapperModuleParam,
      options?.type === 'module' ? '1' : '0'
    )
    wrapped.searchParams.set(wrapperSourceParam, url.href)
    return scriptURL instanceof URL ? wrapped : wrapped.href
  }

  if (typeof globalObject.Worker === 'function') {
    const NativeWorker = globalObject.Worker
    globalObject.Worker = new Proxy(NativeWorker, {
      construct(target, args, newTarget) {
        const [scriptURL, options] = args as [string | URL, { type?: string }?]
        return Reflect.construct(
          target,
          [buildWrappedWorkerBlobURL(scriptURL, 'worker', options), options],
          newTarget
        )
      }
    })
  }

  if (typeof globalObject.SharedWorker === 'function') {
    const NativeSharedWorker = globalObject.SharedWorker
    globalObject.SharedWorker = new Proxy(NativeSharedWorker, {
      construct(target, args, newTarget) {
        const [scriptURL, options] = args as [string | URL, { type?: string }?]
        return Reflect.construct(
          target,
          [buildWrappedWorkerBlobURL(scriptURL, 'shared-worker', options), options],
          newTarget
        )
      }
    })
  }

  if (
    typeof globalObject.ServiceWorkerContainer !== 'undefined' &&
    typeof globalObject.ServiceWorkerContainer.prototype.register === 'function'
  ) {
    const nativeRegister = globalObject.ServiceWorkerContainer.prototype.register
    globalObject.ServiceWorkerContainer.prototype.register = function register(
      scriptURL: string | URL,
      options?: RegistrationOptions
    ) {
      return nativeRegister.call(
        this,
        wrapServiceWorkerScriptURL(scriptURL, 'service-worker', options),
        options
      )
    }
  }

  const nativeToStringStr = Function.toString + ''
  const makeNativeString = (name = '') =>
    nativeToStringStr.replace('toString', name)
  const patchToString = (obj: Function, str: string) => {
    const toStringProxy = new Proxy(Function.prototype.toString, {
      apply(target, ctx, args) {
        if (ctx === Function.prototype.toString) {
          return makeNativeString('toString')
        }

        if (ctx === obj) {
          return str || makeNativeString(obj.name)
        }

        if (typeof ctx === 'undefined' || ctx === null) {
          return Reflect.apply(target, ctx, args || [])
        }

        const ctxToString = (ctx as { toString?: unknown }).toString
        if (typeof ctxToString !== 'function') {
          return Reflect.apply(target, ctx, args || [])
        }

        const hasSameProto = Object.getPrototypeOf(
          Function.prototype.toString
        ).isPrototypeOf(ctxToString)
        if (!hasSameProto) {
          return ctxToString.call(ctx)
        }

        return Reflect.apply(target, ctx, args || [])
      }
    })

    Object.defineProperty(Function.prototype, 'toString', {
      configurable: true,
      writable: true,
      value: toStringProxy
    })
  }
  const replaceGetterWithProxy = (
    obj: object,
    propName: string,
    getterValue: unknown,
    fallbackName = propName
  ) => {
    const descriptor = Object.getOwnPropertyDescriptor(obj, propName)
    if (!descriptor?.get) {
      Object.defineProperty(obj, propName, {
        configurable: true,
        get() {
          return getterValue
        }
      })
      return
    }

    const originalGetter = descriptor.get
    const originalString =
      typeof originalGetter === 'function'
        ? Function.prototype.toString.call(originalGetter)
        : makeNativeString(`get ${fallbackName}`)
    const proxyGetter = new Proxy(originalGetter, {
      apply() {
        return getterValue
      }
    })

    Object.defineProperty(obj, propName, {
      ...descriptor,
      get: proxyGetter
    })
    patchToString(proxyGetter, originalString)
  }

  const installPageUADataPatch = () => {
    const nav = navigator as Navigator & {
      userAgentData?: {
        brands: Array<{ brand: string; version: string }>
        mobile: boolean
        platform: string
      }
    }
    const proto = Object.getPrototypeOf(nav)
    if (!('userAgentData' in nav) && !('userAgentData' in proto)) {
      return
    }

    const cloneBrands = () =>
      pagePayload.userAgentData.brands.map(brand => ({
        brand: brand.brand,
        version: brand.version
      }))
    const cloneFullVersionList = () =>
      pagePayload.userAgentData.fullVersionList.map(brand => ({
        brand: brand.brand,
        version: brand.version
      }))

    const original = nav.userAgentData ?? Reflect.get(proto, 'userAgentData')
    const replacement = Object.create(
      original ? Object.getPrototypeOf(original) : null
    )

    Object.defineProperties(replacement, {
      brands: {
        enumerable: true,
        configurable: true,
        get() {
          return cloneBrands()
        }
      },
      mobile: {
        enumerable: true,
        configurable: true,
        get() {
          return pagePayload.userAgentData.mobile
        }
      },
      platform: {
        enumerable: true,
        configurable: true,
        get() {
          return pagePayload.userAgentData.platform
        }
      },
      getHighEntropyValues: {
        enumerable: false,
        configurable: true,
        value: async function getHighEntropyValues(hints: string[] = []) {
          const result: Record<string, unknown> = {}
          for (const hint of Array.isArray(hints) ? hints : []) {
            if (hint === 'brands') {
              result[hint] = cloneBrands()
            } else if (hint === 'fullVersionList') {
              result[hint] = cloneFullVersionList()
            } else if (hint === 'formFactors') {
              result[hint] = pagePayload.userAgentData.mobile
                ? ['Mobile']
                : ['Desktop']
            } else if (hint in pagePayload.userAgentData) {
              result[hint] =
                pagePayload.userAgentData[
                  hint as keyof typeof pagePayload.userAgentData
                ]
            }
          }
          return result
        }
      },
      toJSON: {
        enumerable: false,
        configurable: true,
        value: function toJSON() {
          return {
            brands: cloneBrands(),
            mobile: pagePayload.userAgentData.mobile,
            platform: pagePayload.userAgentData.platform
          }
        }
      }
    })

    try {
      replaceGetterWithProxy(proto, 'userAgentData', replacement)
    } catch {
      // ignore
    }
  }

  installPageUADataPatch()
}

function buildWrappedWorkerSource({
  kind,
  isModule,
  source,
  payload
}: {
  kind: string
  isModule: boolean
  source: string
  payload: WorkerStealthPayload
}) {
  const runner = isModule
    ? `await import(${JSON.stringify(source)});`
    : `importScripts(${JSON.stringify(source)});`

  return `
const __pwStealthPayload = ${JSON.stringify(payload)};
(${applyWorkerStealthSource.toString()})(__pwStealthPayload);
(async () => {
  ${runner}
})().catch(error => {
  setTimeout(() => {
    throw error;
  }, 0);
});
//# sourceURL=${kind}-stealth-wrapper.js
`.trim()
}

function applyWorkerStealthSource(payload: WorkerStealthPayload) {
  const nav = navigator as Navigator & {
    userAgentData?: {
      brands: Array<{ brand: string; version: string }>
      mobile: boolean
      platform: string
    }
  }
  const navProto = Object.getPrototypeOf(nav)
  const replaceGetter = (name: string, value: unknown) => {
    try {
      Object.defineProperty(navProto, name, {
        configurable: true,
        get() {
          return value
        }
      })
    } catch {
      // ignore non-configurable properties
    }
  }
  const nativeToStringStr = Function.toString + ''
  const makeNativeString = (name = '') =>
    nativeToStringStr.replace('toString', name)
  const patchToString = (obj: Function, str: string) => {
    const toStringProxy = new Proxy(Function.prototype.toString, {
      apply(target, ctx, args) {
        if (ctx === Function.prototype.toString) {
          return makeNativeString('toString')
        }
        if (ctx === obj) {
          return str || makeNativeString(obj.name)
        }
        return Reflect.apply(target, ctx, args || [])
      }
    })

    Object.defineProperty(Function.prototype, 'toString', {
      configurable: true,
      writable: true,
      value: toStringProxy
    })
  }
  const replaceGetterWithProxy = (
    name: string,
    value: unknown,
    fallbackName = name
  ) => {
    try {
      const descriptor = Object.getOwnPropertyDescriptor(navProto, name)
      if (!descriptor?.get) {
        replaceGetter(name, value)
        return
      }

      const originalGetter = descriptor.get
      const originalString =
        typeof originalGetter === 'function'
          ? Function.prototype.toString.call(originalGetter)
          : makeNativeString(`get ${fallbackName}`)
      const proxyGetter = new Proxy(originalGetter, {
        apply() {
          return value
        }
      })

      Object.defineProperty(navProto, name, {
        ...descriptor,
        get: proxyGetter
      })
      patchToString(proxyGetter, originalString)
    } catch {
      replaceGetter(name, value)
    }
  }

  replaceGetter('userAgent', payload.userAgent)
  replaceGetter('appVersion', payload.userAgent.replace(/^Mozilla\//, ''))
  replaceGetter('platform', payload.platform)
  if (typeof payload.vendor === 'string') {
    replaceGetter('vendor', payload.vendor)
  }
  replaceGetter('hardwareConcurrency', payload.hardwareConcurrency)
  replaceGetter('deviceMemory', payload.deviceMemory)
  replaceGetter('language', payload.languages[0] ?? 'en-US')
  replaceGetter('languages', Object.freeze([...payload.languages]))

  try {
    if (payload.preferLegacyServiceWorkerProfile) {
      delete navProto.webdriver
    } else if (nav.webdriver !== false) {
      delete navProto.webdriver
      replaceGetter('webdriver', false)
    }
  } catch {
    // ignore
  }

  if ('userAgentData' in nav || 'userAgentData' in navProto) {
    const cloneBrands = () =>
      payload.userAgentData.brands.map(brand => ({
        brand: brand.brand,
        version: brand.version
      }))
    const cloneFullVersionList = () =>
      payload.userAgentData.fullVersionList.map(brand => ({
        brand: brand.brand,
        version: brand.version
      }))

    const original = nav.userAgentData ?? Reflect.get(navProto, 'userAgentData')
    const replacement = Object.create(
      original ? Object.getPrototypeOf(original) : null
    )
    Object.defineProperties(replacement, {
      brands: {
        enumerable: true,
        configurable: true,
        get() {
          return cloneBrands()
        }
      },
      mobile: {
        enumerable: true,
        configurable: true,
        get() {
          return payload.userAgentData.mobile
        }
      },
      platform: {
        enumerable: true,
        configurable: true,
        get() {
          return payload.userAgentData.platform
        }
      },
      getHighEntropyValues: {
        enumerable: false,
        configurable: true,
        value: async function getHighEntropyValues(hints: string[] = []) {
          const result: Record<string, unknown> = {}
          for (const hint of Array.isArray(hints) ? hints : []) {
            if (hint === 'brands') {
              result[hint] = cloneBrands()
            } else if (hint === 'fullVersionList') {
              result[hint] = cloneFullVersionList()
            } else if (hint === 'formFactors') {
              result[hint] = payload.userAgentData.mobile
                ? ['Mobile']
                : ['Desktop']
            } else if (hint in payload.userAgentData) {
              result[hint] =
                payload.userAgentData[
                  hint as keyof typeof payload.userAgentData
                ]
            }
          }
          return result
        }
      },
      toJSON: {
        enumerable: false,
        configurable: true,
        value: function toJSON() {
          return {
            brands: cloneBrands(),
            mobile: payload.userAgentData.mobile,
            platform: payload.userAgentData.platform
          }
        }
      }
    })

    try {
      replaceGetterWithProxy('userAgentData', replacement)
    } catch {
      // ignore
    }
  }

  const patchWebGL = (prototype: object | undefined) => {
    if (
      !prototype ||
      typeof (prototype as WebGLRenderingContext).getParameter !== 'function'
    ) {
      return
    }

    const nativeGetParameter = (prototype as WebGLRenderingContext).getParameter
    Object.defineProperty(prototype, 'getParameter', {
      configurable: true,
      value: function getParameter(param: number) {
        if (param === 37445 && typeof payload.webglVendor === 'string') {
          return payload.webglVendor
        }
        if (param === 37446 && typeof payload.webglRenderer === 'string') {
          return payload.webglRenderer
        }
        return nativeGetParameter.call(this, param)
      }
    })
  }

  patchWebGL(
    (globalThis as typeof globalThis & { WebGLRenderingContext?: object })
      .WebGLRenderingContext?.prototype
  )
  patchWebGL(
    (globalThis as typeof globalThis & { WebGL2RenderingContext?: object })
      .WebGL2RenderingContext?.prototype
  )

  const patchConsoleMethod = (methodName: keyof Console) => {
    const method = console[methodName]
    if (typeof method !== 'function') {
      return
    }

    const originalString = Function.prototype.toString.call(method)
    const proxyMethod = new Proxy(method, {
      apply(target, thisArg, args) {
        const sanitizedArgs = (args ?? []).map(arg => {
          if (arg instanceof Error) {
            return `${arg.name}: ${arg.message}`
          }
          return arg
        })

        return Reflect.apply(target, thisArg, sanitizedArgs)
      }
    })

    try {
      Object.defineProperty(console, methodName, {
        configurable: true,
        writable: true,
        value: proxyMethod
      })
      patchToString(proxyMethod, originalString)
    } catch {
      // ignore
    }
  }

  for (const methodName of ['log', 'debug', 'info', 'warn', 'error'] as const) {
    patchConsoleMethod(methodName)
  }
}
