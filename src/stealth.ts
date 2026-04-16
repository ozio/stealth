import type {
  BrowserType,
} from 'playwright'

import { addExtra } from './add-extra.js'
import type { StealthBrowserType } from './types.js'
import type {
  StealthEvasionName,
  StealthEvasionOptions,
  StealthPlugin as StealthPluginInstance,
  StealthPluginOptions
} from './stealth/config.js'
import { createStealthController } from './stealth/plugin-controller.js'

export type {
  StealthEvasionName,
  StealthEvasionOptions,
  StealthPlugin as StealthPluginInstance,
  StealthPluginOptions
} from './stealth/config.js'

export function StealthPlugin(
  options: StealthPluginOptions = {}
): StealthPluginInstance & {
  _isPuppeteerExtraPlugin: true
  noPuppeteerShim: true
} {
  const controller = createStealthController(options)

  return {
    _isPuppeteerExtraPlugin: true,
    noPuppeteerShim: true,
    name: controller.name,
    availableEvasions: controller.availableEvasions,
    enabledEvasions: controller.enabledEvasions,
    beforeLaunch: controller.beforeLaunch.bind(controller),
    beforeConnect: controller.beforeConnect.bind(controller),
    beforeContext: controller.beforeContext.bind(controller),
    onContextCreated: async context => {
      await controller.onContextCreated(context, context.browser())
    },
    onPageCreated: async page => {
      const context = page.context()
      await controller.onPageCreated(page, context, context.browser())
    },
    onBrowser: async browser => {
      for (const context of browser.contexts()) {
        await controller.onContextCreated(context, browser)
        for (const page of context.pages()) {
          await controller.onPageCreated(page, context, browser)
        }
      }
    }
  }
}

export function stealth<T extends BrowserType>(
  browserType: T,
  options: StealthPluginOptions = {}
): StealthBrowserType<T> {
  return addExtra(browserType).use(createStealthController(options))
}
