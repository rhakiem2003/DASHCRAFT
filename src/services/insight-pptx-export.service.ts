import type pptxgen from 'pptxgenjs'
import type { ChartWidgetConfig, KpiWidgetConfig } from '@/domain/dashboard.types'
import type { DatasetColumn, DatasetRow } from '@/domain/dataset.types'
import type { InsightDeckData, InsightSlide } from './insight-deck.service'
import type { InsightPeriodAnalysis } from './period-analysis.service'
import type { DashboardThemeColors } from './dashboard-theme.service'
import { aggregateHistogram, aggregateMatrix, aggregateSeries, computeKpiMetric } from './aggregation.service'
import { formatNumber } from '@/lib/formatters'
import { findDatasetColumn, chartUsesSeries, validateChartConfig } from './widget-validation'
import { buildExportFileName } from './export.service'
import { buildInsightSlides } from './insight-deck.service'
import { buildInsightEvidence, type InsightEvidence } from './insight-evidence.service'
import { getContrastRatio } from './color-harmony.service'
import { getInteractionFilters } from './filter.service'
import { EMPTY_FILTER_STATE } from '@/domain/filter.types'

const W = 13.333
const H = 7.5
const M = 0.58
const FONT_HEAD = 'Aptos Display'
const FONT_BODY = 'Aptos'

type InsightPart = { label: string; value: string }

function hex(value: string): string {
  return value.replace('#', '').toUpperCase()
}

function blend(first: string, second: string, ratio: number): string {
  const parse = (color: string) => [1, 3, 5].map((index) => parseInt(color.slice(index, index + 2), 16))
  const a = parse(first)
  const b = parse(second)
  return '#' + a.map((v, index) => Math.round(v + (b[index]! - v) * ratio).toString(16).padStart(2, '0')).join('')
}

function partsOf(text: string): InsightPart[] {
  return text.split('\n').filter(Boolean).map((line) => {
    const match = line.match(/^(Temuan|Konteks|Arti|Batasan|Tindakan):\s*(.*)$/)
    return match ? { label: match[1]!, value: match[2]! } : { label: '', value: line }
  })
}

function cleanText(value: string, max = 180): string {
  const normalized = value.replace(/\s+/g, ' ').trim()
  return normalized.length > max ? normalized.slice(0, max - 1) + '…' : normalized
}

function buildSpeakerNotes(deck: InsightDeckData, detail: string): string {
  const fields = deck.dataset.columns.map((column) => column.displayName).join(', ')
  const filterState = {
    categoryValues: deck.filterState?.categoryValues ?? EMPTY_FILTER_STATE.categoryValues,
    dateRanges: deck.filterState?.dateRanges ?? EMPTY_FILTER_STATE.dateRanges,
  }
  const filters = getInteractionFilters(
    deck.dashboard.filters,
    deck.dataset.columns,
    filterState,
  ).flatMap((filter) => {
    if (filter.kind === 'category') {
      const selected = filterState.categoryValues[filter.fieldId] ?? []
      return selected.length ? [filter.label + ': ' + selected.join(', ')] : []
    }
    const range = filterState.dateRanges[filter.fieldId] ?? {}
    if (!range.start && !range.end) return []
    return [filter.label + ': ' + (range.start || 'tanpa batas awal') + ' – ' + (range.end || 'tanpa batas akhir')]
  })

  return [
    detail,
    'Sumber data: ' + deck.dataset.sourceFileName + '. Dataset "' + deck.dataset.name + '" memiliki ' +
      deck.dataset.rowCount + ' baris sumber dan ' + deck.dataset.columns.length + ' kolom.',
    'Baris sumber: ' + deck.dataset.rowCount + '; baris dalam analisis slide ini: ' + deck.rows.length + '.',
    'Cakupan analisis slide ini: ' + deck.rows.length + ' baris setelah filter. Filter aktif: ' +
      deck.activeFilterCount + (filters.length ? ' (' + filters.join('; ') + ')' : '.'),
    'Kolom dataset: ' + fields + '.',
    'Catatan metode: angka dihitung dari data yang tersedia dan baris yang masuk cakupan analisis; nilai kosong tidak dianggap sebagai nol. Temuan deskriptif tidak membuktikan sebab-akibat.',
  ].join('\n\n')
}

function getCanvasColor(deck: InsightDeckData, theme: DashboardThemeColors): string {
  const background = deck.dashboard.background
  if (background?.kind === 'solid') return background.color
  if (background?.kind === 'gradient') return background.from
  return blend(theme.background, theme.accent, 0.28)
}

function canvasTextColor(deck: InsightDeckData, theme: DashboardThemeColors): string {
  const canvas = getCanvasColor(deck, theme)
  if (getContrastRatio(canvas, theme.text) >= 4.5) return theme.text
  return getContrastRatio(canvas, '#F8FAFC') > getContrastRatio(canvas, '#0F172A') ? '#F8FAFC' : '#0F172A'
}

function addBase(slide: pptxgen.Slide, deck: InsightDeckData, theme: DashboardThemeColors, page: number, title: string, label = 'INSIGHT REPORT') {
  const canvas = hex(getCanvasColor(deck, theme))
  const canvasText = hex(canvasTextColor(deck, theme))
  slide.background = { color: canvas }
  const dashboardBackground = deck.dashboard.background
  if (dashboardBackground?.kind === 'image' && dashboardBackground.dataUrl.startsWith('data:image/')) {
    slide.addImage({ data: dashboardBackground.dataUrl, x: 0, y: 0, w: W, h: H, transparency: 88 })
  }
  slide.addShape('rect', {
    x: 0, y: 0, w: 0.12, h: H,
    line: { color: hex(theme.accent), transparency: 100 },
    fill: { color: hex(theme.accent) },
  })
  slide.addText(label.toUpperCase(), {
    x: M, y: 0.28, w: 5.8, h: 0.22, fontFace: FONT_BODY, fontSize: 8,
    bold: true, charSpacing: 1.5, color: hex(theme.accent), margin: 0,
  })
  slide.addText(title, {
    x: M, y: 0.62, w: 11.9, h: 0.48, fontFace: FONT_HEAD, fontSize: 23,
    bold: true, color: canvasText, margin: 0, breakLine: false, fit: 'shrink',
  })
  slide.addShape('line', {
    x: M, y: 1.22, w: W - M * 2, h: 0,
    line: { color: hex(blend(canvasTextColor(deck, theme), getCanvasColor(deck, theme), 0.82)), width: 0.7 },
  })
  slide.addText('DASHCRAFT  ·  ' + cleanText(deck.dataset.sourceFileName, 48), {
    x: M, y: 7.14, w: 9.6, h: 0.15, fontFace: FONT_BODY, fontSize: 7,
    color: hex(blend(canvasTextColor(deck, theme), getCanvasColor(deck, theme), 0.42)), margin: 0,
  })
  slide.addText(String(page).padStart(2, '0'), {
    x: 12.1, y: 7.1, w: 0.62, h: 0.2, fontFace: FONT_BODY, fontSize: 8,
    color: hex(theme.accent), align: 'right', margin: 0,
  })
}

function addCard(slide: pptxgen.Slide, theme: DashboardThemeColors, x: number, y: number, w: number, h: number, fill = theme.card) {
  slide.addShape('roundRect', {
    x, y, w, h,
    fill: { color: hex(fill) },
    line: { color: hex(blend(theme.text, fill, 0.88)), width: 0.8 },
    shadow: { type: 'outer', color: '0F172A', opacity: 0.06, blur: 2, angle: 45 },
  })
}

function addKpiCard(
  slide: pptxgen.Slide,
  theme: DashboardThemeColors,
  widget: KpiWidgetConfig,
  columns: DatasetColumn[],
  rows: DatasetRow[],
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const field = findDatasetColumn(columns, widget.fieldId)
  const secondaryField = findDatasetColumn(columns, widget.secondaryFieldId)
  const value = computeKpiMetric(rows, widget.metric, field, secondaryField)
  const cardFill = widget.cardStyle?.background ?? theme.card
  addCard(slide, theme, x, y, w, h, cardFill)
  slide.addShape('rect', {
    x: x + 0.16, y: y + 0.18, w: 0.055, h: h - 0.36,
    fill: { color: hex(widget.cardStyle?.accent ?? theme.accent) },
    line: { color: hex(widget.cardStyle?.accent ?? theme.accent), transparency: 100 },
  })
  slide.addText(widget.title, {
    x: x + 0.32, y: y + 0.18, w: w - 0.48, h: 0.23,
    fontFace: FONT_BODY, fontSize: 9, color: hex(blend(theme.text, cardFill, 0.35)),
    bold: true, margin: 0, fit: 'shrink',
  })
  slide.addText(formatNumber(value, widget.numberFormat), {
    x: x + 0.32, y: y + 0.52, w: w - 0.48, h: Math.max(0.42, h - 0.72),
    fontFace: FONT_HEAD, fontSize: h > 1.2 ? 25 : 20, bold: true,
    color: hex(theme.text), margin: 0, fit: 'shrink', valign: 'middle',
  })
  const detail = field?.displayName ?? 'Jumlah baris'
  slide.addText(detail, {
    x: x + 0.32, y: y + h - 0.25, w: w - 0.48, h: 0.13,
    fontFace: FONT_BODY, fontSize: 7, color: hex(blend(theme.text, cardFill, 0.48)), margin: 0,
  })
}

function addKpiGrid(slide: pptxgen.Slide, deck: InsightDeckData, theme: DashboardThemeColors, y: number, h: number) {
  const widgets = deck.kpis.slice(0, 6)
  if (widgets.length === 0) return
  const columns = widgets.length > 3 ? 3 : widgets.length
  const gap = 0.18
  const width = (W - M * 2 - gap * (columns - 1)) / columns
  widgets.forEach((widget, index) => {
    const row = Math.floor(index / columns)
    const col = index % columns
    addKpiCard(slide, theme, widget, deck.dataset.columns, deck.rows, M + col * (width + gap), y + row * (h + gap), width, h)
  })
}

function addInsightSlide(slide: pptxgen.Slide, insight: InsightSlide, deck: InsightDeckData, theme: DashboardThemeColors, page: number) {
  addBase(slide, deck, theme, page, insight.label || 'Temuan analisis', 'TEMUAN BERBASIS DATA')
  if (insight.kind !== 'finding') return
  const parts = partsOf(insight.text)
  const find = (label: string) => parts.find((part) => part.label === label)?.value ?? ''
  const cardX = M
  const cardW = 12.16
  let y = 1.48
  const finding = find('Temuan')
  addCard(slide, theme, cardX, y, cardW, 1.28)
  slide.addText('TEMUAN UTAMA', {
    x: cardX + 0.22, y: y + 0.16, w: 2.4, h: 0.16,
    fontFace: FONT_BODY, fontSize: 8, bold: true, color: hex(theme.accent), margin: 0,
  })
  slide.addText(finding, {
    x: cardX + 0.22, y: y + 0.43, w: cardW - 0.44, h: 0.66,
    fontFace: FONT_HEAD, fontSize: 20, bold: true, color: hex(theme.text),
    margin: 0, valign: 'middle', fit: 'shrink',
  })
  y += 1.48

  const sections = [
    { label: 'KONTEKS', value: find('Konteks'), fill: blend(theme.card, getCanvasColor(deck, theme), 0.1), bar: blend(theme.text, theme.card, 0.7), h: 0.84 },
    { label: 'ARTI UNTUK KEPUTUSAN', value: find('Arti'), fill: theme.card, bar: theme.accent, h: 0.98 },
    { label: 'BATASAN INTERPRETASI', value: find('Batasan'), fill: blend(theme.card, '#F59E0B', 0.94), bar: '#D97706', h: 0.86 },
    { label: 'TINDAKAN YANG DISARANKAN', value: find('Tindakan'), fill: theme.card, bar: theme.accent, h: 1.12 },
  ]
  for (const section of sections) {
    if (!section.value) continue
    addCard(slide, theme, cardX, y, cardW, section.h, section.fill)
    slide.addShape('rect', {
      x: cardX + 0.16, y: y + 0.16, w: 0.045, h: section.h - 0.32,
      fill: { color: hex(section.bar) }, line: { color: hex(section.bar), transparency: 100 },
    })
    slide.addText(section.label, {
      x: cardX + 0.32, y: y + 0.14, w: 4.0, h: 0.15,
      fontFace: FONT_BODY, fontSize: 7.5, bold: true,
      color: hex(section.bar), margin: 0,
    })
    slide.addText(section.value, {
      x: cardX + 0.32, y: y + 0.36, w: cardW - 0.56, h: section.h - 0.48,
      fontFace: FONT_BODY, fontSize: 10, color: hex(theme.text),
      margin: 0, valign: 'middle', breakLine: false, fit: 'shrink',
    })
    y += section.h + 0.12
  }
}

function addFindingEvidencePage(
  slide: pptxgen.Slide,
  evidence: InsightEvidence,
  deck: InsightDeckData,
  theme: DashboardThemeColors,
  page: number,
  findingLabel: string,
) {
  addBase(slide, deck, theme, page, 'Bukti baris sumber · ' + findingLabel, 'CONTOH DATA AKTUAL')
  addCard(slide, theme, M, 1.48, 12.16, 0.72)
  slide.addText(evidence.summary, {
    x: M + 0.2, y: 1.66, w: 11.72, h: 0.2,
    fontFace: FONT_BODY, fontSize: 10, bold: true, color: hex(theme.text), margin: 0, fit: 'shrink',
  })
  slide.addText('Sumber data: ' + cleanText(evidence.sourceName, 72), {
    x: M + 0.2, y: 1.94, w: 11.72, h: 0.13,
    fontFace: FONT_BODY, fontSize: 7.5, color: hex(blend(theme.text, theme.card, 0.42)), margin: 0,
  })

  const rows = [
    evidence.columns.map((value) => ({
      text: cleanText(value, 42),
      options: { bold: true, color: hex(theme.text), fill: hex(blend(theme.card, theme.accent, 0.1)) },
    })),
    ...evidence.samples.map((sample) => sample.values.map((value) => ({
      text: cleanText(value, 58),
      options: { color: hex(theme.text) },
    }))),
  ]
  const tableY = 2.5
  const tableHeight = Math.min(3.55, 0.48 * rows.length)
  const firstColumnWidth = 2.35
  const remainingWidth = Math.max(0.9, (12.16 - firstColumnWidth) / Math.max(1, evidence.columns.length - 1))
  slide.addTable(rows, {
    x: M, y: tableY, w: 12.16, h: tableHeight,
    colW: [firstColumnWidth, ...Array(Math.max(0, evidence.columns.length - 1)).fill(remainingWidth)],
    rowH: 0.48,
    fontFace: FONT_BODY,
    fontSize: 8,
    color: hex(theme.text),
    fill: { color: hex(theme.card) },
    border: { type: 'solid', color: hex(blend(theme.text, theme.card, 0.78)), pt: 0.5 },
    margin: 0.07,
    valign: 'middle',
    breakLine: false,
  })
  addCard(slide, theme, M, 6.0, 12.16, 0.78)
  slide.addText(evidence.method, {
    x: M + 0.2, y: 6.13, w: 11.72, h: 0.5,
    fontFace: FONT_BODY, fontSize: 8, color: hex(theme.text), margin: 0, fit: 'shrink', valign: 'middle',
  })
}

function buildChartSeries(chart: ChartWidgetConfig, columns: DatasetColumn[], rows: DatasetRow[]) {
  const category = findDatasetColumn(columns, chart.categoryFieldId)
  const value = findDatasetColumn(columns, chart.valueFieldId)
  const seriesField = chartUsesSeries(chart.chartType) ? findDatasetColumn(columns, chart.seriesFieldId) : undefined
  if (!category) return null
  const valid = validateChartConfig(chart, columns)
  if (valid.length) return null
  const base = {
    categoryField: category, valueField: value, aggregation: chart.aggregation,
    dateGroup: chart.dateGroup, sort: chart.sort, limit: chart.limit,
  }
  if (chart.chartType === 'histogram') {
    const data = aggregateHistogram(rows, { field: category, binCount: chart.limit, aggregation: chart.aggregation, valueField: value })
    return { labels: data.points.map((point) => point.label), series: [{ name: value?.displayName ?? 'Nilai', values: data.points.map((point) => point.value) }], category, table: false }
  }
  if (seriesField) {
    const data = aggregateMatrix(rows, { ...base, seriesField })
    return { labels: data.rows.map((row) => row.label), series: data.series.map((item) => ({
      name: item.label, values: data.rows.map((row) => row.values[item.key] ?? 0),
    })), category, table: chart.chartType === 'heatmap' }
  }
  const data = aggregateSeries(rows, {
    ...base,
    secondaryValueField: chart.chartType === 'combo' || chart.chartType === 'scatter' ? findDatasetColumn(columns, chart.secondaryValueFieldId) : undefined,
    secondaryAggregation: chart.secondaryAggregation ?? 'sum',
    comparisonType: chart.comparisonType,
    comparisonValue: chart.comparisonValue,
  })
  const series = [{ name: value?.displayName ?? 'Nilai', values: data.points.map((point) => point.value) }]
  if (chart.chartType === 'scatter') {
    const points = data.points.filter((point) =>
      typeof point.secondaryValue === 'number' && Number.isFinite(point.secondaryValue) && Number.isFinite(point.value),
    )
    return {
      labels: points.map((point) => point.label),
      series: [{ name: value?.displayName ?? 'Y', values: points.map((point) => point.value) }],
      scatterXValues: points.map((point) => point.secondaryValue as number),
      scatterYValues: points.map((point) => point.value),
      scatterXName: findDatasetColumn(columns, chart.secondaryValueFieldId)?.displayName ?? 'X',
      category,
      table: false,
    }
  }
  if (chart.chartType === 'combo') {
    const secondary = data.points.map((point) => point.secondaryValue ?? 0)
    if (secondary.some((number) => number !== 0)) series.push({ name: 'Seri kedua', values: secondary })
  }
  return { labels: data.points.map((point) => point.label), series, category, table: chart.chartType === 'table' || chart.chartType === 'heatmap' }
}

function addEditableTable(slide: pptxgen.Slide, labels: string[], series: Array<{name: string; values: Array<number | null>}>, theme: DashboardThemeColors, x: number, y: number, w: number, h: number) {
  const maxRows = Math.min(labels.length, 9)
  const headers = ['Kategori', ...series.map((item) => item.name)]
  const rowData = labels.slice(0, maxRows).map((label, index) => [label, ...series.map((item) => item.values[index] === null || item.values[index] === undefined ? '—' : formatNumber(item.values[index]!))])
  const rows = [headers, ...rowData]
  const columnWidth = w / Math.max(1, headers.length)
  const rowHeight = h / Math.max(1, rows.length)
  const border = { type: 'solid' as const, color: hex(blend(theme.text, theme.card, 0.86)), pt: 0.5 }
  const tableRows = rows.map((row, rowIndex) => row.map((cell, colIndex) => ({
    text: String(cell),
    options: {
      fill: { color: hex(rowIndex === 0 ? blend(theme.card, theme.accent, 0.12) : theme.card) },
      color: hex(theme.text),
      fontFace: FONT_BODY,
      fontSize: rowIndex === 0 ? 8 : 8.5,
      bold: rowIndex === 0,
      align: colIndex === 0 ? 'left' as const : 'right' as const,
      valign: 'middle' as const,
      margin: [0.025, 0.08, 0.025, 0.08] as [number, number, number, number],
      border,
      breakLine: false,
    },
  })))

  // Native PowerPoint table object: users can select/edit cells in PowerPoint
  // instead of having to modify a grid of independent rectangles and textboxes.
  slide.addTable(tableRows, {
    x, y, w, h,
    colW: Array(headers.length).fill(columnWidth),
    rowH: Array(rows.length).fill(rowHeight),
    fontFace: FONT_BODY,
    fontSize: 8.5,
    color: hex(theme.text),
    fill: { color: hex(theme.card) },
    border,
    margin: [0.025, 0.08, 0.025, 0.08],
    valign: 'middle',
    autoPage: false,
  })
}

function addPeriodAnalysisPage(
  slide: pptxgen.Slide,
  analysis: InsightPeriodAnalysis,
  deck: InsightDeckData,
  theme: DashboardThemeColors,
  page: number,
  chunkIndex: number,
  chunkCount: number,
) {
  const periodLabel = analysis.mode === 'month' ? 'Bulanan' : 'Harian'
  addBase(slide, deck, theme, page, `Analisis per ${periodLabel} · ${analysis.rangeLabel}`, 'PERBANDINGAN PERIODE')
  const format = (value: number | null) => value === null ? '—' : formatNumber(value)
  const cards = [
    { label: 'TREN', value: analysis.trendLabel },
    { label: 'PERUBAHAN BERSIH', value: analysis.netChange === null ? '—' : format(analysis.netChange) + (analysis.netChangePct === null ? '' : ` (${format(analysis.netChangePct)}%)`) },
    { label: 'PERIODE TERTINGGI', value: analysis.highest ? analysis.highest.label + ' · ' + format(analysis.highest.value) : '—' },
    { label: 'PERIODE TERENDAH', value: analysis.lowest ? analysis.lowest.label + ' · ' + format(analysis.lowest.value) : '—' },
  ]
  const gap = 0.16
  const cardW = (12.16 - gap * 3) / 4
  cards.forEach((item, index) => {
    const x = M + index * (cardW + gap)
    addCard(slide, theme, x, 1.38, cardW, 0.9)
    slide.addText(item.label, {
      x: x + 0.14, y: 1.54, w: cardW - 0.28, h: 0.14,
      fontFace: FONT_BODY, fontSize: 7, bold: true, color: hex(theme.accent), margin: 0,
    })
    slide.addText(item.value, {
      x: x + 0.14, y: 1.82, w: cardW - 0.28, h: 0.28,
      fontFace: FONT_HEAD, fontSize: index === 0 ? 11 : 12,
      bold: true, color: hex(theme.text), margin: 0, fit: 'shrink',
    })
  })

  const buckets = analysis.buckets.slice(chunkIndex * 9, chunkIndex * 9 + 9)
  addEditableTable(
    slide,
    buckets.map((bucket) => bucket.label),
    [
      { name: analysis.metricLabel, values: buckets.map((bucket) => bucket.value) },
      { name: 'Baris', values: buckets.map((bucket) => bucket.rows) },
      { name: 'Coverage %', values: buckets.map((bucket) => bucket.rows > 0 ? bucket.coveragePct : null) },
      { name: 'Perubahan %', values: buckets.map((bucket) => bucket.changePct) },
    ],
    theme,
    M,
    2.58,
    12.16,
    3.7,
  )
  slide.addText(
    `Rentang persis: ${analysis.selectedRangeLabel}. Rincian halaman ${chunkIndex + 1}/${chunkCount}. ${analysis.validRows} nilai metrik valid dari ${analysis.datedRows} baris bertanggal. ${analysis.missingBucketCount} periode tanpa baris.` +
      (analysis.partialStartPeriod || analysis.partialEndPeriod ? ` Bulan pertama/terakhir yang dipilih adalah periode parsial, bukan total sebulan penuh.` : ''),
    {
      x: M, y: 6.52, w: 12.16, h: 0.35,
      fontFace: FONT_BODY, fontSize: 9, color: hex(theme.text), margin: 0, fit: 'shrink',
    },
  )
}

function addNativeChart(slide: pptxgen.Slide, chart: ChartWidgetConfig, deck: InsightDeckData, theme: DashboardThemeColors, x: number, y: number, w: number, h: number) {
  const prepared = buildChartSeries(chart, deck.dataset.columns, deck.rows)
  if (!prepared || prepared.labels.length === 0) {
    slide.addText('Tidak ada data valid untuk konfigurasi grafik ini.', {
      x, y: y + h / 2 - 0.2, w, h: 0.4, fontFace: FONT_BODY,
      fontSize: 12, color: hex(theme.text), align: 'center', margin: 0,
    })
    return
  }
  if (prepared.table) {
    addEditableTable(slide, prepared.labels, prepared.series, theme, x + 0.12, y + 0.16, w - 0.24, h - 0.32)
    return
  }
  const chartType = chart.chartType === 'pie' ? 'doughnut'
    : chart.chartType === 'line' ? 'line'
      : chart.chartType === 'area' ? 'area'
        : chart.chartType === 'scatter' ? 'scatter'
          : 'bar'
  const chartData = chart.chartType === 'scatter' && 'scatterXValues' in prepared
    ? [
        { name: prepared.scatterXName, values: prepared.scatterXValues },
        { name: prepared.series[0]?.name ?? 'Y', values: prepared.scatterYValues },
      ]
    : prepared.series.map((series) => ({
        name: series.name,
        labels: prepared.labels,
        values: series.values,
      }))
  const primaryColor = chart.cardStyle?.accent ? hex(chart.cardStyle.accent) : hex(theme.charts[0] ?? theme.accent)
  const secondaryColor = hex(theme.charts[1] ?? theme.accent)
  const commonOptions = {
    x, y, w, h,
    catAxisLabelFontFace: FONT_BODY, catAxisLabelFontSize: 9,
    valAxisLabelFontFace: FONT_BODY, valAxisLabelFontSize: 8,
    showLegend: chartData.length > 1,
    showTitle: false,
    chartColors: chart.cardStyle?.accent ? [primaryColor, ...theme.charts.slice(1).map(hex)] : theme.charts.map(hex),
    showCatAxisTitle: false,
    showValAxisTitle: false,
    showLeaderLines: chart.chartType === 'pie',
    showPercent: chart.chartType === 'pie',
    showLabel: chart.chartType === 'pie',
    showSerName: false,
    legendFontFace: FONT_BODY,
    legendFontSize: 8,
    showValue: chart.chartType === 'pie',
    valGridLine: { color: hex(blend(theme.text, theme.card, 0.9)), size: 0.7 },
    catAxisLineColor: hex(blend(theme.text, theme.card, 0.82)),
    valAxisLineColor: hex(blend(theme.text, theme.card, 0.82)),
    barDir: chart.chartType === 'bar' ? 'bar' : 'col',
    barGrouping: chart.stackMode === 'stacked' ? 'stacked' : 'clustered',
    barGapWidthPct: 65,
    layout: { x: 0.08, y: 0.05, w: 0.84, h: 0.8 },
  }

  // A combo chart has two measures with different visual encodings, not two
  // clustered columns. Use a native bar + line chart so both series remain
  // separately editable in PowerPoint.
  if (chart.chartType === 'combo' && chart.secondaryValueFieldId && chartData.length >= 2) {
    const primary = chartData[0]!
    const secondary = chartData[1]!
    const comboTypes = [
      {
        type: 'bar' as const,
        data: [primary],
        options: {
          barDir: 'col' as const,
          barGrouping: chart.stackMode === 'stacked' ? 'stacked' as const : 'clustered' as const,
          chartColors: [primaryColor],
        },
      },
      {
        type: 'line' as const,
        data: [secondary],
        options: {
          chartColors: [secondaryColor],
          secondaryValAxis: true,
          secondaryCatAxis: true,
          lineSize: 2,
          lineDataSymbol: 'circle' as const,
          lineDataSymbolSize: 4,
        },
      },
    ]
    // PptxGenJS exposes multiple addChart overloads; its declarations currently
    // resolve the combo-chart options overload as an array overload. The runtime
    // API accepts (comboTypes, options), as documented for native combo charts.
    const addComboChart = slide.addChart.bind(slide) as unknown as (
      types: typeof comboTypes,
      options: typeof commonOptions & {
        valAxes: Array<Record<string, unknown>>
        catAxes: Array<Record<string, unknown>>
      },
    ) => void
    addComboChart(comboTypes, {
      ...commonOptions,
      valAxes: [
        { valAxisLabelFontFace: FONT_BODY, valAxisLabelFontSize: 8 },
        { valAxisLabelFontFace: FONT_BODY, valAxisLabelFontSize: 8, valGridLine: { style: 'none' as const } },
      ],
      catAxes: [
        { catAxisLabelFontFace: FONT_BODY, catAxisLabelFontSize: 9 },
        { catAxisHidden: true },
      ],
    })
    return
  }

  slide.addChart(chartType, chartData, commonOptions)
}

function addChartSlide(slide: pptxgen.Slide, chart: ChartWidgetConfig, deck: InsightDeckData, theme: DashboardThemeColors, page: number) {
  addBase(slide, deck, theme, page, chart.title, 'VISUALISASI DASHBOARD')
  const cardFill = chart.cardStyle?.background ?? theme.card
  addCard(slide, theme, M, 1.48, 12.16, 5.35, cardFill)
  const category = findDatasetColumn(deck.dataset.columns, chart.categoryFieldId)
  const value = findDatasetColumn(deck.dataset.columns, chart.valueFieldId)
  slide.addText(chart.chartType === 'scatter' ?
    [
      { text: findDatasetColumn(deck.dataset.columns, chart.secondaryValueFieldId)?.displayName ?? 'X', options: { bold: true } },
      { text: '  ×  ' + (value?.displayName ?? 'Y'), options: { bold: false } },
    ] :
    [
    { text: category ? category.displayName : 'Kategori', options: { bold: true } },
    { text: '  ·  ' + (value?.displayName ?? 'Jumlah'), options: { bold: false } },
    ],
    {
    x: M + 0.25, y: 1.68, w: 11.6, h: 0.22, fontFace: FONT_BODY,
    fontSize: 9, color: hex(theme.text), margin: 0,
  })
  addNativeChart(slide, chart, deck, theme, M + 0.22, 2.05, 11.7, 4.45)
}

function addAdviceSlide(slide: pptxgen.Slide, deck: InsightDeckData, theme: DashboardThemeColors, page: number, insights: InsightSlide[]) {
  addBase(slide, deck, theme, page, 'Saran & langkah berikutnya', 'REKOMENDASI')
  const actions = insights.filter((item): item is Extract<InsightSlide, {kind:'finding'}> => item.kind === 'finding')
    .map((item) => partsOf(item.text).find((part) => part.label === 'Tindakan')?.value)
    .filter((value): value is string => Boolean(value))
  const unique = [...new Set(actions)].slice(0, 6)
  unique.forEach((action, index) => {
    const y = 1.52 + index * 0.82
    addCard(slide, theme, M, y, 12.16, 0.68)
    slide.addText(String(index + 1).padStart(2, '0'), {
      x: M + 0.2, y: y + 0.2, w: 0.42, h: 0.2, fontFace: FONT_HEAD, fontSize: 11,
      bold: true, color: hex(theme.accent), margin: 0,
    })
    slide.addText(action, {
      x: M + 0.75, y: y + 0.14, w: 11.05, h: 0.4, fontFace: FONT_BODY,
      fontSize: 10, color: hex(theme.text), margin: 0, valign: 'middle', fit: 'shrink',
    })
  })
}

function addCover(slide: pptxgen.Slide, deck: InsightDeckData, theme: DashboardThemeColors, total: number) {
  slide.background = { color: hex(getCanvasColor(deck, theme)) }
  const canvasText = hex(canvasTextColor(deck, theme))
  const background = deck.dashboard.background
  if (background?.kind === 'image' && background.dataUrl.startsWith('data:image/')) {
    slide.addImage({ data: background.dataUrl, x: 0, y: 0, w: W, h: H, transparency: 60 })
  }
  slide.addShape('rect', {
    x: 0, y: 0, w: 0.18, h: H,
    fill: { color: hex(theme.accent) }, line: { color: hex(theme.accent), transparency: 100 },
  })
  slide.addText('DASHCRAFT  /  DATA STORY', {
    x: M, y: 0.72, w: 5.2, h: 0.24, fontFace: FONT_BODY, fontSize: 9,
    bold: true, charSpacing: 2, color: hex(theme.accent), margin: 0,
  })
  slide.addText(deck.dashboard.name, {
    x: M, y: 1.42, w: 10.8, h: 1.15, fontFace: FONT_HEAD, fontSize: 36,
    bold: true, color: canvasText, margin: 0, breakLine: false, fit: 'shrink',
    valign: 'middle',
  })
  slide.addText('Laporan analisis yang mengikuti tema dashboard, dengan grafik dan seluruh elemen teks yang dapat diedit di PowerPoint.', {
    x: M, y: 2.72, w: 9.4, h: 0.58, fontFace: FONT_BODY, fontSize: 14,
    color: hex(blend(canvasText, getCanvasColor(deck, theme), 0.22)), margin: 0,
    breakLine: false, fit: 'shrink',
  })
  const meta = [
    ['BARIS DIANALISIS', deck.rows.length.toLocaleString('id-ID')],
    ['TEMUAN', String(total)],
    ['GRAFIK DASHBOARD', String(deck.dashboard.widgets.filter((widget) => widget.kind === 'chart' && widget.visible).length)],
    ['SUMBER DATA', cleanText(deck.dataset.sourceFileName, 42)],
  ]
  const gap = 0.18
  const cardW = (12.16 - gap * 3) / 4
  meta.forEach(([label, value], index) => {
    const x = M + index * (cardW + gap)
    addCard(slide, theme, x, 4.18, cardW, 1.0)
    slide.addText(label!, {
      x: x + 0.16, y: 4.36, w: cardW - 0.3, h: 0.15,
      fontFace: FONT_BODY, fontSize: 7, bold: true, color: hex(theme.accent), margin: 0,
    })
    slide.addText(value!, {
      x: x + 0.16, y: 4.65, w: cardW - 0.3, h: 0.3,
      fontFace: FONT_HEAD, fontSize: index === 3 ? 12 : 20, bold: true,
      color: hex(theme.text), margin: 0, fit: 'shrink',
    })
  })
  slide.addText('Editable PowerPoint  ·  Teks, kartu, tabel, dan grafik native', {
    x: M, y: 6.76, w: 8.5, h: 0.22,
    fontFace: FONT_BODY, fontSize: 9, color: hex(theme.accent), margin: 0,
  })
}

function addSummarySlide(slide: pptxgen.Slide, deck: InsightDeckData, theme: DashboardThemeColors, page: number) {
  addBase(slide, deck, theme, page, 'Ringkasan eksekutif', 'RINGKASAN')
  if (deck.kpis.length > 0) addKpiGrid(slide, deck, theme, 1.48, 1.55)
  const y = deck.kpis.length > 3 ? 5.02 : deck.kpis.length > 0 ? 3.42 : 1.5
  const warnings = deck.dataset.warnings.filter((warning) => warning.severity !== 'info')
  addCard(slide, theme, M, y, 12.16, 1.45)
  slide.addText('KONTEKS & KUALITAS DATA', {
    x: M + 0.2, y: y + 0.18, w: 4, h: 0.16,
    fontFace: FONT_BODY, fontSize: 8, bold: true, color: hex(theme.accent), margin: 0,
  })
  const context = deck.rows.length + ' baris berada dalam cakupan filter saat ini. ' +
    warnings.length + ' peringatan impor non-informatif tercatat. Insight menggunakan nilai valid per metrik; data kosong tidak diimputasi.'
  slide.addText(context, {
    x: M + 0.2, y: y + 0.48, w: 11.72, h: 0.68,
    fontFace: FONT_BODY, fontSize: 11, color: hex(theme.text), margin: 0, fit: 'shrink',
  })
}

export async function exportInsightDeckToPptx(
  deck: InsightDeckData,
  theme: DashboardThemeColors,
): Promise<void> {
  const PptxGenJS = (await import('pptxgenjs')).default
  const presentation = new PptxGenJS()
  presentation.layout = 'LAYOUT_WIDE'
  presentation.author = 'DASHCRAFT'
  presentation.subject = 'Editable dashboard insight presentation'
  presentation.title = deck.dashboard.name
  presentation.company = 'DASHCRAFT'
  presentation.theme = { headFontFace: FONT_HEAD, bodyFontFace: FONT_BODY }

  const slides = buildInsightSlides(
    deck.dashboard,
    { ...deck.dataset, rows: deck.rows, rowCount: deck.rows.length },
    deck.rows,
    deck.periodMode ?? 'auto',
    deck.filterState,
  )
  const findings = slides.filter((item) => item.kind === 'finding')
  const periodSlides = slides.filter((item): item is Extract<InsightSlide, { kind: 'period' }> => item.kind === 'period')
  const charts = slides.filter((item): item is Extract<InsightSlide, { kind: 'visual' }> => item.kind === 'visual')
  let page = 1
  const coverSlide = presentation.addSlide()
  addCover(coverSlide, deck, theme, findings.length)
  coverSlide.addNotes(buildSpeakerNotes(deck,
    'SAMPUL — ' + deck.dashboard.name + '. Presentasi ini merangkum insight otomatis, analisis periode, KPI, dan visual dashboard.',
  ))
  page += 1

  const summarySlide = presentation.addSlide()
  addSummarySlide(summarySlide, deck, theme, page++)
  const kpiNotes = deck.kpis.slice(0, 6).map((widget) => {
    const field = findDatasetColumn(deck.dataset.columns, widget.fieldId)
    const secondary = findDatasetColumn(deck.dataset.columns, widget.secondaryFieldId)
    const value = computeKpiMetric(deck.rows, widget.metric, field, secondary)
    return widget.title + ': ' + formatNumber(value, widget.numberFormat) + ' (' + (field?.displayName ?? 'jumlah baris') + ').'
  })
  summarySlide.addNotes(buildSpeakerNotes(deck,
    'RINGKASAN EKSEKUTIF\n' + (kpiNotes.length ? kpiNotes.join('\n') : 'Tidak ada KPI terlihat yang dapat diringkas.') +
    '\n\nJumlah temuan otomatis: ' + findings.length + '.',
  ))

  periodSlides.forEach((periodSlide) => {
    const chunkCount = Math.max(1, Math.ceil(periodSlide.analysis.buckets.length / 9))
    for (let chunkIndex = 0; chunkIndex < chunkCount; chunkIndex += 1) {
      const periodPage = presentation.addSlide()
      addPeriodAnalysisPage(periodPage, periodSlide.analysis, deck, theme, page++, chunkIndex, chunkCount)
      const buckets = periodSlide.analysis.buckets.slice(chunkIndex * 9, chunkIndex * 9 + 9)
      const bucketNotes = buckets.map((bucket) =>
        bucket.label + ': ' + (bucket.value === null ? 'tidak ada nilai terukur' : formatNumber(bucket.value)) +
        '; baris=' + bucket.rows + '; nilai valid=' + bucket.validRows +
        '; coverage=' + formatNumber(bucket.coveragePct) + '%' +
        '; perubahan=' + (bucket.delta === null ? 'tidak dibandingkan' : formatNumber(bucket.delta)),
      )
      periodPage.addNotes(buildSpeakerNotes(deck, [
        'ANALISIS PERIODE — ' + periodSlide.analysis.metricLabel + ' (' + periodSlide.analysis.metricMode + ').',
        'Rentang terpilih: ' + periodSlide.analysis.selectedRangeLabel + '. Mode: ' + periodSlide.analysis.mode + '.',
        'Nilai valid: ' + periodSlide.analysis.validRows + ' dari ' + periodSlide.analysis.datedRows +
          ' baris bertanggal (' + formatNumber(periodSlide.analysis.coveragePct) + '% coverage).',
        'Perubahan bersih: ' + (periodSlide.analysis.netChange === null ? 'belum dapat dihitung' : formatNumber(periodSlide.analysis.netChange)) +
          '; periode hilang: ' + periodSlide.analysis.missingBucketCount +
          '; periode parsial awal/akhir: ' + periodSlide.analysis.partialStartPeriod + '/' + periodSlide.analysis.partialEndPeriod + '.',
        'Bucket pada halaman ini:\n' + (bucketNotes.join('\n') || 'Tidak ada bucket.'),
        'Periode tanpa nilai tidak diperlakukan sebagai nol.',
      ].join('\n\n')))
    }
  })

  findings.forEach((insight) => {
    const slide = presentation.addSlide()
    addInsightSlide(slide, insight, deck, theme, page++)
    slide.addNotes(buildSpeakerNotes(deck,
      'TEMUAN — ' + insight.label + '\n\n' + insight.text +
      '\n\nTeks temuan sumber sebelum edit pengguna:\n' + insight.evidenceText,
    ))
    if (!insight.chart) {
      const evidence = buildInsightEvidence(insight.evidenceText, deck.dataset, deck.rows)
      if (evidence) {
        const evidenceSlide = presentation.addSlide()
        addFindingEvidencePage(evidenceSlide, evidence, deck, theme, page++, insight.label)
        evidenceSlide.addNotes(buildSpeakerNotes(deck,
          'BUKTI BARIS SUMBER — ' + insight.label + '\n' +
          evidence.summary + '\n' + evidence.method +
          '\nKolom bukti: ' + evidence.columns.join(', ') +
          (evidence.totalMatchingRows > 0
            ? '\nContoh yang ditampilkan: ' + evidence.samples.length +
              ' dari ' + evidence.totalMatchingRows + ' baris yang cocok.'
            : '\nContoh yang ditampilkan: ' + evidence.samples.length +
              ' contoh umum dataset; tidak ada baris yang dipastikan cocok dengan temuan.'),
        ))
      }
    }
  })

  const advice = presentation.addSlide()
  addAdviceSlide(advice, deck, theme, page++, findings)
  const savedAiAdvice = deck.dashboard.insightEdits?.['ai-advice'] ?? ''
  advice.addNotes(buildSpeakerNotes(deck,
    'SARAN & LANGKAH BERIKUTNYA\n' +
    findings.map((item) => {
      const action = partsOf(item.text).find((part) => part.label === 'Tindakan')?.value
      return action ? '- ' + action : ''
    }).filter(Boolean).join('\n') +
    (savedAiAdvice ? '\n\nInsight AI tersimpan:\n' + savedAiAdvice : '\n\nTidak ada teks Insight AI tersimpan pada dashboard saat ekspor.'),
  ))

  charts.forEach((item) => {
    const slide = presentation.addSlide()
    addChartSlide(slide, item.chart, deck, theme, page++)
    const widget = item.chart
    const category = findDatasetColumn(deck.dataset.columns, widget.categoryFieldId)
    const value = findDatasetColumn(deck.dataset.columns, widget.valueFieldId)
    const series = findDatasetColumn(deck.dataset.columns, widget.seriesFieldId)
    const secondary = findDatasetColumn(deck.dataset.columns, widget.secondaryValueFieldId)
    slide.addNotes(buildSpeakerNotes(deck, [
      'VISUAL DASHBOARD — ' + widget.title + '.',
      'Jenis: ' + widget.chartType + '; agregasi: ' + widget.aggregation + '; kategori: ' +
        (category?.displayName ?? 'tidak ditentukan') + '; nilai: ' + (value?.displayName ?? 'jumlah baris') + '.',
      'Series: ' + (series?.displayName ?? 'tidak ada') +
        '; nilai sekunder: ' + (secondary?.displayName ?? 'tidak ada') +
        '; date grouping: ' + widget.dateGroup + '; sort: ' + widget.sort + '; limit: ' + widget.limit + '.',
      'Perbandingan: ' + (widget.comparisonType ?? 'none') +
        (widget.comparisonValue !== undefined ? ' (' + widget.comparisonValue + ')' : '') + '.',
    ].join('\n')))
  })

  const closing = presentation.addSlide()
  addBase(closing, deck, theme, page, 'Analisis selesai · keputusan tetap berbasis bukti', 'PENUTUP')
  addCard(closing, theme, M, 1.62, 12.16, 2.2)
  closing.addText('Gunakan angka terukur bersama cakupan datanya.', {
    x: M + 0.32, y: 2.03, w: 11.5, h: 0.52,
    fontFace: FONT_HEAD, fontSize: 25, bold: true, color: hex(theme.text), margin: 0, fit: 'shrink',
  })
  closing.addText('Periksa kelengkapan per metrik dan segmen, pertahankan catatan validasi, serta jangan menyamakan nilai terukur dengan total sebenarnya saat cakupan belum penuh.', {
    x: M + 0.32, y: 2.78, w: 11.2, h: 0.62,
    fontFace: FONT_BODY, fontSize: 12, color: hex(theme.text), margin: 0, fit: 'shrink',
  })
  closing.addNotes(buildSpeakerNotes(deck,
    'PENUTUP — Periksa cakupan, nilai valid, periode hilang, dan batas interpretasi sebelum menggunakan temuan sebagai dasar keputusan.',
  ))
  const fileName = buildExportFileName(deck.dashboard.name, 'pptx')
  await presentation.writeFile({ fileName })
}
