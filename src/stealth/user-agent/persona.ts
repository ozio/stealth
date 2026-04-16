import type { Browser } from 'playwright'

import {
  getDefaultMacPlatformVersion,
  getDefaultStealthBrandProfile,
  getDefaultStealthChromeFullVersion,
  getDefaultStealthLocale
} from './host-profile.js'
import type {
  StealthPersonaProfile,
  UserAgentBrand,
  UserAgentOverride
} from './types.js'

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

export function getDefaultStealthPersonaProfile() {
  return resolveStealthPersonaProfile(null, {})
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
        : brand.brand === 'Not.A/Brand' && !brand.version.includes('.')
          ? `${brand.version}.0.0.0`
        : brand.version
  }))
}

export function isMobile(userAgent: string) {
  return userAgent.includes('Android')
}

export function buildUserAgentOverride(
  browser: Browser | null,
  evasionOptions: Record<string, unknown>
): UserAgentOverride {
  const locale = String(evasionOptions.locale ?? getDefaultStealthLocale())
  const userAgent = resolveStealthUserAgent(browser, evasionOptions)
  const chromeVersion = resolveStealthChromeFullVersion(browser, evasionOptions)
  const hasExplicitUserAgent =
    typeof evasionOptions.userAgent === 'string' && evasionOptions.userAgent.length > 0
  const personaProfile = resolveStealthPersonaProfile(
    browser,
    evasionOptions,
    userAgent
  )

  return {
    userAgent,
    acceptLanguage: locale,
    platform: getPlatform(userAgent),
    userAgentMetadata: {
      brands: getBrands(chromeVersion, hasExplicitUserAgent ? 'chrome' : undefined),
      fullVersion: chromeVersion,
      platform: getPlatform(userAgent, true),
      platformVersion: getPlatformVersion(userAgent),
      architecture: getPlatformArch(userAgent),
      model: getPlatformModel(userAgent),
      mobile: isMobile(userAgent)
    },
    personaProfile
  }
}

export function resolveStealthPersonaProfile(
  browser: Browser | null,
  evasionOptions: Record<string, unknown>,
  resolvedUserAgent = resolveStealthUserAgent(browser, evasionOptions)
): StealthPersonaProfile {
  const hasExplicitUserAgent =
    typeof evasionOptions.userAgent === 'string' && evasionOptions.userAgent.length > 0
  const brandProfile = hasExplicitUserAgent
    ? 'chrome'
    : getDefaultStealthBrandProfile()

  if (!resolvedUserAgent.includes('Chrome/')) {
    return {
      id: 'custom-user-agent',
      family: 'custom',
      browserFamily: 'custom',
      displayName: 'Custom user-agent'
    }
  }

  if (isMobile(resolvedUserAgent)) {
    return {
      id: 'mobile-chrome-android',
      family: 'mobile',
      browserFamily: 'chrome',
      displayName: 'Mobile Chrome Android'
    }
  }

  if (brandProfile === 'chromium') {
    return {
      id: 'desktop-chromium',
      family: 'desktop',
      browserFamily: 'chromium',
      displayName: 'Desktop Chromium'
    }
  }

  return {
    id: 'desktop-chrome',
    family: 'desktop',
    browserFamily: 'chrome',
    displayName: 'Desktop Chrome'
  }
}

function getPlatform(userAgent: string, extended = false) {
  if (userAgent.includes('Mac OS X')) {
    return extended ? 'macOS' : 'MacIntel'
  }
  if (userAgent.includes('Android')) {
    return 'Android'
  }
  if (userAgent.includes('Linux')) {
    return 'Linux'
  }
  return extended ? 'Windows' : 'Win32'
}

function getBrands(
  chromeVersion: string,
  brandProfile: 'chrome' | 'chromium' = getDefaultStealthBrandProfile()
): UserAgentBrand[] {
  const seed = Number.parseInt(chromeVersion.split('.')[0] ?? '99', 10)
  if (brandProfile === 'chromium') {
    return [
      {
        brand: 'Chromium',
        version: String(seed)
      },
      {
        brand: 'Not.A/Brand',
        version: '8'
      }
    ]
  }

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
    return (
      getDefaultMacPlatformVersion() ??
      userAgent.match(/Mac OS X ([^)]+)/)?.[1]?.replaceAll('_', '.') ??
      ''
    )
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
  if (isMobile(userAgent)) {
    return ''
  }

  if (userAgent.includes('Mac OS X')) {
    return process.arch === 'arm64' ? 'arm' : 'x86'
  }

  return 'x86'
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

  const browserVersion = getStealthUserAgentVersionToken(browser, evasionOptions)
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

function resolveStealthChromeFullVersion(
  browser: Browser | null,
  evasionOptions: Record<string, unknown>
) {
  if (typeof evasionOptions.userAgent === 'string' && evasionOptions.userAgent) {
    return (
      evasionOptions.userAgent.match(/Chrome\/([\d.]+)/)?.[1] ??
      browser?.version() ??
      getDefaultStealthChromeFullVersion() ??
      '99.0.0.0'
    )
  }

  return getDefaultStealthChromeFullVersion() ?? browser?.version() ?? '99.0.0.0'
}

function getStealthUserAgentVersionToken(
  browser: Browser | null,
  evasionOptions: Record<string, unknown>
) {
  const fullVersion = resolveStealthChromeFullVersion(browser, evasionOptions)
  const majorVersion = fullVersion.split('.')[0] ?? '99'
  return `${majorVersion}.0.0.0`
}
