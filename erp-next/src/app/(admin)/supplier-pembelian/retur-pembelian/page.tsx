"use client";

import { useState, useEffect } from "react";
import { Plus, RotateCcw, Trash2, X } from "lucide-react";
import api from "@/lib/api";
import TablePagination from "@/components/ui/TablePagination";
import StatCard from "@/components/ui/StatCard";
import FilterBar from "@/components/ui/FilterBar";
import StatusModal from "@/components/ui/StatusModal";
import { useStatusModal } from "@/hooks/useStatusModal";

export default function ReturPembelianPage() {
  const [data, setData] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [formData, setFormData] = useState<any>({
    date: new Date().toISOString().slice(0, 10), supplier_id: "", warehouse_id: 1, tax_percentage: 11, note: "",
    items: [{ product_id: "", product_name: "", quantity: 1, price: 0 }]
  });
  const { isOpen, type, title, message, onConfirm, showSuccess, showError, showConfirm, closeModal, isLoading, setIsLoading } = useStatusModal();

  const fetchData = async (p = 1) => {
    setLoading(true);
    try {
      const res = await api.express.get("/purchase-returns", { page: p, search });
      setData(res.data.data || []); setPage(res.data.current_page || 1); setTotalPages(res.data.last_page || 1);
    } catch { setData([]); } finally { setLoading(false); }
  };

  useEffect(() => {
    Promise.all([api.express.get("/suppliers"), api.express.get("/products", { limit: 1000 })]).then(([sRes, pRes]) => {
      setSuppliers(sRes.data.data || []);
      setProducts(pRes.data.data || []);
    }).catch(() => {});
  }, []);

  useEffect(() => { const t = setTimeout(() => fetchData(1), 300); return () => clearTimeout(t); }, [search]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      await api.express.post("/purchase-returns", { ...formData, return_type: "RETUR_PEMBELIAN" });
      showSuccess("Berhasil", "Retur Pembelian & Jurnal Otomatis (pengurangan hutang & persediaan) berhasil disimpan.");
      setIsModalOpen(false); fetchData(1);
    } catch (err: any) { showError("Gagal", err.response?.data?.message || err.message); }
    finally { setIsLoading(false); }
  };

  const handleDelete = (item: any) => {
    showConfirm("Hapus Retur Pembelian?", `Hapus "${item.reference}"?`, async () => {
      try { await api.express.delete(`/purchase-returns/${item.id}`); showSuccess("Berhasil", "Dihapus."); fetchData(page); }
      catch (err: any) { showError("Gagal", err.message); }
    });
  };

  const subTotal = formData.items.reduce((s: number, it: any) => s + Number(it.quantity || 0) * Number(it.price || 0), 0);
  const taxAmt = (subTotal * Number(formData.tax_percentage || 0)) / 100;

  return (
    <div className="p-6 min-h-[85vh]">
      <StatusModal isOpen={isOpen} type={type} title={title} message={message} onConfirm={onConfirm} onClose={closeModal} isLoading={isLoading} />
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 mb-8">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-rose-600 rounded-2xl shadow-lg shadow-rose-200"><RotateCcw className="text-white" size={28} /></div>
          <div>
            <h1 className="text-3xl font-black text-gray-900">Retur <span className="text-rose-600">Pembelian</span></h1>
            <p className="text-gray-500 text-sm">Pengembalian barang ke supplier beserta pengurangan hutang & Jurnal Otomatis.</p>
          </div>
        </div>
        <button onClick={() => setIsModalOpen(true)} className="flex items-center gap-2 bg-gray-900 hover:bg-rose-600 text-white px-6 py-3.5 rounded-2xl font-black text-sm shadow-lg">
          <Plus size={18} /> Buat Retur Pembelian
        </button>
      </div>

      <div className="flex flex-wrap gap-4 mb-6">
        <StatCard icon={<RotateCcw size={20} />} iconBgColor="bg-rose-50" iconColor="text-rose-600" label="TOTAL RETUR" value={data.length} />
        <StatCard icon={<RotateCcw size={20} />} iconBgColor="bg-emerald-50" iconColor="text-emerald-600" label="TOTAL NILAI RETUR" value={`Rp ${data.reduce((s, r) => s + Number(r.total_amount || 0), 0).toLocaleString("id-ID")}`} />
      </div>

      <div className="mb-6"><FilterBar searchPlaceholder="Cari no. retur atau supplier..." searchValue={search} onSearchChange={setSearch} /></div>

      <div className="bg-white rounded-2xl border shadow-sm overflow-hidden">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase">Tanggal</th>
              <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase">No. Retur</th>
              <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase">Jenis / Supplier</th>
              <th className="px-5 py-3.5 text-right text-[10px] font-black text-gray-400 uppercase">Nilai Retur</th>
              <th className="px-5 py-3.5 text-center text-[10px] font-black text-gray-400 uppercase">Jurnal GL</th>
              <th className="px-5 py-3.5 text-center text-[10px] font-black text-gray-400 uppercase">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? <tr><td colSpan={6} className="text-center py-10 text-gray-400">Memuat...</td></tr> :
             data.length === 0 ? <tr><td colSpan={6} className="text-center py-10 text-gray-400">Belum ada data retur pembelian.</td></tr> :
             data.map(r => (
              <tr key={r.id} className="hover:bg-gray-50">
                <td className="px-5 py-3.5 text-sm font-mono">{r.date_str}</td>
                <td className="px-5 py-3.5 text-sm font-mono font-bold text-rose-700">{r.reference}</td>
                <td className="px-5 py-3.5 text-sm font-bold">{r.supplier_name}<div className="text-xs text-gray-400 font-normal">{r.return_type} • {r.note || "-"}</div></td>
                <td className="px-5 py-3.5 text-right font-mono font-bold">Rp {Number(r.total_amount || 0).toLocaleString("id-ID")}</td>
                <td className="px-5 py-3.5 text-center font-mono text-xs text-indigo-600 font-bold">{r.journal_reference || "-"}</td>
                <td className="px-5 py-3.5 text-center"><button onClick={() => handleDelete(r)} className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg"><Trash2 size={15} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="p-4 border-t"><TablePagination page={page} totalPages={totalPages} totalItems={data.length} onPageChange={p => fetchData(p)} /></div>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-3xl w-full max-w-3xl overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b flex justify-between items-center bg-gray-50">
              <h3 className="font-black text-lg">Buat Retur Pembelian</h3>
              <button onClick={() => setIsModalOpen(false)}><X size={18} /></button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              <div className="grid grid-cols-3 gap-4">
                <div><label className="text-xs font-bold uppercase text-gray-500">Tanggal</label><input type="date" required value={formData.date} onChange={e => setFormData({ ...formData, date: e.target.value })} className="mt-1 w-full px-3 py-2 border rounded-xl text-sm" /></div>
                <div>
                  <label className="text-xs font-bold uppercase text-gray-500">Supplier *</label>
                  <select required value={formData.supplier_id} onChange={e => setFormData({ ...formData, supplier_id: e.target.value })} className="mt-1 w-full px-3 py-2 border rounded-xl text-sm">
                    <option value="">-- Pilih Supplier --</option>
                    {suppliers.map(s => <option key={s.id} value={s.id}>{s.supplier_name}</option>)}
                  </select>
                </div>
                <div><label className="text-xs font-bold uppercase text-gray-500">PPN (%)</label><input type="number" value={formData.tax_percentage} onChange={e => setFormData({ ...formData, tax_percentage: Number(e.target.value) })} className="mt-1 w-full px-3 py-2 border rounded-xl text-sm" /></div>
              </div>
              <div>
                <div className="flex justify-between items-center mb-2">
                  <span className="text-xs font-bold uppercase text-gray-500">Item Retur</span>
                  <button type="button" onClick={() => setFormData({ ...formData, items: [...formData.items, { product_id: "", product_name: "", quantity: 1, price: 0 }] })} className="px-3 py-1 bg-rose-600 text-white rounded-lg text-xs font-bold">+ Item</button>
                </div>
                {formData.items.map((it: any, idx: number) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 mb-2 items-center">
                    <select className="col-span-6 px-3 py-2 border rounded-xl text-xs" value={it.product_id} onChange={e => {
                      const prod = products.find(p => String(p.id) === e.target.value);
                      const next = [...formData.items];
                      next[idx] = { ...next[idx], product_id: e.target.value, product_name: prod?.product_name || "", price: Number(prod?.product_price || 0) };
                      setFormData({ ...formData, items: next });
                    }}>
                      <option value="">-- Pilih Barang --</option>
                      {products.map(p => <option key={p.id} value={p.id}>{p.product_code} - {p.product_name}</option>)}
                    </select>
                    <input type="number" min="1" placeholder="Qty" className="col-span-2 px-3 py-2 border rounded-xl text-xs text-center" value={it.quantity} onChange={e => { const n = [...formData.items]; n[idx].quantity = Number(e.target.value); setFormData({ ...formData, items: n }); }} />
                    <input type="number" min="0" placeholder="Harga" className="col-span-3 px-3 py-2 border rounded-xl text-xs text-right font-mono" value={it.price} onChange={e => { const n = [...formData.items]; n[idx].price = Number(e.target.value); setFormData({ ...formData, items: n }); }} />
                    <button type="button" onClick={() => setFormData({ ...formData, items: formData.items.filter((_: any, i: number) => i !== idx) })} className="col-span-1 text-red-500 flex justify-center"><X size={14} /></button>
                  </div>
                ))}
              </div>
              <div><label className="text-xs font-bold uppercase text-gray-500">Alasan / Keterangan</label><input value={formData.note} onChange={e => setFormData({ ...formData, note: e.target.value })} className="mt-1 w-full px-3.5 py-2 border rounded-xl text-sm" /></div>
              <div className="bg-rose-50 p-4 rounded-xl flex justify-between items-center font-black">
                <span>Total Nilai Retur (termasuk PPN {formData.tax_percentage}%):</span>
                <span className="text-rose-700 font-mono text-lg">Rp {(subTotal + taxAmt).toLocaleString("id-ID")}</span>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t">
                <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2 border rounded-xl text-sm font-bold">Batal</button>
                <button type="submit" className="px-5 py-2 bg-rose-600 text-white rounded-xl text-sm font-bold">Simpan & Posting Jurnal</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
