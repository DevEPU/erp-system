"use client";

import { useState, useEffect } from "react";
import { Plus, Receipt, CheckCircle2, Trash2, X } from "lucide-react";
import api from "@/lib/api";
import TablePagination from "@/components/ui/TablePagination";
import StatCard from "@/components/ui/StatCard";
import FilterBar from "@/components/ui/FilterBar";
import StatusModal from "@/components/ui/StatusModal";
import { useStatusModal } from "@/hooks/useStatusModal";

export default function PengajuanPembayaranPage() {
  const [data, setData] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [banks, setBanks] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [formData, setFormData] = useState<any>({
    request_date: new Date().toISOString().slice(0, 10), due_date: "", supplier_id: "", purchase_invoice_id: "", bank_account_id: "", department_id: "", total_amount: 0, note: ""
  });
  const { isOpen, type, title, message, onConfirm, showSuccess, showError, showConfirm, closeModal, isLoading, setIsLoading } = useStatusModal();

  const fetchData = async (p = 1) => {
    setLoading(true);
    try {
      const res = await api.express.get("/ap-payment-requests", { page: p, search });
      setData(res.data.data || []); setPage(res.data.current_page || 1); setTotalPages(res.data.last_page || 1);
    } catch { setData([]); } finally { setLoading(false); }
  };

  useEffect(() => {
    Promise.all([
      api.express.get("/suppliers"),
      api.express.get("/purchase-invoices", { limit: 200 }),
      api.express.get("/bank-accounts"),
      api.express.get("/departments")
    ]).then(([sRes, iRes, bRes, dRes]) => {
      setSuppliers(sRes.data.data || []);
      setInvoices(iRes.data.data || []);
      setBanks(bRes.data.data || []);
      setDepartments(dRes.data.data || []);
    }).catch(() => {});
  }, []);

  useEffect(() => { const t = setTimeout(() => fetchData(1), 300); return () => clearTimeout(t); }, [search]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      await api.express.post("/ap-payment-requests", formData);
      showSuccess("Berhasil", "Pengajuan pembayaran hutang berhasil diajukan.");
      setIsModalOpen(false); fetchData(1);
    } catch (err: any) { showError("Gagal", err.response?.data?.message || err.message); }
    finally { setIsLoading(false); }
  };

  const updateStatus = async (id: number, status: string) => {
    try {
      await api.express.patch(`/ap-payment-requests/${id}/status`, { status });
      showSuccess("Berhasil", `Status diubah menjadi ${status}.`);
      fetchData(page);
    } catch (err: any) { showError("Gagal", err.message); }
  };

  const handleDelete = (item: any) => {
    showConfirm("Hapus Pengajuan?", `Hapus "${item.reference}"?`, async () => {
      try { await api.express.delete(`/ap-payment-requests/${item.id}`); showSuccess("Berhasil", "Dihapus."); fetchData(page); }
      catch (err: any) { showError("Gagal", err.message); }
    });
  };

  return (
    <div className="p-6 min-h-[85vh]">
      <StatusModal isOpen={isOpen} type={type} title={title} message={message} onConfirm={onConfirm} onClose={closeModal} isLoading={isLoading} />
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 mb-8">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-emerald-600 rounded-2xl shadow-lg shadow-emerald-200"><Receipt className="text-white" size={28} /></div>
          <div>
            <h1 className="text-3xl font-black text-gray-900">Pengajuan <span className="text-emerald-600">Pembayaran AP</span></h1>
            <p className="text-gray-500 text-sm">Ajukan jadwal pembayaran faktur supplier ke Finance.</p>
          </div>
        </div>
        <button onClick={() => setIsModalOpen(true)} className="flex items-center gap-2 bg-gray-900 hover:bg-emerald-600 text-white px-6 py-3.5 rounded-2xl font-black text-sm shadow-lg">
          <Plus size={18} /> Buat Pengajuan
        </button>
      </div>

      <div className="flex flex-wrap gap-4 mb-6">
        <StatCard icon={<Receipt size={20} />} iconBgColor="bg-emerald-50" iconColor="text-emerald-600" label="TOTAL PENGAJUAN" value={data.length} />
        <StatCard icon={<Receipt size={20} />} iconBgColor="bg-amber-50" iconColor="text-amber-600" label="PENDING" value={data.filter(d => d.status === "Pending").length} />
        <StatCard icon={<Receipt size={20} />} iconBgColor="bg-blue-50" iconColor="text-blue-600" label="TOTAL NOMINAL" value={`Rp ${data.reduce((s, r) => s + Number(r.total_amount || 0), 0).toLocaleString("id-ID")}`} />
      </div>

      <div className="mb-6"><FilterBar searchPlaceholder="Cari no. pengajuan atau supplier..." searchValue={search} onSearchChange={setSearch} /></div>

      <div className="bg-white rounded-2xl border shadow-sm overflow-hidden">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase">Tanggal</th>
              <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase">No. Pengajuan</th>
              <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase">Supplier / Faktur</th>
              <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase">Rencana Bank</th>
              <th className="px-5 py-3.5 text-right text-[10px] font-black text-gray-400 uppercase">Nominal</th>
              <th className="px-5 py-3.5 text-center text-[10px] font-black text-gray-400 uppercase">Status</th>
              <th className="px-5 py-3.5 text-center text-[10px] font-black text-gray-400 uppercase">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? <tr><td colSpan={7} className="text-center py-10 text-gray-400">Memuat...</td></tr> :
             data.length === 0 ? <tr><td colSpan={7} className="text-center py-10 text-gray-400">Belum ada pengajuan pembayaran.</td></tr> :
             data.map(r => (
              <tr key={r.id} className="hover:bg-gray-50">
                <td className="px-5 py-3.5 text-sm font-mono">{r.request_date_str}</td>
                <td className="px-5 py-3.5 text-sm font-mono font-bold text-emerald-700">{r.reference}</td>
                <td className="px-5 py-3.5 text-sm font-bold">{r.supplier_name || "-"}<div className="text-xs font-normal text-gray-500">{r.invoice_reference || r.note || "-"}</div></td>
                <td className="px-5 py-3.5 text-xs text-gray-600">{r.bank_name || "-"}</td>
                <td className="px-5 py-3.5 text-right font-mono font-bold">Rp {Number(r.total_amount || 0).toLocaleString("id-ID")}</td>
                <td className="px-5 py-3.5 text-center">
                  <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${r.status === "Paid" ? "bg-emerald-50 text-emerald-700" : r.status === "Approved" ? "bg-blue-50 text-blue-700" : "bg-amber-50 text-amber-700"}`}>{r.status}</span>
                </td>
                <td className="px-5 py-3.5 text-center flex items-center justify-center gap-1">
                  {r.status === "Pending" && <button onClick={() => updateStatus(r.id, "Approved")} className="px-2.5 py-1 bg-blue-50 text-blue-700 rounded-lg text-xs font-bold">Approve</button>}
                  {r.status === "Approved" && <button onClick={() => updateStatus(r.id, "Paid")} className="px-2.5 py-1 bg-emerald-50 text-emerald-700 rounded-lg text-xs font-bold">Tandai Lunas</button>}
                  <button onClick={() => handleDelete(r)} className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg"><Trash2 size={15} /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="p-4 border-t"><TablePagination page={page} totalPages={totalPages} totalItems={data.length} onPageChange={p => fetchData(p)} /></div>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b flex justify-between items-center bg-gray-50">
              <h3 className="font-black text-lg">Buat Pengajuan Pembayaran</h3>
              <button onClick={() => setIsModalOpen(false)}><X size={18} /></button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div><label className="text-xs font-bold uppercase text-gray-500">Tanggal Pengajuan</label><input type="date" required value={formData.request_date} onChange={e => setFormData({ ...formData, request_date: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm" /></div>
                <div><label className="text-xs font-bold uppercase text-gray-500">Jatuh Tempo</label><input type="date" value={formData.due_date} onChange={e => setFormData({ ...formData, due_date: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm" /></div>
              </div>
              <div>
                <label className="text-xs font-bold uppercase text-gray-500">Faktur Pembelian (Opsional - Auto Isi)</label>
                <select value={formData.purchase_invoice_id} onChange={e => {
                  const inv = invoices.find(i => String(i.id) === e.target.value);
                  setFormData({ ...formData, purchase_invoice_id: e.target.value, supplier_id: inv?.supplier_id || formData.supplier_id, total_amount: inv ? Number(inv.due_amount || inv.total_amount) : formData.total_amount });
                }} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm">
                  <option value="">-- Pilih Faktur Unpaid --</option>
                  {invoices.filter(i => i.status !== "Paid").map(i => <option key={i.id} value={i.id}>{i.reference} - {i.supplier_name} (Sisa Rp {Number(i.due_amount || i.total_amount).toLocaleString("id-ID")})</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold uppercase text-gray-500">Supplier *</label>
                  <select required value={formData.supplier_id} onChange={e => setFormData({ ...formData, supplier_id: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm">
                    <option value="">-- Pilih Supplier --</option>
                    {suppliers.map(s => <option key={s.id} value={s.id}>{s.supplier_name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold uppercase text-gray-500">Rekening Sumber</label>
                  <select value={formData.bank_account_id} onChange={e => setFormData({ ...formData, bank_account_id: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm">
                    <option value="">-- Pilih Bank --</option>
                    {banks.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </div>
              </div>
              <div><label className="text-xs font-bold uppercase text-gray-500">Nominal Pembayaran (Rp) *</label><input type="number" required min="1" value={formData.total_amount} onChange={e => setFormData({ ...formData, total_amount: Number(e.target.value) })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm font-mono font-bold" /></div>
              <div><label className="text-xs font-bold uppercase text-gray-500">Catatan</label><input value={formData.note} onChange={e => setFormData({ ...formData, note: e.target.value })} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm" /></div>
              <div className="flex justify-end gap-2 pt-3 border-t">
                <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2 border rounded-xl text-sm font-bold">Batal</button>
                <button type="submit" className="px-5 py-2 bg-emerald-600 text-white rounded-xl text-sm font-bold">Ajukan</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
