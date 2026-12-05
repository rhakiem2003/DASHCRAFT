import { describe, expect, it } from 'vitest'
import { GEMINI_MODELS, geminiEndpoint } from '@/services/gemini-api.service'

describe('geminiEndpoint', () => {
  it('menyusun endpoint non-streaming', () => {
    expect(geminiEndpoint(GEMINI_MODELS.dashboardAdvice, 'generateContent')).toBe(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODELS.dashboardAdvice}:generateContent`,
    )
  })

  it('menyusun endpoint streaming dengan SSE', () => {
    expect(geminiEndpoint(GEMINI_MODELS.dashboardPlan, 'streamGenerateContent')).toBe(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODELS.dashboardPlan}:streamGenerateContent?alt=sse`,
    )
  })
})