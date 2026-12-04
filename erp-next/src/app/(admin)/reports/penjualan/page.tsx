"use client";

import { useState, useEffect } from "react";
import { TrendingUp, ShoppingBag, Printer, Filter } from "lucide-react";
import api from "@/lib/api";
import StatCard from "@/components/ui/StatCard";

export default function LaporanPenjualanPage() {
  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
  });
  const [endDate, setEndDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const fetchReport = async () => {
    setLoading(true);
    try {
      const res = await api.express.get("/reports/sales", { start_date: startDate, end_date: endDate });
      setData(res.data.data);
    } catch { setData(null); }
    finally { setLoading(false); }
  };

  useEffect(() => { fetchReport(); }, []);

  const summary = data?.summary || { transaction_count: 0, gross_sales: 0, total_returns: 0, net_sales: 0, total_collected: 0, outstanding_ar: 0 };

  return (
    <div className="p-6 min-h-[85vh] space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-violet-600 rounded-2xl shadow-lg shadow-violet-200"><TrendingUp className="text-white" size={28} /></div>
          <div>
            <h1 className="text-3xl font-black text-gray-900">Laporan <span className="text-violet-600">Penjualan</span></h1>
            <p className="text-gray-500 text-sm">Rekap penjualan langsung, via SJ, via SO, retur penjualan, dan penerimaan piutang.</p>
          </div>
        </div>
        <button onClick={() => window.print()} className="flex items-center gap-2 px-5 py-3 bg-gray-900 text-white rounded-2xl font-bold text-sm shadow">
          <Printer size={16} /> Cetak Laporan
        </button>
      </div>

      <div className="bg-white rounded-2xl border p-5 flex flex-wrap gap-4 items-end">
        <div><label className="text-xs font-bold uppercase text-gray-500">Dari Tanggal</label><input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className="mt-1 block px-3.5 py-2 border rounded-xl text-sm" /></div>
        <div><label className="text-xs font-bold uppercase text-gray-500">Sampai Tanggal</label><input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} className="mt-1 block px-3.5 py-2 border rounded-xl text-sm" /></div>
        <button onClick={fetchReport} className="flex items-center gap-2 px-5 py-2.5 bg-violet-600 text-white rounded-xl font-bold text-sm">
          <Filter size={15} /> Terapkan Filter
        </button>
      </div>

      <div className="flex flex-wrap gap-4">
        <StatCard icon={<ShoppingBag size={20} />} iconBgColor="bg-violet-50" iconColor="text-violet-600" label="TOTAL FAKTUR" value={summary.transaction_count} />
        <StatCard icon={<TrendingUp size={20} />} iconBgColor="bg-blue-50" iconColor="text-blue-600" label="PENJUALAN KOTOR" value={`Rp ${Number(summary.gross_sales).toLocaleString("id-ID")}`} />
        <StatCard icon={<TrendingUp size={20} />} iconBgColor="bg-rose-50" iconColor="text-rose-600" label="RETUR PENJUALAN" value={`Rp ${Number(summary.total_returns).toLocaleString("id-ID")}`} />
        <StatCard icon={<TrendingUp size={20} />} iconBgColor="bg-emerald-50" iconColor="text-emerald-600" label="PENJUALAN BERSIH" value={`Rp ${Number(summary.net_sales).toLocaleString("id-ID")}`} />
        <StatCard icon={<TrendingUp size={20} />} iconBgColor="bg-teal-50" iconColor="text-teal-600" label="PIUTANG TERTAGIH" value={`Rp ${Number(summary.total_collected).toLocaleString("id-ID")}`} />
      </div>

      <div className="bg-white rounded-2xl border shadow-sm overflow-hidden">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase">Tanggal</th>
              <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase">No. Referensi</th>
              <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase">Sumber</th>
              <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase">Customer</th>
              <th className="px-5 py-3.5 text-right text-[10px] font-black text-gray-400 uppercase">Total Penjualan</th>
              <th className="px-5 py-3.5 text-center text-[10px] font-black text-gray-400 uppercase">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? <tr><td colSpan={6} className="text-center py-10 text-gray-400">Memuat laporan...</td></tr> :
             (data?.transactions || []).length === 0 ? <tr><td colSpan={6} className="text-center py-10 text-gray-400">Belum ada transaksi penjualan pada periode ini.</td></tr> :
             data.transactions.map((t: any, i: number) => (
              <tr key={`${t.source}-${t.id}-${i}`} className="hover:bg-gray-50">
                <td className="px-5 py-3.5 text-sm font-mono">{t.date}</td>
                <td className="px-5 py-3.5 text-sm font-mono font-bold text-violet-700">{t.reference}</td>
                <td className="px-5 py-3.5 text-xs font-bold text-gray-600">{t.source}</td>
                <td className="px-5 py-3.5 text-sm font-bold text-gray-900">{t.customer_name || "-"}</td>
                <td className="px-5 py-3.5 text-right font-mono font-bold">Rp {Number(t.total_amount || 0).toLocaleString("id-ID")}</td>
                <td className="px-5 py-3.5 text-center"><span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700">{t.status}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
