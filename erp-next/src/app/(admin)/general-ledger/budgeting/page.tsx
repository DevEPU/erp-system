"use client";

import { useState, useEffect } from "react";
import { Plus, PieChart, Edit2, Trash2, X } from "lucide-react";
import api from "@/lib/api";
import StatCard from "@/components/ui/StatCard";
import StatusModal from "@/components/ui/StatusModal";
import { useStatusModal } from "@/hooks/useStatusModal";

export default function GLBudgetingPage() {
  const [data, setData] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [year, setYear] = useState(new Date().getFullYear());
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [formData, setFormData] = useState({ year: new Date().getFullYear(), month: 0, coa_id: "", department_id: "", amount: 0, note: "" });
  const { isOpen, type, title, message, onConfirm, showSuccess, showError, showConfirm, closeModal, isLoading, setIsLoading } = useStatusModal();

  const fetchData = async () => {
    setLoading(true);
    try {
      const [bRes, accRes, dRes] = await Promise.all([
        api.express.get("/gl/budgeting", { year }),
        api.express.get("/gl/accounts", { is_header: 0, active_only: 1 }),
        api.express.get("/departments")
      ]);
      setData(bRes.data.data || []);
      setAccounts(accRes.data.data || []);
      setDepartments(dRes.data.data || []);
    } catch { setData([]); }
    finally { setLoading(false); }
  };

  useEffect(() => { fetchData(); }, [year]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      const payload = { ...formData, year: Number(formData.year), month: Number(formData.month), coa_id: Number(formData.coa_id), department_id: formData.department_id ? Number(formData.department_id) : null, amount: Number(formData.amount || 0) };
      if (editing) await api.express.put(`/gl/budgeting/${editing.id}`, payload);
      else await api.express.post("/gl/budgeting", payload);
      showSuccess("Berhasil", "Anggaran GL berhasil disimpan.");
      setIsModalOpen(false); fetchData();
    } catch (err: any) { showError("Gagal", err.response?.data?.message || err.message); }
    finally { setIsLoading(false); }
  };

  const handleDelete = (item: any) => {
    showConfirm("Hapus Anggaran?", `Hapus anggaran akun ${item.coa_name}?`, async () => {
      setIsLoading(true);
      try { await api.express.delete(`/gl/budgeting/${item.id}`); showSuccess("Berhasil", "Dihapus."); fetchData(); }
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
          <div className="p-3 bg-indigo-600 rounded-2xl shadow-lg shadow-indigo-200"><PieChart className="text-white" size={28} /></div>
          <div>
            <h1 className="text-3xl font-black text-gray-900">Budgeting <span className="text-indigo-600">GL (COA)</span></h1>
            <p className="text-gray-500 text-sm">Anggaran per akun GL dengan realisasi otomatis dari Buku Besar.</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <select value={year} onChange={e => setYear(Number(e.target.value))} className="px-4 py-3 rounded-xl border bg-white font-bold text-sm">
            {[year - 1, year, year + 1].map(y => <option key={y} value={y}>Tahun {y}</option>)}
          </select>
          <button onClick={() => { setEditing(null); setFormData({ year, month: 0, coa_id: accounts[0]?.id || "", department_id: "", amount: 0, note: "" }); setIsModalOpen(true); }}
            className="flex items-center gap-2 bg-gray-900 hover:bg-indigo-600 text-white px-6 py-3.5 rounded-2xl font-black text-sm shadow-lg">
            <Plus size={18} /> Tambah Anggaran GL
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-4 mb-6">
        <StatCard icon={<PieChart size={20} />} iconBgColor="bg-indigo-50" iconColor="text-indigo-600" label="TOTAL ANGGARAN" value={`Rp ${totalBudget.toLocaleString("id-ID")}`} />
        <StatCard icon={<PieChart size={20} />} iconBgColor="bg-emerald-50" iconColor="text-emerald-600" label="REALISASI (GL)" value={`Rp ${totalRealized.toLocaleString("id-ID")}`} />
        <StatCard icon={<PieChart size={20} />} iconBgColor="bg-amber-50" iconColor="text-amber-600" label="SISA ANGGARAN" value={`Rp ${(totalBudget - totalRealized).toLocaleString("id-ID")}`} />
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Periode</th>
              <th className="px-6 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Akun GL</th>
              <th className="px-6 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Departemen</th>
              <th className="px-6 py-3.5 text-right text-[10px] font-black text-gray-400 uppercase tracking-widest">Anggaran</th>
              <th className="px-6 py-3.5 text-right text-[10px] font-black text-gray-400 uppercase tracking-widest">Realisasi GL</th>
              <th className="px-6 py-3.5 text-right text-[10px] font-black text-gray-400 uppercase tracking-widest">Selisih</th>
              <th className="px-6 py-3.5 text-center text-[10px] font-black text-gray-400 uppercase tracking-widest">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? <tr><td colSpan={7} className="text-center py-10 text-gray-400">Memuat data...</td></tr> :
             data.length === 0 ? <tr><td colSpan={7} className="text-center py-10 text-gray-400">Belum ada anggaran GL pada tahun {year}.</td></tr> :
             data.map(item => {
              const variance = Number(item.amount || 0) - Number(item.realized_amount || 0);
              return (
                <tr key={item.id} className="hover:bg-gray-50">
                  <td className="px-6 py-4 text-sm font-bold">{item.year} {item.month > 0 ? `/ Bln ${item.month}` : "(Tahunan)"}</td>
                  <td className="px-6 py-4"><span className="font-mono text-xs font-bold text-indigo-600">{item.coa_code}</span> <span className="font-bold text-gray-900">{item.coa_name}</span></td>
                  <td className="px-6 py-4 text-sm text-gray-600">{item.department_name || "Semua Departemen"}</td>
                  <td className="px-6 py-4 text-right font-mono text-sm">Rp {Number(item.amount || 0).toLocaleString("id-ID")}</td>
                  <td className="px-6 py-4 text-right font-mono text-sm font-bold text-blue-700">Rp {Number(item.realized_amount || 0).toLocaleString("id-ID")}</td>
                  <td className={`px-6 py-4 text-right font-mono text-sm font-bold ${variance >= 0 ? "text-emerald-600" : "text-red-600"}`}>Rp {variance.toLocaleString("id-ID")}</td>
                  <td className="px-6 py-4 text-center">
                    <button onClick={() => { setEditing(item); setFormData({ year: item.year, month: item.month, coa_id: item.coa_id, department_id: item.department_id || "", amount: item.amount, note: item.note || "" }); setIsModalOpen(true); }} className="p-1.5 text-indigo-600 hover:bg-indigo-50 rounded-lg mr-1"><Edit2 size={15} /></button>
                    <button onClick={() => handleDelete(item)} className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg"><Trash2 size={15} /></button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b flex justify-between items-center bg-gray-50">
              <h3 className="font-black text-lg">{editing ? "Edit Anggaran GL" : "Tambah Anggaran GL"}</h3>
              <button onClick={() => setIsModalOpen(false)}><X size={18} /></button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div><label className="text-xs font-bold uppercase text-gray-500">Tahun</label><input type="number" required value={formData.year} onChange={e => setFormData({ ...formData, year: Number(e.target.value) })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm" /></div>
                <div>
                  <label className="text-xs font-bold uppercase text-gray-500">Bulan (0 = Tahunan)</label>
                  <select value={formData.month} onChange={e => setFormData({ ...formData, month: Number(e.target.value) })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm">
                    <option value={0}>Tahunan (Jan - Des)</option>
                    {Array.from({ length: 12 }, (_, i) => i + 1).map(m => <option key={m} value={m}>Bulan {m}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="text-xs font-bold uppercase text-gray-500">Akun GL *</label>
                <select required value={formData.coa_id} onChange={e => setFormData({ ...formData, coa_id: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm">
                  <option value="">-- Pilih Akun COA --</option>
                  {accounts.map(a => <option key={a.id} value={a.id}>{a.code} - {a.name} ({a.type})</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold uppercase text-gray-500">Departemen (Opsional)</label>
                <select value={formData.department_id} onChange={e => setFormData({ ...formData, department_id: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm">
                  <option value="">Semua Departemen</option>
                  {departments.map(d => <option key={d.id} value={d.id}>{d.department_name}</option>)}
                </select>
              </div>
              <div><label className="text-xs font-bold uppercase text-gray-500">Nominal Anggaran (Rp) *</label><input type="number" required value={formData.amount} onChange={e => setFormData({ ...formData, amount: Number(e.target.value) })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm font-mono" /></div>
              <div><label className="text-xs font-bold uppercase text-gray-500">Catatan</label><input value={formData.note} onChange={e => setFormData({ ...formData, note: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm" /></div>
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
