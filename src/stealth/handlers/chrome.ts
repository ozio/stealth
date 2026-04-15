import type { EvasionHandler } from '../config.js'
import { addInitScriptWithUtils } from '../runtime.js'

import legacyUtilsModule from '../browser/_utils/index.cjs'
import chromeRuntimeStaticData from '../browser/chrome.runtime/staticData.json' with { type: 'json' }

const legacyUtils = legacyUtilsModule as any

type ChromeEvasionName =
  | 'chrome.app'
  | 'chrome.csi'
  | 'chrome.loadTimes'
  | 'chrome.runtime'

export const chromeEvasionHandlers = {
  'chrome.app': {
    async onContextCreated(context) {
      await addInitScriptWithUtils(context, legacyUtils, utils => {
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
      await addInitScriptWithUtils(context, legacyUtils, utils => {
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
      await addInitScriptWithUtils(context, legacyUtils, utils => {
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
        legacyUtils,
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
  }
} satisfies Record<ChromeEvasionName, EvasionHandler>
