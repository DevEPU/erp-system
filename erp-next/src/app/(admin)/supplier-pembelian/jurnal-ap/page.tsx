"use client";
import SubLedgerJournalView from "@/components/gl/SubLedgerJournalView";

export default function JurnalApPage() {
  return (
    <SubLedgerJournalView
      titleFirst="Jurnal"
      titleAccent="A.P. (Hutang Dagang)"
      subtitle="Rincian jurnal otomatis dari Faktur Pembelian, Pelunasan Hutang, dan Retur Supplier yang masuk ke Buku Besar."
      endpoint="/ap-journals"
      accentColor="cyan"
    />
  );
}
