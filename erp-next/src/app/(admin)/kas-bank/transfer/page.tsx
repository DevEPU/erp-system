"use client";

import { useState, useEffect } from "react";
import { ArrowLeftRight, Save, History } from "lucide-react";
import api from "@/lib/api";
import StatusModal from "@/components/ui/StatusModal";
import { useStatusModal } from "@/hooks/useStatusModal";

export default function TransferKasPage() {
  const [banks, setBanks] = useState<any[]>([]);
  const [transfers, setTransfers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [fromBankId, setFromBankId] = useState("");
  const [toBankId, setToBankId] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [amount, setAmount] = useState<number>(0);
  const [description, setDescription] = useState("");
  const { isOpen, type, title, message, onConfirm, showSuccess, showError, closeModal, isLoading, setIsLoading } = useStatusModal();

  const fetchData = async () => {
    setLoading(true);
    try {
      const [bRes, tRes] = await Promise.all([
        api.express.get("/bank-accounts"),
        api.express.get("/cash-transactions", { type: "TRANSFER" })
      ]);
      const bList = bRes.data.data || [];
      setBanks(bList);
      if (!fromBankId && bList.length > 0) setFromBankId(String(bList[0].id));
      if (!toBankId && bList.length > 1) setToBankId(String(bList[1].id));
      setTransfers(tRes.data.data || []);
    } catch {}
    finally { setLoading(false); }
  };

  useEffect(() => { fetchData(); }, []);

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fromBankId || !toBankId || fromBankId === toBankId) return showError("Validasi", "Pilih rekening asal dan tujuan yang berbeda.");
    if (amount <= 0) return showError("Validasi", "Nominal transfer harus lebih dari 0.");
    setIsLoading(true);
    try {
      await api.express.post("/cash-transactions", {
        date,
        transaction_type: "TRANSFER",
        from_bank_id: Number(fromBankId),
        to_bank_id: Number(toBankId),
        amount: Number(amount),
        description: description || "Transfer antar rekening kas/bank"
      });
      showSuccess("Berhasil", "Transfer Kas/Bank & Jurnal Otomatis berhasil diposting.");
      setAmount(0);
      setDescription("");
      fetchData();
    } catch (err: any) { showError("Gagal", err.response?.data?.message || err.message); }
    finally { setIsLoading(false); }
  };

  return (
    <div className="p-6 min-h-[85vh] space-y-8">
      <StatusModal isOpen={isOpen} type={type} title={title} message={message} onConfirm={onConfirm} onClose={closeModal} isLoading={isLoading} />
      <div className="flex items-center gap-3">
        <div className="p-3 bg-emerald-600 rounded-2xl shadow-lg shadow-emerald-200"><ArrowLeftRight className="text-white" size={28} /></div>
        <div>
          <h1 className="text-3xl font-black text-gray-900">Transfer <span className="text-emerald-600">Kas & Bank</span></h1>
          <p className="text-gray-500 text-sm">Pemindahan dana internal antar rekening kas & bank dengan Jurnal Otomatis.</p>
        </div>
      </div>

      <form onSubmit={handleTransfer} className="bg-white rounded-3xl border shadow-sm p-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-5 items-end">
        <div>
          <label className="text-xs font-black uppercase text-gray-500">Dari Rekening (Kredit)</label>
          <select required value={fromBankId} onChange={e => setFromBankId(e.target.value)} className="mt-1.5 w-full px-3.5 py-3 border rounded-xl text-sm font-bold">
            <option value="">-- Pilih Asal --</option>
            {banks.map(b => <option key={b.id} value={b.id}>{b.name} (Rp {Number(b.live_balance ?? b.current_balance ?? 0).toLocaleString("id-ID")})</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs font-black uppercase text-gray-500">Ke Rekening (Debit)</label>
          <select required value={toBankId} onChange={e => setToBankId(e.target.value)} className="mt-1.5 w-full px-3.5 py-3 border rounded-xl text-sm font-bold">
            <option value="">-- Pilih Tujuan --</option>
            {banks.map(b => <option key={b.id} value={b.id}>{b.name} (Rp {Number(b.live_balance ?? b.current_balance ?? 0).toLocaleString("id-ID")})</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs font-black uppercase text-gray-500">Tanggal</label>
          <input type="date" required value={date} onChange={e => setDate(e.target.value)} className="mt-1.5 w-full px-3.5 py-3 border rounded-xl text-sm" />
        </div>
        <div>
          <label className="text-xs font-black uppercase text-gray-500">Nominal (Rp)</label>
          <input type="number" required min="1" value={amount} onChange={e => setAmount(Number(e.target.value))} className="mt-1.5 w-full px-3.5 py-3 border rounded-xl text-sm font-mono font-bold" />
        </div>
        <div>
          <button type="submit" className="w-full flex items-center justify-center gap-2 py-3.5 px-5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black text-sm shadow-lg">
            <Save size={16} /> Proses Transfer
          </button>
        </div>
        <div className="md:col-span-2 lg:col-span-5">
          <label className="text-xs font-black uppercase text-gray-500">Keterangan</label>
          <input value={description} onChange={e => setDescription(e.target.value)} placeholder="Contoh: Setoran tunai kas besar ke rekening Bank Mandiri..." className="mt-1.5 w-full px-3.5 py-2.5 border rounded-xl text-sm" />
        </div>
      </form>

      <div className="bg-white rounded-2xl border shadow-sm overflow-hidden">
        <div className="p-4 border-b bg-gray-50 flex items-center gap-2 font-black text-sm text-gray-700">
          <History size={16} /> Riwayat Transfer Antar Kas/Bank
        </div>
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-white">
            <tr>
              <th className="px-5 py-3 text-left text-[10px] font-black text-gray-400 uppercase">Tanggal</th>
              <th className="px-5 py-3 text-left text-[10px] font-black text-gray-400 uppercase">No. Bukti</th>
              <th className="px-5 py-3 text-left text-[10px] font-black text-gray-400 uppercase">Dari Rekening</th>
              <th className="px-5 py-3 text-left text-[10px] font-black text-gray-400 uppercase">Ke Rekening</th>
              <th className="px-5 py-3 text-left text-[10px] font-black text-gray-400 uppercase">Keterangan</th>
              <th className="px-5 py-3 text-right text-[10px] font-black text-gray-400 uppercase">Nominal</th>
              <th className="px-5 py-3 text-center text-[10px] font-black text-gray-400 uppercase">No. Jurnal</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? <tr><td colSpan={7} className="text-center py-8 text-gray-400">Memuat...</td></tr> :
             transfers.length === 0 ? <tr><td colSpan={7} className="text-center py-8 text-gray-400">Belum ada transaksi transfer.</td></tr> :
             transfers.map(t => (
              <tr key={t.id} className="hover:bg-gray-50">
                <td className="px-5 py-3 text-sm font-mono">{t.date_str}</td>
                <td className="px-5 py-3 text-sm font-mono font-bold text-emerald-700">{t.reference}</td>
                <td className="px-5 py-3 text-sm">{t.from_bank_name}</td>
                <td className="px-5 py-3 text-sm font-bold text-blue-700">{t.to_bank_name}</td>
                <td className="px-5 py-3 text-sm text-gray-600">{t.description}</td>
                <td className="px-5 py-3 text-right font-mono font-bold">Rp {Number(t.amount || 0).toLocaleString("id-ID")}</td>
                <td className="px-5 py-3 text-center font-mono text-xs font-bold text-indigo-600">{t.journal_reference || "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
