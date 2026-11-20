import { describe, expect, it } from 'vitest'
import { canvasBackgroundTone } from '@/services/dashboard-theme.service'

describe('canvasBackgroundTone', () => {
  it('returns light for theme default and missing background', () => {
    expect(canvasBackgroundTone(undefined)).toBe('light')
    expect(canvasBackgroundTone({ kind: 'theme' })).toBe('light')
  })

  it('detects dark solid backgrounds', () => {
    expect(canvasBackgroundTone({ kind: 'solid', color: '#0c0d12' })).toBe('dark')
    expect(canvasBackgroundTone({ kind: 'solid', color: '#ffffff' })).toBe('light')
  })

  it('detects dark gradients only when both ends prefer light text', () => {
    expect(canvasBackgroundTone({ kind: 'gradient', from: '#0c0d12', to: '#14161f', angle: 135 })).toBe('dark')
    expect(canvasBackgroundTone({ kind: 'gradient', from: '#0c0d12', to: '#f1f5ff', angle: 135 })).toBe('light')
  })

  it('treats image backgrounds as their own tone', () => {
    expect(canvasBackgroundTone({ kind: 'image', dataUrl: 'data:image/png;base64,xx' })).toBe('image')
  })

  it('falls back to light for invalid colors', () => {
    expect(canvasBackgroundTone({ kind: 'solid', color: 'not-a-color' })).toBe('light')
  })
})