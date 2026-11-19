export type ColorHarmony =
  | 'analogous'
  | 'complementary'
  | 'splitComplementary'
  | 'triadic'
  | 'tetradic'
  | 'monochromatic'

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace('#', '')
  const full = clean.length === 3 ? clean.split('').map((part) => part + part).join('') : clean
  const value = Number.parseInt(full, 16)
  return Number.isFinite(value) ? [(value >> 16) & 255, (value >> 8) & 255, value & 255] : [29, 78, 216]
}

function rgbToHsl([red, green, blue]: [number, number, number]): [number, number, number] {
  const r = red / 255
  const g = green / 255
  const b = blue / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const delta = max - min
  let hue = 0
  const lightness = (max + min) / 2
  let saturation = 0
  if (delta > 0) {
    saturation = delta / (1 - Math.abs(2 * lightness - 1))
    if (max === r) hue = ((g - b) / delta) % 6
    else if (max === g) hue = (b - r) / delta + 2
    else hue = (r - g) / delta + 4
    hue *= 60
  }
  return [(hue + 360) % 360, saturation, lightness]
}

function hslToHex(hue: number, saturation: number, lightness: number): string {
  const h = ((hue % 360) + 360) % 360 / 360
  const a = saturation * Math.min(lightness, 1 - lightness)
  const channel = (n: number) => {
    const k = (n + h * 12) % 12
    const value = lightness - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))
    return Math.round(value * 255).toString(16).padStart(2, '0')
  }
  return `#${channel(0)}${channel(8)}${channel(4)}`
}

const HARMONY_OFFSETS: Record<Exclude<ColorHarmony, 'monochromatic'>, number[]> = {
  analogous: [0, -24, 24, -48, 48, -12, 12, -36, 36, 180],
  complementary: [0, 180, 28, 208, -28, 152, 56, 236, -56, 124],
  splitComplementary: [0, 150, 210, 30, 180, 330, 15, 165, 195, 60],
  triadic: [0, 120, 240, 18, 138, 258, 36, 156, 276, 54],
  tetradic: [0, 90, 180, 270, 45, 135, 225, 315, 20, 200],
}

export const HARMONY_META: Record<ColorHarmony, { label: string; description: string }> = {
  analogous: {
    label: 'Analog',
    description: 'Warna bersebelahan di roda warna (±30°). Harmonis dan tenang, cocok untuk dashboard yang rapi; kontras antar kategori lebih lembut.',
  },
  complementary: {
    label: 'Komplemen',
    description: 'Warna utama berhadapan dengan lawannya (180°). Kontras paling kuat dan mencolok — baik untuk menyorot satu seri utama.',
  },
  splitComplementary: {
    label: 'Split-komplemen',
    description: 'Warna utama plus dua tetangga lawannya (150° & 210°). Kontras tinggi namun lebih seimbang dan tidak setegang komplemen penuh.',
  },
  triadic: {
    label: 'Triadik',
    description: 'Tiga warna berjarak sama (120°). Hidup dan seimbang — pilihan aman untuk banyak kategori yang tetap mudah dibedakan.',
  },
  tetradic: {
    label: 'Tetradik',
    description: 'Empat warna berjarak 90° (dua pasang komplemen). Paling kaya dan beragam; jadikan satu warna dominan agar tidak ramai.',
  },
  monochromatic: {
    label: 'Monokrom',
    description: 'Satu hue dengan terang/gelap berbeda. Elegan dan sangat menyatu; andalkan perbedaan terang untuk memisahkan kategori.',
  },
}

/** Creates a 10-color categorical palette from the selected accent color. */
export function makeHarmonyPalette(accent: string, harmony: ColorHarmony): string[] {
  const [baseHue, baseSaturation, baseLightness] = rgbToHsl(parseHex(accent))
  const saturation = Math.max(0.56, Math.min(0.78, baseSaturation || 0.66))
  const lightness = Math.max(0.4, Math.min(0.56, baseLightness))

  if (harmony === 'monochromatic') {
    // Same hue, spread across lightness (and a touch of saturation) so the
    // steps stay separable by luminance as well as by color.
    const steps = [0.30, 0.38, 0.46, 0.54, 0.62, 0.70, 0.42, 0.50, 0.58, 0.66]
    return steps.map((step, index) => index === 0
      ? accent.toLowerCase()
      : hslToHex(baseHue, Math.max(0.35, saturation - (index % 3) * 0.08), step))
  }

  return HARMONY_OFFSETS[harmony].map((offset, index) => index === 0
    ? accent.toLowerCase()
    : hslToHex(baseHue + offset, saturation, lightness + (index % 3 === 0 ? 0.04 : index % 3 === 1 ? -0.025 : 0)))
}

function relativeLuminance(hex: string): number {
  const [red, green, blue] = parseHex(hex).map((channel) => channel / 255)
  const linear = (value: number) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  return 0.2126 * linear(red!) + 0.7152 * linear(green!) + 0.0722 * linear(blue!)
}

/** WCAG contrast ratio for the current text/background pair. */
export function getContrastRatio(first: string, second: string): number {
  const [lighter, darker] = [relativeLuminance(first), relativeLuminance(second)].sort((a, b) => b - a)
  return (lighter! + 0.05) / (darker! + 0.05)
}
