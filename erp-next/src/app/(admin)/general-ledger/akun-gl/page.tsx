"use client";

import { useState, useEffect } from "react";
import { Plus, BookOpen, Edit2, Trash2, Search, X, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import api from "@/lib/api";
import StatCard from "@/components/ui/StatCard";
import FilterBar from "@/components/ui/FilterBar";
import StatusModal from "@/components/ui/StatusModal";
import { useStatusModal } from "@/hooks/useStatusModal";

type ChartAccount = {
  id: number;
  code: string;
  name: string;
  type: string;
  category_id: number | null;
  category_name?: string;
  parent_id: number | null;
  level: number;
  normal_balance: "Debit" | "Credit";
  report_group: string;
  is_header: number;
  opening_balance: number;
  current_balance?: number;
  is_active: number;
  description?: string;
};

export default function AkunGLPage() {
  const [data, setData] = useState<ChartAccount[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState<ChartAccount | null>(null);
  const [formData, setFormData] = useState<any>({
    code: "", name: "", type: "Asset", category_id: "", parent_id: "",
    level: 4, normal_balance: "Debit", report_group: "ASSET",
    is_header: 0, opening_balance: 0, is_active: 1, description: ""
  });

  const { isOpen, type, title, message, onConfirm, showSuccess, showError, showConfirm, closeModal, isLoading: isActionLoading, setIsLoading: setActionLoading } = useStatusModal();

  const fetchData = async () => {
    setLoading(true);
    try {
      const [accRes, catRes] = await Promise.all([
        api.express.get("/gl/accounts", { search, type: typeFilter }),
        api.express.get("/gl/categories")
      ]);
      setData(accRes.data.data || []);
      setCategories(catRes.data.data || []);
    } catch (e: any) {
      showError("Error", e.response?.data?.message || "Gagal memuat data Akun GL");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(fetchData, 300);
    return () => clearTimeout(t);
  }, [search, typeFilter]);

  const openCreate = () => {
    setEditing(null);
    setFormData({
      code: "", name: "", type: "Asset", category_id: categories[0]?.id || "",
      parent_id: "", level: 4, normal_balance: "Debit", report_group: "ASSET",
      is_header: 0, opening_balance: 0, is_active: 1, description: ""
    });
    setIsModalOpen(true);
  };

  const openEdit = (item: ChartAccount) => {
    setEditing(item);
    setFormData({
      ...item,
      category_id: item.category_id || "",
      parent_id: item.parent_id || "",
      opening_balance: item.opening_balance || 0
    });
    setIsModalOpen(true);
  };

  const handleTypeChange = (nextType: string) => {
    const normal = ["Liability", "Equity", "Revenue"].includes(nextType) ? "Credit" : "Debit";
    const groupMap: Record<string, string> = {
      Asset: "ASSET", Liability: "LIABILITY", Equity: "EQUITY",
      Revenue: "REVENUE", COGS: "COGS", Expense: "EXPENSE"
    };
    setFormData({ ...formData, type: nextType, normal_balance: normal, report_group: groupMap[nextType] || "EXPENSE" });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionLoading(true);
    try {
      const payload = {
        ...formData,
        category_id: formData.category_id || null,
        parent_id: formData.parent_id || null,
        opening_balance: Number(formData.opening_balance || 0),
        level: Number(formData.level || 4),
        is_header: formData.is_header ? 1 : 0,
        is_active: formData.is_active ? 1 : 0
      };
      if (editing) {
        await api.express.put(`/gl/accounts/${editing.id}`, payload);
        showSuccess("Berhasil", "Akun GL berhasil diperbarui.");
      } else {
        await api.express.post("/gl/accounts", payload);
        showSuccess("Berhasil", "Akun GL berhasil ditambahkan.");
      }
      setIsModalOpen(false);
      fetchData();
    } catch (err: any) {
      showError("Gagal", err.response?.data?.message || err.message);
    } finally {
      setActionLoading(false);
    }
  };

  const handleDelete = (item: ChartAccount) => {
    showConfirm("Hapus Akun GL?", `Hapus akun "${item.code} - ${item.name}"?`, async () => {
      setActionLoading(true);
      try {
        await api.express.delete(`/gl/accounts/${item.id}`);
        showSuccess("Berhasil", "Akun GL berhasil dihapus.");
        fetchData();
      } catch (err: any) {
        showError("Gagal", err.response?.data?.message || err.message);
      } finally {
        setActionLoading(false);
      }
    });
  };

  const typeBadge = (t: string) => {
    switch (t) {
      case "Asset": return "bg-emerald-50 text-emerald-700";
      case "Liability": return "bg-amber-50 text-amber-700";
      case "Equity": return "bg-purple-50 text-purple-700";
      case "Revenue": return "bg-blue-50 text-blue-700";
      case "COGS": return "bg-orange-50 text-orange-700";
      default: return "bg-rose-50 text-rose-700";
    }
  };

  const postingAccounts = data.filter(a => !a.is_header);

  return (
    <div className="p-6 min-h-[85vh] animate-in fade-in duration-500">
      <StatusModal isOpen={isOpen} type={type} title={title} message={message} onConfirm={onConfirm} onClose={closeModal} isLoading={isActionLoading} />

      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 mb-8">
        <div className="space-y-2">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-indigo-600 rounded-2xl shadow-lg shadow-indigo-200">
              <BookOpen className="text-white" size={28} />
            </div>
            <h1 className="text-4xl font-black tracking-tight text-gray-900">
              Akun <span className="text-indigo-600">GL (COA)</span>
            </h1>
          </div>
          <p className="text-gray-500 font-medium ml-1">Daftar Akun Perkiraan (Chart of Accounts) terhubung real-time ke Buku Besar & Laporan Keuangan.</p>
        </div>
        <div className="flex items-center gap-3">
          <Link href="/reports/keuangan" className="px-5 py-3.5 rounded-2xl border border-indigo-200 bg-indigo-50 text-indigo-700 font-bold text-sm hover:bg-indigo-100 transition-all flex items-center gap-2">
            <span>Buka Laporan Keuangan</span>
            <ArrowUpRight size={16} />
          </Link>
          <button onClick={openCreate} className="flex items-center gap-3 bg-gray-900 hover:bg-indigo-600 text-white px-7 py-3.5 rounded-2xl font-black text-sm transition-all shadow-xl active:scale-95">
            <Plus size={18} strokeWidth={3} />
            <span>Tambah Akun GL</span>
          </button>
        </div>
      </div>

      <div className="flex flex-nowrap overflow-x-auto gap-4 pb-4 mb-6 hide-scrollbar">
        <StatCard icon={<BookOpen size={20} />} iconBgColor="bg-indigo-50" iconColor="text-indigo-600" label="TOTAL AKUN COA" value={data.length} />
        <StatCard icon={<BookOpen size={20} />} iconBgColor="bg-emerald-50" iconColor="text-emerald-600" label="AKUN POSTING" value={postingAccounts.length} />
        <StatCard icon={<BookOpen size={20} />} iconBgColor="bg-blue-50" iconColor="text-blue-600" label="AKTIF" value={data.filter(d => d.is_active).length} />
      </div>

      <div className="mb-6 flex flex-wrap gap-3 items-center">
        <div className="flex-1 min-w-[260px]">
          <FilterBar searchPlaceholder="Cari kode atau nama akun COA..." searchValue={search} onSearchChange={setSearch} />
        </div>
        <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)} className="px-4 py-3 rounded-xl border border-gray-200 bg-white text-sm font-bold text-gray-700">
          <option value="all">Semua Tipe Akun</option>
          <option value="Asset">Asset</option>
          <option value="Liability">Liability</option>
          <option value="Equity">Equity</option>
          <option value="Revenue">Revenue</option>
          <option value="COGS">COGS (HPP)</option>
          <option value="Expense">Expense (Beban)</option>
        </select>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50/70">
              <tr>
                <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Kode</th>
                <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Nama Akun</th>
                <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Tipe / Grup</th>
                <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Saldo Normal</th>
                <th className="px-5 py-3.5 text-right text-[10px] font-black text-gray-400 uppercase tracking-widest">Saldo Berjalan</th>
                <th className="px-5 py-3.5 text-center text-[10px] font-black text-gray-400 uppercase tracking-widest">Status</th>
                <th className="px-5 py-3.5 text-center text-[10px] font-black text-gray-400 uppercase tracking-widest">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr><td colSpan={7} className="text-center py-12 text-gray-400 font-medium">Memuat data Akun GL...</td></tr>
              ) : data.length === 0 ? (
                <tr><td colSpan={7} className="text-center py-12 text-gray-400">Tidak ada akun ditemukan.</td></tr>
              ) : data.map((item) => (
                <tr key={item.id} className={`${item.is_header ? "bg-slate-50/80 font-bold" : "hover:bg-gray-50/80"} transition-colors`}>
                  <td className="px-5 py-3.5 text-sm font-mono font-bold text-indigo-700">{item.code}</td>
                  <td className="px-5 py-3.5 text-sm text-gray-900">
                    <span style={{ paddingLeft: `${Math.max(0, (item.level - 1) * 14)}px` }} className={item.is_header ? "font-black uppercase tracking-wide" : "font-semibold"}>
                      {item.name}
                    </span>
                    {item.category_name && <span className="ml-2 text-xs text-gray-400">({item.category_name})</span>}
                  </td>
                  <td className="px-5 py-3.5 text-sm">
                    <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${typeBadge(item.type)}`}>{item.type}</span>
                  </td>
                  <td className="px-5 py-3.5 text-xs font-bold text-gray-600">{item.normal_balance}</td>
                  <td className="px-5 py-3.5 text-right text-sm font-mono font-bold text-gray-900">
                    {item.is_header ? "-" : `Rp ${Number(item.current_balance || 0).toLocaleString("id-ID")}`}
                  </td>
                  <td className="px-5 py-3.5 text-center">
                    <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${item.is_active ? "bg-emerald-50 text-emerald-700" : "bg-gray-100 text-gray-500"}`}>
                      {item.is_active ? "Aktif" : "Nonaktif"}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-center">
                    <div className="flex items-center justify-center gap-1.5">
                      {!item.is_header && (
                        <Link href={`/general-ledger/transaksi-gl?tab=ledger&account_id=${item.id}`} className="px-2.5 py-1 text-xs font-bold bg-indigo-50 text-indigo-700 rounded-lg hover:bg-indigo-100">
                          Buku Besar
                        </Link>
                      )}
                      <button onClick={() => openEdit(item)} className="p-1.5 text-indigo-600 hover:bg-indigo-50 rounded-lg"><Edit2 size={15} /></button>
                      <button onClick={() => handleDelete(item)} className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg"><Trash2 size={15} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="bg-white rounded-3xl w-full max-w-2xl shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b flex items-center justify-between bg-gray-50">
              <h3 className="text-lg font-black text-gray-900">{editing ? "Edit Akun GL" : "Tambah Akun GL Baru"}</h3>
              <button onClick={() => setIsModalOpen(false)} className="p-1.5 rounded-lg hover:bg-gray-200"><X size={18} /></button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-gray-600 uppercase">Kode Akun *</label>
                  <input required value={formData.code} onChange={e => setFormData({ ...formData, code: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm font-mono" placeholder="e.g. 61500" />
                </div>
                <div>
                  <label className="text-xs font-bold text-gray-600 uppercase">Nama Akun *</label>
                  <input required value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm" placeholder="e.g. Beban Transportasi" />
                </div>
                <div>
                  <label className="text-xs font-bold text-gray-600 uppercase">Tipe Akun *</label>
                  <select value={formData.type} onChange={e => handleTypeChange(e.target.value)} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm font-bold">
                    <option value="Asset">Asset</option>
                    <option value="Liability">Liability</option>
                    <option value="Equity">Equity</option>
                    <option value="Revenue">Revenue</option>
                    <option value="COGS">COGS (HPP)</option>
                    <option value="Expense">Expense (Beban)</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-gray-600 uppercase">Grup Laporan</label>
                  <select value={formData.report_group} onChange={e => setFormData({ ...formData, report_group: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm">
                    <option value="ASSET">Neraca - Asset</option>
                    <option value="LIABILITY">Neraca - Liability</option>
                    <option value="EQUITY">Neraca - Equity</option>
                    <option value="REVENUE">Laba Rugi - Pendapatan Usaha</option>
                    <option value="COGS">Laba Rugi - Harga Pokok Penjualan</option>
                    <option value="EXPENSE">Laba Rugi - Beban Operasional</option>
                    <option value="OTHER_INCOME">Laba Rugi - Pendapatan Lain</option>
                    <option value="OTHER_EXPENSE">Laba Rugi - Beban Lain</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-gray-600 uppercase">Kategori GL</label>
                  <select value={formData.category_id} onChange={e => setFormData({ ...formData, category_id: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm">
                    <option value="">-- Pilih Kategori --</option>
                    {categories.map(c => <option key={c.id} value={c.id}>{c.code} - {c.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-gray-600 uppercase">Induk (Parent COA)</label>
                  <select value={formData.parent_id} onChange={e => setFormData({ ...formData, parent_id: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm">
                    <option value="">-- Tidak Ada Induk --</option>
                    {data.filter(a => a.is_header).map(a => <option key={a.id} value={a.id}>{a.code} - {a.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-gray-600 uppercase">Saldo Normal</label>
                  <select value={formData.normal_balance} onChange={e => setFormData({ ...formData, normal_balance: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm">
                    <option value="Debit">Debit</option>
                    <option value="Credit">Credit</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-gray-600 uppercase">Saldo Awal (Rp)</label>
                  <input type="number" step="0.01" value={formData.opening_balance} onChange={e => setFormData({ ...formData, opening_balance: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm font-mono" />
                </div>
                <div>
                  <label className="text-xs font-bold text-gray-600 uppercase">Level Hierarki</label>
                  <select value={formData.level} onChange={e => setFormData({ ...formData, level: Number(e.target.value) })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm">
                    <option value={1}>Level 1 (Header Utama)</option>
                    <option value={2}>Level 2 (Sub Header)</option>
                    <option value={3}>Level 3 (Kelompok)</option>
                    <option value={4}>Level 4 (Akun Posting)</option>
                  </select>
                </div>
                <div className="flex items-center gap-6 pt-5">
                  <label className="flex items-center gap-2 text-sm font-bold text-gray-700 cursor-pointer">
                    <input type="checkbox" checked={Boolean(formData.is_header)} onChange={e => setFormData({ ...formData, is_header: e.target.checked ? 1 : 0 })} />
                    Akun Header (Non-Posting)
                  </label>
                  <label className="flex items-center gap-2 text-sm font-bold text-gray-700 cursor-pointer">
                    <input type="checkbox" checked={Boolean(formData.is_active)} onChange={e => setFormData({ ...formData, is_active: e.target.checked ? 1 : 0 })} />
                    Aktif
                  </label>
                </div>
              </div>
              <div>
                <label className="text-xs font-bold text-gray-600 uppercase">Keterangan</label>
                <textarea rows={2} value={formData.description || ""} onChange={e => setFormData({ ...formData, description: e.target.value })} className="mt-1 w-full px-3.5 py-2 border rounded-xl text-sm" />
              </div>
              <div className="flex justify-end gap-3 pt-4 border-t">
                <button type="button" onClick={() => setIsModalOpen(false)} className="px-5 py-2.5 rounded-xl border font-bold text-sm">Batal</button>
                <button type="submit" className="px-6 py-2.5 rounded-xl bg-indigo-600 text-white font-bold text-sm hover:bg-indigo-700">Simpan Akun GL</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
