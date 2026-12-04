"use client";

import { useState, useEffect } from "react";
import { CreditCard, ArrowUpRight, ArrowDownLeft } from "lucide-react";
import api from "@/lib/api";
import StatCard from "@/components/ui/StatCard";
import FilterBar from "@/components/ui/FilterBar";

export default function TransaksiAPPage() {
  const [data, setData] = useState<any[]>([]);
  const [summary, setSummary] = useState({ total_payable: 0, total_paid: 0, total_returned: 0, outstanding: 0 });
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api.express.get("/transaksi-ap").then(res => {
      setData(res.data.data || []);
      if (res.data.summary) setSummary(res.data.summary);
    }).catch(() => setData([])).finally(() => setLoading(false));
  }, []);

  const filtered = data.filter(r =>
    (r.reference || "").toLowerCase().includes(search.toLowerCase()) ||
    (r.supplier_name || "").toLowerCase().includes(search.toLowerCase()) ||
    (r.tx_type || "").toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="p-6 min-h-[85vh]">
      <div className="flex items-center gap-3 mb-8">
        <div className="p-3 bg-cyan-600 rounded-2xl shadow-lg shadow-cyan-200"><CreditCard className="text-white" size={28} /></div>
        <div>
          <h1 className="text-3xl font-black text-gray-900">Transaksi <span className="text-cyan-600">A.P. (Hutang Dagang)</span></h1>
          <p className="text-gray-500 text-sm">Mutasi sub-ledger hutang usaha dari Faktur Pembelian, Pelunasan, dan Retur Supplier.</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-4 mb-6">
        <StatCard icon={<ArrowUpRight size={20} />} iconBgColor="bg-amber-50" iconColor="text-amber-600" label="TOTAL HUTANG TERBENTUK" value={`Rp ${Number(summary.total_payable).toLocaleString("id-ID")}`} />
        <StatCard icon={<ArrowDownLeft size={20} />} iconBgColor="bg-emerald-50" iconColor="text-emerald-600" label="TOTAL PELUNASAN" value={`Rp ${Number(summary.total_paid).toLocaleString("id-ID")}`} />
        <StatCard icon={<ArrowDownLeft size={20} />} iconBgColor="bg-blue-50" iconColor="text-blue-600" label="TOTAL RETUR" value={`Rp ${Number(summary.total_returned).toLocaleString("id-ID")}`} />
        <StatCard icon={<CreditCard size={20} />} iconBgColor="bg-rose-50" iconColor="text-rose-600" label="SISA HUTANG USAHA" value={`Rp ${Number(summary.outstanding).toLocaleString("id-ID")}`} />
      </div>

      <div className="mb-6"><FilterBar searchPlaceholder="Cari no. faktur/pembayaran atau supplier..." searchValue={search} onSearchChange={setSearch} /></div>

      <div className="bg-white rounded-2xl border shadow-sm overflow-hidden">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase">Tanggal</th>
              <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase">No. Referensi</th>
              <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase">Tipe Transaksi</th>
              <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase">Supplier</th>
              <th className="px-5 py-3.5 text-right text-[10px] font-black text-gray-400 uppercase">Tagihan (+)</th>
              <th className="px-5 py-3.5 text-right text-[10px] font-black text-gray-400 uppercase">Pelunasan / Retur (-)</th>
              <th className="px-5 py-3.5 text-center text-[10px] font-black text-gray-400 uppercase">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? <tr><td colSpan={7} className="text-center py-10 text-gray-400">Memuat mutasi AP...</td></tr> :
             filtered.length === 0 ? <tr><td colSpan={7} className="text-center py-10 text-gray-400">Belum ada transaksi AP.</td></tr> :
             filtered.map((r, i) => (
              <tr key={`${r.tx_type}-${r.id}-${i}`} className="hover:bg-gray-50">
                <td className="px-5 py-3.5 text-sm font-mono">{r.date}</td>
                <td className="px-5 py-3.5 text-sm font-mono font-bold text-cyan-700">{r.reference}</td>
                <td className="px-5 py-3.5 text-xs font-bold">{r.tx_type}</td>
                <td className="px-5 py-3.5 text-sm font-bold text-gray-900">{r.supplier_name || "-"}</td>
                <td className="px-5 py-3.5 text-right font-mono text-sm text-amber-700">{Number(r.debit_ap) > 0 ? `Rp ${Number(r.debit_ap).toLocaleString("id-ID")}` : "-"}</td>
                <td className="px-5 py-3.5 text-right font-mono text-sm text-emerald-700">{Number(r.credit_ap) > 0 ? `Rp ${Number(r.credit_ap).toLocaleString("id-ID")}` : "-"}</td>
                <td className="px-5 py-3.5 text-center"><span className="px-2.5 py-1 rounded-full text-xs font-bold bg-gray-100 text-gray-700">{r.status}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
