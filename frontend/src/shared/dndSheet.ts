import { computed as vueComputed, isRef, ref, watch, type Ref } from 'vue'

import { ApiError, api, describeError } from './api'
import { normalizeDndData, type DndComputed, type DndSheet, type RuleError } from './dnd'
import type { CharacterDetail, RulesetCode } from './types'

export type SheetSaveState = 'saved' | 'dirty' | 'saving' | 'error' | 'conflict'

export interface CalculateResponse {
  computed: Record<string, unknown>
  errors: RuleError[]
}

export interface DndSheetEditor {
  character: Ref<CharacterDetail | null>
  data: Ref<DndSheet | null>
  computed: Ref<DndComputed | null>
  name: Ref<string>
  ruleErrors: Ref<RuleError[]>
  fieldErrors: Ref<Record<string, string>>
  saveState: Ref<SheetSaveState>
  dirty: Ref<boolean>
  saving: Ref<boolean>
  previewing: Ref<boolean>
  previewError: Ref<string>
  saveError: Ref<string>
  loadError: Ref<string>
  missing: Ref<boolean>
  loading: Ref<boolean>
  conflictOpen: Ref<boolean>
  version: Ref<number>
  load: () => Promise<boolean>
  save: () => Promise<boolean>
  reloadLatest: () => Promise<boolean>
  retryPreview: () => Promise<void>
  dismissConflict: () => void
  dispose: () => void
}

export function serializeSheet(data: DndSheet): string {
  return JSON.stringify(data)
}

export function fieldErrorsFromPaths(errors: RuleError[]): Record<string, string> {
  const map: Record<string, string> = {}
  for (const issue of errors) {
    if (issue.path && !map[issue.path]) map[issue.path] = issue.message
  }
  return map
}

export function useDndSheet(
  characterId: string,
  rulesetCodeInput: RulesetCode | Ref<RulesetCode>,
): DndSheetEditor {
  const rulesetCode = isRef(rulesetCodeInput) ? rulesetCodeInput : ref(rulesetCodeInput)
  const character = ref<CharacterDetail | null>(null)
  const data = ref<DndSheet | null>(null)
  const computed = ref<DndComputed | null>(null)
  const name = ref('')
  const ruleErrors = ref<RuleError[]>([])
  const fieldErrors = ref<Record<string, string>>({})
  const saving = ref(false)
  const previewing = ref(false)
  const previewError = ref('')
  const saveError = ref('')
  const loadError = ref('')
  const missing = ref(false)
  const loading = ref(false)
  const conflictOpen = ref(false)
  const version = ref(1)
  const conflict = ref(false)
  const errorState = ref(false)

  let baselineData = ''
  let baselineName = ''
  let previewedSnapshot = ''
  let previewTimer: number | null = null
  let previewSeq = 0
  let saveSeq = 0
  let disposed = false

  const dirty = vueComputed(() => {
    if (!data.value) return false
    return name.value.trim() !== baselineName || serializeSheet(data.value) !== baselineData
  })

  const saveState = vueComputed<SheetSaveState>(() => {
    if (saving.value) return 'saving'
    if (conflict.value) return 'conflict'
    if (errorState.value) return 'error'
    if (dirty.value) return 'dirty'
    return 'saved'
  })

  function clearPreviewTimer(): void {
    if (previewTimer !== null) {
      window.clearTimeout(previewTimer)
      previewTimer = null
    }
  }

  function applyServer(detail: CharacterDetail): void {
    const normalized = normalizeDndData(detail.data)
    character.value = detail
    data.value = normalized
    computed.value = (detail.computed as unknown as DndComputed) ?? null
    name.value = detail.name
    version.value = detail.version
    baselineData = serializeSheet(normalized)
    baselineName = detail.name.trim()
    previewedSnapshot = baselineData
    ruleErrors.value = []
    fieldErrors.value = {}
    saveError.value = ''
    previewError.value = ''
    errorState.value = false
    conflict.value = false
    conflictOpen.value = false
  }

  async function load(): Promise<boolean> {
    loading.value = true
    loadError.value = ''
    missing.value = false
    try {
      const detail = await api.get<CharacterDetail>(
        `/characters/${encodeURIComponent(characterId)}`,
      )
      if (disposed) return false
      applyServer(detail)
      return true
    } catch (error) {
      if (disposed) return false
      if (error instanceof ApiError && error.status === 404) {
        missing.value = true
      } else {
        loadError.value = describeError(error)
      }
      return false
    } finally {
      if (!disposed) loading.value = false
    }
  }

  async function runPreview(): Promise<void> {
    if (disposed || !data.value) return
    const snapshot = serializeSheet(data.value)
    if (snapshot === previewedSnapshot) return
    const seq = ++previewSeq
    previewing.value = true
    try {
      const response = await api.post<CalculateResponse>(
        `/rulesets/${encodeURIComponent(rulesetCode.value)}/calculate`,
        { data: data.value },
      )
      if (disposed || seq !== previewSeq) return
      ruleErrors.value = Array.isArray(response.errors) ? response.errors : []
      fieldErrors.value = fieldErrorsFromPaths(ruleErrors.value)
      if (response.computed && Object.keys(response.computed).length > 0) {
        computed.value = response.computed as unknown as DndComputed
      }
      previewedSnapshot = snapshot
      previewError.value = ''
    } catch (error) {
      if (disposed || seq !== previewSeq) return
      previewError.value = describeError(error)
    } finally {
      if (!disposed && seq === previewSeq) previewing.value = false
    }
  }

  watch(
    data,
    () => {
      if (!data.value || disposed) return
      clearPreviewTimer()
      previewTimer = window.setTimeout(() => {
        previewTimer = null
        void runPreview()
      }, 200)
    },
    { deep: true },
  )

  async function save(): Promise<boolean> {
    if (disposed || !data.value || !character.value || saving.value) return false
    if (!name.value.trim()) {
      fieldErrors.value = { ...fieldErrors.value, name: 'Введите имя персонажа' }
      saveError.value = 'Введите имя персонажа'
      errorState.value = true
      return false
    }
    const seq = ++saveSeq
    saving.value = true
    saveError.value = ''
    errorState.value = false
    clearPreviewTimer()
    try {
      const updated = await api.put<CharacterDetail>(
        `/characters/${encodeURIComponent(characterId)}`,
        {
          version: version.value,
          name: name.value.trim(),
          data: data.value,
        },
        { headers: { 'If-Match': `"v${version.value}"` } },
      )
      if (disposed || seq !== saveSeq) return false
      applyServer(updated)
      return true
    } catch (error) {
      if (disposed || seq !== saveSeq) return false
      if (error instanceof ApiError) {
        if (error.status === 409) {
          conflict.value = true
          conflictOpen.value = true
          return false
        }
        if (error.status === 404) {
          missing.value = true
          return false
        }
        if (error.status === 422) {
          fieldErrors.value = { ...error.fieldErrors }
          const messages = Array.from(new Set(Object.values(error.fieldErrors)))
          saveError.value = messages.length
            ? `Проверьте поля: ${messages.join('; ')}`
            : error.message || 'Проверьте заполнение полей'
          errorState.value = true
          return false
        }
        if (error.isUnavailable) {
          saveError.value =
            'Сервис временно недоступен. Несохранённые изменения остались на этой странице — попробуйте сохранить ещё раз.'
          errorState.value = true
          return false
        }
        saveError.value = describeError(error)
        errorState.value = true
        return false
      }
      saveError.value = describeError(error)
      errorState.value = true
      return false
    } finally {
      if (!disposed && seq === saveSeq) saving.value = false
    }
  }

  async function reloadLatest(): Promise<boolean> {
    conflict.value = false
    conflictOpen.value = false
    return load()
  }

  async function retryPreview(): Promise<void> {
    previewedSnapshot = ''
    await runPreview()
  }

  function dismissConflict(): void {
    conflictOpen.value = false
    conflict.value = true
    errorState.value = false
  }

  function dispose(): void {
    disposed = true
    clearPreviewTimer()
  }

  return {
    character,
    data,
    computed,
    name,
    ruleErrors,
    fieldErrors,
    saveState,
    dirty,
    saving,
    previewing,
    previewError,
    saveError,
    loadError,
    missing,
    loading,
    conflictOpen,
    version,
    load,
    save,
    reloadLatest,
    retryPreview,
    dismissConflict,
    dispose,
  }
}
