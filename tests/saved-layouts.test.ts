import { afterEach, describe, expect, it, vi } from 'vitest'
import { deleteCustomLayout, saveCustomLayout } from '@/services/saved-layouts.service'

function installStorage(initialValue: string | null, shouldFailWrite = false): void {
  const values = new Map<string, string>()
  if (initialValue !== null) values.set('dashcraft_saved_custom_layouts', initialValue)
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (shouldFailWrite) throw new Error('QuotaExceededError: storage quota exceeded')
      values.set(key, value)
    },
    removeItem: (key: string) => values.delete(key),
    clear: () => values.clear(),
    key: (index: number) => [...values.keys()][index] ?? null,
    get length() { return values.size },
  }
  vi.stubGlobal('localStorage', storage as unknown as Storage)
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('saved custom layout persistence', () => {
  it('persists a custom layout before returning it', () => {
    installStorage(null)
    const layout = saveCustomLayout('Penjualan', [{ widgetId: 'chart-1' }])
    expect(layout.name).toBe('Penjualan')
    expect(localStorage.getItem('dashcraft_saved_custom_layouts')).toContain('"Penjualan"')
  })

  it('throws when the browser cannot persist a new layout', () => {
    installStorage(null, true)
    expect(() => saveCustomLayout('Penjualan', [{ widgetId: 'chart-1' }]))
      .toThrow(/storage quota exceeded/i)
  })

  it('throws when the browser cannot persist layout deletion', () => {
    installStorage(JSON.stringify([{ id: 'custom-1', name: 'Penjualan', createdAt: '2026-01-01', widgetPlacements: [] }]), true)
    expect(() => deleteCustomLayout('custom-1')).toThrow(/storage quota exceeded/i)
  })
})
