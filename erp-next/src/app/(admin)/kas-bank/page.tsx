"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import api from "@/lib/api";
import IconRenderer from "@/components/ui/IconRenderer";
import { Landmark, Banknote, ArrowRight, RefreshCw, Plus } from "lucide-react";

interface KasBankStats {
  saldo_kas: number;
  saldo_bank: number;
  total_saldo: number;
  total_accounts: number;
  penerimaan_hari_ini: number;
  pengeluaran_hari_ini: number;
  penerimaan_bulan_ini: number;
  pengeluaran_bulan_ini: number;
  transaksi_bulan_ini: number;
  accounts: {
    id: number;
    code: string;
    name: string;
    account_type: string;
    account_number: string;
    current_balance: number;
  }[];
  recent_transactions: {
    id: number;
    reference: string;
    date_str: string;
    transaction_type: string;
    payee: string;
    description: string;
    amount: number;
    status: string;
    from_bank_name?: string;
    to_bank_name?: string;
    coa_name?: string;
  }[];
}

const quickMenus = [
  { label: "Daftar Kas & Bank", path: "/kas-bank/daftar", icon: "Banknote", color: "bg-emerald-50 text-emerald-600 border-emerald-100" },
  { label: "Transaksi Kas", path: "/kas-bank/transaksi", icon: "ArrowLeftRight", color: "bg-teal-50 text-teal-600 border-teal-100" },
  { label: "Transfer Kas", path: "/kas-bank/transfer", icon: "ArrowLeftRight", color: "bg-blue-50 text-blue-600 border-blue-100" },
  { label: "Rekonsiliasi Bank", path: "/kas-bank/rekonsiliasi", icon: "Scale", color: "bg-purple-50 text-purple-600 border-purple-100" },
  { label: "Buku Besar (GL)", path: "/general-ledger/transaksi-gl", icon: "BookOpen", color: "bg-indigo-50 text-indigo-600 border-indigo-100" },
];

export default function KasBankDashboard() {
  const router = useRouter();
  const [data, setData] = useState<KasBankStats | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchStats = async () => {
    setLoading(true);
    try {
      const res = await api.express.get("/home/kas-bank-stats");
      setData(res.data);
    } catch (err) {
      console.error("Failed to fetch Kas/Bank stats", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, []);

  const stats = [
    { label: "Saldo Kas Tunai", value: loading ? "..." : `Rp ${Number(data?.saldo_kas || 0).toLocaleString("id-ID")}`, icon: "Banknote", color: "from-emerald-500 to-emerald-600", path: "/kas-bank/daftar" },
    { label: "Saldo Rekening Bank", value: loading ? "..." : `Rp ${Number(data?.saldo_bank || 0).toLocaleString("id-ID")}`, icon: "Landmark", color: "from-blue-500 to-blue-600", path: "/kas-bank/daftar" },
    { label: "Penerimaan Hari Ini", value: loading ? "..." : `Rp ${Number(data?.penerimaan_hari_ini || 0).toLocaleString("id-ID")}`, icon: "ArrowDownCircle", color: "from-teal-500 to-teal-600", path: "/kas-bank/transaksi" },
    { label: "Pengeluaran Hari Ini", value: loading ? "..." : `Rp ${Number(data?.pengeluaran_hari_ini || 0).toLocaleString("id-ID")}`, icon: "ArrowUpCircle", color: "from-rose-500 to-rose-600", path: "/kas-bank/transaksi" },
  ];

  return (
    <div className="min-h-[85vh] flex flex-col p-6 space-y-8 animate-in fade-in duration-500 bg-gray-50">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-teal-600 flex items-center justify-center shadow-lg shadow-teal-200">
            <Landmark size={22} className="text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-800">Kas / Bank & Likuiditas</h1>
            <p className="text-sm text-gray-500">Saldo aktual rekening kas & bank tersinkron otomatis dengan transaksi AP, AR, Retur, dan General Ledger.</p>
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
            onClick={() => router.push("/kas-bank/transaksi")}
            className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center gap-2 shadow-sm transition"
          >
            <Plus size={14} /> Buat Transaksi Kas/Bank
          </button>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        {stats.map((s, i) => (
          <div
            key={i}
            onClick={() => s.path && router.push(s.path)}
            className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 flex items-center gap-4 hover:shadow-md transition-shadow cursor-pointer hover:border-teal-500/30"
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
        <h2 className="text-base font-bold text-gray-700 mb-4">Akses Cepat</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          {quickMenus.map((m, i) => (
            <button
              key={i}
              onClick={() => router.push(m.path)}
              className={`flex flex-col items-center gap-3 p-5 rounded-2xl border ${m.color} hover:scale-105 active:scale-95 transition-all duration-200 cursor-pointer shadow-sm hover:shadow-md`}
            >
              <IconRenderer name={m.icon} size={28} />
              <span className="text-xs font-semibold text-center leading-tight">{m.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Active Accounts & Recent Cash Transactions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
            <div>
              <h3 className="font-bold text-gray-800">Daftar Akun Kas & Bank ({data?.total_accounts || 0})</h3>
              <p className="text-xs text-gray-500">Total Likuiditas: <span className="font-bold text-teal-700">Rp {Number(data?.total_saldo || 0).toLocaleString("id-ID")}</span></p>
            </div>
            <button onClick={() => router.push("/kas-bank/daftar")} className="text-xs font-bold text-teal-600 flex items-center gap-1">
              Kelola <ArrowRight size={14} />
            </button>
          </div>
          <div className="divide-y divide-gray-100">
            {!data?.accounts || data.accounts.length === 0 ? (
              <div className="p-8 text-center text-xs text-gray-400">Belum ada rekening Kas/Bank aktif.</div>
            ) : (
              data.accounts.map((acc) => (
                <div key={acc.id} className="px-5 py-3.5 flex items-center justify-between hover:bg-gray-50 transition">
                  <div className="flex items-center gap-3">
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${acc.account_type === "Cash" ? "bg-emerald-50 text-emerald-600" : "bg-blue-50 text-blue-600"}`}>
                      {acc.account_type === "Cash" ? <Banknote size={18} /> : <Landmark size={18} />}
                    </div>
                    <div>
                      <p className="text-xs font-bold text-gray-800">{acc.name}</p>
                      <p className="text-[11px] text-gray-400">{acc.code} {acc.account_number ? `• ${acc.account_number}` : ""}</p>
                    </div>
                  </div>
                  <p className="text-sm font-black text-gray-900">Rp {Number(acc.current_balance || 0).toLocaleString("id-ID")}</p>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
            <div>
              <h3 className="font-bold text-gray-800">Mutasi Kas/Bank Terakhir</h3>
              <p className="text-xs text-gray-500">
                Bulan Ini: Masuk <span className="font-bold text-emerald-700">Rp {Number(data?.penerimaan_bulan_ini || 0).toLocaleString("id-ID")}</span> • Keluar <span className="font-bold text-rose-700">Rp {Number(data?.pengeluaran_bulan_ini || 0).toLocaleString("id-ID")}</span>
              </p>
            </div>
            <button onClick={() => router.push("/kas-bank/transaksi")} className="text-xs font-bold text-teal-600 flex items-center gap-1">
              Semua <ArrowRight size={14} />
            </button>
          </div>
          <div className="divide-y divide-gray-100">
            {!data?.recent_transactions || data.recent_transactions.length === 0 ? (
              <div className="p-8 text-center text-xs text-gray-400">Belum ada mutasi transaksi kas/bank.</div>
            ) : (
              data.recent_transactions.map((tx) => (
                <div key={tx.id} className="px-5 py-3 flex items-center justify-between hover:bg-gray-50 transition">
                  <div className="overflow-hidden pr-3">
                    <p className="text-xs font-bold text-gray-800 truncate">{tx.reference} • {tx.payee || tx.description || tx.coa_name || "-"}</p>
                    <p className="text-[11px] text-gray-400 truncate">{tx.date_str} • {tx.from_bank_name || tx.to_bank_name || tx.transaction_type}</p>
                  </div>
                  <span className={`text-xs font-black whitespace-nowrap ${tx.transaction_type === "IN" ? "text-emerald-700" : tx.transaction_type === "OUT" ? "text-rose-700" : "text-blue-700"}`}>
                    {tx.transaction_type === "IN" ? "+" : tx.transaction_type === "OUT" ? "-" : "⇄"} Rp {Number(tx.amount || 0).toLocaleString("id-ID")}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
