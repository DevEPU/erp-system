"use client";

import { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Plus, FileText, Eye, Trash2, BookOpen, X, ArrowLeftRight } from "lucide-react";
import api from "@/lib/api";
import TablePagination from "@/components/ui/TablePagination";
import StatCard from "@/components/ui/StatCard";
import FilterBar from "@/components/ui/FilterBar";
import StatusModal from "@/components/ui/StatusModal";
import { useStatusModal } from "@/hooks/useStatusModal";

function TransaksiGLContent() {
  const sp = useSearchParams();
  const initialTab = sp.get("tab") === "ledger" ? "ledger" : "journals";
  const initialAcc = sp.get("account_id") || "";

  const [activeTab, setActiveTab] = useState<"journals" | "ledger">(initialTab);
  const [data, setData] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [costCenters, setCostCenters] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [journalTypeFilter, setJournalTypeFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  // Buku Besar state
  const [selectedAccountId, setSelectedAccountId] = useState(initialAcc);
  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
  });
  const [endDate, setEndDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [ledgerData, setLedgerData] = useState<any>(null);

  // Modals
  const [detailModal, setDetailModal] = useState<any>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formData, setFormData] = useState<any>({
    date: new Date().toISOString().slice(0, 10),
    reference: "",
    description: "",
    department_id: "",
    cost_center_id: "",
    lines: [
      { account_id: "", debit: 0, credit: 0, description: "" },
      { account_id: "", debit: 0, credit: 0, description: "" }
    ]
  });

  const { isOpen, type, title, message, onConfirm, showSuccess, showError, showConfirm, closeModal, isLoading, setIsLoading } = useStatusModal();

  const fetchLookups = async () => {
    try {
      const [accRes, dRes, ccRes] = await Promise.all([
        api.express.get("/gl/accounts", { is_header: 0, active_only: 1 }),
        api.express.get("/departments"),
        api.express.get("/gl/cost-centers")
      ]);
      const accs = accRes.data.data || [];
      setAccounts(accs);
      if (!selectedAccountId && accs.length > 0) setSelectedAccountId(String(accs[0].id));
      setDepartments(dRes.data.data || []);
      setCostCenters(ccRes.data.data || []);
    } catch {}
  };

  const fetchJournals = async (p = 1) => {
    setLoading(true);
    try {
      const res = await api.express.get("/gl/transactions", { page: p, search, journal_type: journalTypeFilter });
      setData(res.data.data || []);
      setPage(res.data.current_page || 1);
      setTotalPages(res.data.last_page || 1);
    } catch { setData([]); }
    finally { setLoading(false); }
  };

  const fetchLedger = async () => {
    if (!selectedAccountId) return;
    setLoading(true);
    try {
      const res = await api.express.get("/gl/ledger", { account_id: selectedAccountId, start_date: startDate, end_date: endDate });
      setLedgerData(res.data.data);
    } catch { setLedgerData(null); }
    finally { setLoading(false); }
  };

  useEffect(() => { fetchLookups(); }, []);
  useEffect(() => {
    if (activeTab === "journals") {
      const t = setTimeout(() => fetchJournals(1), 300);
      return () => clearTimeout(t);
    } else {
      fetchLedger();
    }
  }, [activeTab, search, journalTypeFilter, selectedAccountId, startDate, endDate]);

  const openDetail = async (id: number) => {
    try {
      const res = await api.express.get(`/gl/transactions/${id}`);
      setDetailModal(res.data.data);
    } catch (e: any) {
      showError("Error", e.response?.data?.message || e.message);
    }
  };

  const totalFormDebit = formData.lines.reduce((s: number, l: any) => s + Number(l.debit || 0), 0);
  const totalFormCredit = formData.lines.reduce((s: number, l: any) => s + Number(l.credit || 0), 0);
  const isFormBalanced = Math.abs(totalFormDebit - totalFormCredit) < 0.01 && totalFormDebit > 0;

  const handleSaveManualJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFormBalanced) return showError("Jurnal Tidak Seimbang", "Total Debit dan Total Kredit harus sama dan lebih besar dari 0.");
    setIsLoading(true);
    try {
      await api.express.post("/gl/transactions", formData);
      showSuccess("Berhasil", "Jurnal manual berhasil diposting ke Buku Besar.");
      setIsFormOpen(false);
      fetchJournals(1);
    } catch (err: any) {
      showError("Gagal", err.response?.data?.message || err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleDelete = (item: any) => {
    showConfirm("Hapus Jurnal Manual?", `Hapus jurnal "${item.reference}"?`, async () => {
      setIsLoading(true);
      try {
        await api.express.delete(`/gl/transactions/${item.id}`);
        showSuccess("Berhasil", "Jurnal dihapus.");
        fetchJournals(page);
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
          <div className="p-3 bg-indigo-600 rounded-2xl shadow-lg shadow-indigo-200"><BookOpen className="text-white" size={28} /></div>
          <div>
            <h1 className="text-3xl font-black text-gray-900">Transaksi <span className="text-indigo-600">G.L. & Buku Besar</span></h1>
            <p className="text-gray-500 text-sm">Seluruh jurnal otomatis transaksi operasional & entri jurnal umum dalam satu Buku Besar.</p>
          </div>
        </div>
        <button onClick={() => {
          setFormData({
            date: new Date().toISOString().slice(0, 10), reference: "", description: "", department_id: "", cost_center_id: "",
            lines: [{ account_id: accounts[0]?.id || "", debit: 0, credit: 0, description: "" }, { account_id: accounts[1]?.id || "", debit: 0, credit: 0, description: "" }]
          });
          setIsFormOpen(true);
        }} className="flex items-center gap-2 bg-gray-900 hover:bg-indigo-600 text-white px-6 py-3.5 rounded-2xl font-black text-sm shadow-lg">
          <Plus size={18} /> Buat Jurnal Manual
        </button>
      </div>

      <div className="flex gap-2 mb-6">
        <button onClick={() => setActiveTab("journals")} className={`px-5 py-2.5 rounded-xl font-bold text-sm ${activeTab === "journals" ? "bg-indigo-600 text-white shadow" : "bg-white border text-gray-600"}`}>
          Daftar Jurnal (Auto & Manual)
        </button>
        <button onClick={() => setActiveTab("ledger")} className={`px-5 py-2.5 rounded-xl font-bold text-sm ${activeTab === "ledger" ? "bg-indigo-600 text-white shadow" : "bg-white border text-gray-600"}`}>
          Buku Besar Per Akun (General Ledger)
        </button>
      </div>

      {activeTab === "journals" ? (
        <>
          <div className="flex flex-wrap gap-4 mb-6">
            <StatCard icon={<FileText size={20} />} iconBgColor="bg-indigo-50" iconColor="text-indigo-600" label="TOTAL JURNAL TERPOSTING" value={data.length} />
            <StatCard icon={<FileText size={20} />} iconBgColor="bg-emerald-50" iconColor="text-emerald-600" label="TOTAL DEBIT (HALAMAN)" value={`Rp ${data.reduce((s, r) => s + Number(r.total_debit || 0), 0).toLocaleString("id-ID")}`} />
            <StatCard icon={<FileText size={20} />} iconBgColor="bg-blue-50" iconColor="text-blue-600" label="TOTAL KREDIT (HALAMAN)" value={`Rp ${data.reduce((s, r) => s + Number(r.total_credit || 0), 0).toLocaleString("id-ID")}`} />
          </div>

          <div className="mb-6 flex flex-wrap gap-3 items-center">
            <div className="flex-1 min-w-[260px]"><FilterBar searchPlaceholder="Cari no. jurnal, modul, keterangan..." searchValue={search} onSearchChange={setSearch} /></div>
            <select value={journalTypeFilter} onChange={e => setJournalTypeFilter(e.target.value)} className="px-4 py-3 border rounded-xl bg-white text-sm font-bold">
              <option value="all">Semua Tipe Jurnal</option>
              <option value="AUTO">Jurnal Otomatis (AUTO)</option>
              <option value="MANUAL">Jurnal Manual (MANUAL)</option>
            </select>
          </div>

          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Tanggal</th>
                  <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">No. Jurnal</th>
                  <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Sumber / Tipe</th>
                  <th className="px-5 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Keterangan</th>
                  <th className="px-5 py-3.5 text-right text-[10px] font-black text-gray-400 uppercase tracking-widest">Debit</th>
                  <th className="px-5 py-3.5 text-right text-[10px] font-black text-gray-400 uppercase tracking-widest">Kredit</th>
                  <th className="px-5 py-3.5 text-center text-[10px] font-black text-gray-400 uppercase tracking-widest">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {loading ? <tr><td colSpan={7} className="text-center py-10 text-gray-400">Memuat jurnal...</td></tr> :
                 data.length === 0 ? <tr><td colSpan={7} className="text-center py-10 text-gray-400">Belum ada jurnal tercatat.</td></tr> :
                 data.map(item => (
                  <tr key={item.id} className="hover:bg-gray-50">
                    <td className="px-5 py-3.5 text-sm font-mono">{item.date_str}</td>
                    <td className="px-5 py-3.5 text-sm font-mono font-bold text-indigo-700">{item.reference}</td>
                    <td className="px-5 py-3.5 text-xs">
                      <span className={`px-2 py-0.5 rounded font-bold mr-1.5 ${item.journal_type === "AUTO" ? "bg-emerald-50 text-emerald-700" : "bg-purple-50 text-purple-700"}`}>
                        {item.journal_type}
                      </span>
                      <span className="text-gray-500 font-mono">{item.source_type}</span>
                    </td>
                    <td className="px-5 py-3.5 text-sm text-gray-800">{item.description}</td>
                    <td className="px-5 py-3.5 text-right font-mono text-sm font-bold text-emerald-700">Rp {Number(item.total_debit || 0).toLocaleString("id-ID")}</td>
                    <td className="px-5 py-3.5 text-right font-mono text-sm font-bold text-blue-700">Rp {Number(item.total_credit || 0).toLocaleString("id-ID")}</td>
                    <td className="px-5 py-3.5 text-center">
                      <button onClick={() => openDetail(item.id)} className="p-1.5 text-indigo-600 hover:bg-indigo-50 rounded-lg mr-1" title="Lihat Baris Jurnal"><Eye size={15} /></button>
                      {item.journal_type !== "AUTO" && (
                        <button onClick={() => handleDelete(item)} className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg" title="Hapus"><Trash2 size={15} /></button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="p-4 border-t"><TablePagination page={page} totalPages={totalPages} totalItems={data.length} onPageChange={p => fetchJournals(p)} /></div>
          </div>
        </>
      ) : (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border p-5 flex flex-wrap gap-4 items-end">
            <div className="flex-1 min-w-[260px]">
              <label className="text-xs font-bold uppercase text-gray-500">Pilih Akun COA</label>
              <select value={selectedAccountId} onChange={e => setSelectedAccountId(e.target.value)} className="mt-1 w-full px-3.5 py-2.5 border rounded-xl text-sm font-bold">
                {accounts.map(a => <option key={a.id} value={a.id}>{a.code} - {a.name} ({a.type})</option>)}
              </select>
            </div>
            <div><label className="text-xs font-bold uppercase text-gray-500">Dari Tanggal</label><input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className="mt-1 px-3.5 py-2.5 border rounded-xl text-sm" /></div>
            <div><label className="text-xs font-bold uppercase text-gray-500">Sampai Tanggal</label><input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} className="mt-1 px-3.5 py-2.5 border rounded-xl text-sm" /></div>
          </div>

          {ledgerData && (
            <div className="bg-white rounded-2xl border shadow-sm overflow-hidden">
              <div className="p-5 bg-indigo-50/70 border-b flex flex-wrap justify-between items-center gap-4">
                <div>
                  <div className="text-xs font-mono font-bold text-indigo-600">{ledgerData.account.code} • Saldo Normal: {ledgerData.account.normal_balance}</div>
                  <h3 className="text-xl font-black text-gray-900">{ledgerData.account.name}</h3>
                </div>
                <div className="flex gap-6 text-right">
                  <div><div className="text-[10px] font-black text-gray-400 uppercase">Saldo Awal</div><div className="font-mono font-bold">Rp {Number(ledgerData.opening_balance).toLocaleString("id-ID")}</div></div>
                  <div><div className="text-[10px] font-black text-gray-400 uppercase">Mutasi Debit</div><div className="font-mono font-bold text-emerald-700">Rp {Number(ledgerData.total_debit).toLocaleString("id-ID")}</div></div>
                  <div><div className="text-[10px] font-black text-gray-400 uppercase">Mutasi Kredit</div><div className="font-mono font-bold text-blue-700">Rp {Number(ledgerData.total_credit).toLocaleString("id-ID")}</div></div>
                  <div><div className="text-[10px] font-black text-gray-400 uppercase">Saldo Akhir</div><div className="font-mono font-black text-indigo-700 text-lg">Rp {Number(ledgerData.closing_balance).toLocaleString("id-ID")}</div></div>
                </div>
              </div>
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-5 py-3 text-left text-[10px] font-black text-gray-400 uppercase">Tanggal</th>
                    <th className="px-5 py-3 text-left text-[10px] font-black text-gray-400 uppercase">No. Jurnal</th>
                    <th className="px-5 py-3 text-left text-[10px] font-black text-gray-400 uppercase">Uraian Transaksi</th>
                    <th className="px-5 py-3 text-right text-[10px] font-black text-gray-400 uppercase">Debit</th>
                    <th className="px-5 py-3 text-right text-[10px] font-black text-gray-400 uppercase">Kredit</th>
                    <th className="px-5 py-3 text-right text-[10px] font-black text-gray-400 uppercase">Saldo Berjalan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  <tr className="bg-slate-50 font-bold text-gray-700">
                    <td colSpan={5} className="px-5 py-3 text-sm">Saldo Awal Periode ({startDate})</td>
                    <td className="px-5 py-3 text-right font-mono text-sm">Rp {Number(ledgerData.opening_balance).toLocaleString("id-ID")}</td>
                  </tr>
                  {ledgerData.movements.length === 0 ? (
                    <tr><td colSpan={6} className="text-center py-8 text-gray-400">Tidak ada mutasi jurnal pada rentang tanggal ini.</td></tr>
                  ) : ledgerData.movements.map((m: any) => (
                    <tr key={m.id} className="hover:bg-gray-50">
                      <td className="px-5 py-3 text-sm font-mono">{m.date}</td>
                      <td className="px-5 py-3 text-sm font-mono text-indigo-600 font-bold">{m.reference}</td>
                      <td className="px-5 py-3 text-sm text-gray-800">{m.line_description || m.header_description}</td>
                      <td className="px-5 py-3 text-right font-mono text-sm text-emerald-700">{m.debit > 0 ? `Rp ${m.debit.toLocaleString("id-ID")}` : "-"}</td>
                      <td className="px-5 py-3 text-right font-mono text-sm text-blue-700">{m.credit > 0 ? `Rp ${m.credit.toLocaleString("id-ID")}` : "-"}</td>
                      <td className="px-5 py-3 text-right font-mono text-sm font-bold text-gray-900">Rp {Number(m.running_balance).toLocaleString("id-ID")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {detailModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-3xl w-full max-w-3xl overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b flex justify-between items-center bg-gray-50">
              <div>
                <h3 className="font-black text-lg">Voucher Jurnal: {detailModal.reference}</h3>
                <p className="text-xs text-gray-500">{detailModal.date_str} • {detailModal.source_type} ({detailModal.journal_type})</p>
              </div>
              <button onClick={() => setDetailModal(null)}><X size={18} /></button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-sm font-semibold text-gray-800 bg-gray-50 p-3 rounded-xl">{detailModal.description}</p>
              <table className="min-w-full divide-y divide-gray-200 border rounded-xl overflow-hidden">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-4 py-2.5 text-left text-xs font-bold text-gray-500">Kode COA</th>
                    <th className="px-4 py-2.5 text-left text-xs font-bold text-gray-500">Nama Akun</th>
                    <th className="px-4 py-2.5 text-left text-xs font-bold text-gray-500">Uraian</th>
                    <th className="px-4 py-2.5 text-right text-xs font-bold text-gray-500">Debit</th>
                    <th className="px-4 py-2.5 text-right text-xs font-bold text-gray-500">Kredit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {(detailModal.lines || []).map((l: any) => (
                    <tr key={l.id}>
                      <td className="px-4 py-2.5 font-mono text-xs font-bold text-indigo-700">{l.account_code}</td>
                      <td className="px-4 py-2.5 text-sm font-bold">{l.account_name}</td>
                      <td className="px-4 py-2.5 text-xs text-gray-500">{l.description}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-sm text-emerald-700">{Number(l.debit) > 0 ? `Rp ${Number(l.debit).toLocaleString("id-ID")}` : "-"}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-sm text-blue-700">{Number(l.credit) > 0 ? `Rp ${Number(l.credit).toLocaleString("id-ID")}` : "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {isFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-3xl w-full max-w-4xl overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b flex justify-between items-center bg-gray-50">
              <h3 className="font-black text-lg">Entri Jurnal Umum Manual</h3>
              <button onClick={() => setIsFormOpen(false)}><X size={18} /></button>
            </div>
            <form onSubmit={handleSaveManualJournal} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div><label className="text-xs font-bold uppercase text-gray-500">Tanggal *</label><input type="date" required value={formData.date} onChange={e => setFormData({ ...formData, date: e.target.value })} className="mt-1 w-full px-3.5 py-2 border rounded-xl text-sm" /></div>
                <div><label className="text-xs font-bold uppercase text-gray-500">No. Bukti (Opsional)</label><input value={formData.reference} onChange={e => setFormData({ ...formData, reference: e.target.value })} placeholder="Auto GL/..." className="mt-1 w-full px-3.5 py-2 border rounded-xl text-sm" /></div>
                <div>
                  <label className="text-xs font-bold uppercase text-gray-500">Departemen</label>
                  <select value={formData.department_id} onChange={e => setFormData({ ...formData, department_id: e.target.value })} className="mt-1 w-full px-3 py-2 border rounded-xl text-sm">
                    <option value="">-- Umum --</option>
                    {departments.map(d => <option key={d.id} value={d.id}>{d.department_name}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div><label className="text-xs font-bold uppercase text-gray-500">Keterangan Jurnal *</label><input required value={formData.description} onChange={e => setFormData({ ...formData, description: e.target.value })} placeholder="Penyesuaian beban / penyusutan / koreksi..." className="mt-1 w-full px-3.5 py-2 border rounded-xl text-sm" /></div>
                <div>
                  <label className="text-xs font-bold uppercase text-gray-500">Cost Center</label>
                  <select value={formData.cost_center_id} onChange={e => setFormData({ ...formData, cost_center_id: e.target.value })} className="mt-1 w-full px-3 py-2 border rounded-xl text-sm">
                    <option value="">-- Tidak Ada --</option>
                    {costCenters.map(cc => <option key={cc.id} value={cc.id}>{cc.code} - {cc.name}</option>)}
                  </select>
                </div>
              </div>

              <div className="border rounded-2xl overflow-hidden">
                <div className="p-3 bg-gray-50 flex justify-between items-center">
                  <span className="text-xs font-black uppercase text-gray-500">Baris Jurnal (Debit & Kredit)</span>
                  <button type="button" onClick={() => setFormData({ ...formData, lines: [...formData.lines, { account_id: accounts[0]?.id || "", debit: 0, credit: 0, description: "" }] })}
                    className="px-3 py-1 bg-indigo-600 text-white rounded-lg text-xs font-bold">+ Tambah Baris</button>
                </div>
                <table className="min-w-full divide-y divide-gray-200">
                  <thead>
                    <tr className="bg-white text-[10px] font-black text-gray-400 uppercase">
                      <th className="px-3 py-2 text-left">Akun COA</th>
                      <th className="px-3 py-2 text-left">Keterangan Baris</th>
                      <th className="px-3 py-2 text-right w-36">Debit</th>
                      <th className="px-3 py-2 text-right w-36">Kredit</th>
                      <th className="px-2 py-2 w-10"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {formData.lines.map((line: any, idx: number) => (
                      <tr key={idx}>
                        <td className="px-3 py-2">
                          <select value={line.account_id} onChange={e => {
                            const next = [...formData.lines]; next[idx].account_id = e.target.value; setFormData({ ...formData, lines: next });
                          }} className="w-full px-2.5 py-2 border rounded-lg text-xs font-semibold">
                            <option value="">Pilih COA</option>
                            {accounts.map(a => <option key={a.id} value={a.id}>{a.code} - {a.name}</option>)}
                          </select>
                        </td>
                        <td className="px-3 py-2"><input value={line.description} onChange={e => { const next = [...formData.lines]; next[idx].description = e.target.value; setFormData({ ...formData, lines: next }); }} className="w-full px-2.5 py-2 border rounded-lg text-xs" /></td>
                        <td className="px-3 py-2"><input type="number" step="0.01" value={line.debit} onChange={e => { const next = [...formData.lines]; next[idx].debit = Number(e.target.value); if (next[idx].debit > 0) next[idx].credit = 0; setFormData({ ...formData, lines: next }); }} className="w-full px-2.5 py-2 border rounded-lg text-xs text-right font-mono" /></td>
                        <td className="px-3 py-2"><input type="number" step="0.01" value={line.credit} onChange={e => { const next = [...formData.lines]; next[idx].credit = Number(e.target.value); if (next[idx].credit > 0) next[idx].debit = 0; setFormData({ ...formData, lines: next }); }} className="w-full px-2.5 py-2 border rounded-lg text-xs text-right font-mono" /></td>
                        <td className="px-2 py-2 text-center">
                          {formData.lines.length > 2 && <button type="button" onClick={() => setFormData({ ...formData, lines: formData.lines.filter((_: any, i: number) => i !== idx) })} className="text-red-500"><X size={14} /></button>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-gray-50 font-black text-sm">
                    <tr>
                      <td colSpan={2} className="px-4 py-3 text-right">
                        {isFormBalanced ? <span className="text-emerald-600 text-xs">BALANCED</span> : <span className="text-red-600 text-xs">SELISIH: Rp {Math.abs(totalFormDebit - totalFormCredit).toLocaleString("id-ID")}</span>}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-emerald-700">Rp {totalFormDebit.toLocaleString("id-ID")}</td>
                      <td className="px-3 py-3 text-right font-mono text-blue-700">Rp {totalFormCredit.toLocaleString("id-ID")}</td>
                      <td></td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t">
                <button type="button" onClick={() => setIsFormOpen(false)} className="px-4 py-2 border rounded-xl text-sm font-bold">Batal</button>
                <button type="submit" disabled={!isFormBalanced} className="px-6 py-2 bg-indigo-600 disabled:bg-gray-300 text-white rounded-xl text-sm font-bold">Posting ke Buku Besar</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function TransaksiGLPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">Memuat Transaksi GL...</div>}>
      <TransaksiGLContent />
    </Suspense>
  );
}
