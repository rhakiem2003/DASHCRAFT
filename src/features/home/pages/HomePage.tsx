import { PageContainer } from '@/components/layout/PageContainer'
import { StorageUnavailableNotice } from '@/components/common/StorageUnavailableNotice'
import { UploadDropzone } from '../components/UploadDropzone'
import { TableCandidateDialog } from '../components/TableCandidateDialog'
import { PasswordDialog } from '../components/PasswordDialog'
import { RecentDashboards } from '../components/RecentDashboards'
import { useDatasetImport } from '../hooks/useDatasetImport'

const STEPS = [
  { title: 'Unggah file', description: 'Excel, CSV, JSON, PDF, atau gambar tabel, diproses di browser.' },
  {
    title: 'Periksa data',
    description: 'Lihat preview, tipe kolom, dan peringatan kualitas data.',
  },
  {
    title: 'Buat dashboard',
    description: 'KPI dan grafik direkomendasikan otomatis, lalu bisa diedit.',
  },
]

export function HomePage() {
  const { processing, error, pending, passwordPending, handleFile, submitPassword, cancelPassword, confirmTable, closeTable } =
    useDatasetImport()

  return (
    <PageContainer>
      <div className="max-w-3xl">
        <p className="text-xs font-semibold tracking-wider text-brand uppercase">Beranda</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
          Selamat datang di Dashcraft
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
          Ubah file Excel, CSV, JSON, PDF, atau gambar tabel menjadi dashboard interaktif. Data dibaca dan diproses di
          browser Anda — tanpa akun dan tanpa upload ke server.
        </p>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.65fr_1fr]">
        <section>
          <UploadDropzone
            onFileSelected={handleFile}
            isProcessing={processing}
            error={error}
          />
          <p className="mt-3 text-xs text-muted-foreground">
            Pilih tabel yang terdeteksi dari file Anda sebelum membuat dashboard. Data Anda tidak dikirim ke
            layanan eksternal, kecuali Anda memakai fitur AI (opsional).
          </p>
        </section>

        <aside>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Dashboard terakhir</h2>
          </div>
          <RecentDashboards />
          <StorageUnavailableNotice className="mt-3" />
          <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
            Dashboard tersimpan di browser ini dan tetap ada setelah halaman dimuat ulang.
          </p>
        </aside>
      </div>

      <div className="mt-10 grid gap-4 sm:grid-cols-3">
        {STEPS.map((step, index) => (
          <div key={step.title} className="rounded-xl border bg-card p-5">
            <span className="flex size-7 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-brand">
              {index + 1}
            </span>
            <p className="mt-3 text-sm font-semibold">{step.title}</p>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              {step.description}
            </p>
          </div>
        ))}
      </div>

      {pending ? (
        <TableCandidateDialog
          open
          fileName={pending.file.name}
          candidates={pending.candidates}
          onOpenChange={(open) => {
            if (!open) closeTable()
          }}
          onConfirm={confirmTable}
        />
      ) : null}

      {passwordPending ? (
        <PasswordDialog
          open
          fileName={passwordPending.file.name}
          error={passwordPending.error}
          processing={processing}
          onOpenChange={(open) => {
            if (!open) cancelPassword()
          }}
          onSubmit={submitPassword}
        />
      ) : null}
    </PageContainer>
  )
}
