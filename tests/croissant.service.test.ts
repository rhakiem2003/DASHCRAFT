import { describe, it, expect } from 'vitest'
import { parseCroissantMetadata, selectBestDistribution, resolveDistributionUrl } from '@/services/croissant.service'

describe('croissant.service', () => {
  it('parses valid croissant JSON-LD', () => {
    const raw = JSON.stringify({
      '@context': { '@vocab': 'https://schema.org/' },
      name: 'Test Dataset',
      distribution: [{ '@id': 'file.csv', contentUrl: 'https://example.com/file.csv' }],
      recordSet: [{ '@id': 'recordSet', field: [{ name: 'Col1', dataType: ['sc:Text'] }] }]
    })
    const meta = parseCroissantMetadata(raw)
    expect(meta.name).toBe('Test Dataset')
    expect(meta.distributions.length).toBe(1)
  })

  it('selects best distribution supporting csv or xlsx', () => {
    const dists = [
      { id: 'archive.zip', contentUrl: 'https://example.com/archive.zip', encodingFormat: 'application/zip' },
      { id: 'train.csv', contentUrl: 'train.csv', encodingFormat: 'text/csv', containedIn: { id: 'archive.zip' } }
    ]
    const selected = selectBestDistribution(dists)
    expect(selected?.id).toBe('train.csv')
  })

  it('resolves relative distribution urls with base url', () => {
    const dist = { id: 'data.csv', contentUrl: 'data/train.csv' }
    const resolved = resolveDistributionUrl(dist, 'https://example.com/metadata.json')
    expect(resolved).toBe('https://example.com/data/train.csv')
  })

  it('preserves absolute distribution urls', () => {
    const dist = { id: 'data.csv', contentUrl: 'https://cdn.example.com/train.csv' }
    const resolved = resolveDistributionUrl(dist, 'https://example.com/metadata.json')
    expect(resolved).toBe('https://cdn.example.com/train.csv')
  })
})
