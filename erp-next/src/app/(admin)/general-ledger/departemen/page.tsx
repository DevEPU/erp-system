"use client";

import { useState, useEffect } from "react";
import { Plus, Building, Edit2, Trash2, X } from "lucide-react";
import api from "@/lib/api";
import StatCard from "@/components/ui/StatCard";
import FilterBar from "@/components/ui/FilterBar";
import StatusModal from "@/components/ui/StatusModal";
import { useStatusModal } from "@/hooks/useStatusModal";

export default function DepartemenPage() {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [formData, setFormData] = useState({ department_code: "", department_name: "" });
  const { isOpen, type, title, message, onConfirm, showSuccess, showError, showConfirm, closeModal, isLoading, setIsLoading } = useStatusModal();

  const fetchData = async () => {
    setLoading(true);
    try {
      const res = await api.express.get("/departments");
      setData(res.data.data || []);
    } catch {
      setData([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      if (editing) await api.express.put(`/departments/${editing.id}`, formData);
      else await api.express.post("/departments", formData);
      showSuccess("Berhasil", "Data departemen berhasil disimpan.");
      setIsModalOpen(false);
      fetchData();
    } catch (err: any) {
      showError("Gagal", err.response?.data?.message || err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleDelete = (item: any) => {
    showConfirm("Hapus Departemen?", `Hapus departemen "${item.department_name}"?`, async () => {
      setIsLoading(true);
      try {
        await api.express.delete(`/departments/${item.id}`);
        showSuccess("Berhasil", "Departemen berhasil dihapus.");
        fetchData();
      } catch (err: any) {
        showError("Gagal", err.response?.data?.message || err.message);
      } finally {
        setIsLoading(false);
      }
    });
  };

  const filtered = data.filter(d =>
    (d.department_code || "").toLowerCase().includes(search.toLowerCase()) ||
    (d.department_name || "").toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="p-6 min-h-[85vh]">
      <StatusModal isOpen={isOpen} type={type} title={title} message={message} onConfirm={onConfirm} onClose={closeModal} isLoading={isLoading} />
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 mb-8">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-indigo-600 rounded-2xl shadow-lg shadow-indigo-200"><Building className="text-white" size={28} /></div>
          <div>
            <h1 className="text-3xl font-black text-gray-900">Data <span className="text-indigo-600">Departemen</span></h1>
            <p className="text-gray-500 text-sm">Departemen perusahaan untuk alokasi jurnal biaya & anggaran.</p>
          </div>
        </div>
        <button onClick={() => { setEditing(null); setFormData({ department_code: "", department_name: "" }); setIsModalOpen(true); }}
          className="flex items-center gap-2 bg-gray-900 hover:bg-indigo-600 text-white px-6 py-3.5 rounded-2xl font-black text-sm shadow-lg">
          <Plus size={18} /> Tambah Departemen
        </button>
      </div>

      <div className="flex gap-4 mb-6">
        <StatCard icon={<Building size={20} />} iconBgColor="bg-indigo-50" iconColor="text-indigo-600" label="TOTAL DEPARTEMEN" value={data.length} />
      </div>
      <div className="mb-6"><FilterBar searchPlaceholder="Cari kode atau nama departemen..." searchValue={search} onSearchChange={setSearch} /></div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">No</th>
              <th className="px-6 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Kode Dept</th>
              <th className="px-6 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Nama Departemen</th>
              <th className="px-6 py-3.5 text-center text-[10px] font-black text-gray-400 uppercase tracking-widest">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? (
              <tr><td colSpan={4} className="text-center py-10 text-gray-400">Memuat data...</td></tr>
            ) : filtered.map((item, idx) => (
              <tr key={item.id} className="hover:bg-gray-50">
                <td className="px-6 py-4 text-sm text-gray-400 font-mono">{idx + 1}</td>
                <td className="px-6 py-4 text-sm font-mono font-bold text-indigo-600">{item.department_code}</td>
                <td className="px-6 py-4 font-bold text-gray-900">{item.department_name}</td>
                <td className="px-6 py-4 text-center">
                  <button onClick={() => { setEditing(item); setFormData({ department_code: item.department_code, department_name: item.department_name }); setIsModalOpen(true); }} className="p-1.5 text-indigo-600 hover:bg-indigo-50 rounded-lg mr-1"><Edit2 size={15} /></button>
                  <button onClick={() => handleDelete(item)} className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg"><Trash2 size={15} /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-3xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b flex justify-between items-center bg-gray-50">
              <h3 className="font-black text-lg">{editing ? "Edit Departemen" : "Tambah Departemen"}</h3>
              <button onClick={() => setIsModalOpen(false)}><X size={18} /></button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div>
                <label className="text-xs font-bold uppercase text-gray-500">Kode Departemen *</label>
                <input required value={formData.department_code} onChange={e => setFormData({ ...formData, department_code: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm" placeholder="FIN" />
              </div>
              <div>
                <label className="text-xs font-bold uppercase text-gray-500">Nama Departemen *</label>
                <input required value={formData.department_name} onChange={e => setFormData({ ...formData, department_name: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm" placeholder="Finance & Accounting" />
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
