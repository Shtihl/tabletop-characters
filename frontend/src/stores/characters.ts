import { defineStore } from 'pinia'

import { ApiError, api, describeError } from '@/shared/api'
import type {
  CharacterDetail,
  CharacterListItem,
  CharacterListStatus,
  CharacterSort,
  CharactersPageResponse,
  RulesetCode,
} from '@/shared/types'

interface CharactersState {
  items: CharacterListItem[]
  total: number
  loaded: boolean
  loading: boolean
  error: string | null
  actionError: string | null
  q: string
  ruleset: RulesetCode | null
  status: CharacterListStatus
  sort: CharacterSort
  requestSeq: number
  lastArchived: { item: CharacterListItem; index: number; total: number } | null
}

const DEFAULT_STATUS: CharacterListStatus = 'active'
const DEFAULT_SORT: CharacterSort = 'updated'

function toListItem(detail: CharacterListItem): CharacterListItem {
  return {
    id: detail.id,
    ruleset_code: detail.ruleset_code,
    name: detail.name,
    summary: detail.summary,
    version: detail.version,
    status: detail.status,
    created_at: detail.created_at,
    updated_at: detail.updated_at,
    archived_at: detail.archived_at,
  }
}

function normalize(value: string): string {
  return value.trim().toLowerCase()
}

export const useCharactersStore = defineStore('characters', {
  state: (): CharactersState => ({
    items: [],
    total: 0,
    loaded: false,
    loading: false,
    error: null,
    actionError: null,
    q: '',
    ruleset: null,
    status: DEFAULT_STATUS,
    sort: DEFAULT_SORT,
    requestSeq: 0,
    lastArchived: null,
  }),
  getters: {
    hasNarrowingFilters(state): boolean {
      return Boolean(
        state.q.trim() ||
          state.ruleset ||
          state.status !== DEFAULT_STATUS ||
          state.sort !== DEFAULT_SORT,
      )
    },
    filterBadgeCount(state): number {
      let count = 0
      if (state.status !== DEFAULT_STATUS) count += 1
      if (state.sort !== DEFAULT_SORT) count += 1
      return count
    },
  },
  actions: {
    reset(): void {
      this.requestSeq += 1
      this.items = []
      this.total = 0
      this.loaded = false
      this.loading = false
      this.error = null
      this.actionError = null
      this.q = ''
      this.ruleset = null
      this.status = DEFAULT_STATUS
      this.sort = DEFAULT_SORT
      this.lastArchived = null
    },

    setActionError(message: string): void {
      this.actionError = message
    },

    clearActionError(): void {
      this.actionError = null
    },

    matchesCurrentFilters(item: CharacterListItem): boolean {
      if (this.status !== 'all' && item.status !== this.status) return false
      if (this.ruleset && item.ruleset_code !== this.ruleset) return false
      const query = normalize(this.q)
      if (!query) return true
      if (normalize(item.name).includes(query)) return true
      return item.summary.classes.some((entry) => normalize(entry.name).includes(query))
    },

    async load(): Promise<void> {
      const seq = ++this.requestSeq
      this.loading = true
      this.error = null
      const params = new URLSearchParams({
        status: this.status,
        sort: this.sort,
        page: '1',
        page_size: '100',
      })
      if (this.ruleset) params.set('ruleset', this.ruleset)
      const query = this.q.trim()
      if (query) params.set('q', query)
      try {
        const payload = await api.get<CharactersPageResponse>(`/characters?${params.toString()}`)
        if (seq !== this.requestSeq) return
        this.items = payload.items
        this.total = payload.total
        this.loaded = true
        this.loading = false
      } catch (error) {
        if (seq !== this.requestSeq) return
        this.loading = false
        this.error = describeError(error)
      }
    },

    async setQuery(value: string): Promise<void> {
      if (this.q === value) return
      this.q = value
      await this.load()
    },

    async setRuleset(value: RulesetCode | null): Promise<void> {
      if (this.ruleset === value) return
      this.ruleset = value
      await this.load()
    },

    async setStatus(value: CharacterListStatus): Promise<void> {
      if (this.status === value) return
      this.status = value
      await this.load()
    },

    async setSort(value: CharacterSort): Promise<void> {
      if (this.sort === value) return
      this.sort = value
      await this.load()
    },

    async resetFilters(): Promise<void> {
      this.q = ''
      this.ruleset = null
      this.status = DEFAULT_STATUS
      this.sort = DEFAULT_SORT
      await this.load()
    },

    async createCharacter(
      rulesetCode: RulesetCode,
      name: string,
      data?: Record<string, unknown>,
    ): Promise<CharacterDetail> {
      const payload: Record<string, unknown> = {
        ruleset_code: rulesetCode,
        name: name.trim(),
      }
      if (data !== undefined) payload.data = data
      const detail = await api.post<CharacterDetail>('/characters', payload)
      const item = toListItem(detail)
      if (this.loaded && this.matchesCurrentFilters(item) && !this.items.some((c) => c.id === item.id)) {
        if (this.sort === 'name') {
          this.items.push(item)
          this.items.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()))
        } else {
          this.items.unshift(item)
        }
        this.total += 1
      }
      return detail
    },

    async getCharacter(id: string): Promise<CharacterDetail> {
      return api.get<CharacterDetail>(`/characters/${encodeURIComponent(id)}`)
    },

    async renameCharacter(id: string, name: string): Promise<CharacterDetail> {
      try {
        const updated = await api.patch<CharacterDetail>(
          `/characters/${encodeURIComponent(id)}`,
          { name: name.trim() },
        )
        const item = toListItem(updated)
        const index = this.items.findIndex((entry) => entry.id === id)
        if (this.matchesCurrentFilters(item)) {
          if (index >= 0) {
            this.items.splice(index, 1, item)
          } else {
            this.items.unshift(item)
            this.total += 1
          }
        } else if (index >= 0) {
          this.items.splice(index, 1)
          this.total = Math.max(0, this.total - 1)
        }
        return updated
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          this._removeLocal(id)
        }
        throw error
      }
    },

    async archiveCharacter(id: string): Promise<CharacterDetail> {
      const index = this.items.findIndex((entry) => entry.id === id)
      if (index < 0) {
        const detail = await api.post<CharacterDetail>(
          `/characters/${encodeURIComponent(id)}/archive`,
        )
        this.lastArchived = { item: toListItem(detail), index: 0, total: this.total }
        return detail
      }
      const snapshot: CharacterListItem = { ...this.items[index]!, summary: { ...this.items[index]!.summary } }
      const previousTotal = this.total
      const inAllView = this.status === 'all'
      this.lastArchived = { item: snapshot, index, total: previousTotal }
      if (inAllView) {
        this.items.splice(index, 1, {
          ...snapshot,
          status: 'archived',
          archived_at: new Date().toISOString(),
        })
      } else {
        this.items.splice(index, 1)
        this.total = Math.max(0, this.total - 1)
      }
      try {
        const updated = await api.post<CharacterDetail>(
          `/characters/${encodeURIComponent(id)}/archive`,
        )
        const item = toListItem(updated)
        if (inAllView) {
          const currentIndex = this.items.findIndex((entry) => entry.id === id)
          if (currentIndex >= 0) this.items.splice(currentIndex, 1, item)
        }
        this.lastArchived = { item, index, total: previousTotal }
        return updated
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          if (inAllView) {
            const currentIndex = this.items.findIndex((entry) => entry.id === id)
            if (currentIndex >= 0) this.items.splice(currentIndex, 1)
            this.total = Math.max(0, this.total - 1)
          }
          this.lastArchived = null
          throw error
        }
        if (inAllView) {
          const currentIndex = this.items.findIndex((entry) => entry.id === id)
          if (currentIndex >= 0) this.items.splice(currentIndex, 1, snapshot)
        } else {
          const insertAt = Math.min(index, this.items.length)
          this.items.splice(insertAt, 0, snapshot)
          this.total = previousTotal
        }
        this.lastArchived = null
        throw error
      }
    },

    async restoreCharacter(id: string): Promise<CharacterDetail> {
      const updated = await api.post<CharacterDetail>(
        `/characters/${encodeURIComponent(id)}/restore`,
      )
      const item = toListItem(updated)
      const currentIndex = this.items.findIndex((entry) => entry.id === id)
      const previous = this.lastArchived?.item.id === id ? this.lastArchived : null
      if (this.status === 'archived') {
        if (currentIndex >= 0) {
          this.items.splice(currentIndex, 1)
          this.total = Math.max(0, this.total - 1)
        }
      } else if (this.matchesCurrentFilters(item)) {
        if (currentIndex >= 0) {
          this.items.splice(currentIndex, 1, item)
        } else {
          const insertAt = Math.min(previous?.index ?? 0, this.items.length)
          this.items.splice(insertAt, 0, item)
          this.total += 1
        }
      } else if (currentIndex >= 0) {
        this.items.splice(currentIndex, 1)
        this.total = Math.max(0, this.total - 1)
      }
      if (previous) this.lastArchived = null
      return updated
    },

    async deleteCharacter(id: string): Promise<void> {
      try {
        await api.delete<void>(`/characters/${encodeURIComponent(id)}`)
        this._removeLocal(id)
        if (this.lastArchived?.item.id === id) this.lastArchived = null
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          this._removeLocal(id)
        }
        throw error
      }
    },

    _removeLocal(id: string): void {
      const index = this.items.findIndex((entry) => entry.id === id)
      if (index < 0) return
      this.items.splice(index, 1)
      this.total = Math.max(0, this.total - 1)
    },
  },
})
