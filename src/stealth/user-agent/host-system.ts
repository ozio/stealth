import os from 'node:os'

import type { Browser, BrowserContext } from 'playwright'

export function isChromiumBrowser(
  browser: Browser | null,
  context: BrowserContext
): boolean {
  return (browser ?? context.browser())?.browserType().name() === 'chromium'
}

export function getHostHardwareConcurrency() {
  return Math.max(2, os.cpus().length || 4)
}

export function getHostDeviceMemory() {
  const memoryGiB = os.totalmem() / 1024 ** 3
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
