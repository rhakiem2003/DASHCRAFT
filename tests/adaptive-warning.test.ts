import { describe, it, expect, vi, beforeEach } from 'vitest'

const { warning } = vi.hoisted(() => ({ warning: vi.fn() }))

vi.mock('sonner', () => ({
  toast: { warning },
}))

import { toast } from 'sonner'
import { checkLargeFile } from '@/features/home/hooks/useDatasetImport'

describe('adaptive file warning', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Object.defineProperty(navigator, 'deviceMemory', { value: 4, configurable: true })
    Object.defineProperty(navigator, 'userAgent', { value: 'Android', configurable: true })
  })

  it('warns for a simulated 35 MB file on a low-memory mobile device', () => {
    const simulatedFile = new File([new Uint8Array(35 * 1024 * 1024)], 'simulated.csv')

    checkLargeFile(simulatedFile)

    expect(toast.warning).toHaveBeenCalledWith(
      'File besar terdeteksi',
      expect.objectContaining({ description: expect.stringContaining('35.0 MB') }),
    )
  })

  it('does not warn for a simulated 20 MB file', () => {
    const simulatedFile = new File([new Uint8Array(20 * 1024 * 1024)], 'simulated.csv')

    checkLargeFile(simulatedFile)

    expect(toast.warning).not.toHaveBeenCalled()
  })
})
