"use client";

import { useState, useEffect } from "react";
import { ArrowLeft, Save, Scale, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import api from "@/lib/api";

export default function RekonsiliasiBaruPage() {
  const router = useRouter();
  const [banks, setBanks] = useState<any[]>([]);
  const [bankId, setBankId] = useState("");
  const [reconciliationDate, setReconciliationDate] = useState(new Date().toISOString().split("T")[0]);
  const [selectedMonth, setSelectedMonth] = useState(String(new Date().getMonth() + 1).padStart(2, "0"));
  const [selectedYear, setSelectedYear] = useState(String(new Date().getFullYear()));
  const [systemBalance, setSystemBalance] = useState(0);
  const [statementBalance, setStatementBalance] = useState(0);
  const [adminFee, setAdminFee] = useState(0);
  const [interestIncome, setInterestIncome] = useState(0);
  const [note, setNote] = useState("");
  const [movements, setMovements] = useState<any[]>([]);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.express.get("/bank-accounts").then(res => {
      const list = res.data.data || [];
      setBanks(list);
      if (list.length > 0) setBankId(String(list[0].id));
    }).catch(() => {});
  }, []);

  const loadPreview = async () => {
    if (!bankId) return;
    setLoadingPreview(true);
    try {
      const res = await api.express.get("/bank-reconciliations/preview", {
        bank_account_id: bankId, month: selectedMonth, year: selectedYear
      });
      if (res.data.success) {
        setSystemBalance(Number(res.data.data.system_balance || 0));
        setStatementBalance(Number(res.data.data.system_balance || 0));
        setMovements(res.data.data.movements || []);
      }
    } catch {}
    finally { setLoadingPreview(false); }
  };

  useEffect(() => { loadPreview(); }, [bankId, selectedMonth, selectedYear]);

  const adjustedSystem = systemBalance + Number(interestIncome || 0) - Number(adminFee || 0);
  const difference = Number(statementBalance || 0) - adjustedSystem;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bankId) return alert("Pilih rekening bank");
    setSaving(true);
    try {
      await api.express.post("/bank-reconciliations", {
        bank_account_id: Number(bankId),
        reconciliation_date: reconciliationDate,
        period_month: Number(selectedMonth),
        period_year: Number(selectedYear),
        system_balance: systemBalance,
        statement_balance: statementBalance,
        admin_fee: adminFee,
        interest_income: interestIncome,
        note,
        items: movements
      });
      router.push("/kas-bank/rekonsiliasi");
    } catch (err: any) {
      alert(err.response?.data?.message || "Gagal menyimpan rekonsiliasi");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50/50 p-6">
      <form onSubmit={handleSave} className="max-w-5xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button type="button" onClick={() => router.back()} className="p-2.5 bg-white rounded-xl border shadow-sm"><ArrowLeft size={18} /></button>
            <div>
              <h1 className="text-2xl font-black text-gray-900">Rekonsiliasi Bank</h1>
              <p className="text-sm text-gray-500">Cocokkan saldo Buku Besar sistem vs Rekening Koran Bank + Jurnal Biaya Admin / Bunga otomatis.</p>
            </div>
          </div>
          <button type="submit" disabled={saving} className="flex items-center gap-2 px-6 py-3 bg-purple-600 hover:bg-purple-700 text-white rounded-2xl font-bold shadow-lg">
            <Save size={18} /> {saving ? "Menyimpan..." : "Simpan Rekonsiliasi"}
          </button>
        </div>

        <div className="bg-white rounded-3xl border shadow-sm p-8 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-5">
            <div>
              <label className="text-xs font-black uppercase text-gray-500">Rekening Bank *</label>
              <select required value={bankId} onChange={e => setBankId(e.target.value)} className="mt-1.5 w-full px-3.5 py-2.5 border rounded-xl text-sm font-bold">
                <option value="">-- Pilih Bank --</option>
                {banks.map(b => <option key={b.id} value={b.id}>{b.name} ({b.code})</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-black uppercase text-gray-500">Tanggal Rekonsiliasi</label>
              <input type="date" required value={reconciliationDate} onChange={e => setReconciliationDate(e.target.value)} className="mt-1.5 w-full px-3.5 py-2.5 border rounded-xl text-sm" />
            </div>
            <div>
              <label className="text-xs font-black uppercase text-gray-500">Bulan</label>
              <select value={selectedMonth} onChange={e => setSelectedMonth(e.target.value)} className="mt-1.5 w-full px-3.5 py-2.5 border rounded-xl text-sm">
                {Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0")).map(m => <option key={m} value={m}>Bulan {m}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-black uppercase text-gray-500">Tahun</label>
              <input type="number" value={selectedYear} onChange={e => setSelectedYear(e.target.value)} className="mt-1.5 w-full px-3.5 py-2.5 border rounded-xl text-sm" />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-5 bg-purple-50/50 p-5 rounded-2xl border border-purple-100">
            <div>
              <div className="text-[10px] font-black text-gray-500 uppercase flex items-center justify-between">
                <span>Saldo Buku Besar Sistem</span>
                <button type="button" onClick={loadPreview}><RefreshCw size={12} className={loadingPreview ? "animate-spin" : ""} /></button>
              </div>
              <div className="mt-1.5 text-xl font-black font-mono text-gray-900">Rp {systemBalance.toLocaleString("id-ID")}</div>
            </div>
            <div>
              <label className="text-[10px] font-black text-gray-500 uppercase">Saldo Rekening Koran *</label>
              <input type="number" required value={statementBalance} onChange={e => setStatementBalance(Number(e.target.value))} className="mt-1 w-full px-3 py-2 border rounded-xl text-sm font-mono font-bold bg-white" />
            </div>
            <div>
              <label className="text-[10px] font-black text-gray-500 uppercase">Biaya Admin Bank (Jurnal)</label>
              <input type="number" min="0" value={adminFee} onChange={e => setAdminFee(Number(e.target.value))} className="mt-1 w-full px-3 py-2 border rounded-xl text-sm font-mono bg-white" />
            </div>
            <div>
              <label className="text-[10px] font-black text-gray-500 uppercase">Pendapatan Jasa Giro (Jurnal)</label>
              <input type="number" min="0" value={interestIncome} onChange={e => setInterestIncome(Number(e.target.value))} className="mt-1 w-full px-3 py-2 border rounded-xl text-sm font-mono bg-white" />
            </div>
          </div>

          <div className="flex flex-wrap justify-between items-center bg-gray-900 text-white p-5 rounded-2xl">
            <div className="flex items-center gap-3">
              <Scale size={24} className="text-purple-400" />
              <div>
                <div className="text-xs text-gray-400">Saldo Sistem Disesuaikan: <b>Rp {adjustedSystem.toLocaleString("id-ID")}</b></div>
                <div className="text-xs text-gray-400">Catatan: otomatis menjurnal Biaya Admin (62100) & Jasa Giro (42000) ke GL jika diisi.</div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] uppercase text-gray-400 font-bold">Selisih Akhir</div>
              <div className={`text-2xl font-black font-mono ${Math.abs(difference) < 1 ? "text-emerald-400" : "text-amber-400"}`}>
                Rp {difference.toLocaleString("id-ID")}
              </div>
            </div>
          </div>

          <div>
            <label className="text-xs font-black uppercase text-gray-500">Catatan Rekonsiliasi</label>
            <input value={note} onChange={e => setNote(e.target.value)} placeholder="Catatan pemeriksaan rekening koran..." className="mt-1.5 w-full px-4 py-2.5 border rounded-xl text-sm" />
          </div>
        </div>
      </form>
    </div>
  );
}
