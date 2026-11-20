import type { CroissantMetadata, CroissantDistribution } from '@/domain/croissant.types'

export class CroissantError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CroissantError'
  }
}

export function parseCroissantMetadata(jsonString: string): CroissantMetadata {
  let data: any
  try {
    data = JSON.parse(jsonString)
  } catch {
    throw new CroissantError('Format JSON tidak valid.')
  }

  if (!data || typeof data !== 'object') {
    throw new CroissantError('Metadata Croissant bukan objek JSON yang valid.')
  }

  const name = data.name ?? 'Dataset Croissant'
  const description = data.description

  const rawDist = Array.isArray(data.distribution) ? data.distribution : []
  const distributions: CroissantDistribution[] = rawDist.map((d: any) => ({
    id: d['@id'] ?? d.name ?? 'file',
    contentUrl: d.contentUrl ?? '',
    encodingFormat: d.encodingFormat,
    containedIn: d.containedIn ? { id: d.containedIn['@id'] } : undefined,
    name: d.name,
    description: d.description,
  }))

  const rawRec = Array.isArray(data.recordSet) ? data.recordSet : []
  const recordSets = rawRec.map((r: any) => {
    const rawFields = Array.isArray(r.field) ? r.field : []
    const fields = rawFields.map((f: any) => ({
      id: f['@id'] ?? f.name,
      name: f.name ?? 'column',
      description: f.description,
      dataType: f.dataType ?? ['sc:Text'],
    }))
    return {
      id: r['@id'] ?? r.name ?? 'recordset',
      name: r.name ?? 'RecordSet',
      description: r.description,
      fields,
    }
  })

  return { name, description, distributions, recordSets }
}

export function selectBestDistribution(distributions: CroissantDistribution[]): CroissantDistribution | null {
  // Prioritize tabular files or archive contents with csv/xlsx
  const csvOrXlsx = distributions.find(d => 
    d.contentUrl.endsWith('.csv') || d.contentUrl.endsWith('.xlsx') || d.contentUrl.endsWith('.xls') ||
    d.encodingFormat === 'text/csv' || d.encodingFormat === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  )
  if (csvOrXlsx) return csvOrXlsx
  return distributions[0] ?? null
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
      // ignore
    }
  }
  return url
}
