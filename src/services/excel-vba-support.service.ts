export interface VbaExportWarning {
  title: string
  detail: string
}

export interface VbaInstructionStep {
  title: string
  detail: string
}

export const VBA_EXPORT_STEPS: VbaInstructionStep[] = [
  { title: 'Unduh dan buka workbook data', detail: 'Klik Unduh workbook .xlsm. Workbook berisi seluruh data pada sheet Data, dengan header pada baris pertama.' },
  { title: 'Buka editor VBA', detail: 'Di Excel desktop untuk Windows, tekan Alt + F11.' },
  { title: 'Ganti module VBA lama', detail: 'Jika workbook sudah punya module Dashcraft lama, ganti seluruh isinya dengan kode baru agar tidak ada macro duplikat. Jika belum ada, pilih Insert > Module lalu tempel kode, atau pilih File > Import File dan buka .bas.' },
  { title: 'Simpan workbook dengan macro', detail: 'Pilih File > Save As > Excel Macro-Enabled Workbook (*.xlsm) agar module VBA tersimpan di workbook.' },
  { title: 'Jalankan macro dashboard', detail: 'Klik di dalam module, tekan F5, pilih BuildDashcraftDashboard, lalu jalankan macro tersebut.' },
  { title: 'Buka sheet Dashboard', detail: 'Macro membuat sheet Dashboard dan Pivot. Dashboard berisi KPI dan chart yang terhubung ke PivotTable.' },
  { title: 'Perbarui setelah data berubah', detail: 'Edit data pada Data, lalu jalankan RefreshDashcraftDashboard dari daftar macro untuk memperbarui PivotTable dan dashboard.' },
]

export const VBA_EXPORT_TROUBLESHOOTING: VbaInstructionStep[] = [
  { title: 'Macro diblokir', detail: 'Aktifkan macro hanya untuk file yang dipercaya melalui File > Options > Trust Center > Trust Center Settings > Macro Settings. Jika file diunduh, buka Properties di Windows lalu pilih Unblock jika tersedia.' },
  { title: 'Nama kolom tidak cocok', detail: 'Pastikan nama kolom sumber tetap ada di baris 1 pada sheet Data. Module memeriksa nama kolom sumber dan label tampilan.' },
  { title: 'Kolom angka bermasalah', detail: 'Pastikan kolom sum/average/min/max berisi angka, bukan angka yang tersimpan sebagai teks.' },
  { title: 'Chart atau slicer berbeda', detail: 'Targetnya Excel desktop untuk Windows. Beberapa opsi chart dan slicer berbeda di Excel untuk Mac; visual yang tidak didukung ditampilkan sebagai catatan ekspor.' },
]

/** Lightweight checks catch common generator errors; Excel remains the VBA compiler. */
export function lintGeneratedVba(code: string): string[] {
  const problems: string[] = []
  const lines = code.replace(/\r/g, '').split('\n')
  const stack: string[] = []
  const push = (kind: string, line: number) => stack.push(`${kind}@${line}`)
  const pop = (kind: string, line: number) => {
    const top = stack.pop()
    if (!top || !top.startsWith(`${kind}@`)) problems.push(`line ${line}: unexpected End ${kind} (open: ${top ?? 'none'})`)
  }

  lines.forEach((line, index) => {
    const lineNumber = index + 1
    if (/[^\x00-\x7f]/.test(line)) problems.push(`line ${lineNumber}: non-ASCII character`)
    if (line.length > 1000) problems.push(`line ${lineNumber}: line exceeds the VBA limit`)
    const source = line.replace(/"([^\"]|"")*"/g, '""').replace(/'.*$/, '').trim()
    if (!source) return
    if (/^(Private |Public )?(Sub|Function)\b/i.test(source)) push(/^.*\bFunction\b/i.test(source) ? 'Function' : 'Sub', lineNumber)
    else if (/^End Sub$/i.test(source)) pop('Sub', lineNumber)
    else if (/^End Function$/i.test(source)) pop('Function', lineNumber)
    else if (/^End If$/i.test(source)) pop('If', lineNumber)
    else if (/^End With$/i.test(source)) pop('With', lineNumber)
    else if (/^End Select$/i.test(source)) pop('Select', lineNumber)
    else if (/^With\b/i.test(source)) push('With', lineNumber)
    else if (/^Select Case\b/i.test(source)) push('Select', lineNumber)
    else if (/^For\b/i.test(source)) push('For', lineNumber)
    else if (/^Next\b/i.test(source)) pop('For', lineNumber)
    else if (/^If\b.*\bThen$/i.test(source)) push('If', lineNumber)
  })

  stack.forEach((block) => problems.push(`unclosed block ${block}`))
  if (!/^\s*Option Explicit\b/im.test(code)) problems.push('missing Option Explicit')
  if (/^\s*Attribute\s+VB_/im.test(code)) problems.push('paste-ready code must not contain an Attribute line')
  const procedures = [...code.matchAll(/^\s*(?:Private |Public )?(?:Sub|Function)\s+(\w+)/gim)]
    .map((match) => (match[1] ?? '').toLowerCase())
  if (new Set(procedures).size !== procedures.length) problems.push('duplicate procedure name')
  return problems
}

export function wrapVbaBasFile(code: string, moduleName = 'DashcraftBuilder'): string {
  const safeName = moduleName.replace(/[^A-Za-z0-9_]/g, '_').slice(0, 31) || 'DashcraftBuilder'
  return `Attribute VB_Name = "${safeName}"\r\n${code.replace(/\r?\n/g, '\r\n')}`
}
