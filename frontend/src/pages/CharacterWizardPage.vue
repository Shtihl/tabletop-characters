<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

import AppShell from '@/app/layout/AppShell.vue'
import { isRulesetCode, rulesetLabelKey } from '@/shared/characters'

const { t } = useI18n()
const route = useRoute()

const selected = computed(() => {
  const code = Array.isArray(route.query.ruleset) ? route.query.ruleset[0] : route.query.ruleset
  return isRulesetCode(code) ? code : 'dnd5e-2024'
})
</script>

<template>
  <AppShell>
    <div class="space-y-4 sm:space-y-5">
      <RouterLink class="btn btn-ghost btn-sm -ml-2" :to="{ name: 'characters' }">
        <span aria-hidden="true">←</span>
        <span>{{ t('wizard.back') }}</span>
      </RouterLink>

      <section class="card flex flex-col items-center px-5 py-10 text-center sm:py-14">
        <h1 class="text-xl font-semibold tracking-tight">{{ t('wizard.title') }}</h1>
        <p class="mt-2 max-w-lg text-sm leading-relaxed text-muted">{{ t('wizard.text') }}</p>
        <p class="mt-3 text-xs font-semibold uppercase tracking-[0.14em] text-accent">
          {{ t('wizard.selectedRuleset', { ruleset: t(rulesetLabelKey(selected)) }) }}
        </p>
        <RouterLink class="btn btn-secondary mt-5" :to="{ name: 'characters' }">
          {{ t('wizard.back') }}
        </RouterLink>
      </section>
    </div>
  </AppShell>
</template>
