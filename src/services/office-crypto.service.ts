/**
 * Decrypts password-protected Office files (ECMA-376 Agile & Standard) fully
 * in the browser using WebCrypto. The OOXML container is parsed with the CFB
 * reader bundled in SheetJS; no Node polyfills are required.
 */

export type OfficeCryptoErrorCode = 'wrong-password' | 'unsupported-encryption'

export class OfficeCryptoError extends Error {
  readonly code: OfficeCryptoErrorCode

  constructor(code: OfficeCryptoErrorCode, message: string) {
    super(message)
    this.name = 'OfficeCryptoError'
    this.code = code
  }
}

const CFB_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]
const CHUNK_SIZE = 4096

const AGILE_BLOCK_KEY = Uint8Array.from([0x14, 0x6e, 0x0b, 0xe7, 0xab, 0xac, 0xd0, 0xd6])
const VERIFIER_INPUT_BLOCK = Uint8Array.from([0xfe, 0xa7, 0xd2, 0x76, 0x3b, 0x4b, 0x9e, 0x79])
const VERIFIER_VALUE_BLOCK = Uint8Array.from([0xd7, 0xaa, 0x0f, 0x6d, 0x30, 0x61, 0x34, 0x4e])

export function isCfbFile(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 8) return false
  const head = new Uint8Array(buffer, 0, 8)
  return CFB_MAGIC.every((byte, index) => head[index] === byte)
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const output = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    output.set(part, offset)
    offset += part.length
  }
  return output
}

function uint32le(value: number): Uint8Array {
  const bytes = new Uint8Array(4)
  new DataView(bytes.buffer).setUint32(0, value, true)
  return bytes
}

function utf16le(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length * 2)
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index)
    bytes[index * 2] = code & 0xff
    bytes[index * 2 + 1] = code >> 8
  }
  return bytes
}

function base64Bytes(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

async function digest(algorithm: string, ...parts: Uint8Array[]): Promise<Uint8Array> {
  const hash = await crypto.subtle.digest(algorithm, concat(...parts) as BufferSource)
  return new Uint8Array(hash)
}

function fitBytes(source: Uint8Array, length: number, pad = 0x36): Uint8Array {
  if (source.length === length) return source
  if (source.length > length) return source.slice(0, length)
  const output = new Uint8Array(length).fill(pad)
  output.set(source)
  return output
}

async function importAesKey(raw: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', raw as BufferSource, { name: 'AES-CBC' }, false, ['encrypt', 'decrypt'])
}

/**
 * WebCrypto's AES-CBC always validates PKCS#7 padding. Appending one crafted
 * block whose decrypted value is a full padding block lets us recover the raw
 * (unpadded) plaintext, matching the autoPadding=false behavior of OOXML.
 */
async function rawAesDecrypt(key: CryptoKey, iv: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const lastBlock = data.slice(data.length - 16)
  const padding = new Uint8Array(16).fill(16)
  const craftedIv = lastBlock.map((byte, index) => byte ^ padding[index]!)
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-CBC', iv: craftedIv as BufferSource }, key, new Uint8Array(16))
  const extraBlock = new Uint8Array(encrypted).slice(0, 16)
  const decrypted = await crypto.subtle.decrypt({ name: 'AES-CBC', iv: iv as BufferSource }, key, concat(data, extraBlock) as BufferSource)
  return new Uint8Array(decrypted).slice(0, data.length)
}

/**
 * AES-ECB via a single CBC pass: CBC with IV=0 yields D(C_i) XOR C_{i-1}, so
 * XOR-ing each block back with the previous ciphertext block recovers D(C_i).
 */
async function rawAesEcbDecrypt(key: CryptoKey, data: Uint8Array): Promise<Uint8Array> {
  const cbcPlain = await rawAesDecrypt(key, new Uint8Array(16), data)
  const output = new Uint8Array(cbcPlain)
  for (let offset = 16; offset < output.length; offset += 16) {
    for (let byte = 0; byte < 16; byte += 1) {
      output[offset + byte] ^= data[offset - 16 + byte]!
    }
  }
  return output
}

function aesAlgorithmName(cipherAlgorithm: string, keyBytes: number): string {
  if (cipherAlgorithm.toUpperCase() !== 'AES') {
    throw new OfficeCryptoError('unsupported-encryption', 'Algoritma enkripsi file ini tidak didukung. Hanya AES yang dapat dibuka di browser.')
  }
  if (![16, 24, 32].includes(keyBytes)) {
    throw new OfficeCryptoError('unsupported-encryption', 'Panjang kunci enkripsi file ini tidak didukung.')
  }
  return 'AES-CBC'
}

async function decryptPackageChunks(
  decryptChunk: (data: Uint8Array, index: number) => Promise<Uint8Array>,
  encryptedPackage: Uint8Array,
): Promise<Uint8Array> {
  const declaredLength = new DataView(encryptedPackage.buffer, encryptedPackage.byteOffset).getUint32(0, true)
  const payload = encryptedPackage.slice(8)
  const chunks: Uint8Array[] = []
  for (let start = 0, index = 0; start < payload.length; start += CHUNK_SIZE, index += 1) {
    const chunk = payload.slice(start, Math.min(start + CHUNK_SIZE, payload.length))
    const remainder = chunk.length % 16
    const padded = remainder === 0 ? chunk : concat(chunk, new Uint8Array(16 - remainder))
    chunks.push(await decryptChunk(padded, index))
  }
  return concat(...chunks).slice(0, declaredLength)
}

interface AgileKeyEncryptor {
  spinCount: number
  keyBits: number
  hashAlgorithm: string
  cipherAlgorithm: string
  saltValue: Uint8Array
  encryptedKeyValue: Uint8Array
  encryptedVerifierHashInput: Uint8Array
  encryptedVerifierHashValue: Uint8Array
}

function hashAlgorithmName(value: string): string {
  const upper = value.toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (upper === 'SHA1') return 'SHA-1'
  if (upper === 'SHA256') return 'SHA-256'
  if (upper === 'SHA384') return 'SHA-384'
  if (upper === 'SHA512') return 'SHA-512'
  throw new OfficeCryptoError('unsupported-encryption', `Algoritma hash ${value} tidak didukung di browser.`)
}

function elementsByLocalName(root: Document | Element, localName: string): Element[] {
  return Array.from(root.getElementsByTagName('*')).filter((element) => element.localName === localName)
}

function elementAttributes(xml: string, localName: string): Record<string, string> | null {
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(xml, 'application/xml')
    if (doc.getElementsByTagName('parsererror').length > 0) return null
    const element = elementsByLocalName(doc, localName)[0]
    if (!element) return null
    const attrs: Record<string, string> = {}
    for (const attribute of Array.from(element.attributes)) attrs[attribute.name] = attribute.value
    return attrs
  }
  // Node test environments lack DOMParser; the EncryptionInfo XML is
  // machine-generated with a fixed shape, so attribute scanning is safe here.
  const match = xml.match(new RegExp(`<(?:[\\w-]+:)?${localName}\\b([^>]*?)/?>`))
  if (!match) return null
  const attrs: Record<string, string> = {}
  for (const pair of match[1]!.matchAll(/([\w-]+)="([^"]*)"/g)) attrs[pair[1]!] = pair[2]!
  return attrs
}

function parseAgileInfo(info: Uint8Array): { encryptor: AgileKeyEncryptor; packageSalt: Uint8Array; packageHash: string; blockSize: number } {
  const xml = new TextDecoder().decode(info.slice(8))
  const keyData = elementAttributes(xml, 'keyData')
  const encryptedKey = elementAttributes(xml, 'encryptedKey')
  if (!keyData || !encryptedKey) {
    throw new OfficeCryptoError('unsupported-encryption', 'Struktur enkripsi file tidak dikenali.')
  }
  const attr = (attrs: Record<string, string>, name: string) => attrs[name] ?? ''
  return {
    encryptor: {
      spinCount: Number(attr(encryptedKey, 'spinCount')),
      keyBits: Number(attr(encryptedKey, 'keyBits')),
      hashAlgorithm: attr(encryptedKey, 'hashAlgorithm'),
      cipherAlgorithm: attr(encryptedKey, 'cipherAlgorithm'),
      saltValue: base64Bytes(attr(encryptedKey, 'saltValue')),
      encryptedKeyValue: base64Bytes(attr(encryptedKey, 'encryptedKeyValue')),
      encryptedVerifierHashInput: base64Bytes(attr(encryptedKey, 'encryptedVerifierHashInput')),
      encryptedVerifierHashValue: base64Bytes(attr(encryptedKey, 'encryptedVerifierHashValue')),
    },
    packageSalt: base64Bytes(attr(keyData, 'saltValue')),
    packageHash: attr(keyData, 'hashAlgorithm'),
    blockSize: Number(attr(keyData, 'blockSize')) || 16,
  }
}

async function agilePasswordKey(
  password: string,
  encryptor: AgileKeyEncryptor,
  blockKey: Uint8Array,
): Promise<Uint8Array> {
  const hashName = hashAlgorithmName(encryptor.hashAlgorithm)
  let hash = await digest(hashName, encryptor.saltValue, utf16le(password))
  for (let index = 0; index < encryptor.spinCount; index += 1) {
    hash = await digest(hashName, uint32le(index), hash)
  }
  hash = await digest(hashName, hash, blockKey)
  return fitBytes(hash, encryptor.keyBits / 8)
}

async function decryptAgile(info: Uint8Array, encryptedPackage: Uint8Array, password: string): Promise<Uint8Array> {
  const { encryptor, packageSalt, packageHash, blockSize } = parseAgileInfo(info)
  const hashName = hashAlgorithmName(encryptor.hashAlgorithm)
  const keyBytes = encryptor.keyBits / 8

  const verifierInputKey = await importAesKey(await agilePasswordKey(password, encryptor, VERIFIER_INPUT_BLOCK))
  const verifierValueKey = await importAesKey(await agilePasswordKey(password, encryptor, VERIFIER_VALUE_BLOCK))
  const verifierInput = await rawAesDecrypt(verifierInputKey, encryptor.saltValue, fitBytes(encryptor.encryptedVerifierHashInput, Math.ceil(encryptor.encryptedVerifierHashInput.length / 16) * 16, 0))
  const verifierValue = await rawAesDecrypt(verifierValueKey, encryptor.saltValue, fitBytes(encryptor.encryptedVerifierHashValue, Math.ceil(encryptor.encryptedVerifierHashValue.length / 16) * 16, 0))
  const expected = await digest(hashName, verifierInput)
  const matches = expected.slice(0, verifierValue.length).every((byte, index) => byte === verifierValue[index])
  if (!matches) throw new OfficeCryptoError('wrong-password', 'Password salah. Periksa lagi password file ini.')

  const packageKeyRaw = await agilePasswordKey(password, encryptor, AGILE_BLOCK_KEY)
  const packageKey = await importAesKey(await rawAesDecrypt(await importAesKey(packageKeyRaw), encryptor.saltValue, fitBytes(encryptor.encryptedKeyValue, Math.ceil(encryptor.encryptedKeyValue.length / 16) * 16, 0)))
  void aesAlgorithmName(encryptor.cipherAlgorithm, keyBytes)
  const packageHashName = hashAlgorithmName(packageHash)
  return decryptPackageChunks(async (data, index) => {
    const iv = fitBytes(await digest(packageHashName, packageSalt, uint32le(index)), blockSize)
    return rawAesDecrypt(packageKey, iv, data)
  }, encryptedPackage)
}

async function sha1(...parts: Uint8Array[]): Promise<Uint8Array> {
  return digest('SHA-1', ...parts)
}

async function standardPasswordKey(password: string, salt: Uint8Array, keySize: number): Promise<Uint8Array> {
  let hash = await sha1(salt, utf16le(password))
  for (let index = 0; index < 50000; index += 1) {
    hash = await sha1(uint32le(index), hash)
  }
  const final = await sha1(hash, uint32le(0))
  const buf1 = new Uint8Array(64).fill(0x36)
  const buf2 = new Uint8Array(64).fill(0x5c)
  for (let index = 0; index < final.length; index += 1) {
    buf1[index] = final[index]! ^ 0x36
    buf2[index] = final[index]! ^ 0x5c
  }
  const derived = concat(await sha1(buf1), await sha1(buf2))
  return derived.slice(0, keySize / 8)
}

async function decryptStandard(info: Uint8Array, encryptedPackage: Uint8Array, password: string): Promise<Uint8Array> {
  const view = new DataView(info.buffer, info.byteOffset, info.byteLength)
  const flags = view.getUint32(4, true) & 0x3f
  if (flags !== 0x24) {
    throw new OfficeCryptoError('unsupported-encryption', 'Metode enkripsi file ini tidak didukung. Simpan ulang file sebagai XLSX dengan proteksi password standar Excel.')
  }
  const headerSize = view.getUint32(8, true)
  const algId = view.getUint32(20, true)
  const keySize = view.getUint32(28, true) || 128
  if (![0x660e, 0x660f, 0x6610].includes(algId)) {
    throw new OfficeCryptoError('unsupported-encryption', 'Algoritma enkripsi file ini tidak didukung. Hanya AES yang dapat dibuka di browser.')
  }
  const verifierOffset = 12 + headerSize
  const salt = info.slice(verifierOffset + 4, verifierOffset + 20)
  const encryptedVerifier = info.slice(verifierOffset + 20, verifierOffset + 36)
  const verifierHashSize = view.getUint32(verifierOffset + 36, true)
  // The 20-byte SHA1 verifier hash is stored as a full 32-byte AES ciphertext.
  const hashCipherLength = Math.ceil(Math.max(verifierHashSize, 20) / 16) * 16
  const encryptedVerifierHash = info.slice(verifierOffset + 40, verifierOffset + 40 + hashCipherLength)

  const keyRaw = await standardPasswordKey(password, salt, keySize)
  const key = await importAesKey(keyRaw)
  const verifier = await rawAesEcbDecrypt(key, encryptedVerifier)
  const verifierHash = await rawAesEcbDecrypt(key, encryptedVerifierHash)
  const expected = await sha1(verifier)
  if (!expected.every((byte, index) => byte === verifierHash[index])) {
    throw new OfficeCryptoError('wrong-password', 'Password salah. Periksa lagi password file ini.')
  }
  return decryptPackageChunks(async (data) => rawAesEcbDecrypt(key, data), encryptedPackage)
}

/**
 * Returns the decrypted OOXML (zip) bytes. Throws OfficeCryptoError with code
 * 'wrong-password' or 'unsupported-encryption'. Caller must have confirmed the
 * file is an encrypted CFB container with an /EncryptionInfo stream.
 */
export async function decryptOfficeFile(buffer: ArrayBuffer, password: string): Promise<Uint8Array> {
  const XLSX = await import('xlsx')
  const cfb = XLSX.CFB.read(new Uint8Array(buffer), { type: 'array' })
  const infoEntry = XLSX.CFB.find(cfb, '/EncryptionInfo')
  const packageEntry = XLSX.CFB.find(cfb, '/EncryptedPackage')
  if (!infoEntry || !packageEntry) {
    throw new OfficeCryptoError('unsupported-encryption', 'File terkunci ini tidak memakai enkripsi Office yang didukung.')
  }
  const info = Uint8Array.from(infoEntry.content as number[])
  const encryptedPackage = Uint8Array.from(packageEntry.content as number[])
  // Dispatch on the minor version: 4 = Agile XML, 2/3 = Standard binary header.
  // (Some writers put 4 in the major field even for Standard; minor is authoritative.)
  const minorVersion = info[2]! | (info[3]! << 8)
  if (minorVersion === 4) return decryptAgile(info, encryptedPackage, password)
  if (minorVersion === 2 || minorVersion === 3) return decryptStandard(info, encryptedPackage, password)
  throw new OfficeCryptoError('unsupported-encryption', 'Versi enkripsi file ini tidak didukung.')
}

/** True when the CFB container holds an OOXML /EncryptionInfo stream. */
export async function hasOoxmlEncryption(buffer: ArrayBuffer): Promise<boolean> {
  if (!isCfbFile(buffer)) return false
  const XLSX = await import('xlsx')
  try {
    const cfb = XLSX.CFB.read(new Uint8Array(buffer), { type: 'array' })
    return Boolean(XLSX.CFB.find(cfb, '/EncryptionInfo'))
  } catch {
    return false
  }
}