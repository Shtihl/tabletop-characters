<script setup lang="ts">
import { computed, onMounted, ref, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

import AppShell from '@/app/layout/AppShell.vue'
import AvatarBadge from '@/components/AvatarBadge.vue'
import { ApiError, describeError } from '@/shared/api'
import {
  characterMeta,
  rulesetLabelKey,
  rulesetShortLabelKey,
} from '@/shared/characters'
import type { CharacterDetail } from '@/shared/types'
import { useCharactersStore } from '@/stores/characters'

const { t } = useI18n()
const route = useRoute()
const characters = useCharactersStore()

const character = ref<CharacterDetail | null>(null)
const loading = ref(true)
const notFound = ref(false)
const error = ref('')

const id = computed(() => String(route.params.id ?? ''))
const meta = computed(() =>
  character.value
    ? characterMeta(character.value, {
        level: (level) => t('characters.level', { level }),
        empty: t('characters.metaEmpty'),
      })
    : '',
)
const placeholderText = computed(() =>
  character.value?.ruleset_code === 'daggerheart'
    ? t('sheet.placeholderDh')
    : t('sheet.placeholderDnd'),
)

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  notFound.value = false
  try {
    character.value = await characters.getCharacter(id.value)
  } catch (err) {
    character.value = null
    if (err instanceof ApiError && err.status === 404) {
      notFound.value = true
    } else {
      error.value = describeError(err)
    }
  } finally {
    loading.value = false
  }
}

watchEffect(() => {
  if (typeof document === 'undefined') return
  if (character.value) {
    document.title = `${character.value.name} — ${t('sheet.title')} — ${t('app.name')}`
  }
})

onMounted(() => {
  void load()
})
</script>

<template>
  <AppShell>
    <div class="space-y-4 sm:space-y-5">
      <RouterLink class="btn btn-ghost btn-sm -ml-2" :to="{ name: 'characters' }">
        <span aria-hidden="true">←</span>
        <span>{{ t('sheet.back') }}</span>
      </RouterLink>

      <div v-if="loading" class="card space-y-3" aria-hidden="true">
        <div class="flex items-start gap-3">
          <div class="skeleton h-10 w-10 rounded-full"></div>
          <div class="flex-1 space-y-2">
            <div class="skeleton h-5 w-1/3"></div>
            <div class="skeleton h-3 w-1/2"></div>
          </div>
        </div>
        <div class="skeleton h-24 w-full"></div>
      </div>

      <section v-else-if="notFound" class="card flex flex-col items-center px-5 py-10 text-center">
        <h1 class="text-lg font-semibold">{{ t('sheet.notFound') }}</h1>
        <p class="mt-2 max-w-md text-sm text-muted">{{ t('sheet.notFoundText') }}</p>
        <RouterLink class="btn btn-primary mt-5" :to="{ name: 'characters' }">
          {{ t('sheet.back') }}
        </RouterLink>
      </section>

      <template v-else-if="error">
        <div class="banner banner-danger" role="alert">
          <div class="min-w-0 flex-1">
            <p>{{ t('sheet.loadError') }}</p>
            <p class="mt-0.5 text-xs opacity-80">{{ error }}</p>
          </div>
          <button type="button" class="btn btn-secondary btn-sm shrink-0" @click="load">
            {{ t('common.retry') }}
          </button>
        </div>
      </template>

      <template v-else-if="character">
        <header class="card flex items-start gap-3">
          <AvatarBadge
            :name="character.name"
            :color="character.summary.avatar_color"
            size="lg"
          />
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <h1 class="min-w-0 break-words text-2xl font-semibold tracking-tight">
                {{ character.name }}
              </h1>
              <span
                v-if="character.status === 'archived'"
                class="rounded-chip border border-line bg-raised px-2 py-0.5 text-[11px] font-semibold text-muted"
              >
                {{ t('characters.card.archivedChip') }}
              </span>
            </div>
            <p class="mt-1 text-sm text-muted">{{ meta }}</p>
            <div class="mt-2 flex flex-wrap gap-2">
              <span
                class="rounded-chip border border-line bg-raised px-2 py-0.5 text-[11px] font-semibold text-muted"
              >
                {{ t(rulesetShortLabelKey(character.ruleset_code)) }}
              </span>
              <span class="sr-only">{{ t(rulesetLabelKey(character.ruleset_code)) }}</span>
            </div>
          </div>
        </header>

        <section class="card flex flex-col items-center px-5 py-10 text-center">
          <h2 class="text-lg font-semibold">{{ t('sheet.placeholderTitle') }}</h2>
          <p class="mt-2 max-w-lg text-sm leading-relaxed text-muted">
            {{ placeholderText }}
          </p>
          <RouterLink class="btn btn-secondary mt-5" :to="{ name: 'characters' }">
            {{ t('sheet.back') }}
          </RouterLink>
        </section>
      </template>
    </div>
  </AppShell>
</template>
