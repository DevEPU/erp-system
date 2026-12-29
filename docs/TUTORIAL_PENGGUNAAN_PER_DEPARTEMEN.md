# Panduan & Tutorial Penggunaan ERP System EPU per Departemen

Dokumen ini adalah panduan operasional langkah demi langkah bagi setiap departemen dalam menggunakan **ERP System PT Eran Plastindo Utama (`erp-next`)**. Setiap panduan disesuaikan dengan hak akses menu, tanggung jawab harian, dan alur integrasi antar-departemen (dari permintaan customer, pengadaan, gudang, produksi, QC, pengiriman, hingga keuangan dan persetujuan manajemen).

---

## Daftar Isi
1. [Panduan Dasar Semua Pengguna (Umum)](#1-panduan-dasar-semua-pengguna-umum)
2. [Departemen Marketing & Sales (Penjualan)](#2-departemen-marketing--sales-penjualan)
3. [Departemen PPIC & Engineering](#3-departemen-ppic--engineering)
4. [Departemen Purchasing (Pembelian)](#4-departemen-purchasing-pembelian)
5. [Departemen Gudang Material & Komponen (`WHIN` / `MATKOM`)](#5-departemen-gudang-material--komponen-whin--matkom)
6. [Departemen Produksi (Operator, Leader Group & Supervisor)](#6-departemen-produksi-operator-leader-group--supervisor)
7. [Departemen Quality Control (`QC` / `QA`)](#7-departemen-quality-control-qc--qa)
8. [Departemen Gudang Finished Goods (`WHFG`)](#8-departemen-gudang-finished-goods-whfg)
9. [Departemen Finance, Accounting & Budgeting](#9-departemen-finance-accounting--budgeting)
10. [Departemen HRD & IT Administrator (`User Security` & `Pengaturan`)](#10-departemen-hrd--it-administrator-user-security--pengaturan)
11. [Top Management / Direksi (Approver & Monitoring Eksekutif)](#11-top-management--direksi-approver--monitoring-eksekutif)

---

## 1. Panduan Dasar Semua Pengguna (Umum)

### 1.1 Login & Navigasi Portal
1. Buka alamat ERP melalui browser kantor lalu masuk menggunakan **Email** dan **Password** akun masing-masing departemen.
2. Setelah masuk, sistem membuka **Dashboard Portal** (`/dashboard`) yang otomatis hanya menampilkan **modul dan menu sesuai hak akses peran** Anda.
3. Gunakan **Sidebar di sisi kiri** untuk berpindah antar-modul, atau gunakan kotak pencarian *"Cari modul atau menu kerja..."* di Portal Utama.

### 1.2 Memahami Notifikasi & Tombol Mengambang `Approval`
- Di pojok kanan atas terdapat tombol **Approval** (lonceng/badge angka).
- Notifikasi hanya muncul kepada **pihak pemohon (creator)** dan **approver terkait** sesuai aturan level pada `Approval Rules`.
- Mengklik notifikasi akan langsung membuka halaman **`Approval Request`** (`/budgeting/approval-request`) pada tab yang sesuai.

### 1.3 Memahami 4 Kondisi Stok di Seluruh Gudang
Semua gudang (`MATKOM`, `PROD`, `WHFG`, `QA`, `CRH`) memisahkan stok fisik menjadi 4 kondisi agar stok cacat tidak terpakai produksi atau terkirim ke customer:

| Kondisi Stok | Arti Operasional | Bisa Dipakai Produksi / Dikirim? |
| :--- | :--- | :--- |
| **`OK`** | Stok bagus siap pakai atau siap kirim (**Actual Stock**). | **Ya** |
| **`NG`** | Barang rusak/terkontaminasi (produksi, QC, atau retur). | **Tidak** (tampil di kolom `Stock NG` & antrian `Penanganan NG & Disposal`) |
| **`Hold`** | Barang cacat yang masih bisa diperbaiki (*Rework / Repair*). | **Tidak** (menunggu selesai perbaikan & re-QC) |
| **`Quarantine`** | Barang ditahan menunggu investigasi QC / klaim supplier atau customer. | **Tidak** (terkunci sampai keputusan disposisi selesai) |

---

## 2. Departemen Marketing & Sales (Penjualan)

**Fokus Tugas:** Mengelola data pelanggan, mengajukan produk baru untuk customer, menerima PO/Forecast, menerbitkan Order Sheet (pemicu MRP/Produksi), serta memantau pengiriman dan penagihan.

### 2.1 Mengelola Master Data Pelanggan & Produk Customer
1. Buka **Customer & Penjualan** → **`Customer`** (`/customer-penjualan/customers`), **`Grup Customer`**, **`Tipe Customer`**, serta **`Salesman`** untuk melengkapi data pelanggan baru.
2. Jika ada item part baru dari customer yang belum terdaftar di sistem:
   - Buka **Lain-lain** → **`Product Requests`** (`/master-data/product-requests`), klik **+ Buat Request Baru**, isi spesifikasi dasar, dan tunggu verifikasi/approval.
   - Setelah *Approved*, klik aksi input ke Master Data Product sehingga masuk ke proses **Approval Master Inventory** (`MDP`).

### 2.2 Input `Forecast`, `PO Customer` & Penerbitan `Order Sheet`
1. **Forecast (Jika diaktifkan):** Buka **Customer & Penjualan** → **`Forecast`** (`/customer-penjualan/penawaran-penjualan`) untuk mencatat proyeksi permintaan pelanggan bulanan/mingguan.
2. **PO Customer:** Buka **`PO Customer`** (`/customer-penjualan/customer-po`), input nomor PO dari customer, tanggal PO, item produk jadi (`FG`), qty pesanan, dan harga jual.
3. **Order Sheet (OS):** Buka **`Order Sheet`** (`/customer-penjualan/sales-order`) → klik tambah baru → tarik item dari **`PO Customer`** yang sudah masuk → tetapkan periode bulan/tahun & tanggal rencana kirim (*delivery date*) → simpan.
   > **Catatan:** **`Order Sheet`** inilah yang menjadi referensi kerja **PPIC** untuk membuat `MRP`, `Work Order`, dan `MPP`.

### 2.3 Penagihan, Piutang & Retur Penjualan
1. Setelah **Gudang WHFG** mengirim barang via **`Surat Jalan`**, bagian admin penjualan membuat faktur melalui:
   - **`Penjualan Via S.J.`** (`/customer-penjualan/penjualan-via-sj`) untuk menagih berdasarkan Surat Jalan terkirim, atau
   - **`Penjualan Via S.O.`** / **`Penjualan Langsung`** sesuai skema transaksi.
2. Gunakan **`Tanda Terima`** dan **`Penagihan Piutang`** untuk dokumentasi tukar faktur.
3. Jika ada pembatalan/pemotongan piutang secara finansial (bukan tukar guling barang fisik), catat di **`Retur Penjualan`** (`/customer-penjualan/retur-penjualan`).
4. Pantau pemenuhan order terhadap kiriman melalui **Manufacturing** → **`OS vs Delivery Matrix`** (`/reports/os-delivery`).

---

## 3. Departemen PPIC & Engineering

**Fokus Tugas:** Menyiapkan Master Engineering (BOM, Mesin, Mold, Work Center), menghitung kebutuhan material (`MRP`), menerbitkan `Work Order` (WO) dan `MPP` (Jadwal Mesin), memantau level stok gudang, serta memimpin `Stock Opname`.

### 3.1 Persiapan Master Engineering & Master Product
1. **Master Data Produk (`Inventory`):** Buka **Persediaan Barang** → **`Inventory`** (`/master-data/products`) untuk cek saldo `OK` dan `Stock NG` di 5 gudang (`MATKOM`, `PROD`, `FG`, `QA`, `CRH`). Untuk mengubah atribut/harga produk existing, edit produk dan isi **Alasan Perubahan** (otomatis masuk tab `Master Inventory` di `Approval Request`).
2. **Mesin, Mold & Work Center:** Pastikan daftar di **Manufacturing** → **`Kategori Mesin`**, **`Daftar Mesin`**, **`Daftar Mold`**, dan **`Work Center`** sudah aktif beserta data kapasitas/UPH.
3. **Bill of Materials (`BOM`):** Buka **Manufacturing** → **`Bill of Materials`** (`/manufacturing/bom`) → buat resep per produk jadi/WIP yang berisi material (`Raw Material`), komponen, material `Crusher`/Regrind (jika memakai biji plastik gilingan), serta rasio *scrap*.

### 3.2 Perhitungan Kebutuhan Material (`MRP`)
1. Buka **Manufacturing** → **`MRP (Material Planning)`** (`/manufacturing/mrp`).
2. Buat dokumen MRP baru dengan memilih sumber permintaan (`Order Sheet` / `Forecast` / manual FG).
3. Sistem otomatis menghitung selisih antara kebutuhan **BOM** dan **Stok Aktual `OK`** di `MATKOM`.
4. Perhatikan opsi **Release PR**:
   - Jika **Aktif**: setelah MRP di-approve, sistem membuat **Permintaan Pembelian (PR)** untuk Purchasing.
   - Jika **Nonaktif**: saat MRP disetujui, sistem langsung mengisi jadwal kedatangan vendor (*Auto-Schedule*) tanpa PR.
5. Ajukan MRP agar diproses pada **Approval Request** (tab **MRP**).

### 3.3 Penerbitan `Work Order` & Penjadwalan Mesin (`MPP`)
1. **Work Order (WO):** Buka **Manufacturing** → **`Work Order`** (`/manufacturing/work-order`), pilih `Order Sheet` & `BOM`, masukkan target qty produksi, lalu simpan.
2. **MPP (Jadwal Mesin):** Buka **Manufacturing** → **`MPP (Jadwal Mesin)`** (`/manufacturing/mpp`):
   - Pilih **Work Order**, tentukan **Mesin**, **Mold**, **Shift**, **Leader Group / Operator**, dan tanggal pelaksanaan.
   - **MPP Baru / Edit Normal:** status awal adalah `Waiting for Approval`. *Work Order tidak dapat dimulai produksi sebelum MPP disetujui.*
   - **Kendala Lapangan:** jika ada mesin rusak mendadak saat berjalan, koordinasi dengan Produksi untuk **Pause Kendala** atau gunakan **Mode Darurat** (perubahan jadwal langsung aktif di lantai produksi sambil mengirim tiket *post-approval* ke atasan).

### 3.4 Pengendalian Stok Gudang & `Stok Opname` (STO)
1. **Monitoring Stok:** Buka **Persediaan Barang** → **`Stok Gudang`** (`/persediaan-barang/stok-gudang`) untuk memantau item **`Under Stock`**, **`Over Stock`**, dan **`Optimal Stock`**, serta tren stok harian per gudang.
2. **Stok Opname (STO):**
   - Buka **Persediaan Barang** → **`Stok Opname`** (`/persediaan-barang/stok-opname`).
   - Pilih tanggal, gudang, dan departemen (filter gudang/kategori dapat dikosongkan bila ingin memuat seluruh item produk).
   - Input qty fisik aktual → simpan draft → lakukan proses **Reconcile** (jika aturan approval STO aktif, ajukan approval terlebih dahulu). *Setelah berstatus Reconciled, dokumen otomatis terkunci agar tidak bisa diedit.*
3. **Laporan Kinerja:** Pantau **`Dashboard Transaksi`**, **`Rekap Rencana & Aktual`**, **`Control Stock WHFG`**, dan **`Achievement Rate (KPI)`** di modul Manufacturing.

---

## 4. Departemen Purchasing (Pembelian)

**Fokus Tugas:** Mengelola pemasok, mengajukan master barang supplier baru, memproses PR menjadi PO, menjadwalkan kedatangan barang dari vendor, serta memproses retur/klaim ke supplier dan pengajuan pembayaran.

### 4.1 Master Data Supplier & Pengajuan Barang Baru
1. Kelola pemasok di **Supplier & Pembelian** → **`Supplier`** (`/supplier-pembelian/suppliers`) dan **`Supplier Group`**, serta syarat pembayaran di **Lain-lain** → **`Syarat Bayar`**.
2. Jika membeli barang baru yang belum ada di sistem:
   - Ajukan melalui **Lain-lain** → **`Product Requests`**, atau tambah/ubah harga multi-supplier di **Persediaan Barang** → **`Inventory`** (akan masuk ke antrian **Approval Request** tab `Master Inventory`).

### 4.2 Proses `PR` → `Purchase Order (PO)` → `Schedule Pengiriman`
1. **Permintaan Pembelian (`PR`):** Buka **Supplier & Pembelian** → **`Permintaan Pembelian`** (`/budgeting/purchase-request`) untuk meninjau PR dari PPIC/MRP atau membuat PR baru sesuai budget departemen. Gunakan **`Tutup PR`** bila sisa PR tidak dilanjutkan.
2. **Purchase Order (`PO`):** Buka **`Purchase Order`** (`/supplier-pembelian/purchase-order`), tarik item dari PR yang disetujui, pilih supplier, harga beli, PPN/PPH, dan tanggal kirim. Gunakan **`Tutup Pending PO`** bila ada sisa PO yang dibatalkan.
3. **Schedule Pengiriman Vendor:** Buka **Manufacturing** → **`Schedule Pengiriman`** (`/persediaan-barang/schedule-vendor`) untuk mengatur tanggal & jumlah pengiriman parsial dari vendor agar Gudang Material siap menerima barang.

### 4.3 Klaim Vendor (`Vendor Claim`) & Retur ke Supplier
1. Jika Gudang/Produksi/QC menemukan material atau komponen reject dari supplier (status `Quarantine` di `MATKOM`):
   - Tinjau daftar klaim di **`Quality Control & QC Gate`** tab **`Vendor Claims`** atau **`Penanganan NG & Disposal`**.
   - Proses pengembalian barang ke supplier melalui **Supplier & Pembelian** → **`Retur PB`** (`/supplier-pembelian/retur-pb`) atau **`Retur Pembelian`** (`/supplier-pembelian/retur-pembelian`) agar stok `Quarantine`/`NG` berkurang dan nilai tagihan/hutang supplier terpotong otomatis.

### 4.4 Faktur Pembelian & Pengajuan Pembayaran ke Finance
1. Setelah barang diterima oleh Gudang via `Terima Barang` (BPB), buat tagihan pembelian di **`Pembelian dari PO`** (`/supplier-pembelian/faktur`), atau **`Pembelian Langsung`** untuk pembelian non-PO, serta **`Biaya Impor V.2`** jika transaksi impor.
2. Ajukan jadwal pembayaran tagihan ke Finance melalui **`Pengajuan Pembayaran`** (`/supplier-pembelian/pengajuan-pembayaran`).

---

## 5. Departemen Gudang Material & Komponen (`WHIN` / `MATKOM`)

**Fokus Tugas:** Menerima kedatangan bahan baku/komponen, memisahkan kondisi fisik saat penerimaan, mengeluarkan bahan ke lantai produksi, menerima retur sisa/NG dari produksi, dan menerima material hasil Crusher.

### 5.1 Penerimaan Barang Masuk dari Supplier (`Terima Barang` / `by Schedule`)
1. Buka **Supplier & Pembelian** → **`Terima Barang`** (`/supplier-pembelian/penerimaan-barang`) atau **Manufacturing** → **`Penerimaan dari Schedule`** (`/persediaan-barang/penerimaan-by-schedule`).
2. Pilih **PO / Schedule Vendor** yang datang, lalu input jumlah yang diterima berdasarkan kondisi pemeriksaan fisik:
   - **Qty `OK`:** menambah Actual Stock di `MATKOM` (siap dikirim ke Produksi).
   - **Qty `NG` / `Quarantine`:** masuk ke saldo NG/Karantina `MATKOM` (tidak bercampur dengan stok `OK`) dan otomatis memicu tiket **`Vendor Claim`** & **`NG Disposal`**.
3. Cetak bukti penerimaan (BPB) jika diperlukan menggunakan tombol **Print**.

### 5.2 Pengeluaran Bahan Baku ke Lantai Produksi (`Realisasi Bahan Baku`)
1. Buka **Persediaan Barang** → **`Realisasi Bahan Baku`** (`/persediaan-barang/realisasi-bahan-baku`) (juga dapat diakses dari modul Manufacturing).
2. Pada tab **`Realisasi`**:
   - Klik buat pengeluaran baru → pilih **Work Order** aktif → sistem menampilkan kebutuhan material sesuai BOM dan saldo `OK` tersedia di `MATKOM`.
   - Lakukan verifikasi/scan barcode lot bila diperlukan, lalu klik proses/kirim agar terbentuk dokumen transfer ke Produksi (`STORE_TO_PROD`).
3. Pada tab **`Replacement`** (Permintaan Pengganti):
   - Jika Produksi mengembalikan **Component Reject** atau **Material Kontaminasi** dan meminta pengganti, proses pengiriman material pengganti `OK` dari tab ini agar jalur produksi tidak berhenti.

### 5.3 Penerimaan Retur Produksi & Hasil Crusher ke `MATKOM`
1. **Retur dari Produksi (`Produksi ke MATKOM`):** Buka **Manufacturing** → **`Produksi ke MATKOM`** (`/persediaan-barang/penerimaan-retur-produksi`) untuk menerima kembali pengembalian bahan dari lantai produksi sesuai status fisiknya (`OK` untuk sisa bagus, `NG` untuk kontaminasi, `Quarantine` untuk component reject).
2. **Material Hasil Gilingan (`Crusher ke MATKOM`):** Buka **Manufacturing** → **`Crusher ke MATKOM`** (`/persediaan-barang/penerimaan-crusher`).
   - Tab **Transfers:** menerima/mencatat masuknya material `Regrind / Crusher` berstatus `OK` ke `MATKOM`.
   - Tab **Crusher Logs:** memantau riwayat konversi part NG menjadi material Crusher beserta bobot (Kg), nilai material, dan *yield loss*.

### 5.4 Penyesuaian Stok, `Stock Request` & Audit Stok
- Gunakan **`Stock Request`** untuk permintaan pemindahan barang antar-unit, **`Penyesuaian Stok`** untuk koreksi selisih yang disetujui, serta **`Stok Opname`** secara berkala.
- Untuk mengecek riwayat keluar-masuk per item, buka **`Inventory`** (`/master-data/products`) → klik baris barang → lihat **Kartu Stok** & **Distribusi Stock NG per Gudang**.

---

## 6. Departemen Produksi (Operator, Leader Group & Supervisor)

**Fokus Tugas:** Menjalankan Work Order sesuai jadwal MPP, menerima bahan baku di lantai produksi, mencatat output mesin (`OK` & `NG`), mengelola kendala mesin, melakukan repair barang `Hold`, serta menyerahkan hasil ke QC Gate.

### 6.1 Cek Jadwal Kerja & Terima Bahan Baku dari Gudang
1. Buka **Manufacturing** → **`MPP (Jadwal Mesin)`** (`/manufacturing/mpp`) atau **`Daily Production Board`** (`/manufacturing/daily-board`) untuk melihat target produksi, mesin, mold, dan operator per shift.
2. **Terima Bahan di Lantai Kerja:** Buka **Manufacturing** → **`Serah-Terima Produksi`** (`/manufacturing/transfer-produksi`) pada **Tab Store ke Produksi**:
   - Pilih kiriman dari `MATKOM`, centang *checksheet* kondisi kemasan, label, dan jumlah terima, isi nama penerima & shift, lalu konfirmasi penerimaan agar bahan masuk ke stok `PROD`.

### 6.2 Menangani Kendala Mesin di `MPP`
Jika terjadi kendala mesin/mold saat eksekusi di lapangan:
- **Pause Kendala:** Di halaman detail `MPP` (`/manufacturing/mpp/[id]`), klik **Pause Kendala** dan pilih alasan kendala (*tanpa perlu menunggu approval*).
- **Pindah Mesin Mendadak (`Mode Darurat`):** Jika jadwal harus langsung pindah mesin agar line tetap jalan, edit `MPP`, aktifkan toggle **Mode Darurat**, pilih kendala dan tandai mesin lama sebagai *Maintenance* bila perlu → jadwal baru langsung aktif sambil mengirim *post-approval* ke atasan.

### 6.3 Input Hasil Produksi (`Realisasi Hasil Produksi`)
1. Buka **Manufacturing** → **`Realisasi Hasil Produksi`** (`/manufacturing/realisasi-produksi`).
2. Pada tab **Jadwal Aktif**, klik input hasil pada baris MPP/WO yang sedang berjalan:
   - Masukkan **Qty `OK`** (menambah stok `OK` WIP di gudang `PROD`).
   - Masukkan **Qty `NG`** jika ada part reject/runner/cacat, pilih **Kategori / Jenis NG**, serta isi komponen insert molding yang ikut NG (bila proses insert molding).
   - **Opsi Langsung ke Crusher:** jika barang NG langsung digiling di tempat, centang opsi *Langsung Proses ke Crusher* dan pilih material Regrind hasilnya + berat (Kg). Jika tidak dicentang, sistem otomatis membuat tiket di antrian `Penanganan NG & Disposal`.
3. Pantau hasil yang sudah diinput pada tab **Riwayat Output** untuk melihat status verifikasi QC (`WIP`, `Verified_QC`, `PENDING_REPAIR`, atau status tiket `NG Disposal`).

### 6.4 Retur Material Bermasalah, `Rework` & Serah-Terima ke QC
1. **Retur Material / Komponen ke `MATKOM`:** Jika selama proses ditemukan resin terkontaminasi atau komponen supplier reject, buka **`Produksi ke MATKOM`** (`/manufacturing/retur-material-matkom` atau menu transfer terkait) → pilih WO → pilih kondisi:
   - **`OK`** (Sisa Bagus),
   - **`NG`** (Material Kontaminasi), atau
   - **`Quarantine`** (Component Reject — centang **Minta Pengganti** agar `MATKOM` mengirim komponen baru).
2. **Perbaikan Barang `Hold` (Rework):** Buka **`Serah-Terima Produksi`** tab **Terima Rework (`QC → PROD`)** untuk menerima barang yang perlu diperbaiki, kerjakan perbaikan, lalu kirim hasil perbaikan agar dicek ulang oleh QC.
3. **Serah-Terima ke QC Gate:** Gunakan **`Serah-Terima Produksi`** tab **Produksi ke QC** (`PROD_TO_QC`) saat batch produksi selesai untuk diserahkan ke tim Quality Control.

---

## 7. Departemen Quality Control (`QC` / `QA`)

**Fokus Tugas:** Melakukan inspeksi di QC Gate (menentukan lolos `WIP → SFG` atau reject), menindaklanjuti seluruh tiket NG (`Crusher`, `Rework`, `Disposal`, `Vendor Claim`), serta menginvestigasi klaim customer (`SJ Balikan`).

### 7.1 Pemeriksaan Hasil Produksi di `Quality Control & QC Gate`
Buka **Manufacturing** → **`Quality Control & QC Gate`** (`/manufacturing/qc-gate`):
1. **Tab Realisasi Output Mesin (`WIP → SFG`):**
   - Klik periksa pada batch output mesin yang menunggu QC.
   - Centang daftar periksa kualitas (*Appearance, Dimension, Weight, Flash Free, Bubble Free*).
   - **Pecah Batch Campuran (OK & NG):** Anda dapat menginput **Qty Lolos (`OK`)** sekaligus **Qty Cacat (`NG`)** dalam satu pemeriksaan.
     - Jika ada konversi nama item dari WIP menjadi **Semi Finished Goods (SFG)**, pilih produk `SFG` tujuan.
     - Untuk **Qty `NG`**, tentukan tindakannya: **Antrian Crusher** / **Langsung Crusher (Material Regrind)**, **Rework / Hold** (`NG_REPAIRABLE`), atau **Disposal**.
2. **Tab Serah-Terima `PROD → QC`:** Verifikasi dokumen transfer fisik dari Produksi (`qty_received` vs `qty_rejected`) agar saldo tercatat akurat.
3. **Tab Kirim ke WHFG (`QC → FG`):** Setelah lolos inspeksi final QC, kirim batch `SFG`/`OK` menuju Gudang Finished Goods (`WHFG`).

### 7.2 Penyelesaian Antrian NG (`Penanganan NG & Disposal`)
1. Buka **Manufacturing** → **`Penanganan NG & Disposal`** (`/manufacturing/ng-disposal`) (atau melalui tombol **Kelola & Selesaikan NG / Crusher** di halaman Master `Inventory`).
2. Setiap tiket NG mencatat sumber (`Produksi`, `QC Gate`, `Customer Claim`, `Vendor Claim`, `Gudang`), qty NG, dan total nilai Rp-nya.
3. Pilih aksi penyelesaian pada tiket yang berstatus `Pending` / `In_Progress`:
   - **Kirim ke Crusher (`Sent_To_Crusher`):** input hasil timbangan material gilingan (*Regrind*, Kg) dan pilih material Crusher tujuan. Sistem otomatis mengurangi `Stock NG`, menambah stok `OK` Material Crusher ke `MATKOM`, menghitung nilai material hasil giling, serta selisih nilainya (*yield loss*).
   - **Rework / Repair (`Rework`):** pindahkan barang ke kondisi `Hold` untuk diperbaiki Produksi; bila selesai dan bagus, ubah menjadi **Lolos Ulang (`Released_OK`)**.
   - **Disposal (`Disposed`):** pemusnahan total barang NG yang tidak dapat didaur ulang.
   - **Vendor Claim (`Returned_To_Vendor`):** koordinasi retur komponen cacat ke supplier bersama Purchasing/MATKOM.

### 7.3 Investigasi Klaim Customer (Hasil `SJ Balikan`)
1. Buka **`Quality Control & QC Gate`** tab **`Customer Claims`** (atau dari antrian transfer `FG_TO_QC_CLAIM`).
2. Periksa fisik barang retur kiriman customer dari Karantina `WHFG`, lalu putuskan apakah:
   - **Lolos Ulang (`OK`):** dikembalikan ke Actual Stock `WHFG`.
   - **Repair (`Rework`):** dikirim ke kondisi `Hold` Produksi untuk perbaikan.
   - **NG Total:** diproses ke **Crusher** atau **Disposal**.
3. Pantau tren kecacatan melalui **`Rekap NG / Reject`** (`/reports/rekap-ng`).

---

## 8. Departemen Gudang Finished Goods (`WHFG`)

**Fokus Tugas:** Menerima barang jadi dari QC Gate masuk ke stok `WHFG`, menyiapkan & menerbitkan Surat Jalan pengiriman ke customer, menangani SJ Balikan NG beserta Tukar Guling, serta menjaga level stok WHFG.

### 8.1 Penerimaan Barang Jadi dari QC (`QC Gate ke FG`)
1. Buka **Manufacturing** → **`QC Gate ke FG`** (`/persediaan-barang/penerimaan-fg`).
2. Pada filter status `Verified_QC`, klik terima pada batch yang sudah lolos cek Quality Control.
3. Masukkan qty diterima (`OK`) lalu konfirmasi → barang resmi berstatus **Finished Goods (`FG`)** dan menambah **Actual Stock `WHFG`**.

### 8.2 Pengiriman Barang ke Customer (`Surat Jalan`)
1. Buka **Customer & Penjualan** → **`Surat Jalan`** (`/customer-penjualan/surat-jalan`).
2. Klik buat Surat Jalan baru, pilih **Customer**, **Order Sheet / PO Customer** referensi, **Driver**, **No. Kendaraan**, dan **Tanggal Kirim**.
3. Pastikan qty yang dikirim tidak melebihi saldo **Actual Stock `OK` di `WHFG`** (stok `Quarantine`/`Hold`/`NG` tidak dapat dipilih).
4. Simpan dan cetak **Surat Jalan** (DO) menggunakan tombol **Print**.

### 8.3 Penanganan Barang Balikan NG & Tukar Guling (`Surat Jalan Balikan`)
Jika saat pengiriman atau penerimaan di customer ditemukan barang NG dan barang tersebut harus ditarik kembali:
1. Buka **Persediaan Barang** → **`Surat Jalan Balikan`** (`/persediaan-barang/sj-balikan`) (atau **`Retur Surat Jalan`**).
2. Klik buat baru, pilih **Nomor Surat Jalan asal**, isi nama sopir, no. kendaraan, tanggal balik, dan centang bukti cap/tanda tangan customer.
3. Input **Qty Balikan NG** per item:
   - **Otomatis Masuk Karantina `WHFG`:** barang retur tidak bercampur dengan stok siap jual (`OK`), melainkan masuk kondisi `Quarantine` di `WHFG` dan membentuk tiket `Customer Claim` + `NG Disposal`.
   - **Opsi Tukar Guling:** jika customer langsung dikirimkan barang pengganti, centang/aktifkan **Tukar Guling** dan isi qty pengganti → sistem otomatis memotong stok `OK` `WHFG` dan menerbitkan **Surat Jalan Tukar Guling (`DO-TG/...`)** tanpa menggandakan tagihan penjualan.
   - **Transfer ke Quality:** aktifkan opsi transfer ke QC agar tim Quality Control langsung menginvestigasi barang karantina melalui menu **`Customer Claim ke FG`** (`/persediaan-barang/customer-claim-fg`).

### 8.4 Pengawasan Stok WHFG
- Pantau batas Min/Max stok barang jadi serta jumlah stok `NG`/`Quarantine` di **`Control Stock WHFG`** (`/reports/control-stock-whfg`) dan lakukan **`Stok Opname`** secara berkala.

---

## 9. Departemen Finance, Accounting & Budgeting

**Fokus Tugas:** Mengelola COA, anggaran departemen, rekening kas/bank, pembayaran utang (AP), penerimaan piutang (AR), jurnal umum/otomatis di General Ledger, dan penyusunan Laporan Keuangan.

### 9.1 Pengaturan Master Akuntansi, Pajak & Budgeting
1. **Master Akuntansi:** Buka **General Ledger** → **`Akun GL`**, **`GL Kategori`**, **`Departemen`**, **`Cost Center`**, dan **`G.L. Template`**. Pastikan kode pajak aktif di **Lain-lain** → **`Daftar PPH`** & **`Daftar Tipe PPN`**, serta kurs di **Pengaturan** → **`Currencies`**.
2. **Anggaran (`Budgeting`):**
   - Kelola anggaran per departemen dan cost center pada **General Ledger** → **`Budgeting`** dan **`Budgeting Cc.`**.
   - Pantau serapan anggaran melalui **`Dashboard Budgeting`** (`/budgeting/dashboard`) dan **Lain-lain** → **`Update Actual`**.

### 9.2 Operasional Kas/Bank, Hutang (`AP`) & Piutang (`AR`)
1. **Kas & Bank:** Buka **Kas/Bank** → **`Daftar Kas & Bank`** (pengaturan rekening terkait COA GL), catat pemasukan/pengeluaran non-dagang di **`Transaksi Kas`**, mutasi antar-rekening di **`Transfer Kas`**, serta pencocokan mutasi bank di **`Rekonsiliasi Bank`**.
2. **Pembayaran Utang (`AP`):** Tinjau pengajuan bayar dari Purchasing pada **Supplier & Pembelian** → **`Pengajuan Pembayaran`**, lalu eksekusi pembayaran di **`Pelunasan Utang`** (`/supplier-pembelian/pelunasan-hutang`) dan pantau di **`Transaksi A.P.`**.
3. **Penerimaan Piutang (`AR`):** Catat pembayaran masuk dari customer pada **Customer & Penjualan** → **`Penerimaan Piutang`** (`/customer-penjualan/penerimaan-piutang`) dan pantau di **`Transaksi A.R.`**.

### 9.3 Pemeriksaan `General Ledger` & `Daftar Laporan`
1. **Jurnal & Buku Besar:** Buka **General Ledger** → **`Transaksi G.L.`** (`/general-ledger/transaksi-gl`).
   - Tab **Journals:** melihat jurnal otomatis yang terbentuk dari pembelian, penjualan, kas/bank, stok, maupun membuat jurnal koreksi manual (sistem memvalidasi `Debit == Kredit`).
   - Tab **Buku Besar:** memilih akun COA & rentang tanggal untuk melihat saldo awal, mutasi, dan saldo berjalan.
2. **Pusat Laporan:** Buka **Daftar Laporan** → **`Laporan Keuangan`** (`/reports/keuangan` — Laba Rugi, Neraca, Neraca Saldo, Arus Kas, Rasio Keuangan), **`Laporan Stok`**, **`Laporan Penjualan`**, **`Purchase Request Report`**, dan **`Master Budget Report`**.

---

## 10. Departemen HRD & IT Administrator (`User Security` & `Pengaturan`)

**Fokus Tugas:** Mengelola data karyawan dan shift (HRD), serta mengelola user login, peran/hak akses, konfigurasi approval lintas menu, dan pemeliharaan sistem (IT Admin).

### 10.1 HRD — Data Karyawan & Daftar Shift
1. **Data Karyawan:** Buka **User Security** → **`Data Karyawan`** (`/settings/karyawan`) untuk menambah/memperbarui NIK, nama lengkap, jabatan, departemen, status kontrak, dan status aktif karyawan (data karyawan ini digunakan sebagai pilihan operator/leader di modul Produksi).
2. **Daftar Shift:** Buka **User Security** → **`Daftar Shift`** (`/lain-lain/daftar-shift`) untuk mengatur nama shift dan jam kerja standar yang dipakai pada `MPP` dan pencatatan hasil produksi.

### 10.2 IT Admin — User, Department, Roles & Permissions
1. **Users & Department:** Buka **User Security** → **`Users & Department`** (`/settings/users`):
   - Kelola tab **Users** (buat akun login, tetapkan departemen & role), **Departments**, **Jabatans**, dan **Product Groups**.
2. **Roles Managements & Permissions:**
   - Buka **`Roles Managements`** (`/settings/roles`) untuk membuat peran per departemen (misalnya *PPIC*, *Gudang Incoming*, *WHFG*, *Produksi*, *Quality*, *Purchasing*, *Marketing*, *Finance*, *Direksi*).
   - Atur izin akses spesifik per menu/tombol melalui **`Permissions`** (`/settings/permissions`) agar setiap departemen hanya melihat modul sesuai tugasnya.
3. **Pengaturan Sistem & Audit Teknis:**
   - Gunakan **Pengaturan** → **`Konfigurasi Umum`**, **`Pengaturan Cetakan`**, **`Units`**, dan **`Profil Perusahaan`** (`/settings/company`).
   - Gunakan **User Security** → **`Activity Log`** dan **`Error Logs`** hanya oleh IT Administrator untuk pelacakan audit teknis sistem.

### 10.3 Konfigurasi `Approval Rules` (Berbasis Menu ERP)
1. Buka **User Security** → **`Approval Rules`** (`/settings/approval`).
2. **Tab Types (Jenis Approval):** Klik tambah/edit, cukup pilih **Menu ERP** (misalnya *Inventory — Penambahan Produk Baru (MDP)*, *Inventory — Perubahan Data Produk*, *MRP*, *MPP*, atau *Stok Opname*). Kode, tabel target, dan pemicu otomatis terisi mengikuti menu tersebut.
3. **Tab Rules (Aturan Level):** Tentukan **Departemen/Pemohon**, susunan **Level 1, Level 2, dst.**, serta **Approver Cadangan** pada level yang sama (*cukup salah satu approver pada level tersebut menyetujui agar proses lanjut*).

---

## 11. Top Management / Direksi (Approver & Monitoring Eksekutif)

**Fokus Tugas:** Meninjau dan menyetujui/menolak pengajuan penting lintas departemen serta memantau KPI operasional, stok, dan keuangan secara keseluruhan.

### 11.1 Melakukan Review & Keputusan di `Approval Request`
1. Klik tombol melayang **Approval** di kanan atas (atau buka **User Security** → **`Approval Request`** `/budgeting/approval-request`).
2. Pilih tab antrian persetujuan sesuai kategori:
   - **`Master Budget`** / **`Purchase Request`** / **`Target Sales`**
   - **`Product Request`** (verifikasi usulan produk baru)
   - **`Master Inventory`** (menampilkan penambahan produk baru `MDP` sekaligus perubahan produk existing lengkap dengan 13 atribut produk serta perbandingan nilai *Lama vs Baru*)
   - **`MPP (Produksi)`** (jadwal mesin baru, edit normal, dan tiket bertanda **`[DARURAT / POST-APPROVAL]`** bila ada perpindahan mesin darurat di lantai produksi)
   - Tab **Dinamis Lainnya** (misalnya `STO` / `MRP` sesuai `Approval Rules` aktif)
3. Klik ikon detail untuk meninjau rincian item/alasan, lalu klik **Approve** (Setujui) atau **Reject** (Tolak beserta alasan). Untuk proses cepat beberapa item sekaligus, tersedia saklar **Approve Langsung**.

### 11.2 Monitoring Eksekutif Lintas Modul
1. **`Dashboard`** (`/dashboard`): Pantau kartu **Monitoring Real-Time Lintas Modul** (*Stok OK & NG*, *Pembelian & AP*, *Penjualan & AR*, *Produksi & QC*, *Kas/Bank*, dan *Approval Queue*).
2. **`Dashboard Transaksi`** (`/manufacturing/dashboard-transaksi`) & **`Daily Production Board`**: Pantau target vs aktual produksi, *First Pass Yield*, status mesin, dan antrian QC Gate.
3. **`Dashboard Budgeting`** & **`Daftar Laporan`**: Pantau serapan budget departemen, **`Achievement Rate (KPI)`**, **`Rekap NG / Reject`**, **`Laporan Stok`**, **`Laporan Penjualan`**, dan **`Laporan Keuangan`** (Laba Rugi, Neraca, Arus Kas).

---

> **Ringkasan Alur Kerja Lintas Departemen (End-to-End):**
> `Marketing (PO Customer & Order Sheet)` → `PPIC (BOM, MRP, WO & MPP)` → `Purchasing (PO & Schedule)` → `Gudang MATKOM (Terima BPB OK/NG & Keluarkan Bahan)` → `Produksi (Eksekusi Mesin & Output OK/NG)` → `QC Gate (Cek WIP→SFG & Penanganan NG/Crusher)` → `Gudang WHFG (Terima FG, Surat Jalan & SJ Balikan)` → `Finance & Direksi (Budget, AP/AR, GL, Laporan & Approval)`.
