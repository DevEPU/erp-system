"use client";

import { useState, useEffect } from "react";
import { Save, Settings, FileCode, CheckCircle2, Layers } from "lucide-react";
import api from "@/lib/api";
import StatusModal from "@/components/ui/StatusModal";
import { useStatusModal } from "@/hooks/useStatusModal";

export default function GLTemplatePage() {
  const [activeTab, setActiveTab] = useState<"mappings" | "templates">("mappings");
  const [mappings, setMappings] = useState<any[]>([]);
  const [templates, setTemplates] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const { isOpen, type, title, message, onConfirm, showSuccess, showError, closeModal, isLoading, setIsLoading } = useStatusModal();

  const fetchData = async () => {
    setLoading(true);
    try {
      const [mapRes, tplRes, accRes] = await Promise.all([
        api.express.get("/gl/mappings"),
        api.express.get("/gl/templates"),
        api.express.get("/gl/accounts", { is_header: 0, active_only: 1 })
      ]);
      setMappings(mapRes.data.data || []);
      setTemplates(tplRes.data.data || []);
      setAccounts(accRes.data.data || []);
    } catch (e: any) {
      showError("Error", e.response?.data?.message || e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, []);

  const handleMappingChange = (key: string, coaId: string) => {
    setMappings(prev => prev.map(m => m.mapping_key === key ? { ...m, coa_id: coaId ? Number(coaId) : null } : m));
  };

  const handleSaveMappings = async () => {
    setIsLoading(true);
    try {
      await api.express.put("/gl/mappings", {
        mappings: mappings.map(m => ({ mapping_key: m.mapping_key, coa_id: m.coa_id }))
      });
      showSuccess("Berhasil", "Mapping akun COA default untuk Jurnal Otomatis berhasil disimpan.");
      fetchData();
    } catch (err: any) {
      showError("Gagal", err.response?.data?.message || err.message);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="p-6 min-h-[85vh]">
      <StatusModal isOpen={isOpen} type={type} title={title} message={message} onConfirm={onConfirm} onClose={closeModal} isLoading={isLoading} />

      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 mb-8">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-indigo-600 rounded-2xl shadow-lg shadow-indigo-200"><Settings className="text-white" size={28} /></div>
          <div>
            <h1 className="text-3xl font-black text-gray-900">G.L. <span className="text-indigo-600">Template & Mapping Akun</span></h1>
            <p className="text-gray-500 text-sm">Atur akun COA default yang digunakan oleh mesin Jurnal Otomatis di seluruh modul.</p>
          </div>
        </div>
        {activeTab === "mappings" && (
          <button onClick={handleSaveMappings} className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-3.5 rounded-2xl font-black text-sm shadow-lg">
            <Save size={18} /> Simpan Mapping Akun
          </button>
        )}
      </div>

      <div className="flex gap-2 mb-6">
        <button onClick={() => setActiveTab("mappings")} className={`px-5 py-2.5 rounded-xl font-bold text-sm transition-all ${activeTab === "mappings" ? "bg-indigo-600 text-white shadow" : "bg-white text-gray-600 border"}`}>
          Mapping Akun Jurnal Otomatis
        </button>
        <button onClick={() => setActiveTab("templates")} className={`px-5 py-2.5 rounded-xl font-bold text-sm transition-all ${activeTab === "templates" ? "bg-indigo-600 text-white shadow" : "bg-white text-gray-600 border"}`}>
          Template Posting Jurnal ({templates.length})
        </button>
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl p-12 text-center text-gray-400">Memuat konfigurasi GL...</div>
      ) : activeTab === "mappings" ? (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Modul</th>
                <th className="px-6 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Peran Akun</th>
                <th className="px-6 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Keterangan</th>
                <th className="px-6 py-3.5 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest w-80">Akun COA Terhubung</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {mappings.map(m => (
                <tr key={m.mapping_key} className="hover:bg-gray-50">
                  <td className="px-6 py-3.5 text-xs font-bold text-indigo-700">{m.module}</td>
                  <td className="px-6 py-3.5 font-bold text-sm text-gray-900">{m.label}<div className="text-[11px] font-mono text-gray-400">{m.mapping_key}</div></td>
                  <td className="px-6 py-3.5 text-xs text-gray-500">{m.description}</td>
                  <td className="px-6 py-3.5">
                    <select value={m.coa_id || ""} onChange={e => handleMappingChange(m.mapping_key, e.target.value)}
                      className="w-full px-3 py-2 border rounded-xl text-sm font-semibold bg-white">
                      <option value="">-- Pilih COA --</option>
                      {accounts.map(a => <option key={a.id} value={a.id}>{a.code} - {a.name} ({a.type})</option>)}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {templates.map(t => (
            <div key={t.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
              <div className="flex justify-between items-start">
                <div>
                  <span className="text-xs font-mono font-bold text-indigo-600">{t.code} • {t.module}</span>
                  <h3 className="text-lg font-black text-gray-900 mt-1">{t.name}</h3>
                  <p className="text-xs text-gray-500 mt-0.5">{t.description}</p>
                </div>
                <span className="px-2.5 py-1 bg-emerald-50 text-emerald-700 rounded-full text-xs font-bold flex items-center gap-1">
                  <CheckCircle2 size={13} /> Aktif
                </span>
              </div>
              <div className="border-t pt-3 space-y-2">
                {(t.lines || []).map((l: any, idx: number) => (
                  <div key={idx} className="flex items-center justify-between text-xs bg-gray-50 px-3 py-2 rounded-lg">
                    <span className="font-semibold text-gray-700">{l.label}</span>
                    <span className={`px-2 py-0.5 rounded font-black ${l.side === "Debit" ? "bg-emerald-100 text-emerald-700" : "bg-blue-100 text-blue-700"}`}>
                      {l.side.toUpperCase()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
