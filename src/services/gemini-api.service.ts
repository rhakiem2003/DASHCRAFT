export const GEMINI_MODELS = {
  dashboardPlan: 'gemini-3.5-flash-lite',
  dashboardAdvice: 'gemini-3.5-flash-lite',
} as const

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models'

export function geminiEndpoint(
  model: (typeof GEMINI_MODELS)[keyof typeof GEMINI_MODELS],
  method: 'generateContent' | 'streamGenerateContent',
): string {
  const query = method === 'streamGenerateContent' ? '?alt=sse' : ''
  return `${GEMINI_API_BASE}/${model}:${method}${query}`
}

export class GeminiHttpError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'GeminiHttpError'
    this.status = status
  }
}

export function isRetryableGeminiStatus(status: number, detail = ''): boolean {
  if (status === 500 || status === 502 || status === 503 || status === 504) return true
  if (status !== 429) return false

  const normalized = detail.toLowerCase()
  const hardQuota = /quota_exceeded|daily quota|spend cap|prepay|billing|out of credits/.test(normalized)
  const rateLimit = /rate_limit_exceeded|too_many_requests|per.?minute|per.?second|\brpm\b|\btpm\b|throttl|rate limit/.test(normalized)
  return rateLimit && !hardQuota
}

export function explainGeminiHttpError(status: number, detail: string): string {
  const cleanDetail = detail.trim().replace(/\s+/g, ' ').slice(0, 240)
  if (status === 400 && /api.?key|key not valid|invalid key/i.test(detail)) {
    return 'API key Gemini tidak valid. Periksa key di Google AI Studio, lalu simpan ulang di Pengaturan.'
  }
  if (status === 400) {
    return 'Gemini menolak format permintaan (HTTP 400). Periksa model dan konfigurasi API. ' + cleanDetail
  }
  if (status === 401 || status === 403) {
    return 'Gemini menolak akses API key (HTTP ' + status + '). Periksa pembatasan key, API Gemini yang diaktifkan, dan project Google.'
  }
  if (status === 404) {
    return 'Model Gemini tidak ditemukan atau belum tersedia untuk project ini (HTTP 404). Periksa nama model dan akses API.'
  }
  if (status === 429 && isRetryableGeminiStatus(status, detail)) {
    return 'Batas laju permintaan Gemini tercapai (HTTP 429). Tunggu sebentar; aplikasi sudah mencoba ulang satu kali. Periksa RPM/TPM bila berulang.'
  }
  if (status === 429) {
    return 'Kuota atau batas pemakaian Gemini habis (HTTP 429). Periksa RPD, saldo, spend cap, dan billing project di Google AI Studio.'
  }
  if (status === 503 || status === 502 || status === 504) {
    return 'Layanan Gemini sedang sibuk atau tidak tersedia sementara (HTTP ' + status + '). Coba lagi beberapa saat.'
  }
  if (status >= 500) {
    return 'Gemini mengalami gangguan server (HTTP ' + status + '). Coba lagi beberapa saat.'
  }
  return 'Gemini API gagal (HTTP ' + status + '). ' + cleanDetail
}

export function waitForRetry(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new DOMException('The operation was aborted.', 'AbortError'))
  }

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort)
      resolve()
    }, ms)
    const abort = () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      reject(new DOMException('The operation was aborted.', 'AbortError'))
    }
    signal?.addEventListener('abort', abort, { once: true })
  })
}
