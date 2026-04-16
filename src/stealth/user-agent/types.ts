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

export type StealthPersonaProfileId =
  | 'desktop-chromium'
  | 'desktop-chrome'
  | 'mobile-chrome-android'
  | 'custom-user-agent'

export type StealthPersonaProfile = {
  id: StealthPersonaProfileId
  family: 'desktop' | 'mobile' | 'custom'
  browserFamily: 'chromium' | 'chrome' | 'custom'
  displayName: string
}

export type UserAgentOverride = {
  userAgent: string
  acceptLanguage: string
  platform: string
  userAgentMetadata: UserAgentMetadata
  personaProfile: StealthPersonaProfile
}

export type HostChromiumProfile = {
  acceptLanguages: string | null
  fullVersion: string | null
  brandProfile: 'chrome' | 'chromium'
}

export type ChromiumPreferencesCandidate = {
  browserFamily: 'arc' | 'chrome' | 'chromium'
  preferencesPath: string
}
