export interface ZipEntry {
  path: string
  content: string | Uint8Array
}

const encoder = new TextEncoder()
const decoder = new TextDecoder()

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let index = 0; index < 256; index += 1) {
    let value = index
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    }
    table[index] = value >>> 0
  }
  return table
})()

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function joinBytes(parts: Uint8Array[]): Uint8Array {
  const size = parts.reduce((total, part) => total + part.length, 0)
  const result = new Uint8Array(size)
  let offset = 0
  for (const part of parts) {
    result.set(part, offset)
    offset += part.length
  }
  return result
}
function createHeader(size: number): DataView {
  const bytes = new Uint8Array(size)
  return new DataView(bytes.buffer)
}

function isTextPart(path: string): boolean {
  return path === '[Content_Types].xml' || path.endsWith('.xml') || path.endsWith('.rels')
}

export function readStoredZip(bytes: Uint8Array): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const minimumOffset = Math.max(0, bytes.length - 65_557)
  let endOffset = -1
  for (let offset = bytes.length - 22; offset >= minimumOffset; offset -= 1) {
    if (view.getUint32(offset, true) === 0x06054b50) {
      endOffset = offset
      break
    }
  }
  if (endOffset < 0) throw new Error('The ZIP archive has no valid end-of-central-directory record.')

  const disk = view.getUint16(endOffset + 4, true)
  const centralDisk = view.getUint16(endOffset + 6, true)
  const diskEntries = view.getUint16(endOffset + 8, true)
  const totalEntries = view.getUint16(endOffset + 10, true)
  const centralSize = view.getUint32(endOffset + 12, true)
  const centralOffset = view.getUint32(endOffset + 16, true)
  if (disk !== 0 || centralDisk !== 0 || diskEntries !== totalEntries || totalEntries === 0xffff) {
    throw new Error('Multi-disk or ZIP64 archives are not supported for OOXML updates.')
  }
  if (centralOffset + centralSize > endOffset) throw new Error('The ZIP archive has an invalid central directory range.')

  const entries: ZipEntry[] = []
  let cursor = centralOffset
  for (let index = 0; index < totalEntries; index += 1) {
    if (cursor + 46 > bytes.length || view.getUint32(cursor, true) !== 0x02014b50) {
      throw new Error('The ZIP archive has an invalid central directory entry.')
    }
    const flags = view.getUint16(cursor + 8, true)
    const method = view.getUint16(cursor + 10, true)
    const compressedSize = view.getUint32(cursor + 20, true)
    const uncompressedSize = view.getUint32(cursor + 24, true)
    const nameLength = view.getUint16(cursor + 28, true)
    const extraLength = view.getUint16(cursor + 30, true)
    const commentLength = view.getUint16(cursor + 32, true)
    const localOffset = view.getUint32(cursor + 42, true)
    const recordEnd = cursor + 46 + nameLength + extraLength + commentLength
    if (recordEnd > centralOffset + centralSize) throw new Error('The ZIP archive has a truncated central directory entry.')
    if ((flags & 0x0001) !== 0 || method !== 0 || compressedSize !== uncompressedSize) {
      throw new Error('Only unencrypted, uncompressed ZIP entries are supported for OOXML updates.')
    }

    const path = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength))
    if (localOffset + 30 > centralOffset || view.getUint32(localOffset, true) !== 0x04034b50) {
      throw new Error(`The ZIP archive has an invalid local header for ${path}.`)
    }
    const localNameLength = view.getUint16(localOffset + 26, true)
    const localExtraLength = view.getUint16(localOffset + 28, true)
    const dataOffset = localOffset + 30 + localNameLength + localExtraLength
    const dataEnd = dataOffset + compressedSize
    if (dataEnd > centralOffset) throw new Error(`The ZIP archive has truncated data for ${path}.`)
    const contentBytes = bytes.slice(dataOffset, dataEnd)
    entries.push({ path, content: isTextPart(path) ? decoder.decode(contentBytes) : contentBytes })
    cursor = recordEnd
  }
  if (cursor !== centralOffset + centralSize) throw new Error('The ZIP archive central directory size does not match its entries.')
  return entries
}

export function createStoredZip(entries: ZipEntry[]): Blob {
  const localRecords: Uint8Array[] = []
  const centralRecords: Uint8Array[] = []
  let localOffset = 0

  if (entries.length === 0) throw new Error('The ZIP archive is empty.')

  for (const entry of entries) {
    const name = entry.path.replace(/\\/g, '/').replace(/^\/+/, '')
    if (!name || name.split('/').some((segment) => segment === '..')) {
      throw new Error('The ZIP archive contains an invalid path.')
    }
    const nameBytes = encoder.encode(name)
    const data = typeof entry.content === 'string' ? encoder.encode(entry.content) : entry.content
    const checksum = crc32(data)
    const localHeader = createHeader(30)
    localHeader.setUint32(0, 0x04034b50, true)
    localHeader.setUint16(4, 20, true)
    localHeader.setUint16(6, 0x0800, true)
    localHeader.setUint16(8, 0, true)
    localHeader.setUint16(10, 0, true)
    localHeader.setUint16(12, 0x0021, true)
    localHeader.setUint32(14, checksum, true)
    localHeader.setUint32(18, data.length, true)
    localHeader.setUint32(22, data.length, true)
    localHeader.setUint16(26, nameBytes.length, true)
    localHeader.setUint16(28, 0, true)
    localRecords.push(joinBytes([new Uint8Array(localHeader.buffer), nameBytes, data]))
    const centralHeader = createHeader(46)
    centralHeader.setUint32(0, 0x02014b50, true)
    centralHeader.setUint16(4, 20, true)
    centralHeader.setUint16(6, 20, true)
    centralHeader.setUint16(8, 0x0800, true)
    centralHeader.setUint16(10, 0, true)
    centralHeader.setUint16(12, 0, true)
    centralHeader.setUint16(14, 0x0021, true)
    centralHeader.setUint32(16, checksum, true)
    centralHeader.setUint32(20, data.length, true)
    centralHeader.setUint32(24, data.length, true)
    centralHeader.setUint16(28, nameBytes.length, true)
    centralHeader.setUint16(30, 0, true)
    centralHeader.setUint16(32, 0, true)
    centralHeader.setUint16(34, 0, true)
    centralHeader.setUint16(36, 0, true)
    centralHeader.setUint32(38, 0, true)
    centralHeader.setUint32(42, localOffset, true)
    centralRecords.push(joinBytes([new Uint8Array(centralHeader.buffer), nameBytes]))
    localOffset += 30 + nameBytes.length + data.length
  }

  const centralDirectory = joinBytes(centralRecords)
  const end = createHeader(22)
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(4, 0, true)
  end.setUint16(6, 0, true)
  end.setUint16(8, entries.length, true)
  end.setUint16(10, entries.length, true)
  end.setUint32(12, centralDirectory.length, true)
  end.setUint32(16, localOffset, true)
  end.setUint16(20, 0, true)

  const parts = [...localRecords, centralDirectory, new Uint8Array(end.buffer)]
  const blobParts: ArrayBuffer[] = parts.map((part) => {
    const copy = new Uint8Array(part.length)
    copy.set(part)
    return copy.buffer
  })
  return new Blob(blobParts, { type: 'application/zip' })
}
