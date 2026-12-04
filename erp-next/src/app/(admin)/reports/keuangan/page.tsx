"use client";

import { useState, useEffect } from "react";
import { Landmark, TrendingUp, Scale, BookOpen, Calculator, ArrowDownUp, Printer, Filter, CheckCircle2, AlertCircle } from "lucide-react";
import api from "@/lib/api";
import StatCard from "@/components/ui/StatCard";

export default function LaporanKeuanganPage() {
  const [activeTab, setActiveTab] = useState<"pnl" | "balance" | "ledger" | "trial" | "cashflow" | "ratios">("pnl");
  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-01-01`;
  });
  const [endDate, setEndDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [departmentId, setDepartmentId] = useState("");
  const [departments, setDepartments] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [overview, setOverview] = useState<any>(null);
  const [ledgerData, setLedgerData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const fetchOverview = async () => {
    setLoading(true);
    try {
      const res = await api.express.get("/reports/financial", {
        start_date: startDate,
        end_date: endDate,
        department_id: departmentId || undefined
      });
      setOverview(res.data.data);
    } catch { setOverview(null); }
    finally { setLoading(false); }
  };

  const fetchLedger = async (accId: string) => {
    if (!accId) return;
    try {
      const res = await api.express.get("/gl/ledger", { account_id: accId, start_date: startDate, end_date: endDate });
      setLedgerData(res.data.data);
    } catch { setLedgerData(null); }
  };

  useEffect(() => {
    Promise.all([
      api.express.get("/departments"),
      api.express.get("/gl/accounts", { is_header: 0, active_only: 1 })
    ]).then(([dRes, aRes]) => {
      setDepartments(dRes.data.data || []);
      const accs = aRes.data.data || [];
      setAccounts(accs);
      if (accs.length > 0) setSelectedAccountId(String(accs[0].id));
    }).catch(() => {});
    fetchOverview();
  }, []);

  useEffect(() => {
    if (activeTab === "ledger" && selectedAccountId) {
      fetchLedger(selectedAccountId);
    }
  }, [activeTab, selectedAccountId, startDate, endDate]);

  const pnl = overview?.profit_loss;
  const bs = overview?.balance_sheet;
  const tb = overview?.trial_balance;
  const cf = overview?.cash_flow;
  const ratios = overview?.ratios;

  const fmt = (n: any) => `Rp ${Number(n || 0).toLocaleString("id-ID")}`;

  return (
    <div className="p-6 min-h-[85vh] space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-indigo-600 rounded-2xl shadow-lg shadow-indigo-200"><Landmark className="text-white" size={28} /></div>
          <div>
            <h1 className="text-3xl font-black text-gray-900">Laporan <span className="text-indigo-600">Keuangan & Buku Besar</span></h1>
            <p className="text-gray-500 text-sm">Laba Rugi, Neraca, Buku Besar, Neraca Saldo, Arus Kas & Rasio Keuangan langsung dari Jurnal Otomatis.</p>
          </div>
        </div>
        <button onClick={() => window.print()} className="flex items-center gap-2 px-5 py-3 bg-gray-900 text-white rounded-2xl font-bold text-sm shadow">
          <Printer size={16} /> Cetak Laporan
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border p-5 flex flex-wrap gap-4 items-end">
        <div><label className="text-xs font-bold uppercase text-gray-500">Dari Tanggal</label><input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className="mt-1 block px-3.5 py-2 border rounded-xl text-sm" /></div>
        <div><label className="text-xs font-bold uppercase text-gray-500">Sampai Tanggal</label><input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} className="mt-1 block px-3.5 py-2 border rounded-xl text-sm" /></div>
        <div>
          <label className="text-xs font-bold uppercase text-gray-500">Departemen (Opsional)</label>
          <select value={departmentId} onChange={e => setDepartmentId(e.target.value)} className="mt-1 block px-3.5 py-2 border rounded-xl text-sm">
            <option value="">Semua Departemen</option>
            {departments.map(d => <option key={d.id} value={d.id}>{d.department_name}</option>)}
          </select>
        </div>
        <button onClick={() => { fetchOverview(); if (activeTab === "ledger") fetchLedger(selectedAccountId); }}
          className="flex items-center gap-2 px-5 py-2.5 bg-indigo-600 text-white rounded-xl font-bold text-sm">
          <Filter size={15} /> Hitung Ulang Laporan
        </button>
      </div>

      {/* Top Executive KPI Cards */}
      {pnl && bs && (
        <div className="flex flex-wrap gap-4">
          <StatCard icon={<TrendingUp size={20} />} iconBgColor="bg-blue-50" iconColor="text-blue-600" label="PENJUALAN BERSIH" value={fmt(pnl.summary.total_revenue)} />
          <StatCard icon={<TrendingUp size={20} />} iconBgColor="bg-amber-50" iconColor="text-amber-600" label="LABA KOTOR" value={fmt(pnl.summary.gross_profit)} />
          <StatCard icon={<TrendingUp size={20} />} iconBgColor={pnl.summary.net_income >= 0 ? "bg-emerald-50" : "bg-rose-50"} iconColor={pnl.summary.net_income >= 0 ? "text-emerald-600" : "text-rose-600"} label="LABA / RUGI BERSIH" value={fmt(pnl.summary.net_income)} />
          <StatCard icon={<Scale size={20} />} iconBgColor="bg-indigo-50" iconColor="text-indigo-600" label="TOTAL ASET (NERACA)" value={fmt(bs.summary.total_assets)} />
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: "pnl", label: "Laba Rugi (Profit & Loss)", icon: TrendingUp },
          { key: "balance", label: "Neraca (Balance Sheet)", icon: Scale },
          { key: "ledger", label: "Buku Besar (General Ledger)", icon: BookOpen },
          { key: "trial", label: "Neraca Saldo (Trial Balance)", icon: ArrowDownUp },
          { key: "cashflow", label: "Arus Kas (Cash Flow)", icon: Landmark },
          { key: "ratios", label: "Rasio Keuangan", icon: Calculator }
        ].map(t => {
          const Icon = t.icon;
          return (
            <button key={t.key} onClick={() => setActiveTab(t.key as any)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-sm transition-all ${activeTab === t.key ? "bg-indigo-600 text-white shadow" : "bg-white border text-gray-600 hover:bg-gray-50"}`}>
              <Icon size={15} /> {t.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border p-12 text-center text-gray-400 font-semibold">Menyusun laporan keuangan dari Buku Besar...</div>
      ) : (
        <>
          {/* TAB 1: LABA RUGI */}
          {activeTab === "pnl" && pnl && (
            <div className="bg-white rounded-3xl border shadow-sm p-8 space-y-6">
              <div className="border-b pb-4 flex justify-between items-center">
                <div>
                  <h2 className="text-xl font-black text-gray-900">Laporan Laba Rugi (Income Statement)</h2>
                  <p className="text-xs text-gray-500">Periode: {startDate} s/d {endDate}</p>
                </div>
                <div className="text-right">
                  <span className="text-xs text-gray-500">Margin Laba Bersih:</span>
                  <div className="text-lg font-black text-indigo-700">{pnl.summary.net_margin_pct}%</div>
                </div>
              </div>

              <div className="space-y-6">
                {/* Revenue */}
                <div>
                  <h3 className="text-xs font-black uppercase tracking-widest text-blue-700 mb-2">1. Pendapatan Usaha</h3>
                  <div className="divide-y border rounded-2xl overflow-hidden">
                    {pnl.sections.revenue.length === 0 ? <div className="p-4 text-sm text-gray-400">Belum ada pendapatan tercatat pada periode ini.</div> :
                     pnl.sections.revenue.map((r: any) => (
                      <div key={r.id} className="px-5 py-3 flex justify-between text-sm">
                        <span><b className="font-mono text-gray-500 mr-2">{r.code}</b>{r.name}</span>
                        <span className="font-mono font-bold">{fmt(r.amount)}</span>
                      </div>
                    ))}
                    <div className="px-5 py-3 bg-blue-50/70 flex justify-between font-black text-sm text-blue-900">
                      <span>Total Pendapatan Usaha Bersih</span>
                      <span className="font-mono">{fmt(pnl.summary.total_revenue)}</span>
                    </div>
                  </div>
                </div>

                {/* COGS */}
                <div>
                  <h3 className="text-xs font-black uppercase tracking-widest text-orange-700 mb-2">2. Harga Pokok Penjualan (HPP / COGS)</h3>
                  <div className="divide-y border rounded-2xl overflow-hidden">
                    {pnl.sections.cogs.length === 0 ? <div className="p-4 text-sm text-gray-400">Belum ada beban HPP / selisih stok tercatat.</div> :
                     pnl.sections.cogs.map((r: any) => (
                      <div key={r.id} className="px-5 py-3 flex justify-between text-sm">
                        <span><b className="font-mono text-gray-500 mr-2">{r.code}</b>{r.name}</span>
                        <span className="font-mono font-bold">{fmt(r.amount)}</span>
                      </div>
                    ))}
                    <div className="px-5 py-3 bg-orange-50/70 flex justify-between font-black text-sm text-orange-900">
                      <span>Total Harga Pokok Penjualan</span>
                      <span className="font-mono">{fmt(pnl.summary.total_cogs)}</span>
                    </div>
                  </div>
                </div>

                {/* Gross Profit Highlight */}
                <div className="p-5 bg-amber-50 rounded-2xl border border-amber-200 flex justify-between items-center font-black text-amber-900">
                  <span>LABA KOTOR (Gross Profit • {pnl.summary.gross_margin_pct}%)</span>
                  <span className="text-xl font-mono">{fmt(pnl.summary.gross_profit)}</span>
                </div>

                {/* Operating Expenses */}
                <div>
                  <h3 className="text-xs font-black uppercase tracking-widest text-rose-700 mb-2">3. Beban Operasional</h3>
                  <div className="divide-y border rounded-2xl overflow-hidden">
                    {pnl.sections.operating_expenses.length === 0 ? <div className="p-4 text-sm text-gray-400">Belum ada beban operasional tercatat pada periode ini.</div> :
                     pnl.sections.operating_expenses.map((r: any) => (
                      <div key={r.id} className="px-5 py-3 flex justify-between text-sm">
                        <span><b className="font-mono text-gray-500 mr-2">{r.code}</b>{r.name}</span>
                        <span className="font-mono font-bold">{fmt(r.amount)}</span>
                      </div>
                    ))}
                    <div className="px-5 py-3 bg-rose-50/70 flex justify-between font-black text-sm text-rose-900">
                      <span>Total Beban Operasional</span>
                      <span className="font-mono">{fmt(pnl.summary.total_operating_expenses)}</span>
                    </div>
                  </div>
                </div>

                {/* Other Income / Expense */}
                {(pnl.sections.other_income.length > 0 || pnl.sections.other_expenses.length > 0) && (
                  <div>
                    <h3 className="text-xs font-black uppercase tracking-widest text-gray-600 mb-2">4. Pendapatan & Beban Lain-Lain</h3>
                    <div className="divide-y border rounded-2xl overflow-hidden">
                      {pnl.sections.other_income.map((r: any) => (
                        <div key={`oi-${r.id}`} className="px-5 py-3 flex justify-between text-sm text-emerald-700">
                          <span><b className="font-mono mr-2">{r.code}</b>{r.name} (+)</span>
                          <span className="font-mono font-bold">{fmt(r.amount)}</span>
                        </div>
                      ))}
                      {pnl.sections.other_expenses.map((r: any) => (
                        <div key={`oe-${r.id}`} className="px-5 py-3 flex justify-between text-sm text-rose-700">
                          <span><b className="font-mono mr-2">{r.code}</b>{r.name} (-)</span>
                          <span className="font-mono font-bold">({fmt(r.amount)})</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Net Income Highlight */}
                <div className={`p-6 rounded-2xl flex justify-between items-center font-black text-white ${pnl.summary.net_income >= 0 ? "bg-emerald-600" : "bg-rose-600"}`}>
                  <div>
                    <div className="text-xs uppercase opacity-80">Hasil Akhir Periode {startDate} — {endDate}</div>
                    <div className="text-xl">LABA / (RUGI) BERSIH</div>
                  </div>
                  <div className="text-3xl font-mono">{fmt(pnl.summary.net_income)}</div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: NERACA */}
          {activeTab === "balance" && bs && (
            <div className="bg-white rounded-3xl border shadow-sm p-8 space-y-6">
              <div className="border-b pb-4 flex justify-between items-center">
                <div>
                  <h2 className="text-xl font-black text-gray-900">Neraca (Balance Sheet)</h2>
                  <p className="text-xs text-gray-500">Posisi Keuangan per tanggal {bs.as_of_date}</p>
                </div>
                <span className={`px-3.5 py-1.5 rounded-full text-xs font-black flex items-center gap-1.5 ${bs.summary.is_balanced ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
                  {bs.summary.is_balanced ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
                  {bs.summary.is_balanced ? "NERACA SEIMBANG (BALANCED)" : "TIDAK SEIMBANG"}
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                <div>
                  <h3 className="text-xs font-black uppercase tracking-widest text-emerald-700 mb-3">ASET (AKTIVA)</h3>
                  <div className="border rounded-2xl divide-y overflow-hidden">
                    {bs.sections.assets.map((r: any) => (
                      <div key={r.id} className="px-4 py-3 flex justify-between text-sm">
                        <span><b className="font-mono text-gray-500 mr-2">{r.code}</b>{r.name}</span>
                        <span className="font-mono font-bold">{fmt(r.amount)}</span>
                      </div>
                    ))}
                    <div className="px-4 py-3.5 bg-emerald-50 flex justify-between font-black text-emerald-900">
                      <span>TOTAL ASET</span>
                      <span className="font-mono">{fmt(bs.summary.total_assets)}</span>
                    </div>
                  </div>
                </div>

                <div className="space-y-6">
                  <div>
                    <h3 className="text-xs font-black uppercase tracking-widest text-amber-700 mb-3">KEWAJIBAN (PASIVA)</h3>
                    <div className="border rounded-2xl divide-y overflow-hidden">
                      {bs.sections.liabilities.length === 0 ? <div className="p-4 text-sm text-gray-400">Tidak ada saldo kewajiban.</div> :
                       bs.sections.liabilities.map((r: any) => (
                        <div key={r.id} className="px-4 py-3 flex justify-between text-sm">
                          <span><b className="font-mono text-gray-500 mr-2">{r.code}</b>{r.name}</span>
                          <span className="font-mono font-bold">{fmt(r.amount)}</span>
                        </div>
                      ))}
                      <div className="px-4 py-3 bg-amber-50 flex justify-between font-black text-amber-900 text-sm">
                        <span>Total Kewajiban</span>
                        <span className="font-mono">{fmt(bs.summary.total_liabilities)}</span>
                      </div>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-xs font-black uppercase tracking-widest text-purple-700 mb-3">EKUITAS (MODAL)</h3>
                    <div className="border rounded-2xl divide-y overflow-hidden">
                      {bs.sections.equity.map((r: any) => (
                        <div key={r.code} className="px-4 py-3 flex justify-between text-sm">
                          <span><b className="font-mono text-gray-500 mr-2">{r.code}</b>{r.name}</span>
                          <span className="font-mono font-bold">{fmt(r.amount)}</span>
                        </div>
                      ))}
                      <div className="px-4 py-3 bg-purple-50 flex justify-between font-black text-purple-900 text-sm">
                        <span>Total Ekuitas</span>
                        <span className="font-mono">{fmt(bs.summary.total_equity)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="p-4 bg-indigo-600 text-white rounded-2xl flex justify-between font-black">
                    <span>TOTAL KEWAJIBAN + EKUITAS</span>
                    <span className="font-mono">{fmt(bs.summary.total_liabilities_and_equity)}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: BUKU BESAR */}
          {activeTab === "ledger" && (
            <div className="space-y-4">
              <div className="bg-white rounded-2xl border p-5">
                <label className="text-xs font-black uppercase text-gray-500">Pilih Akun COA untuk Ditampilkan</label>
                <select value={selectedAccountId} onChange={e => setSelectedAccountId(e.target.value)} className="mt-1.5 w-full md:w-1/2 block px-4 py-2.5 border rounded-xl text-sm font-bold">
                  {accounts.map(a => <option key={a.id} value={a.id}>{a.code} - {a.name} ({a.type})</option>)}
                </select>
              </div>
              {ledgerData && (
                <div className="bg-white rounded-2xl border shadow-sm overflow-hidden">
                  <div className="p-5 bg-indigo-50 flex flex-wrap justify-between items-center gap-4 border-b">
                    <div>
                      <span className="font-mono text-xs font-bold text-indigo-600">{ledgerData.account.code}</span>
                      <h3 className="text-xl font-black text-gray-900">{ledgerData.account.name}</h3>
                    </div>
                    <div className="flex gap-6 text-right">
                      <div><div className="text-[10px] font-black text-gray-400 uppercase">Saldo Awal</div><div className="font-mono font-bold">{fmt(ledgerData.opening_balance)}</div></div>
                      <div><div className="text-[10px] font-black text-gray-400 uppercase">Total Debit</div><div className="font-mono font-bold text-emerald-700">{fmt(ledgerData.total_debit)}</div></div>
                      <div><div className="text-[10px] font-black text-gray-400 uppercase">Total Kredit</div><div className="font-mono font-bold text-blue-700">{fmt(ledgerData.total_credit)}</div></div>
                      <div><div className="text-[10px] font-black text-gray-400 uppercase">Saldo Akhir</div><div className="font-mono font-black text-indigo-700 text-lg">{fmt(ledgerData.closing_balance)}</div></div>
                    </div>
                  </div>
                  <table className="min-w-full divide-y divide-gray-200">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-5 py-3 text-left text-[10px] font-black text-gray-400 uppercase">Tanggal</th>
                        <th className="px-5 py-3 text-left text-[10px] font-black text-gray-400 uppercase">No. Jurnal</th>
                        <th className="px-5 py-3 text-left text-[10px] font-black text-gray-400 uppercase">Keterangan</th>
                        <th className="px-5 py-3 text-right text-[10px] font-black text-gray-400 uppercase">Debit</th>
                        <th className="px-5 py-3 text-right text-[10px] font-black text-gray-400 uppercase">Kredit</th>
                        <th className="px-5 py-3 text-right text-[10px] font-black text-gray-400 uppercase">Saldo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      <tr className="bg-slate-50 font-bold">
                        <td colSpan={5} className="px-5 py-3 text-sm">Saldo Awal ({startDate})</td>
                        <td className="px-5 py-3 text-right font-mono text-sm">{fmt(ledgerData.opening_balance)}</td>
                      </tr>
                      {ledgerData.movements.map((m: any) => (
                        <tr key={m.id}>
                          <td className="px-5 py-3 text-sm font-mono">{m.date}</td>
                          <td className="px-5 py-3 text-sm font-mono font-bold text-indigo-700">{m.reference}</td>
                          <td className="px-5 py-3 text-sm">{m.line_description || m.header_description}</td>
                          <td className="px-5 py-3 text-right font-mono text-sm text-emerald-700">{m.debit > 0 ? fmt(m.debit) : "-"}</td>
                          <td className="px-5 py-3 text-right font-mono text-sm text-blue-700">{m.credit > 0 ? fmt(m.credit) : "-"}</td>
                          <td className="px-5 py-3 text-right font-mono text-sm font-bold">{fmt(m.running_balance)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: NERACA SALDO */}
          {activeTab === "trial" && tb && (
            <div className="bg-white rounded-3xl border shadow-sm overflow-hidden">
              <div className="p-6 border-b flex justify-between items-center">
                <div><h2 className="text-xl font-black">Neraca Saldo (Trial Balance)</h2><p className="text-xs text-gray-500">Periode {startDate} s/d {endDate}</p></div>
                <span className={`px-3 py-1 rounded-full text-xs font-black ${tb.totals.is_balanced ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
                  {tb.totals.is_balanced ? "SEIMBANG (DEBIT = KREDIT)" : "TIDAK SEIMBANG"}
                </span>
              </div>
              <table className="min-w-full divide-y divide-gray-200 text-sm">
                <thead className="bg-gray-50 text-[10px] font-black text-gray-400 uppercase">
                  <tr>
                    <th className="px-4 py-3 text-left">Kode</th>
                    <th className="px-4 py-3 text-left">Nama Akun</th>
                    <th className="px-4 py-3 text-right">Mutasi Debit</th>
                    <th className="px-4 py-3 text-right">Mutasi Kredit</th>
                    <th className="px-4 py-3 text-right">Saldo Akhir Debit</th>
                    <th className="px-4 py-3 text-right">Saldo Akhir Kredit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {tb.items.map((r: any) => (
                    <tr key={r.id} className="hover:bg-gray-50">
                      <td className="px-4 py-3 font-mono font-bold text-indigo-600">{r.code}</td>
                      <td className="px-4 py-3 font-bold">{r.name}</td>
                      <td className="px-4 py-3 text-right font-mono">{fmt(r.mutation_debit)}</td>
                      <td className="px-4 py-3 text-right font-mono">{fmt(r.mutation_credit)}</td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-emerald-700">{r.ending_debit > 0 ? fmt(r.ending_debit) : "-"}</td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-blue-700">{r.ending_credit > 0 ? fmt(r.ending_credit) : "-"}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-indigo-50 font-black">
                  <tr>
                    <td colSpan={2} className="px-4 py-3.5 text-right">GRAND TOTAL</td>
                    <td className="px-4 py-3.5 text-right font-mono">{fmt(tb.totals.mutation_debit)}</td>
                    <td className="px-4 py-3.5 text-right font-mono">{fmt(tb.totals.mutation_credit)}</td>
                    <td className="px-4 py-3.5 text-right font-mono text-emerald-700">{fmt(tb.totals.ending_debit)}</td>
                    <td className="px-4 py-3.5 text-right font-mono text-blue-700">{fmt(tb.totals.ending_credit)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          {/* TAB 5: ARUS KAS */}
          {activeTab === "cashflow" && cf && (
            <div className="bg-white rounded-3xl border shadow-sm p-8 space-y-6">
              <h2 className="text-xl font-black border-b pb-4">Laporan Arus Kas (Cash Flow)</h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 rounded-2xl bg-gray-50"><div className="text-xs font-bold text-gray-500">Kas Awal Periode</div><div className="text-xl font-black font-mono mt-1">{fmt(cf.opening_cash)}</div></div>
                <div className="p-4 rounded-2xl bg-blue-50"><div className="text-xs font-bold text-blue-600">Arus Kas Bersih Operasional</div><div className="text-xl font-black font-mono mt-1 text-blue-900">{fmt(cf.summary?.net_operating)}</div></div>
                <div className="p-4 rounded-2xl bg-emerald-600 text-white"><div className="text-xs font-bold opacity-80">Saldo Kas & Bank Akhir</div><div className="text-xl font-black font-mono mt-1">{fmt(cf.summary?.ending_cash)}</div></div>
              </div>
              <div className="border rounded-2xl overflow-hidden">
                <table className="min-w-full divide-y divide-gray-200 text-sm">
                  <thead className="bg-gray-50 text-[10px] font-black text-gray-400 uppercase">
                    <tr><th className="px-4 py-3 text-left">Tanggal</th><th className="px-4 py-3 text-left">No. Jurnal</th><th className="px-4 py-3 text-left">Akun Kas/Bank</th><th className="px-4 py-3 text-left">Keterangan</th><th className="px-4 py-3 text-right">Arus Kas (+/-)</th></tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {(cf.operating || []).map((m: any, i: number) => (
                      <tr key={i}>
                        <td className="px-4 py-3 font-mono">{m.date}</td>
                        <td className="px-4 py-3 font-mono text-indigo-600 font-bold">{m.reference}</td>
                        <td className="px-4 py-3 font-bold">{m.cash_account}</td>
                        <td className="px-4 py-3">{m.description}</td>
                        <td className={`px-4 py-3 text-right font-mono font-bold ${m.amount >= 0 ? "text-emerald-700" : "text-rose-700"}`}>{fmt(m.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 6: RASIO KEUANGAN */}
          {activeTab === "ratios" && ratios && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {(ratios.ratios || []).map((r: any) => (
                <div key={r.id} className="bg-white rounded-2xl border shadow-sm p-6 space-y-3">
                  <span className="px-2.5 py-1 bg-indigo-50 text-indigo-700 rounded-full text-xs font-black">{r.code} • {r.category}</span>
                  <h3 className="text-lg font-black text-gray-900">{r.name}</h3>
                  <p className="text-xs text-gray-500">{r.formula_description}</p>
                  <div className="pt-3 border-t flex justify-between items-end">
                    <div className="text-3xl font-black text-indigo-700">{Number(r.actual_value || 0).toLocaleString("id-ID")}{r.unit}</div>
                    <div className="text-xs font-bold text-gray-500">Target: {r.target_value}{r.unit}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
