"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  Factory,
  Plus,
  Search,
  ArrowLeft,
  Cog,
  Activity,
  DollarSign,
  Layers,
  Edit,
  Trash2,
  Users,
  X,
  Check,
  AlertTriangle
} from "lucide-react";
import api from "@/lib/api";

interface MachineSummary {
  id: number;
  code: string;
  name: string;
  type: string;
  line: string;
  capacity: string;
  status: string;
  standard_mp?: number;
}

interface WorkCenter {
  id: number;
  code: string;
  name: string;
  description?: string;
  labor_rate: number;
  overhead_rate: number;
  is_active: number;
  machine_count: number;
  running_count: number;
  idle_count: number;
  maintenance_count: number;
  total_std_mp: number;
  categories: string[];
  machines: MachineSummary[];
  bom_count: number;
  bom_avg_labor_cost: number;
  bom_avg_overhead_cost: number;
}

export default function WorkCenterPage() {
  const router = useRouter();
  const [workCenters, setWorkCenters] = useState<WorkCenter[]>([]);
  const [unassignedMachines, setUnassignedMachines] = useState<MachineSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [form, setForm] = useState({
    code: "",
    name: "",
    description: "",
    labor_rate: "0",
    overhead_rate: "0"
  });

  // View machines modal state
  const [viewingWc, setViewingWc] = useState<WorkCenter | null>(null);

  const fetchWorkCenters = async () => {
    setLoading(true);
    try {
      const res = await api.express.get("/manufacturing/production-lines");
      if (res && res.data && res.data.success) {
        setWorkCenters(res.data.data || []);
        setUnassignedMachines(res.data.unassigned_machines || []);
      }
    } catch (err) {
      console.error("Error fetching work centers:", err);
      setWorkCenters([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWorkCenters();
  }, []);

  const openAddModal = () => {
    setEditId(null);
    setForm({ code: "", name: "", description: "", labor_rate: "0", overhead_rate: "0" });
    setIsModalOpen(true);
  };

  const openEditModal = (wc: WorkCenter) => {
    setEditId(wc.id);
    setForm({
      code: wc.code,
      name: wc.name,
      description: wc.description || "",
      labor_rate: String(wc.labor_rate || 0),
      overhead_rate: String(wc.overhead_rate || 0)
    });
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      alert("Nama Work Center wajib diisi.");
      return;
    }

    const payload = {
      code: form.code.trim().toUpperCase() || undefined,
      name: form.name.trim(),
      description: form.description.trim() || null,
      labor_rate: Number(form.labor_rate || 0),
      overhead_rate: Number(form.overhead_rate || 0)
    };

    try {
      const res = editId
        ? await api.express.put(`/manufacturing/production-lines/${editId}`, payload)
        : await api.express.post("/manufacturing/production-lines", payload);
      if (res && res.data && res.data.success) {
        alert(editId ? "Work Center berhasil diperbarui!" : "Work Center baru berhasil ditambahkan!");
        setIsModalOpen(false);
        fetchWorkCenters();
      } else {
        alert(res?.data?.message || "Gagal menyimpan Work Center.");
      }
    } catch (err: any) {
      alert(err.response?.data?.message || err.message || "Gagal menyimpan Work Center.");
    }
  };

  const handleDelete = async (wc: WorkCenter) => {
    if (!confirm(`Hapus Work Center "${wc.name}"?`)) return;
    try {
      const res = await api.express.delete(`/manufacturing/production-lines/${wc.id}`);
      if (res && res.data && res.data.success) {
        alert("Work Center berhasil dihapus.");
        fetchWorkCenters();
      } else {
        alert(res?.data?.message || "Gagal menghapus Work Center.");
      }
    } catch (err: any) {
      alert(err.response?.data?.message || err.message || "Gagal menghapus Work Center.");
    }
  };

  const filtered = workCenters.filter(wc => {
    const q = search.toLowerCase();
    return (
      !q ||
      (wc.code || "").toLowerCase().includes(q) ||
      (wc.name || "").toLowerCase().includes(q) ||
      (wc.description && wc.description.toLowerCase().includes(q)) ||
      (wc.categories || []).some(c => c.toLowerCase().includes(q))
    );
  });

  const totalWc = workCenters.length;
  const totalMachines = workCenters.reduce((s, w) => s + (w.machine_count || 0), 0);
  const totalRunning = workCenters.reduce((s, w) => s + (w.running_count || 0), 0);
  const avgLaborRate = totalWc > 0
    ? Math.round(workCenters.reduce((s, w) => s + Number(w.labor_rate || 0), 0) / totalWc)
    : 0;
  const avgOverheadRate = totalWc > 0
    ? Math.round(workCenters.reduce((s, w) => s + Number(w.overhead_rate || 0), 0) / totalWc)
    : 0;

  return (
    <div className="min-h-screen bg-[#f8fafc] p-6 md:p-8 space-y-8 animate-in fade-in duration-500">
      <button
        onClick={() => router.push("/manufacturing")}
        className="flex items-center gap-2 text-xs font-black text-emerald-600 hover:text-emerald-800 transition-colors uppercase tracking-widest"
      >
        <ArrowLeft size={14} /> Back to Manufacturing
      </button>

      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
        <div className="space-y-2">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-gradient-to-br from-emerald-500 to-teal-700 rounded-2xl shadow-lg shadow-emerald-200">
              <Factory className="text-white" size={26} />
            </div>
            <div>
              <h1 className="text-3xl font-black tracking-tight text-gray-900">
                Work <span className="text-emerald-600">Center</span>
              </h1>
              <p className="text-gray-500 text-sm font-semibold mt-0.5">
                Pengelompokan lini/stasiun produksi, daftar mesin, kapasitas, tarif tenaga kerja (labor rate), dan overhead.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => router.push("/manufacturing/daftar-mesin")}
            className="flex items-center gap-2 bg-white hover:bg-gray-50 text-gray-700 px-5 py-3.5 rounded-2xl font-bold text-xs uppercase tracking-wider border border-gray-200 transition-all shadow-sm"
          >
            <Cog size={16} /> Daftar Mesin
          </button>
          <button
            onClick={openAddModal}
            className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-6 py-3.5 rounded-2xl font-black text-xs uppercase tracking-widest transition-all shadow-xl shadow-emerald-100 active:scale-95"
          >
            <Plus size={16} strokeWidth={3} /> Tambah Work Center
          </button>
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="bg-white p-6 rounded-3xl border border-gray-100 shadow-sm space-y-3">
          <div className="flex justify-between items-center">
            <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Total Work Center</span>
            <div className="p-2.5 bg-emerald-50 rounded-xl text-emerald-600"><Factory size={18} /></div>
          </div>
          <div>
            <h3 className="text-3xl font-black text-gray-950">{totalWc}</h3>
            <p className="text-xs text-gray-500 font-medium mt-1">Lini produksi aktif terdaftar</p>
          </div>
        </div>

        <div className="bg-white p-6 rounded-3xl border border-gray-100 shadow-sm space-y-3">
          <div className="flex justify-between items-center">
            <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Mesin Terkelompok</span>
            <div className="p-2.5 bg-blue-50 rounded-xl text-blue-600"><Cog size={18} /></div>
          </div>
          <div>
            <h3 className="text-3xl font-black text-gray-950">{totalMachines} Unit</h3>
            <p className="text-xs text-blue-600 font-bold mt-1">{totalRunning} unit sedang Running</p>
          </div>
        </div>

        <div className="bg-white p-6 rounded-3xl border border-gray-100 shadow-sm space-y-3">
          <div className="flex justify-between items-center">
            <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Rata-rata Labor Rate</span>
            <div className="p-2.5 bg-indigo-50 rounded-xl text-indigo-600"><Users size={18} /></div>
          </div>
          <div>
            <h3 className="text-2xl font-black text-gray-950">Rp {avgLaborRate.toLocaleString("id-ID")}</h3>
            <p className="text-xs text-gray-500 font-medium mt-1">Per jam operasional</p>
          </div>
        </div>

        <div className="bg-white p-6 rounded-3xl border border-gray-100 shadow-sm space-y-3">
          <div className="flex justify-between items-center">
            <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Rata-rata Overhead</span>
            <div className="p-2.5 bg-amber-50 rounded-xl text-amber-600"><DollarSign size={18} /></div>
          </div>
          <div>
            <h3 className="text-2xl font-black text-gray-950">Rp {avgOverheadRate.toLocaleString("id-ID")}</h3>
            <p className="text-xs text-gray-500 font-medium mt-1">Per jam operasional</p>
          </div>
        </div>
      </div>

      {/* Warning if some machines aren't mapped to any line */}
      {unassignedMachines.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3">
          <AlertTriangle className="text-amber-600 shrink-0 mt-0.5" size={18} />
          <div className="text-xs text-amber-900">
            <p className="font-black">
              {unassignedMachines.length} unit mesin belum cocok dengan nama Work Center manapun.
            </p>
            <p className="font-medium mt-0.5">
              Contoh: {unassignedMachines.slice(0, 5).map(m => `${m.code} (${m.line || "Kosong"})`).join(", ")}. Pastikan kolom <strong>Line Produksi</strong> pada Daftar Mesin sesuai dengan nama Work Center.
            </p>
          </div>
        </div>
      )}

      {/* Search Bar */}
      <div className="bg-white p-4 rounded-3xl border border-gray-100 shadow-sm flex flex-col md:flex-row justify-between items-center gap-4">
        <div className="relative w-full md:max-w-md">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
          <input
            type="text"
            placeholder="Cari kode, nama work center, kategori..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-12 pr-4 py-3 bg-gray-50 border-none rounded-2xl text-xs font-semibold focus:ring-2 focus:ring-emerald-500/20 focus:bg-white outline-none transition-all"
          />
        </div>
        <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">
          Menampilkan {filtered.length} Work Center
        </span>
      </div>

      {/* Cards / Table */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {loading ? (
          Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="bg-white rounded-3xl border border-gray-100 p-6 h-52 animate-pulse" />
          ))
        ) : filtered.length === 0 ? (
          <div className="col-span-full bg-white rounded-3xl border border-gray-100 p-16 text-center text-sm font-bold text-gray-400 uppercase tracking-widest">
            Belum ada Work Center yang cocok
          </div>
        ) : filtered.map((wc) => (
          <div key={wc.id} className="bg-white rounded-3xl border border-gray-100 shadow-sm p-6 space-y-5 hover:shadow-md transition-all">
            <div className="flex justify-between items-start gap-4">
              <div>
                <span className="px-2.5 py-0.5 bg-emerald-50 text-emerald-700 text-[10px] font-black rounded-md uppercase tracking-wider font-mono">
                  {wc.code}
                </span>
                <h3 className="text-xl font-black text-gray-900 mt-1.5">{wc.name}</h3>
                <p className="text-xs text-gray-500 font-medium mt-0.5">{wc.description || "Tidak ada deskripsi"}</p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => openEditModal(wc)}
                  className="p-2 bg-blue-50 hover:bg-blue-600 text-blue-600 hover:text-white rounded-xl transition-all"
                  title="Edit Work Center & Tarif"
                >
                  <Edit size={15} />
                </button>
                <button
                  onClick={() => handleDelete(wc)}
                  className="p-2 bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white rounded-xl transition-all"
                  title="Hapus Work Center"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>

            {/* Categories */}
            <div className="flex flex-wrap gap-1.5">
              {(wc.categories || []).length > 0 ? (wc.categories || []).map(cat => (
                <span key={cat} className="px-2.5 py-1 bg-slate-100 text-slate-700 rounded-full text-[10px] font-black uppercase tracking-wider flex items-center gap-1">
                  <Layers size={11} /> {cat}
                </span>
              )) : (
                <span className="text-[11px] text-gray-400 italic">Belum ada kategori mesin terhubung</span>
              )}
            </div>

            {/* Machine Status & Rates */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              <div className="bg-gray-50 p-3 rounded-2xl">
                <span className="text-[9px] font-black text-gray-400 uppercase tracking-widest block">Total Mesin</span>
                <p className="text-lg font-black text-gray-900 mt-0.5">{wc.machine_count || 0}</p>
                <span className="text-[10px] text-emerald-600 font-bold">{wc.running_count || 0} Run</span>
                <span className="text-[10px] text-gray-400 font-bold"> · {wc.idle_count || 0} Idle</span>
              </div>

              <div className="bg-gray-50 p-3 rounded-2xl">
                <span className="text-[9px] font-black text-gray-400 uppercase tracking-widest block">Total Std. MP</span>
                <p className="text-lg font-black text-gray-900 mt-0.5">{wc.total_std_mp || 0} MP</p>
                <span className="text-[10px] text-gray-500 font-medium">Akumulasi mesin</span>
              </div>

              <div className="bg-indigo-50/60 p-3 rounded-2xl border border-indigo-100">
                <span className="text-[9px] font-black text-indigo-600 uppercase tracking-widest block">Labor Rate</span>
                <p className="text-sm font-black text-indigo-900 mt-1">Rp {Number(wc.labor_rate || 0).toLocaleString("id-ID")}</p>
                <span className="text-[10px] text-indigo-500 font-semibold">/ jam</span>
              </div>

              <div className="bg-amber-50/60 p-3 rounded-2xl border border-amber-100">
                <span className="text-[9px] font-black text-amber-600 uppercase tracking-widest block">Overhead Rate</span>
                <p className="text-sm font-black text-amber-900 mt-1">Rp {Number(wc.overhead_rate || 0).toLocaleString("id-ID")}</p>
                <span className="text-[10px] text-amber-600 font-semibold">/ jam</span>
              </div>
            </div>

            {/* Footer */}
            <div className="border-t border-gray-100 pt-4 flex justify-between items-center text-xs">
              <div className="text-gray-500 font-semibold">
                Ref. BOM: <span className="font-black text-gray-800">{wc.bom_count || 0}</span> formula
                {(wc.bom_count || 0) > 0 && (
                  <span className="text-[11px] text-gray-400 ml-1.5">
                    (Avg Labor Rp {Number(wc.bom_avg_labor_cost || 0).toLocaleString("id-ID")} · OH Rp {Number(wc.bom_avg_overhead_cost || 0).toLocaleString("id-ID")})
                  </span>
                )}
              </div>
              <button
                onClick={() => setViewingWc(wc)}
                className="px-3.5 py-2 bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white rounded-xl text-[10px] font-black uppercase tracking-wider transition-all flex items-center gap-1"
              >
                <Activity size={12} /> Lihat Mesin ({wc.machine_count || 0})
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Add / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-[2.5rem] w-full max-w-lg border border-gray-100 shadow-2xl p-8 space-y-6 animate-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center border-b border-gray-100 pb-4">
              <div>
                <h3 className="text-xl font-black text-gray-900">{editId ? "Edit Work Center" : "Tambah Work Center"}</h3>
                <p className="text-xs text-gray-400 font-bold mt-0.5">Kelola lini produksi, tarif tenaga kerja, dan overhead</p>
              </div>
              <button onClick={() => setIsModalOpen(false)} className="text-gray-400 hover:text-gray-600 font-bold"><X size={20} /></button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Kode Work Center</label>
                  <input
                    type="text"
                    placeholder="Otomatis jika kosong"
                    value={form.code}
                    onChange={(e) => setForm(prev => ({ ...prev, code: e.target.value }))}
                    className="w-full px-4 py-3 bg-gray-50 border border-gray-100 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Nama Work Center *</label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: Line Injection 1"
                    value={form.name}
                    onChange={(e) => setForm(prev => ({ ...prev, name: e.target.value }))}
                    className="w-full px-4 py-3 bg-gray-50 border border-gray-100 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Deskripsi / Keterangan</label>
                <textarea
                  placeholder="Deskripsi fungsi atau area lini produksi..."
                  value={form.description}
                  onChange={(e) => setForm(prev => ({ ...prev, description: e.target.value }))}
                  className="w-full px-4 py-3 bg-gray-50 border border-gray-100 rounded-xl text-xs font-semibold outline-none h-20 resize-none focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-indigo-600 uppercase tracking-widest">Labor Rate (Rp / Jam)</label>
                  <input
                    type="number"
                    min="0"
                    step="100"
                    value={form.labor_rate}
                    onChange={(e) => setForm(prev => ({ ...prev, labor_rate: e.target.value }))}
                    className="w-full px-4 py-3 bg-indigo-50/50 border border-indigo-100 rounded-xl text-xs font-black text-indigo-900 outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-amber-600 uppercase tracking-widest">Overhead Rate (Rp / Jam)</label>
                  <input
                    type="number"
                    min="0"
                    step="100"
                    value={form.overhead_rate}
                    onChange={(e) => setForm(prev => ({ ...prev, overhead_rate: e.target.value }))}
                    className="w-full px-4 py-3 bg-amber-50/50 border border-amber-100 rounded-xl text-xs font-black text-amber-900 outline-none focus:ring-2 focus:ring-amber-500/20"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-6 py-3 bg-gray-50 hover:bg-gray-100 text-gray-500 rounded-xl text-xs font-bold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-8 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-lg shadow-emerald-100 flex items-center gap-1.5"
                >
                  <Check size={14} strokeWidth={3} /> Simpan Work Center
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Connected Machines Modal */}
      {viewingWc && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-[2.5rem] w-full max-w-3xl border border-gray-100 shadow-2xl p-8 space-y-6 max-h-[85vh] overflow-y-auto animate-in zoom-in-95 duration-200">
            <div className="flex justify-between items-start border-b border-gray-100 pb-4">
              <div>
                <span className="text-[10px] font-black text-emerald-600 uppercase tracking-widest">{viewingWc.code}</span>
                <h3 className="text-2xl font-black text-gray-900 mt-1">Mesin pada {viewingWc.name}</h3>
              </div>
              <button onClick={() => setViewingWc(null)} className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 rounded-xl text-xs font-black text-gray-600">
                Tutup [X]
              </button>
            </div>

            <div className="overflow-x-auto border border-gray-100 rounded-2xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 text-[10px] font-black text-gray-400 uppercase tracking-wider border-b border-gray-100">
                  <tr>
                    <th className="px-4 py-3">Kode</th>
                    <th className="px-4 py-3">Nama Mesin</th>
                    <th className="px-4 py-3">Kategori</th>
                    <th className="px-4 py-3 text-center">Std. MP</th>
                    <th className="px-4 py-3">Kapasitas</th>
                    <th className="px-4 py-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {(viewingWc.machines || []).length === 0 ? (
                    <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-400 font-bold">Belum ada mesin terhubung.</td></tr>
                  ) : (viewingWc.machines || []).map(m => (
                    <tr key={m.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono font-bold text-gray-800">{m.code}</td>
                      <td className="px-4 py-3 font-bold text-gray-900">{m.name}</td>
                      <td className="px-4 py-3 text-gray-600">{m.type}</td>
                      <td className="px-4 py-3 text-center font-bold">{m.standard_mp || 1}</td>
                      <td className="px-4 py-3 text-gray-600">{m.capacity || "-"}</td>
                      <td className="px-4 py-3 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase ${
                          m.status === "Running" ? "bg-emerald-50 text-emerald-700" :
                          m.status === "Maintenance" ? "bg-rose-50 text-rose-700" :
                          "bg-slate-100 text-slate-600"
                        }`}>
                          {m.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
