<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  onBeforeRouteLeave,
  useRoute,
  useRouter,
  type RouteLocationNormalized,
} from 'vue-router'

import AppShell from '@/app/layout/AppShell.vue'
import AvatarBadge from '@/components/AvatarBadge.vue'
import BaseDialog from '@/components/BaseDialog.vue'
import WizardStepAbilities from '@/components/wizard/WizardStepAbilities.vue'
import WizardStepBackground from '@/components/wizard/WizardStepBackground.vue'
import WizardStepClass from '@/components/wizard/WizardStepClass.vue'
import WizardStepEquipment from '@/components/wizard/WizardStepEquipment.vue'
import WizardStepFinish from '@/components/wizard/WizardStepFinish.vue'
import WizardStepSkills from '@/components/wizard/WizardStepSkills.vue'
import WizardStepSpecies from '@/components/wizard/WizardStepSpecies.vue'
import WizardStepSpells from '@/components/wizard/WizardStepSpells.vue'
import WizardStepSystem from '@/components/wizard/WizardStepSystem.vue'
import { ApiError, describeError } from '@/shared/api'
import { formatFullDate, isRulesetCode, rulesetLabelKey, rulesetShortLabelKey } from '@/shared/characters'
import { ABILITY_KEYS, abilityModifier, formatSigned } from '@/shared/dnd'
import { fetchAllSrdEntries } from '@/shared/srd'
import {
  buildWizardCharacter,
  classDataOf,
  clearWizardDraft,
  createEmptyDraft,
  draftHasChanges,
  emptySrdBundle,
  finalAbilities,
  findEntryByRef,
  isDndRuleset,
  levelOneCasterData,
  loadWizardDraft,
  saveWizardDraft,
  validateWizardStep,
  wizardStepTitle,
  wizardSteps,
  type DndRulesetCode,
  type WizardDraft,
  type WizardSrdBundle,
  type WizardStepId,
} from '@/shared/wizard'
import { useAuthStore } from '@/stores/auth'
import { useCharactersStore } from '@/stores/characters'
import { useUiStore } from '@/stores/ui'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const characters = useCharactersStore()
const ui = useUiStore()

const queryRuleset = computed<string | null>(() => {
  const raw = Array.isArray(route.query.ruleset) ? route.query.ruleset[0] : route.query.ruleset
  if (typeof raw !== 'string' || !isRulesetCode(raw)) return null
  return raw
})
const isDndWizard = computed(() => queryRuleset.value !== 'daggerheart')
const initialSystem = computed<DndRulesetCode>(() =>
  isDndRuleset(queryRuleset.value) ? queryRuleset.value : 'dnd5e-2024',
)

const draft = ref<WizardDraft | null>(null)
const srd = ref<WizardSrdBundle>(emptySrdBundle())
const srdLoading = ref(false)
const srdError = ref('')

const ready = ref(false)
const finished = ref(false)
const savingEnabled = computed(() => ready.value && !finished.value && draft.value !== null)

const resumeOpen = ref(false)
const savedDraftSummary = ref<WizardDraft | null>(null)

const exitOpen = ref(false)
const pendingRoute = ref<RouteLocationNormalized | null>(null)
const allowLeave = ref(false)

const creating = ref(false)
const createError = ref('')
const createFieldErrors = ref<Record<string, string>>({})

const maxVisited = ref(0)
let saveTimer: number | null = null

const classEntry = computed(() =>
  draft.value ? findEntryByRef(srd.value.classes, draft.value.class_ref) : null,
)
const classData = computed(() => classDataOf(classEntry.value))
const subclassEntry = computed(() =>
  draft.value ? findEntryByRef(srd.value.subclasses, draft.value.subclass_ref) : null,
)
const speciesEntry = computed(() =>
  draft.value ? findEntryByRef(srd.value.species, draft.value.species_ref) : null,
)
const subspeciesEntry = computed(() =>
  draft.value ? findEntryByRef(srd.value.subspecies, draft.value.subspecies_ref) : null,
)
const backgroundEntry = computed(() =>
  draft.value ? findEntryByRef(srd.value.backgrounds, draft.value.background_ref) : null,
)

const hasSpells = computed(() => levelOneCasterData(classData.value) !== null)
const steps = computed<WizardStepId[]>(() => wizardSteps(hasSpells.value))

const currentStep = computed<WizardStepId>(() => {
  if (!draft.value) return 'system'
  const list = steps.value
  return list.includes(draft.value.step) ? draft.value.step : (list[list.length - 1] ?? 'finish')
})
const currentStepIndex = computed(() => {
  const index = steps.value.indexOf(currentStep.value)
  return index >= 0 ? index : 0
})
const currentStepTitle = computed(() => wizardStepTitle(currentStep.value))
const progressPercent = computed(() =>
  steps.value.length > 0 ? Math.round(((currentStepIndex.value + 1) / steps.value.length) * 100) : 0,
)

const currentValidationError = computed(() => {
  if (!draft.value) return 'Загрузка черновика…'
  if (srdLoading.value) return 'Загружаем справочник SRD…'
  if (srdError.value) return 'Справочник SRD не загружен'
  return validateWizardStep(currentStep.value, draft.value, srd.value)
})
const canProceed = computed(
  () =>
    ready.value &&
    draft.value !== null &&
    !srdLoading.value &&
    !srdError.value &&
    !creating.value &&
    currentValidationError.value === null,
)

const classLine = computed(() => {
  if (!classEntry.value) return ''
  const subclass = subclassEntry.value ? ` · ${subclassEntry.value.name}` : ''
  return `${classEntry.value.name} 1${subclass}`
})
const speciesLine = computed(() => {
  if (!speciesEntry.value) return ''
  const lineage = subspeciesEntry.value?.name
  return lineage ? `${speciesEntry.value.name} (${lineage})` : speciesEntry.value.name
})
const summaryAbilities = computed(() =>
  draft.value ? finalAbilities(draft.value, srd.value) : null,
)

const resumeSystemLabel = computed(() =>
  savedDraftSummary.value ? t(rulesetLabelKey(savedDraftSummary.value.system)) : '',
)
const resumeTotalSteps = computed(() => steps.value.length)
const resumeStepNumber = computed(() => {
  const stored = savedDraftSummary.value
  if (!stored) return 1
  const index = steps.value.indexOf(stored.step)
  return index >= 0 ? index + 1 : steps.value.length
})
const resumeStepLabel = computed(() => {
  const stored = savedDraftSummary.value
  if (!stored) return ''
  return wizardStepTitle(stored.step)
})
const resumeDate = computed(() => {
  const iso = savedDraftSummary.value?.updated_at
  return iso ? formatFullDate(iso) : ''
})

const serverNameError = computed(
  () =>
    createFieldErrors.value.name ??
    createFieldErrors.value['name'] ??
    createFieldErrors.value['data.name'] ??
    '',
)

const stepDescriptions: Record<WizardStepId, string> = {
  system: 'Выберите редакцию правил. Шаги и подсказки мастера изменятся под выбранную систему.',
  class: 'Выберите один класс 1 уровня. Подкласс доступен только там, где он берётся на 1 уровне.',
  species: 'Вид, подраса или линия происхождения и связанные с ними черты.',
  background: 'Предыстория персонажа: навыки, инструменты и — в редакции 2024 — бонусы и черта.',
  abilities: 'Распределите характеристики удобным способом; бонусы вида или предыстории добавятся автоматически.',
  skills: 'Выберите навыки, инструменты и языки, которые дают класс и предыстория.',
  equipment: 'Стартовое снаряжение класса и предыстории. Можно выбрать вариант или собрать всё вручную.',
  spells: 'Заговоры и заклинания 1 круга из списка класса. Шаг необязательный.',
  finish: 'Имя, цвет аватара, заметки и итоговая сводка перед созданием персонажа.',
}

function isNonDndPlaceholder(): boolean {
  return !isDndWizard.value
}

function initDraft(): void {
  if (!isDndWizard.value || !auth.user) return
  const system = initialSystem.value
  const stored = loadWizardDraft(auth.user.id, system)
  if (stored && draftHasChanges(stored)) {
    draft.value = stored
    savedDraftSummary.value = { ...stored }
    resumeOpen.value = true
    ready.value = false
  } else if (stored) {
    draft.value = stored
    ready.value = true
    maxVisited.value = 0
  } else {
    draft.value = createEmptyDraft(auth.user.id, system)
    ready.value = true
    maxVisited.value = 0
  }
}

async function loadSrd(code: DndRulesetCode): Promise<void> {
  srdLoading.value = true
  srdError.value = ''
  srd.value = emptySrdBundle()
  try {
    const [classes, subclasses, species, subspecies, backgrounds, feats, spells, equipment] =
      await Promise.all([
        fetchAllSrdEntries(code, 'class'),
        fetchAllSrdEntries(code, 'subclass'),
        fetchAllSrdEntries(code, 'species'),
        fetchAllSrdEntries(code, 'subspecies'),
        fetchAllSrdEntries(code, 'background'),
        fetchAllSrdEntries(code, 'feat'),
        fetchAllSrdEntries(code, 'spell'),
        fetchAllSrdEntries(code, 'equipment'),
      ])
    if (draft.value && draft.value.system !== code) return
    srd.value = {
      classes,
      subclasses,
      species,
      subspecies,
      backgrounds,
      feats,
      spells,
      equipment,
    }
  } catch (error) {
    if (draft.value && draft.value.system !== code) return
    srdError.value = describeError(error) || 'Не удалось загрузить справочник'
  } finally {
    if (!draft.value || draft.value.system === code) srdLoading.value = false
  }
}

function retrySrd(): void {
  if (!draft.value) return
  void loadSrd(draft.value.system)
}

function cancelSaveTimer(): void {
  if (saveTimer !== null) {
    window.clearTimeout(saveTimer)
    saveTimer = null
  }
}

function persistNow(): void {
  if (!draft.value || !savingEnabled.value) return
  cancelSaveTimer()
  saveWizardDraft(draft.value)
}

function scheduleSave(): void {
  if (!savingEnabled.value) return
  cancelSaveTimer()
  saveTimer = window.setTimeout(() => {
    saveTimer = null
    if (!draft.value || !savingEnabled.value) return
    saveWizardDraft(draft.value)
  }, 300)
}

function continueDraft(): void {
  if (!draft.value) return
  const list = steps.value
  if (!list.includes(draft.value.step)) {
    draft.value.step = list[list.length - 1] ?? 'finish'
  }
  resumeOpen.value = false
  savedDraftSummary.value = null
  ready.value = true
  maxVisited.value = Math.max(0, list.indexOf(draft.value.step))
  persistNow()
  ui.info('Черновик восстановлен')
}

function restartDraft(): void {
  if (!draft.value || !auth.user) return
  const system = draft.value.system
  clearWizardDraft(auth.user.id, system)
  cancelSaveTimer()
  draft.value = createEmptyDraft(auth.user.id, system)
  savedDraftSummary.value = null
  resumeOpen.value = false
  ready.value = true
  maxVisited.value = 0
  createError.value = ''
  createFieldErrors.value = {}
}

function changeSystem(next: DndRulesetCode): void {
  if (!draft.value || creating.value) return
  const userId = draft.value.user_id
  persistNow()
  const stored = loadWizardDraft(userId, next)
  const nextDraft = stored ?? createEmptyDraft(userId, next)
  nextDraft.step = 'system'
  draft.value = nextDraft
  ready.value = true
  maxVisited.value = 0
  createError.value = ''
  createFieldErrors.value = {}
  cancelSaveTimer()
  void router.replace({ name: 'characterWizard', query: { ...route.query, ruleset: next } })
  void loadSrd(next)
}

function goToStep(step: WizardStepId): void {
  if (!draft.value || creating.value) return
  const index = steps.value.indexOf(step)
  if (index < 0 || index > maxVisited.value) return
  if (draft.value.step === step) return
  draft.value.step = step
  persistNow()
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

function goNext(): void {
  if (!draft.value || creating.value) return
  if (currentValidationError.value) return
  const list = steps.value
  const nextIndex = currentStepIndex.value + 1
  if (nextIndex < list.length) {
    draft.value.step = list[nextIndex]!
    maxVisited.value = Math.max(maxVisited.value, nextIndex)
    persistNow()
    window.scrollTo({ top: 0, behavior: 'smooth' })
    return
  }
  void createCharacter()
}

function goBack(): void {
  if (!draft.value || creating.value) return
  if (currentStepIndex.value <= 0) {
    requestExit()
    return
  }
  const previousIndex = currentStepIndex.value - 1
  draft.value.step = steps.value[previousIndex]!
  persistNow()
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

function skipSpells(): void {
  if (!draft.value) return
  const finishIndex = steps.value.indexOf('finish')
  if (finishIndex >= 0) {
    draft.value.step = 'finish'
    maxVisited.value = Math.max(maxVisited.value, finishIndex)
    persistNow()
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
}

function requestExit(): void {
  if (creating.value) return
  if (!draft.value || !draftHasChanges(draft.value)) {
    if (draft.value) {
      cancelSaveTimer()
      clearWizardDraft(draft.value.user_id, draft.value.system)
    }
    allowLeave.value = true
    void router.push({ name: 'characters' })
    return
  }
  pendingRoute.value = null
  exitOpen.value = true
}

function stayOnPage(): void {
  pendingRoute.value = null
  exitOpen.value = false
}

function confirmExit(): void {
  persistNow()
  exitOpen.value = false
  allowLeave.value = true
  const target = pendingRoute.value
  pendingRoute.value = null
  if (target) void router.push(target)
  else void router.push({ name: 'characters' })
}

async function createCharacter(): Promise<void> {
  if (!draft.value || creating.value) return
  const list = steps.value
  for (const step of list) {
    const error = validateWizardStep(step, draft.value, srd.value)
    if (!error) continue
    if (draft.value.step !== step) {
      draft.value.step = step
      maxVisited.value = Math.max(maxVisited.value, list.indexOf(step))
      persistNow()
    }
    if (step === 'finish') return
    createError.value = `Шаг «${wizardStepTitle(step)}»: ${error}`
    window.scrollTo({ top: 0, behavior: 'smooth' })
    return
  }
  const built = buildWizardCharacter(draft.value, srd.value)
  if (built.errors.length) {
    createError.value = built.errors[0] ?? 'Проверьте заполнение персонажа'
    window.scrollTo({ top: 0, behavior: 'smooth' })
    return
  }
  creating.value = true
  createError.value = ''
  createFieldErrors.value = {}
  const system = draft.value.system
  const userId = draft.value.user_id
  try {
    const detail = await characters.createCharacter(
      system,
      built.name,
      built.data as unknown as Record<string, unknown>,
    )
    finished.value = true
    ready.value = false
    cancelSaveTimer()
    clearWizardDraft(userId, system)
    allowLeave.value = true
    ui.success('Персонаж создан')
    await router.push({ name: 'characterSheet', params: { id: detail.id } })
  } catch (error) {
    if (error instanceof ApiError) {
      createFieldErrors.value = error.fieldErrors
      if (error.status === 409) {
        createError.value = error.message || 'Конфликт при создании персонажа. Попробуйте ещё раз.'
      } else if (error.status === 422) {
        createError.value =
          error.message && error.message !== 'Проверьте заполнение полей'
            ? `Проверьте данные персонажа: ${error.message}`
            : 'Проверьте данные персонажа: сервер отклонил некоторые поля.'
      } else {
        createError.value = describeError(error) || 'Не удалось создать персонажа'
      }
    } else {
      createError.value = describeError(error) || 'Не удалось создать персонажа'
    }
    window.scrollTo({ top: 0, behavior: 'smooth' })
  } finally {
    creating.value = false
  }
}

function formatModifierValue(score: number): string {
  return formatSigned(abilityModifier(score))
}

function stepDescription(step: WizardStepId): string {
  return stepDescriptions[step]
}

function handleBeforeUnload(): void {
  persistNow()
}

watch(
  draft,
  () => {
    if (!savingEnabled.value) return
    createError.value = ''
    createFieldErrors.value = {}
    scheduleSave()
  },
  { deep: true },
)

watch(steps, (list) => {
  if (!draft.value) return
  if (!list.includes(draft.value.step)) {
    draft.value.step = list[list.length - 1] ?? 'finish'
  }
  if (maxVisited.value > list.length - 1) maxVisited.value = list.length - 1
})

onBeforeRouteLeave((to) => {
  if (allowLeave.value) return true
  if (!draft.value || !savingEnabled.value || !draftHasChanges(draft.value)) return true
  pendingRoute.value = to
  exitOpen.value = true
  return false
})

onMounted(() => {
  if (isNonDndPlaceholder()) return
  initDraft()
  const system = draft.value?.system ?? initialSystem.value
  window.addEventListener('beforeunload', handleBeforeUnload)
  void loadSrd(system)
})

onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', handleBeforeUnload)
  if (savingEnabled.value && draft.value) {
    persistNow()
  } else {
    cancelSaveTimer()
  }
})
</script>

<template>
  <AppShell wide>
    <!-- Daggerheart placeholder: Stage 4 is out of scope. -->
    <div v-if="!isDndWizard" class="space-y-4 sm:space-y-5">
      <RouterLink class="btn btn-ghost btn-sm -ml-2" :to="{ name: 'characters' }">
        <span aria-hidden="true">←</span>
        <span>{{ t('wizard.back') }}</span>
      </RouterLink>

      <section class="card flex flex-col items-center px-5 py-10 text-center sm:py-14">
        <h1 class="text-xl font-semibold tracking-tight">{{ t('wizard.title') }}</h1>
        <p class="mt-2 max-w-lg text-sm leading-relaxed text-muted">{{ t('wizard.text') }}</p>
        <p class="mt-3 text-xs font-semibold uppercase tracking-[0.14em] text-accent">
          {{ t('wizard.selectedRuleset', { ruleset: t(rulesetLabelKey('daggerheart')) }) }}
        </p>
        <RouterLink class="btn btn-secondary mt-5" :to="{ name: 'characters' }">
          {{ t('wizard.back') }}
        </RouterLink>
      </section>
    </div>

    <div v-else class="space-y-4 pb-28 lg:pb-0">
      <header class="flex flex-wrap items-start justify-between gap-3">
        <div class="min-w-0">
          <button
            type="button"
            class="btn btn-ghost btn-sm -ml-2"
            :disabled="creating"
            @click="goBack"
          >
            <span aria-hidden="true">←</span>
            <span>Назад</span>
          </button>
          <h1 class="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
            Новый персонаж
          </h1>
          <p v-if="draft" class="mt-0.5 text-sm text-muted">
            {{ t(rulesetLabelKey(draft.system)) }}
            · Шаг {{ currentStepIndex + 1 }} из {{ steps.length }} · {{ currentStepTitle }}
          </p>
        </div>
        <span
          v-if="draft"
          class="rounded-chip border border-line bg-raised px-2.5 py-1 text-xs font-semibold text-muted"
        >
          {{ t(rulesetShortLabelKey(draft.system)) }}
        </span>
      </header>

      <div v-if="srdError" class="banner banner-danger" role="alert">
        <div class="min-w-0 flex-1">
          <p class="font-semibold">Не удалось загрузить справочник</p>
          <p class="mt-0.5 text-xs opacity-80">{{ srdError }}</p>
        </div>
        <button
          type="button"
          class="btn btn-secondary btn-sm shrink-0"
          :disabled="srdLoading"
          @click="retrySrd"
        >
          Повторить
        </button>
      </div>

      <div v-else-if="srdLoading || !draft" class="card space-y-4" aria-busy="true">
        <div class="space-y-2">
          <div class="skeleton h-6 w-1/3"></div>
          <div class="skeleton h-3 w-2/3"></div>
        </div>
        <div class="grid gap-3 sm:grid-cols-2">
          <div class="skeleton h-28 w-full"></div>
          <div class="skeleton h-28 w-full"></div>
          <div class="skeleton h-28 w-full"></div>
          <div class="skeleton h-28 w-full"></div>
        </div>
        <p class="text-center text-xs text-muted">Загружаем справочник SRD…</p>
      </div>

      <template v-else>
        <div v-if="createError || Object.keys(createFieldErrors).length" class="banner banner-danger" role="alert">
          <div class="min-w-0 flex-1">
            <p class="font-semibold">{{ createError || 'Не удалось создать персонажа' }}</p>
            <ul
              v-if="Object.keys(createFieldErrors).length"
              class="mt-1 list-inside list-disc space-y-0.5 text-xs"
            >
              <li v-for="(message, field) in createFieldErrors" :key="field">
                {{ message }}
              </li>
            </ul>
          </div>
          <button
            type="button"
            class="btn btn-ghost btn-sm shrink-0"
            aria-label="Скрыть ошибку"
            @click="createError = ''; createFieldErrors = {}"
          >
            ✕
          </button>
        </div>

        <div class="grid items-start gap-4 lg:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-[220px_minmax(0,1fr)_220px]">
          <!-- Desktop vertical stepper -->
          <aside class="hidden lg:block lg:sticky lg:top-20">
            <nav class="card p-3" aria-label="Шаги мастера">
              <ol class="space-y-1">
                <li v-for="(step, index) in steps" :key="step">
                  <button
                    type="button"
                    class="flex min-h-[40px] w-full items-center gap-2 rounded-control px-2.5 py-2 text-left text-sm transition-colors"
                    :class="
                      index === currentStepIndex
                        ? 'bg-accent/15 font-semibold text-accent'
                        : index < currentStepIndex
                          ? 'text-ink hover:bg-raised'
                          : 'text-muted'
                    "
                    :disabled="index > maxVisited || creating"
                    :aria-current="index === currentStepIndex ? 'step' : undefined"
                    @click="goToStep(step)"
                  >
                    <span
                      class="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold"
                      :class="
                        index === currentStepIndex
                          ? 'border-accent bg-accent text-accent-contrast'
                          : index < currentStepIndex
                            ? 'border-success-line bg-success-soft text-success'
                            : 'border-line text-muted'
                      "
                      aria-hidden="true"
                    >
                      {{ index < currentStepIndex ? '✓' : index + 1 }}
                    </span>
                    <span class="min-w-0 flex-1 truncate">{{ wizardStepTitle(step) }}</span>
                  </button>
                </li>
              </ol>
              <div class="mt-3 border-t border-line pt-3 text-xs text-muted">
                <p class="font-semibold text-ink">Итог: уровень 1</p>
                <p class="mt-0.5">{{ classLine || 'Класс не выбран' }}</p>
                <p v-if="speciesLine" class="mt-0.5">{{ speciesLine }}</p>
                <p v-if="backgroundEntry" class="mt-0.5">{{ backgroundEntry.name }}</p>
              </div>
            </nav>
          </aside>

          <div class="min-w-0 space-y-3">
            <!-- Mobile progress -->
            <div class="card space-y-2 p-3 lg:hidden">
              <div class="flex items-center justify-between gap-2 text-xs">
                <span class="min-w-0 truncate font-semibold">{{ currentStepTitle }}</span>
                <span class="shrink-0 text-muted">
                  Шаг {{ currentStepIndex + 1 }} из {{ steps.length }}
                </span>
              </div>
              <div
                class="h-2 overflow-hidden rounded-full bg-raised"
                role="progressbar"
                :aria-valuenow="currentStepIndex + 1"
                :aria-valuemin="1"
                :aria-valuemax="steps.length"
                :aria-label="`Шаг ${currentStepIndex + 1} из ${steps.length}`"
              >
                <div
                  class="h-full rounded-full bg-accent transition-all"
                  :style="{ width: `${progressPercent}%` }"
                ></div>
              </div>
            </div>

            <section class="card space-y-4">
              <div>
                <p class="text-xs font-semibold uppercase tracking-[0.12em] text-muted">
                  Шаг {{ currentStepIndex + 1 }} из {{ steps.length }}
                </p>
                <h2 class="mt-1 text-lg font-semibold sm:text-xl">{{ currentStepTitle }}</h2>
                <p class="mt-1 text-sm leading-relaxed text-muted">
                  {{ stepDescription(currentStep) }}
                </p>
              </div>

              <WizardStepSystem
                v-if="currentStep === 'system'"
                :draft="draft"
                @change-system="changeSystem"
              />
              <WizardStepClass
                v-else-if="currentStep === 'class'"
                :draft="draft"
                :srd="srd"
              />
              <WizardStepSpecies
                v-else-if="currentStep === 'species'"
                :draft="draft"
                :srd="srd"
              />
              <WizardStepBackground
                v-else-if="currentStep === 'background'"
                :draft="draft"
                :srd="srd"
              />
              <WizardStepAbilities
                v-else-if="currentStep === 'abilities'"
                :draft="draft"
                :srd="srd"
              />
              <WizardStepSkills
                v-else-if="currentStep === 'skills'"
                :draft="draft"
                :srd="srd"
              />
              <WizardStepEquipment
                v-else-if="currentStep === 'equipment'"
                :draft="draft"
                :srd="srd"
              />
              <WizardStepSpells
                v-else-if="currentStep === 'spells'"
                :draft="draft"
                :srd="srd"
                @skip="skipSpells"
              />
              <WizardStepFinish
                v-else
                :draft="draft"
                :srd="srd"
                @create="createCharacter"
              />
            </section>
          </div>

          <!-- Future character summary on xl -->
          <aside class="hidden xl:block xl:sticky xl:top-20">
            <div class="card space-y-3 p-4">
              <p class="text-xs font-semibold uppercase tracking-[0.12em] text-muted">
                Будущий персонаж
              </p>
              <div class="flex items-center gap-2.5">
                <AvatarBadge
                  :name="draft.name || '?'"
                  :color="draft.avatar_color"
                  size="md"
                />
                <div class="min-w-0">
                  <p class="truncate text-sm font-semibold">{{ draft.name.trim() || 'Без имени' }}</p>
                  <p class="truncate text-xs text-muted">
                    {{ classLine || 'Класс не выбран' }}
                  </p>
                </div>
              </div>
              <div class="space-y-1 text-xs">
                <p>
                  <span class="text-muted">Вид:</span>
                  {{ speciesLine || '—' }}
                </p>
                <p>
                  <span class="text-muted">Предыстория:</span>
                  {{ backgroundEntry?.name || '—' }}
                </p>
                <p>
                  <span class="text-muted">Уровень:</span> 1
                </p>
              </div>
              <div v-if="summaryAbilities" class="grid grid-cols-3 gap-1.5">
                <div
                  v-for="key in ABILITY_KEYS"
                  :key="key"
                  class="rounded-control border border-line bg-raised/40 px-1.5 py-1 text-center"
                >
                  <p class="text-[9px] font-bold uppercase tracking-wide text-muted">{{ key }}</p>
                  <p class="text-sm font-semibold tabular-nums">{{ summaryAbilities[key] }}</p>
                  <p class="text-[9px] text-muted">{{ formatModifierValue(summaryAbilities[key]) }}</p>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </template>
    </div>

    <!-- Sticky / fixed navigation panel -->
    <div
      v-if="isDndWizard && draft && !srdError && !srdLoading && ready"
      class="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 px-4 pt-2.5 backdrop-blur lg:sticky lg:bottom-0 lg:z-10 lg:mt-4 lg:rounded-card lg:border lg:px-4"
      style="padding-bottom: max(10px, env(safe-area-inset-bottom))"
    >
      <div class="mx-auto flex max-w-7xl items-center gap-3">
        <button
          type="button"
          class="btn btn-secondary shrink-0"
          :disabled="creating"
          @click="goBack"
        >
          Назад
        </button>
        <div class="min-w-0 flex-1 text-center">
          <p class="text-xs font-semibold text-muted">
            Шаг {{ currentStepIndex + 1 }} из {{ steps.length }} · {{ currentStepTitle }}
          </p>
          <p
            v-if="currentValidationError"
            class="mt-0.5 truncate text-[11px] text-warning"
            role="status"
          >
            {{ currentValidationError }}
          </p>
        </div>
        <button
          v-if="currentStep === 'finish'"
          type="button"
          class="btn btn-primary shrink-0"
          :disabled="!canProceed"
          @click="createCharacter"
        >
          <span v-if="creating" class="spinner" aria-hidden="true"></span>
          <span>{{ creating ? 'Создаём…' : 'Создать персонажа' }}</span>
        </button>
        <button
          v-else
          type="button"
          class="btn btn-primary shrink-0"
          :disabled="!canProceed"
          @click="goNext"
        >
          <span>Далее</span>
          <span aria-hidden="true">→</span>
        </button>
      </div>
    </div>

    <!-- Resume draft dialog -->
    <BaseDialog
      v-if="resumeOpen && !srdLoading && !srdError"
      :open="true"
      title="Найден черновик"
      size="sm"
      @close="continueDraft"
    >
      <p class="text-sm leading-relaxed text-muted">
        В мастере сохранён черновик персонажа. Продолжить с того же места или начать заново?
      </p>
      <dl class="mt-3 space-y-1.5 rounded-control border border-line bg-raised/40 p-3 text-xs">
        <div class="flex justify-between gap-3">
          <dt class="text-muted">Система</dt>
          <dd class="text-right font-medium">{{ resumeSystemLabel }}</dd>
        </div>
        <div class="flex justify-between gap-3">
          <dt class="text-muted">Шаг</dt>
          <dd class="text-right font-medium">
            Шаг {{ resumeStepNumber }} из {{ resumeTotalSteps }} — {{ resumeStepLabel }}
          </dd>
        </div>
        <div v-if="resumeDate" class="flex justify-between gap-3">
          <dt class="text-muted">Дата</dt>
          <dd class="text-right font-medium">{{ resumeDate }}</dd>
        </div>
      </dl>
      <template #footer>
        <div class="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <button type="button" class="btn btn-secondary" @click="restartDraft">
            Начать заново
          </button>
          <button type="button" class="btn btn-primary" @click="continueDraft">
            Продолжить с шага {{ resumeStepNumber }}
          </button>
        </div>
      </template>
    </BaseDialog>

    <!-- Exit confirmation dialog -->
    <BaseDialog
      v-if="exitOpen"
      :open="true"
      title="Выйти из мастера?"
      size="sm"
      @close="stayOnPage"
    >
      <p class="text-sm leading-relaxed text-muted">
        Черновик сохранится на этом устройстве. Вы сможете продолжить создание персонажа позже.
      </p>
      <template #footer>
        <div class="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <button type="button" class="btn btn-secondary" @click="stayOnPage">
            Остаться
          </button>
          <button type="button" class="btn btn-primary" @click="confirmExit">
            Выйти
          </button>
        </div>
      </template>
    </BaseDialog>

    <!-- Hidden field to keep server field error computed referenced for accessibility notices -->
    <span v-if="false" aria-hidden="true">{{ serverNameError }}</span>
  </AppShell>
</template>
