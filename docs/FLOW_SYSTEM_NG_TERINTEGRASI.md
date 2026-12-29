# Dokumentasi Flow System NG Terintegrasi — ERP System EPU

Dokumen ini menjadi acuan resmi alur pengendalian **Stock Aktual (`OK`)**, **Stock NG (`NG` / `Hold` / `Quarantine`)**, **Crusher (Regrind)**, **Pembelian**, **Penjualan**, **Manufaktur**, **Quality Control**, hingga **Buku Besar (General Ledger)** pada repositori `erp-system`.

---

## 1. Prinsip Dasar Kondisi Stok (`warehouse_stocks.stock_condition`)

Semua gudang memisahkan saldo fisik menjadi empat kondisi yang tidak boleh tercampur:

| Kondisi (`stock_condition`) | Makna Operasional | Dihitung sebagai Actual Stock (`OK`) / Siap Jual & Pakai? |
| :--- | :--- | :--- |
| **`OK`** | Stok bagus siap pakai produksi atau siap kirim ke customer. | **Ya** (sinkron ke `product_locations.stock` & `products.product_quantity`) |
| **`NG`** | Stok cacat teridentifikasi (produksi, QC, retur material kontaminasi, balikan customer). | **Tidak** (tampil di kolom `Stock NG` & panel per gudang) |
| **`Hold`** | Stok cacat yang masih dapat diperbaiki (*Rework / Repair* → menunggu hasil perbaikan & re-QC). | **Tidak** (tampil di `Stock NG` hingga selesai `Rework` → `OK` atau gagal → `NG`) |
| **`Quarantine`** | Stok yang dikarantina menunggu investigasi Quality atau klaim/retur ke Supplier (`Vendor Claim`) / dari Customer (`Customer Claim`). | **Tidak** (tampil di `Stock NG` sampai disposisi selesai) |

---

## 2. Alur NG 4 Tahap (Hulu ke Hilir)

### Tahap 1 — Gudang Material/Component (`WH / MATKOM`) → Produksi (`PROD`)
*Kasus: Material mengalami kontaminasi atau Component reject teridentifikasi saat pengiriman maupun selama produksi.*

1. **Pengiriman (`STORE_TO_PROD`) & Produksi (`PROD`):**
   - Jika terdapat selisih/cacat saat penerimaan di Produksi (`penerimaan-material-produksi`), atau ditemukan **Material Kontaminasi** / **Component Reject** saat produksi berjalan (`retur-material-matkom` atau `realisasi-produksi` insert molding):
   - Barang bermasalah dikembalikan ke **`MATKOM` (`warehouse_id = 1`)** dalam kondisi **`NG`** (untuk kontaminasi material) atau **`Quarantine`** (untuk component reject supplier).
2. **Tindak Lanjut Terintegrasi:**
   - **Component Reject:** membentuk tiket **`Vendor Claim`** (`vendor_claims`) + **`NG Disposal`** (`action_taken = Returned_To_Vendor`) + permintaan pengiriman pengganti ke produksi (**`Material Replacement`** / `material_issuance_replacements`). Jika diretur ke supplier melalui **Retur Pembelian (`purchase_returns`)**, stok `Quarantine`/`NG` di `MATKOM` berkurang, hutang/faktur supplier terpotong, dan jurnal **Pembelian & GL** terbentuk (*Dr. Hutang Dagang `21100` / Cr. Persediaan `11200` + PPN Masukan `11500`*).
   - **Material Kontaminasi:** masuk ke antrian **`NG Disposal`** di `MATKOM` untuk keputusan Quality/Warehouse — apakah masih bisa disortir/lolos kembali (`Released_OK`), masuk **Crusher** (jika kompatibel), atau dimusnahkan (`Disposed` → *Dr. Selisih/Kerugian Stok `51100` / Cr. Persediaan `11400`*).

---

### Tahap 2 — Produksi (`PROD`) → QC Gate (`WIP`)
*Kasus: Saat barang keluar dari mesin (`WIP`), operator mencatat hasil `OK` dan `NG`, lalu QC memverifikasi tindakan NG.*

1. **Realisasi Output Mesin (`realisasi-produksi`):**
   - Qty **`OK`** menambah stok **`OK` WIP** di **Gudang Produksi (`PROD`, `warehouse_id = 2`)**.
   - Qty **`NG`** menambah stok **`NG` WIP** di `PROD` dan otomatis membuat tiket **`ng_disposals`** (`source_type = 'Production'`, tertaut ke `production_outputs.ng_disposal_id`) — atau langsung 1-langkah ke **Crusher** bila opsi *Langsung Proses ke Crusher* dipilih.
2. **Verifikasi QC atas WIP NG (`qc-gate`, `quality-control`, `ng-disposal`):**
   - **Ke Crusher (`Sent_To_Crusher`):** WIP `NG` dikurangi, masuk menjadi **Material Crusher/Regrind (`OK` di `MATKOM`)**, mencatat `crusher_logs` (produk asal WIP → material regrind, pengurangan qty NG, nilai NG, nilai Material Crusher, *yield loss*), dan memposting jurnal GL otomatis (*Dr. Persediaan Material Regrind `11400` + Selisih/Yield Loss `51100` vs Cr. Persediaan WIP `11410`*).
   - **Repair / Rework (`NG_REPAIRABLE` / `Rework`):** WIP `NG` dipindahkan ke kondisi **`Hold`** (`status = 'PENDING_REPAIR'`); setelah diperbaiki (`repairOutputSubmit`), stok kembali ke antrian cek QC (`SFG_PENDING_QC`) atau jika gagal repair masuk kembali ke `NG` / Crusher.
   - **Disposal (`Disposed`):** stok `NG` dimusnahkan dan diposting ke jurnal GL.

---

### Tahap 3 — QC Gate (`SFG`) → Gudang Finished Goods (`WHFG`)
*Kasus: Barang tahap SFG diperiksa Team Quality. Yang `NG` diverifikasi ke Crusher/Repair/Disposal; yang `OK` menjadi `FG` saat diterima masuk ke stok `WHFG`.*

1. **Pemeriksaan QC Gate (`qc-gate` — Konversi `WIP → SFG`):**
   - Dalam satu pemeriksaan QC Gate, batch WIP bisa dipecah menjadi **Qty Lolos (`OK` → `SFG`)** dan **Qty Cacat (`NG`)**:
     - **Qty `OK` (`Verified_QC`):** jika dikonversi ke produk SFG (`sfg_product_id`), stok `OK` WIP dikurangi dan stok `OK` SFG di `PROD` (`warehouse_id = 2`) bertambah membawa HPP WIP.
     - **Qty `NG`:** memotong stok `OK` WIP yang gagal cek, masuk kondisi `NG` (untuk Crusher/Disposal) atau `Hold` (`PENDING_REPAIR`), serta otomatis membuat baris pecahan output + tiket `ng_disposals` (`source_type = 'QC_Gate'`).
2. **Serah Terima Masuk `WHFG` (`SFG → FG`):**
   - Barang baru resmi berstatus **Finished Goods (`FG`)** dan bertambah di stok **`WHFG` (`warehouse_id = 3`, `OK`)** setelah diterima melalui proses `receiveFinishedGoods` (memindahkan stok `OK` dari `PROD` ke `WHFG` dengan HPP BOM dan memposting jurnal GL transfer *Dr. Persediaan FG `11420` / Cr. Persediaan WIP `11410`*).

---

### Tahap 4 — Gudang Finished Goods (`WHFG`) → Customer (SJ Balikan NG + Tukar Guling → Quality)
*Kasus: Barang yang sudah memiliki Surat Jalan ditemukan NG saat pengiriman/penerimaan customer, dibuatkan Surat Jalan Balikan NG (dengan tukar guling), kembali ke `WHFG`, lalu ditransfer ke Quality untuk pengecekan NG Total vs Repair.*

1. **Surat Jalan Balikan NG & Tukar Guling (`sj-balikan` / `retur-surat-jalan`):**
   - Mengacu pada **Surat Jalan (`surat_jalan`)** awal pengiriman customer:
     - **Surat Jalan Balikan NG (`sj_balikan_logs`):** mencatat barang & qty NG yang ditarik kembali.
     - **Masuk Karantina `WHFG`:** qty NG yang kembali otomatis masuk ke **`WHFG` (`warehouse_id = 3`) kondisi `Quarantine`** (tidak ikut terjual sebagai stok `OK`) dan membentuk tiket **`customer_claims`** + **`ng_disposals` (`Customer_Claim`)**.
     - **Tukar Guling (`DO-TG/...`):** jika dipilih tukar guling, sistem memotong stok pengganti **`OK` dari `WHFG` (`warehouse_id = 3`)** dan menerbitkan **Surat Jalan Pengganti (Tukar Guling)** ke customer yang sama sehingga pengiriman terpenuhi tanpa menggandakan tagihan penjualan.
2. **Transfer `WHFG` → Team Quality (`FG_TO_QC_CLAIM` / `qc-claim-investigasi`):**
   - Barang karantina di `WHFG` dikirim ke Quality untuk sortir & investigasi:
     - **NG Total (Tidak Bisa Repair):**
       - Masuk **Crusher** (`Sent_To_Crusher` → menjadi Material Crusher/Regrind di `MATKOM`, mengurangi stok karantina/NG di `WHFG`, + jurnal GL), atau
       - **Disposal** (`Disposed` → penghapusan stok NG total + jurnal GL kerugian).
     - **Dapat Di-Repair (`Rework`):** dipindahkan dari `Quarantine` `WHFG` ke kondisi **`Hold`** di Produksi (`warehouse_id = 2`) dan dibuatkan tiket `ng_disposals` (`Rework`, `In_Progress`); setelah selesai repair & lolos re-QC, stok dikembalikan menjadi **`OK` di `WHFG`**.
     - **Lolos Ulang (`OK`):** dilepas dari `Quarantine` kembali ke Actual Stock **`OK` di `WHFG`**.
3. **Retur Penjualan Finansial (`retur-penjualan`):**
   - Apabila retur tidak menggunakan tukar guling melainkan pengurangan piutang/penjualan, `retur_penjualan` mencatat penyesuaian stok di `WHFG` (`OK` atau `Quarantine` + tiket NG) serta memposting jurnal **Retur Penjualan & Pembalikan HPP** ke **Buku Besar (GL)**.

---

## 3. Ringkasan Jurnal Otomatis ke Buku Besar (General Ledger)

| Transaksi / Penyelesaian NG | Debit (Akun GL) | Kredit (Akun GL) |
| :--- | :--- | :--- |
| **Produksi / QC / Claim → Crusher** | Persediaan Regrind (`11400`) & Yield Loss (`51100`) | Persediaan WIP (`11410`) / FG (`11420`) / Barang (`11200`) |
| **NG → Disposal / Pemusnahan Total** | Selisih / Kerugian Disposal (`51100`) | Persediaan WIP (`11410`) / FG (`11420`) / Material (`11400`) |
| **Penerimaan SFG → FG (`WHFG`)** | Persediaan Finished Goods (`11420`) | Persediaan WIP (`11410`) |
| **Klaim / Retur Pembelian ke Supplier** | Hutang Dagang (`21100`) | Persediaan Barang (`11200`) & PPN Masukan (`11500`) |
| **Penjualan & Pengiriman (COGS + Revenue)** | Kas/Bank (`11102`) atau Piutang (`11300`), HPP (`51000`) | Penjualan (`41000`), PPN Keluaran (`21200`), Persediaan FG (`11420`) |
| **Retur Penjualan (Financial)** | Retur Penjualan (`41100`), Persediaan FG (`11420`) *(jika HPP dibalik)* | Piutang Usaha (`11300`), HPP (`51000`) |
