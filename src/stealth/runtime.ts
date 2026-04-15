import type { Browser, BrowserContext, Page } from 'playwright'

import {
  buildStealthExtraHTTPHeaders,
  buildUserAgentOverride
} from './user-agent.js'

export async function addInitScriptWithUtils(
  context: BrowserContext,
  legacyUtils: { stringifyFns: (value: unknown) => Record<string, string> },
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

export async function applyUserAgentOverrideToPage(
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
