"use client";

import { useState, useEffect } from "react";
import { Plus, Scale, Trash2 } from "lucide-react";
import Link from "next/link";
import api from "@/lib/api";
import StatCard from "@/components/ui/StatCard";
import StatusModal from "@/components/ui/StatusModal";
import { useStatusModal } from "@/hooks/useStatusModal";

export default function RekonsiliasiListPage() {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const { isOpen, type, title, message, onConfirm, showSuccess, showError, showConfirm, closeModal, isLoading, setIsLoading } = useStatusModal();

  const fetchData = async () => {
    setLoading(true);
    try {
      const res = await api.express.get("/bank-reconciliations");
      setData(res.data.data || []);
    } catch { setData([]); }
    finally { setLoading(false); }
  };

  useEffect(() => { fetchData(); }, []);

  const handleDelete = (item: any) => {
    showConfirm("Hapus Rekonsiliasi?", `Hapus "${item.reference}"?`, async () => {
      setIsLoading(true);
      try { await api.express.delete(`/bank-reconciliations/${item.id}`); showSuccess("Berhasil", "Dihapus."); fetchData(); }
      catch (err: any) { showError("Gagal", err.message); }
      finally { setIsLoading(false); }
    });
  };

  return (
    <div className="p-6 min-h-[85vh]">
      <StatusModal isOpen={isOpen} type={type} title={title} message={message} onConfirm={onConfirm} onClose={closeModal} isLoading={isLoading} />
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 mb-8">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-purple-600 rounded-2xl shadow-lg shadow-purple-200"><Scale className="text-white" size={28} /></div>
          <div>
            <h1 className="text-3xl font-black text-gray-900">Rekonsiliasi <span className="text-purple-600">Bank</span></h1>
            <p className="text-gray-500 text-sm">Pencocokan saldo rekening koran bank dengan Buku Besar & penyesuaian biaya admin/bunga.</p>
          </div>
        </div>
        <Link href="/kas-bank/rekonsiliasi/baru" className="flex items-center gap-2 bg-gray-900 hover:bg-purple-600 text-white px-6 py-3.5 rounded-2xl font-black text-sm shadow-lg">
          <Plus size={18} /> Buat Rekonsiliasi
        </Link>
      </div>

      <div className="flex gap-4 mb-6">
        <StatCard icon={<Scale size={20} />} iconBgColor="bg-purple-50" iconColor="text-purple-600" label="TOTAL REKONSILIASI" value={data.length} />
        <StatCard icon={<Scale size={20} />} iconBgColor="bg-emerald-50" iconColor="text-emerald-600" label="RECONCILED" value={data.filter(d => d.status === "Reconciled").length} />
      </div>

      <div className="bg-white rounded-2xl border shadow-sm overflow-hidden">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase">Tanggal</th>
              <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase">No. Rekonsiliasi</th>
              <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase">Rekening Bank</th>
              <th className="px-5 py-3.5 text-right text-[10px] font-black text-gray-400 uppercase">Saldo Sistem</th>
              <th className="px-5 py-3.5 text-right text-[10px] font-black text-gray-400 uppercase">Rekening Koran</th>
              <th className="px-5 py-3.5 text-right text-[10px] font-black text-gray-400 uppercase">Selisih</th>
              <th className="px-5 py-3.5 text-center text-[10px] font-black text-gray-400 uppercase">Status</th>
              <th className="px-5 py-3.5 text-center text-[10px] font-black text-gray-400 uppercase">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? <tr><td colSpan={8} className="text-center py-10 text-gray-400">Memuat data...</td></tr> :
             data.length === 0 ? <tr><td colSpan={8} className="text-center py-10 text-gray-400">Belum ada rekonsiliasi bank.</td></tr> :
             data.map(r => (
              <tr key={r.id} className="hover:bg-gray-50">
                <td className="px-5 py-3.5 text-sm font-mono">{r.date_str}</td>
                <td className="px-5 py-3.5 text-sm font-mono font-bold text-purple-700">{r.reference}</td>
                <td className="px-5 py-3.5 text-sm font-bold">{r.bank_name}<div className="text-xs text-gray-400 font-normal">Periode {r.period_month}/{r.period_year}</div></td>
                <td className="px-5 py-3.5 text-right font-mono text-sm">Rp {Number(r.system_balance || 0).toLocaleString("id-ID")}</td>
                <td className="px-5 py-3.5 text-right font-mono text-sm font-bold">Rp {Number(r.statement_balance || 0).toLocaleString("id-ID")}</td>
                <td className={`px-5 py-3.5 text-right font-mono text-sm font-bold ${Math.abs(Number(r.difference)) < 1 ? "text-emerald-600" : "text-amber-600"}`}>
                  Rp {Number(r.difference || 0).toLocaleString("id-ID")}
                </td>
                <td className="px-5 py-3.5 text-center"><span className={`px-2.5 py-1 rounded-full text-xs font-bold ${r.status === "Reconciled" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>{r.status}</span></td>
                <td className="px-5 py-3.5 text-center"><button onClick={() => handleDelete(r)} className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg"><Trash2 size={15} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
