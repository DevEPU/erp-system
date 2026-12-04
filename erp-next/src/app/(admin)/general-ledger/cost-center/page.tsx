"use client";

import { useState, useEffect } from "react";
import { Plus, Layers, Edit2, Trash2, X } from "lucide-react";
import api from "@/lib/api";
import StatCard from "@/components/ui/StatCard";
import FilterBar from "@/components/ui/FilterBar";
import StatusModal from "@/components/ui/StatusModal";
import { useStatusModal } from "@/hooks/useStatusModal";

export default function CostCenterPage() {
  const [data, setData] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [formData, setFormData] = useState({ code: "", name: "", department_id: "", manager_name: "", budget_limit: 0, status: "Active", description: "" });
  const { isOpen, type, title, message, onConfirm, showSuccess, showError, showConfirm, closeModal, isLoading, setIsLoading } = useStatusModal();

  const fetchData = async () => {
    setLoading(true);
    try {
      const [ccRes, deptRes] = await Promise.all([api.express.get("/gl/cost-centers", { search }), api.express.get("/departments")]);
      setData(ccRes.data.data || []);
      setDepartments(deptRes.data.data || []);
    } catch { setData([]); }
    finally { setLoading(false); }
  };

  useEffect(() => { const t = setTimeout(fetchData, 300); return () => clearTimeout(t); }, [search]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      const payload = { ...formData, department_id: formData.department_id || null, budget_limit: Number(formData.budget_limit || 0) };
      if (editing) await api.express.put(`/gl/cost-centers/${editing.id}`, payload);
      else await api.express.post("/gl/cost-centers", payload);
      showSuccess("Berhasil", "Cost Center berhasil disimpan.");
      setIsModalOpen(false); fetchData();
    } catch (err: any) { showError("Gagal", err.response?.data?.message || err.message); }
    finally { setIsLoading(false); }
  };

  const handleDelete = (item: any) => {
    showConfirm("Hapus Cost Center?", `Hapus "${item.code} - ${item.name}"?`, async () => {
      setIsLoading(true);
      try { await api.express.delete(`/gl/cost-centers/${item.id}`); showSuccess("Berhasil", "Dihapus."); fetchData(); }
      catch (err: any) { showError("Gagal", err.message); }
      finally { setIsLoading(false); }
    });
  };

  return (
    <div className="p-6 min-h-[85vh]">
      <StatusModal isOpen={isOpen} type={type} title={title} message={message} onConfirm={onConfirm} onClose={closeModal} isLoading={isLoading} />
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 mb-8">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-indigo-600 rounded-2xl shadow-lg shadow-indigo-200"><Layers className="text-white" size={28} /></div>
          <div>
            <h1 className="text-3xl font-black text-gray-900">Cost <span className="text-indigo-600">Center</span></h1>
            <p className="text-gray-500 text-sm">Pusat biaya departemen/lini untuk alokasi beban pada jurnal GL.</p>
          </div>
        </div>
        <button onClick={() => { setEditing(null); setFormData({ code: "", name: "", department_id: "", manager_name: "", budget_limit: 0, status: "Active", description: "" }); setIsModalOpen(true); }}
          className="flex items-center gap-2 bg-gray-900 hover:bg-indigo-600 text-white px-6 py-3.5 rounded-2xl font-black text-sm shadow-lg">
          <Plus size={18} /> Tambah Cost Center
        </button>
      </div>

      <div className="flex gap-4 mb-6">
        <StatCard icon={<Layers size={20} />} iconBgColor="bg-indigo-50" iconColor="text-indigo-600" label="TOTAL COST CENTER" value={data.length} />
        <StatCard icon={<Layers size={20} />} iconBgColor="bg-emerald-50" iconColor="text-emerald-600" label="AKTIF" value={data.filter(d => d.status === "Active").length} />
      </div>
      <div className="mb-6"><FilterBar searchPlaceholder="Cari kode atau nama cost center..." searchValue={search} onSearchChange={setSearch} /></div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Kode</th>
              <th className="px-6 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Nama Cost Center</th>
              <th className="px-6 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Departemen</th>
              <th className="px-6 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Penanggung Jawab</th>
              <th className="px-6 py-3.5 text-right text-[10px] font-black text-gray-400 uppercase tracking-widest">Limit Anggaran</th>
              <th className="px-6 py-3.5 text-center text-[10px] font-black text-gray-400 uppercase tracking-widest">Status</th>
              <th className="px-6 py-3.5 text-center text-[10px] font-black text-gray-400 uppercase tracking-widest">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? <tr><td colSpan={7} className="text-center py-10 text-gray-400">Memuat data...</td></tr> : data.map(item => (
              <tr key={item.id} className="hover:bg-gray-50">
                <td className="px-6 py-4 text-sm font-mono font-bold text-indigo-600">{item.code}</td>
                <td className="px-6 py-4 font-bold text-gray-900">{item.name}</td>
                <td className="px-6 py-4 text-sm text-gray-600">{item.department_name || "-"}</td>
                <td className="px-6 py-4 text-sm text-gray-600">{item.manager_name || "-"}</td>
                <td className="px-6 py-4 text-right text-sm font-mono">Rp {Number(item.budget_limit || 0).toLocaleString("id-ID")}</td>
                <td className="px-6 py-4 text-center"><span className={`px-2.5 py-1 rounded-full text-xs font-bold ${item.status === "Active" ? "bg-emerald-50 text-emerald-700" : "bg-gray-100 text-gray-500"}`}>{item.status}</span></td>
                <td className="px-6 py-4 text-center">
                  <button onClick={() => { setEditing(item); setFormData({ ...item, department_id: item.department_id || "" }); setIsModalOpen(true); }} className="p-1.5 text-indigo-600 hover:bg-indigo-50 rounded-lg mr-1"><Edit2 size={15} /></button>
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
              <h3 className="font-black text-lg">{editing ? "Edit Cost Center" : "Tambah Cost Center"}</h3>
              <button onClick={() => setIsModalOpen(false)}><X size={18} /></button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div><label className="text-xs font-bold uppercase text-gray-500">Kode *</label><input required value={formData.code} onChange={e => setFormData({ ...formData, code: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm" placeholder="CC-PROD" /></div>
                <div><label className="text-xs font-bold uppercase text-gray-500">Nama *</label><input required value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm" /></div>
                <div>
                  <label className="text-xs font-bold uppercase text-gray-500">Departemen</label>
                  <select value={formData.department_id} onChange={e => setFormData({ ...formData, department_id: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm">
                    <option value="">-- Pilih Departemen --</option>
                    {departments.map(d => <option key={d.id} value={d.id}>{d.department_name}</option>)}
                  </select>
                </div>
                <div><label className="text-xs font-bold uppercase text-gray-500">PIC / Manager</label><input value={formData.manager_name || ""} onChange={e => setFormData({ ...formData, manager_name: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm" /></div>
                <div><label className="text-xs font-bold uppercase text-gray-500">Limit Anggaran (Rp)</label><input type="number" value={formData.budget_limit} onChange={e => setFormData({ ...formData, budget_limit: Number(e.target.value) })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm" /></div>
                <div>
                  <label className="text-xs font-bold uppercase text-gray-500">Status</label>
                  <select value={formData.status} onChange={e => setFormData({ ...formData, status: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm">
                    <option value="Active">Active</option><option value="Inactive">Inactive</option>
                  </select>
                </div>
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
