import { describe, expect, it } from 'vitest'
import type { Dataset } from '@/domain/dataset.types'
import { normalizeSheet } from '@/services/data-normalizer.service'
import { profileColumns, withColumnType } from '@/services/data-profiler.service'
import {
  applyPrepFixes,
  autoClean,
  createDuplicateResolution,
  createMissingFillApplication,
  detectProblems,
  recommendedFix,
} from '@/services/data-prep.service'

function makeDataset(rawRows: unknown[][]): Dataset {
  const { headers, rows, warnings } = normalizeSheet(rawRows)
  const columns = profileColumns(headers, rows)
  return {
    id: 'ds_prep_test',
    name: 'Data uji',
    sourceFileName: 'uji.xlsx',
    sourceFileType: 'xlsx',
    createdAt: '2026-11-16T00:00:00.000Z',
    updatedAt: '2026-11-16T00:00:00.000Z',
    rowCount: rows.length,
    columns,
    rows,
    warnings,
  }
}

function applyRecommended(dataset: Dataset, problemId: string): Dataset {
  const problem = detectProblems(dataset).find((item) => item.id === problemId)
  if (!problem) throw new Error(`Problem not found: ${problemId}`)
  const fix = recommendedFix(problem)
  if (!fix) throw new Error(`No fix for: ${problemId}`)
  return applyPrepFixes(dataset, [{ problem, fix }])
}

describe('data prep detection', () => {
  it('finds nothing on clean data', () => {
    const dataset = makeDataset([
      ['Produk', 'Terjual'],
      ['Kopi', 10],
      ['Teh', 7],
    ])
    expect(detectProblems(dataset)).toEqual([])
  })

  it('sorts problems by priority so the worst column comes first', () => {
    const dataset = makeDataset([
      ['Kota', 'Terjual', 'Catatan'],
      [' Jakarta ', 10, null],
      ['Bandung', 'oops', 'x'],
      ['Medan', 30, 'y'],
      ['Solo', 40, 'z'],
    ])
    const problems = detectProblems(dataset)
    expect(problems[0].code).toBe('type-mismatch')
    expect(problems[0].columnId).toBe('col_1')
    const codes = problems.map((problem) => problem.priority)
    expect([...codes].sort((a, b) => b - a)).toEqual(codes)
  })
})

describe('whitespace fix', () => {
  it('trims and collapses spaces without touching other columns', () => {
    const dataset = makeDataset([
      ['Kota', 'Terjual'],
      ['  Jakarta   Selatan ', 10],
      ['Bandung', 20],
    ])
    const problem = detectProblems(dataset).find((item) => item.code === 'whitespace')
    expect(problem?.affectedCount).toBe(1)

    const cleaned = applyRecommended(dataset, 'whitespace:col_0')
    expect(cleaned.rows[0].col_0).toBe('Jakarta Selatan')
    expect(cleaned.rows[0].col_1).toBe(10)
    expect(detectProblems(cleaned).some((item) => item.code === 'whitespace')).toBe(false)
  })
})

describe('label consistency fix', () => {
  it('canonicalizes to the most frequent trimmed spelling', () => {
    const dataset = makeDataset([
      ['Kota'],
      ['Jakarta'],
      ['Jakarta'],
      ['jakarta'],
      ['Bandung'],
    ])
    const problem = detectProblems(dataset).find(
      (item) => item.code === 'label-inconsistency',
    )
    expect(problem?.affectedCount).toBe(1)

    const cleaned = applyRecommended(dataset, 'label-inconsistency:col_0')
    expect(cleaned.rows.map((row) => row.col_0)).toEqual([
      'Jakarta',
      'Jakarta',
      'Jakarta',
      'Bandung',
    ])
    expect(
      detectProblems(cleaned).some((item) => item.code === 'label-inconsistency'),
    ).toBe(false)
  })

  it('does not re-introduce whitespace when combined with the trim fix', () => {
    const dataset = makeDataset([
      ['Kota'],
      [' Jakarta '],
      ['jakarta'],
      ['Bandung'],
    ])
    const applications = detectProblems(dataset)
      .filter((problem) => problem.fixes.some((fix) => fix.recommended))
      .map((problem) => ({ problem, fix: recommendedFix(problem)! }))
    const cleaned = applyPrepFixes(dataset, applications)
    expect(cleaned.rows.map((row) => row.col_0)).toEqual(['Jakarta', 'Jakarta', 'Bandung'])
  })
})

describe('duplicate row fix', () => {
  it('removes exact copies and keeps the first occurrence', () => {
    const dataset = makeDataset([
      ['Produk', 'Terjual'],
      ['Kopi', 10],
      ['Teh', 7],
      ['Kopi', 10],
    ])
    const problem = detectProblems(dataset).find((item) => item.code === 'duplicate-rows')
    expect(problem?.affectedCount).toBe(1)

    const duplicateFix = problem?.fixes.find((fix) => fix.id === 'dedupe:all')
    expect(duplicateFix?.recommended).toBe(false)
    expect(duplicateFix?.confirmation?.variant).toBe('destructive')
    const cleaned = applyPrepFixes(dataset, [{ problem: problem!, fix: duplicateFix! }])
    expect(cleaned.rowCount).toBe(2)
    expect(cleaned.rows).toHaveLength(2)
    expect(cleaned.rows[0]).toEqual({ col_0: 'Kopi', col_1: 10 })
    expect(cleaned.prepAudit?.[0].actionLabel).toContain('salinan identik')
  })
})

describe('type fixes', () => {
  it('suggests a type for undecided columns and keeps flagged values', () => {
    const dataset = makeDataset([
      ['Terjual'],
      ['1'],
      ['2'],
      ['tiga'],
    ])
    expect(dataset.columns[0].type).toBe('unknown')

    const cleaned = applyRecommended(dataset, 'unknown-type:col_0')
    expect(cleaned.columns[0].type).toBe('number')
    expect(cleaned.columns[0].typeMismatchCount).toBe(1)
    expect(cleaned.rows[2].col_0).toBe('tiga')
  })

  it('recommends retyping when values do not match the column type', () => {
    const dataset = makeDataset([
      ['Terjual'],
      ['10'],
      ['20'],
      ['30'],
      ['abc'],
    ])
    expect(dataset.columns[0].type).toBe('number')
    const problem = detectProblems(dataset).find((item) => item.code === 'type-mismatch')
    expect(recommendedFix(problem!)?.columnType).toBe('text')

    const cleaned = applyRecommended(dataset, 'type-mismatch:col_0')
    expect(cleaned.columns[0].type).toBe('text')
    expect(cleaned.columns[0].typeMismatchCount).toBe(0)
    expect(cleaned.rows[3].col_0).toBe('abc')
  })

  it('can blank out mismatched values manually without deleting rows', () => {
    const dataset = makeDataset([
      ['Terjual'],
      ['10'],
      ['20'],
      ['30'],
      ['abc'],
    ])
    const problem = detectProblems(dataset).find((item) => item.code === 'type-mismatch')!
    const nullify = problem.fixes.find((fix) => fix.id === 'nullify:col_0')!
    expect(nullify.recommended).toBe(false)

    const cleaned = applyPrepFixes(dataset, [{ problem, fix: nullify }])
    expect(cleaned.rowCount).toBe(4)
    expect(cleaned.rows[3].col_0).toBeNull()
    expect(cleaned.columns[0].type).toBe('number')
    expect(cleaned.columns[0].nullCount).toBe(1)
    expect(cleaned.columns[0].typeMismatchCount).toBe(0)
  })

  it('preserves a type the user already chose when other fixes run', () => {
    const base = makeDataset([
      ['Kode', 'Kota'],
      ['00123', ' Jakarta '],
      ['00456', 'Bandung'],
    ])
    const userTyped: Dataset = {
      ...base,
      columns: base.columns.map((column) =>
        column.id === 'col_0' ? withColumnType(column, base.rows, 'text') : column,
      ),
    }
    const cleaned = applyRecommended(userTyped, 'whitespace:col_1')
    expect(cleaned.columns[0].type).toBe('text')
  })
})

describe('nulls and auto clean', () => {
  it('never imputes or drops blank rows automatically', () => {
    const dataset = makeDataset([
      ['Kota', 'Terjual'],
      [null, 10],
      ['Bandung', 20],
    ])
    const nullProblem = detectProblems(dataset).find((item) => item.code === 'nulls')
    expect(nullProblem?.fixes.every((fix) => !fix.recommended)).toBe(true)
    expect(nullProblem?.fixes.some((fix) => fix.id === 'flag-missing:col_0')).toBe(true)
    expect(nullProblem?.fixes.some((fix) => fix.id === 'drop-nulls:col_0')).toBe(true)

    const result = autoClean(dataset)
    expect(result.appliedCount).toBe(0)
    expect(result.dataset.rowCount).toBe(2)
    expect(result.dataset.rows[0].col_0).toBeNull()
  })

  it('applies all recommended fixes together and leaves manual ones alone', () => {
    const dataset = makeDataset([
      ['Kota', 'Terjual'],
      [' Jakarta ', 1],
      ['jakarta', 1],
      ['Bandung', 2],
      ['Bandung', 2],
      [null, 3],
    ])
    const result = autoClean(dataset)
    expect(result.appliedCount).toBe(2)
    expect(result.dataset.rowCount).toBe(5)
    expect(result.dataset.rows).toEqual([
      { col_0: 'Jakarta', col_1: 1 },
      { col_0: 'Jakarta', col_1: 1 },
      { col_0: 'Bandung', col_1: 2 },
      { col_0: 'Bandung', col_1: 2 },
      { col_0: null, col_1: 3 },
    ])
    const remaining = detectProblems(result.dataset)
    expect(remaining.some((problem) => problem.code === 'nulls')).toBe(true)
    expect(remaining.some((problem) => problem.code === 'duplicate-rows')).toBe(true)
  })

  it('returns the same dataset when there is nothing to apply', () => {
    const dataset = makeDataset([
      ['Produk'],
      ['Kopi'],
    ])
    expect(applyPrepFixes(dataset, [])).toBe(dataset)
  })
})

describe('professional missing-value handling', () => {
  it('offers median imputation only for numeric columns with enough observed values', () => {
    const dataset = makeDataset([
      ['Nilai', 'ID'],
      [10, 'A'],
      [null, 'B'],
      [100, 'C'],
      [20, 'D'],
    ])
    const problem = detectProblems(dataset).find((item) => item.id === 'nulls:col_0')!
    const fix = problem.fixes.find((item) => item.id === 'impute-median:col_0')!
    expect(fix.recommended).toBe(false)
    expect(fix.confirmation).toBeDefined()

    const updated = applyPrepFixes(dataset, [{ problem, fix }])
    expect(updated.rows.map((row) => row.col_0)).toEqual([10, 20, 100, 20])
    expect(updated.columns[0].nullCount).toBe(0)
    expect(updated.prepAudit).toHaveLength(1)
  })

  it('adds a missingness flag without overwriting the original blank', () => {
    const dataset = makeDataset([
      ['Kategori', 'ID'],
      ['A', 'A'],
      [null, 'B'],
      ['B', 'C'],
    ])
    const problem = detectProblems(dataset).find((item) => item.id === 'nulls:col_0')!
    const fix = problem.fixes.find((item) => item.id === 'flag-missing:col_0')!
    const updated = applyPrepFixes(dataset, [{ problem, fix }])
    const indicator = updated.columns.find((column) => column.id === 'missing_col_0')

    expect(indicator?.type).toBe('boolean')
    expect(updated.rows.map((row) => row.missing_col_0)).toEqual([false, true, false])
    expect(updated.rows[1].col_0).toBeNull()
  })

  it('uses an explicit unknown category rather than guessing the mode', () => {
    const dataset = makeDataset([
      ['Kota', 'ID'],
      ['Jakarta', 'A'],
      [null, 'B'],
      ['Jakarta', 'C'],
      ['Bandung', 'D'],
    ])
    const problem = detectProblems(dataset).find((item) => item.id === 'nulls:col_0')!
    const fix = problem.fixes.find((item) => item.id === 'impute-unknown:col_0')!
    const updated = applyPrepFixes(dataset, [{ problem, fix }])
    expect(updated.rows[1].col_0).toBe('Tidak diketahui')
  })

  it('does not offer statistical imputation when a whole column is empty', () => {
    const dataset = makeDataset([
      ['Nilai', 'ID'],
      [null, 'A'],
      [null, 'B'],
      [null, 'C'],
    ])
    const problem = detectProblems(dataset).find((item) => item.id === 'nulls:col_0')!
    expect(problem.fixes.some((fix) => fix.id.startsWith('impute-'))).toBe(false)
    expect(problem.description).toContain('Seluruh kolom kosong')
  })

  it('requires confirmation before deleting incomplete rows', () => {
    const dataset = makeDataset([
      ['Nama', 'Nilai'],
      ['A', 10],
      [null, 20],
      ['C', 30],
    ])
    const problem = detectProblems(dataset).find((item) => item.id === 'nulls:col_0')!
    const fix = problem.fixes.find((item) => item.id === 'drop-nulls:col_0')!
    expect(fix.recommended).toBe(false)
    expect(fix.confirmation?.variant).toBe('destructive')
  })
})

describe('strict opt-in missing-value fills', () => {
  it('parses manual numeric fills with decimal syntax without spreadsheet scaling', () => {
    const dataset = makeDataset([
      ['Revenue', 'ID'],
      [10, 'A'],
      [null, 'B'],
      [20, 'C'],
      [30, 'D'],
    ])
    const columnId = dataset.columns.find((column) => column.displayName === 'Revenue')!.id
    const application = createMissingFillApplication(dataset, columnId, 'custom', '0.125')
    expect(application?.fix.preview?.[0].after).toContain('0,125')
    const updated = applyPrepFixes(dataset, [application!])
    expect(updated.rows.find((row) => row.col_1 === 'B')?.[columnId]).toBe(0.125)
  })

  it('rejects text-only unknown fill for numeric columns', () => {
    const dataset = makeDataset([
      ['Revenue'],
      [10],
      [null],
      [20],
      [30],
    ])
    const columnId = dataset.columns[0].id
    expect(createMissingFillApplication(dataset, columnId, 'unknown')).toBeNull()
  })

  it('keeps median and mean imputations finite for very large valid numbers', () => {
    const source = makeDataset([
      ['Revenue', 'ID'],
      [1e308, 'A'],
      [null, 'B'],
      [1e308, 'C'],
      [1e308, 'D'],
    ])
    const columnId = source.columns[0].id
    const dataset: Dataset = {
      ...source,
      columns: source.columns.map((column) => ({
        ...column,
        type: 'number',
        nullCount: 1,
        typeMismatchCount: 0,
      })),
    }
    const knownProblem = {
      id: 'nulls:col_0',
      code: 'nulls' as const,
      columnId,
      title: 'Revenue kosong',
      description: 'Satu nilai kosong.',
      affectedCount: 1,
      priority: 1,
      fixes: [],
    }
    const medianApplication = createMissingFillApplication(dataset, columnId, 'median', '', knownProblem)
    const meanApplication = createMissingFillApplication(dataset, columnId, 'mean', '', knownProblem)
    expect(medianApplication?.fix.preview?.[0].after).toBeTruthy()
    expect(meanApplication?.fix.preview?.[0].after).toBeTruthy()
    const medianResult = applyPrepFixes(dataset, [medianApplication!])
    const meanResult = applyPrepFixes(dataset, [meanApplication!])
    expect(medianResult.rows[1][columnId]).toBe(1e308)
    expect(meanResult.rows[1][columnId]).toBe(1e308)
    expect(Number.isFinite(meanResult.rows[1][columnId] as number)).toBe(true)
  })

  it('previews the chosen median and fills only selected blanks', () => {
    const dataset = makeDataset([
      ['Revenue', 'ID'],
      [10, 'A'],
      [null, 'B'],
      [100, 'C'],
      [20, 'D'],
    ])
    const columnId = dataset.columns.find((column) => column.displayName === 'Revenue')!.id
    const application = createMissingFillApplication(dataset, columnId, 'median')
    expect(application?.fix.recommended).toBe(false)
    expect(application?.fix.label).toContain('20')
    expect(application?.fix.preview?.[0].after).toBe('20')

    const updated = applyPrepFixes(dataset, [application!])
    const filled = updated.columns.find((column) => column.id === columnId)!
    expect(filled.nullCount).toBe(0)
    expect(updated.rows.find((row) => row.col_1 === 'B')?.[columnId]).toBe(20)
    expect(updated.prepAudit?.at(-1)?.actionLabel).toContain('20')
  })

  it('rejects invalid custom numeric values instead of coercing them', () => {
    const dataset = makeDataset([
      ['Revenue', 'ID'],
      [10, 'A'],
      [null, 'B'],
      [20, 'C'],
      [30, 'D'],
    ])
    const columnId = dataset.columns.find((column) => column.displayName === 'Revenue')!.id
    expect(createMissingFillApplication(dataset, columnId, 'custom', 'not-a-number')).toBeNull()
  })

  it('requires an explicit business value for missing dates and preserves the local date', () => {
    const dataset = makeDataset([
      ['Tanggal', 'ID'],
      ['2024-01-01', 'A'],
      [null, 'B'],
      ['2024-01-03', 'C'],
    ])
    const columnId = dataset.columns.find((column) => column.displayName === 'Tanggal')!.id
    const app = createMissingFillApplication(dataset, columnId, 'custom', '2024-01-31')
    expect(app).not.toBeNull()
    const updated = applyPrepFixes(dataset, [app!])
    expect(updated.rows.find((row) => row.col_1 === 'B')?.[columnId]).toBe('2024-01-31')
  })
})

describe('configured duplicate handling', () => {
  it('marks duplicates by selected business keys without dropping conflicting rows', () => {
    const dataset = makeDataset([
      ['Transaction ID', 'Produk', 'Qty'],
      ['TX-1', 'Kopi', 1],
      ['TX-1', 'Teh', 2],
      ['TX-2', 'Susu', 1],
    ])
    const keyId = dataset.columns.find((column) => column.displayName === 'Transaction ID')!.id
    const resolution = createDuplicateResolution(dataset, [keyId], 'mark')
    expect(resolution?.duplicateCount).toBe(1)
    expect(resolution?.markedCount).toBe(2)
    expect(resolution?.problem.affectedCount).toBe(2)
    expect(resolution?.fix.confirmation?.message).toContain('2 record')
    expect(resolution?.fix.confirmation?.message).toContain('termasuk record pertama')
    expect(resolution?.fix.confirmation?.message).toContain('1 di antaranya merupakan record tambahan')
    expect(resolution?.conflictingGroups).toBe(1)
    const updated = applyPrepFixes(dataset, [{ problem: resolution!.problem, fix: resolution!.fix }])
    const flag = updated.columns.find((column) => column.displayName === 'Duplikat?')
    expect(flag?.type).toBe('boolean')
    expect(updated.rowCount).toBe(3)
    expect(updated.rows.map((row) => row[flag!.id])).toEqual([true, true, false])
  })

  it('deletes only additional records after an explicit keep-first choice', () => {
    const dataset = makeDataset([
      ['Code', 'Name'],
      ['A', 'Alpha'],
      ['A', 'Alpha'],
      ['B', 'Beta'],
    ])
    const keyIds = dataset.columns.map((column) => column.id)
    const resolution = createDuplicateResolution(dataset, keyIds, 'keep-first')
    expect(resolution?.fix.confirmation?.variant).toBe('destructive')
    const updated = applyPrepFixes(dataset, [{ problem: resolution!.problem, fix: resolution!.fix }])
    expect(updated.rowCount).toBe(2)
    expect(updated.rows[0]).toEqual({ col_0: 'A', col_1: 'Alpha' })
  })

  it('recomputes duplicate groups after earlier batch rules remove rows', () => {
    const dataset = makeDataset([
      ['Code', 'Required'],
      ['X', null],
      ['A', 'ok'],
      ['A', 'ok'],
      ['B', 'ok'],
    ])
    const requiredId = dataset.columns.find((column) => column.displayName === 'Required')!.id
    const codeId = dataset.columns.find((column) => column.displayName === 'Code')!.id
    const nullProblem = detectProblems(dataset).find((problem) => problem.code === 'nulls' && problem.columnId === requiredId)!
    const dropFix = nullProblem.fixes.find((fix) => fix.id.startsWith('drop-nulls:'))!
    const resolution = createDuplicateResolution(dataset, [codeId], 'keep-first')!
    const updated = applyPrepFixes(dataset, [
      { problem: nullProblem, fix: dropFix },
      { problem: resolution.problem, fix: resolution.fix },
    ])
    expect(updated.rows.map((row) => row[codeId])).toEqual(['A', 'B'])
  })

  it('reports every marked row as affected, not only the extra duplicate rows', () => {
    const dataset = makeDataset([
      ['Transaction ID', 'Product'],
      ['TX-1', 'Coffee'],
      ['TX-1', 'Tea'],
      ['TX-2', 'Milk'],
    ])
    const keyId = dataset.columns.find((column) => column.displayName === 'Transaction ID')!.id
    const resolution = createDuplicateResolution(dataset, [keyId], 'mark')!
    expect(resolution.duplicateCount).toBe(1)
    expect(resolution.markedCount).toBe(2)
    expect(resolution.problem.affectedCount).toBe(2)
  })
  it('does not collapse records with missing business keys', () => {
    const dataset = makeDataset([
      ['Transaction ID', 'Produk'],
      [null, 'Kopi'],
      [null, 'Teh'],
    ])
    const keyId = dataset.columns.find((column) => column.displayName === 'Transaction ID')!.id
    expect(createDuplicateResolution(dataset, [keyId], 'mark')).toBeNull()
  })
})

describe('professional duplicate handling', () => {
  it('does not auto-delete exact duplicate rows', () => {
    const dataset = makeDataset([
      ['Produk', 'Terjual'],
      ['Kopi', 10],
      ['Kopi', 10],
    ])
    const result = autoClean(dataset)
    expect(result.appliedCount).toBe(0)
    expect(result.dataset.rowCount).toBe(2)
    expect(detectProblems(result.dataset).some((problem) => problem.code === 'duplicate-rows')).toBe(true)
  })

  it('flags repeated transaction identifiers without deleting any records', () => {
    const dataset = makeDataset([
      ['Transaction ID', 'Produk', 'Qty'],
      ['TX-1', 'Kopi', 1],
      ['TX-1', 'Teh', 2],
      ['TX-2', 'Susu', 1],
    ])
    const issue = detectProblems(dataset).find((problem) => problem.code === 'duplicate-identifiers')
    expect(issue?.affectedCount).toBe(1)
    expect(issue?.fixes).toHaveLength(0)
    expect(autoClean(dataset).dataset.rowCount).toBe(3)
  })

  it('avoids false exact matches when values contain key delimiters', () => {
    const dataset = makeDataset([
      ['Kiri', 'Kanan'],
      ['a|b', 'c'],
      ['a', 'b|c'],
    ])
    expect(detectProblems(dataset).some((problem) => problem.code === 'duplicate-rows')).toBe(false)
  })
})
