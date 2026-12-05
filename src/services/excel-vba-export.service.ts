import type { ChartWidgetConfig, Dashboard, KpiWidgetConfig } from '@/domain/dashboard.types'
import type { Dataset, DatasetColumn } from '@/domain/dataset.types'
import { chartUsesSeries } from './widget-validation'
import { composeBentoLayout } from './bento.service'

const CHART_COLORS = ['#1d4ed8', '#60a5fa', '#f97316', '#7c3aed', '#0e7490', '#dc2626', '#0891b2', '#65a30d', '#c026d3', '#475569']

function vbaString(value: string): string {
  const normalized = value.replace(/[\r\n\t\u0000-\u001f]+/g, ' ').trim()
  const parts: string[] = []
  let ascii = ''
  const flush = () => {
    if (ascii) parts.push(`"${ascii.replace(/"/g, '""')}"`)
    ascii = ''
  }
  for (let index = 0; index < normalized.length; index += 1) {
    const unit = normalized.charCodeAt(index)
    if (unit >= 32 && unit < 127) {
      ascii += normalized[index]
    } else {
      flush()
      parts.push(`ChrW(${unit > 32767 ? unit - 65536 : unit})`)
    }
  }
  flush()
  return parts.length ? parts.join(' & ') : '""'
}

function vbaComment(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').replace(/[^\x20-\x7e]/g, '?').slice(0, 100)
}

function colorNumber(hex: string): number {
  const value = hex.replace('#', '')
  const red = Number.parseInt(value.slice(0, 2), 16)
  const green = Number.parseInt(value.slice(2, 4), 16)
  const blue = Number.parseInt(value.slice(4, 6), 16)
  return red + green * 256 + blue * 65536
}

function findColumn(columns: DatasetColumn[], id?: string): DatasetColumn | undefined {
  return id ? columns.find((column) => column.id === id) : undefined
}

function vbaNumber(value: number | undefined, fallback = 0): string {
  return Number.isFinite(value) ? String(value) : String(fallback)
}

function formatCode(widget: KpiWidgetConfig): string {
  if (widget.numberFormat === 'percent') return '"0.0%"'
  if (widget.numberFormat === 'integer') return '"#,##0"'
  if (widget.numberFormat === 'decimal') return '"#,##0.00"'
  if (widget.numberFormat === 'compact') return '"#,##0.0"'
  return '"#,##0.##"'
}

function chartTypeCode(widget: ChartWidgetConfig): number {
  switch (widget.chartType) {
    case 'column': return widget.stackMode === 'stacked' ? 52 : 51 // xlColumnStacked / xlColumnClustered
    case 'bar': return widget.stackMode === 'stacked' ? 58 : 57 // xlBarStacked / xlBarClustered
    case 'line': return 4 // xlLine
    case 'area': return widget.stackMode === 'stacked' ? 76 : 1 // xlAreaStacked / xlArea
    case 'pie': return 5 // xlPie
    case 'scatter': return -4169 // xlXYScatter
    default: return 51 // xlColumnClustered; Excel has no native heatmap/table chart equivalent
  }
}

function aggregationCode(widget: ChartWidgetConfig): string {
  switch (widget.aggregation) {
    case 'count': return 'xlCount'
    case 'average': return 'xlAverage'
    case 'min': return 'xlMin'
    case 'max': return 'xlMax'
    // A normal PivotCache does not support Distinct Count unless the source is added to the Data Model.
    case 'distinctCount': return 'xlCount'
    default: return 'xlSum'
  }
}

function dateBucketName(widget: ChartWidgetConfig, columns: DatasetColumn[], index: number): string | undefined {
  const category = findColumn(columns, widget.categoryFieldId)
  return category?.type === 'date' && (widget.dateGroup === 'month' || widget.dateGroup === 'year')
    ? `DC_DateBucket_${index + 1}`
    : undefined
}

function generateDateBucketCall(widget: ChartWidgetConfig, columns: DatasetColumn[], index: number): string | undefined {
  const category = findColumn(columns, widget.categoryFieldId)
  const helperName = dateBucketName(widget, columns, index)
  if (!category || !helperName) return undefined
  return `    PrepareDateBucket wsData, ${vbaString(category.originalName)}, ${vbaString(category.displayName)}, ${vbaString(helperName)}, ${vbaString(widget.dateGroup)}`
}

function widgetFrame(widget: Dashboard['widgets'][number], placements: Map<string, { w: number; h: number; colStart: number; rowStart: number }>): { left: number; top: number; width: number; height: number } {
  const placement = placements.get(widget.id)
  const cellWidth = (826 - 11 * 14) / 12
  if (placement) {
    return {
      left: 250 + (placement.colStart - 1) * (cellWidth + 14),
      top: 236 + (placement.rowStart - 1) * (104 + 14),
      width: placement.w * cellWidth + (placement.w - 1) * 14,
      height: placement.h * 104 + (placement.h - 1) * 14,
    }
  }
  if (widget.freeformPos) return { left: 250 + widget.freeformPos.x, top: 236 + widget.freeformPos.y, width: widget.freeformPos.w, height: widget.freeformPos.h }
  return { left: 250, top: 236, width: 826, height: widget.kind === 'kpi' ? 104 : 326 }
}

function frameArgs(frame: { left: number; top: number; width: number; height: number }): string {
  return [frame.left, frame.top, frame.width, frame.height].map((value) => String(Math.round(value * 10) / 10)).join(', ')
}

function generateKpiCall(widget: KpiWidgetConfig, columns: DatasetColumn[], order: number, frame: { left: number; top: number; width: number; height: number }): string {
  const field = findColumn(columns, widget.fieldId)
  const secondary = findColumn(columns, widget.secondaryFieldId)
  const comparison = widget.comparisonType === 'target' ? vbaNumber(widget.comparisonValue) : '0'
  const primaryName = field?.originalName ?? field?.displayName ?? (widget.metric === 'count' ? 'DC_RowCount' : '')
  const primaryAlt = field?.displayName ?? (widget.metric === 'count' ? 'DC_RowCount' : '')
  return `    AddKpiLive wsDash, wsData, wsPivot, cache, ${vbaString(`DC_KPI_Pivot_${order}`)}, ${vbaString(widget.title)}, ${vbaString(widget.metric)}, ${vbaString(primaryName)}, ${vbaString(primaryAlt)}, ${vbaString(secondary?.originalName ?? '')}, ${vbaString(secondary?.displayName ?? '')}, ${formatCode(widget)}, ${order - 1}, ${comparison}, ${colorNumber(CHART_COLORS[(order - 1) % CHART_COLORS.length])}, ${frameArgs(frame)}`
}

function generateChartCall(widget: ChartWidgetConfig, columns: DatasetColumn[], index: number, frame: { left: number; top: number; width: number; height: number }): string {
  const category = findColumn(columns, widget.categoryFieldId)
  const value = findColumn(columns, widget.valueFieldId)
  const series = chartUsesSeries(widget.chartType) ? findColumn(columns, widget.seriesFieldId) : undefined
  const pivotName = `DC_Pivot_${index + 1}`
  const chartName = `DC_Chart_${index + 1}`
  const dateBucket = dateBucketName(widget, columns, index)
  const categoryName = dateBucket ?? category?.originalName ?? category?.displayName ?? ''
  const categoryAlt = dateBucket ?? category?.displayName ?? ''
  return `    AddChart wsDash, wsPivot, cache, ${vbaString(pivotName)}, ${vbaString(chartName)}, ${vbaString(widget.title)}, ${vbaString(categoryName)}, ${vbaString(categoryAlt)}, ${vbaString(value?.originalName ?? '')}, ${vbaString(value?.displayName ?? '')}, ${vbaString(series?.originalName ?? '')}, ${vbaString(series?.displayName ?? '')}, ${vbaString(widget.aggregation)}, ${aggregationCode(widget)}, ${chartTypeCode(widget)}, ${index}, ${colorNumber(CHART_COLORS[index % CHART_COLORS.length])}, ${frameArgs(frame)}`
}

function generateDashboardFilterCall(
  filter: Dashboard['filters'][number],
  columns: DatasetColumn[],
  sourcePivot: string,
  position: number,
): string | undefined {
  const field = findColumn(columns, filter.fieldId)
  if (!field) return undefined
  const isTimeline = filter.kind === 'dateRange' && field.type === 'date'
  const filterPosition = isTimeline ? 0 : position
  return `    AddDashboardFilter wsDash, wsPivot, ${vbaString(sourcePivot)}, ${vbaString(field.originalName)}, ${vbaString(filter.label || field.displayName)}, ${vbaString(`DC_Filter_${position + 1}`)}, ${filterPosition}, ${isTimeline ? 'True' : 'False'}`
}

export function buildExcelVbaModule(dashboard: Dashboard, dataset: Dataset): string {
  const visibleWidgets = dashboard.widgets.filter((widget): widget is KpiWidgetConfig | ChartWidgetConfig => widget.visible && (widget.kind === 'kpi' || widget.kind === 'chart')).sort((a, b) => a.order - b.order)
  const kpis = visibleWidgets.filter((widget): widget is KpiWidgetConfig => widget.kind === 'kpi')
  const charts = visibleWidgets.filter((widget): widget is ChartWidgetConfig => widget.kind === 'chart')
  if (dataset.columns.length === 0) throw new Error('Dataset tidak memiliki kolom untuk ekspor Excel VBA.')
  if (visibleWidgets.length === 0) throw new Error('Tambahkan minimal satu visual dashboard yang terlihat sebelum mengekspor VBA.')

  const placements = dashboard.layout?.mode === 'freeform' ? new Map() : composeBentoLayout(visibleWidgets, dashboard.layout?.preset ?? 'default')
  const calls = visibleWidgets.map((widget) => widget.kind === 'kpi'
    ? generateKpiCall(widget, dataset.columns, kpis.findIndex((item) => item.id === widget.id) + 1, widgetFrame(widget, placements))
    : generateChartCall(widget, dataset.columns, charts.findIndex((item) => item.id === widget.id), widgetFrame(widget, placements))).join('\n')
  const dateBucketCalls = charts
    .map((widget, index) => generateDateBucketCall(widget, dataset.columns, index))
    .filter((call): call is string => call !== undefined)
    .join('\n')
  const filterSourcePivot = charts.length > 0 ? 'DC_Pivot_1' : 'DC_KPI_Pivot_1'
  let categoryFilterPosition = 0
  const filterCalls = dashboard.filters
    .map((filter, index) => {
      const position = filter.kind === 'category' ? categoryFilterPosition++ : index
      return generateDashboardFilterCall(filter, dataset.columns, filterSourcePivot, position)
    })
    .filter((call): call is string => call !== undefined)
    .join('\n')
  const dashboardSubtitle = `${dataset.sourceFileName} \u00b7 ${dataset.rows.length.toLocaleString('id-ID')} baris \u00b7 ${visibleWidgets.length} visual`
  const hasTimeline = dashboard.filters.some((filter) => {
    const column = findColumn(dataset.columns, filter.fieldId)
    return filter.kind === 'dateRange' && column?.type === 'date'
  })
  const expectedHeaders = dataset.columns.map((column) => `    ' ${vbaComment(column.displayName)} (Excel header: ${vbaComment(column.originalName)})`).join('\n')

  return `Option Explicit

' DASHCRAFT generated Excel dashboard for: ${vbaComment(dashboard.name)}
' Paste/import your source data to Data. A Sheet1 source is accepted when no Data sheet exists.
' Header names must match the original dataset headers below (display-name aliases are also checked).
${expectedHeaders}
' Windows desktop Excel is required for PivotTables and VBA. Mac may not support every PivotChart option.

Private Const DC_MAIN_LEFT As Double = 250
Private Const DC_MAIN_W As Double = 826
Private Const DC_GAP As Double = 14
Private Const DC_KPI_W As Double = 196
Private Const DC_KPI_H As Double = 104
Private Const DC_KPI_TOP As Double = 236
Private Const DC_KPI_ROWS As Long = ${Math.ceil(kpis.length / 4)}
Private Const DC_CHART_W As Double = 406
Private Const DC_CHART_H As Double = 290
Private Const DC_CARD_RADIUS As Double = 12

Public Sub BuildDashcraftDashboard()
    On Error GoTo BuildFailed
    Application.ScreenUpdating = False
    Application.DisplayAlerts = False

    Dim wsSource As Worksheet
    Dim wsData As Worksheet
    Dim wsDash As Worksheet
    Dim wsPivot As Worksheet
    Dim sourceRange As Range
    Dim cache As PivotCache
    Dim missingMessage As String
    Dim shapeIndex As Long
    Dim oldPivot As PivotTable
    Dim slicerIndex As Long
    Dim oldSlicerCache As SlicerCache

    ' Prefer the Data sheet from the Dashcraft .xlsm starter; accept Sheet1 for manual imports.
    Set wsSource = GetSheet("Data")
    If wsSource Is Nothing Then Set wsSource = GetSheet("Sheet1")
    If wsSource Is Nothing Then
        MsgBox "Create a Data or Sheet1 worksheet and paste your data with headers in row 1, then run this macro again.", vbExclamation, "DASHCRAFT Excel export"
        GoTo BuildCleanExit
    End If
    Set sourceRange = wsSource.Range("A1").CurrentRegion
    If sourceRange.Rows.Count < 2 Or sourceRange.Columns.Count < 1 Then
        MsgBox "The source sheet needs a header row and at least one row of data.", vbExclamation, "DASHCRAFT Excel export"
        GoTo BuildCleanExit
    End If

    Set wsData = EnsureSheet("Data")
    If Not wsSource Is wsData Then
        wsData.Cells.Clear
        wsData.Range("A1").Resize(sourceRange.Rows.Count, sourceRange.Columns.Count).Value = sourceRange.Value
    End If
    RemoveDateBucketColumns wsData
    PrepareRowCountColumn wsData
    For slicerIndex = ThisWorkbook.SlicerCaches.Count To 1 Step -1
        Set oldSlicerCache = ThisWorkbook.SlicerCaches(slicerIndex)
        If Left$(oldSlicerCache.Name, 10) = "DC_Filter_" Then oldSlicerCache.Delete
    Next slicerIndex
    Set wsDash = EnsureSheet("Dashboard")
    Set wsPivot = EnsureSheet("Pivot")
    For shapeIndex = wsDash.Shapes.Count To 1 Step -1
        wsDash.Shapes(shapeIndex).Delete
    Next shapeIndex
    For Each oldPivot In wsPivot.PivotTables
        oldPivot.TableRange2.Clear
    Next oldPivot
    wsDash.Cells.Clear
    wsPivot.Cells.Clear
    wsDash.Cells.Interior.Color = DCPage()
    wsDash.Columns("A:AZ").ColumnWidth = 12
    BuildDashboardShell wsDash, ${vbaString(dashboard.name)}, ${vbaString(dashboardSubtitle)}, ${hasTimeline ? 'True' : 'False'}
    wsPivot.Visible = xlSheetVisible

${dateBucketCalls}
    Set cache = ThisWorkbook.PivotCaches.Create(SourceType:=xlDatabase, SourceData:=wsData.Range("A1").CurrentRegion)
${calls}
${filterCalls}
    wsPivot.Columns.AutoFit
    wsPivot.Visible = xlSheetVeryHidden
    wsDash.Activate
    ActiveWindow.DisplayGridlines = False
    ActiveWindow.DisplayHeadings = False
    ActiveWindow.Zoom = 80
    Application.ScreenUpdating = True
    Application.DisplayAlerts = True
    MsgBox "DASHCRAFT dashboard built. Use RefreshDashcraftDashboard after changing the data on Data.", vbInformation, "DASHCRAFT Excel export"
    Exit Sub

BuildFailed:
    missingMessage = "Error " & CStr(Err.Number) & ": " & Err.Description
    Application.ScreenUpdating = True
    Application.DisplayAlerts = True
    MsgBox "DASHCRAFT could not build the dashboard: " & missingMessage & vbCrLf & vbCrLf & "Check the source sheet for the expected column headers and numeric fields.", vbExclamation, "DASHCRAFT Excel export"
    Exit Sub

BuildCleanExit:
    Application.ScreenUpdating = True
    Application.DisplayAlerts = True
End Sub

Public Sub RefreshDashcraftDashboard()
    ' Rebuilds the Data sheet, PivotTables, KPI cards, and charts from the current source sheet.
    BuildDashcraftDashboard
End Sub

Private Function GetSheet(ByVal sheetName As String) As Worksheet
    On Error Resume Next
    Set GetSheet = ThisWorkbook.Worksheets(sheetName)
    On Error GoTo 0
End Function

Private Function EnsureSheet(ByVal sheetName As String) As Worksheet
    Set EnsureSheet = GetSheet(sheetName)
    If EnsureSheet Is Nothing Then
        Set EnsureSheet = ThisWorkbook.Worksheets.Add(After:=ThisWorkbook.Worksheets(ThisWorkbook.Worksheets.Count))
        EnsureSheet.Name = sheetName
    End If
End Function

Private Function FindHeaderColumn(ByVal ws As Worksheet, ByVal preferred As String, ByVal alternate As String) As Long
    Dim lastCol As Long
    Dim col As Long
    lastCol = ws.Cells(1, ws.Columns.Count).End(xlToLeft).Column
    For col = 1 To lastCol
        If StrComp(Trim$(CStr(ws.Cells(1, col).Value)), preferred, vbTextCompare) = 0 Then
            FindHeaderColumn = col
            Exit Function
        End If
        If Len(alternate) > 0 And StrComp(Trim$(CStr(ws.Cells(1, col).Value)), alternate, vbTextCompare) = 0 Then
            FindHeaderColumn = col
            Exit Function
        End If
    Next col
    FindHeaderColumn = 0
End Function

Private Function ActualHeader(ByVal ws As Worksheet, ByVal preferred As String, ByVal alternate As String) As String
    Dim foundCol As Long
    foundCol = FindHeaderColumn(ws, preferred, alternate)
    If foundCol > 0 Then ActualHeader = CStr(ws.Cells(1, foundCol).Value)
End Function

Private Sub RemoveDateBucketColumns(ByVal wsData As Worksheet)
    Dim lastCol As Long
    Dim colIndex As Long
    lastCol = wsData.Cells(1, wsData.Columns.Count).End(xlToLeft).Column
    For colIndex = lastCol To 1 Step -1
        If Left$(CStr(wsData.Cells(1, colIndex).Value), 15) = "DC_DateBucket_" Or CStr(wsData.Cells(1, colIndex).Value) = "DC_RowCount" Then
            wsData.Columns(colIndex).Delete
        End If
    Next colIndex
End Sub

Private Sub PrepareRowCountColumn(ByVal wsData As Worksheet)
    Dim targetCol As Long
    Dim lastRow As Long
    targetCol = wsData.Cells(1, wsData.Columns.Count).End(xlToLeft).Column + 1
    lastRow = wsData.Cells(wsData.Rows.Count, 1).End(xlUp).Row
    wsData.Cells(1, targetCol).Value = "DC_RowCount"
    wsData.Range(wsData.Cells(2, targetCol), wsData.Cells(lastRow, targetCol)).Value = 1
    wsData.Columns(targetCol).Hidden = True
End Sub

Private Sub PrepareDateBucket(ByVal wsData As Worksheet, ByVal sourceName As String, ByVal sourceAlt As String, ByVal helperName As String, ByVal grain As String)
    ' Use explicit date bucket values instead of Excel's version-sensitive PivotField.Group method.
    Dim sourceCol As Long
    Dim targetCol As Long
    Dim lastRow As Long
    Dim rowIndex As Long
    Dim sourceValue As Variant
    Dim dateValue As Date
    sourceCol = FindHeaderColumn(wsData, sourceName, sourceAlt)
    If sourceCol = 0 Then Err.Raise vbObjectError + 120, , "Missing date column: " & sourceName
    targetCol = wsData.Cells(1, wsData.Columns.Count).End(xlToLeft).Column + 1
    lastRow = wsData.Cells(wsData.Rows.Count, sourceCol).End(xlUp).Row
    wsData.Cells(1, targetCol).Value = helperName
    For rowIndex = 2 To lastRow
        sourceValue = wsData.Cells(rowIndex, sourceCol).Value
        If IsDate(sourceValue) Then
            dateValue = CDate(sourceValue)
            If grain = "month" Then wsData.Cells(rowIndex, targetCol).Value = DateSerial(Year(dateValue), Month(dateValue), 1)
            If grain = "year" Then wsData.Cells(rowIndex, targetCol).Value = DateSerial(Year(dateValue), 1, 1)
        Else
            wsData.Cells(rowIndex, targetCol).ClearContents
        End If
    Next rowIndex
    If grain = "month" Then wsData.Columns(targetCol).NumberFormat = "mmm yyyy"
    If grain = "year" Then wsData.Columns(targetCol).NumberFormat = "yyyy"
    wsData.Columns(targetCol).Hidden = True
End Sub

Private Function DistinctCount(ByVal values As Range) As Double
    Dim seen As Object
    Dim cell As Range
    Set seen = CreateObject("Scripting.Dictionary")
    For Each cell In values.Cells
        If Len(CStr(cell.Value)) > 0 Then seen(CStr(cell.Value)) = True
    Next cell
    DistinctCount = seen.Count
End Function

Private Function DCNavy() As Long
    DCNavy = RGB(15, 35, 81)
End Function

Private Function DCPage() As Long
    DCPage = RGB(244, 247, 252)
End Function

Private Function DCBorder() As Long
    DCBorder = RGB(226, 232, 240)
End Function

Private Function DCMuted() As Long
    DCMuted = RGB(100, 116, 139)
End Function

Private Function DCTint() As Long
    DCTint = RGB(232, 240, 254)
End Function

Private Function AddLabel(ByVal ws As Worksheet, ByVal shapeName As String, ByVal labelText As String, ByVal leftPos As Double, ByVal topPos As Double, ByVal boxWidth As Double, ByVal boxHeight As Double, ByVal fontSize As Double, ByVal isBold As Boolean, ByVal fontColor As Long, Optional ByVal fontName As String = "Aptos") As Shape
    Dim labelShape As Shape
    Set labelShape = ws.Shapes.AddTextbox(msoTextOrientationHorizontal, leftPos, topPos, boxWidth, boxHeight)
    labelShape.Name = shapeName
    With labelShape.TextFrame2
        .WordWrap = msoTrue
        .MarginLeft = 0
        .MarginRight = 0
        .MarginTop = 0
        .MarginBottom = 0
        .TextRange.Text = labelText
        .TextRange.Font.Name = fontName
        .TextRange.Font.Size = fontSize
        If isBold Then .TextRange.Font.Bold = msoTrue Else .TextRange.Font.Bold = msoFalse
        .TextRange.Font.Fill.ForeColor.RGB = fontColor
    End With
    labelShape.Line.Visible = msoFalse
    labelShape.Fill.Visible = msoFalse
    Set AddLabel = labelShape
End Function

Private Function AddCard(ByVal ws As Worksheet, ByVal shapeName As String, ByVal leftPos As Double, ByVal topPos As Double, ByVal boxWidth As Double, ByVal boxHeight As Double) As Shape
    Dim cardShape As Shape
    Set cardShape = ws.Shapes.AddShape(msoShapeRoundedRectangle, leftPos, topPos, boxWidth, boxHeight)
    cardShape.Name = shapeName
    cardShape.Fill.Solid
    cardShape.Fill.ForeColor.RGB = RGB(255, 255, 255)
    cardShape.Line.ForeColor.RGB = DCBorder()
    cardShape.Line.Weight = 1
    On Error Resume Next
    cardShape.Shadow.Visible = msoFalse
    On Error GoTo 0
    Set AddCard = cardShape
End Function

Private Sub BuildDashboardShell(ByVal wsDash As Worksheet, ByVal dashboardTitle As String, ByVal subtitle As String, ByVal hasTimeline As Boolean)
    Dim rail As Shape
    Dim titleColor As Long
    titleColor = DCNavy()
    Set rail = wsDash.Shapes.AddShape(msoShapeRectangle, 0, 0, 224, 1400)
    rail.Name = "DC_FilterRail"
    rail.Fill.Solid
    rail.Fill.ForeColor.RGB = titleColor
    rail.Line.Visible = msoFalse
    AddLabel wsDash, "DC_Brand", "Dashcraft", 18, 16, 190, 24, 15, True, RGB(255, 255, 255), "Aptos Display"
    AddLabel wsDash, "DC_BrandSub", "Spreadsheet to dashboard", 18, 39, 190, 17, 9, False, RGB(148, 163, 184)
    AddLabel wsDash, "DC_FilterHeading", "Slicer", 18, 76, 190, 22, 13, True, RGB(255, 255, 255)
    AddLabel wsDash, "DC_FilterHint", "Select values to update KPIs and charts.", 18, 101, 190, 30, 9, False, RGB(191, 203, 230)
    AddLabel wsDash, "DC_DashboardTitle", dashboardTitle, DC_MAIN_LEFT, 20, DC_MAIN_W, 34, 22, True, titleColor, "Aptos Display"
    AddLabel wsDash, "DC_DashboardSubtitle", subtitle, DC_MAIN_LEFT, 57, DC_MAIN_W, 20, 10, False, DCMuted()
    If hasTimeline Then
        AddCard wsDash, "DC_TimelineCard", DC_MAIN_LEFT, 84, DC_MAIN_W, 136
    End If
End Sub

Private Sub DrawKpiCard(ByVal wsDash As Worksheet, ByVal valueCell As Range, ByVal title As String, ByVal metric As String, ByVal fieldName As String, ByVal secondaryName As String, ByVal position As Long, ByVal accentColor As Long, ByVal leftPos As Double, ByVal topPos As Double, ByVal cardWidth As Double, ByVal cardHeight As Double)
    Dim card As Shape
    Dim icon As Shape
    Dim valueBox As Shape
    Dim glyph As String
    Dim caption As String
    Dim cardIndex As String
    cardIndex = CStr(position + 1)
    Set card = AddCard(wsDash, "DC_KPI_" & cardIndex, leftPos, topPos, cardWidth, cardHeight)
    card.Line.ForeColor.RGB = DCBorder()
    card.Line.Weight = 0.8
    Select Case LCase$(metric)
        Case "count"
            glyph = "#"
            caption = "Count of records, all rows"
        Case "distinctcount"
            glyph = ChrW(8801)
            caption = "Distinct values of " & fieldName
        Case "sum"
            glyph = ChrW(931)
            caption = "Sum of all " & fieldName & " values"
        Case "average"
            glyph = "x" & ChrW(772)
            caption = "Average of " & fieldName
        Case "min"
            glyph = ChrW(8595)
            caption = "Lowest " & fieldName
        Case "max"
            glyph = ChrW(8593)
            caption = "Highest " & fieldName
        Case "margin"
            glyph = ChrW(177)
            caption = "Difference between " & fieldName & " and " & secondaryName
        Case "rate"
            glyph = "%"
            caption = "Rate of " & fieldName & " over " & secondaryName
        Case Else
            glyph = ChrW(8801)
            caption = title
    End Select

    Set icon = wsDash.Shapes.AddShape(msoShapeRoundedRectangle, leftPos + 14, topPos + 14, 30, 30)
    icon.Name = "DC_KPI_Icon_" & cardIndex
    icon.Fill.Solid
    icon.Fill.ForeColor.RGB = DCTint()
    icon.Line.Visible = msoFalse
    With icon.TextFrame2
        .MarginLeft = 0
        .MarginRight = 0
        .MarginTop = 0
        .MarginBottom = 0
        .TextRange.Text = glyph
        .TextRange.Font.Name = "Aptos"
        .TextRange.Font.Size = 13
        .TextRange.Font.Bold = msoTrue
        .TextRange.Font.Fill.ForeColor.RGB = accentColor
        .TextRange.ParagraphFormat.Alignment = msoAlignCenter
        .VerticalAnchor = msoAnchorMiddle
    End With

    AddLabel wsDash, "DC_KPI_Title_" & cardIndex, title, leftPos + 52, topPos + 18, cardWidth - 66, 24, 10, True, RGB(71, 85, 105)
    Set valueBox = wsDash.Shapes.AddTextbox(msoTextOrientationHorizontal, leftPos + 14, topPos + 50, cardWidth - 28, 28)
    valueBox.Name = "DC_KPI_Value_" & cardIndex
    valueBox.TextFrame2.MarginLeft = 0
    valueBox.TextFrame2.MarginTop = 0
    valueBox.TextFrame2.MarginBottom = 0
    valueBox.DrawingObject.Formula = "='Dashboard'!" & valueCell.Address(False, False)
    valueBox.TextFrame2.TextRange.Font.Name = "Aptos Display"
    valueBox.TextFrame2.TextRange.Font.Size = 20
    valueBox.TextFrame2.TextRange.Font.Bold = msoTrue
    valueBox.TextFrame2.TextRange.Font.Fill.ForeColor.RGB = DCNavy()
    valueBox.Line.Visible = msoFalse
    valueBox.Fill.Visible = msoFalse
    AddLabel wsDash, "DC_KPI_Caption_" & cardIndex, caption, leftPos + 14, topPos + 82, cardWidth - 28, 16, 8, False, DCMuted()
End Sub

Private Sub AddKpiLive(ByVal wsDash As Worksheet, ByVal wsData As Worksheet, ByVal wsPivot As Worksheet, ByVal cache As PivotCache, ByVal pivotName As String, ByVal title As String, ByVal metric As String, ByVal fieldName As String, ByVal fieldAlt As String, ByVal secondaryName As String, ByVal secondaryAlt As String, ByVal numberFormat As String, ByVal position As Long, ByVal target As Double, ByVal accentColor As Long, ByVal cardLeft As Double, ByVal cardTop As Double, ByVal cardWidth As Double, ByVal cardHeight As Double)
    Dim fieldCol As Long
    Dim secondCol As Long
    Dim result As Double
    Dim kpiPivot As PivotTable
    Dim dataField As PivotField
    Dim actualField As String
    Dim actualSecond As String
    Dim leftPivotCol As Long
    Dim valueCell As Range
    fieldCol = FindHeaderColumn(wsData, fieldName, fieldAlt)
    secondCol = FindHeaderColumn(wsData, secondaryName, secondaryAlt)
    If fieldCol = 0 And LCase$(metric) <> "count" Then Err.Raise vbObjectError + 130, , "Missing KPI column: " & fieldName
    If fieldCol > 0 Then actualField = CStr(wsData.Cells(1, fieldCol).Value)
    If Len(actualField) = 0 Then actualField = CStr(wsData.Cells(1, 1).Value)
    If secondCol > 0 Then actualSecond = CStr(wsData.Cells(1, secondCol).Value)
    leftPivotCol = 50 + position * 5
    Set kpiPivot = cache.CreatePivotTable(TableDestination:=wsPivot.Cells(1, leftPivotCol), TableName:=pivotName)
    kpiPivot.ManualUpdate = True
    Select Case LCase$(metric)
        Case "count"
            If fieldName = "DC_RowCount" Then
                Set dataField = kpiPivot.AddDataField(kpiPivot.PivotFields(actualField), "DC KPI Value", xlSum)
            Else
                Set dataField = kpiPivot.AddDataField(kpiPivot.PivotFields(actualField), "DC KPI Value", xlCount)
            End If
        Case "distinctcount": Set dataField = kpiPivot.AddDataField(kpiPivot.PivotFields(actualField), "DC KPI Value", xlCount)
        Case "sum": Set dataField = kpiPivot.AddDataField(kpiPivot.PivotFields(actualField), "DC KPI Value", xlSum)
        Case "average": Set dataField = kpiPivot.AddDataField(kpiPivot.PivotFields(actualField), "DC KPI Value", xlAverage)
        Case "min": Set dataField = kpiPivot.AddDataField(kpiPivot.PivotFields(actualField), "DC KPI Value", xlMin)
        Case "max": Set dataField = kpiPivot.AddDataField(kpiPivot.PivotFields(actualField), "DC KPI Value", xlMax)
        Case "margin", "rate"
            If secondCol = 0 Then Err.Raise vbObjectError + 131, , "Missing second KPI column: " & secondaryName
            Set dataField = kpiPivot.AddDataField(kpiPivot.PivotFields(actualField), "DC KPI A", xlSum)
            kpiPivot.AddDataField kpiPivot.PivotFields(actualSecond), "DC KPI B", xlSum
    End Select
    kpiPivot.ManualUpdate = False
    kpiPivot.RefreshTable
    If Not (kpiPivot.DataBodyRange Is Nothing) Then
        result = CDbl(kpiPivot.DataBodyRange.Cells(1, 1).Value)
        If LCase$(metric) = "margin" Then result = result - CDbl(kpiPivot.DataBodyRange.Cells(1, 2).Value)
        If LCase$(metric) = "rate" And CDbl(kpiPivot.DataBodyRange.Cells(1, 2).Value) <> 0 Then result = result / CDbl(kpiPivot.DataBodyRange.Cells(1, 2).Value)
    End If
    If LCase$(metric) = "distinctcount" Then
        result = DistinctCount(wsData.Range(wsData.Cells(2, fieldCol), wsData.Cells(wsData.Rows.Count, fieldCol).End(xlUp)))
    End If
    If LCase$(metric) = "target" Then result = target
    Set valueCell = wsDash.Cells(1, 52 + position)
    If LCase$(metric) = "distinctcount" Or LCase$(metric) = "target" Then
        valueCell.Value = result
    ElseIf Not (kpiPivot.DataBodyRange Is Nothing) Then
        If LCase$(metric) = "margin" Then
            valueCell.Formula = "='Pivot'!" & kpiPivot.DataBodyRange.Cells(1, 1).Address(False, False) & "-'Pivot'!" & kpiPivot.DataBodyRange.Cells(1, 2).Address(False, False)
        ElseIf LCase$(metric) = "rate" Then
            valueCell.Formula = "=IF('Pivot'!" & kpiPivot.DataBodyRange.Cells(1, 2).Address(False, False) & "=0,0,'Pivot'!" & kpiPivot.DataBodyRange.Cells(1, 1).Address(False, False) & "/'Pivot'!" & kpiPivot.DataBodyRange.Cells(1, 2).Address(False, False) & ")"
        Else
            valueCell.Formula = "='Pivot'!" & kpiPivot.DataBodyRange.Cells(1, 1).Address(False, False)
        End If
    Else
        valueCell.Value = result
    End If
    valueCell.NumberFormat = numberFormat
    valueCell.Font.Name = "Aptos"
    valueCell.Font.Size = 19
    valueCell.Font.Bold = True
    valueCell.Font.Color = RGB(15, 35, 81)
    valueCell.EntireColumn.Hidden = True
    DrawKpiCard wsDash, valueCell, title, metric, fieldAlt, secondaryAlt, position, accentColor, cardLeft, cardTop, cardWidth, cardHeight
End Sub

Private Sub AddDashboardFilter(ByVal wsDash As Worksheet, ByVal wsPivot As Worksheet, ByVal sourcePivotName As String, ByVal fieldName As String, ByVal caption As String, ByVal cacheName As String, ByVal position As Long, ByVal isTimeline As Boolean)
    Dim sourcePivot As PivotTable
    Dim connectedPivot As PivotTable
    Dim slicerCache As SlicerCache
    Dim slicer As Slicer
    Dim filterError As String
    Set sourcePivot = wsPivot.PivotTables(sourcePivotName)
    If isTimeline Then
        On Error Resume Next
        Set slicerCache = ThisWorkbook.SlicerCaches.Add2(sourcePivot, fieldName, cacheName, xlTimeline)
        If Err.Number = 0 Then
            Set slicer = slicerCache.Slicers.Add(wsDash, , cacheName & "_UI", caption, 92, DC_MAIN_LEFT + 8, DC_MAIN_W - 16, 120)
        End If
        If Err.Number <> 0 Then
            Err.Clear
            Set slicerCache = ThisWorkbook.SlicerCaches.Add2(sourcePivot, fieldName, cacheName & "_Category", xlSlicer)
            Set slicer = slicerCache.Slicers.Add(wsDash, , cacheName & "_UI", caption, 136 + position * 236, 16, 192, 220)
        End If
        If Err.Number <> 0 Then
            filterError = Err.Description
            On Error GoTo 0
            Err.Raise vbObjectError + 140, , "Could not create the date filter '" & caption & "': " & filterError
        End If
        On Error GoTo 0
        On Error Resume Next
        If slicerCache.SlicerCacheType = xlTimeline Then
            slicer.TimelineViewState.Level = xlTimelineLevelMonths
            slicer.Style = "TimeSlicerStyleDark1"
        End If
        On Error GoTo 0
    Else
        Set slicerCache = ThisWorkbook.SlicerCaches.Add2(sourcePivot, fieldName, cacheName, xlSlicer)
        Set slicer = slicerCache.Slicers.Add(wsDash, , cacheName & "_UI", caption, 136 + position * 236, 16, 192, 220)
        On Error Resume Next
        slicer.Style = "SlicerStyleDark1"
        slicer.NumberOfColumns = 1
        slicer.RowHeight = 24
        On Error GoTo 0
    End If
    For Each connectedPivot In wsPivot.PivotTables
        If connectedPivot.Name <> sourcePivotName Then slicerCache.PivotTables.AddPivotTable connectedPivot
    Next connectedPivot
End Sub

Private Sub AddChart(ByVal wsDash As Worksheet, ByVal wsPivot As Worksheet, ByVal cache As PivotCache, ByVal pivotName As String, ByVal chartName As String, ByVal title As String, ByVal categoryName As String, ByVal categoryAlt As String, ByVal valueName As String, ByVal valueAlt As String, ByVal seriesName As String, ByVal seriesAlt As String, ByVal aggregationName As String, ByVal aggregation As XlConsolidationFunction, ByVal chartType As Long, ByVal position As Long, ByVal accentColor As Long, ByVal cardLeft As Double, ByVal cardTop As Double, ByVal cardWidth As Double, ByVal cardHeight As Double)
    Dim pt As PivotTable
    Dim chartObject As ChartObject
    Dim categoryCol As Long
    Dim valueCol As Long
    Dim seriesCol As Long
    Dim rowTop As Long
    Dim leftPos As Double
    Dim topPos As Double
    categoryCol = FindHeaderColumn(GetSheet("Data"), categoryName, categoryAlt)
    valueCol = FindHeaderColumn(GetSheet("Data"), valueName, valueAlt)
    seriesCol = FindHeaderColumn(GetSheet("Data"), seriesName, seriesAlt)
    If categoryCol = 0 Then Err.Raise vbObjectError + 110, , "Missing chart category column: " & categoryName
    If valueCol = 0 And aggregationName <> "count" Then Err.Raise vbObjectError + 111, , "Missing chart value column: " & valueName
    categoryName = ActualHeader(GetSheet("Data"), categoryName, categoryAlt)
    If valueCol > 0 Then valueName = ActualHeader(GetSheet("Data"), valueName, valueAlt)
    If seriesCol > 0 Then seriesName = ActualHeader(GetSheet("Data"), seriesName, seriesAlt)
    ' Place each PivotTable below the actual previous table height; category counts vary by dataset.
    rowTop = wsPivot.Cells(wsPivot.Rows.Count, 1).End(xlUp).Row + 3
    Set pt = cache.CreatePivotTable(TableDestination:=wsPivot.Cells(rowTop, 1), TableName:=pivotName)
    With pt
        .ManualUpdate = True
        .PivotFields(categoryName).Orientation = xlRowField
        .PivotFields(categoryName).Position = 1
        If seriesCol > 0 Then
            .PivotFields(seriesName).Orientation = xlColumnField
            .PivotFields(seriesName).Position = 1
        End If
        If valueCol > 0 Then
            .AddDataField .PivotFields(valueName), aggregationName, aggregation
        Else
            .AddDataField .PivotFields(categoryName), aggregationName, xlCount
        End If
        .ManualUpdate = False
        .RefreshTable
    End With
    leftPos = cardLeft
    topPos = cardTop
    AddCard wsDash, chartName & "_Card", leftPos, topPos, cardWidth, cardHeight
    Set chartObject = wsDash.ChartObjects.Add(leftPos + 10, topPos + 10, cardWidth - 20, cardHeight - 20)
    chartObject.Name = chartName
    With chartObject.Chart
        .SetSourceData Source:=pt.TableRange1
        .ChartType = chartType
        .HasTitle = True
        .ChartTitle.Text = title
        .ChartTitle.Font.Name = "Aptos"
        .ChartTitle.Font.Size = 12
        .ChartTitle.Font.Bold = True
        .ChartTitle.Font.Color = DCNavy()
        .HasLegend = (seriesCol > 0 Or chartType = 5)
        .ChartArea.Format.Fill.Solid
        .ChartArea.Format.Fill.ForeColor.RGB = RGB(255, 255, 255)
        .ChartArea.Format.Line.Visible = msoFalse
        If .SeriesCollection.Count > 0 And chartType = 4 Then
            .SeriesCollection(1).Format.Line.ForeColor.RGB = accentColor
            .SeriesCollection(1).Format.Line.Weight = 2.5
            .SeriesCollection(1).MarkerStyle = xlMarkerStyleCircle
            .SeriesCollection(1).MarkerSize = 6
            .SeriesCollection(1).MarkerBackgroundColor = accentColor
            .SeriesCollection(1).MarkerForegroundColor = accentColor
        End If
        If .SeriesCollection.Count > 0 And chartType <> 4 Then .SeriesCollection(1).Format.Fill.ForeColor.RGB = accentColor
        On Error Resume Next
        .ChartArea.RoundedCorners = True
        .PlotArea.Format.Fill.Visible = msoFalse
        .ShowAllFieldButtons = False
        .ChartGroups(1).GapWidth = 60
        .Axes(xlValue).MajorGridlines.Format.Line.ForeColor.RGB = RGB(235, 239, 245)
        .Axes(xlValue).Format.Line.Visible = msoFalse
        .Axes(xlValue).TickLabels.Font.Color = DCMuted()
        .Axes(xlValue).TickLabels.Font.Size = 9
        .Axes(xlValue).TickLabels.NumberFormat = "[>=1000000]#,##0.0,,""M"";[>=1000]#,##0,""K"";0"
        .Axes(xlCategory).TickLabels.Font.Color = DCMuted()
        .Axes(xlCategory).TickLabels.Font.Size = 9
        .Axes(xlCategory).Format.Line.ForeColor.RGB = DCBorder()
        On Error GoTo 0
    End With
End Sub

`
}
