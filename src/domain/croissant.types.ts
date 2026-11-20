export interface CroissantDistribution {
  id: string
  contentUrl: string
  encodingFormat?: string
  containedIn?: { id: string }
  name?: string
  description?: string
}

export interface CroissantField {
  id: string
  name: string
  description?: string
  dataType: string | string[]
}

export interface CroissantRecordSet {
  id: string
  name: string
  description?: string
  fields: CroissantField[]
}

export interface CroissantMetadata {
  name: string
  description?: string
  distributions: CroissantDistribution[]
  recordSets: CroissantRecordSet[]
}
