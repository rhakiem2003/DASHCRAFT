import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearLocalPreferences,
  copyDashboardThemePreferences,
  removeDashboardThemePreferences,
} from '@/services/local-preferences.service'

function createFakeStorage() {
  const data = new Map<string, string>()
  return {
    get length() {
      return data.size
    },
    clear: () => data.clear(),
    getItem: (key: string) => data.get(key) ?? null,
    key: (index: number) => Array.from(data.keys())[index] ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value)
    },
    removeItem: (key: string) => {
      data.delete(key)
    },
  }
}

let storage: ReturnType<typeof createFakeStorage>

beforeEach(() => {
  storage = createFakeStorage()
  vi.stubGlobal('window', { localStorage: storage })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('local preferences', () => {
  it('menyalin tema dan warna tema ke dashboard baru', () => {
    storage.setItem('dashcraft:theme:a', 'green')
    storage.setItem('dashcraft:theme-colors:a', '{"accent":"#112233"}')
    copyDashboardThemePreferences('a', 'b')
    expect(storage.getItem('dashcraft:theme:b')).toBe('green')
    expect(storage.getItem('dashcraft:theme-colors:b')).toBe('{"accent":"#112233"}')
  })

  it('tidak membuat kunci bila dashboard sumber tidak punya tema', () => {
    copyDashboardThemePreferences('a', 'b')
    expect(storage.length).toBe(0)
  })

  it('menghapus tema satu dashboard saja', () => {
    storage.setItem('dashcraft:theme:a', 'green')
    storage.setItem('dashcraft:theme:b', 'blue')
    removeDashboardThemePreferences('a')
    expect(storage.getItem('dashcraft:theme:a')).toBeNull()
    expect(storage.getItem('dashcraft:theme:b')).toBe('blue')
  })

  it('membersihkan tema dan preset layout tanpa menyentuh kunci lain', () => {
    storage.setItem('dashcraft:theme:a', 'green')
    storage.setItem('dashcraft:theme-colors:a', '{}')
    storage.setItem('dashcraft_saved_custom_layouts', '[]')
    storage.setItem('kunci-lain', 'tetap')
    clearLocalPreferences()
    expect(storage.length).toBe(1)
    expect(storage.getItem('kunci-lain')).toBe('tetap')
  })
})
