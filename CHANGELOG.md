# Changelog — ERP System EPU

Catatan lengkap seluruh riwayat pembaruan, perbaikan bug, perubahan database, dan penambahan fitur pada repositori `erp-system` (`erp-next` & `erp-express`).

> **Aturan Pembaruan:** Setiap ada update, perbaikan, atau penambahan fitur baru, catatan perubahan **wajib** ditambahkan ke file ini sebelum menyelesaikan pekerjaan (mengikuti aturan workspace di [GEMINI.md](./GEMINI.md)).

---

## [2026-12-29]

### Perbaikan Posisi Portal `ProductSearchDropdown` & Aturan Wajib Push ke GitHub
- **Frontend ([ProductSearchDropdown.tsx](./erp-next/src/components/ui/ProductSearchDropdown.tsx)):**
  - Mengubah state awal `coords` dari `{ left: 0, ... }` menjadi `null`, menghitung koordinat secara sinkron saat tombol trigger diklik serta di `useLayoutEffect` (sebelum browser *paint*), dan menunda render portal sampai `coords !== null` sehingga dropdown **tidak lagi muncul dari kiri lalu bergerak/melompat** ke posisi input.
  - Menghapus animasi `animate-in fade-in zoom-in-95` pada panel portal agar tidak menimbulkan pergeseran posisi dari sudut kiri atas.
- **Konfigurasi ([GEMINI.md](./GEMINI.md)):**
  - Menambahkan aturan wajib agar setiap perubahan di-commit (bersama `CHANGELOG.md`) dan di-push ke GitHub (`origin/main`) setelah verifikasi.

### Perbaikan Duplicate Key `ProductSearchDropdown`, Loop Polling Notifikasi Approval, N+1 Query & Log `[DB DEBUG]`
- **Frontend:**
  - [ProductSearchDropdown.tsx](./erp-next/src/components/ui/ProductSearchDropdown.tsx): Melakukan deduplikasi daftar produk berdasarkan `id` (`uniqueProducts` via `useMemo`) dan menggunakan *composite key* `${p.id}-${idx}` agar peringatan React `Encountered two children with the same key` (70 issues pada console browser) tidak pernah terjadi meskipun menerima baris produk duplikat dari API.
  - [usePermission.ts](./erp-next/src/hooks/usePermission.ts): Menambahkan perbandingan string JSON sebelum memanggil `setUser` pada `loadUserFromStorage` dan `syncPermissions` agar referensi objek `user` tetap stabil dan tidak memicu *re-render* / *re-fetch* berulang di setiap perpindahan halaman.
  - [FloatingApprovalButton.tsx](./erp-next/src/components/ui/FloatingApprovalButton.tsx): Mengganti dependency `useEffect` dari `[user, pathname]` ke `activeUserId` (`user?.id`) + `fetchNotifications` stabil, menambahkan `inFlightRef` guard & jeda minimum 15 detik (`lastFetchAtRef`), menaikkan interval polling dari 20 detik menjadi 60 detik (dijeda saat tab tersembunyi via `visibilityState`), melewati fetch untuk akun Admin / halaman `/login`, serta memicu refresh instan saat tombol **Approval** dibuka atau event `auth-change`.
- **Backend:**
  - [approvalController.js](./erp-express/src/controllers/approvalController.js): Menghilangkan *N+1 query storm* pada `getNotifications` dengan melakukan batch lookup referensi dokumen sumber (`WHERE id IN (...)` dikelompokkan per tabel hasil validasi `schemaMap`) serta batch fetch `approval_request_logs` (`WHERE approval_request_id IN (...)`) dalam satu query.
  - [approvalService.js](./erp-express/src/services/approvalService.js): Memperpanjang `SCHEMA_CACHE_TTL_MS` dari 60 detik menjadi 10 menit untuk mengurangi query berulang ke `INFORMATION_SCHEMA.COLUMNS`.
  - [db.js](./erp-express/src/config/db.js): Membatasi log `[DB DEBUG]` / `[DB DEBUG CONN]` agar hanya tampil saat `process.env.DB_DEBUG === 'true'` sehingga terminal backend tidak dibanjiri trace SQL rutin (log error tetap aktif penuh).

### Portal Dropdown Produk `Finished Goods` di Forecast & PO Customer, serta `Target Qty` Read-Only & Filter Jabatan di MPP
- **Frontend:**
  - [ProductSearchDropdown.tsx](./erp-next/src/components/ui/ProductSearchDropdown.tsx): Merender panel dropdown melalui React `createPortal(..., document.body)` dengan posisi `fixed` (auto-flip ke atas saat ruang bawah sempit, auto-reposisi saat scroll/resize), membaca label kategori baik dari `category.category_name` maupun `category_name` datar, dan merapikan tata letak agar **tidak pernah terputus/terpotong** di dalam tabel `overflow-x-auto` maupun modal.
  - [penawaran-penjualan/page.tsx](./erp-next/src/app/(admin)/customer-penjualan/penawaran-penjualan/page.tsx) (Sales Forecast) & [customer-po/page.tsx](./erp-next/src/app/(admin)/customer-penjualan/customer-po/page.tsx) (PO Customer): Memfilter pilihan produk agar **hanya menampilkan kategori `Finished Goods`** (`category_id = 39`, `parent_only = true`).
  - [mpp/page.tsx](./erp-next/src/app/(admin)/manufacturing/mpp/page.tsx):
    - Mengubah field **`Target Qty (Pcs)`** / **`Target Qty / Shift (Pcs)`** pada modal **Buat MPP** menjadi **`readOnly` & `disabled`** (otomatis dihitung dari `UPH × Jam Kerja Shift`).
    - Memfilter dropdown karyawan berdasarkan kolom **`employees.jabatan`**: **Leader Shift** hanya menampilkan **`Leader`** (10), **SPV Produksi Shift** hanya **`Supervisor`** (4), dan **Operator Pelaksana** hanya **`Operator`** (207) pada mode 1 Shift, 3 Shift, maupun modal Edit MPP.

---

## [2026-12-28]

### Sinkronisasi Master Data `Daftar Shift` dengan MPP & Pilihan Jam Kerja (`7 Jam Efektif` / `8 Jam Overlaps`)
- **Database & Migrasi ([add_shift_working_hours_fields.js](./erp-express/src/migrations/add_shift_working_hours_fields.js)):**
  - Menambahkan kolom `effective_hours` (`7.00`), `non_effective_hours` (`8.00`), dan `default_work_hour_type` (`'7_efektif' | '8_overlaps'`) pada tabel `shifts`, serta otomatis menandai shift yang mengandung kata `overlap` (`Shift 1 Overlaps`) sebagai `'8_overlaps'`.
- **Backend ([shiftController.js](./erp-express/src/controllers/shiftController.js)):**
  - Memperbarui `createShift` dan `updateShift` agar menyimpan dan memperbarui `effective_hours`, `non_effective_hours`, dan `default_work_hour_type`.
- **Frontend:**
  - [daftar-shift/page.tsx](./erp-next/src/app/(admin)/lain-lain/daftar-shift/page.tsx): Menambahkan input **Jam Kerja Efektif (Jam)**, **Jam Non-Efektif / Overlaps (Jam)**, pilihan **Default Pilihan Jam Kerja di MPP**, serta badge kolom **Pilihan Jam (Efektif / Overlaps)** pada tabel Daftar Shift.
  - [mpp/page.tsx](./erp-next/src/app/(admin)/manufacturing/mpp/page.tsx): Mengambil daftar shift langsung dari `GET /shifts` (termasuk `Shift 1 Overlaps` dan shift baru lainnya), mengubah `Jam Kerja Shift` dari terkunci menjadi dropdown **`7 Jam (Efektif)`** / **`8 Jam (Overlaps)`** yang otomatis menghitung ulang `Target Qty` & `Total Jam (3 Shift)` (`21 Jam` atau `24 Jam`), serta menyinkronkannya ke payload & modal Edit MPP.

### Standarisasi Satuan Hasil Mixing menjadi `KG` & Search Dropdown Produk Mixing
- **Frontend ([realisasi-bahan-baku/page.tsx](./erp-next/src/app/(admin)/persediaan-barang/realisasi-bahan-baku/page.tsx)):**
  - Mengubah satuan tampilan **Qty Hasil Mixing**, ringkasan **Total Input / Output / Susut**, tabel **Riwayat Batch Mixing (PREP)**, dan **Modal Detail Batch Mixing** menjadi **`KG`**.
  - Mengganti dropdown `<select>` **`Produk Material Mixing *`** dengan komponen searchable **`ProductSearchDropdown`** agar mudah dicari berdasarkan kode atau nama produk.

### Riwayat & Modal Detail untuk `Preparation & Mixing`, `Incoming → PREP`, dan `PREP → PROD`
- **Frontend ([realisasi-bahan-baku/page.tsx](./erp-next/src/app/(admin)/persediaan-barang/realisasi-bahan-baku/page.tsx)):**
  - **Tab 2 (`Preparation & Mixing`):** Menjadikan tabel **Riwayat Batch Mixing (PREP)** dapat diklik untuk membuka modal **Detail Batch Mixing** (ref, WO, produk hasil, output, *yield loss*, daftar bahan asal beserta supplier & qty dipakai, catatan, status), serta menambahkan tabel **Riwayat Penerimaan `INCOMING_TO_PREP`** lengkap dengan tombol **`Detail`**.
  - **Tab 3 (`Kirim PREP → PROD`):** Menambahkan tabel **Riwayat Pengiriman `PREP → PROD`** beserta modal **Detail Transfer** (ref, WO, status `In_Transit` / `Received`, pengirim/penerima & tanggal, rincian item `qty_sent` / `qty_received` / `qty_rejected`, supplier, dan catatan).
  - Memuat `fetchIncomingToPrepTransfers` & `fetchPrepToProdTransfers` saat halaman dibuka agar badge jumlah transaksi langsung tampil di masing-masing tab.

### Integrasi Penuh Alur 2-Langkah Kirim → Terima (CheckSheet) & Gudang Logis `QC` (`WH 7`)
- **Database & Migrasi:**
  - Migrasi [add_qc_warehouse_and_2step_handover.js](./erp-express/src/migrations/add_qc_warehouse_and_2step_handover.js): Menambahkan gudang logis **`QC` (`id=7`, `code='007'`, `Gudang QC Gate`)** agar stok `SFG Produksi` dan `SFG QC` terpisah secara fisik dan audit.
- **Backend:**
  - [manufacturingController.js](./erp-express/src/controllers/manufacturingController.js):
    - `releaseMaterialIssuance`: Saat tujuan ke **`PREP`**, stok dipotong dari `MATKOM Incoming (1)` dan membuat dokumen `internal_transfers` (`INCOMING_TO_PREP`, `status='In_Transit'`) dengan `supplier_id` terjaga — stok **belum** masuk ke `PREP (6)` sebelum CheckSheet diverifikasi.
    - `dispatchPrepToProd`: Stok dipotong dari `PREP (6)` dan membuat `internal_transfers` (`PREP_TO_PROD`, `status='In_Transit'`) — stok **belum** masuk ke `PROD (2)` sebelum CheckSheet diverifikasi.
  - [internalTransferController.js](./erp-express/src/controllers/internalTransferController.js):
    - `getTransfers` mendukung filter multi `transfer_type` dipisahkan koma (mis. `PREP_TO_PROD,STORE_TO_PROD`).
    - `receiveTransfer`: Untuk `PREP_TO_PROD` stok masuk ke `PROD (2)` dengan `supplier_id = NULL` (agar *backflush* konsisten); untuk `PROD_TO_QC` otomatis memperbarui `production_outputs` menjadi `status='WIP_RECEIVED_QC'` dan `qty_received`/`qty_ok` mengikuti qty fisik yang diterima QC.
  - [productionController.js](./erp-express/src/controllers/productionController.js):
    - `getProductionOutputs`: Menyertakan `qc_transfer_id`, `qc_transfer_ref`, dan `qc_transfer_status` dari `internal_transfers` (`PROD_TO_QC`).
    - `receiveProductionOutput`: Untuk `qtyOk > 0`, otomatis membuat dokumen `internal_transfers` (`PROD_TO_QC`, `from_warehouse_id=2`, `to_warehouse_id=7`, `status='In_Transit'`) sehingga wajib diterima QC terlebih dahulu sebelum Check Sheet Mutu terbuka.
    - `qcVerification`: Mendukung status `WIP_RECEIVED_QC`, memindahkan/mengonversi stok `WIP → SFG QC` di **`QC (7)`** (fallback `PROD (2)` untuk data lama), dan mencatat `NG`/`Hold` QC Gate di `QC (7)`.
    - `receiveFinishedGoods`: Memotong stok `SFG QC` dari **`QC (7)`** terlebih dahulu (fallback `PROD (2)` untuk data lama) saat masuk ke `WHFG (3)`.
- **Frontend:**
  - [realisasi-bahan-baku/page.tsx](./erp-next/src/app/(admin)/persediaan-barang/realisasi-bahan-baku/page.tsx): Menambahkan panel **Antrean Penerimaan `INCOMING_TO_PREP`** + modal **CheckSheet** di **Tab 2 (`Preparation & Mixing`)** lengkap dengan badge antrean.
  - [penerimaan-material-produksi/page.tsx](./erp-next/src/app/(admin)/manufacturing/penerimaan-material-produksi/page.tsx): Memperbarui query menjadi `PREP_TO_PROD,STORE_TO_PROD` agar tim Produksi memverifikasi CheckSheet untuk pengiriman baru dari `PREP`.
  - [qc-gate/page.tsx](./erp-next/src/app/(admin)/manufacturing/qc-gate/page.tsx): Mengurutkan tab menjadi berurutan (**`1. Penerimaan Produksi (IN)`** → **`2. Output Realisasi (Check Sheet)`** → **`3. Serah Terima ke FG (OUT)`**), mengunci tombol **`Check Sheet`** untuk batch `In_Transit` yang belum dikonfirmasi penerimaannya di Tab 1 (`Terima di Tab 1 →`).

### Perbaikan Guard `categories` di Work Center & Ringkasan Bersih Total 3-Shift MPP
- **Frontend:**
  - [work-center/page.tsx](./erp-next/src/app/(admin)/manufacturing/work-center/page.tsx): Menambahkan *null-safe guard* (`(wc.categories || [])`, `(wc.machines || [])`, fallback `|| 0`) agar halaman tidak crash (`Cannot read properties of undefined (reading 'length')`) ketika `erp-express` belum di-restart.
  - [mpp/page.tsx](./erp-next/src/app/(admin)/manufacturing/mpp/page.tsx): Menyederhanakan teks field **Total Jam (3 Shift)** menjadi **`21 Jam`** dan **Total Target (3 Shift)** menjadi **`{total} Pcs`** (tanpa teks `3 × 7 Jam Efektif` / `3 × qty`).

### Implementasi Menu Work Center (`labor_rate` & `overhead_rate`), Pembuatan Tabel `shifts`, & Total 3-Shift MPP
- **Database & Migrasi:**
  - Migrasi [add_work_center_rates_to_production_lines.js](./erp-express/src/migrations/add_work_center_rates_to_production_lines.js): Menambahkan kolom `labor_rate` dan `overhead_rate` (`DECIMAL(15,2) DEFAULT 0.00`) pada tabel `production_lines`.
  - Migrasi [create_shifts_table.js](./erp-express/src/migrations/create_shifts_table.js): Membuat tabel `shifts` yang sebelumnya belum ada (penyebab halaman **Daftar Shift** kosong dan error `1 Issue`) serta melakukan seed default `Shift 1` (07:00–15:00), `Shift 2` (15:00–23:00), dan `Shift 3` (23:00–07:00).
- **Backend ([machineController.js](./erp-express/src/controllers/machineController.js), [manufacturing.js](./erp-express/src/routes/manufacturing.js)):**
  - Memperbarui `getProductionLines` untuk menggabungkan data `production_lines`, daftar `machines` per lini, kategori, `total_std_mp`, status (`Running`/`Idle`/`Maintenance`), serta referensi rata-rata `labor_cost`/`overhead_cost` dari `boms`.
  - Menambahkan endpoint `PUT /api/manufacturing/production-lines/:id` (`updateProductionLine`) dan dukungan input `labor_rate` / `overhead_rate` pada `createProductionLine`.
- **Frontend:**
  - [work-center/page.tsx](./erp-next/src/app/(admin)/manufacturing/work-center/page.tsx): Membuat halaman baru **Work Center** lengkap dengan 4 KPI ringkasan, daftar lini beserta pengelompokan mesin & kategori, referensi biaya BOM, modal **Lihat Mesin**, serta form **Tambah / Edit** tarif `labor_rate` dan `overhead_rate`.
  - [mpp/page.tsx](./erp-next/src/app/(admin)/manufacturing/mpp/page.tsx): Menambahkan 2 field ringkasan otomatis **`Total Jam (3 Shift)`** (`21 Jam (3 × 7 Jam Efektif)`) dan **`Total Target (3 Shift)`** (`3 × Target Qty`) saat mode **`3 Shift`** dipilih, serta memperjelas label `Jam Kerja / Shift` dan `Target Qty / Shift (Pcs)`.

### OEE Riil, Konfigurasi Mold & UPH di Edit Mesin, Satuan Packaging MRP (`25 KG/Pack`), & Upgrade MPP (SPV, 3-Shift, FG Search, Clickable KPI)
- **Database & Migrasi:**
  - Migrasi [add_mpp_supervisor_and_shift_group.js](./erp-express/src/migrations/add_mpp_supervisor_and_shift_group.js): Menambahkan kolom `supervisor_name` dan `shift_group_code` pada tabel `planning_produksi`.
  - Memperbarui **33 produk `Raw Material`** (`category_id = 18` & `product_type = 'Raw Material'`) menjadi `std_packaging_qty = 25.00`, `std_packaging_unit = 'KG'`, dan `pcs_per_pack = 25`, serta menyinkronkan **10 baris `product_suppliers.pcs_per_pack = 25`** (tidak menyentuh `Crusher`, `ATK`, atau `Sticker`).
- **Backend:**
  - [machineController.js](./erp-express/src/controllers/machineController.js):
    - `getMachines` kini menghitung **OEE riil per mesin** (`oee`, `oee_availability`, `oee_performance`, `oee_quality`) dari `planning_produksi` & `production_outputs` (bukan angka statis `84%`/`84.5%`).
    - `updateMachine` kini mendukung parameter `molds` untuk menyinkronkan **UPH, cavity, mold utama, dan produk terkait** langsung saat edit data mesin.
  - [productionController.js](./erp-express/src/controllers/productionController.js): Memperbarui `createPlanningProduksi` dan `updatePlanningProduksi` agar mendukung **`supervisor_name`**, **`shift_group_code`**, serta pembuatan **3 Shift sekaligus** (`shifts_data` berisi Shift 1, 2, dan 3 dalam 1 transaksi database).
- **Frontend:**
  - [daftar-mesin/page.tsx](./erp-next/src/app/(admin)/manufacturing/daftar-mesin/page.tsx):
    - Mold yang sudah dicentang di modal **Ubah Data Mesin** otomatis muncul di **paling atas**.
    - Menampilkan card **Konfigurasi Mold & UPH** (UPH, Jumlah Cavity, Mold Utama, Produk) untuk setiap mold yang dipilih saat edit mesin.
    - Mengganti angka OEE hardcoded (`84%` / `84.5%`) dengan **OEE riil** dari backend.
  - [mrp/page.tsx](./erp-next/src/app/(admin)/manufacturing/mrp/page.tsx): Kolom **`Packaging`** dan label `pack=` kini menampilkan satuan **`KG`** untuk **Raw Material** (`25 KG / Pack`) dan **`PCS`** untuk **Component** (`100 PCS / Pack`).
  - [mpp/page.tsx](./erp-next/src/app/(admin)/manufacturing/mpp/page.tsx):
    - Menyinkronkan **OEE Rata-rata** dari data mesin backend (sama dengan Daftar Mesin).
    - Menjadikan **4 kartu KPI** (**Total MPP Aktif**, **Completion Rate**, **Target vs Realisasi**, **OEE Rata-rata**) dapat diklik untuk membuka modal rincian rumus, sumber tabel, dan breakdown baris data.
    - Memfilter **Manual Input** & tab Balance agar hanya memuat **Finished Goods** (`category_id = 39`, `parent_only = true`), dan mengganti dropdown biasa dengan komponen searchable **`ProductSearchDropdown`**.
    - Menambahkan input **`SPV Produksi Shift`** (mode 1 Shift, modal Edit, & panel Detail) serta opsi mode **`3 Shift (Shift 1, 2 & 3)`** lengkap dengan input **Leader, SPV, dan Operator (Multi-MP)** untuk masing-masing shift.

### Sinkronisasi Daftar Mesin, Kategori Mesin, Mold, BOM, & MPP (Multi-MP + Duplicate Key)
- **Database (Live Sync):**
  - Menyinkronkan `machines.status` terhadap `planning_produksi` aktif (`status = 'Berjalan'`): 29 mesin berstatus `Running` lama diubah menjadi `Idle`; hanya `MC-22` dan `MC-13` yang tetap `Running`.
  - Menyinkronkan `machine_categories.is_active` terhadap data aktual tabel `machines` (dengan `COLLATE utf8mb4_unicode_ci`): hanya `Injection` yang aktif (`is_active = 1`, 35 mesin), sedangkan `CNC`, `Assembly`, `Crusher`, dan `Mixing` dinonaktifkan (`is_active = 0`, 0 mesin).
- **Backend ([machineController.js](./erp-express/src/controllers/machineController.js)):**
  - Memperbarui `updateMachine` agar menerima parameter opsional `mold_ids` untuk menyinkronkan pemetaan mold pada tabel `machine_mold_uph` (menghapus mold yang tidak dicentang, menambahkan mold baru tanpa menimpa konfigurasi UPH/cavity yang sudah ada).
  - Memperbaiki error *collation mismatch* pada `getMachineCategories` dengan `COLLATE utf8mb4_unicode_ci` pada perbandingan `UPPER(m.type) = UPPER(mc.name)`.
- **Frontend:**
  - [bom/page.tsx](./erp-next/src/app/(admin)/manufacturing/bom/page.tsx): Mengubah label tombol aksi `Copy` menjadi `Duplicate`.
  - [kategori-mesin/page.tsx](./erp-next/src/app/(admin)/manufacturing/kategori-mesin/page.tsx): Menghapus fallback `mockCategories` dan `localStorage` pada `fetchCategories` agar daftar kategori selalu mencerminkan data aktual dari database.
  - [daftar-mesin/page.tsx](./erp-next/src/app/(admin)/manufacturing/daftar-mesin/page.tsx):
    - Menghapus input `Group Leader` dari modal **Ubah Data Mesin** dan **Tambah Unit Mesin Baru** (serta menghapus default hardcoded `"Asep"`).
    - Menambahkan pemilihan **Mold yang Terpasang / Kompatibel** (multi-select checkbox + pencarian) di modal **Ubah Data Mesin** yang tersinkronisasi melalui `GET /manufacturing/machines/:id/molds` dan `PUT /manufacturing/machines/:id`.
    - Mengubah state awal kategori menjadi `["Injection"]` agar tab filter tidak menampilkan kategori non-aktif (`CNC`/`Assembly`).
  - [mpp/page.tsx](./erp-next/src/app/(admin)/manufacturing/mpp/page.tsx):
    - Memperbaiki error duplikat React key (139 issues, mis. `'5056'` pada tab **Perimbangan Demand & Stok FG**) dengan mendeduplikasi `allProducts` berdasarkan `id` (`uniqueProducts`) serta memakai composite key pada `.map(...)` di tabel dan dropdown.
    - Menambahkan pemilih **Multi-MP Operator Pelaksana** otomatis pada modal **Buat MPP** dan **Ubah Rencana MPP** mengikuti nilai `standard_mp` mesin terpilih (jika `>= 2` MP, tersedia slot `Operator #1..#N` dan digabung dengan koma ke field `operator_name`).
  - [daftar-mold/page.tsx](./erp-next/src/app/(admin)/manufacturing/daftar-mold/page.tsx): Mengganti input pencarian sederhana dengan `FilterBar` + `SortFilterModal` khusus mold (Terbaru/Terlama, Kode Mold A-Z/Z-A, Nama Mold A-Z/Z-A, status `Aktif`/`Non-Aktif`), mengganti kolom `#ID` menjadi `No`, dan menggunakan `TablePagination` (`10/20/50`).

### Perbaikan Total Harga BOM (`total_cost`) & Aktivasi Modal `Sort & Filter` pada Menu BOM
- **Backend ([manufacturingController.js](./erp-express/src/controllers/manufacturingController.js)):**
  - Memperbarui `getBOMs` dan `getBOMDetail` agar menghitung `material_cost` secara live dari `bom_items` (`qty × price`) dan mengisi `total_cost` otomatis ketika nilai tersimpan di tabel `boms` masih `0`.
- **Frontend ([bom/page.tsx](./erp-next/src/app/(admin)/manufacturing/bom/page.tsx)):**
  - Mengimpor dan merender `SortFilterModal` (sebelumnya tombol `SORT & FILTER` hanya mengubah state `isFilterModalOpen` tanpa modal yang dirender) dengan opsi urutan lengkap (terbaru/terlama, nama formula, kode BOM, Est. HPP tertinggi/terendah, jumlah komponen) serta filter status (`Aktif` / `Non-Aktif`), ditambah dropdown filter `Tipe BOM` di samping `FilterBar`.
  - Menampilkan baris **Total Biaya Material (Komponen)** di atas Labor/Overhead pada footer modal **Tree Explosion & Cost Rollup Detail** sehingga total estimasi HPP formula selalu muncul akurat.

### Kolom `Packaging` (`pcs_per_pack`) di MRP & Perbaikan Format `Net Qty` pada Tree Explosion BOM
- **Backend ([mrpController.js](./erp-express/src/controllers/mrpController.js)):**
  - Memperbarui `getMRPDetail` agar mengambil `pcs_per_pack` (prioritas dari `product_suppliers`, fallback ke `products`, default `1`) serta `std_packaging_qty` / `std_packaging_unit` melalui *scalar subquery* agar tidak terjadi duplikasi baris dan angka `MRP 1` / `Amount` di UI sinkron dengan database & penerimaan (`ORD 2.905`, `pack=100` → `MRP 1 = 3.000`).
- **Frontend:**
  - [mrp/page.tsx](./erp-next/src/app/(admin)/manufacturing/mrp/page.tsx): Menambahkan kolom **`Packaging`** tepat setelah kolom **`ORD`** pada tabel alokasi vendor MRP (`{pcsPerPack} / Pack` untuk item ber-pack > 1).
  - [bom/page.tsx](./erp-next/src/app/(admin)/manufacturing/bom/page.tsx): Memperbaiki format tampilan **`NET QTY`** pada modal **Tree Explosion & Cost Rollup Detail** sehingga bilangan bulat tampil tanpa `.0000` (contoh `1.0000 Pcs` → `1 Pcs`, `2.0000 Pcs` → `2 Pcs`), sedangkan angka desimal tetap tampil rapi hingga 4 desimal tanpa mengubah nilainya.

### Filter, Sorting, Kolom `No`, & Pagination pada Penerimaan Barang by Schedule (Selaras MRP)
- **Backend ([receiptByScheduleController.js](./erp-express/src/controllers/receiptByScheduleController.js)):**
  - Memperbarui `getReceiptsFromSchedule` agar mendukung parameter `status`, `month`, `year`, `supplier_id`, `sort_key` (whitelist), `sort_order`, serta mengembalikan ringkasan `summary` (`pendingCount`, `totalQtyOk`, `totalDocs`) lintas halaman sesuai filter.
- **Frontend ([penerimaan-by-schedule/page.tsx](./erp-next/src/app/(admin)/persediaan-barang/penerimaan-by-schedule/page.tsx)):**
  - Menambahkan `FilterBar` (`Search` + tombol `SORT & FILTER` ber-badge) dan `SortFilterModal` dengan opsi pengurutan dan filter khusus dokumen penerimaan schedule (`Pending Verification` / `Completed & Stock In`, bulan, tahun, tanggal kedatangan, BPB, supplier, Qty OK/NG, jumlah item).
  - Menambahkan kolom **`No`** dan komponen `TablePagination` (`Show 10/20/50`, `Showing X to Y of Z results`, `Previous`, nomor halaman, `Next`) selaras tampilan tabel MRP.

### Status Material WO di Tab `PREP`/`Mixing`, Split Multi-Supplier, & Validasi Parsial Kekurangan WO
- **Backend ([manufacturingController.js](./erp-express/src/controllers/manufacturingController.js)):**
  - Memperbarui `getWorkOrderDetail` agar mengagregasi kebutuhan per `product_id` (`material_summary`), menghitung `qty_in_draft` & `qty_remaining`, serta menampilkan stok live `OK` di `MATKOM Incoming (1)`, `PREP`, dan `PROD (2)`.
  - Memperbarui `createMaterialIssuance` agar mendukung **split baris multi-supplier** untuk `product_id` yang sama, default tujuan ke **`PREP`**, serta memvalidasi total alokasi per produk agar **tidak melebihi sisa kekurangan WO** (`qty_required - qty_issued - qty_in_draft`).
  - Memperbarui `releaseMaterialIssuance` agar tidak mengambil stok dari supplier lain secara diam-diam saat `supplier_id` spesifik dipilih dan stoknya kurang.
- **Frontend ([realisasi-bahan-baku/page.tsx](./erp-next/src/app/(admin)/persediaan-barang/realisasi-bahan-baku/page.tsx)):**
  - Menampilkan panel **Status Material & Komponen WO** di **Tab 2 (`Preparation & Mixing`)** & **Tab 3 (`Kirim PREP → PROD`)** lengkap dengan indikator `Siap di PREP`, `Draft di Tab 1`, `Sudah di PROD`, dan `Belum ke PREP` beserta tombol pintas `+ Keluarkan ke PREP (Tab 1)`.
  - Memperbarui modal **Buat Permintaan Pengeluaran Material** agar mendukung tombol **`+ Split Supplier`** (pecah qty ke beberapa supplier), selalu mengarah ke **`MATKOM Incoming → PREP`**, mengunci material yang sudah terpenuhi (`100%`), dan hanya memperbolehkan input sebesar **sisa kekurangan** untuk transaksi susulan pada WO yang sama.

### Filter Semua Gudang di MRP, Tujuan Stok Masuk Tetap ke Gudang Incoming (`MATKOM`), & Perhitungan Stok Sisa Bebas WO/MPP
- **Backend ([mrpController.js](./erp-express/src/controllers/mrpController.js)):**
  - Menambahkan helper `getWarehouseIdsByRole` dan `getAvailableFreeStockForMrp` agar perhitungan stok MRP:
    - Mendukung filter **Semua Gudang** maupun per gudang spesifik tanpa fallback keliru ke `products.product_quantity`.
    - Hanya menghitung stok **`stock_condition = 'OK'`** (mengecualikan `NG`/`Hold`/`Quarantine`).
    - Otomatis mengurangi stok yang sedang terikat **WO/MPP aktif** (memakai `EXISTS` agar WO multi-MPP tidak terhitung ganda): di `MATKOM Incoming` dikurangi komitmen belum dikeluarkan (`GREATEST(0, qty_required - qty_issued)`), sedangkan di `PREP`/`PROD` dikurangi `qty_issued` aktif.
  - Memperbarui `getMRPs` & `getMRPDetail` agar mendukung filter query `warehouse_id`, menampilkan `'Semua Gudang'` saat tidak difilter, dan menyertakan `incoming_warehouse_id` / `incoming_warehouse_name` (`Gudang Material (Incoming / MATKOM)`).
  - Menandai catatan tujuan stok masuk `Gudang Incoming (MATKOM)` saat `releaseMRPToPR` & `bulkReleaseMRPToPR` menerbitkan Purchase Request.
- **Frontend ([mrp/page.tsx](./erp-next/src/app/(admin)/manufacturing/mrp/page.tsx)):**
  - Menambahkan dropdown filter **Semua Gudang / per Gudang** pada daftar MRP serta opsi eksplisit **Semua Gudang** di modal Generate MRP.
  - Menampilkan keterangan eksplisit **Filter Gudang Cek Stok** vs **Stok Masuk: Gudang Incoming (MATKOM)** pada daftar MRP, header detail MRP, dan modal Generate MRP.

### Gudang Logis `PREP` (`MATKOM - Preparation`), Konversi `Material Mixing`, Pengiriman `PREP → PROD`, & Substitusi Backflush WO
- **Migrasi Database ([add_prep_warehouse_and_material_mixing.js](./erp-express/src/migrations/add_prep_warehouse_and_material_mixing.js)):**
  - Menambahkan gudang logis baru **`PREP` (`006` — `Gudang Preparation (MATKOM)`)** pada tabel `warehouses` (`id=6`) sebagai *staging area* di dalam wilayah MATKOM.
  - Menambahkan kolom `destination_warehouse_id` pada `material_issuances` agar pengeluaran bahan baku dari `MATKOM Incoming (1)` mengarah ke `PREP` dengan tetap menjaga kompatibilitas alur lama.
  - Membuat tabel `material_mixing_batches`, `material_mixing_inputs` (mendukung konversi **1-ke-1** maupun **banyak-ke-1**), dan `wo_mixing_substitutions` (mapping substitusi *backflush* per Work Order).
- **Backend ([manufacturingController.js](./erp-express/src/controllers/manufacturingController.js), [manufacturing.js](./erp-express/src/routes/manufacturing.js), [productionController.js](./erp-express/src/controllers/productionController.js)):**
  - Memperbarui `createMaterialIssuance` agar default mengarah ke **`PREP`**, `releaseMaterialIssuance` agar mempertahankan `supplier_id` saat masuk ke `PREP` (via `stockService.adjustWarehouseStock`), serta `getMaterialIssuances` agar menyertakan nama/kode gudang tujuan.
  - Menambahkan endpoint: `GET /api/manufacturing/prep-stocks`, `GET /api/manufacturing/material-mixing`, `POST /api/manufacturing/material-mixing` (convert stok `PREP` + supplier menjadi produk `Material Mixing` + hitung *yield loss* & HPP gabungan + daftarkan `wo_mixing_substitutions`), dan `POST /api/manufacturing/prep-to-prod` (kirim paket siap pakai `PREP → PROD` & catat `internal_transfers` tipe `PREP_TO_PROD`).
  - Memperbarui `receiveProductionOutput` di [productionController.js](./erp-express/src/controllers/productionController.js) agar *backflush* otomatis membaca `wo_mixing_substitutions` per Work Order dan memotong **`Material Mixing`** di `PROD` (bukan bahan asal yang sudah dikonversi).
- **Frontend ([realisasi-bahan-baku/page.tsx](./erp-next/src/app/(admin)/persediaan-barang/realisasi-bahan-baku/page.tsx)):**
  - Mengubah halaman menjadi alur 3 tahap berurutan (+ antrean replacement): **Tab 1 `Incoming → PREP`**, **Tab 2 `Preparation & Mixing`** (form convert 1-ke-1 / banyak-ke-1 + riwayat batch mixing), **Tab 3 `Kirim PREP → PROD`** (checklist item & qty parsial), dan **Tab 4 `Antrean Pengganti Komponen`**.

### Penyimpanan Sisa Material & NG di Gudang Produksi (`PROD`) serta Konsumsi Otomatis Sisa saat NG
- **Backend ([productionController.js](./erp-express/src/controllers/productionController.js)):**
  - Memperbarui `receiveProductionOutput` agar seluruh sisa stok material dan komponen yang telah dikirim ke **Gudang Produksi (`PROD`, `warehouse_id = 2`)** tetap berada di `PROD`.
  - Ketika terjadi `NG`, sistem terlebih dahulu memotong kebutuhan `NG` dari **sisa stok `OK` di `PROD`** dan mencatat komponen `NG` tersebut di **`PROD` (`warehouse_id = 2`, kondisi `'NG'`)** — bukan memindahkannya ke `MATKOM`. Contoh: dikirim `100 pcs` (`BOM 80`, `Std. Pack 100`), selesai `80 OK` → sisa `20 OK` tetap di `PROD`; jika terjadi `10 NG` → otomatis memakai sisa `20 OK` menjadi **`Sisa OK 10 pcs`** dan **`NG 10 pcs`** di `PROD` tanpa memicu permintaan replacement.
  - Tiket permintaan material tambahan (`material_issuance_replacements`, status `'PENDING_QC'`) **hanya** dibuat otomatis apabila kebutuhan `NG` **melebihi** sisa stok `OK` di `PROD`, dan hanya sebesar nilai kekurangannya saja (`shortageQty`).
  - Memperbarui pesan respons API agar menyertakan ringkasan `Sisa OK PROD`, `NG PROD`, dan `Minta Tambahan` (jika ada).
- **Frontend ([realisasi-produksi/page.tsx](./erp-next/src/app/(admin)/manufacturing/realisasi-produksi/page.tsx)):**
  - Menampilkan `res.data.message` dari API (rincian sisa OK, NG di `PROD`, dan pengajuan material tambahan bila melebihi sisa) serta memperbarui catatan informasi komponen insert molding.

---

## [2026-12-27]

### Standard Packaging pada Master Data Product, Checkbox Packaging & Pembulatan ke Atas di Work Order, serta Integrasi Warehouse Incoming
- **Migrasi Database ([add_wo_std_packaging_and_rounding.js](./erp-express/src/migrations/add_wo_std_packaging_and_rounding.js)):**
  - Memastikan kolom `std_packaging_qty` dan `std_packaging_unit` tersedia pada tabel `products`.
  - Menambahkan kolom `qty_bom_raw`, `use_std_packaging`, `std_packaging_qty`, `std_packaging_unit`, dan `is_rounded_up` pada tabel `work_order_materials` untuk menyimpan kebutuhan BOM mentah beserta opsi kemasan standar dan pembulatan ke atas per material pada setiap Work Order.
- **Backend ([productController.js](./erp-express/src/controllers/productController.js), [approvalService.js](./erp-express/src/services/approvalService.js), [manufacturingController.js](./erp-express/src/controllers/manufacturingController.js)):**
  - Mengembalikan dan menyimpan `std_packaging_qty` serta `std_packaging_unit` pada `getProducts`, `createProduct`, `updateProduct`, dan `approvalService.applyProductChange`.
  - Mengembalikan `std_packaging_qty` & `std_packaging_unit` produk pada `getBOMDetail`, serta menyimpan dan mengembalikan metadata `qty_bom_raw`, `use_std_packaging`, `std_packaging_qty`, `std_packaging_unit`, dan `is_rounded_up` pada `createWorkOrder`, `updateWorkOrder`, `getWorkOrderDetail`, dan `getMaterialIssuances` (termasuk `product_unit` pada detail pengeluaran bahan baku).
- **Frontend:**
  - [ProductModal.tsx](./erp-next/src/components/master-data/ProductModal.tsx) & [ProductDetailModal.tsx](./erp-next/src/components/master-data/ProductDetailModal.tsx): Menambahkan input **Standard Packaging Qty** & **Satuan Packaging** (beserta saran satuan `BOX`, `SAK`, `BAG`, `DUS`, `PACK`, `ROLL`, `DRUM`, `PAIL`, `CARTON`, `PALLET` dan pratinjau konversi) di form produk serta menampilkannya pada detail spesifikasi produk.
  - [work-order/page.tsx](./erp-next/src/app/(admin)/manufacturing/work-order/page.tsx): Menambahkan checkbox **Std. Pack** (beserta *Select All* untuk item yang memiliki standard packaging) dan checkbox **Bulatkan ↑** (pembulatan ke atas `Math.ceil`, contoh `5,68` → `6`, beserta *Select All*) pada tabel **Formula Dari B.O.M.** dan **Tambahan Bahan Baku dan Biaya**, mendukung penyimpanan/edit/cetak WO, serta menampilkan badge informasi kemasan dan pembulatan di detail WO & modal pembuatan permintaan pengeluaran material.
  - [realisasi-bahan-baku/page.tsx](./erp-next/src/app/(admin)/persediaan-barang/realisasi-bahan-baku/page.tsx): Menampilkan satuan asli produk (`product_unit`), badge jumlah kemasan standar (`Std. Pack`), dan badge pembulatan ke atas (`Bulatkan ↑` beserta nilai BOM mentah) pada daftar detail maupun modal permintaan pengeluaran bahan baku (Store ke Preparation / Warehouse Incoming).

---

## [2026-12-23]

### Dokumentasi Flow Pergerakan Barang MRP hingga Surat Jalan & Titik NG
- Menambahkan dokumentasi alur pergerakan fisik dan kondisi stok (`OK`, `NG`, `Hold`, `Quarantine`) lintas gudang (`WH 1 MATKOM`, `WH 2 PROD`, `WH 3 WHFG`) dari transaksi **MRP** sampai **Surat Jalan ke Customer** beserta seluruh **titik temuan NG** pada [FLOW_PERGERAKAN_BARANG_MRP_KE_SURAT_JALAN.md](./docs/FLOW_PERGERAKAN_BARANG_MRP_KE_SURAT_JALAN.md).

---

## [2026-12-21]

### Dokumentasi Tutorial Penggunaan ERP per Departemen
- Menambahkan panduan operasional lengkap [TUTORIAL_PENGGUNAAN_PER_DEPARTEMEN.md](./docs/TUTORIAL_PENGGUNAAN_PER_DEPARTEMEN.md) yang merinci alur kerja langkah demi langkah untuk setiap departemen di ERP System EPU: **Panduan Umum**, **Marketing & Sales**, **PPIC & Engineering**, **Purchasing**, **Gudang Material & Komponen (`WHIN` / `MATKOM`)**, **Produksi**, **Quality Control (`QC` / `QA`)**, **Gudang Finished Goods (`WHFG`)**, **Finance, Accounting & Budgeting**, **HRD & IT Administrator (`User Security` & `Pengaturan`)**, serta **Top Management / Direksi**.

---

## [2026-12-18]

### Pembaruan Preview Tampilan Asli Sistem ERP pada Presentasi (`v2`)
- Menyimpan versi terbaru [Presentasi_ERP_EPU_Manufacture_Inventory_Lengkap_v2.pptx](./docs/Presentasi_ERP_EPU_Manufacture_Inventory_Lengkap_v2.pptx) (20 slide widescreen 16:9) dengan mengganti seluruh gambar preview antarmuka menjadi **tangkapan layar asli aplikasi `erp-next`** (diisi data contoh *preview*, bukan data produksi aktual):
  1. **Slide 13 — Preview Dashboard Utama Sistem ERP EPU:** Portal utama & ringkasan lintas modul (`/dashboard`).
  2. **Slide 14 — Preview Dashboard Transaksi Manufacturing:** Pipeline Manufaktur, KPI Output/Yield/Mesin & grafik tren produksi (`/manufacturing/dashboard-transaksi`).
  3. **Slide 15 — Preview Stok Gudang:** Filter 5 gudang (`MATKOM`, `PROD`, `WHFG`, `QA`, `CRH`), status Over/Under/Optimal Stock & grafik tren stok harian (`/persediaan-barang/stok-gudang`).
  4. **Slide 16 — Preview Master Data Produk:** Strip valuasi OK/NG/Crusher, saldo per gudang dengan badge `NG`, `Hold`, `Quar`, dan akses kelola NG/Crusher (`/master-data/products`).
  5. **Slide 17 — Preview Penanganan NG & Disposal:** Daftar tiket NG lintas sumber (`Produksi`, `Customer Claim`), tindakan (`Crusher`, `Vendor Claim`, `Rework`, `Disposal`), total nilai NG & nilai Regrind (`/manufacturing/ng-disposal`).
  6. **Slide 18 — Preview User Security (Approval Request):** Sidebar 6 menu User Security (tanpa `Activity Log`, `Error Logs`, `Permissions`) beserta antrian approval per tab modul (`/budgeting/approval-request`).
  7. **Slide 19 — Preview User Security (Approval Rules):** Daftar aturan & level approval berbasis Menu ERP (`/settings/approval`).

### Presentasi Sistem ERP (Modul Manufacture, Inventory & User Security)
- Menambahkan dek presentasi PowerPoint editable [Presentasi_ERP_EPU_Manufacture_Inventory_Lengkap.pptx](./docs/Presentasi_ERP_EPU_Manufacture_Inventory_Lengkap.pptx) (17 slide widescreen 16:9 mengikuti identitas visual PT Eran Plastindo Utama) yang mencakup **Daftar Master Data**, **Menu Persediaan Barang, Manufacturing & User Security** (`Data Karyawan`, `Daftar Shift`, `Users & Department`, `Roles Managements`, `Approval Rules`, `Approval Request` — tanpa `Activity Log`, `Error Logs`, `Permissions`), ringkasan catatan pembaruan sistem, **Mapping Approval**, alur penuh dari `erp-manufacturing-full-master-diagram.md`, **Stok Aktual (`OK`) vs Stock `NG`**, **Flow System NG 4 Tahap & Crusher**, **4 slide Preview Tampilan Sistem** (Dashboard Utama & Manufacturing, Stok Gudang & Master Inventory, QC Gate & NG Disposal, User Security & Approval) menggunakan data contoh preview, serta **Pencatatan Historis** dan pusat laporan monitoring.

---

## [2026-12-10]

### Sinkronisasi Real-Time Semua Dashboard, Laporan & Monitoring Lintas Modul
- **Backend Dashboard & Reporting APIs ([homeController.js](./erp-express/src/controllers/homeController.js), [home.js](./erp-express/src/routes/home.js), [reportProductionController.js](./erp-express/src/controllers/reportProductionController.js)):**
  - Memperbarui `inventoryStats` agar menghitung nilai dan kuantitas stok **aktual real-time** terpisah antara kondisi `OK` (`total_ok_qty`, `total_stock_value`) dan `NG` / `Hold` / `Quarantine` (`total_ng_qty`, `total_ng_value`, `pending_ng_disposals`) dari `warehouse_stocks`, serta memperhitungkan penerimaan FG/Crusher dan pengeluaran Surat Jalan/Material Issuance pada `stock_in_today` & `stock_out_today`.
  - Memperbarui `salesStats` untuk menggabungkan transaksi penjualan aktif lintas tabel (`sales`, `penjualan_via_sj`, `penjualan_via_so`, `penjualan_langsung`) serta retur aktif (`sale_returns`, `retur_penjualan`, `retur_surat_jalan`, `customer_claims`).
  - Memperbarui `supplierProcurementStats` untuk menyertakan `vendor_claims` & tiket `ng_disposals` (`Vendor_Claim`) ke dalam metrik retur aktif.
  - Memperbarui `manufacturingStats` dengan metrik live produksi (`active_wos`, `qc_gate_pending`, `ng_disposal_pending`, `crusher_total_kg`, `fg_ok_this_month`, `ng_this_month`).
  - Menambahkan endpoint live baru: `GET /api/home/kas-bank-stats` (`kasBankStats`), `GET /api/home/gl-stats` (`glStats`), dan `GET /api/home/executive-overview` (`executiveOverview`) sebagai sumber data monitoring terpusat lintas modul.
  - Memperbarui `getRekapNG` di [reportProductionController.js](./erp-express/src/controllers/reportProductionController.js) agar menggabungkan NG dari `production_outputs` sekaligus `ng_disposals` non-produksi (`QC_Gate`, `Customer_Claim`, `Vendor_Claim`, `Warehouse_Manual`) beserta ringkasan nilai NG & hasil Crusher, serta menambahkan kolom `ng_quarantine_stock` pada `getControlStockWHFG`.
- **Frontend Dashboards & Laporan ([dashboard/page.tsx](./erp-next/src/app/(admin)/dashboard/page.tsx), [general-ledger/page.tsx](./erp-next/src/app/(admin)/general-ledger/page.tsx), [kas-bank/page.tsx](./erp-next/src/app/(admin)/kas-bank/page.tsx), [persediaan-barang/page.tsx](./erp-next/src/app/(admin)/persediaan-barang/page.tsx), [manufacturing/page.tsx](./erp-next/src/app/(admin)/manufacturing/page.tsx), [rekap-ng/page.tsx](./erp-next/src/app/(admin)/reports/rekap-ng/page.tsx), [control-stock-whfg/page.tsx](./erp-next/src/app/(admin)/reports/control-stock-whfg/page.tsx)):**
  - Mengganti data statis/hardcoded pada dashboard [General Ledger](./erp-next/src/app/(admin)/general-ledger/page.tsx) & [Kas/Bank](./erp-next/src/app/(admin)/kas-bank/page.tsx) menjadi terhubung real-time ke `/home/gl-stats` dan `/home/kas-bank-stats` lengkap dengan tabel aktivitas jurnal dan saldo rekening terakhir.
  - Menambahkan panel **Monitoring Real-Time Lintas Modul** di Portal Utama ([dashboard/page.tsx](./erp-next/src/app/(admin)/dashboard/page.tsx)) berbasis `/home/executive-overview` (disesuaikan hak akses role).
  - Memperbaiki link rute 404 pada [persediaan-barang/page.tsx](./erp-next/src/app/(admin)/persediaan-barang/page.tsx) & [manufacturing/page.tsx](./erp-next/src/app/(admin)/manufacturing/page.tsx), serta menampilkan metrik live Stok OK vs NG, QC Gate, Crusher, dan ringkasan nilai NG pada laporan [Rekap NG](./erp-next/src/app/(admin)/reports/rekap-ng/page.tsx) & [Control Stock WHFG](./erp-next/src/app/(admin)/reports/control-stock-whfg/page.tsx).

### Dokumentasi Flow NG 4 Tahap & Sinkronisasi Penuh Stok, Pembelian, Penjualan, dan Buku Besar (GL)
- **Catatan / Dokumentasi Flow System NG:**
  - Menambahkan [FLOW_SYSTEM_NG_TERINTEGRASI.md](./docs/FLOW_SYSTEM_NG_TERINTEGRASI.md) yang mendokumentasikan alur 4 tahap (`WH/MATKOM → PROD`, `PROD → QC Gate WIP`, `QC Gate SFG → WHFG`, `WHFG → Customer SJ Balikan NG + Tukar Guling → Quality`), matriks kondisi stok (`OK`, `NG`, `Hold`, `Quarantine`), dan pemetaan jurnal otomatis Buku Besar (GL).
- **Integrasi Pembelian & Vendor Claim ([goodsReceiptController.js](./erp-express/src/controllers/goodsReceiptController.js), [purchaseExtendedController.js](./erp-express/src/controllers/purchaseExtendedController.js), [internalTransferController.js](./erp-express/src/controllers/internalTransferController.js), [ngDisposalController.js](./erp-express/src/controllers/ngDisposalController.js)):**
  - Mengubah `createGoodsReceipt` & `deleteGoodsReceipt` agar menggunakan `stockService.adjustWarehouseStock` berbasis kondisi `OK`/`NG`/`Quarantine` serta mencatat `ng_disposals` (`Vendor_Claim`) bila ada item masuk berstatus `NG`/`Quarantine`.
  - Memperbarui `createPurchaseReturn` agar memotong stok sesuai `stock_condition` (`OK`, `NG`, atau `Quarantine`) via `stockService`, menyinkronkan `ng_disposals` / `vendor_claims`, dan memposting jurnal GL Hutang Dagang (`21100`) vs Persediaan & PPN Masukan.
  - Memperbarui `createTransfer` & `receiveTransfer` (`PROD_TO_MATKOM_RETURN` dan `STORE_TO_PROD`) agar retur **Material Kontaminasi (`NG`)** dan **Component Reject (`Quarantine`)** otomatis membentuk tiket `ng_disposals`, `vendor_claims`, dan `material_issuance_replacements`.
  - Menambahkan jurnal GL untuk penyelesaian `Returned_To_Vendor` dan `WIP_TO_FG` di [stockService.js](./erp-express/src/services/stockService.js) serta posting jurnal transfer WIP→FG saat `receiveFinishedGoods` dan auto-taut `ng_disposals` (`Crusher`/`Disposal`/`Rework`) pada `completeClaimInvestigation` di [productionController.js](./erp-express/src/controllers/productionController.js).
- **Integrasi Penjualan, SJ Balikan NG, Tukar Guling & Buku Besar ([salesController.js](./erp-express/src/controllers/salesController.js), [salesMasterController.js](./erp-express/src/controllers/salesMasterController.js)):**
  - Memperbaiki bug `Unknown column 'p.product_cost'` pada `computeSalesCogs` di `salesController.js` menjadi `purchase_price` / `product_price` sehingga jurnal HPP & Persediaan FG pada Penjualan Via SJ / SO / Langsung berjalan normal.
  - Memperbaiki bug SQL 8 placeholder pada `retur_penjualan.create` di `salesMasterController.js`, menyinkronkan stok masuk `WHFG` (`Quarantine`/`OK`), pencatatan `ng_disposals`, dan jurnal pembalikan HPP ke GL.
  - Memperbarui `createSuratJalanBalikan` (`POST /api/internal-transfers/sj-balikan`), `createReturSuratJalan`, dan `createSuratJalan` agar retur NG dari Surat Jalan masuk ke **Karantina `WHFG` (`Quarantine`)**, membentuk `customer_claims` & `ng_disposals`, opsional menerbitkan **Surat Jalan Tukar Guling (`DO-TG/...`)** sekaligus memotong stok `OK` `WHFG`, dan membuat transfer `FG_TO_QC_CLAIM` menuju tim Quality.
- **Frontend UI:**
  - Memperbarui [retur-material-matkom/page.tsx](./erp-next/src/app/(admin)/manufacturing/retur-material-matkom/page.tsx) (pilihan `Sisa Bagus OK` vs `Material Kontaminasi NG` vs `Component Reject`), [sj-balikan/page.tsx](./erp-next/src/app/(admin)/persediaan-barang/sj-balikan/page.tsx), dan [retur-surat-jalan/page.tsx](./erp-next/src/app/(admin)/customer-penjualan/retur-surat-jalan/page.tsx) (checklist item NG balikan, **Tukar Guling**, dan **Transfer ke Quality**).

---

## [2026-12-08]

### Keterhubungan Penuh NG Manufaktur: Output Mesin (WIP) → Cek QC Gate (WIP ke SFG) → Stock NG / Crusher / GL
- **Migrasi Database:**
  - Menambahkan [add_manufacturing_wip_sfg_ng_links.js](./erp-express/src/migrations/add_manufacturing_wip_sfg_ng_links.js) untuk menambahkan kolom `wip_product_id`, `sfg_product_id`, dan `ng_disposal_id` pada tabel `production_outputs`, serta memperluas tipe `disposal_type` & `source_type` pada `ng_disposals` agar mendukung penuh `SFG`, `FG`, `Rework`, `QC_Gate`, `Vendor_Claim`, dan `Warehouse_Manual`.
- **Backend ([stockService.js](./erp-express/src/services/stockService.js), [productionController.js](./erp-express/src/controllers/productionController.js), [internalTransferController.js](./erp-express/src/controllers/internalTransferController.js), [ngDisposalController.js](./erp-express/src/controllers/ngDisposalController.js)):**
  - Menambahkan `createLinkedNgRecord` di [stockService.js](./erp-express/src/services/stockService.js) agar setiap temuan NG dari **Output Mesin (`receiveProductionOutput`, `receiveAssemblyOutput`)** maupun **QC Gate (`qcVerification`, `repairOutputSubmit`, `receiveTransfer`)** otomatis masuk ke `warehouse_stocks` (`NG` / `Hold` / `Quarantine`), membentuk tiket `ng_disposals` yang saling tertaut (`ng_disposal_id`), atau langsung diproses 1-tahap ke **Crusher (`crusher_logs` + stok Regrind + jurnal GL)** jika opsi langsung Crusher diaktifkan.
  - Memperbaiki pencocokan `bom_items.item_type` (`Work in Progress`, `Raw Material`, `Crusher`) di `productionController.js`.
  - Memperbarui `qcVerification` di `productionController.js` untuk mendukung konversi **WIP → SFG** (`sfg_product_id`), pencatatan batch campuran (`Qty OK` lolos `Verified_QC` ke SFG + pecahan batch `Qty NG` ke `ng_disposals`/`PENDING_REPAIR`/`Rejected`), serta sinkronisasi dua arah saat `ng_disposals` (`Sent_To_Crusher` / `Rework` / `Released_OK`) diselesaikan di `ngDisposalController.js`.
  - Memperbaiki `receiveFinishedGoods` dan `receiveTransfer` (`qty_received ?? qty_ok`, `qty_rejected ?? qty_ng`, serta konversi opsional WIP → SFG).
- **Frontend ([realisasi-produksi/page.tsx](./erp-next/src/app/(admin)/manufacturing/realisasi-produksi/page.tsx), [qc-gate/page.tsx](./erp-next/src/app/(admin)/manufacturing/qc-gate/page.tsx)):**
  - Memperbarui modal input realisasi produksi dan riwayat output dengan opsi **Langsung Proses ke Crusher**, label konversi `WIP → SFG`, serta badge status tiket `ng_disposals` & material hasil Crusher.
  - Memperbarui **Check Sheet QC Gate** agar mendukung konversi **Produk WIP → Produk Hasil QC (SFG/FG)**, input **Qty Lolos OK & Qty NG** secara bersamaan, pemilihan tindakan NG (`Antrian Crusher`, `Rework/Hold`, `Disposal`, atau `Langsung Crusher → Material Regrind`), serta memperbaiki payload `qty_received`/`qty_rejected` pada inspeksi transfer `PROD_TO_QC`.

### Kolom Stock NG di Tabel Master Data Produk & Rincian NG Interaktif per Gudang
- **Backend ([productController.js](./erp-express/src/controllers/productController.js)):**
  - Memperluas `getProductDetail` agar menggabungkan lokasi dari `product_locations` dan `warehouse_stocks` sehingga gudang yang hanya memiliki saldo `NG` / `Quarantine` / `Hold` tetap muncul lengkap beserta `ng_items` (kondisi, supplier, qty, unit cost, total nilai NG, waktu update), relasi `work_orders` & `processed_by_name` pada `ng_disposals`, serta gudang sumber pada `crusher_logs`.
  - Menyertakan `total_hold_qty` pada perhitungan `ng_value` di `getProducts` dan `getProductDetail`.
- **Frontend:**
  - [master-data/products/page.tsx](./erp-next/src/app/(admin)/master-data/products/page.tsx): Menambahkan kolom khusus **Stock NG** tepat di sebelah **Total QTY** pada tabel daftar produk (menampilkan total NG + Quarantine + Hold beserta nilai Rp, dapat diklik langsung untuk membuka detail NG per gudang) serta menambahkan badge kondisi `Hold` di kolom masing-masing gudang.
  - [ProductDetailModal.tsx](./erp-next/src/components/master-data/ProductDetailModal.tsx): Menambahkan kartu **Total NG** di header samping **Total Stok (OK)**, bagian interaktif **Distribusi Stock NG per Gudang** (klik kartu gudang atau baris lokasi gudang untuk membuka panel **Detail Stock NG di Gudang** berisi tabel batch/kondisi NG aktif, dokumen NG Disposal terkait, log konversi Crusher, dan tombol **Kelola & Proses NG / Crusher**).

### Integrasi Stok Aktual, NG (Produksi/QC/Claim), Crusher & Valuasi Material Terpadu
- **Migrasi Database & Layanan Stok Terpadu:**
  - Menambahkan migrasi [add_ng_crusher_valuation_columns.js](./erp-express/src/migrations/add_ng_crusher_valuation_columns.js) untuk menambahkan kolom lokasi gudang asal, `ng_unit_cost`, `ng_total_value`, `qty_regrind_resin`, `regrind_unit_cost`, `regrind_total_value`, `crusher_yield_loss_value`, dan `journal_id` pada `ng_disposals` serta `crusher_logs`, serta menormalkan baris `warehouse_stocks.stock_condition` yang kosong ke `'OK'`.
  - Membuat [stockService.js](./erp-express/src/services/stockService.js) sebagai pusat pengaturan mutasi stok berbasis kondisi (`OK`, `NG`, `Hold`, `Quarantine`), sinkronisasi otomatis `product_locations.stock` & `products.product_quantity` (mencerminkan stok aktual `OK`), resolusi HPP unit, serta `postNgDisposalJournal` untuk jurnal otomatis GL (Persediaan Bahan Baku Regrind + Selisih Yield Loss vs Persediaan WIP/FG).
- **Sinkronisasi Seluruh Modul Stok & Penanganan NG/Crusher (Backend):**
  - [productController.js](./erp-express/src/controllers/productController.js) & [product.js](./erp-express/src/routes/product.js): Menghapus simulasi pengali/gelombang sinus palsu di `getProducts` dan `getStockStats` agar Master Inventory dan Stok Gudang selalu menampilkan stok aktual real-time (`OK`); memisahkan kondisi `ok`, `ng`, `hold`, `quarantine` per gudang beserta nilai aktual vs nilai NG; menambahkan endpoint `GET /api/products/ng-crusher-overview`; memperluas `getProductDetail` dengan riwayat NG & konversi Crusher; serta menyatukan `stock_opnames`, `internal_transfers`, dan `crusher_logs` pada Kartu Stok `getProductTransactions`.
  - [ngDisposalController.js](./erp-express/src/controllers/ngDisposalController.js) & [ngDisposal.js](./erp-express/src/routes/ngDisposal.js): Menambahkan endpoint `POST /api/ng-disposals/from-warehouse`, dukungan penyelesaian penuh (`Sent_To_Crusher`, `Rework`, `Released_OK`, `Disposed`, `Returned_To_Vendor`), pengurangan stok `NG`, penambahan stok Regrind (`OK`) ke Gudang Material (`1`), pencatatan nilai NG/Material Crusher/Yield Loss, dan posting jurnal otomatis GL.
  - [productionController.js](./erp-express/src/controllers/productionController.js), [internalTransferController.js](./erp-express/src/controllers/internalTransferController.js), [adjustmentController.js](./erp-express/src/controllers/adjustmentController.js), [stockOpnameController.js](./erp-express/src/controllers/stockOpnameController.js), dan [financialReportController.js](./erp-express/src/controllers/financialReportController.js): Menjaga filter `stock_condition = 'OK'` agar stok aktual dan NG tidak tercampur, memisahkan qty reject ke kondisi `NG`, mencatat relasi produk asal WIP/FG & regrind pada `crusher_logs`, serta memperbaiki bug query kolom `p.product_cost` pada Laporan Stok & Stock Opname.
- **Tampilan Master Inventory, Stok Gudang, NG Disposal & Laporan Stok (Frontend):**
  - Menambahkan [NgCrusherInventoryModal.tsx](./erp-next/src/components/master-data/NgCrusherInventoryModal.tsx) serta strip ringkasan nilai aktual/NG/Material Crusher dan badge `NG` / `Quar` per gudang pada [master-data/products/page.tsx](./erp-next/src/app/(admin)/master-data/products/page.tsx).
  - Memperbarui [ProductDetailModal.tsx](./erp-next/src/components/master-data/ProductDetailModal.tsx), [persediaan-barang/stok-gudang/page.tsx](./erp-next/src/app/(admin)/persediaan-barang/stok-gudang/page.tsx), [manufacturing/ng-disposal/page.tsx](./erp-next/src/app/(admin)/manufacturing/ng-disposal/page.tsx), dan [reports/stok/page.tsx](./erp-next/src/app/(admin)/reports/stok/page.tsx) agar stok aktual, stok NG, konversi Crusher, dan total nilainya tampil seragam dan terintegrasi.

### Penyatuan Approval Produk Baru (`MDP`/`INV_NEW`) ke Tab Master Inventory & Redesign Detail Produk
- **Backend ([approvalController.js](./erp-express/src/controllers/approvalController.js)):**
  - Menyatukan query `getApprovalRequests(type='inv_change')` dan perhitungan badge `getPendingCounts` untuk seluruh tipe approval yang menargetkan `products` (`MDP`, `INV_NEW`) ke dalam tab **Master Inventory** (`inv_change`).
  - Memperkaya data `requestable` untuk tabel `products` dengan `category_name`, `supplier_name`, `buy_price_l1` & `sell_price_l1` dari `product_units`, daftar `warehouses` dari `product_locations`, serta daftar `product_suppliers` dan flag `is_multi_supplier`.
- **Frontend:**
  - Memperbarui [approval-request/page.tsx](./erp-next/src/app/(admin)/budgeting/approval-request/page.tsx) dan [FloatingApprovalButton.tsx](./erp-next/src/components/ui/FloatingApprovalButton.tsx) agar approval penambahan produk baru (`MDP` / `INV_NEW`) tidak membuka tab terpisah, melainkan selalu masuk ke tab **Master Inventory**.
  - Memperbarui tampilan kartu ringkasan di [ApprovalList.tsx](./erp-next/src/components/approval/ApprovalList.tsx) serta tampilan detail modern di [ApprovalDetailModal.tsx](./erp-next/src/components/approval/ApprovalDetailModal.tsx) berisi *Nama Produk, Kode Barang, Part Name, Kategori, Supplier/Customer, Pcs/Pack, Asset (Ya/Tidak), Mandatory (Ya/Tidak), Harga Beli, Harga Jual, Gudang, Multi Supplier atau bukan,* dan *Catatan*.

### Perbaikan Routing Notifikasi Approval & Sinkronisasi Tab Dinamis
- Memperbaiki [FloatingApprovalButton.tsx](./erp-next/src/components/ui/FloatingApprovalButton.tsx) (`handleNotificationClick`) agar pencocokan tab bawaan menggunakan kode/nama persis dan tidak salah mengarahkan tipe approval dinamis (seperti `Master Data Product` / `MDP`, `Approval Inventory`, `PO`, dll.) ke tab `inv_change` hanya karena kemiripan kata (`"master data"` / `"inventory"`).
- Menambahkan sinkronisasi `tabParam` via `useEffect` pada [approval-request/page.tsx](./erp-next/src/app/(admin)/budgeting/approval-request/page.tsx) agar pergantian parameter `?tab=...` dari notifikasi langsung berpindah tab secara otomatis meskipun halaman sudah terbuka.

### Approval Type Berbasis Menu ERP (Otomatis Mengikuti Preset Menu)
- **Backend Menu Preset & Migrasi:**
  - Menambahkan katalog preset menu ERP terstruktur di [approvalMenus.js](./erp-express/src/config/approvalMenus.js) (mencakup modul Persediaan Barang termasuk **Inventory (Penambahan Produk Baru)** dan **Inventory (Perubahan Data Produk)**, Supplier & Pembelian, Customer & Penjualan, Manufacturing, Kas/Bank, serta General Ledger & Budgeting).
  - Menambahkan endpoint `GET /api/approval-types/menus` (beserta prefix `/api/approvals/approval-types/menus`) pada [approval.js](./erp-express/src/routes/approval.js) dan [approvalController.js](./erp-express/src/controllers/approvalController.js) untuk memfilter preset sesuai tabel database aktif serta mengisi otomatis seluruh metadata (`approval_code`, `approval_name`, `target_table`, kolom ref/nominal/tanggal/status, dan `auto_trigger`) saat `menu_key` dipilih.
  - Menambahkan migrasi idempoten [add_menu_key_and_product_status.js](./erp-express/src/migrations/add_menu_key_and_product_status.js) untuk kolom `approval_types.menu_key` serta kolom `status` (`DEFAULT 'Approved'`) pada tabel `products`, `adjustments`, dan `ap_payments`.
- **Frontend UI & Status Inventory:**
  - Mengubah modal [ApprovalTypeModal.tsx](./erp-next/src/components/approval/ApprovalTypeModal.tsx) agar menampilkan pilihan **Menu ERP** terlebih dahulu sehingga seluruh field teknis mengikuti otomatis, sementara opsi tabel SQL dan kolom teknis ditempatkan pada panel lipat opsional (*Pengaturan Teknis Lanjutan*).
  - Memperbarui tampilan daftar tipe pada [settings/approval/page.tsx](./erp-next/src/app/(admin)/settings/approval/page.tsx) agar menampilkan label Menu ERP yang ramah pengguna.
  - Menambahkan field `status` pada response [productController.js](./erp-express/src/controllers/productController.js) dan badge status approval (`Waiting for Approval` / `Rejected`) pada tabel daftar produk di [master-data/products/page.tsx](./erp-next/src/app/(admin)/master-data/products/page.tsx).

### Perbaikan Bug `POST /api/products` (`Column count doesn't match value count`) (`c020715`)
- Memperbaiki query `INSERT INTO products` di `createProduct` pada [productController.js](./erp-express/src/controllers/productController.js) yang sebelumnya memiliki 30 kolom namun hanya 29 placeholder `VALUES` (kurang 1 placeholder `?` untuk kolom `valuation_method`) sekaligus menambahkan fallback `?? null` / `|| null` agar parameter `undefined` tidak ditolak `mysql2`.

---

## [2026-12-07]

### Dokumentasi Diagram Sistem & Alur Menu (Editable Draw.io)
- Menambahkan file mentahan **Draw.io (`.drawio` XML)** yang dapat langsung dibuka, diedit, dan diekspor ke PNG/SVG/PDF resolusi tinggi:
  - [erp-menu-flow.drawio](./docs/diagrams/erp-menu-flow.drawio): 5 tab diagram alur **Top-to-Bottom (`START` di atas hingga `END` di bawah)** dengan kartu poin penting terstruktur (`html=1` + badge level/step): *1. Full System ERP (Atas ke Bawah)*, *2. Jalur Pembelian (MRP-PR-PO-AP)*, *3. Jalur Produksi (WO-MPP-QC-FG)*, *4. Jalur Penjualan & AR*, serta *5. Kas Bank, GL & Laporan*.
  - [erp-database-erd.drawio](./docs/diagrams/erp-database-erd.drawio): 5 tab Entity Relationship Diagram (ERD) database MySQL `db_ims_epu` dengan koordinat baris kolom tetap (non-overlapping), kode warna PK/FK kontras untuk Light/Dark mode, dan routing relasi bersih.

---

## [2026-12-04]

### Akuntansi Terpadu, Jurnal Otomatis, Buku Besar & Laporan Keuangan (7 Modul ERP)
- **Database Migration & Seeding COA (`erp-express/src/migrations/complete_accounting_and_modules.js`):**
  - Melengkapi struktur `chart_of_accounts` (`level`, `parent_id`, `category_id`, `normal_balance`, `report_group`, `is_header`, `opening_balance`, `description`) dan melakukan seeding **50 akun COA standar manufaktur** beserta kategori (`gl_categories`).
  - Menambahkan tabel baru akuntansi & sub-modul: `gl_account_mappings`, `cost_centers`, `gl_budgeting`, `gl_budgeting_cc`, `financial_ratios`, `gl_templates`, `cash_transactions`, `bank_reconciliations`, `ap_payment_requests`, `import_expenses`.
  - Memperluas kolom integrasi akuntansi (`journal_id`, `bank_account_id`, `coa_id`, `total_amount`, `ppn_amount`) pada tabel pembelian, penjualan, piutang, bank, penyesuaian stok, stock opname, `ppns`, dan `pphs`, serta mendaftarkan key permission laporan & kas/bank pada `permissions`.
- **Mesin Jurnal Otomatis & Pelaporan (`erp-express/src/services/accountingService.js`):**
  - Implementasi `postJournal`, `deleteJournalBySource`, `resolveCoaId`, `resolveBankCoaId`, dan `syncBankBalancesByCoaIds` dengan validasi keseimbangan `Debit == Kredit` secara atomik dan idempoten.
  - Query laporan keuangan real-time langsung dari `journal_entries` + `journal_entry_lines`: `getGeneralLedger` (Buku Besar dengan saldo awal & saldo berjalan), `getTrialBalance` (Neraca Saldo), `getProfitAndLoss` (Laba Rugi), `getBalanceSheet` (Neraca), `getCashFlow` (Arus Kas), dan `getFinancialRatiosReport`.
- **Controller & Route Backend Baru serta Integrasi Jurnal Otomatis:**
  - `erp-express/src/controllers/generalLedgerController.js` & `erp-express/src/routes/generalLedger.js`: CRUD penuh Akun GL, GL Kategori, Cost Center, Budgeting GL & Cost Center, Rumus Rasio Keuangan, GL Templates, GL Default Mappings, Transaksi GL (Jurnal Manual & Otomatis), serta endpoint Buku Besar & Laporan Keuangan (`/api/gl/*`).
  - `erp-express/src/controllers/cashBankController.js`, `erp-express/src/routes/cashBank.js`, `erp-express/src/controllers/bankAccountController.js`: Implementasi `cash-transactions` (Kas Masuk, Kas Keluar, Saldo Awal, Transfer Kas/Bank) dan `bank-reconciliations` (termasuk jurnal biaya admin & jasa giro) dengan sinkronisasi saldo rekening bank dari Buku Besar.
  - **Supplier & Pembelian (`purchaseController.js`, `purchaseInvoiceController.js`, `purchasePaymentController.js`, `purchaseExtendedController.js`, `erp-express/src/routes/purchaseExtended.js`):** Upgrade Jurnal Otomatis pemisahan DPP & PPN Masukan pada Faktur Pembelian, perbaikan SQL & Jurnal Otomatis pada Pembelian Langsung (`pr_type === 'direct'`), Pelunasan Hutang, Biaya Impor (`/import-expenses`), Retur Pembelian & Retur PB (`/purchase-returns`), Pengajuan Pembayaran (`/ap-payment-requests`), Transaksi AP (`/transaksi-ap`), serta feed Jurnal AP/Pembelian/Biaya Impor (`/ap-journals`, `/purchase-journals`, `/import-expense-journals`).
  - **Customer & Penjualan (`salesController.js`, `salesMasterController.js`):** Menambahkan Jurnal Otomatis penjualan + pengakuan HPP/Persediaan FG (saat `product_cost`/`hpp` tersedia) pada `penjualan_langsung`, `penjualan_via_sj`, `penjualan_via_so`, penerimaan kas/bank piutang (`penerimaan_piutang`, `transaksi_ar`), `retur_penjualan`, serta sinkronisasi `jurnal_ar` dan `jurnal_penjualan` ke `journal_entries`.
  - **Persediaan & Lain-Lain (`adjustmentController.js`, `stockOpnameController.js`, `masterController.js`):** Jurnal Otomatis penyesuaian stok & rekonsiliasi stock opname ke COA persediaan vs selisih stok, serta dukungan `coa_id` pada `ppns` dan `pphs`.
  - **Laporan Terpadu (`financialReportController.js`, `erp-express/src/routes/report.js`):** Menambahkan `/reports/sales`, `/reports/stock`, dan `/reports/financial`.
- **Frontend UI (`erp-next`):**
  - Menghubungkan seluruh 9 halaman modul **General Ledger** (`akun-gl`, `gl-kategori`, `departemen`, `cost-center`, `budgeting`, `budgeting-cc`, `rumus-rasio-keuangan`, `gl-template`, `transaksi-gl` dengan tab Jurnal & Buku Besar).
  - Melengkapi **Kas & Bank** (`daftar`, `BankAccountModal.tsx` dengan pilihan COA & saldo awal, `transaksi`, `transaksi/baru`, membuat halaman baru `kas-bank/transfer`, serta melengkapi `rekonsiliasi` & `rekonsiliasi/baru`).
  - Melengkapi **Supplier & Pembelian** (`pengajuan-pembayaran`, `retur-pembelian`, `retur-pb`, `transaksi-ap`, `biaya-impor`, `jurnal-ap`, `jurnal-pembelian`, `jurnal-biaya-impor-v2` + komponen `SubLedgerJournalView.tsx`).
  - Memperbarui default status `Approved` pada halaman **Customer & Penjualan** (`penjualan-langsung`, `penjualan-via-sj`, `penjualan-via-so`, `penerimaan-piutang`, `transaksi-ar`, `retur-penjualan`) dan menambahkan tautan Konfigurasi Akuntansi GL pada `settings/general/page.tsx`.
  - Membuat 3 halaman **Daftar Laporan**: [reports/penjualan/page.tsx](./erp-next/src/app/(admin)/reports/penjualan/page.tsx), [reports/stok/page.tsx](./erp-next/src/app/(admin)/reports/stok/page.tsx), dan [reports/keuangan/page.tsx](./erp-next/src/app/(admin)/reports/keuangan/page.tsx) (Laba Rugi, Neraca, Buku Besar, Neraca Saldo, Arus Kas, Rasio Keuangan).

### Dokumentasi & Aturan Workspace
- Menambahkan [CHANGELOG.md](./CHANGELOG.md) yang merangkum seluruh histori pembaruan dari commit awal hingga pembaruan terbaru.
- Menambahkan aturan workspace [GEMINI.md](./GEMINI.md) agar setiap pembaruan sistem berikutnya selalu dicatat di `CHANGELOG.md`.

### Dynamic Approval Engine & Hybrid Approval MPP (`8aa2a11` — 2026-12-04 08:34)
- **Database Migration (`erp-express/src/migrations/add_dynamic_approval_and_mpp.js`):**
  - Menambahkan kolom metadata dinamis pada `approval_types` (`target_table`, `model_class`, `ref_column`, `amount_column`, `date_column`, `status_column`, `pending_status`, `approved_status`, `rejected_status`, `auto_trigger`, `trigger_on`, `summary_columns`) dan melakukan backfill tipe approval yang sudah ada.
  - Menambahkan kolom `request_mode` dan `notes_metadata` pada `approval_requests` untuk membedakan *pre-approval* dan *post-approval* darurat.
  - Membuat tabel baru `mpp_change_requests` untuk mencatat pengajuan edit terencana dan perubahan darurat (*emergency override* / *pause*).
  - Menambahkan Approval Type **`MPP` (`MPP (Jadwal Produksi)`)** dan Rule default aktif (`id = 54`).
- **Dynamic Approval Engine & Auto-Trigger Interceptor:**
  - Menambahkan pelacakan konteks request (`erp-express/src/services/requestContext.js`, `erp-express/src/config/db.js`, `erp-express/src/middleware/auth.js`, `erp-express/server.js`) agar penambahan *Approval Type* + *Approval Rule* baru yang terhubung ke tabel database otomatis memicu alur approval tanpa coding controller baru.
  - Memperbarui `erp-express/src/services/approvalService.js` dengan validasi whitelist skema `INFORMATION_SCHEMA`, sinkronisasi status sumber secara dinamis, serta logika **OR (Any-of-Level)** untuk beberapa *backup approver* pada level yang sama.
  - Memperbarui `erp-express/src/controllers/approvalController.js` & `erp-express/src/routes/approval.js` (endpoint `GET /approval-types/tables`, `PUT/DELETE /approval-types/:id`, serta query dinamis pada `getApprovalRequests`, `getPendingCounts`, dan `getNotifications`).
- **Hybrid MPP Approval (`planning_produksi`) & Mode Darurat:**
  - `erp-express/src/controllers/productionController.js` & `erp-express/src/routes/manufacturing.js`: Pembuatan MPP baru menunggu approval (`Waiting for Approval` -> `Rencana`), Pause kendala (`POST /planning-produksi/:id/pause`) selalu bebas tanpa blokir approval, edit normal melalui antrean `mpp_change_requests`, dan **Mode Darurat (`is_emergency`)** langsung menerapkan perubahan di lantai produksi sambil mengirim tiket *post-approval* ke atasan (serta opsi menandai mesin lama ke status `Maintenance`).
  - `erp-express/src/controllers/manufacturingController.js` & `erp-next/src/app/(admin)/manufacturing/work-order/page.tsx`: Memblokir pembuatan dan start Work Order dari MPP yang masih berstatus `Waiting for Approval` atau `Rejected`.
- **Frontend UI:**
  - `erp-next/src/components/approval/ApprovalTypeModal.tsx` & `erp-next/src/app/(admin)/settings/approval/page.tsx`: Form konfigurasi tabel, kolom referensi/status/nominal/tanggal, status mapping, dan auto-trigger.
  - `erp-next/src/app/(admin)/budgeting/approval-request/page.tsx`, `ApprovalList.tsx`, `ApprovalDetailModal.tsx`, `FloatingApprovalButton.tsx`: Penambahan tab dinamis dari database, tab **MPP (Produksi)**, banner `[DARURAT / POST-APPROVAL]`, komparasi perubahan MPP, serta tampilan detail generik untuk tipe approval kustom baru.
  - `erp-next/src/app/(admin)/manufacturing/mpp/page.tsx` & `erp-next/src/app/(admin)/manufacturing/mpp/[id]/page.tsx`: Penambahan **Mode Darurat (Emergency Override)**, pemilihan kategori & alasan kendala, tombol **Pause Kendala**, status visual `Waiting for Approval`/`Pause`/`Rejected`, serta riwayat perubahan darurat.

---

## [2026-11-21]

### Master Inventory pada Approval Rules (`dddab7f` — 2026-11-21 13:05)
- Menyeragamkan nama tipe & rule `INV_CHANGE` menjadi **Master Inventory** pada `approval_types` dan `approval_rules`, serta melengkapi backend `createApprovalRule`/`updateApprovalRule` di `erp-express/src/controllers/approvalController.js` agar mendukung struktur `pairs` (`requester`/`approver`).
- Mengurutkan dropdown Approval Type secara alfabetis di `erp-next/src/components/approval/ApprovalRuleModal.tsx`.
- Memperbaiki filter multi-kata di `erp-next/src/components/ui/SearchableSelect.tsx` dan penyesuaian routing di `erp-next/src/components/ui/FloatingApprovalButton.tsx`.

---

## [2026-11-18]

### Perbaikan Tampilan Tombol Approval Mobile (`cd9af92` — 2026-11-18 22:24)
- Memperbaiki `erp-next/src/components/ui/FloatingApprovalButton.tsx`, `erp-next/src/hooks/usePermission.ts`, dan `erp-next/src/app/login/page.tsx` agar tombol approval langsung tampil sesaat setelah login di tampilan mobile dengan sinkronisasi event `auth-change` dan `z-[70]`.

### Sistem Approval Perubahan Master Data Inventory (`ec673d5` — 2026-11-18 22:15)
- Menambahkan alur approval untuk perubahan Master Data Produk (`product_change_requests` / kode `INV_CHANGE`) di `erp-express/src/controllers/productController.js`, `approvalService.js`, dan `approvalController.js`.
- Menambahkan tab **Master Inventory** pada `erp-next/src/app/(admin)/budgeting/approval-request/page.tsx`, kartu daftar (`ApprovalList.tsx`), tabel komparasi data lama vs baru (`ApprovalDetailModal.tsx`), serta input alasan perubahan di `ProductModal.tsx`.

### Pembaruan Menu Stock Opname / STO (`bba351d` — 2026-11-18 21:50)
- Memperbarui `erp-express/src/controllers/stockOpnameController.js` dan `erp-next/src/app/(admin)/persediaan-barang/stok-opname/page.tsx`:
  - Memuat seluruh data produk jika filter gudang dan kategori dibiarkan kosong.
  - Menambahkan aksi edit draft eksplisit dan mengunci pengeditan setelah stok di-reconcile.
  - Mengubah klik baris transaksi agar langsung membuka tampilan detail penuh.

### Penyembunyian Daftar Laporan untuk Akun Admin (`8a9e00f` — 2026-11-18 19:56)
- Menyembunyikan menu **Daftar Laporan** khusus akun admin pada `Sidebar.tsx`, `dashboard/page.tsx`, `usePermission.ts`, dan `menuUtils.ts`.

### Penonaktifan Akses & Notifikasi Approval untuk Akun Admin (`fb1314e` — 2026-11-18 18:16)
- Menonaktifkan notifikasi approval untuk akun `admin@epu.com` di `approvalController.js` dan `FloatingApprovalButton.tsx`, serta mencabut akses halaman Approval Request (`usePermission.ts` & `approval-request/page.tsx`).

### Filter Notifikasi Approval & Pembersihan Approval PR (`f70418a` — 2026-11-18 18:06)
- Memfilter notifikasi approval agar hanya tampil untuk *assigned approver* dan *creator* terkait saja (`approvalController.js`, `FloatingApprovalButton.tsx`).
- Menghapus transaksi PR tertunda beserta notifikasi approval Purchase Request (`PR`).

### Hak Akses Manufacturing & QC Penuh untuk Admin (`f49113a` — 2026-11-18 17:44)
- Memberikan hak akses penuh menu Manufacturing & QC ke role Admin dan akun `admin@epu.com` di `db_ims_epu` dengan sinkronisasi auth real-time (`server.js`, `db.js`, `routes/auth.js`, `usePermission.ts`).

### MRP Auto-Schedule Tanpa Pembuatan PR (`759ed1f` — 2026-11-18 17:29)
- Menambahkan mekanisme otomatis pengisian jadwal kedatangan vendor saat MRP disetujui ketika toggle Release PR dimatikan tanpa membuat Purchase Request (`mrpController.js`, `approvalService.js`, `mrp/page.tsx`).

### Perbaikan Lebar Sidebar & Text Wrapping (`c5b0272` — 2026-11-18 17:12)
- Melebarkan sidebar menjadi `270px`, menghapus pembatas `max-height` yang memotong menu, dan mengizinkan wrapping teks menu (`layout.tsx`, `Sidebar.tsx`, `routePermissions.ts`).

### Relokasi Menu Produksi & QC ke Manufacturing (`90ad7da` — 2026-11-18 16:59)
- Memindahkan menu produksi dan QC dari modul Inventory ke Manufacturing serta mengaktifkan sinkronisasi permission di background (`constants.ts`, `usePermission.ts`).

### Perbaikan Keamanan Halaman Login (`337af09` — 2026-11-18 16:53)
- Menghapus trigger keydown tersembunyi `'epu'` dan multi-click pada `erp-next/src/app/login/page.tsx`.

### Transformasi Dashboard Berbasis Role (`8d23a4c` — 2026-11-18 16:48)
- Mengubah dashboard utama menjadi kontainer modul berbasis role, memisahkan dashboard budgeting (`budgeting/dashboard/page.tsx`, `budgeting/page.tsx`), dan merapikan divider kosong di sidebar (`Sidebar.tsx`, `menuUtils.ts`, `constants.ts`, `routePermissions.ts`).

### Penyesuaian Backend Port & Docker (`7c26f7b`, `68e6caf` — 2026-11-18 15:26–15:39)
- Mengonfigurasi port backend Express menjadi `2121`, database `db_ims_epu`, `INTERNAL_BACKEND_URL=http://erp-backend:2121` pada Dockerfile/Next config, serta pembaruan `PANDUAN_SETUP_SERVER.md`.

### Pembersihan File Sementara Repositori (`4c44fce` — 2026-11-18 11:14)
- Menghapus 54 file spreadsheet, dump SQL, PDF, dan HTML pratinjau yang tidak seharusnya berada di root repositori.

---

## [2026-10-29]

### Konfigurasi Port Docker & Startup (`cacc9b4` — 2026-10-29 15:04)
- Mengatur port frontend ke `1212` dan backend ke `2121` pada `docker-compose.yml`, Dockerfile, `next.config.ts`, `package.json`, dan skrip `start-all.*` / `start-tunnel.bat`.

### Inisialisasi Sistem ERP EPU (`4334734` — 2026-10-29 11:21)
- Commit awal monorepo `erp-system` berisi frontend (`erp-next/`), backend API (`erp-express/`), arsip aplikasi lama (`erp-laravel (Archive)/`), dokumen panduan (`documentation/`), serta konfigurasi Docker dan skrip instalasi.
