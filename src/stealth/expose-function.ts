import type { BrowserContext, Page } from 'playwright'

const exposeFunctionStealthInstalled = new WeakSet<BrowserContext>()

export async function installExposeFunctionStealthOnContext(
  context: BrowserContext
) {
  if (exposeFunctionStealthInstalled.has(context)) {
    return
  }

  const originalExposeFunction = context.exposeFunction.bind(context)

  Object.defineProperty(context, 'exposeFunction', {
    configurable: true,
    enumerable: true,
    writable: true,
    value: async (name: string, callback: Function) => {
      const disposable = await originalExposeFunction(name, callback)
      await context.addInitScript(patchExposedFunctionBinding, { name })

      await Promise.all(
        context.pages().map(page => applyExposeFunctionStealthToPage(page, name))
      )

      return disposable
    }
  })

  exposeFunctionStealthInstalled.add(context)
}

async function applyExposeFunctionStealthToPage(page: Page, name: string) {
  await page
    .waitForFunction(
      bindingName =>
        typeof (window as typeof window & Record<string, unknown>)[bindingName] ===
        'function',
      name
    )
    .catch(() => {})

  await page.evaluate(patchExposedFunctionBinding, { name }).catch(() => {})
}

function patchExposedFunctionBinding({ name }: { name: string }) {
  const patchBindingEnumerability = () => {
    try {
      const descriptor = Object.getOwnPropertyDescriptor(
        window,
        '__playwright__binding__'
      )
      if (!descriptor?.value) {
        return
      }

      Object.defineProperty(window, '__playwright__binding__', {
        configurable: true,
        enumerable: false,
        writable: true,
        value: descriptor.value
      })
    } catch {
      // ignore
    }
  }

  const patchExposedFunction = (value: unknown) => {
    if (typeof value !== 'function') {
      return value
    }

    try {
      delete (value as { __installed?: boolean }).__installed
    } catch {
      // ignore
    }

    try {
      Object.defineProperty(value, 'toString', {
        configurable: true,
        value: new Proxy(Function.prototype.toString, {
          apply(target, thisArg, args) {
            if (thisArg === value) {
              return `function ${name}() { [native code] }`
            }
            return Reflect.apply(target, thisArg, args)
          }
        })
      })
    } catch {
      // ignore
    }

    patchBindingEnumerability()
    return value
  }

  let current = patchExposedFunction(
    (window as typeof window & Record<string, unknown>)[name]
  )

  try {
    Object.defineProperty(window, name, {
      configurable: true,
      enumerable: true,
      get() {
        return current
      },
      set(value) {
        current = patchExposedFunction(value)
      }
    })
  } catch {
    // ignore
  }

  patchBindingEnumerability()
  patchExposedFunction((window as typeof window & Record<string, unknown>)[name])

  setTimeout(() => {
    patchBindingEnumerability()
    patchExposedFunction(
      (window as typeof window & Record<string, unknown>)[name]
    )
  }, 0)
}
