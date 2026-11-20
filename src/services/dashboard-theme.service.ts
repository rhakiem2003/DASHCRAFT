import type { CSSProperties } from 'react'
import type { DashboardBackground, WidgetCardStyle } from '@/domain/dashboard.types'
import { getContrastRatio } from './color-harmony.service'

export type DashboardThemeColors = {
  accent: string
  background: string
  card: string
  text: string
  charts: string[]
}

export const DASHBOARD_THEME_PRESETS: Record<string, DashboardThemeColors> = {
  blue: {
    accent: '#1d4ed8', background: '#f1f5ff', card: '#ffffff', text: '#0f172a',
    charts: ['#1d4ed8', '#60a5fa', '#f97316', '#7c3aed', '#0e7490', '#dc2626', '#0891b2', '#65a30d', '#c026d3', '#475569'],
  },
  emerald: {
    accent: '#059669', background: '#effaf5', card: '#ffffff', text: '#0f172a',
    charts: ['#059669', '#34d399', '#d97706', '#0e7490', '#65a30d', '#c026d3', '#1d4ed8', '#f97316', '#dc2626', '#475569'],
  },
  slate: {
    accent: '#475569', background: '#f1f5f9', card: '#ffffff', text: '#0f172a',
    charts: ['#334155', '#64748b', '#0f766e', '#7c3aed', '#b45309', '#0369a1', '#dc2626', '#65a30d', '#c026d3', '#0891b2'],
  },
}

const HEX_COLOR = /^#[\da-f]{6}$/i

export function readDashboardThemeColors(dashboardId: string, preset = 'blue'): DashboardThemeColors {
  const fallback = DASHBOARD_THEME_PRESETS[preset] ?? DASHBOARD_THEME_PRESETS.blue!
  if (typeof window === 'undefined') return fallback
  try {
    const stored = window.localStorage.getItem(`dashcraft:theme-colors:${dashboardId}`)
    if (!stored) return fallback
    const parsed = JSON.parse(stored) as Partial<DashboardThemeColors>
    const charts = Array.isArray(parsed.charts) ? parsed.charts.slice(0, 10) : []
    return {
      accent: typeof parsed.accent === 'string' && HEX_COLOR.test(parsed.accent) ? parsed.accent : fallback.accent,
      background: typeof parsed.background === 'string' && HEX_COLOR.test(parsed.background) ? parsed.background : fallback.background,
      card: typeof parsed.card === 'string' && HEX_COLOR.test(parsed.card) ? parsed.card : fallback.card,
      text: typeof parsed.text === 'string' && HEX_COLOR.test(parsed.text) ? parsed.text : fallback.text,
      charts: Array.from({ length: 10 }, (_, index) => typeof charts[index] === 'string' && HEX_COLOR.test(charts[index]!) ? charts[index]! : fallback.charts[index]!),
    }
  } catch {
    return fallback
  }
}

export function makeDashboardThemeStyle(colors: DashboardThemeColors): CSSProperties {
  return {
    '--brand': colors.accent,
    '--brand-soft': `color-mix(in srgb, ${colors.accent} 12%, white)`,
    '--ring': colors.accent,
    '--background': colors.background,
    '--card': colors.card,
    '--card-foreground': colors.text,
    '--foreground': colors.text,
    '--primary': colors.text,
    '--primary-foreground': colors.card,
    '--secondary-foreground': colors.text,
    '--secondary': `color-mix(in srgb, ${colors.background} 90%, ${colors.accent})`,
    '--muted': `color-mix(in srgb, ${colors.background} 90%, ${colors.text})`,
    '--muted-foreground': `color-mix(in srgb, ${colors.text} 65%, ${colors.background})`,
    '--border': `color-mix(in srgb, ${colors.text} 14%, ${colors.background})`,
    '--input': `color-mix(in srgb, ${colors.text} 14%, ${colors.background})`,
    ...Object.fromEntries(colors.charts.map((color, index) => [`--dashboard-chart-${index + 1}`, color])),
    background: `color-mix(in srgb, ${colors.background} 72%, ${colors.accent})`,
  } as CSSProperties
}

export function mixHex(first: string, second: string, weight: number): string {
  const parse = (hex: string) => [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16))
  const [r1, g1, b1] = parse(first)
  const [r2, g2, b2] = parse(second)
  const blend = (a: number, b: number) => Math.round(a + (b - a) * weight).toString(16).padStart(2, '0')
  return `#${blend(r1!, r2!)}${blend(g1!, g2!)}${blend(b1!, b2!)}`
}

export interface CanvasGradientPreset {
  id: string
  label: string
  from: string
  to: string
  angle: number
}

export function makeCanvasGradientPresets(accent: string): CanvasGradientPreset[] {
  const base = HEX_COLOR.test(accent) ? accent : '#1d4ed8'
  return [
    { id: 'cahaya', label: 'Cahaya', from: mixHex(base, '#ffffff', 0.9), to: mixHex(base, '#ffffff', 0.72), angle: 135 },
    { id: 'tema', label: 'Gradasi tema', from: mixHex(base, '#ffffff', 0.78), to: mixHex(base, '#ffffff', 0.35), angle: 160 },
    { id: 'dalam', label: 'Dalam', from: mixHex(base, '#0b1220', 0.45), to: mixHex(base, '#0b1220', 0.78), angle: 145 },
    { id: 'senja', label: 'Senja', from: mixHex(base, '#f59e0b', 0.55), to: mixHex(base, '#0b1220', 0.5), angle: 120 },
  ]
}

export function sanitizeWidgetCardStyle(value: unknown): WidgetCardStyle | undefined {
  if (!value || typeof value !== 'object') return undefined
  const raw = value as Record<string, unknown>
  const style: WidgetCardStyle = {}
  if (typeof raw.background === 'string' && HEX_COLOR.test(raw.background)) style.background = raw.background
  if (typeof raw.accent === 'string' && HEX_COLOR.test(raw.accent)) style.accent = raw.accent
  return style.background || style.accent ? style : undefined
}

/**
 * Card-level overrides ride the CSS variable cascade: text and border tones
 * are re-derived from the chosen background so labels stay readable, and the
 * accent rewrites chart slot 1 + brand so single-color charts and KPI chips
 * follow without touching any chart view.
 */
export function makeWidgetCardStyle(style?: WidgetCardStyle): CSSProperties | undefined {
  if (!style?.background && !style?.accent) return undefined
  const vars: Record<string, string> = {}
  if (style.background && HEX_COLOR.test(style.background)) {
    const bg = style.background
    const text = getContrastRatio(bg, '#0f172a') >= getContrastRatio(bg, '#f8fafc') ? '#0f172a' : '#f8fafc'
    vars['--card'] = bg
    vars['--card-foreground'] = text
    vars['--foreground'] = text
    vars['--primary'] = text
    vars['--secondary-foreground'] = text
    vars['--muted-foreground'] = mixHex(text, bg, 0.35)
    vars['--border'] = mixHex(text, bg, 0.86)
    vars['--input'] = mixHex(text, bg, 0.86)
    vars['--secondary'] = mixHex(bg, text, 0.08)
    vars['--muted'] = mixHex(bg, text, 0.08)
    vars.backgroundColor = bg
  }
  if (style.accent && HEX_COLOR.test(style.accent)) {
    vars['--dashboard-chart-1'] = style.accent
    vars['--brand'] = style.accent
    vars['--ring'] = style.accent
    const softBase = style.background && HEX_COLOR.test(style.background) ? style.background : 'white'
    vars['--brand-soft'] = `color-mix(in srgb, ${style.accent} 14%, ${softBase})`
  }
  return Object.keys(vars).length > 0 ? (vars as CSSProperties) : undefined
}

export function makeCanvasBackgroundStyle(background?: DashboardBackground): CSSProperties | undefined {
  if (!background) return undefined
  if (background.kind === 'solid' && HEX_COLOR.test(background.color)) {
    return { background: background.color }
  }
  if (background.kind === 'gradient' && HEX_COLOR.test(background.from) && HEX_COLOR.test(background.to)) {
    const angle = Number.isFinite(background.angle) ? background.angle : 135
    return { background: `linear-gradient(${angle}deg, ${background.from}, ${background.to})` }
  }
  if (background.kind === 'image' && background.dataUrl.startsWith('data:image/')) {
    return {
      backgroundImage: `url("${background.dataUrl}")`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    }
  }
  return undefined
}

export function canvasBackgroundTone(background?: DashboardBackground): 'light' | 'dark' | 'image' {
  if (!background || background.kind === 'theme') return 'light'
  if (background.kind === 'image') return 'image'
  const hexes = (background.kind === 'solid' ? [background.color] : [background.from, background.to]).filter((hex) => HEX_COLOR.test(hex))
  if (hexes.length === 0) return 'light'
  const prefersLightText = hexes.every((hex) => getContrastRatio(hex, '#f8fafc') > getContrastRatio(hex, '#0f172a'))
  return prefersLightText ? 'dark' : 'light'
}

const MAX_BACKGROUND_DIMENSION = 1920

/** Downscales an uploaded image so the dashboard record stays small enough for IndexedDB and export. */
export function fileToBackgroundDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Pilih file gambar (JPG, PNG, atau WebP) untuk latar dashboard.'))
      return
    }
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(url)
      const scale = Math.min(1, MAX_BACKGROUND_DIMENSION / Math.max(image.width, image.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(image.width * scale))
      canvas.height = Math.max(1, Math.round(image.height * scale))
      const context = canvas.getContext('2d')
      if (!context) {
        reject(new Error('Browser tidak dapat memproses gambar ini.'))
        return
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      resolve(canvas.toDataURL('image/jpeg', 0.85))
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Gambar tidak dapat dibaca. Coba file JPG atau PNG lain.'))
    }
    image.src = url
  })
}
