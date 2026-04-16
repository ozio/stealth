import type { EvasionHandler } from '../config.js'
import {
  addInitScriptWithUtils,
  applyUserAgentOverrideToPage
} from '../runtime.js'
import {
  buildFullVersionList,
  buildStealthBaseHTTPHeaders,
  buildUserAgentOverride,
  getDefaultStealthLocale,
  isChromiumBrowser,
  isMobile,
  normalizeHeaderRecord,
  resolveLanguagesFromLocale
} from '../user-agent.js'
import { buildWorkerStealthPayload } from '../workers.js'

import legacyUtilsModule from '../browser/_utils/index.cjs'
import generateFunctionMocksModule from '../browser/navigator.plugins/functionMocks.cjs'
import generateMagicArrayModule from '../browser/navigator.plugins/magicArray.cjs'
import generateMimeTypeArrayModule from '../browser/navigator.plugins/mimeTypes.cjs'
import generatePluginArrayModule from '../browser/navigator.plugins/plugins.cjs'
import navigatorPluginsData from '../browser/navigator.plugins/data.json' with { type: 'json' }

const legacyUtils = legacyUtilsModule as any
const generateFunctionMocks = (generateFunctionMocksModule as any)
  .generateFunctionMocks
const generateMagicArray = (generateMagicArrayModule as any).generateMagicArray
const generateMimeTypeArray = (generateMimeTypeArrayModule as any)
  .generateMimeTypeArray
const generatePluginArray = (generatePluginArrayModule as any)
  .generatePluginArray

const navigatorPluginsFns = legacyUtils.stringifyFns({
  generateMimeTypeArray,
  generatePluginArray,
  generateMagicArray,
  generateFunctionMocks
})

type NavigatorEvasionName =
  | 'navigator.deviceMemory'
  | 'navigator.hardwareConcurrency'
  | 'navigator.languages'
  | 'navigator.permissions'
  | 'navigator.plugins'
  | 'navigator.vendor'
  | 'navigator.webdriver'
  | 'speech.voices'
  | 'user-agent-override'

export const navigatorEvasionHandlers = {
  'navigator.deviceMemory': {
    defaults: {
      deviceMemory: 8
    },
    async onContextCreated(context, _browser, evasionOptions) {
      await addInitScriptWithUtils(
        context,
        legacyUtils,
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
        legacyUtils,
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
        legacyUtils,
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
      await addInitScriptWithUtils(context, legacyUtils, utils => {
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
                param &&
                typeof param === 'object' &&
                'name' in param &&
                param.name === 'notifications'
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
        legacyUtils,
        (utils, payload) => {
          const proto = Object.getPrototypeOf(navigator)
          const patchNavigator = (
            name: 'mimeTypes' | 'plugins' | 'pdfViewerEnabled',
            value: unknown
          ) => {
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

          patchNavigator('pdfViewerEnabled', true)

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
        legacyUtils,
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
      await addInitScriptWithUtils(context, legacyUtils, utils => {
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
  'user-agent-override': {
    defaults: {
      userAgent: null,
      locale: getDefaultStealthLocale(),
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
        locale:
          options.locale ??
          String(evasionOptions.locale ?? getDefaultStealthLocale()).split(',')[0],
        userAgent: options.userAgent ?? override.userAgent,
        extraHTTPHeaders: buildStealthBaseHTTPHeaders(
          override,
          String(evasionOptions.locale ?? getDefaultStealthLocale()),
          existingHeaders
        )
      }
    },
    async onContextCreated(context, browser, evasionOptions) {
      const languages = Array.isArray(evasionOptions.languages)
        ? evasionOptions.languages.map(value => String(value))
        : resolveLanguagesFromLocale(
            String(evasionOptions.locale ?? getDefaultStealthLocale())
          )
      const payload = buildWorkerStealthPayload({
        browser,
        languages,
        buildUserAgentOverride,
        buildFullVersionList,
        isMobile
      })

      await addInitScriptWithUtils(
        context,
        legacyUtils,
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

          const installFunctionProperty = (
            owner: object,
            name: string,
            value: (...args: any[]) => unknown
          ) => {
            utils.replaceProperty(owner, name, {
              configurable: true,
              writable: true,
              value
            })
            utils.patchToString(value)
          }

          const share = async function share() {}
          const canShare = function canShare() {
            return true
          }
          installFunctionProperty(proto, 'share', share)
          installFunctionProperty(proto, 'canShare', canShare)

          const connection = (navigator as Navigator & {
            connection?: object
          }).connection
          const connectionProto = connection
            ? Object.getPrototypeOf(connection)
            : null
          if (connection && connectionProto) {
            const downlinkDescriptor = Object.getOwnPropertyDescriptor(
              connectionProto,
              'downlinkMax'
            )
            if (downlinkDescriptor?.get) {
              utils.replaceGetterWithProxy(
                connectionProto,
                'downlinkMax',
                utils.makeHandler().getterValue(10)
              )
            } else {
              utils.replaceProperty(connectionProto, 'downlinkMax', {
                configurable: true,
                get() {
                  return 10
                }
              })
            }
          }

          const globalScope = globalThis as typeof globalThis & {
            ContentIndex?: unknown
          }

          if (
            typeof ServiceWorkerRegistration !== 'undefined' &&
            !('ContentIndex' in globalScope)
          ) {
            class ContentIndex {
              async add() {}
              async delete() {}
              async getAll() {
                return []
              }
            }

            utils.replaceProperty(globalScope, 'ContentIndex', {
              configurable: true,
              writable: true,
              value: ContentIndex
            })

            const swProto = ServiceWorkerRegistration.prototype as unknown as Record<
              string,
              unknown
            >
            const indexDescriptor = Object.getOwnPropertyDescriptor(swProto, 'index')
            if (indexDescriptor?.get) {
              utils.replaceGetterWithProxy(
                swProto,
                'index',
                utils.makeHandler().getterValue(new ContentIndex())
              )
            } else {
              utils.replaceProperty(swProto, 'index', {
                configurable: true,
                get() {
                  return new ContentIndex()
                }
              })
            }
          }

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
          userAgentData: payload.userAgentData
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
  }
} satisfies Record<NavigatorEvasionName, EvasionHandler>
