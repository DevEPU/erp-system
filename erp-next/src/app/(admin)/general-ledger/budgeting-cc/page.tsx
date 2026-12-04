"use client";

import { useState, useEffect } from "react";
import { Plus, Layers, Edit2, Trash2, X } from "lucide-react";
import api from "@/lib/api";
import StatCard from "@/components/ui/StatCard";
import StatusModal from "@/components/ui/StatusModal";
import { useStatusModal } from "@/hooks/useStatusModal";

export default function BudgetingCCPage() {
  const [data, setData] = useState<any[]>([]);
  const [costCenters, setCostCenters] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [year, setYear] = useState(new Date().getFullYear());
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [formData, setFormData] = useState({ year: new Date().getFullYear(), month: 0, cost_center_id: "", coa_id: "", amount: 0, note: "" });
  const { isOpen, type, title, message, onConfirm, showSuccess, showError, showConfirm, closeModal, isLoading, setIsLoading } = useStatusModal();

  const fetchData = async () => {
    setLoading(true);
    try {
      const [bRes, ccRes, accRes] = await Promise.all([
        api.express.get("/gl/budgeting-cc", { year }),
        api.express.get("/gl/cost-centers"),
        api.express.get("/gl/accounts", { is_header: 0, active_only: 1 })
      ]);
      setData(bRes.data.data || []);
      setCostCenters(ccRes.data.data || []);
      setAccounts(accRes.data.data || []);
    } catch { setData([]); }
    finally { setLoading(false); }
  };

  useEffect(() => { fetchData(); }, [year]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      const payload = { ...formData, year: Number(formData.year), month: Number(formData.month), cost_center_id: Number(formData.cost_center_id), coa_id: formData.coa_id ? Number(formData.coa_id) : null, amount: Number(formData.amount || 0) };
      if (editing) await api.express.put(`/gl/budgeting-cc/${editing.id}`, payload);
      else await api.express.post("/gl/budgeting-cc", payload);
      showSuccess("Berhasil", "Budgeting Cost Center berhasil disimpan.");
      setIsModalOpen(false); fetchData();
    } catch (err: any) { showError("Gagal", err.response?.data?.message || err.message); }
    finally { setIsLoading(false); }
  };

  const handleDelete = (item: any) => {
    showConfirm("Hapus Budgeting CC?", `Hapus anggaran "${item.cc_name}"?`, async () => {
      setIsLoading(true);
      try { await api.express.delete(`/gl/budgeting-cc/${item.id}`); showSuccess("Berhasil", "Dihapus."); fetchData(); }
      catch (err: any) { showError("Gagal", err.message); }
      finally { setIsLoading(false); }
    });
  };

  const totalBudget = data.reduce((s, r) => s + Number(r.amount || 0), 0);
  const totalRealized = data.reduce((s, r) => s + Number(r.realized_amount || 0), 0);

  return (
    <div className="p-6 min-h-[85vh]">
      <StatusModal isOpen={isOpen} type={type} title={title} message={message} onConfirm={onConfirm} onClose={closeModal} isLoading={isLoading} />
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 mb-8">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-indigo-600 rounded-2xl shadow-lg shadow-indigo-200"><Layers className="text-white" size={28} /></div>
          <div>
            <h1 className="text-3xl font-black text-gray-900">Budgeting <span className="text-indigo-600">Cost Center</span></h1>
            <p className="text-gray-500 text-sm">Monitoring anggaran & realisasi beban per Cost Center.</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <select value={year} onChange={e => setYear(Number(e.target.value))} className="px-4 py-3 rounded-xl border bg-white font-bold text-sm">
            {[year - 1, year, year + 1].map(y => <option key={y} value={y}>Tahun {y}</option>)}
          </select>
          <button onClick={() => { setEditing(null); setFormData({ year, month: 0, cost_center_id: costCenters[0]?.id || "", coa_id: "", amount: 0, note: "" }); setIsModalOpen(true); }}
            className="flex items-center gap-2 bg-gray-900 hover:bg-indigo-600 text-white px-6 py-3.5 rounded-2xl font-black text-sm shadow-lg">
            <Plus size={18} /> Tambah Budget CC
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-4 mb-6">
        <StatCard icon={<Layers size={20} />} iconBgColor="bg-indigo-50" iconColor="text-indigo-600" label="TOTAL ANGGARAN CC" value={`Rp ${totalBudget.toLocaleString("id-ID")}`} />
        <StatCard icon={<Layers size={20} />} iconBgColor="bg-emerald-50" iconColor="text-emerald-600" label="REALISASI (GL)" value={`Rp ${totalRealized.toLocaleString("id-ID")}`} />
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Periode</th>
              <th className="px-6 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Cost Center</th>
              <th className="px-6 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Akun GL</th>
              <th className="px-6 py-3.5 text-right text-[10px] font-black text-gray-400 uppercase tracking-widest">Anggaran</th>
              <th className="px-6 py-3.5 text-right text-[10px] font-black text-gray-400 uppercase tracking-widest">Realisasi</th>
              <th className="px-6 py-3.5 text-center text-[10px] font-black text-gray-400 uppercase tracking-widest">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? <tr><td colSpan={6} className="text-center py-10 text-gray-400">Memuat data...</td></tr> :
             data.length === 0 ? <tr><td colSpan={6} className="text-center py-10 text-gray-400">Belum ada anggaran Cost Center untuk tahun {year}.</td></tr> :
             data.map(item => (
              <tr key={item.id} className="hover:bg-gray-50">
                <td className="px-6 py-4 text-sm font-bold">{item.year} {item.month > 0 ? `/ Bln ${item.month}` : "(Tahunan)"}</td>
                <td className="px-6 py-4"><span className="font-mono text-xs font-bold text-indigo-600">{item.cc_code}</span> <span className="font-bold text-gray-900">{item.cc_name}</span></td>
                <td className="px-6 py-4 text-sm text-gray-600">{item.coa_name ? `${item.coa_code} - ${item.coa_name}` : "Semua Akun"}</td>
                <td className="px-6 py-4 text-right font-mono text-sm">Rp {Number(item.amount || 0).toLocaleString("id-ID")}</td>
                <td className="px-6 py-4 text-right font-mono text-sm font-bold text-blue-700">Rp {Number(item.realized_amount || 0).toLocaleString("id-ID")}</td>
                <td className="px-6 py-4 text-center">
                  <button onClick={() => { setEditing(item); setFormData({ year: item.year, month: item.month, cost_center_id: item.cost_center_id, coa_id: item.coa_id || "", amount: item.amount, note: item.note || "" }); setIsModalOpen(true); }} className="p-1.5 text-indigo-600 hover:bg-indigo-50 rounded-lg mr-1"><Edit2 size={15} /></button>
                  <button onClick={() => handleDelete(item)} className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg"><Trash2 size={15} /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b flex justify-between items-center bg-gray-50">
              <h3 className="font-black text-lg">{editing ? "Edit Budget Cost Center" : "Tambah Budget Cost Center"}</h3>
              <button onClick={() => setIsModalOpen(false)}><X size={18} /></button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div><label className="text-xs font-bold uppercase text-gray-500">Tahun</label><input type="number" required value={formData.year} onChange={e => setFormData({ ...formData, year: Number(e.target.value) })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm" /></div>
                <div>
                  <label className="text-xs font-bold uppercase text-gray-500">Bulan</label>
                  <select value={formData.month} onChange={e => setFormData({ ...formData, month: Number(e.target.value) })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm">
                    <option value={0}>Tahunan</option>
                    {Array.from({ length: 12 }, (_, i) => i + 1).map(m => <option key={m} value={m}>Bulan {m}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="text-xs font-bold uppercase text-gray-500">Cost Center *</label>
                <select required value={formData.cost_center_id} onChange={e => setFormData({ ...formData, cost_center_id: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm">
                  <option value="">-- Pilih Cost Center --</option>
                  {costCenters.map(c => <option key={c.id} value={c.id}>{c.code} - {c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold uppercase text-gray-500">Akun GL (Opsional)</label>
                <select value={formData.coa_id} onChange={e => setFormData({ ...formData, coa_id: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm">
                  <option value="">Semua Akun Beban</option>
                  {accounts.map(a => <option key={a.id} value={a.id}>{a.code} - {a.name}</option>)}
                </select>
              </div>
              <div><label className="text-xs font-bold uppercase text-gray-500">Nominal Anggaran *</label><input type="number" required value={formData.amount} onChange={e => setFormData({ ...formData, amount: Number(e.target.value) })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm font-mono" /></div>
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
