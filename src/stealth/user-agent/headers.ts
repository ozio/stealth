import {
  buildFullVersionList,
  isMobile,
  resolveLanguagesFromLocale
} from './persona.js'
import { getDefaultStealthLocale } from './host-profile.js'
import type { UserAgentOverride } from './types.js'

export function formatAcceptLanguageHeader(locale: string) {
  const languages = resolveLanguagesFromLocale(locale)
  if (!languages.length) {
    return formatAcceptLanguageHeader(getDefaultStealthLocale())
  }

  return languages
    .map((language, index) =>
      index === 0
        ? language
        : `${language};q=${Math.max(0.1, 1 - index * 0.1).toFixed(1)}`
    )
    .join(',')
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

function formatBrandsHeader(
  brands: Array<{ brand: string; version: string }>
) {
  return brands.map(({ brand, version }) => `"${brand}";v="${version}"`).join(', ')
}
