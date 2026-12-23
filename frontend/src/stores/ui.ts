import { defineStore } from 'pinia'

export type ToastKind = 'success' | 'info' | 'error'

export interface Toast {
  id: number
  message: string
  kind: ToastKind
}

let toastSequence = 0

export const useUiStore = defineStore('ui', {
  state: () => ({
    toasts: [] as Toast[],
  }),
  actions: {
    notify(message: string, kind: ToastKind = 'success', timeoutMs = 4200): number {
      const id = ++toastSequence
      this.toasts.push({ id, message, kind })
      if (timeoutMs > 0 && typeof window !== 'undefined') {
        window.setTimeout(() => this.dismiss(id), timeoutMs)
      }
      return id
    },
    success(message: string): number {
      return this.notify(message, 'success')
    },
    info(message: string): number {
      return this.notify(message, 'info', 5200)
    },
    error(message: string): number {
      return this.notify(message, 'error', 6500)
    },
    dismiss(id: number): void {
      this.toasts = this.toasts.filter((toast) => toast.id !== id)
    },
    clear(): void {
      this.toasts = []
    },
  },
})
