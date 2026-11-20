import { describe, expect, it } from 'vitest'
import type { Dataset } from '@/domain/dataset.types'
import { normalizeSheet } from '@/services/data-normalizer.service'
import { profileColumns, withColumnType } from '@/services/data-profiler.service'
import {
  applyPrepFixes,
  autoClean,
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

    const cleaned = applyRecommended(dataset, 'duplicate-rows:all')
    expect(cleaned.rowCount).toBe(2)
    expect(cleaned.rows).toHaveLength(2)
    expect(cleaned.rows[0]).toEqual({ col_0: 'Kopi', col_1: 10 })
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
  it('never drops blank rows automatically', () => {
    const dataset = makeDataset([
      ['Kota', 'Terjual'],
      [null, 10],
      ['Bandung', 20],
    ])
    const nullProblem = detectProblems(dataset).find((item) => item.code === 'nulls')
    expect(nullProblem?.fixes.every((fix) => !fix.recommended)).toBe(true)

    const result = autoClean(dataset)
    expect(result.appliedCount).toBe(0)
    expect(result.dataset.rowCount).toBe(2)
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
    expect(result.appliedCount).toBe(3)
    expect(result.dataset.rowCount).toBe(3)
    expect(result.dataset.rows).toEqual([
      { col_0: 'Jakarta', col_1: 1 },
      { col_0: 'Bandung', col_1: 2 },
      { col_0: null, col_1: 3 },
    ])
    const remaining = detectProblems(result.dataset)
    expect(remaining.map((problem) => problem.code)).toEqual(['nulls'])
  })

  it('returns the same dataset when there is nothing to apply', () => {
    const dataset = makeDataset([
      ['Produk'],
      ['Kopi'],
    ])
    expect(applyPrepFixes(dataset, [])).toBe(dataset)
  })
})