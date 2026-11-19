import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import officeCrypto from 'officecrypto-tool'
import {
  decryptOfficeFile,
  hasOoxmlEncryption,
  isCfbFile,
  OfficeCryptoError,
} from '@/services/office-crypto.service'
import { parseWorkbook } from '@/services/file-import.service'

const PASSWORD = 'Rahasia#2026'

function sampleWorkbookBuffer(): Buffer {
  const sheet = XLSX.utils.aoa_to_sheet([
    ['Produk', 'Terjual', 'Kota'],
    ['Kopi Susu', 120, 'Jakarta'],
    ['Teh Melati', 85, 'Bandung'],
    ['Cokelat Panas', 42, 'Surabaya'],
  ])
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, sheet, 'Penjualan')
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer
}

function toArrayBuffer(buffer: Buffer): ArrayBuffer {
  return Uint8Array.from(buffer).buffer
}

function recoveredRows(decrypted: Uint8Array): unknown[][] {
  const workbook = XLSX.read(decrypted, { type: 'array' })
  const sheet = workbook.Sheets[workbook.SheetNames[0]!]!
  return XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: null })
}

const EXPECTED_ROWS = [
  ['Produk', 'Terjual', 'Kota'],
  ['Kopi Susu', 120, 'Jakarta'],
  ['Teh Melati', 85, 'Bandung'],
  ['Cokelat Panas', 42, 'Surabaya'],
]

describe('office-crypto.service (browser-native OOXML decryption)', () => {
  it('detects encrypted CFB containers', async () => {
    const plain = sampleWorkbookBuffer()
    const encrypted = officeCrypto.encrypt(plain, { password: PASSWORD })
    expect(isCfbFile(toArrayBuffer(plain))).toBe(false)
    expect(isCfbFile(toArrayBuffer(encrypted))).toBe(true)
    expect(await hasOoxmlEncryption(toArrayBuffer(encrypted))).toBe(true)
    expect(await hasOoxmlEncryption(toArrayBuffer(plain))).toBe(false)
  })

  it('decrypts ECMA-376 Agile files and recovers the exact package', async () => {
    const plain = sampleWorkbookBuffer()
    const encrypted = officeCrypto.encrypt(plain, { password: PASSWORD })
    const decrypted = await decryptOfficeFile(toArrayBuffer(encrypted), PASSWORD)
    expect(Array.from(decrypted)).toEqual(Array.from(plain))
    expect(recoveredRows(decrypted)).toEqual(EXPECTED_ROWS)
  }, 120_000)

  it('rejects a wrong password on Agile files', async () => {
    const encrypted = officeCrypto.encrypt(sampleWorkbookBuffer(), { password: PASSWORD })
    await expect(decryptOfficeFile(toArrayBuffer(encrypted), 'salah-total')).rejects.toMatchObject({
      name: 'OfficeCryptoError',
      code: 'wrong-password',
    })
  }, 120_000)

  it('decrypts ECMA-376 Standard (AES-ECB) files', async () => {
    const plain = sampleWorkbookBuffer()
    const encrypted = officeCrypto.encrypt(plain, { password: PASSWORD, type: 'standard' })
    const decrypted = await decryptOfficeFile(toArrayBuffer(encrypted), PASSWORD)
    expect(Array.from(decrypted)).toEqual(Array.from(plain))
    expect(recoveredRows(decrypted)).toEqual(EXPECTED_ROWS)
  }, 120_000)

  it('rejects a wrong password on Standard files', async () => {
    const encrypted = officeCrypto.encrypt(sampleWorkbookBuffer(), { password: PASSWORD, type: 'standard' })
    await expect(decryptOfficeFile(toArrayBuffer(encrypted), 'salah-total')).rejects.toBeInstanceOf(OfficeCryptoError)
  }, 120_000)
})

describe('parseWorkbook password integration', () => {
  it('asks for a password when an encrypted XLSX is opened without one', async () => {
    const encrypted = officeCrypto.encrypt(sampleWorkbookBuffer(), { password: PASSWORD })
    const file = new File([Uint8Array.from(encrypted)], 'penjualan.xlsx')
    await expect(parseWorkbook(file)).rejects.toMatchObject({ name: 'ImportError', code: 'password-required' })
  }, 120_000)

  it('parses an encrypted XLSX when the correct password is supplied', async () => {
    const encrypted = officeCrypto.encrypt(sampleWorkbookBuffer(), { password: PASSWORD })
    const file = new File([Uint8Array.from(encrypted)], 'penjualan.xlsx')
    const workbook = await parseWorkbook(file, PASSWORD)
    const rows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[workbook.SheetNames[0]!]!, { header: 1, defval: null })
    expect(rows).toEqual(EXPECTED_ROWS)
  }, 120_000)

  it('reports a wrong password through ImportError', async () => {
    const encrypted = officeCrypto.encrypt(sampleWorkbookBuffer(), { password: PASSWORD })
    const file = new File([Uint8Array.from(encrypted)], 'penjualan.xlsx')
    await expect(parseWorkbook(file, 'salah-total')).rejects.toMatchObject({ name: 'ImportError', code: 'wrong-password' })
  }, 120_000)

  it('still parses plain workbooks unchanged', async () => {
    const file = new File([Uint8Array.from(sampleWorkbookBuffer())], 'penjualan.xlsx')
    const workbook = await parseWorkbook(file)
    expect(workbook.SheetNames).toEqual(['Penjualan'])
  })
})