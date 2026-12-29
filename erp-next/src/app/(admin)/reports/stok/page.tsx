"use client";

import { useState, useEffect } from "react";
import { Boxes, Printer, AlertTriangle } from "lucide-react";
import api from "@/lib/api";
import StatCard from "@/components/ui/StatCard";
import FilterBar from "@/components/ui/FilterBar";

export default function LaporanStokPage() {
  const [data, setData] = useState<any>(null);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [warehouseId, setWarehouseId] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  const fetchReport = async () => {
    setLoading(true);
    try {
      const res = await api.express.get("/reports/stock", { warehouse_id: warehouseId || undefined, search: search || undefined });
      setData(res.data.data);
    } catch { setData(null); }
    finally { setLoading(false); }
  };

  useEffect(() => {
    api.express.get("/warehouses").then(r => setWarehouses(r.data.data || [])).catch(() => {});
  }, []);

  useEffect(() => {
    const t = setTimeout(fetchReport, 300);
    return () => clearTimeout(t);
  }, [warehouseId, search]);

  const summary = data?.summary || { total_sku: 0, total_qty: 0, total_value: 0, total_ng_qty: 0, total_ng_value: 0, low_stock_count: 0 };

  return (
    <div className="p-6 min-h-[85vh] space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-emerald-600 rounded-2xl shadow-lg shadow-emerald-200"><Boxes className="text-white" size={28} /></div>
          <div>
            <h1 className="text-3xl font-black text-gray-900">Laporan <span className="text-emerald-600">Stok & Valuasi</span></h1>
            <p className="text-gray-500 text-sm">Posisi stok per gudang, nilai persediaan (HPP), dan deteksi stok minimum.</p>
          </div>
        </div>
        <button onClick={() => window.print()} className="flex items-center gap-2 px-5 py-3 bg-gray-900 text-white rounded-2xl font-bold text-sm shadow">
          <Printer size={16} /> Cetak Laporan
        </button>
      </div>

      <div className="flex flex-wrap gap-4">
        <StatCard icon={<Boxes size={20} />} iconBgColor="bg-emerald-50" iconColor="text-emerald-600" label="TOTAL SKU GUDANG" value={summary.total_sku} />
        <StatCard icon={<Boxes size={20} />} iconBgColor="bg-blue-50" iconColor="text-blue-600" label="STOK AKTUAL (OK)" value={Number(summary.total_qty).toLocaleString("id-ID")} />
        <StatCard icon={<Boxes size={20} />} iconBgColor="bg-indigo-50" iconColor="text-indigo-600" label="NILAI AKTUAL (OK)" value={`Rp ${Number(summary.total_value).toLocaleString("id-ID")}`} />
        <StatCard icon={<AlertTriangle size={20} />} iconBgColor="bg-red-50" iconColor="text-red-600" label="STOK & NILAI NG" value={`${Number(summary.total_ng_qty || 0).toLocaleString("id-ID")} • Rp ${Number(summary.total_ng_value || 0).toLocaleString("id-ID")}`} />
        <StatCard icon={<AlertTriangle size={20} />} iconBgColor="bg-amber-50" iconColor="text-amber-600" label="STOK MENIPIS / HABIS" value={summary.low_stock_count} />
      </div>

      <div className="flex flex-wrap gap-3 items-center">
        <div className="flex-1 min-w-[260px]"><FilterBar searchPlaceholder="Cari kode atau nama barang..." searchValue={search} onSearchChange={setSearch} /></div>
        <select value={warehouseId} onChange={e => setWarehouseId(e.target.value)} className="px-4 py-3 border rounded-xl bg-white text-sm font-bold">
          <option value="">Semua Gudang</option>
          {warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
      </div>

      <div className="bg-white rounded-2xl border shadow-sm overflow-hidden">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase">Gudang</th>
              <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase">Kode & Nama Barang</th>
              <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase">Kategori / Supplier</th>
              <th className="px-5 py-3.5 text-center text-[10px] font-black text-gray-400 uppercase">Kondisi</th>
              <th className="px-5 py-3.5 text-right text-[10px] font-black text-gray-400 uppercase">Qty</th>
              <th className="px-5 py-3.5 text-right text-[10px] font-black text-gray-400 uppercase">HPP / Unit</th>
              <th className="px-5 py-3.5 text-right text-[10px] font-black text-gray-400 uppercase">Total Nilai</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? <tr><td colSpan={7} className="text-center py-10 text-gray-400">Memuat laporan stok...</td></tr> :
             (data?.items || []).length === 0 ? <tr><td colSpan={7} className="text-center py-10 text-gray-400">Tidak ada data stok.</td></tr> :
             data.items.map((r: any) => (
              <tr key={r.id} className="hover:bg-gray-50">
                <td className="px-5 py-3.5 text-xs font-bold text-indigo-700">{r.warehouse_name || "-"}</td>
                <td className="px-5 py-3.5"><span className="font-mono text-xs text-gray-500">{r.product_code}</span><div className="font-bold text-gray-900">{r.product_name}</div></td>
                <td className="px-5 py-3.5 text-xs text-gray-600">{r.category_name || "-"} {r.supplier_name ? `• ${r.supplier_name}` : ""}</td>
                <td className="px-5 py-3.5 text-center">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${
                    (r.stock_condition || "OK") === "OK"
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-red-50 text-red-700 border-red-200"
                  }`}>
                    {r.stock_condition || "OK"}
                  </span>
                </td>
                <td className="px-5 py-3.5 text-right font-mono font-bold">{Number(r.qty_stock).toLocaleString("id-ID")} <span className="text-xs text-gray-400">{r.product_unit}</span></td>
                <td className="px-5 py-3.5 text-right font-mono text-sm">Rp {Number(r.unit_cost).toLocaleString("id-ID")}</td>
                <td className="px-5 py-3.5 text-right font-mono font-bold text-emerald-700">Rp {Number(r.stock_value).toLocaleString("id-ID")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
