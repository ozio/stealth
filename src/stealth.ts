import os from 'node:os'

import type {
  Browser,
  BrowserContext,
  BrowserContextOptions,
  BrowserType,
  LaunchOptions,
  Page
} from 'playwright'

import { addExtra } from './add-extra.js'
import type { ExtraBrowserType, PlaywrightPlugin } from './types.js'

import legacyUtilsModule from './stealth/browser/_utils/index.cjs'
import generateFunctionMocksModule from './stealth/browser/navigator.plugins/functionMocks.cjs'
import generateMagicArrayModule from './stealth/browser/navigator.plugins/magicArray.cjs'
import generateMimeTypeArrayModule from './stealth/browser/navigator.plugins/mimeTypes.cjs'
import generatePluginArrayModule from './stealth/browser/navigator.plugins/plugins.cjs'
import chromeRuntimeStaticData from './stealth/browser/chrome.runtime/staticData.json' with { type: 'json' }
import navigatorPluginsData from './stealth/browser/navigator.plugins/data.json' with { type: 'json' }

const legacyUtils = legacyUtilsModule as any
const generateFunctionMocks = (generateFunctionMocksModule as any)
  .generateFunctionMocks
const generateMagicArray = (generateMagicArrayModule as any).generateMagicArray
const generateMimeTypeArray = (generateMimeTypeArrayModule as any)
  .generateMimeTypeArray
const generatePluginArray = (generatePluginArrayModule as any)
  .generatePluginArray

const DEFAULT_ARGS_TO_IGNORE = [
  '--disable-extensions',
  '--disable-default-apps',
  '--disable-component-extensions-with-background-pages'
] as const

const AVAILABLE_EVASIONS = [
  'chrome.app',
  'chrome.csi',
  'chrome.loadTimes',
  'chrome.runtime',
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
}

type EvasionHandler = {
  defaults?: Record<string, unknown>
  beforeLaunch?: (
    options: LaunchOptions & Partial<BrowserContextOptions>,
    evasionOptions: Record<string, unknown>
  ) => Promise<(LaunchOptions & Partial<BrowserContextOptions>) | void> | (LaunchOptions & Partial<BrowserContextOptions>) | void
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

const workerRouteInstalled = new WeakSet<BrowserContext>()
const workerServiceBindingInstalled = new WeakSet<BrowserContext>()

const STEALTH_WRAPPER_PARAM = '__pw_stlth_wrapped'
const STEALTH_WRAPPER_KIND_PARAM = '__pw_stlth_kind'
const STEALTH_WRAPPER_MODULE_PARAM = '__pw_stlth_module'
const STEALTH_WRAPPER_SOURCE_PARAM = '__pw_stlth_source'
const STEALTH_SERVICE_WORKER_BINDING = '__pwInstallStealthServiceWorkerRoute'

type WorkerStealthPayload = {
  userAgent: string
  platform: string
  languages: string[]
  vendor?: string
  hardwareConcurrency: number
  webglVendor?: string
  webglRenderer?: string
  preferLegacyServiceWorkerProfile?: boolean
  userAgentData: {
    brands: Array<{ brand: string; version: string }>
    mobile: boolean
    platform: string
    architecture: string
    bitness: string
    model: string
    platformVersion: string
    uaFullVersion: string
    fullVersionList: Array<{ brand: string; version: string }>
    wow64: boolean
  }
  deviceMemory: number
}

type WorkerStealthInitPayload = {
  pagePayload: WorkerStealthPayload
  payload: WorkerStealthPayload
  workerPayload: WorkerStealthPayload
  sharedWorkerPayload: WorkerStealthPayload
  serviceWorkerPayload: WorkerStealthPayload
  applyWorkerStealthSource: string
  serviceWorkerRouteBinding: string
  wrapperParam: string
  wrapperKindParam: string
  wrapperModuleParam: string
  wrapperSourceParam: string
}

const navigatorPluginsFns = legacyUtils.stringifyFns({
  generateMimeTypeArray,
  generatePluginArray,
  generateMagicArray,
  generateFunctionMocks
})

const evasionHandlers: Record<StealthEvasionName, EvasionHandler> = {
  'chrome.app': {
    async onContextCreated(context) {
      await addInitScriptWithUtils(context, utils => {
        if (!window.chrome) {
          Object.defineProperty(window, 'chrome', {
            writable: true,
            enumerable: true,
            configurable: false,
            value: {}
          })
        }

        if ('app' in window.chrome) {
          return
        }

        const makeError = {
          ErrorInInvocation: (fn: string) => {
            const err = new TypeError(`Error in invocation of app.${fn}()`)
            return utils.stripErrorWithAnchor(
              err,
              `at ${fn} (eval at <anonymous>`
            )
          }
        }

        const STATIC_DATA = JSON.parse(
          `
{
  "isInstalled": false,
  "InstallState": {
    "DISABLED": "disabled",
    "INSTALLED": "installed",
    "NOT_INSTALLED": "not_installed"
  },
  "RunningState": {
    "CANNOT_RUN": "cannot_run",
    "READY_TO_RUN": "ready_to_run",
    "RUNNING": "running"
  }
}
          `.trim()
        )

        ;(window.chrome as Record<string, unknown>).app = {
          ...STATIC_DATA,
          get isInstalled() {
            return false
          },
          getDetails: function getDetails() {
            if (arguments.length) {
              throw makeError.ErrorInInvocation('getDetails')
            }
            return null
          },
          getIsInstalled: function getIsInstalled() {
            if (arguments.length) {
              throw makeError.ErrorInInvocation('getIsInstalled')
            }
            return false
          },
          runningState: function runningState() {
            if (arguments.length) {
              throw makeError.ErrorInInvocation('runningState')
            }
            return 'cannot_run'
          }
        }

        utils.patchToStringNested(window.chrome.app)
      })
    }
  },
  'chrome.csi': {
    async onContextCreated(context) {
      await addInitScriptWithUtils(context, utils => {
        if (!window.chrome) {
          Object.defineProperty(window, 'chrome', {
            writable: true,
            enumerable: true,
            configurable: false,
            value: {}
          })
        }

        if ('csi' in window.chrome) {
          return
        }

        if (!window.performance || !window.performance.timing) {
          return
        }

        const { timing } = window.performance
        window.chrome.csi = function csi() {
          return {
            onloadT: timing.domContentLoadedEventEnd,
            startE: timing.navigationStart,
            pageT: Date.now() - timing.navigationStart,
            tran: 15
          }
        }

        utils.patchToString(window.chrome.csi)
      })
    }
  },
  'chrome.loadTimes': {
    async onContextCreated(context) {
      await addInitScriptWithUtils(context, utils => {
        if (!window.chrome) {
          Object.defineProperty(window, 'chrome', {
            writable: true,
            enumerable: true,
            configurable: false,
            value: {}
          })
        }

        if ('loadTimes' in window.chrome) {
          return
        }

        if (
          !window.performance ||
          !window.performance.timing ||
          !window.PerformancePaintTiming
        ) {
          return
        }

        const { performance } = window
        const ntEntryFallback = {
          nextHopProtocol: 'h2',
          type: 'other'
        }

        const getNavigationEntry = () =>
          (performance.getEntriesByType('navigation')[0] as
            | PerformanceNavigationTiming
            | undefined) ?? (ntEntryFallback as PerformanceNavigationTiming)

        const protocolInfo = {
          get connectionInfo() {
            const ntEntry = getNavigationEntry()
            return ntEntry.nextHopProtocol
          },
          get npnNegotiatedProtocol() {
            const ntEntry = getNavigationEntry()
            return ['h2', 'hq'].includes(ntEntry.nextHopProtocol)
              ? ntEntry.nextHopProtocol
              : 'unknown'
          },
          get navigationType() {
            const ntEntry = getNavigationEntry()
            return ntEntry.type
          },
          get wasAlternateProtocolAvailable() {
            return false
          },
          get wasFetchedViaSpdy() {
            const ntEntry = getNavigationEntry()
            return ['h2', 'hq'].includes(ntEntry.nextHopProtocol)
          },
          get wasNpnNegotiated() {
            const ntEntry = getNavigationEntry()
            return ['h2', 'hq'].includes(ntEntry.nextHopProtocol)
          }
        }

        const { timing } = window.performance

        function toFixed(num: number, fixed: number) {
          const re = new RegExp(`^-?\\d+(?:.\\d{0,${fixed || -1}})?`)
          return num.toString().match(re)?.[0]
        }

        const timingInfo = {
          get firstPaintAfterLoadTime() {
            return 0
          },
          get requestTime() {
            return timing.navigationStart / 1000
          },
          get startLoadTime() {
            return timing.navigationStart / 1000
          },
          get commitLoadTime() {
            return timing.responseStart / 1000
          },
          get finishDocumentLoadTime() {
            return timing.domContentLoadedEventEnd / 1000
          },
          get finishLoadTime() {
            return timing.loadEventEnd / 1000
          },
          get firstPaintTime() {
            const fpEntry = performance.getEntriesByType('paint')[0] || {
              startTime: timing.loadEventEnd / 1000
            }
            return toFixed((fpEntry.startTime + performance.timeOrigin) / 1000, 3)
          }
        }

        window.chrome.loadTimes = function loadTimes() {
          return {
            ...protocolInfo,
            ...timingInfo
          }
        }

        utils.patchToString(window.chrome.loadTimes)
      })
    }
  },
  'chrome.runtime': {
    defaults: {
      runOnInsecureOrigins: false
    },
    async onContextCreated(context, _browser, evasionOptions) {
      await addInitScriptWithUtils(
        context,
        (utils, payload) => {
          const opts = payload.opts
          const STATIC_DATA = payload.staticData

          if (!window.chrome) {
            Object.defineProperty(window, 'chrome', {
              writable: true,
              enumerable: true,
              configurable: false,
              value: {}
            })
          }

          const existsAlready = 'runtime' in window.chrome
          const isNotSecure = !window.location.protocol.startsWith('https')
          if (existsAlready || (isNotSecure && !opts.runOnInsecureOrigins)) {
            return
          }

          window.chrome.runtime = {
            ...STATIC_DATA,
            get id() {
              return undefined
            },
            connect: null,
            sendMessage: null
          }

          const makeCustomRuntimeErrors = (
            preamble: string,
            method: string,
            extensionId: string
          ) => ({
            NoMatchingSignature: new TypeError(
              `${preamble}No matching signature.`
            ),
            MustSpecifyExtensionID: new TypeError(
              `${preamble}${method} called from a webpage must specify an Extension ID (string) for its first argument.`
            ),
            InvalidExtensionID: new TypeError(
              `${preamble}Invalid extension id: '${extensionId}'`
            )
          })

          const isValidExtensionID = (str: string) =>
            str.length === 32 && /^[a-p]+$/.test(str)

          const makeConnectResponse = () => {
            const onSomething = () => ({
              addListener: function addListener() {},
              dispatch: function dispatch() {},
              hasListener: function hasListener() {},
              hasListeners: function hasListeners() {
                return false
              },
              removeListener: function removeListener() {}
            })

            return {
              name: '',
              sender: undefined,
              disconnect: function disconnect() {},
              onDisconnect: onSomething(),
              onMessage: onSomething(),
              postMessage: function postMessage() {
                if (!arguments.length) {
                  throw new TypeError(`Insufficient number of arguments.`)
                }
                throw new Error(`Attempting to use a disconnected port object`)
              }
            }
          }

          const sendMessageHandler = {
            apply(_target: unknown, _ctx: unknown, args: unknown[]) {
              const [extensionId, options, responseCallback] = args || []
              const preamble = `Error in invocation of runtime.sendMessage(optional string extensionId, any message, optional object options, optional function responseCallback): `
              const errors = makeCustomRuntimeErrors(
                preamble,
                'chrome.runtime.sendMessage()',
                String(extensionId)
              )

              const noArguments = args.length === 0
              const tooManyArguments = args.length > 4
              const incorrectOptions =
                options !== undefined && typeof options !== 'object'
              const incorrectResponseCallback =
                responseCallback !== undefined &&
                typeof responseCallback !== 'function'

              if (
                noArguments ||
                tooManyArguments ||
                incorrectOptions ||
                incorrectResponseCallback
              ) {
                throw errors.NoMatchingSignature
              }

              if (args.length < 2) {
                throw errors.MustSpecifyExtensionID
              }

              if (typeof extensionId !== 'string') {
                throw errors.NoMatchingSignature
              }

              if (!isValidExtensionID(extensionId)) {
                throw errors.InvalidExtensionID
              }

              return undefined
            }
          }

          const connectHandler = {
            apply(_target: unknown, _ctx: unknown, args: unknown[]) {
              const [extensionId, connectInfo] = args || []
              const preamble = `Error in invocation of runtime.connect(optional string extensionId, optional object connectInfo): `
              const errors = makeCustomRuntimeErrors(
                preamble,
                'chrome.runtime.connect()',
                String(extensionId)
              )

              const noArguments = args.length === 0
              const emptyStringArgument =
                args.length === 1 && extensionId === ''
              if (noArguments || emptyStringArgument) {
                throw errors.MustSpecifyExtensionID
              }

              const tooManyArguments = args.length > 2
              const incorrectConnectInfoType =
                connectInfo !== undefined && typeof connectInfo !== 'object'
              if (tooManyArguments || incorrectConnectInfoType) {
                throw errors.NoMatchingSignature
              }

              const extensionIdIsString = typeof extensionId === 'string'
              if (extensionIdIsString && extensionId === '') {
                throw errors.MustSpecifyExtensionID
              }
              if (extensionIdIsString && !isValidExtensionID(extensionId)) {
                throw errors.InvalidExtensionID
              }

              const validateConnectInfo = (candidate: Record<string, unknown>) => {
                if (args.length > 1) {
                  throw errors.NoMatchingSignature
                }
                if (Object.keys(candidate).length === 0) {
                  throw errors.MustSpecifyExtensionID
                }

                for (const [key, value] of Object.entries(candidate)) {
                  const isExpected = ['name', 'includeTlsChannelId'].includes(key)
                  if (!isExpected) {
                    throw new TypeError(
                      `${preamble}Unexpected property: '${key}'.`
                    )
                  }

                  const mismatchError = (
                    propName: string,
                    expected: string,
                    found: string
                  ) =>
                    new TypeError(
                      `${preamble}Error at property '${propName}': Invalid type: expected ${expected}, found ${found}.`
                    )

                  if (key === 'name' && typeof value !== 'string') {
                    throw mismatchError(key, 'string', typeof value)
                  }
                  if (
                    key === 'includeTlsChannelId' &&
                    typeof value !== 'boolean'
                  ) {
                    throw mismatchError(key, 'boolean', typeof value)
                  }
                }
              }

              if (
                extensionId !== null &&
                typeof extensionId === 'object' &&
                !Array.isArray(extensionId)
              ) {
                validateConnectInfo(extensionId as Record<string, unknown>)
                throw errors.MustSpecifyExtensionID
              }

              return utils.patchToStringNested(makeConnectResponse())
            }
          }

          utils.mockWithProxy(
            window.chrome.runtime,
            'sendMessage',
            function sendMessage() {},
            sendMessageHandler
          )
          utils.mockWithProxy(
            window.chrome.runtime,
            'connect',
            function connect() {},
            connectHandler
          )
          utils.patchToStringNested(window.chrome.runtime)
        },
        {
          opts: evasionOptions,
          staticData: chromeRuntimeStaticData
        }
      )
    }
  },
  defaultArgs: {
    beforeLaunch(options) {
      if (options.ignoreDefaultArgs === true) {
        return
      }

      const ignoreDefaultArgs = Array.isArray(options.ignoreDefaultArgs)
        ? [...options.ignoreDefaultArgs]
        : []

      for (const arg of DEFAULT_ARGS_TO_IGNORE) {
        if (!ignoreDefaultArgs.includes(arg)) {
          ignoreDefaultArgs.push(arg)
        }
      }

      return {
        ...options,
        ignoreDefaultArgs
      }
    }
  },
  'iframe.contentWindow': {
    async onContextCreated(context) {
      await addInitScriptWithUtils(context, utils => {
        try {
          const addContentWindowProxy = (iframe: HTMLIFrameElement) => {
            let proxy: WindowProxy
            const contentWindowProxy = {
              get(target: Window, key: string) {
                if (key === 'self') {
                  return proxy
                }
                if (key === 'frameElement') {
                  return iframe
                }
                if (key === '0') {
                  return undefined
                }
                return Reflect.get(target, key)
              }
            }

            if (!iframe.contentWindow) {
              proxy = new Proxy(window, contentWindowProxy) as WindowProxy
              Object.defineProperty(iframe, 'contentWindow', {
                get() {
                  return proxy
                },
                set(newValue) {
                  return newValue
                },
                enumerable: true,
                configurable: false
              })
            }
          }

          const handleIframeCreation = (
            target: typeof document.createElement,
            thisArg: Document,
            args: Parameters<typeof document.createElement>
          ) => {
            const iframe = target.apply(thisArg, args) as HTMLIFrameElement
            const iframeRef = iframe
            const originalSrcdoc = iframeRef.srcdoc

            Object.defineProperty(iframe, 'srcdoc', {
              configurable: true,
              get() {
                return originalSrcdoc
              },
              set(newValue) {
                addContentWindowProxy(this)
                Object.defineProperty(iframe, 'srcdoc', {
                  configurable: false,
                  writable: false,
                  value: originalSrcdoc
                })
                iframeRef.srcdoc = newValue
              }
            })

            return iframe
          }

          utils.replaceWithProxy(document, 'createElement', {
            get(target: typeof document.createElement, key: string) {
              return Reflect.get(target, key)
            },
            apply(
              target: typeof document.createElement,
              thisArg: Document,
              args: Parameters<typeof document.createElement>
            ) {
              const isIframe =
                args && args.length && `${args[0]}`.toLowerCase() === 'iframe'
              if (!isIframe) {
                return target.apply(thisArg, args)
              }
              return handleIframeCreation(target, thisArg, args)
            }
          })
        } catch {
          // ignore
        }
      })
    }
  },
  'media.codecs': {
    async onContextCreated(context) {
      await addInitScriptWithUtils(context, utils => {
        const parseInput = (arg: string) => {
          const [mime, codecStr] = arg.trim().split(';')
          let codecs: string[] = []
          if (codecStr && codecStr.includes('codecs="')) {
            codecs = codecStr
              .trim()
              .replace('codecs="', '')
              .replace('"', '')
              .trim()
              .split(',')
              .filter(Boolean)
              .map(entry => entry.trim())
          }
          return {
            mime,
            codecs
          }
        }

        utils.replaceWithProxy(HTMLMediaElement.prototype, 'canPlayType', {
          apply(
            target: typeof HTMLMediaElement.prototype.canPlayType,
            ctx: any,
            args: any[]
          ) {
            if (!args || !args.length) {
              return target.apply(ctx, args as [string])
            }
            const { mime, codecs } = parseInput(args[0] as string)
            if (mime === 'video/mp4' && codecs.includes('avc1.42E01E')) {
              return 'probably'
            }
            if (mime === 'audio/x-m4a' && !codecs.length) {
              return 'maybe'
            }
            if (mime === 'audio/aac' && !codecs.length) {
              return 'probably'
            }
            return target.apply(ctx, args as [string])
          }
        })
      })
    }
  },
  'navigator.deviceMemory': {
    defaults: {
      deviceMemory: 8
    },
    async onContextCreated(context, _browser, evasionOptions) {
      await addInitScriptWithUtils(
        context,
        (utils, payload) => {
          const proto = Object.getPrototypeOf(navigator)
          const descriptor = Object.getOwnPropertyDescriptor(proto, 'deviceMemory')
          if (descriptor?.get) {
            utils.replaceGetterWithProxy(
              proto,
              'deviceMemory',
              utils.makeHandler().getterValue(payload.deviceMemory)
            )
            return
          }

          utils.replaceProperty(proto, 'deviceMemory', {
            configurable: true,
            get() {
              return payload.deviceMemory
            }
          })
        },
        evasionOptions
      )
    }
  },
  'navigator.hardwareConcurrency': {
    defaults: {
      hardwareConcurrency: 4
    },
    async onContextCreated(context, _browser, evasionOptions) {
      await addInitScriptWithUtils(
        context,
        (utils, payload) => {
          utils.replaceGetterWithProxy(
            Object.getPrototypeOf(navigator),
            'hardwareConcurrency',
            utils.makeHandler().getterValue(payload.hardwareConcurrency)
          )
        },
        evasionOptions
      )
    }
  },
  'navigator.languages': {
    defaults: {
      languages: []
    },
    async onContextCreated(context, _browser, evasionOptions) {
      await addInitScriptWithUtils(
        context,
        (utils, payload) => {
          const languages = payload.languages.length
            ? payload.languages
            : ['en-US', 'en']
          utils.replaceGetterWithProxy(
            Object.getPrototypeOf(navigator),
            'languages',
            utils.makeHandler().getterValue(Object.freeze([...languages]))
          )
        },
        evasionOptions
      )
    }
  },
  'navigator.permissions': {
    async onContextCreated(context) {
      await addInitScriptWithUtils(context, utils => {
        const isSecure = document.location.protocol.startsWith('https')

        if (typeof Notification !== 'undefined' && isSecure) {
          utils.replaceGetterWithProxy(Notification, 'permission', {
            apply() {
              return 'default'
            }
          })
        }

        if (!isSecure && typeof Permissions !== 'undefined') {
          utils.replaceWithProxy(Permissions.prototype, 'query', {
            apply(target: Permissions['query'], ctx: any, args: any[]) {
              const param = (args || [])[0]
              const isNotifications =
                param && typeof param === 'object' && 'name' in param && param.name === 'notifications'
              if (!isNotifications) {
                return utils.cache.Reflect.apply(...arguments)
              }

              return Promise.resolve(
                Object.setPrototypeOf(
                  {
                    state: 'denied',
                    onchange: null
                  },
                  PermissionStatus.prototype
                )
              )
            }
          })
        }
      })
    }
  },
  'navigator.plugins': {
    async onContextCreated(context) {
      await addInitScriptWithUtils(
        context,
        (utils, payload) => {
          const fns = utils.materializeFns(payload.fns)
          const hasPlugins = 'plugins' in navigator && navigator.plugins.length
          if (hasPlugins) {
            return
          }

          const mimeTypes = fns.generateMimeTypeArray(utils, fns)(
            payload.data.mimeTypes
          )
          const plugins = fns.generatePluginArray(utils, fns)(
            payload.data.plugins
          )

          for (const pluginData of payload.data.plugins) {
            pluginData.__mimeTypes.forEach((type: string, index: number) => {
              plugins[pluginData.name][index] = mimeTypes[type]

              Object.defineProperty(plugins[pluginData.name], type, {
                value: mimeTypes[type],
                writable: false,
                enumerable: false,
                configurable: true
              })

              Object.defineProperty(mimeTypes[type], 'enabledPlugin', {
                value:
                  type === 'application/x-pnacl'
                    ? mimeTypes['application/x-nacl'].enabledPlugin
                    : new Proxy(plugins[pluginData.name], {}),
                writable: false,
                enumerable: false,
                configurable: true
              })
            })
          }

          const patchNavigator = (name: 'mimeTypes' | 'plugins', value: unknown) => {
            const proto = Object.getPrototypeOf(navigator)
            const descriptor = Object.getOwnPropertyDescriptor(proto, name)
            if (descriptor?.get) {
              utils.replaceGetterWithProxy(
                proto,
                name,
                utils.makeHandler().getterValue(value)
              )
              return
            }

            utils.replaceProperty(proto, name, {
              get() {
                return value
              }
            })
          }

          patchNavigator('mimeTypes', mimeTypes)
          patchNavigator('plugins', plugins)
        },
        {
          fns: navigatorPluginsFns,
          data: navigatorPluginsData
        }
      )
    }
  },
  'navigator.vendor': {
    defaults: {
      vendor: 'Google Inc.'
    },
    async onContextCreated(context, _browser, evasionOptions) {
      await addInitScriptWithUtils(
        context,
        (utils, payload) => {
          utils.replaceGetterWithProxy(
            Object.getPrototypeOf(navigator),
            'vendor',
            utils.makeHandler().getterValue(payload.vendor)
          )
        },
        evasionOptions
      )
    }
  },
  'navigator.webdriver': {
    beforeLaunch(options) {
      const args = [...(options.args ?? [])]
      const flag = '--disable-blink-features='
      const index = args.findIndex(arg => arg.startsWith(flag))
      if (index >= 0) {
        if (!args[index].includes('AutomationControlled')) {
          args[index] = `${args[index]},AutomationControlled`
        }
      } else {
        args.push('--disable-blink-features=AutomationControlled')
      }

      return {
        ...options,
        args
      }
    },
    async onContextCreated(context) {
      await context.addInitScript(() => {
        if (navigator.webdriver === false || navigator.webdriver === undefined) {
          return
        }
        delete Object.getPrototypeOf(navigator).webdriver
      })
    }
  },
  'speech.voices': {
    async onContextCreated(context) {
      await addInitScriptWithUtils(context, utils => {
        const globalObject = globalThis as typeof globalThis & {
          speechSynthesis?: SpeechSynthesis
          SpeechSynthesisVoice?: {
            prototype?: object
          }
        }

        if (
          typeof globalObject.speechSynthesis === 'undefined' ||
          typeof globalObject.speechSynthesis.getVoices !== 'function'
        ) {
          return
        }

        const voicePrototype =
          globalObject.SpeechSynthesisVoice?.prototype ?? Object.prototype
        const voiceSeeds = [
          ['Alex', 'en-US'],
          ['Samantha', 'en-US'],
          ['Daniel', 'en-GB'],
          ['Karen', 'en-AU'],
          ['Moira', 'en-IE'],
          ['Tessa', 'en-ZA'],
          ['Veena', 'en-IN'],
          ['Yuri', 'ru-RU'],
          ['Thomas', 'fr-FR'],
          ['Anna', 'de-DE'],
          ['Paulina', 'es-MX'],
          ['Jorge', 'es-ES'],
          ['Luciana', 'pt-BR'],
          ['Luca', 'it-IT'],
          ['Yelda', 'tr-TR'],
          ['Xander', 'nl-NL'],
          ['Lekha', 'hi-IN'],
          ['Ting-Ting', 'zh-CN'],
          ['Mei-Jia', 'zh-TW'],
          ['Kyoko', 'ja-JP']
        ]

        const voices = voiceSeeds.map(([name, lang], index) =>
          Object.create(voicePrototype, {
            default: {
              enumerable: true,
              value: index === 0
            },
            lang: {
              enumerable: true,
              value: lang
            },
            localService: {
              enumerable: true,
              value: true
            },
            name: {
              enumerable: true,
              value: name
            },
            voiceURI: {
              enumerable: true,
              value: name
            }
          })
        )

        const speechPrototype = Object.getPrototypeOf(globalObject.speechSynthesis)
        const nativeGetVoices = globalObject.speechSynthesis.getVoices.bind(
          globalObject.speechSynthesis
        )

        const getVoices = function getVoices() {
          const result = nativeGetVoices()
          if (Array.isArray(result) && result.length) {
            return result
          }
          return voices.slice()
        }

        utils.replaceProperty(speechPrototype, 'getVoices', {
          configurable: true,
          value: getVoices
        })

        utils.redirectToString(getVoices, nativeGetVoices)

        setTimeout(() => {
          try {
            globalObject.speechSynthesis?.dispatchEvent?.(
              new Event('voiceschanged')
            )
          } catch {
            // ignore
          }
        }, 0)
      })
    }
  },
  sourceurl: {
    // Playwright's function-based evaluations do not append Puppeteer's identifying
    // __puppeteer_evaluation_script__ sourceURL suffix, so this is kept as a noop
    // for migration compatibility with existing stealth configs.
  },
  'user-agent-override': {
    defaults: {
      userAgent: null,
      locale: 'en-US,en',
      maskLinux: true
    },
    beforeContext(options, browser, evasionOptions) {
      const override = buildUserAgentOverride(
        browser,
        evasionOptions as Record<string, unknown>
      )
      const existingHeaders = normalizeHeaderRecord(options.extraHTTPHeaders)

      return {
        ...options,
        locale: options.locale ?? String(evasionOptions.locale ?? 'en-US').split(',')[0],
        userAgent: options.userAgent ?? override.userAgent,
        extraHTTPHeaders: buildStealthBaseHTTPHeaders(
          override,
          String(evasionOptions.locale ?? 'en-US,en'),
          existingHeaders
        )
      }
    },
    async onContextCreated(context, browser, evasionOptions) {
      const languages = Array.isArray(evasionOptions.languages)
        ? evasionOptions.languages.map(value => String(value))
        : resolveLanguagesFromLocale(String(evasionOptions.locale ?? 'en-US,en'))
      const payload = buildWorkerStealthPayload({
        browser,
        languages
      })
      const defaultProfileFullVersionList =
        typeof evasionOptions.userAgent === 'string'
          ? payload.userAgentData.fullVersionList
          : buildLegacyHeadlessFullVersionList(
              payload.userAgentData.uaFullVersion
            )

      await addInitScriptWithUtils(
        context,
        (utils, overridePayload) => {
          const proto = Object.getPrototypeOf(navigator)
          const fallbackLanguage = overridePayload.languages[0] ?? 'en-US'

          const patchNavigator = (name: string, value: unknown) => {
            const descriptor = Object.getOwnPropertyDescriptor(proto, name)
            if (descriptor?.get) {
              utils.replaceGetterWithProxy(
                proto,
                name,
                utils.makeHandler().getterValue(value)
              )
              return
            }

            utils.replaceProperty(proto, name, {
              configurable: true,
              get() {
                return value
              }
            })
          }

          patchNavigator('language', fallbackLanguage)
          patchNavigator(
            'languages',
            Object.freeze([...overridePayload.languages])
          )

          if (!('userAgentData' in navigator) && !('userAgentData' in proto)) {
            return
          }

          const cloneBrands = () =>
            overridePayload.userAgentData.brands.map(
              (brand: { brand: string; version: string }) => ({
                brand: brand.brand,
                version: brand.version
              })
            )
          const cloneFullVersionList = () =>
            overridePayload.userAgentData.fullVersionList.map(
              (brand: { brand: string; version: string }) => ({
                brand: brand.brand,
                version: brand.version
              })
            )

          const highEntropyKeys = new Set([
            'architecture',
            'bitness',
            'brands',
            'formFactors',
            'fullVersionList',
            'mobile',
            'model',
            'platform',
            'platformVersion',
            'uaFullVersion',
            'wow64'
          ])

          const replacement = Object.create(null)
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
                return overridePayload.userAgentData.mobile
              }
            },
            platform: {
              enumerable: true,
              configurable: true,
              get() {
                return overridePayload.userAgentData.platform
              }
            },
            getHighEntropyValues: {
              enumerable: false,
              configurable: true,
              value: async function getHighEntropyValues(
                hints: string[] = []
              ) {
                const result: Record<string, unknown> = {}
                for (const hint of Array.isArray(hints) ? hints : []) {
                  if (!highEntropyKeys.has(hint)) {
                    continue
                  }

                  if (hint === 'brands') {
                    result[hint] = cloneBrands()
                    continue
                  }

                  if (hint === 'fullVersionList') {
                    result[hint] = cloneFullVersionList()
                    continue
                  }

                  if (hint === 'formFactors') {
                    result[hint] = overridePayload.userAgentData.mobile
                      ? ['Mobile']
                      : ['Desktop']
                    continue
                  }

                  result[hint] =
                    overridePayload.userAgentData[
                      hint as keyof typeof overridePayload.userAgentData
                    ]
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
                  mobile: overridePayload.userAgentData.mobile,
                  platform: overridePayload.userAgentData.platform
                }
              }
            }
          })

          const original =
            (navigator as Navigator & { userAgentData?: object }).userAgentData ??
            Reflect.get(proto, 'userAgentData')
          if (original) {
            Object.setPrototypeOf(replacement, Object.getPrototypeOf(original))
          }

          const descriptor = Object.getOwnPropertyDescriptor(proto, 'userAgentData')
          if (descriptor?.get) {
            utils.replaceGetterWithProxy(
              proto,
              'userAgentData',
              utils.makeHandler().getterValue(replacement)
            )
          } else {
            utils.replaceProperty(proto, 'userAgentData', {
              get() {
                return replacement
              }
            })
          }
          utils.patchToStringNested(replacement)
        },
        {
          languages,
          userAgentData: {
            ...payload.userAgentData,
            fullVersionList: defaultProfileFullVersionList
          }
        }
      )

      if (!isChromiumBrowser(browser, context) || context.pages().length === 0) {
        return
      }
    },
    async onPageCreated(page, context, browser, evasionOptions) {
      if (!isChromiumBrowser(browser, context)) {
        return
      }

      await applyUserAgentOverrideToPage(
        page,
        browser,
        evasionOptions as Record<string, unknown>
      )
    }
  },
  'webgl.vendor': {
    async onContextCreated(context, _browser, evasionOptions) {
      await addInitScriptWithUtils(
        context,
        (utils, payload) => {
          const getParameterProxyHandler = {
            apply(
              target: WebGLRenderingContext['getParameter'],
              ctx: any,
              args: any[]
            ) {
              const param = (args || [])[0]
              const result = utils.cache.Reflect.apply(target, ctx, args)
              if (param === 37445) {
                return payload.vendor || 'Intel Inc.'
              }
              if (param === 37446) {
                return payload.renderer || 'Intel Iris OpenGL Engine'
              }
              return result
            }
          }

          const addProxy = (
            obj: WebGLRenderingContext | WebGL2RenderingContext,
            propName: 'getParameter'
          ) => {
            utils.replaceWithProxy(obj, propName, getParameterProxyHandler)
          }

          addProxy(WebGLRenderingContext.prototype, 'getParameter')
          addProxy(WebGL2RenderingContext.prototype, 'getParameter')
        },
        evasionOptions
      )
    }
  },
  'window.outerdimensions': {
    defaults: {
      width: 1366,
      height: 768
    },
    beforeLaunch(options, evasionOptions) {
      if (options.headless === false) {
        return
      }

      const width = normalizePositiveInteger(evasionOptions.width, 1366)
      const height = normalizePositiveInteger(evasionOptions.height, 768)
      const args = [...(options.args ?? [])]

      if (args.some(arg => arg.startsWith('--window-size='))) {
        return
      }

      return {
        ...options,
        args: [...args, `--window-size=${width},${height}`]
      }
    },
    beforeContext(options, _browser, evasionOptions) {
      if (options.viewport !== undefined) {
        return
      }

      const width = normalizePositiveInteger(evasionOptions.width, 1366)
      const height = normalizePositiveInteger(evasionOptions.height, 768)

      return {
        ...options,
        viewport: null,
        screen: options.screen ?? {
          width,
          height
        }
      }
    },
    async onContextCreated(context) {
      await context.addInitScript(() => {
        try {
          if (window.outerWidth && window.outerHeight) {
            return
          }
          const windowFrame = 85
          window.outerWidth = window.innerWidth
          window.outerHeight = window.innerHeight + windowFrame
        } catch {
          // ignore
        }
      })
    }
  }
}

class ModernStealthPlugin implements StealthPlugin {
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

    await installWorkerStealthInfrastructure(
      context,
      browser,
      this.buildWorkerPayload(browser)
    )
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

    await installWorkerStealthBindingsOnPage(page, {
      pagePayload: this.buildWorkerPayload(browser),
      payload: getWorkerPayloadForKind(
        this.buildWorkerPayload(browser),
        'worker'
      ),
      workerPayload: getWorkerPayloadForKind(
        this.buildWorkerPayload(browser),
        'worker'
      ),
      sharedWorkerPayload: getWorkerPayloadForKind(
        this.buildWorkerPayload(browser),
        'shared-worker'
      ),
      serviceWorkerPayload: getWorkerPayloadForKind(
        this.buildWorkerPayload(browser),
        'service-worker'
      ),
      applyWorkerStealthSource: applyWorkerStealthSource.toString(),
      serviceWorkerRouteBinding: STEALTH_SERVICE_WORKER_BINDING,
      wrapperParam: STEALTH_WRAPPER_PARAM,
      wrapperKindParam: STEALTH_WRAPPER_KIND_PARAM,
      wrapperModuleParam: STEALTH_WRAPPER_MODULE_PARAM,
      wrapperSourceParam: STEALTH_WRAPPER_SOURCE_PARAM
    })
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
      this.resolveOptions('user-agent-override').locale ?? 'en-US,en'
    )

    return buildWorkerStealthPayload({
      browser,
      languages: Array.isArray(explicitLanguages)
        ? explicitLanguages.map(value => String(value))
        : resolveLanguagesFromLocale(locale).slice(0, 1),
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
      overrideOptions: this.resolveOptions('user-agent-override')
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
              'en-US,en')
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

async function installWorkerStealthInfrastructure(
  context: BrowserContext,
  browser: Browser | null,
  payload: WorkerStealthPayload
) {
  if (!isChromiumBrowser(browser, context)) {
    return
  }

  if (!workerServiceBindingInstalled.has(context)) {
    await context.exposeBinding(
      STEALTH_SERVICE_WORKER_BINDING,
      async () => {
        await installServiceWorkerStealthRoute(context, payload)
        return true
      }
    )
    workerServiceBindingInstalled.add(context)
  }

  const initPayload: WorkerStealthInitPayload = {
    pagePayload: payload,
    payload: getWorkerPayloadForKind(payload, 'worker'),
    workerPayload: getWorkerPayloadForKind(payload, 'worker'),
    sharedWorkerPayload: getWorkerPayloadForKind(payload, 'shared-worker'),
    serviceWorkerPayload: getWorkerPayloadForKind(payload, 'service-worker'),
    applyWorkerStealthSource: applyWorkerStealthSource.toString(),
    serviceWorkerRouteBinding: STEALTH_SERVICE_WORKER_BINDING,
    wrapperParam: STEALTH_WRAPPER_PARAM,
    wrapperKindParam: STEALTH_WRAPPER_KIND_PARAM,
    wrapperModuleParam: STEALTH_WRAPPER_MODULE_PARAM,
    wrapperSourceParam: STEALTH_WRAPPER_SOURCE_PARAM
  }

  await context.addInitScript(installWorkerStealthBindings, initPayload)

  for (const page of context.pages()) {
    await installWorkerStealthBindingsOnPage(page, initPayload)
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

async function installWorkerStealthBindingsOnPage(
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

function installWorkerStealthBindings(initPayload: WorkerStealthInitPayload) {
  const {
    pagePayload,
    payload,
    workerPayload,
    sharedWorkerPayload,
    serviceWorkerPayload,
    applyWorkerStealthSource,
    serviceWorkerRouteBinding,
    wrapperParam,
    wrapperKindParam,
    wrapperModuleParam,
    wrapperSourceParam
  } = initPayload
  const globalObject = globalThis as typeof globalThis & {
    Worker?: typeof Worker
    SharedWorker?: typeof SharedWorker
    ServiceWorkerContainer?: typeof ServiceWorkerContainer
    [STEALTH_SERVICE_WORKER_BINDING]?: () => Promise<boolean>
  }

  const getPayloadForKind = (kind: string) =>
    kind === 'worker'
      ? workerPayload
      : kind === 'shared-worker'
      ? sharedWorkerPayload
      : kind === 'service-worker'
        ? serviceWorkerPayload
        : payload

  const buildWrappedWorkerBlobURL = (
    scriptURL: string | URL,
    kind: string,
    options?: { type?: string }
  ) => {
    const url = new URL(String(scriptURL), location.href)
    if (!/^https?:$/.test(url.protocol)) {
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
    return URL.createObjectURL(
      new Blob([source], { type: 'application/javascript' })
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
      const installRoute = (
        globalObject as typeof globalThis & Record<string, (() => Promise<boolean>) | undefined>
      )[serviceWorkerRouteBinding]?.bind(globalObject)
      return Promise.resolve()
        .then(() => installRoute?.())
        .catch(() => true)
        .then(() =>
          nativeRegister.call(
            this,
            wrapServiceWorkerScriptURL(scriptURL, 'service-worker', options),
            options
          )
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
      apply(_target, _thisArg, _args) {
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
    const replacement = Object.create(original ? Object.getPrototypeOf(original) : null)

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
              result[hint] = pagePayload.userAgentData.mobile ? ['Mobile'] : ['Desktop']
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
  replaceGetter(
    'appVersion',
    payload.userAgent.replace(/^Mozilla\//, '')
  )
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
    const replacement = Object.create(original ? Object.getPrototypeOf(original) : null)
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
              result[hint] = payload.userAgentData.mobile ? ['Mobile'] : ['Desktop']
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
    if (!prototype || typeof (prototype as WebGLRenderingContext).getParameter !== 'function') {
      return
    }

    const nativeGetParameter = (prototype as WebGLRenderingContext).getParameter
    Object.defineProperty(prototype, 'getParameter', {
      configurable: true,
      value: function getParameter(param: number) {
        if (param === 37445) {
          if (typeof payload.webglVendor === 'string') {
            return payload.webglVendor
          }
        }
        if (param === 37446) {
          if (typeof payload.webglRenderer === 'string') {
            return payload.webglRenderer
          }
        }
        return nativeGetParameter.call(this, param)
      }
    })
  }

  patchWebGL((globalThis as typeof globalThis & { WebGLRenderingContext?: object }).WebGLRenderingContext?.prototype)
  patchWebGL((globalThis as typeof globalThis & { WebGL2RenderingContext?: object }).WebGL2RenderingContext?.prototype)
}

function buildWorkerStealthPayload({
  browser,
  languages = ['en-US', 'en'],
  hardwareConcurrency = 4,
  deviceMemory = 8,
  vendor,
  webglVendor,
  webglRenderer,
  overrideOptions = {}
}: {
  browser: Browser | null
  languages?: string[]
  hardwareConcurrency?: number
  deviceMemory?: number
  vendor?: string
  webglVendor?: string
  webglRenderer?: string
  overrideOptions?: Record<string, unknown>
}): WorkerStealthPayload {
  const override = buildUserAgentOverride(browser, overrideOptions)
  const chromeVersion =
    override.userAgent.match(/Chrome\/([\d.]+)/)?.[1] ??
    browser?.version() ??
    '99.0.0.0'

  return {
    userAgent: override.userAgent,
    platform: override.platform,
    languages,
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
  if (
    !payload.preferLegacyServiceWorkerProfile ||
    (kind !== 'service-worker' &&
      kind !== 'shared-worker' &&
      kind !== 'worker')
  ) {
    return payload
  }

  const fullVersion = payload.userAgentData.uaFullVersion
  const majorVersion = fullVersion.split('.')[0] ?? '99'

  return {
    ...payload,
    userAgent: payload.userAgent.replace('Chrome/', 'HeadlessChrome/'),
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

function buildLegacyHeadlessFullVersionList(chromeVersion: string) {
  return [
    { brand: 'HeadlessChrome', version: chromeVersion },
    { brand: 'Chromium', version: chromeVersion },
    { brand: 'Not_A Brand', version: '24.0.0.0' }
  ]
}

function resolveLanguagesFromLocale(locale: string) {
  return locale
    .split(',')
    .map(value => value.trim())
    .filter(Boolean)
}

function formatAcceptLanguageHeader(locale: string) {
  const languages = resolveLanguagesFromLocale(locale)
  if (!languages.length) {
    return 'en-US,en;q=0.9'
  }

  return languages
    .map((language, index) =>
      index === 0 ? language : `${language};q=${Math.max(0.1, 1 - index * 0.1).toFixed(1)}`
    )
    .join(',')
}

export function stealth(options: StealthPluginOptions = {}): StealthPlugin {
  return new ModernStealthPlugin(options)
}

export function withStealth<T extends BrowserType>(
  browserType: T,
  options: StealthPluginOptions = {}
): ExtraBrowserType<T> {
  return addExtra(browserType).use(stealth(options))
}

async function addInitScriptWithUtils(
  context: BrowserContext,
  mainFunction: (...args: any[]) => unknown,
  payload?: unknown
) {
  await context.addInitScript(
    ({ utilsFns, mainFunctionSource, args }) => {
      const utils = Object.fromEntries(
        Object.entries(utilsFns).map(([key, value]) => [key, eval(value as string)])
      )
      ;(utils as any).init()
      return eval(mainFunctionSource)(utils, args)
    },
    {
      utilsFns: legacyUtils.stringifyFns(legacyUtils),
      mainFunctionSource: mainFunction.toString(),
      args: payload ?? null
    }
  )
}

async function applyUserAgentOverrideToPage(
  page: Page,
  browser: Browser | null,
  evasionOptions: Record<string, unknown>
) {
  try {
    const session = await page.context().newCDPSession(page)
    const override = buildUserAgentOverride(browser, evasionOptions)
    await session.send('Network.enable')
    await session.send('Network.setUserAgentOverride', override as any)

    let acceptedHintsInstalled = false
    page.on('framenavigated', frame => {
      if (
        acceptedHintsInstalled ||
        frame !== page.mainFrame() ||
        frame.url() === 'about:blank'
      ) {
        return
      }

      acceptedHintsInstalled = true
      void session
        .send('Network.setExtraHTTPHeaders', {
          headers: buildStealthExtraHTTPHeaders(
            override,
            String(evasionOptions.locale ?? 'en-US,en')
          )
        })
        .catch(() => {})
    })
  } catch {
    // The page may disappear between binding and the CDP roundtrip.
  }
}

function isChromiumBrowser(
  browser: Browser | null,
  context: BrowserContext
): boolean {
  return (browser ?? context.browser())?.browserType().name() === 'chromium'
}

function getPlatform(userAgent: string, extended = false) {
  if (userAgent.includes('Mac OS X')) {
    return extended ? 'Mac OS X' : 'MacIntel'
  }
  if (userAgent.includes('Android')) {
    return 'Android'
  }
  if (userAgent.includes('Linux')) {
    return 'Linux'
  }
  return extended ? 'Windows' : 'Win32'
}

function getBrands(chromeVersion: string) {
  const seed = Number.parseInt(chromeVersion.split('.')[0] ?? '99', 10)
  const order = [
    [0, 1, 2],
    [0, 2, 1],
    [1, 0, 2],
    [1, 2, 0],
    [2, 0, 1],
    [2, 1, 0]
  ][seed % 6] ?? [0, 1, 2]

  const escapedChars = [' ', ' ', ';']
  const greasedBrand = `${escapedChars[order[0]]}Not${escapedChars[order[1]]}A${escapedChars[order[2]]}Brand`
  const brands = [] as Array<{ brand: string; version: string }>
  brands[order[0]] = {
    brand: greasedBrand,
    version: '99'
  }
  brands[order[1]] = {
    brand: 'Chromium',
    version: String(seed)
  }
  brands[order[2]] = {
    brand: 'Google Chrome',
    version: String(seed)
  }
  return brands
}

function buildFullVersionList(
  brands: Array<{ brand: string; version: string }>,
  chromeVersion: string
) {
  return brands.map(brand => ({
    brand: brand.brand,
    version:
      brand.brand === 'Chromium' || brand.brand === 'Google Chrome'
        ? chromeVersion
        : brand.version
  }))
}

function getHostHardwareConcurrency() {
  return Math.max(2, os.cpus().length || 4)
}

function getHostDeviceMemory() {
  const memoryGiB = os.totalmem() / (1024 ** 3)
  if (memoryGiB <= 1) {
    return 1
  }
  if (memoryGiB <= 2) {
    return 2
  }
  if (memoryGiB <= 4) {
    return 4
  }
  if (memoryGiB <= 8) {
    return 8
  }
  if (memoryGiB <= 16) {
    return 16
  }
  return 32
}

function getPlatformVersion(userAgent: string) {
  if (userAgent.includes('Mac OS X ')) {
    return userAgent.match(/Mac OS X ([^)]+)/)?.[1] ?? ''
  }
  if (userAgent.includes('Android ')) {
    return userAgent.match(/Android ([^;]+)/)?.[1] ?? ''
  }
  if (userAgent.includes('Windows ')) {
    return userAgent.match(/Windows .*?([\d.]+);?/)?.[1] ?? ''
  }
  return ''
}

function getPlatformArch(userAgent: string) {
  return isMobile(userAgent) ? '' : 'x86'
}

function getPlatformModel(userAgent: string) {
  return isMobile(userAgent)
    ? userAgent.match(/Android.*?;\s([^)]+)/)?.[1] ?? ''
    : ''
}

function isMobile(userAgent: string) {
  return userAgent.includes('Android')
}

function buildUserAgentOverride(
  browser: Browser | null,
  evasionOptions: Record<string, unknown>
) {
  const locale = String(evasionOptions.locale ?? 'en-US,en')
  const userAgent = resolveStealthUserAgent(browser, evasionOptions)
  const chromeVersion =
    userAgent.match(/Chrome\/([\d.]+)/)?.[1] ??
    browser?.version() ??
    '99.0.0.0'

  return {
    userAgent,
    acceptLanguage: locale,
    platform: getPlatform(userAgent),
    userAgentMetadata: {
      brands: getBrands(chromeVersion),
      fullVersion: chromeVersion,
      platform: getPlatform(userAgent, true),
      platformVersion: getPlatformVersion(userAgent),
      architecture: getPlatformArch(userAgent),
      model: getPlatformModel(userAgent),
      mobile: isMobile(userAgent)
    }
  }
}

function resolveStealthUserAgent(
  browser: Browser | null,
  evasionOptions: Record<string, unknown>
) {
  if (typeof evasionOptions.userAgent === 'string' && evasionOptions.userAgent) {
    return normalizeStealthUserAgent(
      evasionOptions.userAgent,
      evasionOptions.maskLinux !== false
    )
  }

  const browserVersion = browser?.version() ?? '99.0.0.0'
  const hostPlatform = process.platform
  const platformToken =
    hostPlatform === 'darwin'
      ? 'Macintosh; Intel Mac OS X 10_15_7'
      : hostPlatform === 'win32'
        ? 'Windows NT 10.0; Win64; x64'
        : 'X11; Linux x86_64'

  return normalizeStealthUserAgent(
    `Mozilla/5.0 (${platformToken}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${browserVersion} Safari/537.36`,
    evasionOptions.maskLinux !== false
  )
}

function normalizeStealthUserAgent(userAgent: string, maskLinux: boolean) {
  let normalized = userAgent.replace('HeadlessChrome/', 'Chrome/')
  if (maskLinux && normalized.includes('Linux') && !normalized.includes('Android')) {
    normalized = normalized.replace(
      /\(([^)]+)\)/,
      '(Windows NT 10.0; Win64; x64)'
    )
  }
  return normalized
}

function formatBrandsHeader(brands: Array<{ brand: string; version: string }>) {
  return brands.map(({ brand, version }) => `"${brand}";v="${version}"`).join(', ')
}

function buildStealthBaseHTTPHeaders(
  override: ReturnType<typeof buildUserAgentOverride>,
  locale: string,
  existingHeaders: Record<string, string> = {}
) {
  return {
    ...existingHeaders,
    'sec-ch-ua':
      existingHeaders['sec-ch-ua'] ??
      formatBrandsHeader(override.userAgentMetadata.brands),
    'sec-ch-ua-mobile':
      existingHeaders['sec-ch-ua-mobile'] ??
      (override.userAgentMetadata.mobile ? '?1' : '?0'),
    'sec-ch-ua-platform':
      existingHeaders['sec-ch-ua-platform'] ??
      `"${override.userAgentMetadata.platform}"`
  }
}

function buildStealthExtraHTTPHeaders(
  override: ReturnType<typeof buildUserAgentOverride>,
  locale: string,
  existingHeaders: Record<string, string> = {}
) {
  return {
    ...buildStealthBaseHTTPHeaders(override, locale, existingHeaders),
    'sec-ch-ua-full-version':
      existingHeaders['sec-ch-ua-full-version'] ??
      `"${override.userAgentMetadata.fullVersion}"`,
    'sec-ch-ua-full-version-list':
      existingHeaders['sec-ch-ua-full-version-list'] ??
      formatBrandsHeader(
        buildFullVersionList(
          override.userAgentMetadata.brands,
          override.userAgentMetadata.fullVersion
        )
      ),
    'sec-ch-ua-arch':
      existingHeaders['sec-ch-ua-arch'] ??
      `"${override.userAgentMetadata.architecture}"`,
    'sec-ch-ua-bitness':
      existingHeaders['sec-ch-ua-bitness'] ??
      `"${isMobile(override.userAgent) ? '' : '64'}"`,
    'sec-ch-ua-model':
      existingHeaders['sec-ch-ua-model'] ??
      `"${override.userAgentMetadata.model}"`,
    'sec-ch-ua-platform-version':
      existingHeaders['sec-ch-ua-platform-version'] ??
      `"${override.userAgentMetadata.platformVersion}"`
  }
}

function normalizeHeaderRecord(
  headers: Record<string, string> | { [key: string]: string } | undefined
) {
  if (!headers) {
    return {}
  }

  return Object.fromEntries(
    Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value])
  )
}

function normalizePositiveInteger(value: unknown, fallback: number) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.floor(value)
  }

  return fallback
}
