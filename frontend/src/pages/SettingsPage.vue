<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import AppShell from '@/app/layout/AppShell.vue'
import AvatarBadge from '@/components/AvatarBadge.vue'
import YandexMark from '@/components/YandexMark.vue'
import DeleteAccountDialog from '@/components/settings/DeleteAccountDialog.vue'
import PasswordDialog from '@/components/settings/PasswordDialog.vue'
import { ApiError, api, describeError } from '@/shared/api'
import { applyTheme } from '@/shared/theme'
import type { Ruleset, Theme } from '@/shared/types'
import { DISPLAY_NAME_MAX_LENGTH, validateDisplayName as validateName } from '@/shared/validation'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const ui = useUiStore()

// --- Profile ---------------------------------------------------------------
const displayName = ref(auth.user?.display_name ?? '')
const displayNameError = ref('')
const profilePending = ref(false)
const profileBanner = ref('')
const profileRetry = ref(false)

watch(
  () => auth.user?.display_name,
  (value) => {
    if (value !== undefined && !profilePending.value && !profileDirty.value) {
      displayName.value = value
    }
  },
)

const trimmedName = computed(() => displayName.value.trim())
const profileDirty = computed(() => trimmedName.value !== (auth.user?.display_name ?? ''))
const profileInvalid = computed(() => Boolean(validateName(displayName.value)))
const canSaveProfile = computed(
  () => profileDirty.value && !profileInvalid.value && !profilePending.value,
)

watch(displayName, () => {
  if (displayNameError.value) validateDisplayNameField()
})

function validateDisplayNameField(): boolean {
  displayNameError.value = validateName(displayName.value) ?? ''
  return !displayNameError.value
}

async function saveProfile(): Promise<void> {
  if (!canSaveProfile.value || profilePending.value) return
  if (!validateDisplayNameField()) return
  profilePending.value = true
  profileBanner.value = ''
  profileRetry.value = false
  try {
    await auth.updateDisplayName(displayName.value)
    displayName.value = auth.user?.display_name ?? displayName.value.trim()
    ui.success(t('settings.saved'))
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) {
      displayNameError.value =
        error.fieldErrors.display_name || error.message || t('settings.errors.displayNameInvalid')
      return
    }
    profileBanner.value =
      error instanceof ApiError && error.isUnavailable
        ? describeError(error)
        : t('settings.errors.saveFailed')
    profileRetry.value = error instanceof ApiError && error.isUnavailable
  } finally {
    profilePending.value = false
  }
}

// --- Login methods ---------------------------------------------------------
const passwordDialog = reactive<{ open: boolean; mode: 'change' | 'set' }>({
  open: false,
  mode: 'change',
})
const confirmUnlink = ref(false)
const unlinkPending = ref(false)
const linkPending = ref(false)
const methodsBanner = ref('')
const methodsRetry = ref<'link' | 'unlink' | null>(null)

function openPasswordDialog(): void {
  passwordDialog.mode = auth.hasPassword ? 'change' : 'set'
  passwordDialog.open = true
}

async function linkYandex(): Promise<void> {
  if (linkPending.value) return
  methodsBanner.value = ''
  methodsRetry.value = null
  linkPending.value = true
  try {
    const url = await auth.startOAuthLink('yandex')
    window.location.assign(url)
  } catch (error) {
    methodsBanner.value =
      error instanceof ApiError && error.isUnavailable
        ? describeError(error)
        : t('settings.errors.linkFailed')
    methodsRetry.value = error instanceof ApiError && error.isUnavailable ? 'link' : null
    linkPending.value = false
  }
}

async function unlinkYandex(): Promise<void> {
  if (unlinkPending.value) return
  unlinkPending.value = true
  methodsBanner.value = ''
  methodsRetry.value = null
  try {
    await auth.unlinkIdentity('yandex')
    confirmUnlink.value = false
    ui.success(t('settings.oauth.unlinkedToast'))
  } catch (error) {
    confirmUnlink.value = false
    if (error instanceof ApiError && error.status === 409) {
      methodsBanner.value = t('settings.oauth.unlinkConflict')
    } else if (error instanceof ApiError && error.isUnavailable) {
      methodsBanner.value = describeError(error)
      methodsRetry.value = 'unlink'
    } else {
      methodsBanner.value = t('settings.errors.unlinkFailed')
    }
  } finally {
    unlinkPending.value = false
  }
}

function retryMethods(): void {
  if (methodsRetry.value === 'link') void linkYandex()
  else if (methodsRetry.value === 'unlink') void unlinkYandex()
}

const OAUTH_QUERY_KEYS = [
  'linked',
  'already_linked_other',
  'provider_already_linked',
  'failed',
  'cancelled',
  'user_missing',
] as const

function handleOAuthQuery(): void {
  const raw = route.query.oauth
  if (typeof raw !== 'string' || !raw) return
  if (raw === 'linked') {
    ui.success(t('settings.oauth.linkedToast'))
  } else {
    const key = (OAUTH_QUERY_KEYS as readonly string[]).includes(raw) ? raw : 'failed'
    methodsBanner.value = t(`settings.oauth.${key}`)
  }
  void router.replace({ name: 'settings' })
}

// --- Appearance ------------------------------------------------------------
const themeOptions: Theme[] = ['light', 'dark', 'system']
const themeSaving = ref(false)
const themeBanner = ref('')
const rulesets = ref<Ruleset[]>([])
const rulesetsLoading = ref(false)
const rulesetsError = ref('')
const rulesetSaving = ref(false)
const rulesetBanner = ref('')

function themeLabel(theme: Theme): string {
  if (theme === 'light') return t('settings.themeLight')
  if (theme === 'dark') return t('settings.themeDark')
  return t('settings.themeSystem')
}

async function loadRulesets(): Promise<void> {
  rulesetsLoading.value = true
  rulesetsError.value = ''
  try {
    rulesets.value = await api.get<Ruleset[]>('/rulesets', { skipAuthRedirect: true })
  } catch (error) {
    rulesetsError.value = describeError(error)
  } finally {
    rulesetsLoading.value = false
  }
}

async function chooseTheme(theme: Theme): Promise<void> {
  const previous = auth.settings?.theme ?? 'system'
  if (themeSaving.value || theme === previous) return
  themeBanner.value = ''
  themeSaving.value = true
  applyTheme(theme, { persist: true })
  if (auth.settings) auth.settings.theme = theme
  try {
    await auth.updateSettings({ theme })
  } catch {
    applyTheme(previous, { persist: true })
    if (auth.settings) auth.settings.theme = previous
    themeBanner.value = t('settings.errors.themeFailed')
  } finally {
    themeSaving.value = false
  }
}

async function chooseRuleset(event: Event): Promise<void> {
  const target = event.target as HTMLSelectElement
  const next = target.value as Ruleset['code']
  const previous = auth.settings?.default_ruleset
  if (!previous || next === previous || rulesetSaving.value) {
    if (previous) target.value = previous
    return
  }
  rulesetBanner.value = ''
  rulesetSaving.value = true
  if (auth.settings) auth.settings.default_ruleset = next
  try {
    await auth.updateSettings({ default_ruleset: next })
    ui.success(t('settings.saved'))
  } catch {
    if (auth.settings && previous) auth.settings.default_ruleset = previous
    rulesetBanner.value = t('settings.errors.rulesetFailed')
  } finally {
    rulesetSaving.value = false
  }
}

// --- Danger zone -----------------------------------------------------------
const deleteDialogOpen = ref(false)

onMounted(() => {
  handleOAuthQuery()
  void loadRulesets()
})
</script>

<template>
  <AppShell>
    <div class="mx-auto w-full max-w-3xl space-y-5">
      <header>
        <h1 class="text-2xl font-semibold tracking-tight sm:text-3xl">{{ t('settings.title') }}</h1>
        <p class="mt-1 text-sm text-muted">{{ t('settings.subtitle') }}</p>
      </header>

      <!-- Profile -->
      <section class="card" aria-labelledby="settings-profile-title">
        <h2 id="settings-profile-title" class="text-base font-semibold">
          {{ t('settings.profileTitle') }}
        </h2>
        <div class="mt-4 flex flex-col gap-4 sm:flex-row sm:items-start">
          <AvatarBadge :name="auth.displayName" size="lg" />
          <form class="min-w-0 flex-1 space-y-4" novalidate @submit.prevent="saveProfile">
            <div v-if="profileBanner" class="banner banner-danger" role="alert">
              <span class="min-w-0 flex-1">{{ profileBanner }}</span>
              <button
                v-if="profileRetry"
                type="button"
                class="btn btn-secondary btn-sm shrink-0"
                :disabled="profilePending"
                @click="saveProfile"
              >
                {{ t('common.retry') }}
              </button>
            </div>

            <div class="field">
              <label class="label" for="settings-display-name">{{ t('settings.displayName') }}</label>
              <div class="flex flex-col gap-2 sm:flex-row">
                <input
                  id="settings-display-name"
                  v-model="displayName"
                  class="input"
                  type="text"
                  autocomplete="name"
                  :maxlength="DISPLAY_NAME_MAX_LENGTH + 20"
                  :disabled="profilePending"
                  :aria-invalid="displayNameError ? 'true' : undefined"
                  :aria-describedby="displayNameError ? 'settings-display-name-error' : undefined"
                  @blur="validateDisplayNameField"
                />
                <button
                  type="submit"
                  class="btn btn-primary shrink-0 sm:min-w-[132px]"
                  :disabled="!canSaveProfile"
                >
                  <span v-if="profilePending" class="spinner" aria-hidden="true"></span>
                  {{ profilePending ? t('common.saving') : t('common.save') }}
                </button>
              </div>
              <p
                v-if="displayNameError"
                id="settings-display-name-error"
                class="field-error"
                role="alert"
              >
                {{ displayNameError }}
              </p>
            </div>

            <div class="text-sm">
              <p class="label">{{ t('settings.email') }}</p>
              <p class="mt-1 break-all text-ink">
                {{ auth.user?.email ?? t('settings.emailMissing') }}
                <span v-if="auth.user?.email" class="text-xs text-subtle">
                  · {{ t('settings.emailReadonly') }}
                </span>
              </p>
              <p v-if="!auth.hasEmail" class="mt-1 text-xs text-muted">
                {{ t('settings.emailMissingHint') }}
              </p>
            </div>
          </form>
        </div>
      </section>

      <!-- Login methods -->
      <section class="card" aria-labelledby="settings-methods-title">
        <h2 id="settings-methods-title" class="text-base font-semibold">
          {{ t('settings.loginMethodsTitle') }}
        </h2>

        <div class="mt-4 space-y-3">
          <div v-if="methodsBanner" class="banner banner-danger" role="alert">
            <span class="min-w-0 flex-1">{{ methodsBanner }}</span>
            <button
              v-if="methodsRetry"
              type="button"
              class="btn btn-secondary btn-sm shrink-0"
              :disabled="linkPending || unlinkPending"
              @click="retryMethods"
            >
              {{ t('common.retry') }}
            </button>
          </div>

          <div class="rounded-control border border-line bg-raised/40 p-3.5">
            <div class="sm:flex sm:items-center sm:justify-between sm:gap-4">
              <div class="min-w-0">
                <p class="text-sm font-semibold">{{ t('settings.emailPassword') }}</p>
                <p class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                  <span class="inline-flex items-center gap-1.5">
                    <span
                      class="h-2 w-2 rounded-full"
                      :class="auth.hasPassword ? 'bg-success' : 'bg-subtle'"
                      aria-hidden="true"
                    ></span>
                    {{ auth.hasPassword ? t('settings.active') : t('settings.notSet') }}
                  </span>
                  <span v-if="auth.user?.email" class="break-all">· {{ auth.user.email }}</span>
                </p>
                <p v-if="!auth.hasEmail" class="mt-1.5 text-xs text-muted">
                  {{ t('settings.onlyYandexNoEmail') }}
                </p>
              </div>
              <div v-if="auth.hasEmail" class="mt-3 sm:mt-0 sm:shrink-0">
                <button
                  type="button"
                  class="btn btn-secondary btn-sm w-full sm:w-auto"
                  @click="openPasswordDialog"
                >
                  {{ auth.hasPassword ? t('settings.changePassword') : t('settings.setPassword') }}
                </button>
              </div>
            </div>
          </div>

          <div class="rounded-control border border-line bg-raised/40 p-3.5">
            <div class="sm:flex sm:items-center sm:justify-between sm:gap-4">
              <div class="min-w-0">
                <p class="flex items-center gap-2 text-sm font-semibold">
                  <YandexMark />
                  <span>{{ t('settings.yandexId') }}</span>
                </p>
                <p class="mt-1 flex items-center gap-1.5 text-xs text-muted">
                  <span
                    class="h-2 w-2 rounded-full"
                    :class="auth.hasIdentity('yandex') ? 'bg-success' : 'bg-subtle'"
                    aria-hidden="true"
                  ></span>
                  {{ auth.hasIdentity('yandex') ? t('settings.linked') : t('settings.notLinked') }}
                </p>
              </div>

              <div class="mt-3 sm:mt-0 sm:shrink-0">
                <template v-if="auth.hasIdentity('yandex')">
                  <button
                    v-if="!confirmUnlink"
                    type="button"
                    class="btn btn-secondary btn-sm w-full sm:w-auto"
                    :disabled="!auth.canUnlink('yandex') || unlinkPending"
                    :title="!auth.canUnlink('yandex') ? t('settings.unlinkDisabledLast') : undefined"
                    @click="confirmUnlink = true"
                  >
                    {{ t('settings.unlink') }}
                  </button>
                </template>
                <button
                  v-else
                  type="button"
                  class="btn btn-secondary btn-sm w-full sm:w-auto"
                  :disabled="linkPending"
                  @click="linkYandex"
                >
                  <span v-if="linkPending" class="spinner" aria-hidden="true"></span>
                  {{ linkPending ? t('settings.linking') : t('settings.link') }}
                </button>
              </div>
            </div>

            <p
              v-if="auth.hasIdentity('yandex') && !auth.canUnlink('yandex')"
              class="mt-2 text-xs text-muted"
            >
              {{ t('settings.unlinkDisabledLast') }}
            </p>

            <div
              v-if="confirmUnlink"
              class="mt-3 rounded-control border border-danger-line bg-danger-soft p-3 text-sm"
            >
              <p class="font-semibold text-ink">{{ t('settings.unlinkConfirm') }}</p>
              <p class="mt-1 text-xs text-muted">{{ t('settings.unlinkConfirmHint') }}</p>
              <div class="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  class="btn btn-ghost btn-sm"
                  :disabled="unlinkPending"
                  @click="confirmUnlink = false"
                >
                  {{ t('common.cancel') }}
                </button>
                <button
                  type="button"
                  class="btn btn-danger btn-sm"
                  :disabled="unlinkPending"
                  @click="unlinkYandex"
                >
                  <span v-if="unlinkPending" class="spinner" aria-hidden="true"></span>
                  {{ t('settings.unlink') }}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Appearance -->
      <section class="card" aria-labelledby="settings-appearance-title">
        <h2 id="settings-appearance-title" class="text-base font-semibold">
          {{ t('settings.appearanceTitle') }}
        </h2>

        <div class="mt-4 space-y-5">
          <fieldset :disabled="themeSaving">
            <legend class="label">{{ t('settings.theme') }}</legend>
            <div class="mt-2 flex flex-wrap gap-2">
              <label
                v-for="option in themeOptions"
                :key="option"
                class="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-control border px-3 py-2 text-sm transition-colors"
                :class="
                  auth.settings?.theme === option
                    ? 'border-accent bg-accent/10 text-ink'
                    : 'border-line bg-raised/40 text-muted hover:text-ink'
                "
              >
                <input
                  type="radio"
                  name="theme"
                  class="radio"
                  :value="option"
                  :checked="auth.settings?.theme === option"
                  :disabled="themeSaving"
                  @change="chooseTheme(option)"
                />
                <span>{{ themeLabel(option) }}</span>
              </label>
            </div>
            <p v-if="themeBanner" class="banner banner-danger mt-3" role="alert">
              {{ themeBanner }}
            </p>
          </fieldset>

          <div class="grid gap-4 sm:grid-cols-2">
            <div class="field">
              <label class="label" for="settings-language">{{ t('settings.language') }}</label>
              <select id="settings-language" class="input" disabled>
                <option value="ru">{{ t('settings.languageRu') }}</option>
              </select>
              <p class="field-hint">{{ t('settings.languageNote') }}</p>
            </div>

            <div class="field">
              <label class="label" for="settings-ruleset">{{ t('settings.defaultRuleset') }}</label>
              <select
                id="settings-ruleset"
                class="input"
                :value="auth.settings?.default_ruleset"
                :disabled="rulesetsLoading || rulesetSaving || rulesets.length === 0"
                @change="chooseRuleset"
              >
                <option v-if="rulesets.length === 0" value="">
                  {{ rulesetsLoading ? t('common.loading') : t('settings.chooseRuleset') }}
                </option>
                <option v-for="ruleset in rulesets" :key="ruleset.code" :value="ruleset.code">
                  {{ ruleset.title }}
                </option>
              </select>
              <p v-if="rulesetSaving" class="field-hint">{{ t('common.saving') }}</p>
            </div>
          </div>

          <div v-if="rulesetsError" class="banner banner-danger" role="alert">
            <span class="min-w-0 flex-1">
              {{ t('settings.rulesetsLoadError') }} {{ rulesetsError }}
            </span>
            <button
              type="button"
              class="btn btn-secondary btn-sm shrink-0"
              :disabled="rulesetsLoading"
              @click="loadRulesets"
            >
              {{ t('common.retry') }}
            </button>
          </div>
          <div v-if="rulesetBanner" class="banner banner-danger" role="alert">
            {{ rulesetBanner }}
          </div>
        </div>
      </section>

      <!-- Danger zone -->
      <section class="card border-danger-line" aria-labelledby="settings-danger-title">
        <h2 id="settings-danger-title" class="text-base font-semibold">
          {{ t('settings.dangerZoneTitle') }}
        </h2>
        <p class="mt-2 text-sm leading-relaxed text-muted">{{ t('settings.dangerZoneText') }}</p>
        <button
          type="button"
          class="btn btn-danger mt-4 w-full sm:w-auto"
          @click="deleteDialogOpen = true"
        >
          {{ t('settings.deleteAccount') }}
        </button>
      </section>

      <footer class="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 text-xs text-subtle">
        <RouterLink class="link" :to="{ name: 'about' }">
          {{ t('settings.footerAbout') }}
        </RouterLink>
        <RouterLink class="link" :to="{ name: 'privacy' }">
          {{ t('settings.footerPrivacy') }}
        </RouterLink>
        <RouterLink class="link" :to="{ name: 'about', hash: '#licenses' }">
          {{ t('settings.footerLicenses') }}
        </RouterLink>
      </footer>
    </div>

    <PasswordDialog
      v-if="passwordDialog.open"
      :mode="passwordDialog.mode"
      @close="passwordDialog.open = false"
    />
    <DeleteAccountDialog v-if="deleteDialogOpen" @close="deleteDialogOpen = false" />
  </AppShell>
</template>
