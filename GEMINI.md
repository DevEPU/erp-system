# Workspace Rules — ERP System EPU

## Wajib: Pencatatan Changelog (`CHANGELOG.md`)
1. **Setiap kali** melakukan update, perbaikan bug, refactor, perubahan skema/migrasi database, atau penambahan fitur baru pada repositori ini (`erp-express`, `erp-next`, atau konfigurasi proyek), agen **WAJIB** mencatat perubahan tersebut ke dalam [`CHANGELOG.md`](./CHANGELOG.md).
2. **Urutan pengerjaan:**
   - Periksa [`CHANGELOG.md`](./CHANGELOG.md) terlebih dahulu sebelum menerapkan perubahan baru; jika ada perubahan terbaru sebelumnya di git atau working tree yang belum tercatat, perbarui bagian histori sebelumnya terlebih dahulu.
   - Catat tanggal (`YYYY-MM-DD`), judul/kategori perubahan, ringkasan apa yang diubah beserta tujuannya, serta daftar file/modul yang terdampak di bagian paling atas [`CHANGELOG.md`](./CHANGELOG.md) (urutan kronologis terbaru di atas).
   - Sertakan update [`CHANGELOG.md`](./CHANGELOG.md) di dalam commit yang sama saat melakukan `git commit`.
3. Jaga catatan tetap faktual sesuai file, simbol, dan hasil pengujian yang benar-benar ada.

## Wajib: Update Setiap Perubahan ke GitHub
1. **Setiap kali** menyelesaikan update, perbaikan bug, refactor, perubahan skema/migrasi database, atau penambahan fitur baru, agen **WAJIB** melakukan `git add`, `git commit` (menyertakan update [`CHANGELOG.md`](./CHANGELOG.md) di dalam commit yang sama), dan `git push origin main` ke repositori GitHub (`https://github.com/DevEPU/erp-system.git`).
2. Pastikan sebelum commit: tidak ada file rahasia (`.env`, kredensial) yang ikut ter-stage, dan jalankan verifikasi sintaks/tipe (`node --check` / `npx tsc --noEmit`) pada file yang diubah.
