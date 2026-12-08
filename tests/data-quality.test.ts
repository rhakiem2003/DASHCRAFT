import { describe, expect, it } from 'vitest'
import { matchesType, toDate, toDateOnlyString, toLocalDateTimeString, toNumber } from '@/lib/value-utils'
import { formatCellValue, formatDateForGroup, formatDateValue } from '@/lib/formatters'
import { inferColumnType } from '@/services/data-profiler.service'

describe('Indonesian spreadsheet value parsing', () => {
  it.each([
    ['1.234', 1234],
    ['1.234.567', 1234567],
    ['1.234,56', 1234.56],
    ['12.345,6', 12345.6],
    ['Rp 1.500.000', 1500000],
    ['IDR 1.500.000,75', 1500000.75],
    ['(Rp 1.250,50)', -1250.5],
    ['1,234.56', 1234.56],
    ['1,234,567.89', 1234567.89],
    ['  -250,75  ', -250.75],
  ])('parses %s as %s', (input, expected) => {
    expect(toNumber(input)).toBe(expected)
  })

  it.each(['', 'Rp', '1.23.4', '12,34,56', '1.234,56abc', 'NaN'])(
    'rejects invalid numeric input %s',
    (input) => {
      expect(toNumber(input)).toBeNull()
    },
  )

  it.each([
    ['16/11/2026', 2026, 10, 16],
    ['16-11-2026', 2026, 10, 16],
    ['2026-11-16', 2026, 10, 16],
    ['16 Nov 2026', 2026, 10, 16],
    ['16 November 2026', 2026, 10, 16],
    ['Nov 16, 2026', 2026, 10, 16],
  ])('parses %s as a valid date', (input, year, month, day) => {
    const result = toDate(input)
    expect(result).not.toBeNull()
    expect(result?.getFullYear()).toBe(year)
    expect(result?.getMonth()).toBe(month)
    expect(result?.getDate()).toBe(day)
  })

  it.each(['31/02/2026', '2026-02-30', 'not a date', '32/13/2026'])(
    'rejects invalid date %s',
    (input) => {
      expect(toDate(input)).toBeNull()
    },
  )

  it.each([
    ['2026-11-16', '2026-11-16'],
    ['16/11/2026', '2026-11-16'],
    ['16 November 2026', '2026-11-16'],
    ['Nov 16, 2026', '2026-11-16'],
  ])('normalizes date-only value %s without a timezone shift', (input, expected) => {
    expect(toDateOnlyString(input)).toBe(expected)
  })

  it('does not classify timestamps as date-only values', () => {
    expect(toDateOnlyString('2026-11-16T00:30:00+14:00')).toBeNull()
  })

  it('serializes local Date values without adding a timezone offset', () => {
    expect(toLocalDateTimeString(new Date(2026, 10, 16))).toBe('2026-11-16')
    expect(toLocalDateTimeString(new Date(2026, 10, 16, 8, 30))).toBe('2026-11-16T08:30:00.000')
  })

  it('formats local calendar components independently of the formatter timezone', () => {
    const localMidnight = new Date(2026, 11, 1)
    expect(formatDateForGroup(localMidnight, 'month')).toBe('Des 2026')
    expect(formatDateValue(localMidnight)).toBe('01/12/2026')
  })

  it('uses the same parsing rules for column mismatch checks', () => {
    expect(matchesType('Rp 10.000,50', 'number')).toBe(true)
    expect(matchesType('16/11/2026', 'date')).toBe(true)
    expect(matchesType('not a date', 'date')).toBe(false)
  })
})

describe('leading-zero codes are identifiers, not measures', () => {
  it.each(['00123', '00456', '007', '00', '-00123', '+007'])(
    'infers %s as text',
    (input) => {
      expect(inferColumnType([input]).type).toBe('text')
    },
  )

  it.each(['0', '0.25', '0,25', '-0.5', '1234', '1.234', 'Rp 1.500.000'])(
    'still infers %s as a number',
    (input) => {
      expect(inferColumnType([input]).type).toBe('number')
    },
  )

  it('keeps the code readable in the preview', () => {
    expect(formatCellValue('00123', 'text')).toBe('00123')
  })

  it('still parses a leading-zero code when the user asks for a number', () => {
    expect(toNumber('00123')).toBe(123)
  })
})
