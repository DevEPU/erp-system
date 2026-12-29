# Flow Pergerakan Barang Berdasarkan Transaksi: MRP hingga Surat Jalan (+ Titik NG)

Dokumen ini menjelaskan **pergerakan fisik dan kondisi stok (`warehouse_stocks.stock_condition`)** pada setiap transaksi di ERP System EPU mulai dari **perencanaan `MRP`** hingga **`Surat Jalan` ke Customer**, termasuk seluruh **titik temuan `NG`** di sepanjang rantai proses.

> **Referensi Kode Gudang & Kondisi Stok di Sistem:**
> - **Gudang `WH 1` (`MATKOM`):** Gudang Material & Komponen
> - **Gudang `WH 2` (`PROD`):** Gudang Lantai Produksi (Bahan di Produksi, `WIP`, dan `SFG`)
> - **Gudang `WH 3` (`WHFG`):** Gudang Finished Goods (Barang Jadi siap kirim & karantina retur customer)
> - **4 Kondisi Stok (`stock_condition`):**
>   - **`OK`** → *Actual Stock* (dihitung ke saldo siap pakai / siap jual pada `product_locations.stock` & `products.product_quantity`)
>   - **`NG`** → Barang cacat / kontaminasi (tampil di kolom `Stock NG` & antrian `Penanganan NG & Disposal`)
>   - **`Hold`** → Barang cacat yang masih bisa di-*repair / rework*
>   - **`Quarantine`** → Barang ditahan untuk investigasi QC / klaim supplier (`Vendor Claim`) atau customer (`Customer Claim`)

---

## 1. Diagram Alur Pergerakan Barang & Titik NG

```mermaid
flowchart TD
    %% 1. PERENCANAAN & PENGADAAN
    OS["Order Sheet / Forecast<br/>(Marketing)"] --> MRP["1. MRP (Material Planning)<br/>Hitung BOM vs Stok OK MATKOM"]
    MRP -->|"Release PR = Aktif"| PRPO["2A. PR ➔ Purchase Order (PO)"]
    MRP -->|"Release PR = Nonaktif"| SCH["2B. Auto-Schedule Vendor"]
    PRPO --> BPB["3. Terima Barang (BPB) /<br/>Penerimaan dari Schedule"]
    SCH --> BPB

    %% TITIK NG 1: PENERIMAAN BARANG
    BPB -->|"Qty OK"| MAT_OK["WH 1 MATKOM<br/>Kondisi: OK (+Saldo)"]
    BPB -.->|"TITIK NG 1: Qty NG / Quar"| MAT_NG1["WH 1 MATKOM (NG / Quarantine)<br/>+ Tiket Vendor Claim & NG Disposal"]
    MAT_NG1 -.->|"Retur PB / Retur Pembelian"| SUP_RET["Kembali ke Supplier<br/>(-Saldo NG/Quar & Potong AP)"]

    %% 2. PENGELUARAN KE PRODUKSI
    WO["4. Work Order (WO) &<br/>MPP (Jadwal Mesin Approved)"] --> ISS["5. Realisasi Bahan Baku<br/>(Material Issuance + STORE_TO_PROD)"]
    MAT_OK -->|"Deduct WH 1 OK"| ISS
    ISS -->|"Terima Checksheet OK"| PROD_MAT["WH 2 PROD<br/>Bahan Baku Kondisi: OK"]

    %% TITIK NG 2: RETUR MATERIAL / COMPONENT REJECT
    ISS -.->|"TITIK NG 2A: Reject saat Terima"| PROD_QUAR["WH 2 PROD (Quarantine)<br/>+ Vendor Claim"]
    PROD_MAT -.->|"TITIK NG 2B: Produksi ke MATKOM<br/>(Material Kontaminasi / Comp. Reject)"| MAT_NG2["WH 1 MATKOM (NG / Quarantine)<br/>+ NG Disposal / Vendor Claim"]
    MAT_NG2 -.->|"Tab Replacement"| ISS

    %% 3. PROSES PRODUKSI (MESIN -> WIP)
    PROD_MAT -->|"Konsumsi BOM"| OUT["6. Realisasi Hasil Produksi<br/>(Output Mesin)"]
    OUT -->|"Qty OK"| WIP_OK["WH 2 PROD<br/>WIP Kondisi: OK"]
    OUT -.->|"TITIK NG 3: Qty NG Mesin"| WIP_NG["WH 2 PROD (NG)<br/>+ NG Disposal (Production)"]
    WIP_NG -.->|"Opsi Langsung Crusher /<br/>Proses di NG Disposal"| CRH["7A. Crusher / Regrind<br/>(-WIP NG ➔ +Material Regrind OK ke WH 1 MATKOM)"]

    %% 4. QC GATE (WIP -> SFG)
    WIP_OK -->|"Serah-Terima PROD_TO_QC /<br/>Inspeksi QC Gate"| QCG["7. Quality Control & QC Gate<br/>(Verifikasi WIP ➔ SFG)"]
    QCG -->|"Qty Lolos Verified_QC"| SFG_OK["WH 2 PROD<br/>SFG Kondisi: OK"]
    QCG -.->|"TITIK NG 4A: Bisa Repair"| HOLD_PROD["WH 2 PROD (Hold / PENDING_REPAIR)<br/>➔ Terima Rework Produksi ➔ Re-QC"]
    HOLD_PROD -.-> QCG
    QCG -.->|"TITIK NG 4B: NG Total"| WIP_NG

    %% 5. MASUK WHFG & SURAT JALAN
    SFG_OK -->|"8. QC Gate ke FG<br/>(receiveFinishedGoods)"| WHFG_OK["WH 3 WHFG<br/>Finished Goods Kondisi: OK"]
    WHFG_OK -->|"9. Surat Jalan (DO) /<br/>Penjualan ke Customer"| CUST["Customer<br/>(Barang Terkirim)"]

    %% TITIK NG 6: BALIKAN CUSTOMER
    CUST -.->|"TITIK NG 5: Temuan NG Customer<br/>10. Surat Jalan Balikan / Retur SJ"| WHFG_QUAR["WH 3 WHFG (Quarantine)<br/>+ Customer Claim & NG Disposal"]
    WHFG_QUAR -.->|"Jika Opsi Tukar Guling (DO-TG)"| WHFG_OK
    WHFG_QUAR -.->|"Transfer FG_TO_QC_CLAIM"| QC_CLM["11. Investigasi Quality Control"]
    QC_CLM -.->|"Lolos Ulang"| WHFG_OK
    QC_CLM -.->|"Perlu Repair"| HOLD_PROD
    QC_CLM -.->|"NG Total (Crusher / Disposal)"| CRH
```

---

## 2. Rincian Pergerakan Stok per Titik Transaksi (Normal vs NG)

### Tahap 1 — `MRP` ➔ `PR / PO / Schedule` *(Belum Ada Pergerakan Fisik)*
- **Transaksi:** `MRP (Material Planning)` ➔ (jika *Release PR* aktif: `Permintaan Pembelian` ➔ `Purchase Order`) atau (jika *Release PR* nonaktif: `Schedule Pengiriman`).
- **Pergerakan Barang:** **Belum ada perubahan saldo gudang.**
  - MRP hanya **membaca** kebutuhan komponen dari **BOM** terhadap **Order Sheet / Forecast**, lalu membandingkannya dengan saldo **Stok Aktual (`OK`) di `WH 1 (MATKOM)`** (stok `NG`, `Hold`, dan `Quarantine` tidak dihitung sebagai stok siap pakai).

---

### Tahap 2 — `Terima Barang (BPB)` / `Penerimaan dari Schedule` *(Barang Masuk dari Supplier)*
- **Alur Normal (`OK`):**
  - **Gudang Terdampak:** **`WH 1 (MATKOM)` (`+Qty OK`)**, HPP dihitung *weighted average* berdasarkan harga PO/master.
  - **Status:** Siap dikeluarkan ke Produksi.
- **Jika Ada NG (`Titik NG 1`):**
  - Saat penerimaan ditemukan barang rusak/reject, isi kondisi baris sebagai **`NG`** atau **`Quarantine`**:
    - **Gudang Terdampak:** **`WH 1 (MATKOM)` (`+Qty NG` atau `+Qty Quarantine`)** — **tidak** menambah saldo `OK`.
    - **Dokumen Otomatis:** terbentuk tiket **`NG Disposal`** (`source_type = 'Vendor_Claim'`, `action_taken = 'Returned_To_Vendor'`).
    - **Penyelesaian:**
      - Retur ke pemasok lewat **`Retur PB` / `Retur Pembelian`** → mengurangi stok `Quarantine`/`NG` di `WH 1 (MATKOM)` serta memotong tagihan/hutang supplier.
      - Atau diputuskan via **`Penanganan NG & Disposal`** (misalnya sortir `Released_OK` / `Disposed`).

---

### Tahap 3 — `Work Order`, `MPP`, & `Realisasi Bahan Baku` *(`MATKOM` ➔ `PROD`)*
- **Prasyarat:** `Work Order` sudah dibuat dan `MPP (Jadwal Mesin)` berstatus disetujui (atau *Mode Darurat* aktif).
- **Alur Normal (`OK`):**
  1. **Gudang MATKOM (`Realisasi Bahan Baku` / Tab `Realisasi`):**
     - Mengurangi **`WH 1 (MATKOM)` (`-Qty OK`)** (sesuai supplier bila multi-vendor) dan menambah **`WH 2 (PROD)` (`+Qty OK`)** serta memperbarui `qty_issued` pada Work Order.
  2. **Lantai Produksi (`Serah-Terima Produksi` Tab Store ke Produksi / `STORE_TO_PROD`):**
     - Mengonfirmasi checksheet penerimaan fisik di lantai kerja (`Received`).
- **Jika Ada NG (`Titik NG 2`):**
  - **2A. Ditolak saat serah-terima (`qty_rejected` pada `STORE_TO_PROD`):** masuk ke **`Quarantine`** di gudang tujuan + otomatis membentuk tiket `NG Disposal` (`Vendor_Claim`).
  - **2B. Ditemukan saat produksi berjalan (`Produksi ke MATKOM` / `PROD_TO_MATKOM_RETURN`):**
    - Jika **Material Kontaminasi (`NG`)** → saldo di `WH 2 (PROD)` dikurangi, masuk ke **`WH 1 (MATKOM)` kondisi `NG`** + tiket `NG Disposal` (`Sent_To_Crusher` / `Disposed`).
    - Jika **Component Reject (`Quarantine`)** → saldo di `WH 2 (PROD)` dikurangi, masuk ke **`WH 1 (MATKOM)` kondisi `Quarantine`** + tiket `NG Disposal` + tiket `vendor_claims` (`QUARANTINED`).
    - Jika dicentang **Minta Pengganti**, otomatis terbentuk antrian di **`Realisasi Bahan Baku` Tab `Replacement`** sehingga gudang `MATKOM` mengirim komponen pengganti `OK` ke produksi.

---

### Tahap 4 — `Realisasi Hasil Produksi` *(Konsumsi Bahan ➔ Output Mesin `WIP`)*
- **Alur Normal (`OK`):**
  - **Bahan Baku/Komponen:** sistem otomatis **mengurangi saldo `OK` di `WH 2 (PROD)`** sebesar `(Qty OK + Qty NG) × Pemakaian BOM`.
  - **Hasil Produksi (`WIP`):** menambah **`WH 2 (PROD)` (`+Qty OK`)** untuk produk WIP dengan status `WIP` (menunggu pemeriksaan QC Gate).
- **Jika Ada NG (`Titik NG 3`):**
  - Operator mengisi **`Qty NG`** (beserta kategori/jenis defect):
    - **Gudang Terdampak:** menambah **`WH 2 (PROD)` kondisi `NG`** dan otomatis membuat tiket **`NG Disposal`** (`source_type = 'Production'`).
    - **Opsi 1-Tahap *Langsung Proses ke Crusher*:** bila dicentang saat input hasil produksi, `WIP NG` langsung diproses menjadi material gilingan sehingga **stok `NG` di `PROD` berkurang** dan **stok Material Crusher/Regrind (`OK`) bertambah di `WH 1 (MATKOM)`**, sekaligus mencatat `crusher_logs` + nilai material + *yield loss*.
    - **Insert Molding (`type = 'insert'`):** komponen yang ikut rusak tercatat masuk **`WH 1 (MATKOM)` (`Quarantine`)** + `Vendor Claim`, sedangkan komponen yang masih bisa diselamatkan kembali tersedia.

---

### Tahap 5 — `Quality Control & QC Gate` *(Inspeksi `WIP` ➔ `SFG`)*
- **Alur Normal (`OK`):**
  - Produksi mengirim barang lewat **`Serah-Terima Produksi`** (`PROD_TO_QC`), atau QC langsung memeriksa batch output di **`Quality Control & QC Gate`**:
  - Jika dikonversi **`WIP → SFG`**, sistem **mengurangi `WIP OK` di `WH 2 (PROD)`** dan **menambah `SFG OK` di `WH 2 (PROD)`** membawa HPP WIP dengan status `Verified_QC`.
- **Jika Ada NG (`Titik NG 4`):**
  - Dalam satu pemeriksaan QC Gate, batch WIP dapat **dipecah** menjadi `Qty Lolos (OK)` dan `Qty NG` baru (`qcNgFound`), memotong `WIP OK` di `WH 2 (PROD)` dan memindahkan bagian cacat tersebut ke:
    - **`Rework` (`NG_REPAIRABLE`):** masuk **`WH 2 (PROD)` kondisi `Hold`** (status `PENDING_REPAIR`). Produksi memperbaiki melalui Tab **Terima Rework (`QC_TO_PROD_REWORK`)** lalu diajukan cek ulang ke QC.
    - **`Sent_To_Crusher`:** masuk **`WH 2 (PROD)` kondisi `NG`** + tiket `NG Disposal` (atau langsung digiling menjadi **Material Crusher `OK` di `WH 1 (MATKOM)`**).
    - **`Disposed`:** masuk **`WH 2 (PROD)` kondisi `NG`** untuk dimusnahkan di `NG Disposal`.
  - Jika ditemukan reject pada saat verifikasi slip serah-terima `PROD_TO_QC` (`qty_rejected > 0`), item reject otomatis masuk **`NG`** dan membuat tiket `NG Disposal` (`QC_Gate`).

---

### Tahap 6 — `QC Gate ke FG` *(Masuk Gudang Barang Jadi `WHFG`)*
- **Alur Normal (`OK`):**
  - Hanya batch berstatus **`Verified_QC`** yang bisa diterima oleh admin Gudang FG melalui menu **`QC Gate ke FG`** (`/persediaan-barang/penerimaan-fg`).
  - **Gudang Terdampak:** mengurangi **`WH 2 (PROD)` (`-Qty OK`)** dan menambah **`WH 3 (WHFG)` (`+Qty OK`)** dengan HPP BOM Finished Goods; status output berubah menjadi **`Received_FG`**.
  - Apabila total `Received_FG` mencapai target Work Order, status `Work Order` otomatis berubah menjadi **`Selesai`**.
- **Pencegahan NG:** barang berstatus `WIP`, `PENDING_REPAIR` (`Hold`), atau `Rejected` (`NG`) **terblokir** dan tidak bisa masuk ke `WH 3 (WHFG)`.

---

### Tahap 7 — `Surat Jalan (DO)` ➔ Customer *(Pengiriman & Penagihan)*
- **Alur Normal (`OK`):**
  - Gudang WHFG / Sales membuat **`Surat Jalan`** (`/customer-penjualan/surat-jalan`) dengan referensi `PO Customer`, `Order Sheet`, atau `Work Order`.
  - Pemotongan stok **`WH 3 (WHFG)` (`-Qty OK`)** dijalankan ketika transaksi pengiriman/tukar-guling memicu pengurangan stok (`deduct_whfg_stock` / `TUKAR_GULING`), sedangkan pencatatan tagihan piutang & HPP persediaan FG dicatat saat faktur dibuat di **`Penjualan Via S.J.`**.
- **Jika Ada NG (`Titik NG 5` — `Surat Jalan Balikan` / `Retur Surat Jalan`):**
  1. **Barang Kembali ke Karantina WHFG:** saat customer menemukan barang NG dan dikirim balik lewat **`Surat Jalan Balikan`** (`/persediaan-barang/sj-balikan`) atau **`Retur Surat Jalan`**:
     - Barang fisik masuk **`WH 3 (WHFG)` kondisi `Quarantine`** (`+Qty Balikan`) — tidak bercampur dengan stok siap jual `OK`.
     - Otomatis terbentuk tiket **`Customer Claim`** (`QUARANTINED`) dan **`NG Disposal`** (`Customer_Claim`).
  2. **Tukar Guling (`DO-TG/...`):** jika dipilih opsi **Tukar Guling**, sistem langsung menerbitkan **Surat Jalan Pengganti** dan **memotong stok pengganti `OK` di `WH 3 (WHFG)`** tanpa menggandakan tagihan piutang customer.
  3. **Transfer ke Quality (`FG_TO_QC_CLAIM`):** barang karantina dikirim ke Quality untuk investigasi melalui **`Customer Claim ke FG`**:
     - **Lolos Ulang (`OK`):** dilepas dari `Quarantine` WHFG menjadi **`WH 3 (WHFG)` (`OK`)**.
     - **Dapat Di-Repair (`Rework`):** pindah dari `Quarantine` WHFG ke **`WH 2 (PROD)` kondisi `Hold`** untuk diperbaiki hingga lolos re-QC masuk kembali ke `WHFG (OK)`.
     - **NG Total:** diproses via **`Penanganan NG & Disposal`** menjadi **Material Crusher `OK` di `WH 1 (MATKOM)`** atau **Disposal** (pemusnahan total).
  *(Jika penyelesaian dengan customer berupa potong piutang/bukan tukar guling fisik, digunakan menu **`Retur Penjualan`**.)*

---

## 3. Matriks Ringkas Mutasi Gudang (`MATKOM` / `PROD` / `WHFG`)

| No | Transaksi | `WH 1 (MATKOM)` | `WH 2 (PROD)` | `WH 3 (WHFG)` | Dokumen / Tiket NG Terkait |
| :--- | :--- | :---: | :---: | :---: | :--- |
| 1 | **MRP (`Approved`)** | *(Cek saldo OK saja)* | — | — | Memicu PR / Schedule Vendor |
| 2 | **BPB / Terima Barang (`OK`)** | **`+Qty OK`** | — | — | `goods_receipts` |
| 2b | **BPB / Terima Barang (`NG`/`Quar`)** | **`+Qty NG / Quar`** | — | — | `ng_disposals` (`Vendor_Claim`) → `Retur PB` |
| 3 | **Realisasi Bahan Baku (`OK`)** | **`-Qty OK`** | **`+Qty OK`** | — | `material_issuances` & `STORE_TO_PROD` |
| 3b | **Produksi ke MATKOM (Retur NG/Quar)** | **`+Qty NG / Quar`** | **`-Qty`** | — | `PROD_TO_MATKOM_RETURN`, `vendor_claims`, Tab `Replacement` |
| 4 | **Realisasi Hasil Produksi (`OK`)** | — | **`-Bahan OK` / `+WIP OK`** | — | `production_outputs` (`WIP`) |
| 4b | **Realisasi Hasil Produksi (`NG`)** | *(+Regrind `OK` jika auto-crush)* | **`+WIP NG`** *(atau 0 jika auto-crush)* | — | `ng_disposals` (`Production`) + `crusher_logs` |
| 5 | **QC Gate (`WIP` ➔ `SFG OK`)** | — | **`-WIP OK` / `+SFG OK`** | — | `production_outputs` (`Verified_QC`) |
| 5b | **QC Gate (`NG` / `Hold`)** | *(+Regrind `OK` jika auto-crush)* | **`-WIP OK` / `+Hold` atau `+NG`** | — | `ng_disposals` (`QC_Gate`) / `PENDING_REPAIR` |
| 6 | **QC Gate ke FG** | — | **`-SFG OK`** | **`+FG OK`** | `production_outputs` (`Received_FG`) |
| 7 | **Surat Jalan / Tukar Guling** | — | — | **`-FG OK`** | `surat_jalan` / `DO-TG/...` |
| 7b | **Surat Jalan Balikan NG** | — | — | **`+FG Quarantine`** | `sj_balikan_logs`, `customer_claims`, `ng_disposals`, `FG_TO_QC_CLAIM` |
| 8 | **Selesai Crusher di NG Disposal** | **`+Regrind OK`** | **`-WIP/SFG NG`** *(atau `-WHFG Quar`)* | *(atau `-WHFG Quar`)* | `ng_disposals` (`Completed`), `crusher_logs` |
