"use client";

import { useState, useEffect } from "react";
import { Plus, Calculator, Edit2, Trash2, X, TrendingUp } from "lucide-react";
import api from "@/lib/api";
import StatusModal from "@/components/ui/StatusModal";
import { useStatusModal } from "@/hooks/useStatusModal";

const METRIC_OPTIONS = [
  { value: "NET_REVENUE", label: "Penjualan Bersih (Revenue)" },
  { value: "GROSS_PROFIT", label: "Laba Kotor (Gross Profit)" },
  { value: "NET_INCOME", label: "Laba Bersih (Net Income)" },
  { value: "OPERATING_EXPENSE", label: "Total Beban Operasional" },
  { value: "COGS", label: "Harga Pokok Penjualan (COGS)" },
  { value: "CURRENT_ASSETS", label: "Aset Lancar (11xxx)" },
  { value: "TOTAL_ASSETS", label: "Total Aset" },
  { value: "CURRENT_LIABILITIES", label: "Kewajiban Lancar (21xxx)" },
  { value: "TOTAL_LIABILITIES", label: "Total Kewajiban" },
  { value: "TOTAL_EQUITY", label: "Total Ekuitas" }
];

export default function RumusRasioKeuanganPage() {
  const [ratios, setRatios] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [formData, setFormData] = useState({ code: "", name: "", category: "Profitabilitas", formula_description: "", numerator_type: "NET_INCOME", denominator_type: "NET_REVENUE", multiplier: 100, target_value: 10, unit: "%", is_active: 1 });
  const { isOpen, type, title, message, onConfirm, showSuccess, showError, showConfirm, closeModal, isLoading, setIsLoading } = useStatusModal();

  const fetchData = async () => {
    setLoading(true);
    try {
      const res = await api.express.get("/gl/ratios");
      setRatios(res.data.data || []);
    } catch { setRatios([]); }
    finally { setLoading(false); }
  };

  useEffect(() => { fetchData(); }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      if (editing) await api.express.put(`/gl/ratios/${editing.id}`, formData);
      else await api.express.post("/gl/ratios", formData);
      showSuccess("Berhasil", "Rumus rasio keuangan berhasil disimpan.");
      setIsModalOpen(false); fetchData();
    } catch (err: any) { showError("Gagal", err.response?.data?.message || err.message); }
    finally { setIsLoading(false); }
  };

  const handleDelete = (item: any) => {
    showConfirm("Hapus Rasio?", `Hapus rumus "${item.name}"?`, async () => {
      setIsLoading(true);
      try { await api.express.delete(`/gl/ratios/${item.id}`); showSuccess("Berhasil", "Dihapus."); fetchData(); }
      catch (err: any) { showError("Gagal", err.message); }
      finally { setIsLoading(false); }
    });
  };

  return (
    <div className="p-6 min-h-[85vh]">
      <StatusModal isOpen={isOpen} type={type} title={title} message={message} onConfirm={onConfirm} onClose={closeModal} isLoading={isLoading} />
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 mb-8">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-indigo-600 rounded-2xl shadow-lg shadow-indigo-200"><Calculator className="text-white" size={28} /></div>
          <div>
            <h1 className="text-3xl font-black text-gray-900">Rumus <span className="text-indigo-600">Rasio Keuangan</span></h1>
            <p className="text-gray-500 text-sm">Evaluasi kesehatan finansial dihitung real-time dari Laba Rugi & Neraca GL.</p>
          </div>
        </div>
        <button onClick={() => { setEditing(null); setFormData({ code: "", name: "", category: "Profitabilitas", formula_description: "", numerator_type: "NET_INCOME", denominator_type: "NET_REVENUE", multiplier: 100, target_value: 10, unit: "%", is_active: 1 }); setIsModalOpen(true); }}
          className="flex items-center gap-2 bg-gray-900 hover:bg-indigo-600 text-white px-6 py-3.5 rounded-2xl font-black text-sm shadow-lg">
          <Plus size={18} /> Tambah Rumus Rasio
        </button>
      </div>

      {loading ? <div className="text-center py-12 text-gray-400">Menghitung rasio dari Buku Besar...</div> : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {ratios.map(r => (
            <div key={r.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 flex flex-col justify-between space-y-4">
              <div>
                <div className="flex justify-between items-start">
                  <span className="px-2.5 py-1 bg-indigo-50 text-indigo-700 rounded-full text-xs font-black">{r.code} • {r.category}</span>
                  <div className="flex gap-1">
                    <button onClick={() => { setEditing(r); setFormData(r); setIsModalOpen(true); }} className="p-1.5 text-indigo-600 hover:bg-indigo-50 rounded-lg"><Edit2 size={14} /></button>
                    <button onClick={() => handleDelete(r)} className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg"><Trash2 size={14} /></button>
                  </div>
                </div>
                <h3 className="text-lg font-black text-gray-900 mt-3">{r.name}</h3>
                <p className="text-xs text-gray-500 mt-1">{r.formula_description}</p>
              </div>
              <div className="border-t pt-4 flex items-end justify-between">
                <div>
                  <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Nilai Aktual GL</span>
                  <div className="text-3xl font-black text-indigo-700 flex items-center gap-1.5">
                    {Number(r.actual_value || 0).toLocaleString("id-ID")}{r.unit}
                    <TrendingUp size={18} className="text-emerald-500" />
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-[10px] font-black text-gray-400 uppercase">Target</span>
                  <div className="text-sm font-bold text-gray-700">{r.target_value}{r.unit}</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b flex justify-between items-center bg-gray-50">
              <h3 className="font-black text-lg">{editing ? "Edit Rasio Keuangan" : "Tambah Rasio Keuangan"}</h3>
              <button onClick={() => setIsModalOpen(false)}><X size={18} /></button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div><label className="text-xs font-bold uppercase text-gray-500">Kode *</label><input required value={formData.code} onChange={e => setFormData({ ...formData, code: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm" /></div>
                <div><label className="text-xs font-bold uppercase text-gray-500">Kategori</label><input value={formData.category} onChange={e => setFormData({ ...formData, category: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm" /></div>
              </div>
              <div><label className="text-xs font-bold uppercase text-gray-500">Nama Rasio *</label><input required value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm" /></div>
              <div><label className="text-xs font-bold uppercase text-gray-500">Deskripsi Rumus</label><input value={formData.formula_description} onChange={e => setFormData({ ...formData, formula_description: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm" /></div>
              <div className="grid grid-cols-2 gap-4">
                <div><label className="text-xs font-bold uppercase text-gray-500">Pembilang (Numerator)</label><select value={formData.numerator_type} onChange={e => setFormData({ ...formData, numerator_type: e.target.value })} className="mt-1 w-full px-3 py-2.5 border rounded-xl text-sm">{METRIC_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></div>
                <div><label className="text-xs font-bold uppercase text-gray-500">Penyebut (Denominator)</label><select value={formData.denominator_type} onChange={e => setFormData({ ...formData, denominator_type: e.target.value })} className="mt-1 w-full px-3 py-2.5 border rounded-xl text-sm">{METRIC_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></div>
                <div><label className="text-xs font-bold uppercase text-gray-500">Pengali (100 untuk %)</label><input type="number" value={formData.multiplier} onChange={e => setFormData({ ...formData, multiplier: Number(e.target.value) })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm" /></div>
                <div><label className="text-xs font-bold uppercase text-gray-500">Target</label><input type="number" step="0.01" value={formData.target_value} onChange={e => setFormData({ ...formData, target_value: Number(e.target.value) })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm" /></div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t">
                <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2 border rounded-xl text-sm font-bold">Batal</button>
                <button type="submit" className="px-5 py-2 bg-indigo-600 text-white rounded-xl text-sm font-bold">Simpan</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
