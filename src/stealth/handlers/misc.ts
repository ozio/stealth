import type { EvasionHandler } from '../config.js'
import { DEFAULT_ARGS_TO_IGNORE } from '../config.js'
import { addInitScriptWithUtils } from '../runtime.js'
import { normalizePositiveInteger } from '../user-agent.js'

import legacyUtilsModule from '../browser/_utils/index.cjs'

const legacyUtils = legacyUtilsModule as any

type MiscEvasionName =
  | 'console.table'
  | 'defaultArgs'
  | 'iframe.contentWindow'
  | 'media.codecs'
  | 'sourceurl'
  | 'webgl.vendor'
  | 'window.outerdimensions'

export const miscEvasionHandlers: Record<MiscEvasionName, EvasionHandler> = {
  'console.table': {
    async onContextCreated(context) {
      await addInitScriptWithUtils(context, legacyUtils, utils => {
        try {
          if (typeof console.table !== 'function') {
            return
          }

          utils.replaceWithProxy(console, 'table', {
            apply() {
              return undefined
            }
          })
        } catch {
          // ignore
        }
      })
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
      await addInitScriptWithUtils(context, legacyUtils, utils => {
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
      await addInitScriptWithUtils(context, legacyUtils, utils => {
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
  sourceurl: {
    async onContextCreated(context) {
      await addInitScriptWithUtils(context, legacyUtils, utils => {
        const formatStack = (error: Error, frames: any[]) => {
          const header = `${error.name}: ${error.message}`
          const stackLines = frames
            .map(frame => sanitizeFrame(String(frame)))
            .filter(Boolean)
            .map(line => `    at ${line}`)

          return [header, ...stackLines].join('\n')
        }

        const sanitizeFrame = (frame: string) => {
          if (
            frame.includes('UtilityScript.evaluate') ||
            frame.includes('UtilityScript.<anonymous>') ||
            frame.includes('__playwright_evaluation_script__') ||
            frame.includes('__puppeteer_evaluation_script__')
          ) {
            return ''
          }

          if (frame.includes('eval at evaluate')) {
            const location =
              frame.match(/<anonymous>:\d+:\d+/)?.[0] ??
              frame.match(/:\d+:\d+/)?.[0]
            return location ? `eval (${location})` : 'eval'
          }

          return frame
        }

        const currentPrepareStackTrace =
          typeof Error.prepareStackTrace === 'function'
            ? Error.prepareStackTrace
            : null

        const prepareStackTrace = function prepareStackTrace(
          error: Error,
          frames: any[]
        ) {
          const formatted =
            typeof currentPrepareStackTrace === 'function'
              ? currentPrepareStackTrace(error, frames)
              : formatStack(error, frames)

          const stack = String(formatted ?? '')
            .split('\n')
            .map(line => {
              if (line.includes('UtilityScript.evaluate')) {
                return ''
              }
              if (line.includes('UtilityScript.<anonymous>')) {
                return ''
              }
              if (line.includes('__playwright_evaluation_script__')) {
                return ''
              }
              if (line.includes('__puppeteer_evaluation_script__')) {
                return ''
              }
              if (line.includes('eval at evaluate')) {
                const location =
                  line.match(/<anonymous>:\d+:\d+/)?.[0] ??
                  line.match(/:\d+:\d+/)?.[0]
                return location ? `    at eval (${location})` : '    at eval'
              }
              return line
            })
            .filter(Boolean)
            .join('\n')

          return stack
        }

        utils.replaceProperty(Error, 'prepareStackTrace', {
          configurable: true,
          value: prepareStackTrace
        })
        utils.patchToString(prepareStackTrace)
      })
    }
  },
  'webgl.vendor': {
    async onContextCreated(context, _browser, evasionOptions) {
      await addInitScriptWithUtils(
        context,
        legacyUtils,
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
    async onContextCreated(context, _browser, evasionOptions) {
      const width = normalizePositiveInteger(evasionOptions.width, 1366)
      const height = normalizePositiveInteger(evasionOptions.height, 768)
      await context.addInitScript(({ width: screenWidth, height: screenHeight }) => {
        try {
          const windowFrame = 85
          try {
            const originalGetComputedStyle = window.getComputedStyle.bind(window)
            const wrapComputedStyle = (
              style: CSSStyleDeclaration,
              element: Element
            ) => {
              const inlineBackgroundColor =
                element instanceof HTMLElement
                  ? element.style.backgroundColor.trim().toLowerCase()
                  : ''
              const shouldNormalizeActiveText =
                inlineBackgroundColor === 'activetext' &&
                style.backgroundColor === 'rgb(255, 0, 0)'

              if (!shouldNormalizeActiveText) {
                return style
              }

              const normalizedBackgroundColor =
                style.color && style.color !== 'rgb(255, 0, 0)'
                  ? style.color
                  : 'rgb(0, 0, 0)'

              return new Proxy(style, {
                get(target, prop, receiver) {
                  if (prop === 'backgroundColor') {
                    return normalizedBackgroundColor
                  }

                  if (prop === 'getPropertyValue') {
                    return new Proxy(target.getPropertyValue.bind(target), {
                      apply(fn, thisArg, args) {
                        const propertyName = String(args[0] ?? '').toLowerCase()
                        if (propertyName === 'background-color') {
                          return normalizedBackgroundColor
                        }
                        return Reflect.apply(fn, thisArg, args)
                      }
                    })
                  }

                  return Reflect.get(target, prop, receiver)
                }
              })
            }

            Object.defineProperty(window, 'getComputedStyle', {
              configurable: true,
              value: new Proxy(originalGetComputedStyle, {
                apply(target, thisArg, args) {
                  const style = Reflect.apply(target, thisArg, args)
                  const element = args[0]
                  if (!(element instanceof Element)) {
                    return style
                  }
                  return wrapComputedStyle(style, element)
                }
              })
            })
          } catch {
            // ignore
          }

          try {
            const originalMatchMedia = window.matchMedia.bind(window)
            const wrapMediaQueryList = (
              result: MediaQueryList,
              matches: boolean
            ) =>
              new Proxy(result, {
                get(target, prop, receiver) {
                  if (prop === 'matches') {
                    return matches
                  }
                  return Reflect.get(target, prop, receiver)
                }
              })

            Object.defineProperty(window, 'matchMedia', {
              configurable: true,
              value: new Proxy(originalMatchMedia, {
                apply(target, thisArg, args) {
                  const query = String(args[0] ?? '')
                  const result = Reflect.apply(target, thisArg, args)
                  if (query === '(prefers-color-scheme: light)') {
                    return wrapMediaQueryList(result, false)
                  }
                  if (query === '(prefers-color-scheme: no-preference)') {
                    return wrapMediaQueryList(result, true)
                  }
                  return result
                }
              })
            })
          } catch {
            // ignore
          }

          if (window.outerWidth && window.outerHeight) {
            const screenProto = Object.getPrototypeOf(screen)
            const vvProto =
              'visualViewport' in window && window.visualViewport
                ? Object.getPrototypeOf(window.visualViewport)
                : null
            const taskbarHeight = Math.max(24, Math.round(screenHeight * 0.03))
            const patchScreen = (name: string, value: number) => {
              try {
                Object.defineProperty(screenProto, name, {
                  configurable: true,
                  get() {
                    return value
                  }
                })
              } catch {
                // ignore
              }
            }

            try {
              Object.defineProperty(window, 'outerHeight', {
                configurable: true,
                get() {
                  return window.innerHeight + windowFrame
                }
              })
            } catch {
              // ignore
            }

            patchScreen('availWidth', screenWidth)
            patchScreen('availHeight', Math.max(screenHeight - taskbarHeight, 0))
            patchScreen('availLeft', 0)
            patchScreen('availTop', 0)

            if (vvProto) {
              try {
                Object.defineProperty(vvProto, 'height', {
                  configurable: true,
                  get() {
                    return Math.max(screenHeight - taskbarHeight, 0)
                  }
                })
              } catch {
                // ignore
              }
            }
            return
          }

          window.outerWidth = window.innerWidth
          window.outerHeight = window.innerHeight + windowFrame
        } catch {
          // ignore
        }
      }, {
        width,
        height
      })
    }
  }
}
