"use client";

import { useState, useEffect } from "react";
import { Plus, Tags, Edit2, Trash2, X } from "lucide-react";
import api from "@/lib/api";
import StatCard from "@/components/ui/StatCard";
import FilterBar from "@/components/ui/FilterBar";
import StatusModal from "@/components/ui/StatusModal";
import { useStatusModal } from "@/hooks/useStatusModal";

export default function GLKategoriPage() {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [formData, setFormData] = useState({ code: "", name: "", account_type: "Expense", report_group: "EXPENSE", description: "" });
  const { isOpen, type, title, message, onConfirm, showSuccess, showError, showConfirm, closeModal, isLoading, setIsLoading } = useStatusModal();

  const fetchData = async () => {
    setLoading(true);
    try {
      const res = await api.express.get("/gl/categories", { search });
      setData(res.data.data || []);
    } catch {
      setData([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(fetchData, 300);
    return () => clearTimeout(t);
  }, [search]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      if (editing) await api.express.put(`/gl/categories/${editing.id}`, formData);
      else await api.express.post("/gl/categories", formData);
      showSuccess("Berhasil", "Kategori GL berhasil disimpan.");
      setIsModalOpen(false);
      fetchData();
    } catch (err: any) {
      showError("Gagal", err.response?.data?.message || err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleDelete = (item: any) => {
    showConfirm("Hapus Kategori GL?", `Hapus "${item.code} - ${item.name}"?`, async () => {
      setIsLoading(true);
      try {
        await api.express.delete(`/gl/categories/${item.id}`);
        showSuccess("Berhasil", "Kategori GL berhasil dihapus.");
        fetchData();
      } catch (err: any) {
        showError("Gagal", err.response?.data?.message || err.message);
      } finally {
        setIsLoading(false);
      }
    });
  };

  return (
    <div className="p-6 min-h-[85vh]">
      <StatusModal isOpen={isOpen} type={type} title={title} message={message} onConfirm={onConfirm} onClose={closeModal} isLoading={isLoading} />
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 mb-8">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-indigo-600 rounded-2xl shadow-lg shadow-indigo-200"><Tags className="text-white" size={28} /></div>
          <div>
            <h1 className="text-3xl font-black text-gray-900">GL <span className="text-indigo-600">Kategori</span></h1>
            <p className="text-gray-500 text-sm">Pengelompokan klasifikasi akun Neraca & Laba Rugi.</p>
          </div>
        </div>
        <button onClick={() => { setEditing(null); setFormData({ code: "", name: "", account_type: "Expense", report_group: "EXPENSE", description: "" }); setIsModalOpen(true); }}
          className="flex items-center gap-2 bg-gray-900 hover:bg-indigo-600 text-white px-6 py-3.5 rounded-2xl font-black text-sm shadow-lg">
          <Plus size={18} /> Tambah Kategori
        </button>
      </div>

      <div className="flex gap-4 mb-6">
        <StatCard icon={<Tags size={20} />} iconBgColor="bg-indigo-50" iconColor="text-indigo-600" label="TOTAL KATEGORI" value={data.length} />
      </div>

      <div className="mb-6"><FilterBar searchPlaceholder="Cari kode atau nama kategori GL..." searchValue={search} onSearchChange={setSearch} /></div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Kode</th>
              <th className="px-6 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Nama Kategori</th>
              <th className="px-6 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Tipe Akun</th>
              <th className="px-6 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Grup Laporan</th>
              <th className="px-6 py-3.5 text-center text-[10px] font-black text-gray-400 uppercase tracking-widest">Jml Akun</th>
              <th className="px-6 py-3.5 text-center text-[10px] font-black text-gray-400 uppercase tracking-widest">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? (
              <tr><td colSpan={6} className="text-center py-10 text-gray-400">Memuat data...</td></tr>
            ) : data.map(item => (
              <tr key={item.id} className="hover:bg-gray-50">
                <td className="px-6 py-4 text-sm font-mono font-bold text-indigo-600">{item.code}</td>
                <td className="px-6 py-4 font-bold text-gray-900">{item.name}<p className="text-xs font-normal text-gray-400">{item.description || ""}</p></td>
                <td className="px-6 py-4 text-sm font-semibold">{item.account_type}</td>
                <td className="px-6 py-4 text-xs font-mono text-gray-600">{item.report_group}</td>
                <td className="px-6 py-4 text-center"><span className="px-2.5 py-1 bg-indigo-50 text-indigo-700 rounded-full text-xs font-bold">{item.account_count || 0}</span></td>
                <td className="px-6 py-4 text-center">
                  <button onClick={() => { setEditing(item); setFormData(item); setIsModalOpen(true); }} className="p-1.5 text-indigo-600 hover:bg-indigo-50 rounded-lg mr-1"><Edit2 size={15} /></button>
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
              <h3 className="font-black text-lg">{editing ? "Edit GL Kategori" : "Tambah GL Kategori"}</h3>
              <button onClick={() => setIsModalOpen(false)}><X size={18} /></button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold uppercase text-gray-500">Kode *</label>
                  <input required value={formData.code} onChange={e => setFormData({ ...formData, code: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm" placeholder="CAT-63" />
                </div>
                <div>
                  <label className="text-xs font-bold uppercase text-gray-500">Nama Kategori *</label>
                  <input required value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm" />
                </div>
                <div>
                  <label className="text-xs font-bold uppercase text-gray-500">Tipe Akun</label>
                  <select value={formData.account_type} onChange={e => setFormData({ ...formData, account_type: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm">
                    <option value="Asset">Asset</option>
                    <option value="Liability">Liability</option>
                    <option value="Equity">Equity</option>
                    <option value="Revenue">Revenue</option>
                    <option value="COGS">COGS</option>
                    <option value="Expense">Expense</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold uppercase text-gray-500">Grup Laporan</label>
                  <select value={formData.report_group} onChange={e => setFormData({ ...formData, report_group: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm">
                    <option value="ASSET">ASSET</option>
                    <option value="LIABILITY">LIABILITY</option>
                    <option value="EQUITY">EQUITY</option>
                    <option value="REVENUE">REVENUE</option>
                    <option value="COGS">COGS</option>
                    <option value="EXPENSE">EXPENSE</option>
                    <option value="OTHER_INCOME">OTHER_INCOME</option>
                    <option value="OTHER_EXPENSE">OTHER_EXPENSE</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="text-xs font-bold uppercase text-gray-500">Keterangan</label>
                <textarea rows={2} value={formData.description || ""} onChange={e => setFormData({ ...formData, description: e.target.value })} className="mt-1 w-full px-3.5 py-2 border rounded-xl text-sm" />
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
