import { defineStore } from 'pinia'

import {
  ApiError,
  api,
  describeError,
  fetchCsrfToken,
  setCsrfToken,
} from '@/shared/api'
import { applyTheme } from '@/shared/theme'
import type {
  AuthResponse,
  AuthorizeUrlResponse,
  Identity,
  RulesetCode,
  Theme,
  User,
  UserSettings,
} from '@/shared/types'
import { useCharactersStore } from '@/stores/characters'

type AuthStatus = 'idle' | 'loading' | 'ready' | 'error'

interface AuthState {
  user: User | null
  identities: Identity[]
  settings: UserSettings | null
  status: AuthStatus
  bootstrapError: string | null
}

interface SettingsPatch {
  theme?: Theme
  locale?: 'ru'
  default_ruleset?: RulesetCode
}

const OAUTH_NEXT_KEY = 'tc:oauth-next'

let bootstrapPromise: Promise<void> | null = null

function clearUserScopedStorage(userId: string): void {
  try {
    const prefixes = [`tc:wizard:${userId}:`, `tc:cache:${userId}:`, `tc:characters:${userId}:`]
    const keys: string[] = []
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index)
      if (key && prefixes.some((prefix) => key.startsWith(prefix))) keys.push(key)
    }
    for (const key of keys) localStorage.removeItem(key)
  } catch {
    // Storage may be unavailable — nothing to clean up.
  }
  try {
    sessionStorage.removeItem(OAUTH_NEXT_KEY)
  } catch {
    // Ignore storage failures.
  }
}

export const useAuthStore = defineStore('auth', {
  state: (): AuthState => ({
    user: null,
    identities: [],
    settings: null,
    status: 'idle',
    bootstrapError: null,
  }),
  getters: {
    isAuthenticated: (state): boolean => state.user !== null,
    displayName: (state): string => state.user?.display_name ?? '',
    hasPassword: (state): boolean => state.user?.has_password ?? false,
    hasEmail: (state): boolean => Boolean(state.user?.email),
    hasIdentity: (state) => {
      return (provider: string): boolean =>
        state.identities.some((identity) => identity.provider === provider)
    },
    canUnlink: (state) => {
      return (provider: string): boolean => {
        const current = state.identities.find((identity) => identity.provider === provider)
        if (!current) return false
        if (state.identities.length > 1) return true
        return Boolean(state.user?.has_password)
      }
    },
  },
  actions: {
    applyAuth(payload: AuthResponse): void {
      this.user = payload.user
      this.identities = payload.identities
      this.settings = payload.settings
      setCsrfToken(payload.csrf_token)
      applyTheme(payload.settings.theme, { persist: true })
    },

    clearAuthState(): void {
      this.user = null
      this.identities = []
      this.settings = null
      setCsrfToken(null)
      useCharactersStore().reset()
    },

    async _refreshAnonymousCsrf(): Promise<void> {
      try {
        await fetchCsrfToken()
      } catch {
        // The next mutation will retry fetching the token.
      }
    },

    async bootstrap(force = false): Promise<void> {
      if (!force && this.status === 'ready') return
      if (bootstrapPromise && !force) return bootstrapPromise

      this.status = 'loading'
      this.bootstrapError = null
      bootstrapPromise = (async () => {
        try {
          const payload = await api.get<AuthResponse>('/auth/me', { skipAuthRedirect: true })
          this.applyAuth(payload)
          this.status = 'ready'
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) {
            this.clearAuthState()
            try {
              await fetchCsrfToken()
              this.status = 'ready'
            } catch (csrfError) {
              this.bootstrapError = describeError(csrfError)
              this.status = 'error'
            }
          } else {
            this.bootstrapError = describeError(error)
            this.status = 'error'
          }
        } finally {
          bootstrapPromise = null
        }
      })()
      return bootstrapPromise
    },

    async refreshMe(): Promise<void> {
      const payload = await api.get<AuthResponse>('/auth/me', { skipAuthRedirect: true })
      this.applyAuth(payload)
      this.status = 'ready'
      this.bootstrapError = null
    },

    async login(email: string, password: string): Promise<void> {
      const payload = await api.post<AuthResponse>(
        '/auth/login',
        { email: email.trim().toLowerCase(), password },
        { skipAuthRedirect: true },
      )
      this.applyAuth(payload)
      this.status = 'ready'
      this.bootstrapError = null
    },

    async register(displayName: string, email: string, password: string): Promise<void> {
      const payload = await api.post<AuthResponse>(
        '/auth/register',
        {
          display_name: displayName.trim(),
          email: email.trim().toLowerCase(),
          password,
        },
        { skipAuthRedirect: true },
      )
      this.applyAuth(payload)
      this.status = 'ready'
      this.bootstrapError = null
    },

    async logout(): Promise<void> {
      await api.post<void>('/auth/logout')
      const userId = this.user?.id
      if (userId) clearUserScopedStorage(userId)
      this.clearAuthState()
      this.status = 'ready'
      await this._refreshAnonymousCsrf()
    },

    async handleSessionExpired(): Promise<void> {
      // Wizard drafts must survive an expired session (decision 25).
      this.clearAuthState()
      this.status = 'ready'
      await this._refreshAnonymousCsrf()
    },

    async changePassword(currentPassword: string, newPassword: string): Promise<void> {
      const payload = await api.post<AuthResponse>('/auth/password/change', {
        current_password: currentPassword,
        new_password: newPassword,
      })
      this.applyAuth(payload)
    },

    async setPassword(newPassword: string): Promise<void> {
      const payload = await api.post<AuthResponse>('/auth/password/set', {
        new_password: newPassword,
      })
      this.applyAuth(payload)
    },

    async updateDisplayName(displayName: string): Promise<void> {
      const payload = await api.patch<AuthResponse>('/me', {
        display_name: displayName.trim(),
      })
      this.applyAuth(payload)
    },

    async updateSettings(patch: SettingsPatch): Promise<UserSettings> {
      const settings = await api.patch<UserSettings>('/me/settings', patch)
      this.settings = settings
      applyTheme(settings.theme, { persist: true })
      return settings
    },

    async unlinkIdentity(provider: string): Promise<void> {
      const payload = await api.delete<AuthResponse>(`/account/identities/${provider}`)
      this.applyAuth(payload)
    },

    async startOAuthLink(provider: string): Promise<string> {
      const payload = await api.post<AuthorizeUrlResponse>(`/auth/oauth/${provider}/link/start`)
      return payload.authorize_url
    },

    async deleteAccount(password?: string): Promise<void> {
      const userId = this.user?.id
      if (this.user?.has_password) {
        await api.delete<void>('/account', { password: password ?? '' })
      } else {
        await api.delete<void>('/account')
      }
      if (userId) clearUserScopedStorage(userId)
      this.clearAuthState()
      this.status = 'ready'
      await this._refreshAnonymousCsrf()
    },
  },
})
