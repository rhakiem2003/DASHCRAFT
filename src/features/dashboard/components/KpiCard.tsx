import { useLayoutEffect, useRef } from 'react'
import { Boxes, Gauge, ListOrdered, Receipt, Sigma, TriangleAlert, Wallet } from 'lucide-react'
import type { DatasetColumn, DatasetRow } from '@/domain/dataset.types'
import type { KpiWidgetConfig } from '@/domain/dashboard.types'
import { Card } from '@/components/ui/card'
import { formatNumber } from '@/lib/formatters'
import { cn } from '@/lib/utils'
import { computeKpiMetric } from '@/services/aggregation.service'
import { makeWidgetCardStyle } from '@/services/dashboard-theme.service'
import { findDatasetColumn, validateKpiConfig } from '@/services/widget-validation'
import { WidgetMenu } from './WidgetMenu'

export function KpiCard({
  widget,
  rows,
  columns,
  selected,
  isEditing = false,
  onSelect,
  onEdit,
  onCode,
  onDuplicate,
  onMoveUp,
  onMoveDown,
  onDelete,
  canMoveUp,
  canMoveDown,
}: {
  widget: KpiWidgetConfig
  rows: DatasetRow[]
  totalRowCount: number
  columns: DatasetColumn[]
  selected: boolean
  isEditing?: boolean
  onSelect: () => void
  onEdit: () => void
  onCode?: () => void
  onDuplicate: () => void
  onMoveUp: () => void
  onMoveDown: () => void
  onDelete: () => void
  canMoveUp: boolean
  canMoveDown: boolean
}) {
  const valueRef = useRef<HTMLParagraphElement>(null)
  const field = findDatasetColumn(columns, widget.fieldId)
  const secondaryField = findDatasetColumn(columns, widget.secondaryFieldId)
  const problems = validateKpiConfig(widget, columns)
  const value = problems.length === 0 ? computeKpiMetric(rows, widget.metric, field, secondaryField) : 0
  const valueText = formatNumber(value, widget.numberFormat)
  const Icon = widget.metric === 'count' ? ListOrdered
    : widget.metric === 'average' || widget.metric === 'rate' ? Gauge
      : widget.metric === 'margin' ? Wallet
        : /revenue|pendapatan|amount|sales|penjualan/i.test(field?.displayName ?? '') ? Wallet
          : /cost|biaya|expense/i.test(field?.displayName ?? '') ? Receipt
            : /quantity|qty|jumlah|unit/i.test(field?.displayName ?? '') ? Boxes
              : Sigma

  useLayoutEffect(() => {
    const element = valueRef.current
    if (!element) return
    const computed = window.getComputedStyle(element)
    const baseSize = Number.parseFloat(computed.fontSize) || 24
    const font = `${computed.fontWeight} ${baseSize}px ${computed.fontFamily}`
    const fit = () => {
      const canvas = document.createElement('canvas')
      const context = canvas.getContext('2d')
      if (!context) return
      context.font = font
      const measuredWidth = context.measureText(element.textContent ?? '').width
      const availableWidth = element.clientWidth
      const fittedSize = Math.max(11, Math.min(baseSize, baseSize * availableWidth / Math.max(1, measuredWidth)))
      element.style.fontSize = `${fittedSize}px`
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(element)
    return () => observer.disconnect()
  }, [valueText])

  return (
    <Card
      role={isEditing ? 'button' : undefined}
      tabIndex={isEditing ? 0 : -1}
      style={makeWidgetCardStyle(widget.cardStyle)}
      onClick={isEditing ? onSelect : undefined}
      onKeyDown={isEditing ? (event) => {
        if (event.target !== event.currentTarget) return
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onSelect()
        }
      } : undefined}
      className={cn('h-full min-w-0 gap-0 overflow-hidden py-0 transition-all outline-none', isEditing && 'group cursor-pointer hover:border-brand/40 hover:shadow-sm focus-visible:ring-3 focus-visible:ring-ring/40', isEditing && selected && 'border-brand/60 ring-2 ring-brand/20')}
    >
      <div className="flex min-w-0 items-center justify-between gap-2 px-3 pt-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand"><Icon className="size-4" /></span>
          <p className="min-w-0 break-words text-xs font-medium text-muted-foreground">{widget.title}</p>
        </div>
        {isEditing ? (
          <div className="-mr-2 -mt-1">
            <WidgetMenu onEdit={onEdit} onCode={onCode} onDuplicate={onDuplicate} onMoveUp={onMoveUp} onMoveDown={onMoveDown} onDelete={onDelete} canMoveUp={canMoveUp} canMoveDown={canMoveDown} />
          </div>
        ) : null}
      </div>
      <div className="min-w-0 px-3 pb-3 pt-1">
        {problems.length === 0 ? (
          <p ref={valueRef} className="dashboard-kpi-value w-full whitespace-nowrap leading-tight font-semibold tracking-tight tabular-nums" title={valueText}>{valueText}</p>
        ) : (
          <p className="mt-1 flex items-start gap-1.5 text-xs text-warning"><TriangleAlert className="mt-px size-3.5 shrink-0" />{problems[0]}</p>
        )}
      </div>
    </Card>
  )
}
