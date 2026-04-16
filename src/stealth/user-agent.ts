export type {
  ChromiumPreferencesCandidate,
  HostChromiumProfile,
  StealthPersonaProfile,
  StealthPersonaProfileId,
  UserAgentBrand,
  UserAgentMetadata,
  UserAgentOverride
} from './user-agent/types.js'

export {
  getDefaultMacPlatformVersion,
  getDefaultStealthBrandProfile,
  getDefaultStealthChromeFullVersion,
  getDefaultStealthLocale
} from './user-agent/host-profile.js'

export {
  getHostDeviceMemory,
  getHostHardwareConcurrency,
  isChromiumBrowser
} from './user-agent/host-system.js'

export {
  buildLegacyHeadlessFullVersionList,
  buildFullVersionList,
  buildUserAgentOverride,
  getDefaultStealthPersonaProfile,
  isMobile,
  resolveLanguagesFromLocale,
  resolveStealthPersonaProfile
} from './user-agent/persona.js'

export {
  buildStealthBaseHTTPHeaders,
  buildStealthExtraHTTPHeaders,
  formatAcceptLanguageHeader,
  normalizeHeaderRecord,
  normalizePositiveInteger
} from './user-agent/headers.js'
