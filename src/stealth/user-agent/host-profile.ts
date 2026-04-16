import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import type {
  ChromiumPreferencesCandidate,
  HostChromiumProfile
} from './types.js'

const DEFAULT_HOST_CHROMIUM_PROFILE = resolveHostChromiumProfile()
const DEFAULT_STEALTH_LOCALE =
  DEFAULT_HOST_CHROMIUM_PROFILE?.acceptLanguages ?? 'en-US,en'
const DEFAULT_STEALTH_CHROME_FULL_VERSION =
  DEFAULT_HOST_CHROMIUM_PROFILE?.fullVersion
const DEFAULT_STEALTH_BRAND_PROFILE =
  DEFAULT_HOST_CHROMIUM_PROFILE?.brandProfile ?? 'chrome'
const DEFAULT_MAC_PLATFORM_VERSION = resolveHostMacPlatformVersion()

export function getDefaultStealthLocale() {
  return DEFAULT_STEALTH_LOCALE
}

export function getDefaultStealthBrandProfile() {
  return DEFAULT_STEALTH_BRAND_PROFILE
}

export function getDefaultStealthChromeFullVersion() {
  return DEFAULT_STEALTH_CHROME_FULL_VERSION
}

export function getDefaultMacPlatformVersion() {
  return DEFAULT_MAC_PLATFORM_VERSION
}

function resolveHostChromiumProfile(): HostChromiumProfile | null {
  let bestMatch: { score: number; profile: HostChromiumProfile } | null = null

  for (const candidate of getChromiumPreferencesCandidates()) {
    try {
      if (!fs.existsSync(candidate.preferencesPath)) {
        continue
      }

      const preferences = JSON.parse(
        fs.readFileSync(candidate.preferencesPath, 'utf8')
      ) as {
        intl?: { accept_languages?: unknown }
        extensions?: { last_chrome_version?: unknown }
      }
      const acceptLanguages = normalizeLocaleList(
        preferences.intl?.accept_languages
      )
      const fullVersion = normalizeChromeVersion(
        preferences.extensions?.last_chrome_version
      )

      if (!acceptLanguages && !fullVersion) {
        continue
      }

      const profile: HostChromiumProfile = {
        acceptLanguages,
        fullVersion,
        brandProfile:
          candidate.browserFamily === 'arc' || candidate.browserFamily === 'chromium'
            ? 'chromium'
            : 'chrome'
      }
      const score =
        (acceptLanguages ? 100 : 0) +
        (fullVersion ? 20 : 0) +
        (candidate.browserFamily === 'arc' ? 10 : 0) +
        (acceptLanguages ? splitLocaleList(acceptLanguages).length : 0)

      if (!bestMatch || score > bestMatch.score) {
        bestMatch = {
          score,
          profile
        }
      }
    } catch {
      // ignore unreadable or malformed profiles and keep scanning
    }
  }

  return bestMatch?.profile ?? null
}

function normalizeChromeVersion(value: unknown) {
  return typeof value === 'string' && /^\d+\.\d+\.\d+\.\d+$/.test(value)
    ? value
    : null
}

function normalizeLocaleList(value: unknown) {
  if (typeof value !== 'string') {
    return null
  }

  const languages = splitLocaleList(value)
  return languages.length ? languages.join(',') : null
}

function splitLocaleList(locale: string) {
  return locale
    .split(',')
    .map(value => value.trim())
    .filter(Boolean)
}

function getChromiumPreferencesCandidates(): ChromiumPreferencesCandidate[] {
  const homeDirectory = os.homedir()

  if (process.platform === 'darwin') {
    return [
      {
        browserFamily: 'arc',
        preferencesPath: path.join(
          homeDirectory,
          'Library/Application Support/Arc/User Data/Profile 1/Preferences'
        )
      },
      {
        browserFamily: 'arc',
        preferencesPath: path.join(
          homeDirectory,
          'Library/Application Support/Arc/User Data/Default/Preferences'
        )
      },
      {
        browserFamily: 'chrome',
        preferencesPath: path.join(
          homeDirectory,
          'Library/Application Support/Google/Chrome/Default/Preferences'
        )
      },
      {
        browserFamily: 'chrome',
        preferencesPath: path.join(
          homeDirectory,
          'Library/Application Support/Google/Chrome Canary/Default/Preferences'
        )
      },
      {
        browserFamily: 'chromium',
        preferencesPath: path.join(
          homeDirectory,
          'Library/Application Support/Chromium/Default/Preferences'
        )
      },
      {
        browserFamily: 'chrome',
        preferencesPath: path.join(
          homeDirectory,
          'Library/Application Support/BraveSoftware/Brave-Browser/Default/Preferences'
        )
      }
    ]
  }

  return []
}

function resolveHostMacPlatformVersion() {
  if (process.platform !== 'darwin') {
    return null
  }

  try {
    return execFileSync('sw_vers', ['-productVersion'], {
      encoding: 'utf8'
    }).trim()
  } catch {
    return null
  }
}
