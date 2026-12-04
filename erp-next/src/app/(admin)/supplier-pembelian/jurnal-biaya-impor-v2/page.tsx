"use client";
import SubLedgerJournalView from "@/components/gl/SubLedgerJournalView";

export default function JurnalBiayaImporPage() {
  return (
    <SubLedgerJournalView
      titleFirst="Jurnal"
      titleAccent="Biaya Impor V.2"
      subtitle="Rincian jurnal otomatis pembebanan Biaya Impor ke Buku Besar."
      endpoint="/import-expense-journals"
      accentColor="purple"
    />
  );
}
