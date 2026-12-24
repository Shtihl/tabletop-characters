export type Theme = 'light' | 'dark' | 'system'

export type RulesetCode = 'dnd5e-2014' | 'dnd5e-2024' | 'daggerheart'

export type CharacterStatus = 'active' | 'archived'
export type CharacterListStatus = CharacterStatus | 'all'
export type CharacterSort = 'updated' | 'name'

export interface CharacterSummaryClass {
  name: string
  level: number
  subclass: string | null
}

export interface CharacterSummary {
  classes: CharacterSummaryClass[]
  level: number
  species: string | null
  avatar_color: string
}

export interface CharacterListItem {
  id: string
  ruleset_code: RulesetCode
  name: string
  summary: CharacterSummary
  version: number
  status: CharacterStatus
  created_at: string
  updated_at: string
  archived_at: string | null
}

export interface CharacterDetail extends CharacterListItem {
  data: Record<string, unknown>
  computed: Record<string, unknown>
}

export interface CharactersPageResponse {
  items: CharacterListItem[]
  total: number
  page: number
  page_size: number
}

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
  srd_available?: boolean
  srd_version?: string | null
  srd_entry_count?: number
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
