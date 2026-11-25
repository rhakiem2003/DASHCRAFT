import { describe, expect, it } from 'vitest'
import { deriveFreeformFromBento } from '@/services/freeform-layout.service'
import type { DashboardWidget } from '@/domain/dashboard.types'

const sampleWidgets: DashboardWidget[] = [
  {
    id: 'k1', kind: 'kpi', title: 'KPI 1', visible: true, order: 0,
    categoryFieldId: 'cat', valueFieldId: 'val', aggregation: 'sum', dateGroup: 'month', sort: 'descending', limit: 10, comparisonType: 'category'
  },
  {
    id: 'c1', kind: 'chart', title: 'Chart 1', visible: true, order: 1, chartType: 'column',
    categoryFieldId: 'cat', valueFieldId: 'val', aggregation: 'sum', dateGroup: 'month', sort: 'descending', limit: 10, comparisonType: 'category'
  }
]

describe('Freeform from Bento Transition', () => {
  it('assigns freeform positions derived from bento preset layout', () => {
    const result = deriveFreeformFromBento(sampleWidgets, 'kpi-fokus')
    
    expect(result).toHaveLength(2)
    expect(result[0].freeformPos).toBeDefined()
    expect(result[1].freeformPos).toBeDefined()

    // KPI 1 should be near top margin
    expect(result[0].freeformPos?.y).toBe(20)
    expect(result[0].freeformPos?.w).toBeGreaterThan(100)

    // Chart 1 should be below KPI 1
    expect(result[1].freeformPos?.y).toBeGreaterThan(result[0].freeformPos?.y!)
  })

  it('handles all 5 bento presets without throwing', () => {
    const presets = ['kpi-fokus', 'besar-atas', 'besar-kiri', 'besar-kanan', 'default'] as const
    for (const preset of presets) {
      const result = deriveFreeformFromBento(sampleWidgets, preset)
      expect(result).toHaveLength(sampleWidgets.length)
      expect(result.every(w => w.freeformPos?.w && w.freeformPos?.h)).toBe(true)
    }
  })
})
