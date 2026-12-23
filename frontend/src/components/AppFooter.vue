<script setup lang="ts">
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
</script>

<template>
  <footer class="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-subtle">
    <RouterLink class="link" :to="{ name: 'about' }">{{ t('footer.about') }}</RouterLink>
    <span aria-hidden="true">·</span>
    <RouterLink class="link" :to="{ name: 'privacy' }">{{ t('footer.privacy') }}</RouterLink>
  </footer>
</template>
