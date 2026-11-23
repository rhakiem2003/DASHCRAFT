import * as XLSX from 'xlsx'
import type { Dataset, DatasetColumn, DatasetRow } from '@/domain/dataset.types'
import type { ChartWidgetConfig, Dashboard } from '@/domain/dashboard.types'
import { EMPTY_FILTER_STATE, type ActiveFilterState } from '@/domain/filter.types'
import { aggregateHistogram, aggregateMatrix, aggregateSeries, getAggregationLabel } from './aggregation.service'
import { formatCsvValue } from './export.service'
import { chartUsesSeries } from './widget-validation'
import { getCategoryLabel, toDate, toNumber } from '@/lib/value-utils'
import { createStoredZip, readStoredZip, type ZipEntry } from './zip-store.service'
import {
  generatePivotCacheDefinition,
  generatePivotTable,
  updateContentTypes,
  updateWorkbookRels,
  updateWorkbookXml,
} from './excel/xml-templates'

type ExcelCell = string | number | boolean | Date | null

function findColumn(columns: DatasetColumn[], id?: string): DatasetColumn | undefined {
  return id ? columns.find((column) => column.id === id) : undefined
}

function excelCell(value: unknown, column: DatasetColumn): ExcelCell {
  if (value === null || value === undefined) return null
  if (column.type === 'number') {
    const number = toNumber(value)
    return number === null ? formatCsvValue(value) : number
  }
  if (column.type === 'boolean') return typeof value === 'boolean' ? value : formatCsvValue(value)
  if (column.type === 'date') {
    if (value instanceof Date && !Number.isNaN(value.getTime())) return value
    const parsed = toDate(value)
    return parsed ?? formatCsvValue(value)
  }
  return formatCsvValue(value)
}

function sheetFromRows(rows: ExcelCell[][], widths: number[] = []): XLSX.WorkSheet {
  const sheet = XLSX.utils.aoa_to_sheet(rows)
  if (widths.length) sheet['!cols'] = widths.map((wch) => ({ wch }))
  return sheet
}

function xmlEscape(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;')
}

function uniqueTableHeaders(columns: DatasetColumn[]): string[] {
  const used = new Set<string>()
  return columns.map((column, index) => {
    const base = column.displayName.trim() || `Kolom ${index + 1}`
    let header = base
    let suffix = 2
    while (used.has(header.toLocaleLowerCase())) {
      header = `${base} (${suffix})`
      suffix += 1
    }
    used.add(header.toLocaleLowerCase())
    return header
  })
}

function textPart(entries: ZipEntry[], path: string): string {
  const entry = entries.find((item) => item.path === path)
  if (!entry || typeof entry.content !== 'string') throw new Error(`XLSX entry ${path} is missing or not text.`)
  return entry.content
}

function addDataTable(entries: ZipEntry[], headers: string[], range: string): void {
  const worksheetPath = 'xl/worksheets/sheet1.xml'
  const contentTypesPath = '[Content_Types].xml'
  const worksheet = textPart(entries, worksheetPath)
  const contentTypes = textPart(entries, contentTypesPath)
  if (entries.some((entry) => entry.path === 'xl/worksheets/_rels/sheet1.xml.rels' || entry.path === 'xl/tables/table1.xml')) {
    throw new Error('The XLSX already contains Data worksheet table parts.')
  }
  if (!worksheet.includes('</worksheet>') || !contentTypes.includes('</Types>')) {
    throw new Error('The generated XLSX is missing required OOXML closing elements.')
  }

  const tableColumns = headers.map((name, index) => `    <tableColumn id="${index + 1}" name="${xmlEscape(name)}"/>`).join('\n')
  const tableXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    `<table xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" id="1" name="DashcraftData" displayName="DashcraftData" ref="${range}" totalsRowShown="0">`,
    `  <autoFilter ref="${range}"/>`,
    `  <tableColumns count="${headers.length}">`,
    tableColumns,
    '  </tableColumns>',
    '  <tableStyleInfo name="TableStyleMedium2" showFirstColumn="0" showLastColumn="0" showRowStripes="1" showColumnStripes="0"/>',
    '</table>',
  ].join('\n')
  const relationships = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    '  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/table" Target="../tables/table1.xml"/>',
    '</Relationships>',
  ].join('\n')
  const sheetWithTable = worksheet.replace('</worksheet>', '<tableParts count="1"><tablePart r:id="rId1"/></tableParts></worksheet>')
  const contentTypesWithTable = contentTypes.replace(
    '</Types>',
    '<Override PartName="/xl/tables/table1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml"/></Types>',
  )
  const worksheetEntry = entries.find((entry) => entry.path === worksheetPath)!
  const contentTypesEntry = entries.find((entry) => entry.path === contentTypesPath)!
  worksheetEntry.content = sheetWithTable
  contentTypesEntry.content = contentTypesWithTable
  entries.push(
    { path: 'xl/worksheets/_rels/sheet1.xml.rels', content: relationships },
    { path: 'xl/tables/table1.xml', content: tableXml },
  )
}

function setColumnNumberFormat(
  sheet: XLSX.WorkSheet,
  columnIndex: number,
  rowStart: number,
  rowEnd: number,
  format: string,
): void {
  for (let row = rowStart; row <= rowEnd; row += 1) {
    const address = XLSX.utils.encode_cell({ r: row, c: columnIndex })
    const cell = sheet[address]
    if (cell && typeof cell.v === 'number') cell.z = format
  }
}

function dashboardFilterRows(
  dashboard: Dashboard,
  columns: DatasetColumn[],
  filterState: ActiveFilterState,
): ExcelCell[][] {
  const rows: ExcelCell[][] = [['Filter', 'Jenis', 'Pilihan saat ekspor']]
  for (const filter of dashboard.filters) {
    const column = findColumn(columns, filter.fieldId)
    const label = column?.displayName ?? filter.label
    if (filter.kind === 'dateRange') {
      const range = filterState.dateRanges[filter.fieldId] ?? {}
      const start = range.start || 'Tanpa batas awal'
      const end = range.end || 'Tanpa batas akhir'
      rows.push([label, 'Rentang tanggal', `${start} – ${end}`])
    } else {
      const selected = filterState.categoryValues[filter.fieldId] ?? []
      rows.push([label, 'Kategori', selected.length ? selected.join(', ') : 'Semua nilai'])
    }
  }
  if (dashboard.filters.length === 0) rows.push(['Tidak ada filter', '', 'Semua data'])
  return rows
}

function imageBytes(dataUrl: string): Uint8Array {
  const match = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl)
  if (!match?.[1]) throw new Error('Snapshot dashboard bukan PNG yang valid.')
  const binary = atob(match[1])
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

function ensureDefaultContentType(contentTypes: string, extension: string, contentType: string): string {
  if (new RegExp(`<Default\\b[^>]*Extension=["']${extension}["']`).test(contentTypes)) return contentTypes
  return contentTypes.replace('</Types>', `<Default Extension="${extension}" ContentType="${contentType}"/></Types>`)
}

function addDashboardSnapshot(
  entries: ZipEntry[],
  dataUrl: string,
  width: number,
  height: number,
  anchorRow: number,
): void {
  const worksheetPath = 'xl/worksheets/sheet3.xml'
  const worksheetRelsPath = 'xl/worksheets/_rels/sheet3.xml.rels'
  const drawingPath = 'xl/drawings/drawing1.xml'
  const drawingRelsPath = 'xl/drawings/_rels/drawing1.xml.rels'
  const mediaPath = 'xl/media/dashboard.png'
  const contentTypesPath = '[Content_Types].xml'
  const worksheet = textPart(entries, worksheetPath)
  let contentTypes = textPart(entries, contentTypesPath)
  if (!worksheet.includes('</worksheet>')) throw new Error('The Dashboard worksheet XML is incomplete.')
  if (entries.some((entry) => [worksheetRelsPath, drawingPath, drawingRelsPath, mediaPath].includes(entry.path))) {
    throw new Error('The generated XLSX already contains Dashboard drawing parts.')
  }

  const cx = Math.max(1, Math.round(width * 9525))
  const cy = Math.max(1, Math.round(height * 9525))
  const drawing = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
    '  <xdr:oneCellAnchor>',
    `    <xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${anchorRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>`,
    `    <xdr:ext cx="${cx}" cy="${cy}"/>`,
    '    <xdr:pic>',
    '      <xdr:nvPicPr><xdr:cNvPr id="1" name="Dashboard snapshot"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>',
    '      <xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>',
    `      <xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr>`,
    '    </xdr:pic>',
    '    <xdr:clientData/>',
    '  </xdr:oneCellAnchor>',
    '</xdr:wsDr>',
  ].join('\n')
  const worksheetRelationships = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    '  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>',
    '</Relationships>',
  ].join('\n')
  const drawingRelationships = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    '  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/dashboard.png"/>',
    '</Relationships>',
  ].join('\n')
  const worksheetWithDrawing = worksheet.replace('</worksheet>', '<drawing r:id="rId1"/></worksheet>')
  contentTypes = ensureDefaultContentType(contentTypes, 'png', 'image/png')
  contentTypes = contentTypes.replace(
    '</Types>',
    '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>',
  )
  entries.find((entry) => entry.path === worksheetPath)!.content = worksheetWithDrawing
  entries.find((entry) => entry.path === contentTypesPath)!.content = contentTypes
  entries.push(
    { path: worksheetRelsPath, content: worksheetRelationships },
    { path: drawingPath, content: drawing },
    { path: drawingRelsPath, content: drawingRelationships },
    { path: mediaPath, content: imageBytes(dataUrl) },
  )
}

function activateDashboardSheet(entries: ZipEntry[]): void {
  const workbook = textPart(entries, 'xl/workbook.xml')
  const view = workbook.match(/<workbookView\b([^>]*)\/>/)
  if (!view) {
    const workbookPr = workbook.match(/<workbookPr\b[^>]*\/>/)
    if (!workbookPr) return
    entries.find((entry) => entry.path === 'xl/workbook.xml')!.content = workbook.replace(
      workbookPr[0],
      `${workbookPr[0]}<bookViews><workbookView activeTab="2"/></bookViews>`,
    )
    return
  }
  const attrs = view[1] ?? ''
  const nextAttrs = /\bactiveTab=/.test(attrs)
    ? attrs.replace(/\bactiveTab="[^"]*"/, 'activeTab="2"')
    : `${attrs} activeTab="2"`
  entries.find((entry) => entry.path === 'xl/workbook.xml')!.content = workbook.replace(view[0], `<workbookView${nextAttrs}/>`)
}

function appendChartSummary(
  output: ExcelCell[][],
  widget: ChartWidgetConfig,
  rows: DatasetRow[],
  columns: DatasetColumn[],
): void {
  const category = findColumn(columns, widget.categoryFieldId)
  const valueField = findColumn(columns, widget.valueFieldId)
  const seriesField = chartUsesSeries(widget.chartType) ? findColumn(columns, widget.seriesFieldId) : undefined
  const comparisonField = findColumn(columns, widget.comparisonFieldId)
  if (!category) return

  output.push([])
  output.push([widget.title, `Grafik ${widget.chartType}`, `Metrik: ${getAggregationLabel(widget.aggregation)}`])
  output.push(['Kategori', 'Nilai', 'Pembanding', 'Delta', 'Delta %'])

  if (widget.chartType === 'histogram') {
    const histogram = aggregateHistogram(rows, {
      field: category,
      binCount: widget.limit,
      aggregation: widget.aggregation,
      valueField,
    })
    histogram.points.forEach((point) => output.push([point.label, point.value, null, null, null]))
    return
  }

  if (widget.comparisonType === 'segment' && comparisonField && widget.comparisonValueA && widget.comparisonValueB) {
    const rowsA = rows.filter((row) => getCategoryLabel(row[comparisonField.id]) === widget.comparisonValueA)
    const rowsB = rows.filter((row) => getCategoryLabel(row[comparisonField.id]) === widget.comparisonValueB)
    const seriesA = aggregateSeries(rowsA, {
      categoryField: category, valueField, aggregation: widget.aggregation,
      dateGroup: widget.dateGroup, sort: widget.sort, limit: widget.limit,
    }).points
    const seriesB = aggregateSeries(rowsB, {
      categoryField: category, valueField, aggregation: widget.aggregation,
      dateGroup: widget.dateGroup, sort: widget.sort, limit: widget.limit,
    }).points
    const labels = new Map<string, { label: string; a?: number; b?: number }>()
    seriesA.forEach((point) => labels.set(point.key, { label: point.label, a: point.value }))
    seriesB.forEach((point) => {
      const existing = labels.get(point.key) ?? { label: point.label }
      existing.b = point.value
      labels.set(point.key, existing)
    })
    output[output.length - 1] = [
      'Kategori', `A: ${widget.comparisonValueA}`, `B: ${widget.comparisonValueB}`, 'Delta A−B', 'Delta %',
    ]
    for (const entry of labels.values()) {
      const a = entry.a ?? 0
      const b = entry.b ?? 0
      output.push([entry.label, a, b, a - b, b === 0 ? null : (a - b) / Math.abs(b)])
    }
    return
  }

  if (seriesField) {
    const matrix = aggregateMatrix(rows, {
      categoryField: category,
      seriesField,
      valueField,
      aggregation: widget.aggregation,
      dateGroup: widget.dateGroup,
      sort: widget.sort,
      limit: widget.limit,
    })
    const seriesLabels = matrix.series.map((item) => item.label)
    output[output.length - 1] = ['Kategori', ...seriesLabels, 'Total']
    matrix.rows.forEach((item) => {
      output.push([item.label, ...matrix.series.map((series) => item.values[series.key] ?? 0), item.total])
    })
    return
  }

  const result = aggregateSeries(rows, {
    categoryField: category,
    valueField,
    aggregation: widget.aggregation,
    dateGroup: widget.dateGroup,
    sort: widget.sort,
    limit: widget.limit,
    comparisonType: widget.comparisonType,
    comparisonValue: widget.comparisonValue,
  })
  result.points.forEach((point) => output.push([
    point.label,
    point.value,
    point.comparisonValue ?? null,
    point.delta ?? null,
    point.deltaPct ?? null,
  ]))
}


function addPivotTableParts(
  entries: ZipEntry[],
  dashboard: Dashboard,
  dataset: Dataset,
  dataRange: string,
): void {
  const columnNames = dataset.columns.map((c) => c.displayName)
  const cacheDefinition = generatePivotCacheDefinition(dataset.columns.length, columnNames, dataRange)

  // 1. Add Pivot Cache
  entries.push({ path: 'xl/pivotCache/pivotCacheDefinition1.xml', content: cacheDefinition })

  // 2. Add Pivot Tables for each chart
  const charts = dashboard.widgets.filter((w): w is ChartWidgetConfig => w.visible && w.kind === 'chart')
  charts.forEach((widget, index) => {
    const tableId = index + 1
    const categoryIdx = dataset.columns.findIndex(c => c.id === widget.categoryFieldId)
    const valueIdx = dataset.columns.findIndex(c => c.id === widget.valueFieldId)

    if (categoryIdx === -1 || valueIdx === -1) return

    const pivotTable = generatePivotTable(
      widget.title || `PivotTable${tableId}`,
      1, // cacheId
      categoryIdx,
      valueIdx,
      widget.aggregation
    )
    entries.push({ path: `xl/pivotTables/pivotTable${tableId}.xml`, content: pivotTable })

    // Add relationship from Pivot sheet to PivotTable
    const pivotRelsPath = 'xl/worksheets/_rels/sheet2.xml.rels'
    let pivotRels = entries.find(e => e.path === pivotRelsPath)?.content as string || '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    if (!pivotRels.includes('</Relationships>')) pivotRels += '</Relationships>'

    const relId = `rId${tableId}`
    const newRel = `<Relationship Id="${relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/pivotTable" Target="../pivotTables/pivotTable${tableId}.xml"/>`
    pivotRels = pivotRels.replace('</Relationships>', `${newRel}</Relationships>`)

    const existingRelIdx = entries.findIndex(e => e.path === pivotRelsPath)
    if (existingRelIdx !== -1) entries[existingRelIdx].content = pivotRels
    else entries.push({ path: pivotRelsPath, content: pivotRels })

    // Update Pivot worksheet to include tablePart
    const pivotSheetPath = 'xl/worksheets/sheet2.xml'
    const pivotSheet = entries.find(e => e.path === pivotSheetPath)!
    const sheetXml = pivotSheet.content as string
    if (!sheetXml.includes('<pivotTables')) {
      pivotSheet.content = sheetXml.replace('</worksheet>', `<pivotTables count="${charts.length}"><pivotTable r:id="rId1"/></pivotTables></worksheet>`)
    } else {
      pivotSheet.content = sheetXml.replace('</pivotTables>', `<pivotTable r:id="${relId}"/></pivotTables>`)
    }
  })

  // 3. Register in Workbook and [Content_Types]
  const ctEntry = entries.find(e => e.path === '[Content_Types].xml')!
  ctEntry.content = updateContentTypes(ctEntry.content as string, charts.length)

  const wbRelsEntry = entries.find(e => e.path === 'xl/_rels/workbook.xml.rels')!
  const nextRelId = (wbRelsEntry.content.toString().match(/rId(\d+)/g)?.length ?? 10) + 1
  wbRelsEntry.content = updateWorkbookRels(wbRelsEntry.content as string, nextRelId)

  const wbEntry = entries.find(e => e.path === 'xl/workbook.xml')!
  wbEntry.content = updateWorkbookXml(wbEntry.content as string, 1, nextRelId)
}

export function buildDashboardExcelBlob(
  dashboard: Dashboard,
  dataset: Dataset,
  filteredRows: DatasetRow[],
  filterState: ActiveFilterState = EMPTY_FILTER_STATE,
  snapshot?: { dataUrl: string; width: number; height: number },
): Blob {
  if (dataset.columns.length === 0) throw new Error('Dataset tidak memiliki kolom untuk diekspor.')
  const workbook = XLSX.utils.book_new()
  workbook.Props = {
    Title: dashboard.name,
    Subject: 'DASHCRAFT dashboard export',
    Author: 'DASHCRAFT',
    Company: 'DASHCRAFT',
  }

  const headers = uniqueTableHeaders(dataset.columns)
  const dataRows: ExcelCell[][] = [
    headers,
    ...dataset.rows.map((row) => dataset.columns.map((column) => excelCell(row[column.id], column))),
  ]
  const dataSheet = sheetFromRows(dataRows, headers.map((header) => Math.min(32, Math.max(12, header.length + 2))))
  dataset.columns.forEach((column, index) => {
    if (column.type === 'date') setColumnNumberFormat(dataSheet, index, 1, dataRows.length - 1, 'dd/mm/yyyy')
    if (column.type === 'number') setColumnNumberFormat(dataSheet, index, 1, dataRows.length - 1, '#,##0.##')
  })
  XLSX.utils.book_append_sheet(workbook, dataSheet, 'Data')

  const pivotRows: ExcelCell[][] = [
    ['DASHCRAFT — Ringkasan Pivot (statis)'],
    ['Ringkasan ini dibuat dari filter aktif dan bukan PivotTable interaktif Excel.'],
    [`Baris sumber: ${dataset.rows.length}`, `Baris yang diringkas: ${filteredRows.length}`],
  ]
  const charts = dashboard.widgets.filter((widget): widget is ChartWidgetConfig => widget.visible && widget.kind === 'chart')
  if (charts.length === 0) pivotRows.push([], ['Belum ada grafik yang terlihat.'])
  for (const widget of charts) appendChartSummary(pivotRows, widget, filteredRows, dataset.columns)
  const pivotSheet = sheetFromRows(pivotRows, [28, 20, 20, 16, 14, 14, 14, 14, 14])
  pivotRows.forEach((row, index) => {
    if (row[4] === 'Delta %') setColumnNumberFormat(pivotSheet, 4, index + 1, pivotRows.length - 1, '0.00%')
  })
  XLSX.utils.book_append_sheet(workbook, pivotSheet, 'Pivot')

  const dashboardRows: ExcelCell[][] = [
    [dashboard.name],
    ['DASHCRAFT - Snapshot dashboard'],
    ['File sumber', dataset.sourceFileName, 'Baris sumber', dataset.rows.length, 'Baris terfilter', filteredRows.length],
    ['Tampilan berikut adalah snapshot statis. Gunakan DASHCRAFT untuk mengubah filter dan grafik.'],
    [],
    ...dashboardFilterRows(dashboard, dataset.columns, filterState),
  ]
  if (!snapshot) dashboardRows.push([], ['Snapshot visual tidak tersedia saat ekspor ini.'])
  const snapshotAnchorRow = dashboardRows.length + 1
  const dashboardSheet = sheetFromRows(dashboardRows, [30, 24, 24, 20, 24, 18])
  XLSX.utils.book_append_sheet(workbook, dashboardSheet, 'Dashboard')

  const bytes = XLSX.write(workbook, { bookType: 'xlsx', type: 'array', compression: false }) as ArrayBuffer
  const entries = readStoredZip(new Uint8Array(bytes))
  if (dataset.rows.length > 0 && headers.length > 0) {
    const range = XLSX.utils.encode_range({
      s: { r: 0, c: 0 },
      e: { r: dataRows.length - 1, c: headers.length - 1 },
    })
    addDataTable(entries, headers, range)
    addPivotTableParts(entries, dashboard, dataset, range)
  }
  if (snapshot) {
    if (snapshot.width <= 0 || snapshot.height <= 0) throw new Error('Ukuran snapshot dashboard tidak valid.')
    addDashboardSnapshot(entries, snapshot.dataUrl, snapshot.width, snapshot.height, snapshotAnchorRow)
  }
  activateDashboardSheet(entries)
  return createStoredZip(entries).slice(0, undefined, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
}

/**
 * Creates a macro-enabled starter workbook with the complete source dataset.
 * The generated VBA is supplied separately as a .bas module for the user to import.
 */
export function buildDashboardXlsmStarterBlob(dashboard: Dashboard, dataset: Dataset): Blob {
  if (dataset.columns.length === 0) throw new Error('Dataset has no columns for the Excel starter workbook.')
  const workbook = XLSX.utils.book_new()
  workbook.Props = {
    Title: dashboard.name,
    Subject: 'DASHCRAFT Excel dashboard starter',
    Author: 'DASHCRAFT',
    Company: 'DASHCRAFT',
  }

  const headers = uniqueTableHeaders(dataset.columns)
  const dataRows: ExcelCell[][] = [
    headers,
    ...dataset.rows.map((row) => dataset.columns.map((column) => excelCell(row[column.id], column))),
  ]
  const dataSheet = sheetFromRows(dataRows, headers.map((header) => Math.min(32, Math.max(12, header.length + 2))))
  dataset.columns.forEach((column, index) => {
    if (column.type === 'date') setColumnNumberFormat(dataSheet, index, 1, dataRows.length - 1, 'dd/mm/yyyy')
    if (column.type === 'number') setColumnNumberFormat(dataSheet, index, 1, dataRows.length - 1, '#,##0.##')
  })
  XLSX.utils.book_append_sheet(workbook, dataSheet, 'Data')

  const bytes = XLSX.write(workbook, { bookType: 'xlsm', type: 'array', compression: false }) as ArrayBuffer
  const entries = readStoredZip(new Uint8Array(bytes))
  if (dataset.rows.length > 0) {
    const range = XLSX.utils.encode_range({
      s: { r: 0, c: 0 },
      e: { r: dataRows.length - 1, c: headers.length - 1 },
    })
    addDataTable(entries, headers, range)
  }
  return createStoredZip(entries).slice(0, undefined, 'application/vnd.ms-excel.sheet.macroEnabled.12')
}
