const THEME_KEY_PREFIXES = ['dashcraft:theme:', 'dashcraft:theme-colors:'] as const
const SAVED_LAYOUTS_KEY = 'dashcraft_saved_custom_layouts'

function getStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

/** Menyalin tema dashboard ke dashboard hasil duplikasi. */
export function copyDashboardThemePreferences(fromId: string, toId: string): void {
  const storage = getStorage()
  if (!storage) return
  try {
    for (const prefix of THEME_KEY_PREFIXES) {
      const value = storage.getItem(`${prefix}${fromId}`)
      if (value !== null) storage.setItem(`${prefix}${toId}`, value)
    }
  } catch {
    // Penyimpanan penuh atau diblokir: dashboard salinan memakai tema bawaan.
  }
}

/** Menghapus tema milik dashboard yang sudah dihapus. */
export function removeDashboardThemePreferences(dashboardId: string): void {
  const storage = getStorage()
  if (!storage) return
  try {
    for (const prefix of THEME_KEY_PREFIXES) storage.removeItem(`${prefix}${dashboardId}`)
  } catch {
    // Diabaikan: kunci yatim tidak merusak apa pun.
  }
}

/** Menghapus semua tema dan preset layout tersimpan (dipakai oleh "Hapus seluruh data lokal"). */
export function clearLocalPreferences(): void {
  const storage = getStorage()
  if (!storage) return
  try {
    const keys: string[] = []
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index)
      if (key && (key === SAVED_LAYOUTS_KEY || THEME_KEY_PREFIXES.some((prefix) => key.startsWith(prefix)))) {
        keys.push(key)
      }
    }
    keys.forEach((key) => storage.removeItem(key))
  } catch {
    // Diabaikan.
  }
}
