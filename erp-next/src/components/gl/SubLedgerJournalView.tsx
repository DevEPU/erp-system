"use client";

import { useState, useEffect } from "react";
import { FileText, Eye, X, ExternalLink } from "lucide-react";
import Link from "next/link";
import api from "@/lib/api";
import TablePagination from "@/components/ui/TablePagination";
import StatCard from "@/components/ui/StatCard";
import FilterBar from "@/components/ui/FilterBar";

interface SubLedgerJournalViewProps {
  titleFirst: string;
  titleAccent: string;
  subtitle: string;
  endpoint: string;
  accentColor?: "blue" | "cyan" | "purple" | "emerald";
}

export default function SubLedgerJournalView({
  titleFirst,
  titleAccent,
  subtitle,
  endpoint,
  accentColor = "blue"
}: SubLedgerJournalViewProps) {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [detailModal, setDetailModal] = useState<any>(null);

  const fetchData = async (p = 1) => {
    setLoading(true);
    try {
      const res = await api.express.get(endpoint, { page: p, search });
      setData(res.data.data || []);
      setPage(res.data.current_page || 1);
      setTotalPages(res.data.last_page || 1);
    } catch {
      setData([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => fetchData(1), 300);
    return () => clearTimeout(t);
  }, [search, endpoint]);

  const openDetail = async (id: number) => {
    try {
      const res = await api.express.get(`/gl/transactions/${id}`);
      setDetailModal(res.data.data);
    } catch {}
  };

  const colorMap: Record<string, string> = {
    blue: "bg-blue-600 shadow-blue-200 text-blue-600",
    cyan: "bg-cyan-600 shadow-cyan-200 text-cyan-600",
    purple: "bg-purple-600 shadow-purple-200 text-purple-600",
    emerald: "bg-emerald-600 shadow-emerald-200 text-emerald-600"
  };

  const totalDebit = data.reduce((s, r) => s + Number(r.total_debit || 0), 0);
  const totalCredit = data.reduce((s, r) => s + Number(r.total_credit || 0), 0);

  return (
    <div className="p-6 min-h-[85vh]">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 mb-8">
        <div className="flex items-center gap-3">
          <div className={`p-3 ${colorMap[accentColor].split(" ")[0]} rounded-2xl shadow-lg`}>
            <FileText className="text-white" size={28} />
          </div>
          <div>
            <h1 className="text-3xl font-black text-gray-900">
              {titleFirst} <span className={colorMap[accentColor].split(" ")[2]}>{titleAccent}</span>
            </h1>
            <p className="text-gray-500 text-sm">{subtitle}</p>
          </div>
        </div>
        <Link href="/general-ledger/transaksi-gl" className="flex items-center gap-2 px-5 py-3 rounded-2xl bg-indigo-50 text-indigo-700 font-bold text-sm hover:bg-indigo-100">
          <span>Buka Buku Besar GL</span>
          <ExternalLink size={15} />
        </Link>
      </div>

      <div className="flex flex-wrap gap-4 mb-6">
        <StatCard icon={<FileText size={20} />} iconBgColor="bg-blue-50" iconColor="text-blue-600" label="TOTAL JURNAL" value={data.length} />
        <StatCard icon={<FileText size={20} />} iconBgColor="bg-emerald-50" iconColor="text-emerald-600" label="TOTAL DEBIT" value={`Rp ${totalDebit.toLocaleString("id-ID")}`} />
        <StatCard icon={<FileText size={20} />} iconBgColor="bg-indigo-50" iconColor="text-indigo-600" label="TOTAL KREDIT" value={`Rp ${totalCredit.toLocaleString("id-ID")}`} />
      </div>

      <div className="mb-6">
        <FilterBar searchPlaceholder="Cari no. jurnal atau keterangan..." searchValue={search} onSearchChange={setSearch} />
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Tanggal</th>
              <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">No. Jurnal</th>
              <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Sumber Transaksi</th>
              <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Keterangan</th>
              <th className="px-5 py-3.5 text-right text-[10px] font-black text-gray-400 uppercase tracking-widest">Debit</th>
              <th className="px-5 py-3.5 text-right text-[10px] font-black text-gray-400 uppercase tracking-widest">Kredit</th>
              <th className="px-5 py-3.5 text-center text-[10px] font-black text-gray-400 uppercase tracking-widest">Detail</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? <tr><td colSpan={7} className="text-center py-10 text-gray-400">Memuat jurnal...</td></tr> :
             data.length === 0 ? <tr><td colSpan={7} className="text-center py-10 text-gray-400">Belum ada jurnal otomatis tercatat pada modul ini.</td></tr> :
             data.map(item => (
              <tr key={item.id} className="hover:bg-gray-50">
                <td className="px-5 py-3.5 text-sm font-mono">{item.date_str}</td>
                <td className="px-5 py-3.5 text-sm font-mono font-bold text-indigo-700">{item.reference}</td>
                <td className="px-5 py-3.5 text-xs font-mono text-gray-600">{item.source_type}</td>
                <td className="px-5 py-3.5 text-sm text-gray-800">{item.description}</td>
                <td className="px-5 py-3.5 text-right font-mono text-sm font-bold text-emerald-700">Rp {Number(item.total_debit || 0).toLocaleString("id-ID")}</td>
                <td className="px-5 py-3.5 text-right font-mono text-sm font-bold text-blue-700">Rp {Number(item.total_credit || 0).toLocaleString("id-ID")}</td>
                <td className="px-5 py-3.5 text-center">
                  <button onClick={() => openDetail(item.id)} className="px-3 py-1 bg-indigo-50 text-indigo-700 rounded-lg text-xs font-bold hover:bg-indigo-100 inline-flex items-center gap-1">
                    <Eye size={13} /> Rincian
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="p-4 border-t"><TablePagination page={page} totalPages={totalPages} totalItems={data.length} onPageChange={p => fetchData(p)} /></div>
      </div>

      {detailModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-3xl w-full max-w-3xl overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b flex justify-between items-center bg-gray-50">
              <div>
                <h3 className="font-black text-lg">Voucher Jurnal: {detailModal.reference}</h3>
                <p className="text-xs text-gray-500">{detailModal.date_str} • {detailModal.source_type}</p>
              </div>
              <button onClick={() => setDetailModal(null)}><X size={18} /></button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-sm font-semibold text-gray-800 bg-gray-50 p-3 rounded-xl">{detailModal.description}</p>
              <table className="min-w-full divide-y divide-gray-200 border rounded-xl overflow-hidden">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-4 py-2.5 text-left text-xs font-bold text-gray-500">Kode COA</th>
                    <th className="px-4 py-2.5 text-left text-xs font-bold text-gray-500">Nama Akun</th>
                    <th className="px-4 py-2.5 text-left text-xs font-bold text-gray-500">Uraian</th>
                    <th className="px-4 py-2.5 text-right text-xs font-bold text-gray-500">Debit</th>
                    <th className="px-4 py-2.5 text-right text-xs font-bold text-gray-500">Kredit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {(detailModal.lines || []).map((l: any) => (
                    <tr key={l.id}>
                      <td className="px-4 py-2.5 font-mono text-xs font-bold text-indigo-700">{l.account_code}</td>
                      <td className="px-4 py-2.5 text-sm font-bold">{l.account_name}</td>
                      <td className="px-4 py-2.5 text-xs text-gray-500">{l.description}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-sm text-emerald-700">{Number(l.debit) > 0 ? `Rp ${Number(l.debit).toLocaleString("id-ID")}` : "-"}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-sm text-blue-700">{Number(l.credit) > 0 ? `Rp ${Number(l.credit).toLocaleString("id-ID")}` : "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
