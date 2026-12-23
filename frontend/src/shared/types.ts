export type Theme = 'light' | 'dark' | 'system'

export type RulesetCode = 'dnd5e-2014' | 'dnd5e-2024' | 'daggerheart'

export interface User {
  id: string
  email: string | null
  display_name: string
  has_password: boolean
  created_at: string
}

export interface Identity {
  provider: string
  linked_at: string
  email_at_provider: string | null
}

export interface UserSettings {
  theme: Theme
  locale: string
  default_ruleset: RulesetCode
}

export interface AuthResponse {
  user: User
  identities: Identity[]
  settings: UserSettings
  csrf_token: string
}

export interface CsrfResponse {
  csrf_token: string
}

export interface AuthorizeUrlResponse {
  authorize_url: string
}

export interface Ruleset {
  code: RulesetCode
  title: string
  family: string
}

export interface LicensePackage {
  code: string
  title: string
  version: string
  license: string
  attribution: string
}

export interface LicensesResponse {
  packages: LicensePackage[]
}
