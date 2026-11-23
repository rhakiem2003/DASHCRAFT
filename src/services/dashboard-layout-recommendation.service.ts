import type { BentoPresetId } from '@/domain/dashboard.types'
import type { Dataset } from '@/domain/dataset.types'

export type DatasetBusinessType = 'finance' | 'sales' | 'inventory' | 'general'

export interface LayoutRecommendation {
  id: string
  title: string
  subtitle: string
  description: string
  preset: BentoPresetId
  focus: string[]
}

const PATTERNS: Record<DatasetBusinessType, Omit<LayoutRecommendation, 'id'>[]> = {
  finance: [
    {
      title: 'Ringkasan Keuangan',
      subtitle: 'Financial executive overview',
      description: 'KPI utama menjadi titik fokus; tren pemasukan dan pengeluaran serta komposisi akun menjadi konteks pendukung.',
      preset: 'kpi-fokus',
      focus: ['Saldo / kas', 'Pemasukan', 'Pengeluaran', 'Laba bersih'],
    },
    {
      title: 'Arus Kas',
      subtitle: 'Cash flow first',
      description: 'Grafik arus kas mendapat area utama agar pergerakan debit, kredit, dan saldo mudah dipantau.',
      preset: 'besar-atas',
      focus: ['Arus kas masuk/keluar', 'Saldo akhir', 'Tren transaksi'],
    },
    {
      title: 'Pengeluaran & Kategori',
      subtitle: 'Expense breakdown',
      description: 'Satu visual kategori pengeluaran menjadi fokus besar, dengan perbandingan akun di sampingnya.',
      preset: 'besar-kiri',
      focus: ['Kategori biaya', 'Akun', 'Pemasok / penerima'],
    },
    {
      title: 'Perbandingan Keuangan',
      subtitle: 'Income vs expense',
      description: 'Visual pembanding ditempatkan di sisi kanan sebagai fokus, cocok untuk melihat pemasukan dibanding pengeluaran.',
      preset: 'besar-kanan',
      focus: ['Pemasukan vs pengeluaran', 'Debit vs kredit', 'Varians'],
    },
    {
      title: 'Detail Rekening & Transaksi',
      subtitle: 'Account activity',
      description: 'Susunan seimbang untuk ringkasan saldo, tren aktivitas, komposisi transaksi, dan tabel detail bila tersedia.',
      preset: 'default',
      focus: ['Aktivitas rekening', 'Jenis transaksi', 'Daftar transaksi'],
    },
  ],
  sales: [
    {
      title: 'Ringkasan Penjualan',
      subtitle: 'Sales performance overview',
      description: 'KPI penjualan ditonjolkan lebih dulu, diikuti tren omzet dan metrik pendukung.',
      preset: 'kpi-fokus',
      focus: ['Omzet', 'Pesanan', 'Profit', 'Rata-rata transaksi'],
    },
    {
      title: 'Tren Penjualan',
      subtitle: 'Revenue trend',
      description: 'Tren penjualan dari waktu ke waktu menjadi visual utama, dengan KPI dan kategori di bawahnya.',
      preset: 'besar-atas',
      focus: ['Omzet per periode', 'Pertumbuhan', 'Target vs realisasi'],
    },
    {
      title: 'Kinerja Produk',
      subtitle: 'Product mix',
      description: 'Produk atau kategori teratas mendapat ruang besar untuk memperlihatkan kontributor penjualan.',
      preset: 'besar-kiri',
      focus: ['Produk terlaris', 'Kategori', 'Unit terjual'],
    },
    {
      title: 'Wilayah & Kanal',
      subtitle: 'Region and channel comparison',
      description: 'Perbandingan wilayah atau kanal ditempatkan sebagai fokus di sisi kanan.',
      preset: 'besar-kanan',
      focus: ['Penjualan per wilayah', 'Kanal', 'Sales representative'],
    },
    {
      title: 'Pesanan & Pelanggan',
      subtitle: 'Order detail',
      description: 'Tampilan seimbang untuk tren pesanan, pelanggan, produk, dan tabel transaksi bila ada.',
      preset: 'default',
      focus: ['Jumlah pesanan', 'Pelanggan', 'Nilai transaksi'],
    },
  ],
  inventory: [
    {
      title: 'Ringkasan Stok',
      subtitle: 'Inventory snapshot',
      description: 'KPI stok dan nilai persediaan diprioritaskan, dengan indikator stok rendah sebagai konteks.',
      preset: 'kpi-fokus',
      focus: ['Total stok', 'Nilai persediaan', 'Stok rendah', 'SKU aktif'],
    },
    {
      title: 'Pergerakan Stok',
      subtitle: 'Stock movement',
      description: 'Grafik barang masuk/keluar atau perubahan stok menjadi area utama.',
      preset: 'besar-atas',
      focus: ['Barang masuk', 'Barang keluar', 'Tren stok'],
    },
    {
      title: 'Risiko Stok',
      subtitle: 'Reorder and low stock',
      description: 'Visual stok minimum dan barang yang perlu dipesan ulang mendapat fokus terbesar.',
      preset: 'besar-kiri',
      focus: ['Stok di bawah minimum', 'Reorder point', 'Hari persediaan'],
    },
    {
      title: 'Gudang & Kategori',
      subtitle: 'Warehouse comparison',
      description: 'Perbandingan lokasi gudang dan kategori barang tampil sebagai fokus di sisi kanan.',
      preset: 'besar-kanan',
      focus: ['Stok per gudang', 'Kategori barang', 'SKU'],
    },
    {
      title: 'Detail Produk',
      subtitle: 'Product ledger',
      description: 'Tampilan seimbang untuk memeriksa stok, nilai, pemasok, dan detail produk.',
      preset: 'default',
      focus: ['Daftar SKU', 'Jumlah tersedia', 'Pemasok'],
    },
  ],
  general: [
    {
      title: 'Ringkasan Bisnis',
      subtitle: 'KPI-led overview',
      description: 'Satu metrik utama lebih menonjol, diikuti KPI pendukung dan visual ringkasan.',
      preset: 'kpi-fokus',
      focus: ['Metrik utama', 'KPI pendukung', 'Status'],
    },
    {
      title: 'Tren & Perubahan',
      subtitle: 'Trend-first overview',
      description: 'Visual tren mendapat ruang utama; cocok untuk dataset dengan tanggal atau periode.',
      preset: 'besar-atas',
      focus: ['Perubahan waktu', 'Puncak dan penurunan', 'Perbandingan'],
    },
    {
      title: 'Analisis Kategori',
      subtitle: 'Category breakdown',
      description: 'Satu kategori atau dimensi utama dibesarkan, dengan rincian pembanding di sampingnya.',
      preset: 'besar-kiri',
      focus: ['Kategori utama', 'Distribusi', 'Peringkat'],
    },
    {
      title: 'Perbandingan Segmen',
      subtitle: 'Segment comparison',
      description: 'Perbandingan antarsegmen menjadi fokus utama agar perbedaan cepat terlihat.',
      preset: 'besar-kanan',
      focus: ['Segmen', 'Wilayah / grup', 'Selisih nilai'],
    },
    {
      title: 'Ringkasan & Detail',
      subtitle: 'Balanced dashboard',
      description: 'Susunan seimbang untuk KPI, beberapa grafik ringkas, dan tabel bila tersedia.',
      preset: 'default',
      focus: ['KPI', 'Grafik ringkasan', 'Tabel detail'],
    },
  ],
}

const KEYWORDS = {
  finance: /rekening|bank|mutasi|transaksi|debit|kredit|saldo|cash|cashflow|arus kas|balance|account|expense|pengeluaran|pemasukan|revenue|profit|laba|rugi|biaya|budget|anggaran|invoice|tagihan|pembayaran|payment|ledger|jurnal|finance|financial|keuangan/i,
  sales: /sales|penjualan|omzet|order|pesanan|produk|product|customer|pelanggan|sales rep|reseller|channel|region|wilayah|quantity|qty|unit sold|invoice|deal|target/i,
  inventory: /stok|stock|inventory|persediaan|warehouse|gudang|sku|barang|reorder|min(imum)? stock|safety stock|supplier|pemasok|purchase order|lead time|expired/i,
}

export function classifyDatasetBusinessType(dataset: Dataset): DatasetBusinessType {
  const source = [dataset.name, dataset.sourceFileName, ...dataset.columns.map((column) => column.originalName + ' ' + column.displayName)]
    .join(' ')
    .toLowerCase()

  const score = {
    finance: (source.match(new RegExp(KEYWORDS.finance.source, 'gi')) ?? []).length,
    sales: (source.match(new RegExp(KEYWORDS.sales.source, 'gi')) ?? []).length,
    inventory: (source.match(new RegExp(KEYWORDS.inventory.source, 'gi')) ?? []).length,
  }

  if (score.inventory >= 2 && score.inventory >= score.sales) return 'inventory'
  if (score.finance >= 2 && score.finance >= score.sales) return 'finance'
  if (score.sales >= 2) return 'sales'
  if (score.finance > score.sales && score.finance > 0) return 'finance'
  if (score.inventory > 0 && score.sales === 0) return 'inventory'
  return 'general'
}

export function recommendBentoLayouts(dataset: Dataset): {
  businessType: DatasetBusinessType
  label: string
  recommendations: LayoutRecommendation[]
} {
  const businessType = classifyDatasetBusinessType(dataset)
  const label = businessType === 'finance' ? 'Keuangan / rekening koran'
    : businessType === 'sales' ? 'Penjualan'
      : businessType === 'inventory' ? 'Stok / persediaan'
        : 'Data umum'
  return {
    businessType,
    label,
    recommendations: PATTERNS[businessType].map((item, index) => ({
      ...item,
      id: `${businessType}-${index + 1}`,
    })),
  }
}
