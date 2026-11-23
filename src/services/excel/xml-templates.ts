/**
 * XML Templates for Native Excel Objects (PivotTables, Slicers, Charts).
 * These follow the OOXML (OpenXML) SpreadsheetML specification.
 */

export function xmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export function generatePivotCacheDefinition(
  columnCount: number,
  columnNames: string[],
  range: string,
): string {
  const fields = columnNames.map((name) => 
    `<cacheField name="${xmlEscape(name)}" numFmtId="0">
       <sharedItems count="0"/>
     </cacheField>`
  ).join('\n')

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<pivotCacheDefinition xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rId1" refreshedBy="Dashcraft" refreshedDate="0" createdVersion="3" refreshedVersion="3" minRefreshableVersion="3" recordCount="0">
  <cacheSource type="worksheet">
    <worksheetSource ref="${range}" sheet="Data"/>
  </cacheSource>
  <cacheFields count="${columnCount}">
    ${fields}
  </cacheFields>
</pivotCacheDefinition>`
}

export function generatePivotTable(
  name: string,
  cacheId: number,
  rowFieldId: number,
  valueFieldId: number,
  aggregation: string,
): string {
  const excelSubtotal = aggregation === 'average' ? 'average' : aggregation === 'count' ? 'count' : aggregation === 'min' ? 'min' : aggregation === 'max' ? 'max' : 'sum'

  // Generate fields XML: only the specific row and data fields are special, others are defaults
  const maxIdx = Math.max(rowFieldId, valueFieldId)
  let fieldsXml = ''
  for (let i = 0; i <= maxIdx; i++) {
    if (i === rowFieldId) {
      fieldsXml += `<pivotField axis="axisRow" showAll="0" outline="0" subtotalTop="0" insertBlankRow="0"><items count="1"><item t="default"/></items></pivotField>`
    } else if (i === valueFieldId) {
      fieldsXml += `<pivotField dataField="1" showAll="0"/>`
    } else {
      fieldsXml += `<pivotField showAll="0"/>`
    }
  }

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<pivotTableDefinition xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" name="${xmlEscape(name)}" cacheId="${cacheId}" dataCaption="Nilai" dataOnRows="1" colGrandTotals="1" rowGrandTotals="1" outline="1" outlineData="1" multipleFieldFilters="1">
  <location ref="A3:B10" firstHeaderRow="1" firstDataRow="1" firstDataCol="1" rowPageCount="1" colPageCount="1"/>
  <pivotFields count="${maxIdx + 1}">
    ${fieldsXml}
  </pivotFields>
  <rowFields count="1"><field x="${rowFieldId}"/></rowFields>
  <rowItems count="1"><i><x/></i></rowItems>
  <dataFields count="1">
    <dataField name="${excelSubtotal === 'sum' ? 'Total' : excelSubtotal} dari Nilai" fld="${valueFieldId}" baseField="0" baseItem="0" subtotal="${excelSubtotal}"/>
  </dataFields>
  <pivotTableStyleInfo name="PivotStyleLight16" showRowHeaders="1" showColHeaders="1" showRowStripes="0" showColStripes="0" showLastColumn="0"/>
</pivotTableDefinition>`
}

/**
 * Updates the [Content_Types].xml to register new PivotTable parts.
 */
export function updateContentTypes(content: string, pivotTableCount: number): string {
  let newTypes = `<Override PartName="/xl/pivotCache/pivotCacheDefinition1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.pivotCacheDefinition+xml"/>`
  for (let i = 1; i <= pivotTableCount; i++) {
    newTypes += `<Override PartName="/xl/pivotTables/pivotTable${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.pivotTable+xml"/>`
  }
  return content.replace('</Types>', `${newTypes}</Types>`)
}

/**
 * Updates xl/_rels/workbook.xml.rels to link the PivotCache.
 */
export function updateWorkbookRels(content: string, nextId: number): string {
  const rel = `<Relationship Id="rId${nextId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/pivotCacheDefinition" Target="pivotCache/pivotCacheDefinition1.xml"/>`
  return content.replace('</Relationships>', `${rel}</Relationships>`)
}

/**
 * Updates xl/workbook.xml to register the PivotCache.
 */
export function updateWorkbookXml(content: string, cacheId: number, relId: number): string {
  const cache = `<pivotCaches><pivotCache cacheId="${cacheId}" r:id="rId${relId}"/></pivotCaches>`
  if (content.includes('<pivotCaches>')) {
     return content.replace('</pivotCaches>', `<pivotCache cacheId="${cacheId}" r:id="rId${relId}"/></pivotCaches>`)
  }
  return content.replace('</workbook>', `${cache}</workbook>`)
}
