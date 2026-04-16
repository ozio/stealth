import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { parseCliArgs, writeJsonFile, writeTextFile } from './benchmark-harness.mjs'
import { resolveExternalStorageStatePath } from './run-external-benchmarks.mjs'

const scriptPath = fileURLToPath(import.meta.url)

function normalizeSameSite(value) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return 'Lax'
  }

  const normalized = value.trim().toLowerCase()
  if (normalized === 'strict') {
    return 'Strict'
  }
  if (normalized === 'none' || normalized === 'no_restriction') {
    return 'None'
  }
  return 'Lax'
}

function normalizeExpires(value) {
  if (value == null || value === '' || value === -1) {
    return -1
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }

  if (typeof value === 'string' && value.trim().length > 0) {
    const numeric = Number.parseFloat(value)
    if (Number.isFinite(numeric)) {
      return numeric
    }

    const parsedDate = Date.parse(value)
    if (Number.isFinite(parsedDate)) {
      return Math.floor(parsedDate / 1000)
    }
  }

  return -1
}

function normalizeCookieCandidate(candidate) {
  if (!candidate || typeof candidate !== 'object') {
    return null
  }

  const name =
    typeof candidate.name === 'string' && candidate.name.trim().length > 0
      ? candidate.name.trim()
      : null
  const value =
    typeof candidate.value === 'string'
      ? candidate.value
      : candidate.value == null
        ? null
        : String(candidate.value)

  const rawDomain =
    typeof candidate.domain === 'string' && candidate.domain.trim().length > 0
      ? candidate.domain.trim()
      : typeof candidate.host === 'string' && candidate.host.trim().length > 0
        ? candidate.host.trim()
        : null

  if (!name || value == null || !rawDomain) {
    return null
  }

  return {
    name,
    value,
    domain: rawDomain,
    path:
      typeof candidate.path === 'string' && candidate.path.trim().length > 0
        ? candidate.path.trim()
        : '/',
    expires: normalizeExpires(candidate.expires ?? candidate.expirationDate ?? candidate.expiry),
    httpOnly: candidate.httpOnly === true,
    secure: candidate.secure === true,
    sameSite: normalizeSameSite(candidate.sameSite)
  }
}

export function parseCookieJson(contents) {
  const parsed = JSON.parse(contents)
  if (Array.isArray(parsed)) {
    return parsed
  }
  if (parsed && typeof parsed === 'object' && Array.isArray(parsed.cookies)) {
    return parsed.cookies
  }
  if (parsed && typeof parsed === 'object') {
    return [parsed]
  }
  return []
}

export function parseNetscapeCookies(contents) {
  const cookies = []
  for (const line of contents.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) {
      continue
    }

    const columns = trimmed.split('\t')
    if (columns.length < 7) {
      continue
    }

    const [domain, , cookiePath, secureFlag, expires, name, value] = columns
    cookies.push({
      name,
      value,
      domain,
      path: cookiePath,
      secure: secureFlag.toUpperCase() === 'TRUE',
      expires
    })
  }
  return cookies
}

export function loadCookieImportCandidates(contents, format = 'auto') {
  if (format === 'json') {
    return parseCookieJson(contents)
  }
  if (format === 'netscape') {
    return parseNetscapeCookies(contents)
  }

  try {
    return parseCookieJson(contents)
  } catch {
    return parseNetscapeCookies(contents)
  }
}

export function normalizeImportedCookies(candidates = []) {
  const seen = new Set()
  const cookies = []

  for (const candidate of candidates) {
    const normalized = normalizeCookieCandidate(candidate)
    if (!normalized) {
      continue
    }

    const key = [
      normalized.name,
      normalized.domain,
      normalized.path
    ].join('|')
    if (seen.has(key)) {
      continue
    }

    seen.add(key)
    cookies.push(normalized)
  }

  return cookies
}

export function cookieMatchesHostname(cookie, hostname) {
  if (typeof hostname !== 'string' || hostname.trim().length === 0) {
    return false
  }

  const normalizedHostname = hostname.trim().toLowerCase()
  const normalizedDomain = String(cookie.domain ?? '').replace(/^\./, '').toLowerCase()

  return (
    normalizedHostname === normalizedDomain ||
    normalizedHostname.endsWith(`.${normalizedDomain}`)
  )
}

export function filterCookiesForHostname(cookies = [], hostname) {
  return cookies.filter(cookie => cookieMatchesHostname(cookie, hostname))
}

export function buildStorageStateFromCookies(cookies = []) {
  return {
    cookies,
    origins: []
  }
}

export function renderImportedCookieStateSummary({
  inputPath,
  format,
  hostname,
  totalImported,
  applicableCookies,
  outputPath
}) {
  const lines = [
    '# Imported External Cookie State',
    '',
    `- Input: \`${inputPath}\``,
    `- Format: \`${format}\``,
    `- Hostname: \`${hostname}\``,
    `- Imported cookies: \`${totalImported}\``,
    `- Host-relevant cookies: \`${applicableCookies.length}\``,
    `- Output: \`${outputPath}\``,
    ''
  ]

  lines.push('| Cookie | Domain | Path | Secure | HttpOnly | SameSite |')
  lines.push('| --- | --- | --- | --- | --- | --- |')
  for (const cookie of applicableCookies) {
    lines.push(
      `| ${cookie.name} | ${cookie.domain} | ${cookie.path} | ${cookie.secure ? 'yes' : 'no'} | ${cookie.httpOnly ? 'yes' : 'no'} | ${cookie.sameSite} |`
    )
  }
  lines.push('')

  return `${lines.join('\n')}\n`
}

async function main() {
  const cliArgs = parseCliArgs(process.argv.slice(2))
  const inputPath =
    typeof cliArgs.input === 'string' && cliArgs.input.trim().length > 0
      ? path.resolve(cliArgs.input)
      : null
  const hostname =
    typeof cliArgs.hostname === 'string' && cliArgs.hostname.trim().length > 0
      ? cliArgs.hostname.trim()
      : null
  const outputPath = resolveExternalStorageStatePath(cliArgs.output)
  const summaryPath = resolveExternalStorageStatePath(cliArgs.summary)
  const format =
    typeof cliArgs.format === 'string' && cliArgs.format.trim().length > 0
      ? cliArgs.format.trim().toLowerCase()
      : 'auto'

  if (!inputPath || !hostname || !outputPath) {
    throw new Error(
      'Cookie import requires --input <path>, --hostname <hostname>, and --output <storage-state-path>.'
    )
  }

  const contents = await fs.readFile(inputPath, 'utf8')
  const candidates = loadCookieImportCandidates(contents, format)
  const importedCookies = normalizeImportedCookies(candidates)
  const applicableCookies = filterCookiesForHostname(importedCookies, hostname)
  const storageState = buildStorageStateFromCookies(applicableCookies)

  await writeJsonFile(outputPath, storageState)

  const summary = renderImportedCookieStateSummary({
    inputPath,
    format,
    hostname,
    totalImported: importedCookies.length,
    applicableCookies,
    outputPath
  })

  if (summaryPath) {
    await writeTextFile(summaryPath, summary)
  } else {
    console.log(summary)
  }

  console.log(`Imported cookie storage state written to ${outputPath}`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === scriptPath) {
  await main()
}
