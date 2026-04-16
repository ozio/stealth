import type { EvasionHandler, StealthEvasionName } from './config.js'
import { chromeEvasionHandlers } from './handlers/chrome.js'
import { miscEvasionHandlers } from './handlers/misc.js'
import { navigatorEvasionHandlers } from './handlers/navigator.js'

export const evasionHandlers: Record<StealthEvasionName, EvasionHandler> = {
  ...chromeEvasionHandlers,
  ...miscEvasionHandlers,
  ...navigatorEvasionHandlers
}
