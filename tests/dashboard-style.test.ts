import { describe, expect, it } from 'vitest'
import type { Dashboard } from '@/domain/dashboard.types'
import { EMPTY_FILTER_STATE } from '@/domain/filter.types'
import type { StoredDashboard } from '@/db/database'
import { toDomainDashboard } from '@/db/stored-records'
import {
  makeCanvasBackgroundStyle,
  makeCanvasGradientPresets,
  makeWidgetCardStyle,
  mixHex,
  sanitizeWidgetCardStyle,
} from '@/services/dashboard-theme.service'

describe('mixHex', () => {
  it('mencampur dua warna hex sesuai bobot', () => {
    expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080')
    expect(mixHex('#1d4ed8', '#ffffff', 0)).toBe('#1d4ed8')
    expect(mixHex('#1d4ed8', '#ffffff', 1)).toBe('#ffffff')
  })
})

describe('makeWidgetCardStyle', () => {
  it('mengembalikan undefined tanpa kustomisasi', () => {
    expect(makeWidgetCardStyle(undefined)).toBeUndefined()
    expect(makeWidgetCardStyle({})).toBeUndefined()
  })

  it('memilih teks terang untuk kartu gelap dan teks gelap untuk kartu terang', () => {
    const dark = makeWidgetCardStyle({ background: '#1e293b' }) as Record<string, string>
    expect(dark.backgroundColor).toBe('#1e293b')
    expect(dark['--card-foreground']).toBe('#f8fafc')
    const light = makeWidgetCardStyle({ background: '#faf6ee' }) as Record<string, string>
    expect(light['--card-foreground']).toBe('#0f172a')
  })

  it('menulis ulang slot chart 1 dan brand agar grafik satu warna mengikuti aksen', () => {
    const style = makeWidgetCardStyle({ accent: '#dc2626' }) as Record<string, string>
    expect(style['--dashboard-chart-1']).toBe('#dc2626')
    expect(style['--brand']).toBe('#dc2626')
  })

  it('mengabaikan nilai warna yang bukan hex valid', () => {
    expect(makeWidgetCardStyle({ background: 'red; }' })).toBeUndefined()
  })
})

describe('makeCanvasBackgroundStyle', () => {
  it('membiarkan tema default tanpa style', () => {
    expect(makeCanvasBackgroundStyle(undefined)).toBeUndefined()
    expect(makeCanvasBackgroundStyle({ kind: 'theme' })).toBeUndefined()
  })

  it('menerapkan warna polos, gradasi, dan gambar', () => {
    expect(makeCanvasBackgroundStyle({ kind: 'solid', color: '#0b1f4d' })).toEqual({ background: '#0b1f4d' })
    const gradient = makeCanvasBackgroundStyle({ kind: 'gradient', from: '#1d4ed8', to: '#ffffff', angle: 120 })
    expect(gradient?.background).toBe('linear-gradient(120deg, #1d4ed8, #ffffff)')
    const image = makeCanvasBackgroundStyle({ kind: 'image', dataUrl: 'data:image/jpeg;base64,abc' })
    expect(image?.backgroundImage).toContain('data:image/jpeg;base64,abc')
    expect(image?.backgroundSize).toBe('cover')
  })

  it('menolak nilai rusak tanpa crash', () => {
    expect(makeCanvasBackgroundStyle({ kind: 'solid', color: 'javascript:alert(1)' })).toBeUndefined()
    expect(makeCanvasBackgroundStyle({ kind: 'image', dataUrl: 'https://example.com/x.png' })).toBeUndefined()
  })
})

describe('sanitizeWidgetCardStyle', () => {
  it('menyaring hanya warna hex valid', () => {
    expect(sanitizeWidgetCardStyle({ background: '#ffffff', accent: 'blue' })).toEqual({ background: '#ffffff' })
    expect(sanitizeWidgetCardStyle({ background: 'red' })).toBeUndefined()
    expect(sanitizeWidgetCardStyle(null)).toBeUndefined()
    expect(sanitizeWidgetCardStyle('teks')).toBeUndefined()
  })
})

describe('makeCanvasGradientPresets', () => {
  it('menghasilkan preset gradasi valid dari warna aksen', () => {
    const presets = makeCanvasGradientPresets('#1d4ed8')
    expect(presets.length).toBeGreaterThanOrEqual(3)
    for (const preset of presets) {
      expect(preset.from).toMatch(/^#[\da-f]{6}$/i)
      expect(preset.to).toMatch(/^#[\da-f]{6}$/i)
    }
  })
})

describe('toDomainDashboard', () => {
  it('membawa background dan insight edits saat memuat dashboard tersimpan', () => {
    const stored: StoredDashboard = {
      id: 'd1',
      name: 'Uji',
      datasetId: 'ds1',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      widgets: [],
      filters: [],
      background: { kind: 'solid', color: '#0b1f4d' },
      insightEdits: { 'finding-0': 'Temuan yang telah diedit' },
      filterState: EMPTY_FILTER_STATE,
      datasetFileName: 'produk.csv',
      rowCount: 2,
    }
    const domain: Dashboard = toDomainDashboard(stored)
    expect(domain.background).toEqual({ kind: 'solid', color: '#0b1f4d' })
    expect(domain.insightEdits).toEqual({ 'finding-0': 'Temuan yang telah diedit' })
  })
})