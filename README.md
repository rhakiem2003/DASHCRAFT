# Dashcraft

Aplikasi client-side untuk mengubah file Excel, CSV, JSON, PDF, atau gambar tabel menjadi dashboard interaktif. File diproses di browser tanpa backend atau akun, dan tidak diunggah ke server. Fitur AI (Gemini) bersifat opsional.

## Menjalankan

```bash
npm install
npm run dev
```

| Perintah | Fungsi |
| --- | --- |
| `npm run dev` | Server pengembangan Vite |
| `npm run build` | Type-check (`tsc -b`) lalu build produksi |
| `npm run test` | Menjalankan tes Vitest |
| `npm run lint` | Lint dengan Oxlint |
| `vercel --prod` | Deploy produksi (setelah project Vercel terhubung) |

## Alur penggunaan

1. Unggah `.xlsx`, `.xls`, `.csv`, `.json`, `.pdf`, atau gambar (`.jpg`/`.png`) (maks. 50 MB) di Beranda.
2. Pilih worksheet bila file memiliki lebih dari satu sheet.
3. Periksa preview (50 baris/halaman) dan profil kolom; tipe kolom dan nama tampilan bisa diubah.
4. Untuk PDF/gambar, pilih tabel yang terdeteksi; hasil OCR pada dokumen scan perlu diperiksa kembali. Klik **Buat Dashboard** — KPI, grafik, dan filter awal dibuat otomatis.
5. Edit visual lewat panel kanan, tambah/duplikat/hapus visual, dan gunakan filter global.
6. Klik **Simpan** untuk menyimpan dashboard ke IndexedDB browser.
7. Kelola dashboard di **Dashboard Saya**: buka, ganti nama, duplikat, atau hapus.
8. Ekspor dashboard sebagai PNG, PDF, CSV (hanya baris terfilter), workbook Excel `.xlsx` (data sumber, ringkasan berdasarkan filter aktif, dan snapshot dashboard statis), Excel dashboard starter `.xlsm` (impor module `.bas` dan jalankan macro), atau Power BI Project `.pbip`. Insight juga dapat diekspor sebagai presentasi `.pptx`.

## Penyimpanan dan ekspor

- Dataset disimpan otomatis saat impor dan saat tipe/nama kolom diubah.
- Dashboard disimpan hanya saat tombol **Simpan** diklik; badge menunjukkan “Belum disimpan” atau “Tersimpan”.
- Filter terakhir ikut tersimpan dan dipulihkan saat dashboard dibuka kembali.
- **Pengaturan → Hapus seluruh data lokal** menghapus semua dataset, dashboard, layout Bento, dan pengaturan tema di browser ini.
- PNG/PDF menangkap area judul, filter, dan visual; kontrol editor tidak ikut. Ekspor `.xlsx` berisi snapshot statis, bukan dashboard interaktif yang identik dengan aplikasi. Untuk PivotTable/PivotChart dan slicer Excel, gunakan starter `.xlsm` bersama modul VBA; hasilnya tetap perlu diperiksa dan disesuaikan di Excel. PDF hasil scan dan gambar menggunakan OCR bahasa Inggris dengan aset yang di-host bersama aplikasi; label dan angka hasil OCR harus diverifikasi.
- CSV memakai nama tampilan kolom, seluruh kolom, nilai ternormalisasi, dan hanya baris yang lolos filter.
- Teks CSV yang diawali karakter formula spreadsheet (`=`, `+`, `-`, atau `@`) diberi awalan teks agar tidak langsung dieksekusi ketika dibuka di aplikasi spreadsheet.

## Fitur lanjutan

- Impor PDF dan gambar tabel dengan OCR (bahasa Inggris); hasil OCR perlu diperiksa kembali.
- File Excel yang dilindungi password dapat dibuka lewat dialog password; password diproses di browser.
- Impor metadata Croissant JSON yang merujuk file data lewat URL http(s); aplikasi meminta konfirmasi sebelum mengunduh.
- Bento Builder (`/bento-builder`): halaman terpisah untuk menyusun dan menyimpan layout Bento.
- Insight dapat diekspor sebagai presentasi `.pptx`.
- Pengaturan dapat mengekspor dan memulihkan cadangan gzip `.dashcraft.json.gz`; pemulihan menambahkan salinan tanpa menimpa data lokal. API key Gemini tidak disertakan.

## Privasi dan fitur AI

- File dan baris data diproses serta disimpan di browser Anda (IndexedDB); tidak ada backend.
- Fitur AI bersifat opsional dan memakai API key Gemini milik Anda. Key hanya disimpan di `sessionStorage` tab browser dan hilang saat sesi berakhir.
- Saat Anda meminta Insight AI, statistik agregat yang memenuhi ambang minimum 3 catatan dan label kategori yang muncul minimal 3 kali dikirim langsung ke Gemini. Baris transaksi mentah dan nilai kelompok kecil tidak dikirim.
- Saat Anda meminta Gemini membuat rancangan dashboard, yang dikirim adalah nama dataset dan metadata kolom (nama, tipe, jumlah nilai unik, nilai kosong, kelengkapan), instruksi Anda, dan gambar contoh bila Anda menyertakannya; bukan isi baris dataset.

## MCP server (opsional)

Server MCP lokal (stdio) menyediakan konteks produk dan saran berbasis profil kolom. Server ini tidak dapat membaca aplikasi yang berjalan atau file Anda. Lihat `mcp/README.md`; jalankan dengan `npm run mcp:dashcraft`.
## Dukungan format data

- Angka polos, pemisah ribuan desimal Indonesia (`1.234.567,89`) dan internasional (`1,234,567.89`), serta nilai mata uang umum seperti `Rp 1.500.000` dapat dikenali.
- Tanggal ISO (`2026-11-16`), tanggal Indonesia (`16/11/2026` atau `16-11-2026`), dan nama bulan Indonesia/Inggris (`16 Nov 2026`) dapat dikenali.
- Untuk tanggal dengan format ambigu seperti `01/02/2026`, aplikasi menggunakan urutan hari/bulan/tahun yang lazim di Indonesia.
- Nilai yang tidak cocok dengan tipe kolom tetap dipertahankan dan ditandai; aplikasi tidak menghapus baris secara otomatis.

## Batasan tahap ini

- Penyimpanan bersifat lokal per browser; tidak ada login, cloud sync, atau share link.
- Satu dashboard = satu file + satu worksheet.
- Nilai formula tidak dihitung ulang; nilai yang tersimpan di file yang ditampilkan.
- Maksimal 10 kategori per grafik secara default (dapat diubah di editor, maks. 200).
- Batas impor per worksheet: 500.000 baris, 300 kolom, 5 juta sel; PDF maksimal 100 halaman (OCR maksimal 15 halaman).

## Deployment Vercel

Repository ini memakai Vite dan menghasilkan aset statis di `dist/`. Konfigurasi `vercel.json` menetapkan build command, output directory, fallback untuk client-side routes, dan security headers. Hubungkan repository GitHub ke project Vercel dan pilih `main` sebagai Production Branch agar setiap push ke `main` memicu production deployment. File spreadsheet pengguna tetap diproses di browser dan tidak dikirim ke Vercel.

## Verifikasi data contoh

`public/sample-data/sales_sample.csv` (36 baris, 9 kolom) dipakai oleh `tests/sample-data.test.ts` untuk memverifikasi total Revenue 433.065.000, Quantity 170, Cost 298.540.000, Revenue per cabang, dan Revenue per bulan.

## Tumpukan

React 19 + TypeScript + Vite, Tailwind CSS v4, shadcn/ui, Recharts, SheetJS (`xlsx`), react-router-dom, Sonner, Vitest, Dexie (IndexedDB), pdf.js, tesseract.js, jsPDF, html-to-image, pptxgenjs, dan Gemini API (opsional).
