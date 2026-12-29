"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import api from "@/lib/api";
import IconRenderer from "@/components/ui/IconRenderer";
import { BookOpen, ArrowRight, RefreshCw, FileSpreadsheet } from "lucide-react";

interface GLStats {
  total_accounts: number;
  journals_this_month: number;
  total_journals: number;
  total_debit: number;
  total_credit: number;
  monthly_debit: number;
  monthly_credit: number;
  recent_journals: {
    id: number;
    reference: string;
    date_str: string;
    description: string;
    source_type: string;
    journal_type: string;
    status: string;
    total_debit: number;
    total_credit: number;
  }[];
}

const quickMenus = [
  { label: "Akun GL (COA)", path: "/general-ledger/akun-gl", icon: "ListTree", color: "bg-indigo-50 text-indigo-600 border-indigo-100" },
  { label: "GL Kategori", path: "/general-ledger/gl-kategori", icon: "Folder", color: "bg-blue-50 text-blue-600 border-blue-100" },
  { label: "Cost Center", path: "/general-ledger/cost-center", icon: "Activity", color: "bg-emerald-50 text-emerald-600 border-emerald-100" },
  { label: "Budgeting GL", path: "/general-ledger/budgeting", icon: "Wallet", color: "bg-amber-50 text-amber-600 border-amber-100" },
  { label: "Transaksi G.L.", path: "/general-ledger/transaksi-gl", icon: "ArrowLeftRight", color: "bg-purple-50 text-purple-600 border-purple-100" },
  { label: "GL Template & Mapping", path: "/general-ledger/gl-template", icon: "Settings", color: "bg-teal-50 text-teal-600 border-teal-100" },
  { label: "Laporan Keuangan", path: "/reports/keuangan", icon: "BarChart3", color: "bg-cyan-50 text-cyan-600 border-cyan-100" },
];

export default function GeneralLedgerDashboard() {
  const router = useRouter();
  const [data, setData] = useState<GLStats | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchStats = async () => {
    setLoading(true);
    try {
      const res = await api.express.get("/home/gl-stats");
      setData(res.data);
    } catch (err) {
      console.error("Failed to fetch GL stats", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, []);

  const stats = [
    { label: "Total Akun Aktif", value: loading ? "..." : Number(data?.total_accounts || 0).toLocaleString("id-ID"), icon: "ListTree", color: "from-indigo-500 to-indigo-600", path: "/general-ledger/akun-gl" },
    { label: "Jurnal Posted (Bulan Ini)", value: loading ? "..." : `${Number(data?.journals_this_month || 0).toLocaleString("id-ID")} / ${Number(data?.total_journals || 0).toLocaleString("id-ID")}`, icon: "NotebookPen", color: "from-blue-500 to-blue-600", path: "/general-ledger/transaksi-gl" },
    { label: "Total Debit (Posted)", value: loading ? "..." : `Rp ${Number(data?.total_debit || 0).toLocaleString("id-ID")}`, icon: "TrendingUp", color: "from-emerald-500 to-emerald-600", path: "/general-ledger/transaksi-gl" },
    { label: "Total Kredit (Posted)", value: loading ? "..." : `Rp ${Number(data?.total_credit || 0).toLocaleString("id-ID")}`, icon: "TrendingDown", color: "from-rose-500 to-rose-600", path: "/general-ledger/transaksi-gl" },
  ];

  return (
    <div className="min-h-[85vh] flex flex-col p-6 space-y-8 animate-in fade-in duration-500 bg-gray-50">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-indigo-600 flex items-center justify-center shadow-lg shadow-indigo-200">
            <BookOpen size={22} className="text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-800">General Ledger (Buku Besar)</h1>
            <p className="text-sm text-gray-500">Data jurnal real-time terhubung otomatis dari Pembelian, Stok, Produksi/NG, Crusher, Penjualan, dan Kas/Bank.</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={fetchStats}
            className="px-3.5 py-2 rounded-xl bg-white border border-gray-200 text-gray-700 hover:bg-gray-100 text-xs font-bold flex items-center gap-2 transition"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
          <button
            onClick={() => router.push("/reports/keuangan")}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-2 shadow-sm transition"
          >
            <FileSpreadsheet size={14} /> Buka Laporan Keuangan
          </button>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        {stats.map((s, i) => (
          <div
            key={i}
            onClick={() => router.push(s.path)}
            className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 flex items-center gap-4 hover:shadow-md hover:border-indigo-200 transition-all cursor-pointer"
          >
            <div className={`w-12 h-12 rounded-xl bg-gradient-to-br ${s.color} flex items-center justify-center shadow-md shrink-0`}>
              <IconRenderer name={s.icon} size={22} className="text-white" />
            </div>
            <div className="overflow-hidden">
              <p className="text-lg font-bold text-gray-800 truncate" title={s.value}>{s.value}</p>
              <p className="text-xs text-gray-500 mt-0.5 truncate">{s.label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Quick Access */}
      <div>
        <h2 className="text-base font-bold text-gray-700 mb-4">Akses Cepat Modul GL</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          {quickMenus.map((m, i) => (
            <button
              key={i}
              onClick={() => router.push(m.path)}
              className={`flex flex-col items-center gap-2.5 p-4 rounded-2xl border ${m.color} hover:scale-105 active:scale-95 transition-all duration-200 cursor-pointer shadow-sm hover:shadow-md`}
            >
              <IconRenderer name={m.icon} size={24} />
              <span className="text-xs font-semibold text-center leading-tight">{m.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Recent Posted Journals Table */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-gray-800">Aktivitas Jurnal Terakhir (Real-Time)</h3>
            <p className="text-xs text-gray-500">
              Mutasi Bulan Ini: Debit <span className="font-bold text-emerald-700">Rp {Number(data?.monthly_debit || 0).toLocaleString("id-ID")}</span> • Kredit <span className="font-bold text-rose-700">Rp {Number(data?.monthly_credit || 0).toLocaleString("id-ID")}</span>
            </p>
          </div>
          <button
            onClick={() => router.push("/general-ledger/transaksi-gl")}
            className="text-xs font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
          >
            Lihat Semua Jurnal <ArrowRight size={14} />
          </button>
        </div>

        {!data?.recent_journals || data.recent_journals.length === 0 ? (
          <div className="p-10 text-center text-sm text-gray-400">Belum ada jurnal yang tercatat.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-gray-50 text-gray-500 uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-3 text-left">Tanggal</th>
                  <th className="px-4 py-3 text-left">Referensi</th>
                  <th className="px-4 py-3 text-left">Sumber Modul</th>
                  <th className="px-4 py-3 text-left">Keterangan</th>
                  <th className="px-4 py-3 text-right">Debit</th>
                  <th className="px-4 py-3 text-right">Kredit</th>
                  <th className="px-4 py-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {data.recent_journals.map((j) => (
                  <tr key={j.id} className="hover:bg-indigo-50/30 transition">
                    <td className="px-4 py-3 whitespace-nowrap text-gray-600">{j.date_str}</td>
                    <td className="px-4 py-3 font-bold text-indigo-700 whitespace-nowrap">{j.reference}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-700 font-semibold text-[10px]">
                        {j.source_type || j.journal_type || "Manual"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-gray-700 max-w-md truncate" title={j.description}>{j.description || "-"}</td>
                    <td className="px-4 py-3 text-right font-bold text-emerald-700 whitespace-nowrap">Rp {Number(j.total_debit || 0).toLocaleString("id-ID")}</td>
                    <td className="px-4 py-3 text-right font-bold text-rose-700 whitespace-nowrap">Rp {Number(j.total_credit || 0).toLocaleString("id-ID")}</td>
                    <td className="px-4 py-3 text-center">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${j.status === "Posted" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
                        {j.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
