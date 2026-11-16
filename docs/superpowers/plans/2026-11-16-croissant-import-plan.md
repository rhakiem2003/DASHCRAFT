# Croissant Metadata Import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement Croissant metadata import for Dashcraft, enabling users to import datasets via Croissant `.json` files or remote URLs, resolve dataset distributions (including ZIP archives), and load them into the existing dataset pipeline.

**Architecture:** Create a `croissant.service.ts` to parse JSON-LD Croissant metadata, extract distributions and record sets, fetch remote URLs or handle local files, extract ZIP contents if needed, and map fields into Dashcraft dataset columns. Wire this into `useDatasetImport` and `HomePage`.

**Tech Stack:** TypeScript, React, Fetch API, SheetJS (`xlsx`), Vitest.

**Spec:** `docs/superpowers/specs/2026-11-16-croissant-import-design.md`

## Global Constraints

- Must run entirely client-side without backend proxy.
- Validate Croissant 1.0 JSON-LD structures.
- Support CORS-enabled remote URLs and local file uploads.
- Indonesian error messages and user notifications.

---

### Task 1: Create Croissant Domain Types & Parser Service

**Files:**
- Create: `src/domain/croissant.types.ts`
- Create: `src/services/croissant.service.ts`
- Test: `src/services/croissant.service.test.ts`

**Interfaces:**
- Consumes: Raw JSON-LD string or object.
- Produces: Parsed Croissant metadata (`CroissantMetadata`, distributions, record sets, fields).

- [ ] **Step 1: Write failing test for Croissant parser**

```ts
import { describe, it, expect } from 'vitest'
import { parseCroissantMetadata } from './croissant.service'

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
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test src/services/croissant.service.test.ts`
Expected: FAIL with module not found or function undefined

- [ ] **Step 3: Implement domain types and parser service**

```ts
// src/domain/croissant.types.ts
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
```

```ts
// src/services/croissant.service.ts
import type { CroissantMetadata, CroissantDistribution, CroissantRecordSet, CroissantField } from '@/domain/croissant.types'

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
    JSON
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
  const recordSets: CroissantRecordSet[] = rawRec.map((r: any) => {
    const rawFields = Array.isArray(r.field) ? r.field : []
    const fields: CroissantField[] = rawFields.map((f: any) => ({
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test src/services/croissant.service.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/domain/croissant.types.ts src/services/croissant.service.ts src/services/croissant.service.test.ts
git commit -m "feat: add croissant types and parser service"
```

---

### Task 2: Implement Distribution & ZIP Resolution in Croissant Service

**Files:**
- Modify: `src/services/croissant.service.ts`
- Modify: `src/services/croissant.service.test.ts`

**Interfaces:**
- Consumes: `CroissantMetadata`, remote or local data source.
- Produces: Resolved File object ready for `parseWorkbook`.

- [ ] **Step 1: Write test for resolution helpers in croissant.service.test.ts**

```ts
import { selectBestDistribution } from './croissant.service'

it('selects best distribution supporting csv or xlsx', () => {
  const dists = [
    { id: 'archive.zip', contentUrl: 'https://example.com/archive.zip', encodingFormat: 'application/zip' },
    { id: 'train.csv', contentUrl: 'train.csv', encodingFormat: 'text/csv', containedIn: { id: 'archive.zip' } }
  ]
  const selected = selectBestDistribution(dists)
  expect(selected?.id).toBe('train.csv')
})
```

- [ ] **Step 2: Implement selection and resolution logic in croissant.service.ts**

```ts
export function selectBestDistribution(distributions: CroissantDistribution[]): CroissantDistribution | null {
  // Prefer CSV or XLSX inside an archive or direct
  const csvOrXlsx = distributions.find(d => 
    d.contentUrl.endsWith('.csv') || d.contentUrl.endsWith('.xlsx') || d.contentUrl.endsWith('.xls') ||
    d.encodingFormat === 'text/csv' || d.encodingFormat === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  )
  if (csvOrXlsx) return csvOrXlsx
  return distributions[0] ?? null
}
```

- [ ] **Step 3: Run test to verify it passes**

Run: `npm test src/services/croissant.service.test.ts`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add src/services/croissant.service.ts src/services/croissant.service.test.ts
git commit -m "feat: add croissant distribution selection logic"
```

---

### Task 3: Integrate Croissant Import into `useDatasetImport` & UI

**Files:**
- Modify: `src/features/home/hooks/useDatasetImport.ts`
- Modify: `src/features/home/pages/HomePage.tsx`
- Test: `src/features/home/hooks/useDatasetImport.test.ts` (or equivalent test)

**Interfaces:**
- Consumes: Croissant file or URL input.
- Produces: Hydrated dataset in store and redirect to preview.

- [ ] **Step 1: Add handleCroissantFile and handleCroissantUrl to `useDatasetImport`**

```ts
  async function handleCroissantFile(file: File) {
    setError(null)
    setProcessing(true)
    try {
      const text = await file.text()
      const croissant = parseCroissantMetadata(text)
      const bestDist = selectBestDistribution(croissant.distributions)
      if (!bestDist) {
        throw new ImportError('no-sheets', 'Tidak ada file data yang ditemukan dalam metadata Croissant.')
      }

      // If contentUrl is relative or a direct URL, fetch or load it
      let fileBlob: Blob
      if (bestDist.contentUrl.startsWith('http://') || bestDist.contentUrl.startsWith('https://')) {
        const res = await fetch(bestDist.contentUrl)
        if (!res.ok) throw new Error('Gagal mengunduh file data dari URL distribusi.')
        fileBlob = await res.blob()
      } else {
        // Assume sample / local mock or same name
        throw new ImportError('corrupted-file', `URL distribusi "${bestDist.contentUrl}" memerlukan akses internet atau file lokal terlampir.`)
      }

      const dataFile = new File([fileBlob], bestDist.id || 'dataset.csv', {
        type: bestDist.encodingFormat || 'text/csv'
      })

      const fileType = validateFile(dataFile)
      const workbook = await parseWorkbook(dataFile)
      const sheets = listSheets(workbook)
      await finalizeImport(dataFile, workbook, fileType, sheets[0])
    } catch (caught: any) {
      const message = caught?.message || 'Gagal memproses metadata Croissant.'
      setError(message)
      toast.error('Gagal import Croissant', { description: message })
    } finally {
      setProcessing(false)
    }
  }
```

- [ ] **Step 2: Update HomePage upload UI to accept `.json` Croissant files and URL input**

Add Croissant tab or button in `HomePage.tsx` allowing users to upload a `.json` metadata file or paste a Croissant URL.

- [ ] **Step 3: Run full build and test suite**

Run: `npm run build && npm test`
Expected: SUCCESS

- [ ] **Step 4: Commit**

```bash
git add src/features/home/hooks/useDatasetImport.ts src/features/home/pages/HomePage.tsx
git commit -m "feat: integrate croissant import into dataset import flow and home page"
```

---

### Task 4: Final verification and QA

**Files:**
- Test suite check.

- [ ] **Step 1: Run build check**

Run: `npm run build`
Expected: Clean build without TypeScript errors.

- [ ] **Step 2: Commit final status**

```bash
git add .
git commit -m "chore: complete croissant import feature implementation"
```
