# Changelog — ERP System EPU

Catatan lengkap seluruh riwayat pembaruan, perbaikan bug, perubahan database, dan penambahan fitur pada repositori `erp-system` (`erp-next` & `erp-express`).

> **Aturan Pembaruan:** Setiap ada update, perbaikan, atau penambahan fitur baru, catatan perubahan **wajib** ditambahkan ke file ini sebelum menyelesaikan pekerjaan (mengikuti aturan workspace di [GEMINI.md](./GEMINI.md)).

---

## [2026-12-08]

### Perbaikan Bug `POST /api/products` (`Column count doesn't match value count`)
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
