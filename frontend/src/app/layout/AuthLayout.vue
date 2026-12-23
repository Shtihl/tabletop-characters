<script setup lang="ts">
import AppFooter from '@/components/AppFooter.vue'
import BrandLogo from '@/components/BrandLogo.vue'
</script>

<template>
  <div class="flex min-h-[100dvh] flex-col px-4 pb-6 pt-5 sm:justify-center sm:px-6 sm:py-10">
    <div class="mx-auto flex w-full max-w-[420px] flex-col">
      <header class="mb-5 flex items-center sm:mb-6 sm:justify-center">
        <BrandLogo />
      </header>
      <main
        class="w-full sm:rounded-card sm:border sm:border-line sm:bg-surface sm:p-6 sm:shadow-[var(--shadow-card)]"
      >
        <slot />
      </main>
      <AppFooter class="mt-6" />
    </div>
  </div>
</template>
