"use client";

import { useState, useEffect } from "react";
import { Plus, Banknote, Trash2, ArrowUpRight, ArrowDownLeft, ArrowLeftRight } from "lucide-react";
import Link from "next/link";
import api from "@/lib/api";
import TablePagination from "@/components/ui/TablePagination";
import StatCard from "@/components/ui/StatCard";
import FilterBar from "@/components/ui/FilterBar";
import StatusModal from "@/components/ui/StatusModal";
import { useStatusModal } from "@/hooks/useStatusModal";

export default function TransaksiKasListPage() {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const { isOpen, type, title, message, onConfirm, showSuccess, showError, showConfirm, closeModal, isLoading, setIsLoading } = useStatusModal();

  const fetchData = async (p = 1) => {
    setLoading(true);
    try {
      const res = await api.express.get("/cash-transactions", { page: p, search, type: typeFilter });
      setData(res.data.data || []);
      setPage(res.data.current_page || 1);
      setTotalPages(res.data.last_page || 1);
    } catch { setData([]); }
    finally { setLoading(false); }
  };

  useEffect(() => { const t = setTimeout(() => fetchData(1), 300); return () => clearTimeout(t); }, [search, typeFilter]);

  const handleDelete = (item: any) => {
    showConfirm("Hapus Transaksi Kas?", `Hapus "${item.reference}"? Jurnal GL terkait juga akan dihapus.`, async () => {
      setIsLoading(true);
      try {
        await api.express.delete(`/cash-transactions/${item.id}`);
        showSuccess("Berhasil", "Transaksi Kas dan jurnal terkait telah dihapus.");
        fetchData(page);
      } catch (err: any) { showError("Gagal", err.response?.data?.message || err.message); }
      finally { setIsLoading(false); }
    });
  };

  const totalMasuk = data.filter(d => d.transaction_type === "IN" || d.transaction_type === "OPENING").reduce((s, d) => s + Number(d.amount || 0), 0);
  const totalKeluar = data.filter(d => d.transaction_type === "OUT").reduce((s, d) => s + Number(d.amount || 0), 0);

  return (
    <div className="p-6 min-h-[85vh]">
      <StatusModal isOpen={isOpen} type={type} title={title} message={message} onConfirm={onConfirm} onClose={closeModal} isLoading={isLoading} />
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 mb-8">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-emerald-600 rounded-2xl shadow-lg shadow-emerald-200"><Banknote className="text-white" size={28} /></div>
          <div>
            <h1 className="text-3xl font-black text-gray-900">Transaksi <span className="text-emerald-600">Kas & Bank</span></h1>
            <p className="text-gray-500 text-sm">Pencatatan Kas Masuk, Kas Keluar, & Mutasi Transfer (Jurnal Otomatis ke Buku Besar).</p>
          </div>
        </div>
        <div className="flex gap-3">
          <Link href="/kas-bank/transfer" className="flex items-center gap-2 bg-white border border-emerald-200 text-emerald-700 hover:bg-emerald-50 px-5 py-3.5 rounded-2xl font-bold text-sm">
            <ArrowLeftRight size={18} /> Transfer Antar Bank
          </Link>
          <Link href="/kas-bank/transaksi/baru" className="flex items-center gap-2 bg-gray-900 hover:bg-emerald-600 text-white px-6 py-3.5 rounded-2xl font-black text-sm shadow-lg">
            <Plus size={18} /> Transaksi Baru
          </Link>
        </div>
      </div>

      <div className="flex flex-wrap gap-4 mb-6">
        <StatCard icon={<Banknote size={20} />} iconBgColor="bg-emerald-50" iconColor="text-emerald-600" label="TOTAL TRANSAKSI" value={data.length} />
        <StatCard icon={<ArrowDownLeft size={20} />} iconBgColor="bg-blue-50" iconColor="text-blue-600" label="KAS MASUK (HALAMAN)" value={`Rp ${totalMasuk.toLocaleString("id-ID")}`} />
        <StatCard icon={<ArrowUpRight size={20} />} iconBgColor="bg-rose-50" iconColor="text-rose-600" label="KAS KELUAR (HALAMAN)" value={`Rp ${totalKeluar.toLocaleString("id-ID")}`} />
      </div>

      <div className="mb-6 flex flex-wrap gap-3 items-center">
        <div className="flex-1 min-w-[260px]"><FilterBar searchPlaceholder="Cari no. transaksi, penerima, keterangan..." searchValue={search} onSearchChange={setSearch} /></div>
        <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)} className="px-4 py-3 border rounded-xl bg-white text-sm font-bold">
          <option value="all">Semua Jenis</option>
          <option value="IN">Kas Masuk</option>
          <option value="OUT">Kas Keluar</option>
          <option value="TRANSFER">Transfer Antar Kas/Bank</option>
          <option value="OPENING">Saldo Awal</option>
        </select>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Tanggal</th>
              <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">No. Bukti</th>
              <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Jenis</th>
              <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Kas / Bank & Akun Lawan</th>
              <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Keterangan / Penerima</th>
              <th className="px-5 py-3.5 text-right text-[10px] font-black text-gray-400 uppercase tracking-widest">Nominal</th>
              <th className="px-5 py-3.5 text-center text-[10px] font-black text-gray-400 uppercase tracking-widest">Jurnal GL</th>
              <th className="px-5 py-3.5 text-center text-[10px] font-black text-gray-400 uppercase tracking-widest">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? <tr><td colSpan={8} className="text-center py-10 text-gray-400">Memuat transaksi kas...</td></tr> :
             data.length === 0 ? <tr><td colSpan={8} className="text-center py-10 text-gray-400">Belum ada transaksi kas/bank tercatat.</td></tr> :
             data.map(item => (
              <tr key={item.id} className="hover:bg-gray-50">
                <td className="px-5 py-3.5 text-sm font-mono">{item.date_str}</td>
                <td className="px-5 py-3.5 text-sm font-mono font-bold text-emerald-700">{item.reference}</td>
                <td className="px-5 py-3.5">
                  <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${item.transaction_type === "IN" || item.transaction_type === "OPENING" ? "bg-emerald-50 text-emerald-700" : item.transaction_type === "TRANSFER" ? "bg-blue-50 text-blue-700" : "bg-rose-50 text-rose-700"}`}>
                    {item.transaction_type}
                  </span>
                </td>
                <td className="px-5 py-3.5 text-xs">
                  <div className="font-bold text-gray-900">{item.from_bank_name || item.to_bank_name || "-"}</div>
                  {item.transaction_type === "TRANSFER" && item.to_bank_name && <div className="text-blue-600">Ke: {item.to_bank_name}</div>}
                  {item.coa_name && <div className="text-gray-500">{item.coa_code} - {item.coa_name}</div>}
                </td>
                <td className="px-5 py-3.5 text-sm text-gray-700">{item.payee ? <b>{item.payee} — </b> : null}{item.description || "-"}</td>
                <td className="px-5 py-3.5 text-right font-mono font-bold text-gray-900">Rp {Number(item.amount || 0).toLocaleString("id-ID")}</td>
                <td className="px-5 py-3.5 text-center text-xs font-mono text-indigo-600 font-bold">{item.journal_reference || "-"}</td>
                <td className="px-5 py-3.5 text-center">
                  <button onClick={() => handleDelete(item)} className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg"><Trash2 size={15} /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="p-4 border-t"><TablePagination page={page} totalPages={totalPages} totalItems={data.length} onPageChange={p => fetchData(p)} /></div>
      </div>
    </div>
  );
}
