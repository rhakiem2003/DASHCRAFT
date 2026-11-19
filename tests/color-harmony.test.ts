import { describe, expect, it } from 'vitest'
import {
  HARMONY_META,
  getContrastRatio,
  makeHarmonyPalette,
  type ColorHarmony,
} from '@/services/color-harmony.service'

const HARMONIES = Object.keys(HARMONY_META) as ColorHarmony[]
const HEX = /^#[0-9a-f]{6}$/i

function hueOf(hex: string): number {
  const value = Number.parseInt(hex.slice(1), 16)
  const r = ((value >> 16) & 255) / 255
  const g = ((value >> 8) & 255) / 255
  const b = (value & 255) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const delta = max - min
  if (delta === 0) return 0
  let hue = 0
  if (max === r) hue = ((g - b) / delta) % 6
  else if (max === g) hue = (b - r) / delta + 2
  else hue = (r - g) / delta + 4
  return ((hue * 60) + 360) % 360
}

describe('color harmony palettes', () => {
  it('exposes six color-theory harmonies with guidance', () => {
    expect(HARMONIES).toHaveLength(6)
    for (const harmony of HARMONIES) {
      expect(HARMONY_META[harmony].label.length).toBeGreaterThan(0)
      expect(HARMONY_META[harmony].description.length).toBeGreaterThan(20)
    }
  })

  it.each(HARMONIES)('builds a 10-color valid palette for %s', (harmony) => {
    const palette = makeHarmonyPalette('#1d4ed8', harmony)
    expect(palette).toHaveLength(10)
    for (const color of palette) expect(color).toMatch(HEX)
    expect(palette[0]).toBe('#1d4ed8')
  })

  it('keeps categorical colors separable (not all identical)', () => {
    for (const harmony of HARMONIES) {
      const palette = makeHarmonyPalette('#1d4ed8', harmony)
      expect(new Set(palette).size).toBeGreaterThanOrEqual(6)
    }
  })

  it('monochromatic palette stays on a single hue', () => {
    const palette = makeHarmonyPalette('#1d4ed8', 'monochromatic')
    const baseHue = hueOf('#1d4ed8')
    for (const color of palette.slice(1)) {
      const hue = hueOf(color)
      const distance = Math.min(Math.abs(hue - baseHue), 360 - Math.abs(hue - baseHue))
      expect(distance).toBeLessThan(8)
    }
  })

  it('triadic palette spreads hues around the wheel', () => {
    const palette = makeHarmonyPalette('#1d4ed8', 'triadic')
    const hues = palette.map(hueOf)
    const spread = Math.max(...hues) - Math.min(...hues)
    expect(spread).toBeGreaterThan(120)
  })
})

describe('contrast ratio', () => {
  it('reports 21:1 for black on white', () => {
    expect(getContrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 0)
  })

  it('reports 1:1 for identical colors', () => {
    expect(getContrastRatio('#1d4ed8', '#1d4ed8')).toBeCloseTo(1, 5)
  })

  it('is symmetric', () => {
    const a = getContrastRatio('#0f172a', '#f1f5ff')
    const b = getContrastRatio('#f1f5ff', '#0f172a')
    expect(a).toBeCloseTo(b, 5)
  })
})