import type {
  ChartWidgetConfig,
  Dashboard,
  KpiWidgetConfig,
} from '@/domain/dashboard.types'
import type { Aggregation, Dataset, DatasetColumn, DatasetRow } from '@/domain/dataset.types'
import { sanitizeFileName } from './export.service'
import { toBoolean, toDate, toDateOnlyString, toLocalDateTimeString, toNumber } from '@/lib/value-utils'
import { createStoredZip, type ZipEntry } from './zip-store.service'

interface PowerBiField {
  column: DatasetColumn
  name: string
}

interface PowerBiMeasure {
  key: string
  name: string
  expression: string
  formatString: string
}

interface PowerBiVisual {
  name: string
  position: { x: number; y: number; z: number; width: number; height: number; tabOrder: number }
  visual: Record<string, unknown>
}

const PBIR_DEFINITION_SCHEMA =
  'https://developer.microsoft.com/json-schemas/fabric/item/report/definitionProperties/2.0.0/schema.json'
const PBIR_VERSION_SCHEMA =
  'https://developer.microsoft.com/json-schemas/fabric/item/report/definition/versionMetadata/1.0.0/schema.json'
const PBIR_REPORT_SCHEMA =
  'https://developer.microsoft.com/json-schemas/fabric/item/report/definition/report/3.3.0/schema.json'
const PBIR_PAGES_SCHEMA =
  'https://developer.microsoft.com/json-schemas/fabric/item/report/definition/pagesMetadata/1.1.0/schema.json'
const PBIR_PAGE_SCHEMA =
  'https://developer.microsoft.com/json-schemas/fabric/item/report/definition/page/2.1.0/schema.json'
const PBIR_VISUAL_SCHEMA =
  'https://developer.microsoft.com/json-schemas/fabric/item/report/definition/visualContainer/2.9.0/schema.json'

function newProjectId(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 20)
}

function projectFolderName(dashboardName: string): string {
  const normalized = sanitizeFileName(dashboardName)
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_-]+|[_-]+$/g, '')
  return normalized || 'Dashcraft'
}
function makePowerBiFields(columns: DatasetColumn[]): PowerBiField[] {
  const used = new Set<string>()
  return columns.map((column, index) => {
    const base = column.displayName.trim() || `Column ${index + 1}`
    let name = base
    let suffix = 2
    while (used.has(name.toLocaleLowerCase())) {
      name = `${base} (${suffix})`
      suffix += 1
    }
    used.add(name.toLocaleLowerCase())
    return { column, name }
  })
}

function quoteTmdlIdentifier(value: string): string {
  return `'${value.replace(/'/g, "''")}'`
}

function quoteMString(value: string): string {
  return `"${value.replace(/"/g, '""')}"`
}

function quoteDaxColumn(value: string): string {
  return `'Dataset'[${value.replace(/]/g, ']]')}]`
}

function quoteDaxMeasure(value: string): string {
  return `[${value.replace(/]/g, ']]')}]`
}

function csvValue(value: unknown, column: DatasetColumn): string {
  if (value === null || value === undefined) return ''
  if (column.type === 'number') {
    const parsed = toNumber(value)
    return parsed === null ? '' : String(parsed)
  }
  if (column.type === 'date') {
    const dateOnly = toDateOnlyString(value)
    if (dateOnly) return dateOnly
    const parsed = toDate(value)
    if (!parsed) return ''
    if (value instanceof Date) return toLocalDateTimeString(parsed)
    if (typeof value === 'string' && !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value.trim())) {
      return toLocalDateTimeString(parsed)
    }
    return parsed.toISOString()
  }
  if (column.type === 'boolean') {
    const parsed = toBoolean(value)
    return parsed === null ? '' : parsed ? 'true' : 'false'
  }
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : ''
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  return String(value)
}

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`
}

function buildPowerQueryCsv(rows: DatasetRow[], fields: PowerBiField[]): string {
  const header = fields.map((field) => csvCell(field.name)).join(',')
  const body = rows.map((row) =>
    fields.map(({ column }) => csvCell(csvValue(row[column.id], column))).join(','),
  )
  return [header, ...body].join('\r\n') + '\r\n'
}

function encodeBase64(value: string): string {
  const bytes = new TextEncoder().encode(value)
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  let output = ''
  for (let index = 0; index < bytes.length; index += 3) {
    const a = bytes[index]
    const b = index + 1 < bytes.length ? bytes[index + 1] : 0
    const c = index + 2 < bytes.length ? bytes[index + 2] : 0
    output += alphabet[a >> 2]
    output += alphabet[((a & 3) << 4) | (b >> 4)]
    output += index + 1 < bytes.length ? alphabet[((b & 15) << 2) | (c >> 6)] : '='
    output += index + 2 < bytes.length ? alphabet[c & 63] : '='
  }
  return output
}
function powerBiDataType(column: DatasetColumn): string {
  switch (column.type) {
    case 'number': return 'double'
    case 'date': return 'dateTime'
    case 'boolean': return 'boolean'
    case 'text':
    case 'unknown':
    default: return 'string'
  }
}

function powerQueryType(column: DatasetColumn): string {
  switch (column.type) {
    case 'number': return 'type number'
    case 'date': return 'type datetime'
    case 'boolean': return 'type logical'
    case 'text':
    case 'unknown':
    default: return 'type text'
  }
}

function aggregationDax(
  aggregation: Aggregation,
  field?: PowerBiField,
): string {
  if (aggregation === 'count') return 'COUNTROWS(\'Dataset\')'
  if (!field) return 'BLANK()'
  const column = quoteDaxColumn(field.name)
  switch (aggregation) {
    case 'sum': return `SUM(${column})`
    case 'average': return `AVERAGE(${column})`
    case 'min': return `MIN(${column})`
    case 'max': return `MAX(${column})`
    case 'distinctCount': return `DISTINCTCOUNT(${column})`
    default: return 'BLANK()'
  }
}

function formatStringForNumber(isPercent = false): string {
  return isPercent ? '0.00%;-0.00%;0.00%' : '#,##0.00;(#,##0.00);0.00'
}

interface PowerBiMeasureCatalog {
  measures: PowerBiMeasure[]
  widgetMeasures: Map<string, string>
  widgetSecondaryMeasures: Map<string, string>
  widgetTargetMeasures: Map<string, string>
  widgetSegmentMeasures: Map<string, string>
}

function createMeasureCatalog(
  dashboard: Dashboard,
  fields: PowerBiField[],
): PowerBiMeasureCatalog {
  const byId = new Map(fields.map((field) => [field.column.id, field]))
  const measures: PowerBiMeasure[] = []
  const byExpression = new Map<string, string>()
  const usedNames = new Set<string>()
  const widgetMeasures = new Map<string, string>()
  const widgetSecondaryMeasures = new Map<string, string>()
  const widgetTargetMeasures = new Map<string, string>()
  const widgetSegmentMeasures = new Map<string, string>()

  function add(expression: string, baseName: string, formatString = formatStringForNumber()): string {
    const existing = byExpression.get(expression)
    if (existing) return existing
    const base = baseName.trim() || 'Measure'
    let name = base
    let suffix = 2
    while (usedNames.has(name.toLocaleLowerCase())) {
      name = `${base} (${suffix})`
      suffix += 1
    }
    usedNames.add(name.toLocaleLowerCase())
    const key = `measure:${measures.length}`
    measures.push({ key, name, expression, formatString })
    byExpression.set(expression, key)
    return key
  }

  function metricMeasure(
    aggregation: Aggregation,
    fieldId: string | undefined,
    label: string,
  ): string {
    const field = fieldId ? byId.get(fieldId) : undefined
    const expression = aggregationDax(aggregation, field)
    const measureLabel = aggregation === 'count'
      ? 'Row Count'
      : `${aggregation === 'distinctCount' ? 'Unique' : aggregation[0].toUpperCase() + aggregation.slice(1)} ${field?.name ?? label}`
    return add(expression, measureLabel)
  }
  for (const widget of dashboard.widgets) {
    if (!widget.visible) continue
    if (widget.kind === 'kpi') {
      const field = widget.fieldId ? byId.get(widget.fieldId) : undefined
      const secondary = widget.secondaryFieldId ? byId.get(widget.secondaryFieldId) : undefined
      let expression: string
      if (widget.metric === 'margin' && field && secondary) {
        expression = `${aggregationDax('sum', field)} - ${aggregationDax('sum', secondary)}`
      } else if (widget.metric === 'rate' && field && secondary) {
        expression = `DIVIDE(${aggregationDax('sum', field)}, ${aggregationDax('sum', secondary)})`
      } else {
        expression = aggregationDax(widget.metric as Aggregation, field)
      }
      const measureKey = add(
        expression,
        widget.title || 'KPI',
        formatStringForNumber(widget.numberFormat === 'percent' || widget.metric === 'rate'),
      )
      widgetMeasures.set(widget.id, measureKey)

      if (widget.comparisonType === 'target' && widget.comparisonValue !== undefined) {
        widgetTargetMeasures.set(
          widget.id,
          add(String(widget.comparisonValue), `${widget.title || 'KPI'} Target`),
        )
      }
      if (
        widget.comparisonType === 'segment' &&
        field &&
        widget.comparisonFieldId &&
        widget.comparisonValueA &&
        widget.comparisonValueB
      ) {
        const segment = byId.get(widget.comparisonFieldId)
        if (segment) {
          const baseMeasure = measures.find((item) => item.key === measureKey)
          if (baseMeasure) {
            const segmentColumn = quoteDaxColumn(segment.name)
            const valueA = widget.comparisonValueA.replace(/"/g, '""')
            const valueB = widget.comparisonValueB.replace(/"/g, '""')
            const expression = [
              `VAR ValueA = CALCULATE(${quoteDaxMeasure(baseMeasure.name)}, ${segmentColumn} = "${valueA}")`,
              `VAR ValueB = CALCULATE(${quoteDaxMeasure(baseMeasure.name)}, ${segmentColumn} = "${valueB}")`,
              'RETURN ValueA - ValueB',
            ].join(' ')
            widgetSegmentMeasures.set(
              widget.id,
              add(
                expression,
                `${widget.title || 'KPI'} Segment Delta`,
                formatStringForNumber(widget.numberFormat === 'percent'),
              ),
            )
          }
        }
      }
      continue
    }

    if (widget.kind !== 'chart') continue

    const primary = metricMeasure(widget.aggregation, widget.valueFieldId, widget.title)
    widgetMeasures.set(widget.id, primary)
    if (widget.secondaryValueFieldId) {
      widgetSecondaryMeasures.set(
        widget.id,
        metricMeasure(widget.secondaryAggregation ?? 'sum', widget.secondaryValueFieldId, widget.title),
      )
    }
    if (widget.comparisonType === 'target' && widget.comparisonValue !== undefined) {
      widgetTargetMeasures.set(
        widget.id,
        add(String(widget.comparisonValue), `${widget.title || 'Chart'} Target`),
      )
    }
  }

  return {
    measures,
    widgetMeasures,
    widgetSecondaryMeasures,
    widgetTargetMeasures,
    widgetSegmentMeasures,
  }
}

function base64PowerQuery(csvBase64: string, fields: PowerBiField[]): string {
  const typePairs = fields.map((field) =>
    `{${quoteMString(field.name)}, ${powerQueryType(field.column)}}`,
  ).join(', ')
  return [
    'let',
    `    Source = Csv.Document(Binary.FromText(${quoteMString(csvBase64)}, BinaryEncoding.Base64), [Delimiter=",", Encoding=65001, QuoteStyle=QuoteStyle.Csv]),`,
    '    PromotedHeaders = Table.PromoteHeaders(Source, [PromoteAllScalars=true]),',
    `    TypedColumns = Table.TransformColumnTypes(PromotedHeaders, {${typePairs}}, "en-US")`,
    'in',
    '    TypedColumns',
  ].join('\n')
}
function tmdlString(value: string): string {
  return `"${value.replace(/"/g, '""')}"`
}

function buildSemanticModelFiles(
  folderName: string,
  dataset: Dataset,
  fields: PowerBiField[],
  catalog: PowerBiMeasureCatalog,
): ZipEntry[] {
  const semanticFolder = `${folderName}.SemanticModel`
  const csvBase64 = encodeBase64(buildPowerQueryCsv(dataset.rows, fields))
  const query = base64PowerQuery(csvBase64, fields)
  const tableLines: string[] = ['table Dataset', '']

  for (const measure of catalog.measures) {
    tableLines.push(
      `    measure ${quoteTmdlIdentifier(measure.name)} = ${measure.expression}`,
      `        formatString: ${measure.formatString}`,
      '',
    )
  }

  for (const field of fields) {
    tableLines.push(
      `    column ${quoteTmdlIdentifier(field.name)}`,
      `        dataType: ${powerBiDataType(field.column)}`,
      '        summarizeBy: none',
      `        sourceColumn: ${tmdlString(field.name)}`,
      '',
    )
  }

  tableLines.push(
    '    partition Dataset = m',
    '        mode: import',
    '        source =',
    ...query.split('\n').map((line) => `            ${line}`),
    '',
  )

  const modelTmdl = [
    'model Model',
    '    culture: en-US',
    '    defaultPowerBIDataSourceVersion: powerBI_V3',
    '    sourceQueryCulture: en-US',
    '',
    'ref table Dataset',
  ].join('\n')

  const databaseTmdl = [
    'database Database',
    '    compatibilityLevel: 1601',
    '',
  ].join('\n')

  const definitionPbism = {
    $schema: 'https://developer.microsoft.com/json-schemas/fabric/item/semanticModel/definitionProperties/1.0.0/schema.json',
    version: '4.2',
    settings: {},
  }

  return [
    { path: `${semanticFolder}/definition.pbism`, content: JSON.stringify(definitionPbism, null, 2) },
    { path: `${semanticFolder}/definition/database.tmdl`, content: databaseTmdl },
    { path: `${semanticFolder}/definition/model.tmdl`, content: modelTmdl },
    { path: `${semanticFolder}/definition/tables/Dataset.tmdl`, content: tableLines.join('\n') },
  ]
}
function columnProjection(field: PowerBiField) {
  return {
    field: {
      Column: {
        Expression: { SourceRef: { Entity: 'Dataset' } },
        Property: field.name,
      },
    },
    queryRef: `Dataset.${field.name}`,
    nativeQueryRef: field.name,
    active: true,
  }
}

function measureProjection(measure: PowerBiMeasure) {
  return {
    field: {
      Measure: {
        Expression: { SourceRef: { Entity: 'Dataset' } },
        Property: measure.name,
      },
    },
    queryRef: `Dataset.${measure.name}`,
    nativeQueryRef: measure.name,
  }
}

function findMeasure(catalog: PowerBiMeasureCatalog, key: string | undefined): PowerBiMeasure | undefined {
  if (!key) return undefined
  return catalog.measures.find((measure) => measure.key === key)
}

function visualContainer(
  visualType: string,
  position: PowerBiVisual['position'],
  queryState: Record<string, { projections: unknown[] }>,
): PowerBiVisual {
  return {
    name: newProjectId(),
    position,
    visual: {
      visualType,
      query: { queryState },
      objects: {},
      visualContainerObjects: {},
      drillFilterOtherVisuals: true,
    },
  }
}

function buildVisuals(
  dashboard: Dashboard,
  fields: PowerBiField[],
  catalog: PowerBiMeasureCatalog,
): PowerBiVisual[] {
  const fieldById = new Map(fields.map((field) => [field.column.id, field]))
  const visuals: PowerBiVisual[] = []
  let tabOrder = 0
  let z = 0

  function addVisual(
    visualType: string,
    queryState: Record<string, { projections: unknown[] }>,
    x: number,
    y: number,
    width: number,
    height: number,
  ) {
    visuals.push(visualContainer(visualType, { x, y, z: z++, width, height, tabOrder: tabOrder++ }, queryState))
  }

  const visibleKpis = dashboard.widgets.filter(
    (widget): widget is KpiWidgetConfig => widget.visible && widget.kind === 'kpi',
  )
  const visibleCharts = dashboard.widgets.filter(
    (widget): widget is ChartWidgetConfig => widget.visible && widget.kind === 'chart',
  )
  const filters = dashboard.filters
    .map((filter) => ({ filter, field: fieldById.get(filter.fieldId) }))
    .filter((item): item is { filter: typeof item.filter; field: PowerBiField } => Boolean(item.field))

  const kpiY = 24
  const kpiWidth = 292
  visibleKpis.forEach((widget, index) => {
    const primary = findMeasure(catalog, catalog.widgetMeasures.get(widget.id))
    if (!primary) return
    const projections = [measureProjection(primary)]
    const target = findMeasure(catalog, catalog.widgetTargetMeasures.get(widget.id))
    const segment = findMeasure(catalog, catalog.widgetSegmentMeasures.get(widget.id))
    if (target) projections.push(measureProjection(target))
    if (segment) projections.push(measureProjection(segment))
    addVisual('cardVisual', { Data: { projections } }, 24 + (index % 4) * (kpiWidth + 18), kpiY + Math.floor(index / 4) * 140, kpiWidth, 116)
  })

  const slicerY = kpiY + Math.max(1, Math.ceil(visibleKpis.length / 4)) * 140 + 16
  const slicerWidth = 280
  filters.slice(0, 4).forEach(({ filter, field }, index) => {
    const role = { Values: { projections: [columnProjection(field)] } }
    addVisual('slicer', role, 24 + index * (slicerWidth + 16), slicerY, slicerWidth, 116)
    void filter
  })

  const chartsStartY = slicerY + (filters.length > 0 ? 140 : 12)
  const chartWidth = 604
  const chartHeight = 332

  visibleCharts.forEach((widget, index) => {
    const category = widget.categoryFieldId ? fieldById.get(widget.categoryFieldId) : undefined
    const primary = findMeasure(catalog, catalog.widgetMeasures.get(widget.id))
    if (!category || !primary) return

    const secondary = findMeasure(catalog, catalog.widgetSecondaryMeasures.get(widget.id))
    const target = findMeasure(catalog, catalog.widgetTargetMeasures.get(widget.id))
    const series = widget.seriesFieldId ? fieldById.get(widget.seriesFieldId) : undefined
    const queryState: Record<string, { projections: unknown[] }> = {}
    const categoryInput = columnProjection(category)
    const primaryInput = measureProjection(primary)
    const secondInput = secondary ? measureProjection(secondary) : undefined
    const targetInput = target ? measureProjection(target) : undefined

    if (widget.chartType === 'table') {
      queryState.Values = { projections: fields.slice(0, 14).map(columnProjection) }
      if (queryState.Values.projections.length === 0) queryState.Values.projections = [primaryInput]
    } else if (widget.chartType === 'heatmap') {
      if (!series) return
      queryState.Rows = { projections: [categoryInput] }
      queryState.Columns = { projections: [columnProjection(series)] }
      queryState.Values = { projections: [primaryInput] }
    } else if (widget.chartType === 'scatter') {
      queryState.X = { projections: secondInput ? [secondInput] : [categoryInput] }
      queryState.Y = { projections: [primaryInput] }
      queryState.Category = { projections: [categoryInput] }
    } else {
      queryState.Category = { projections: [categoryInput] }
      if (series) queryState.Series = { projections: [columnProjection(series)] }
      const yMeasures = [primaryInput]
      if (targetInput && widget.chartType !== 'combo') yMeasures.push(targetInput)
      queryState.Y = { projections: yMeasures }
      if (widget.chartType === 'combo' && (secondInput || targetInput)) {
        queryState.Y2 = { projections: [targetInput ?? secondInput!] }
      }
    }

    const visualTypes: Record<ChartWidgetConfig['chartType'], string> = {
      bar: 'barChart',
      column: 'columnChart',
      line: 'lineChart',
      area: 'areaChart',
      pie: 'donutChart',
      combo: 'lineStackedColumnComboChart',
      scatter: 'scatterChart',
      heatmap: 'pivotTable',
      histogram: 'columnChart',
      table: 'tableEx',
    }
    // Keep the dashboard's selected visual type. A target measure is an
    // additional series, not a reason to silently convert the selected chart.
    const visualType = visualTypes[widget.chartType]
    const columnIndex = index % 2
    const rowIndex = Math.floor(index / 2)
    addVisual(
      visualType,
      queryState,
      24 + columnIndex * (chartWidth + 24),
      chartsStartY + rowIndex * (chartHeight + 20),
      chartWidth,
      chartHeight,
    )
  })

  if (visibleKpis.length === 0 && visibleCharts.length === 0 && fields.length > 0) {
    addVisual('tableEx', { Values: { projections: fields.slice(0, 14).map(columnProjection) } }, 24, 24, 1232, 640)
  }

  return visuals
}
/**
 * Surface semantics that the current PBIP generator cannot reproduce exactly.
 * The same notes are embedded in both project READMEs.
 */
export function buildPowerBiExportWarnings(dashboard: Dashboard, dataset: Dataset): string[] {
  const warnings = new Set<string>()
  const visibleWidgets = dashboard.widgets.filter((widget) => widget.visible)
  const visibleCharts = visibleWidgets.filter((widget): widget is ChartWidgetConfig => widget.kind === 'chart')
  const columns = new Map(dataset.columns.map((column) => [column.id, column]))

  if (dashboard.layout?.mode === 'freeform' || visibleWidgets.some((widget) => widget.freeformPos)) {
    warnings.add('Posisi dan ukuran Freeform tidak dipindahkan satu per satu. Power BI menyusun ulang KPI, slicer, dan chart ke layout report otomatis.')
  }
  if (dashboard.filters.length > 4) {
    warnings.add('Hanya 4 dari ' + dashboard.filters.length + ' filter yang dibuat sebagai slicer Power BI; filter sisanya tidak disertakan.')
  }
  if (dashboard.filters.length > 0) {
    warnings.add('Pilihan filter aktif di DASHCRAFT tidak dibawa ke file. Slicer Power BI dimulai tanpa pilihan yang tersimpan.')
  }
  if (dashboard.background || visibleWidgets.some((widget) => widget.cardStyle)) {
    warnings.add('Warna latar, tema, dan gaya kartu DASHCRAFT tidak disalin persis. Visual menggunakan formatting default Power BI.')
  }

  for (const widget of visibleCharts) {
    const category = widget.categoryFieldId ? columns.get(widget.categoryFieldId) : undefined
    const value = widget.valueFieldId ? columns.get(widget.valueFieldId) : undefined
    if (!category) {
      warnings.add('Chart "' + widget.title + '" tidak memiliki field kategori yang valid, sehingga dapat dilewati saat diekspor.')
      continue
    }
    if (widget.aggregation !== 'count' && !value) {
      warnings.add('Chart "' + widget.title + '" tidak memiliki field nilai untuk agregasi ' + widget.aggregation + '; measure di Power BI dapat menjadi kosong. Periksa field nilai sebelum menggunakan visual ini.')
    }
    if (widget.chartType === 'histogram') {
      warnings.add('Histogram "' + widget.title + '" diekspor sebagai column chart dari nilai kategori asli; interval/bin histogram tidak dihitung ulang.')
    }
    if (widget.chartType === 'heatmap') {
      if (!widget.seriesFieldId || !columns.has(widget.seriesFieldId)) {
        warnings.add('Heatmap "' + widget.title + '" tidak memiliki field seri yang valid dan tidak dapat dibuat sebagai visual Power BI.')
      } else {
        warnings.add('Heatmap "' + widget.title + '" diekspor sebagai pivot/matrix table tanpa color scale atau conditional formatting heatmap.')
      }
    }
    if (widget.chartType === 'table' && dataset.columns.length > 14) {
      warnings.add('Table "' + widget.title + '" hanya memuat 14 kolom pertama karena batas proyeksi visual yang dibuat exporter.')
    }
    if (category.type === 'date' && widget.dateGroup !== 'day') {
      warnings.add('Pengelompokan tanggal ' + widget.dateGroup + ' pada chart "' + widget.title + '" tidak diterapkan; field tanggal dikirim sebagai kolom tanggal sumber.')
    }
    if (widget.sort !== 'none' || widget.limit > 0) {
      warnings.add('Pengaturan sort dan Top-N/limit pada chart "' + widget.title + '" tidak direplikasi dalam definisi visual Power BI.')
    }
    if (widget.comparisonType && widget.comparisonType !== 'none' && widget.comparisonType !== 'target') {
      warnings.add('Mode perbandingan "' + widget.comparisonType + '" pada chart "' + widget.title + '" belum direplikasi sebagai kalkulasi atau filter Power BI.')
    }
    if (widget.comparisonType === 'target' && widget.comparisonValue !== undefined) {
      if (widget.chartType === 'scatter' || widget.chartType === 'table' || widget.chartType === 'heatmap') {
        warnings.add('Target pada chart "' + widget.title + '" tidak diekspor untuk visual ' + widget.chartType + '; tipe visual ini tidak memetakan target ke role yang didukung.')
      } else {
        warnings.add('Target pada chart "' + widget.title + '" menjadi seri measure tambahan, bukan garis referensi konstan seperti di DASHCRAFT.')
      }
    }
    if (widget.chartType === 'scatter' && !widget.secondaryValueFieldId) {
      warnings.add('Scatter chart "' + widget.title + '" tidak memiliki field X numerik terpisah; kategori akan dipakai sebagai sumbu X.')
    }
  }

  for (const widget of visibleWidgets) {
    if (widget.kind !== 'kpi') continue
    if (widget.comparisonType === 'period' || widget.comparisonType === 'category') {
      warnings.add('Perbandingan "' + widget.comparisonType + '" pada KPI "' + widget.title + '" belum direplikasi di semantic model Power BI.')
    }
  }

  warnings.add('Dataset sumber dimasukkan ke satu tabel datar bernama Dataset. Relasi antartabel dan date table khusus tidak dibuat otomatis.')
  return [...warnings]
}

function buildReportFiles(
  folderName: string,
  dashboard: Dashboard,
  dataset: Dataset,
  visuals: PowerBiVisual[],
  compatibilityWarnings: string[],
): ZipEntry[] {
  const reportFolder = folderName + '.Report'
  const pageId = newProjectId()
  const visibleKpis = dashboard.widgets.filter((widget) => widget.visible && widget.kind === 'kpi').length
  const visibleCharts = dashboard.widgets.filter((widget) => widget.visible && widget.kind === 'chart').length
  const slicerCount = Math.min(4, dashboard.filters.length)
  const chartRows = Math.ceil(Math.max(1, visibleCharts) / 2)
  const height = Math.max(
    720,
    24 + Math.max(1, Math.ceil(visibleKpis / 4)) * 140 + (slicerCount ? 140 : 12) + chartRows * 352 + 24,
  )

  const definition = {
    $schema: PBIR_DEFINITION_SCHEMA,
    version: '4.0',
    datasetReference: { byPath: { path: '../' + folderName + '.SemanticModel' } },
  }

  const report = {
    $schema: PBIR_REPORT_SCHEMA,
    themeCollection: {},
    filterConfig: { filters: [] },
    objects: {},
    settings: {
      useEnhancedTooltips: true,
      defaultDrillFilterOtherVisuals: true,
      exportDataMode: 'AllowSummarized',
    },
    resourcePackages: [
      { name: 'SharedResources', type: 'SharedResources', items: [] },
      { name: 'RegisteredResources', type: 'RegisteredResources', items: [] },
    ],
    annotations: [
      { name: 'DASHCRAFT_Source', value: 'Generated from a local DASHCRAFT dashboard' },
    ],
  }

  const page = {
    $schema: PBIR_PAGE_SCHEMA,
    name: pageId,
    displayName: 'Dashboard',
    displayOption: 'FitToPage',
    height,
    width: 1280,
  }

  const pages = {
    $schema: PBIR_PAGES_SCHEMA,
    pageOrder: [pageId],
    activePageName: pageId,
  }

  const entries: ZipEntry[] = [
    { path: reportFolder + '/definition.pbir', content: JSON.stringify(definition, null, 2) },
    { path: reportFolder + '/definition/version.json', content: JSON.stringify({ $schema: PBIR_VERSION_SCHEMA, version: '2.0.0' }, null, 2) },
    { path: reportFolder + '/definition/report.json', content: JSON.stringify(report, null, 2) },
    { path: reportFolder + '/definition/pages/pages.json', content: JSON.stringify(pages, null, 2) },
    { path: reportFolder + '/definition/pages/' + pageId + '/page.json', content: JSON.stringify(page, null, 2) },
  ]

  for (const visual of visuals) {
    entries.push({
      path: reportFolder + '/definition/pages/' + pageId + '/visuals/' + visual.name + '/visual.json',
      content: JSON.stringify({
        $schema: PBIR_VISUAL_SCHEMA,
        name: visual.name,
        position: visual.position,
        visual: visual.visual,
      }, null, 2),
    })
  }

  const project = {
    $schema: 'https://developer.microsoft.com/json-schemas/fabric/pbip/pbipProperties/1.0.0/schema.json',
    version: '1.0',
    artifacts: [{ report: { path: reportFolder } }],
    settings: { enableAutoRecovery: true },
  }

  entries.push({
    path: folderName + '.pbip',
    content: JSON.stringify(project, null, 2),
  })
  entries.push({
    path: reportFolder + '/README.md',
    content: [
      '# ' + dashboard.name,
      '',
      'Generated by DASHCRAFT as a Power BI Project (PBIP) with an enhanced PBIR report and a local TMDL semantic model.',
      '',
      'Source dataset: ' + dataset.sourceFileName + ' (' + dataset.rowCount + ' rows)',
      'Report visuals generated: ' + visuals.length,
      '',
      'Open the .pbip file from Power BI Desktop. The project includes the uploaded source rows in its Power Query expression, so it does not require the original CSV/XLSX file to be present.',
      '',
      '## Compatibility notes',
      '',
      ...(compatibilityWarnings.length ? compatibilityWarnings.map((warning) => '- ' + warning) : ['- No known lossy mapping was detected for this dashboard configuration.']),
      '',
      'This is a PBIP project archive, not a PBIX or PBIT file. Power BI Desktop may require the Power BI Project and enhanced PBIR preview features to be enabled.',
      '',
    ].join('\n'),
  })
  return entries
}

export function buildPowerBiProjectEntries(dashboard: Dashboard, dataset: Dataset): ZipEntry[] {
  if (dataset.columns.length === 0) {
    throw new Error('Dataset tidak memiliki kolom untuk dibuat menjadi model Power BI.')
  }
  if (dataset.rows.length === 0) {
    throw new Error('Dataset tidak memiliki baris data. Impor data terlebih dahulu.')
  }

  const folderName = projectFolderName(dashboard.name)
  const fields = makePowerBiFields(dataset.columns)
  const catalog = createMeasureCatalog(dashboard, fields)
  const semanticEntries = buildSemanticModelFiles(folderName, dataset, fields, catalog)
  const visuals = buildVisuals(dashboard, fields, catalog)
  const compatibilityWarnings = buildPowerBiExportWarnings(dashboard, dataset)
  const reportEntries = buildReportFiles(folderName, dashboard, dataset, visuals, compatibilityWarnings)

  return [
    ...semanticEntries,
    ...reportEntries,
    {
      path: folderName + '.SemanticModel/README.md',
      content: [
        '# Semantic model',
        '',
        'The Dataset table contains the uploaded dataset and the measures required by the visible DASHCRAFT KPI and chart widgets.',
        'The rows are embedded in the Power Query M partition as Base64-encoded UTF-8 CSV.',
        '',
      ].join('\n'),
    },
    {
      path: 'README.md',
      content: [
        '# ' + dashboard.name + ' — Power BI Project',
        '',
        'Extract this ZIP archive to a folder and open the .pbip file in Power BI Desktop.',
        '',
        '- .Report/definition/ contains the enhanced PBIR report and visual definitions.',
        '- .SemanticModel/definition/ contains the TMDL model and the embedded source data.',
        '- Native slicers are generated for supported dashboard filter fields; the report uses Power BI cross-filter interactions.',
        '',
        '## Compatibility notes',
        '',
        ...(compatibilityWarnings.length ? compatibilityWarnings.map((warning) => '- ' + warning) : ['- No known lossy mapping was detected for this dashboard configuration.']),
        '',
        'The ZIP contains editable project source, not a compiled PBIX or a PBIT template.',
        'Open and save once in Power BI Desktop to let Desktop normalize any version-specific metadata.',
        '',
      ].join('\n'),
    },
  ]
}

export function buildPowerBiProjectZip(dashboard: Dashboard, dataset: Dataset): Blob {
  return createStoredZip(buildPowerBiProjectEntries(dashboard, dataset))
}
