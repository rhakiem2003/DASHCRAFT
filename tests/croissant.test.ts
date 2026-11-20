import { describe, expect, it } from 'vitest'
import {
  CroissantError,
  parseCroissantMetadata,
  selectBestDistribution,
} from '@/services/croissant.service'

describe('croissant.service', () => {
  it('parses valid croissant JSON-LD', () => {
    const raw = JSON.stringify({
      '@context': { '@vocab': 'https://schema.org/' },
      name: 'Test Dataset',
      distribution: [{ '@id': 'file.csv', contentUrl: 'https://example.com/file.csv' }],
      recordSet: [{ '@id': 'recordSet', field: [{ name: 'Col1', dataType: ['sc:Text'] }] }],
    })
    const meta = parseCroissantMetadata(raw)
    expect(meta.name).toBe('Test Dataset')
    expect(meta.distributions).toHaveLength(1)
    expect(meta.recordSets[0].fields[0]).toMatchObject({ name: 'Col1', dataType: ['sc:Text'] })
  })

  it('accepts a single distribution object instead of a list', () => {
    const meta = parseCroissantMetadata(
      JSON.stringify({ distribution: { '@id': 'a.csv', contentUrl: 'https://x.test/a.csv' } }),
    )
    expect(meta.name).toBe('Dataset Croissant')
    expect(meta.distributions[0].id).toBe('a.csv')
  })

  it('rejects invalid JSON and non-object roots', () => {
    expect(() => parseCroissantMetadata('{nope')).toThrow(CroissantError)
    expect(() => parseCroissantMetadata('[1,2]')).toThrow('bukan objek JSON')
  })

  it('selects best distribution supporting csv or xlsx', () => {
    const selected = selectBestDistribution([
      { id: 'archive.zip', contentUrl: 'https://example.com/archive.zip', encodingFormat: 'application/zip' },
      { id: 'train.csv', contentUrl: 'train.csv', encodingFormat: 'text/csv', containedIn: { id: 'archive.zip' } },
    ])
    expect(selected?.id).toBe('train.csv')
  })

  it('falls back to the first distribution, or null when empty', () => {
    expect(selectBestDistribution([{ id: 'a.parquet', contentUrl: 'a.parquet' }])?.id).toBe('a.parquet')
    expect(selectBestDistribution([])).toBeNull()
  })
})
