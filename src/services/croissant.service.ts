import type {
  CroissantDistribution,
  CroissantField,
  CroissantMetadata,
  CroissantRecordSet,
} from '@/domain/croissant.types'

export class CroissantError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CroissantError'
  }
}

type JsonObject = Record<string, unknown>

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

function asObjectList(value: unknown): JsonObject[] {
  if (Array.isArray(value)) return value.filter(isObject)
  return isObject(value) ? [value] : []
}

function parseDistribution(raw: JsonObject): CroissantDistribution {
  const containedIn = isObject(raw.containedIn) ? asString(raw.containedIn['@id']) : undefined
  return {
    id: asString(raw['@id']) ?? asString(raw.name) ?? 'file',
    contentUrl: asString(raw.contentUrl) ?? '',
    encodingFormat: asString(raw.encodingFormat),
    containedIn: containedIn ? { id: containedIn } : undefined,
    name: asString(raw.name),
    description: asString(raw.description),
  }
}

function parseField(raw: JsonObject): CroissantField {
  const dataType = raw.dataType
  return {
    id: asString(raw['@id']) ?? asString(raw.name) ?? 'column',
    name: asString(raw.name) ?? 'column',
    description: asString(raw.description),
    dataType:
      typeof dataType === 'string'
        ? dataType
        : Array.isArray(dataType)
          ? dataType.filter((item): item is string => typeof item === 'string')
          : ['sc:Text'],
  }
}

function parseRecordSet(raw: JsonObject): CroissantRecordSet {
  return {
    id: asString(raw['@id']) ?? asString(raw.name) ?? 'recordset',
    name: asString(raw.name) ?? 'RecordSet',
    description: asString(raw.description),
    fields: asObjectList(raw.field).map(parseField),
  }
}

export function parseCroissantMetadata(jsonString: string): CroissantMetadata {
  let data: unknown
  try {
    data = JSON.parse(jsonString)
  } catch {
    throw new CroissantError('Format JSON tidak valid.')
  }

  if (!isObject(data)) {
    throw new CroissantError('Metadata Croissant bukan objek JSON yang valid.')
  }

  return {
    name: asString(data.name) ?? 'Dataset Croissant',
    description: asString(data.description),
    distributions: asObjectList(data.distribution).map(parseDistribution),
    recordSets: asObjectList(data.recordSet).map(parseRecordSet),
  }
}

const SPREADSHEET_FORMATS = new Set([
  'text/csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
])

function isSpreadsheet(distribution: CroissantDistribution): boolean {
  const url = distribution.contentUrl.toLowerCase().split(/[?#]/)[0]
  return (
    url.endsWith('.csv') ||
    url.endsWith('.xlsx') ||
    url.endsWith('.xls') ||
    SPREADSHEET_FORMATS.has(distribution.encodingFormat ?? '')
  )
}

export function selectBestDistribution(
  distributions: CroissantDistribution[],
): CroissantDistribution | null {
  return distributions.find(isSpreadsheet) ?? distributions[0] ?? null
}

export function resolveDistributionUrl(distribution: CroissantDistribution, baseUrl?: string): string {
  const url = distribution.contentUrl
  if (!url) return ''
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('blob:') || url.startsWith('data:')) {
    return url
  }
  if (baseUrl) {
    try {
      return new URL(url, baseUrl).toString()
    } catch {
      return url
    }
  }
  return url
}
