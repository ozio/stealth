import os from 'node:os'

import type { Browser, BrowserContext } from 'playwright'

export type UserAgentBrand = {
  brand: string
  version: string
}

export type UserAgentMetadata = {
  brands: UserAgentBrand[]
  fullVersion: string
  platform: string
  platformVersion: string
  architecture: string
  model: string
  mobile: boolean
}

export type UserAgentOverride = {
  userAgent: string
  acceptLanguage: string
  platform: string
  userAgentMetadata: UserAgentMetadata
}

export function buildLegacyHeadlessFullVersionList(chromeVersion: string) {
  return [
    { brand: 'HeadlessChrome', version: chromeVersion },
    { brand: 'Chromium', version: chromeVersion },
    { brand: 'Not_A Brand', version: '24.0.0.0' }
  ]
}

export function resolveLanguagesFromLocale(locale: string) {
  return locale
    .split(',')
    .map(value => value.trim())
    .filter(Boolean)
}

export function formatAcceptLanguageHeader(locale: string) {
  const languages = resolveLanguagesFromLocale(locale)
  if (!languages.length) {
    return 'en-US,en;q=0.9'
  }

  return languages
    .map((language, index) =>
      index === 0
        ? language
        : `${language};q=${Math.max(0.1, 1 - index * 0.1).toFixed(1)}`
    )
    .join(',')
}

export function isChromiumBrowser(
  browser: Browser | null,
  context: BrowserContext
): boolean {
  return (browser ?? context.browser())?.browserType().name() === 'chromium'
}

export function buildFullVersionList(
  brands: UserAgentBrand[],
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

export function isMobile(userAgent: string) {
  return userAgent.includes('Android')
}

export function buildUserAgentOverride(
  browser: Browser | null,
  evasionOptions: Record<string, unknown>
): UserAgentOverride {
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

export function buildStealthBaseHTTPHeaders(
  override: UserAgentOverride,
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

export function buildStealthExtraHTTPHeaders(
  override: UserAgentOverride,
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

export function normalizeHeaderRecord(
  headers: Record<string, string> | { [key: string]: string } | undefined
) {
  if (!headers) {
    return {}
  }

  return Object.fromEntries(
    Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value])
  )
}

export function normalizePositiveInteger(value: unknown, fallback: number) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.floor(value)
  }

  return fallback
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

function getBrands(chromeVersion: string): UserAgentBrand[] {
  const seed = Number.parseInt(chromeVersion.split('.')[0] ?? '99', 10)
  const order =
    [
      [0, 1, 2],
      [0, 2, 1],
      [1, 0, 2],
      [1, 2, 0],
      [2, 0, 1],
      [2, 1, 0]
    ][seed % 6] ?? [0, 1, 2]

  const escapedChars = [' ', ' ', ';']
  const greasedBrand = `${escapedChars[order[0]]}Not${escapedChars[order[1]]}A${escapedChars[order[2]]}Brand`
  const brands = [] as UserAgentBrand[]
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

function formatBrandsHeader(brands: UserAgentBrand[]) {
  return brands.map(({ brand, version }) => `"${brand}";v="${version}"`).join(', ')
}
