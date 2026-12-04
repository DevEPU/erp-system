"use client";
import SubLedgerJournalView from "@/components/gl/SubLedgerJournalView";

export default function JurnalPembelianPage() {
  return (
    <SubLedgerJournalView
      titleFirst="Jurnal"
      titleAccent="Pembelian"
      subtitle="Rincian jurnal otomatis pembelian barang (Faktur PO, Pembelian Langsung, dan Retur) di Buku Besar."
      endpoint="/purchase-journals"
      accentColor="blue"
    />
  );
}
