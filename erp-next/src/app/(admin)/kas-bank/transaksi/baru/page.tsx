"use client";

import { useState, useEffect } from "react";
import { ArrowLeft, Save, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import api from "@/lib/api";

export default function TransaksiKasBaruPage() {
  const router = useRouter();
  const [banks, setBanks] = useState<any[]>([]);
  const [coas, setCoas] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [costCenters, setCostCenters] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);

  const [transactionType, setTransactionType] = useState<"IN" | "OUT" | "OPENING">("OUT");
  const [transactionDate, setTransactionDate] = useState(new Date().toISOString().split("T")[0]);
  const [payee, setPayee] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [costCenterId, setCostCenterId] = useState("");
  const [description, setDescription] = useState("");
  const [lines, setLines] = useState<any[]>([
    { bank_account_id: "", coa_id: "", description: "", amount: 0, rate: 1 }
  ]);

  useEffect(() => {
    Promise.all([
      api.express.get("/bank-accounts"),
      api.express.get("/gl/accounts", { is_header: 0, active_only: 1 }),
      api.express.get("/departments"),
      api.express.get("/gl/cost-centers")
    ]).then(([bRes, cRes, dRes, ccRes]) => {
      const b = bRes.data.data || [];
      const c = cRes.data.data || [];
      setBanks(b);
      setCoas(c);
      setDepartments(dRes.data.data || []);
      setCostCenters(ccRes.data.data || []);
      setLines([{ bank_account_id: b[0]?.id || "", coa_id: c.find((x: any) => x.code === "61000")?.id || c[0]?.id || "", description: "", amount: 0, rate: 1 }]);
    }).catch(() => {});
  }, []);

  const totalAmount = lines.reduce((s, l) => s + Number(l.amount || 0) * Number(l.rate || 1), 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (totalAmount <= 0) return alert("Nominal transaksi harus lebih dari 0");
    setSaving(true);
    try {
      await api.express.post("/cash-transactions", {
        date: transactionDate,
        transaction_type: transactionType,
        from_bank_id: transactionType === "OUT" ? lines[0]?.bank_account_id : null,
        to_bank_id: transactionType !== "OUT" ? lines[0]?.bank_account_id : null,
        coa_id: lines[0]?.coa_id || null,
        department_id: departmentId || null,
        cost_center_id: costCenterId || null,
        payee,
        description,
        amount: totalAmount,
        items: lines
      });
      router.push("/kas-bank/transaksi");
    } catch (err: any) {
      alert(err.response?.data?.message || "Gagal menyimpan transaksi kas");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50/50 p-6">
      <form onSubmit={handleSubmit} className="max-w-5xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button type="button" onClick={() => router.back()} className="p-2.5 bg-white rounded-xl border shadow-sm"><ArrowLeft size={18} /></button>
            <div>
              <h1 className="text-2xl font-black text-gray-900">Buat Transaksi Kas & Bank</h1>
              <p className="text-sm text-gray-500">Otomatis membentuk Jurnal GL & memperbarui saldo kas/bank.</p>
            </div>
          </div>
          <button type="submit" disabled={saving} className="flex items-center gap-2 px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl font-bold shadow-lg">
            <Save size={18} /> {saving ? "Menyimpan..." : "Simpan & Posting Jurnal"}
          </button>
        </div>

        <div className="bg-white rounded-3xl border shadow-sm p-8 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div>
              <label className="text-xs font-black text-gray-500 uppercase">Jenis Transaksi</label>
              <select value={transactionType} onChange={e => setTransactionType(e.target.value as any)} className="mt-1.5 w-full px-4 py-3 border rounded-xl text-sm font-bold bg-gray-50">
                <option value="OUT">Kas / Bank Keluar (Biaya / Pengeluaran)</option>
                <option value="IN">Kas / Bank Masuk (Penerimaan Lain)</option>
                <option value="OPENING">Setoran Modal / Saldo Awal</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-black text-gray-500 uppercase">Tanggal</label>
              <input type="date" required value={transactionDate} onChange={e => setTransactionDate(e.target.value)} className="mt-1.5 w-full px-4 py-3 border rounded-xl text-sm bg-gray-50" />
            </div>
            <div>
              <label className="text-xs font-black text-gray-500 uppercase">Dibayar Ke / Diterima Dari</label>
              <input value={payee} onChange={e => setPayee(e.target.value)} placeholder="Nama Penerima / Penyetor..." className="mt-1.5 w-full px-4 py-3 border rounded-xl text-sm bg-gray-50" />
            </div>
            <div>
              <label className="text-xs font-black text-gray-500 uppercase">Departemen</label>
              <select value={departmentId} onChange={e => setDepartmentId(e.target.value)} className="mt-1.5 w-full px-4 py-3 border rounded-xl text-sm bg-gray-50">
                <option value="">-- Umum --</option>
                {departments.map(d => <option key={d.id} value={d.id}>{d.department_name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-black text-gray-500 uppercase">Cost Center</label>
              <select value={costCenterId} onChange={e => setCostCenterId(e.target.value)} className="mt-1.5 w-full px-4 py-3 border rounded-xl text-sm bg-gray-50">
                <option value="">-- Opsional --</option>
                {costCenters.map(cc => <option key={cc.id} value={cc.id}>{cc.code} - {cc.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-black text-gray-500 uppercase">Keterangan Transaksi</label>
              <input required value={description} onChange={e => setDescription(e.target.value)} placeholder="Contoh: Bayar listrik pabrik / Pembelian ATK..." className="mt-1.5 w-full px-4 py-3 border rounded-xl text-sm bg-gray-50" />
            </div>
          </div>

          <div className="border rounded-2xl overflow-hidden">
            <div className="p-4 bg-gray-50 border-b flex justify-between items-center">
              <span className="text-xs font-black uppercase text-gray-600">Rincian Akun Kas/Bank & Akun Lawan (GL)</span>
              <button type="button" onClick={() => setLines([...lines, { bank_account_id: banks[0]?.id || "", coa_id: coas[0]?.id || "", description: "", amount: 0, rate: 1 }])}
                className="px-3 py-1.5 bg-emerald-600 text-white rounded-xl text-xs font-bold flex items-center gap-1"><Plus size={14} /> Tambah Baris</button>
            </div>
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-white text-[10px] font-black text-gray-400 uppercase">
                <tr>
                  <th className="px-4 py-3 text-left">Rekening Kas / Bank</th>
                  <th className="px-4 py-3 text-left">Akun Lawan COA ({transactionType === "OUT" ? "Beban/Aset" : "Pendapatan/Modal"})</th>
                  <th className="px-4 py-3 text-left">Uraian Baris</th>
                  <th className="px-4 py-3 text-right w-44">Nominal (IDR)</th>
                  <th className="px-3 py-3 w-12"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {lines.map((l, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-3">
                      <select required value={l.bank_account_id} onChange={e => { const n = [...lines]; n[idx].bank_account_id = e.target.value; setLines(n); }} className="w-full px-3 py-2 border rounded-xl text-xs font-bold">
                        <option value="">-- Pilih Kas/Bank --</option>
                        {banks.map(b => <option key={b.id} value={b.id}>{b.name} ({b.currency_code || "IDR"})</option>)}
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <select required value={l.coa_id} onChange={e => { const n = [...lines]; n[idx].coa_id = e.target.value; setLines(n); }} className="w-full px-3 py-2 border rounded-xl text-xs font-semibold">
                        <option value="">-- Pilih Akun COA --</option>
                        {coas.map(c => <option key={c.id} value={c.id}>{c.code} - {c.name}</option>)}
                      </select>
                    </td>
                    <td className="px-4 py-3"><input value={l.description} onChange={e => { const n = [...lines]; n[idx].description = e.target.value; setLines(n); }} placeholder="Uraian..." className="w-full px-3 py-2 border rounded-xl text-xs" /></td>
                    <td className="px-4 py-3"><input type="number" required min="1" value={l.amount} onChange={e => { const n = [...lines]; n[idx].amount = Number(e.target.value); setLines(n); }} className="w-full px-3 py-2 border rounded-xl text-xs text-right font-mono font-bold" /></td>
                    <td className="px-3 py-3 text-center">
                      {lines.length > 1 && <button type="button" onClick={() => setLines(lines.filter((_, i) => i !== idx))} className="text-red-500"><Trash2 size={15} /></button>}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-emerald-50/70">
                <tr>
                  <td colSpan={3} className="px-4 py-3 text-right font-black text-sm text-gray-700">TOTAL TRANSAKSI:</td>
                  <td className="px-4 py-3 text-right font-mono font-black text-lg text-emerald-700">Rp {totalAmount.toLocaleString("id-ID")}</td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </form>
    </div>
  );
}
