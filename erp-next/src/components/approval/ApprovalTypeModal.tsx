"use client";

import { useState, useEffect } from "react";
import { X, Save, AlertCircle, Database, Sparkles } from "lucide-react";
import api from "@/lib/api";

type ApprovalType = {
  id?: number;
  approval_code: string;
  approval_name: string;
  target_table?: string | null;
  model_class?: string | null;
  ref_column?: string | null;
  amount_column?: string | null;
  date_column?: string | null;
  status_column?: string | null;
  pending_status?: string | null;
  approved_status?: string | null;
  rejected_status?: string | null;
  auto_trigger?: number | boolean;
  trigger_on?: string | null;
  summary_columns?: string | null;
};

type DBTableSchema = {
  name: string;
  columns: { name: string; type: string }[];
};

type ApprovalTypeModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  typeToEdit?: ApprovalType | null;
};

export default function ApprovalTypeModal({
  isOpen,
  onClose,
  onSuccess,
  typeToEdit,
}: ApprovalTypeModalProps) {
  const [formData, setFormData] = useState<ApprovalType>({
    approval_code: "",
    approval_name: "",
    target_table: "",
    model_class: "",
    ref_column: "id",
    amount_column: "",
    date_column: "created_at",
    status_column: "status",
    pending_status: "Waiting for Approval",
    approved_status: "Approved",
    rejected_status: "Rejected",
    auto_trigger: true,
    trigger_on: "create",
    summary_columns: "",
  });

  const [tables, setTables] = useState<DBTableSchema[]>([]);
  const [loadingSchema, setLoadingSchema] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setError(null);
      fetchTablesSchema();
      if (typeToEdit) {
        setFormData({
          ...typeToEdit,
          target_table: typeToEdit.target_table || "",
          model_class: typeToEdit.model_class || "",
          ref_column: typeToEdit.ref_column || "id",
          amount_column: typeToEdit.amount_column || "",
          date_column: typeToEdit.date_column || "created_at",
          status_column: typeToEdit.status_column || "status",
          pending_status: typeToEdit.pending_status || "Waiting for Approval",
          approved_status: typeToEdit.approved_status || "Approved",
          rejected_status: typeToEdit.rejected_status || "Rejected",
          auto_trigger: typeToEdit.auto_trigger !== undefined ? Boolean(typeToEdit.auto_trigger) : false,
          trigger_on: typeToEdit.trigger_on || "create",
          summary_columns: typeToEdit.summary_columns || "",
        });
      } else {
        setFormData({
          approval_code: "",
          approval_name: "",
          target_table: "",
          model_class: "",
          ref_column: "id",
          amount_column: "",
          date_column: "created_at",
          status_column: "status",
          pending_status: "Waiting for Approval",
          approved_status: "Approved",
          rejected_status: "Rejected",
          auto_trigger: true,
          trigger_on: "create",
          summary_columns: "",
        });
      }
    }
  }, [isOpen, typeToEdit]);

  const fetchTablesSchema = async () => {
    setLoadingSchema(true);
    try {
      const res = await api.get("/approval-types/tables");
      setTables(res.data?.tables || []);
    } catch (e) {
      console.error("Failed to load DB schema:", e);
    } finally {
      setLoadingSchema(false);
    }
  };

  const selectedTableObj = tables.find((t) => t.name === formData.target_table);
  const availableCols = selectedTableObj?.columns || [];

  const handleTableSelect = (tableName: string) => {
    const tbl = tables.find((t) => t.name === tableName);
    const colNames = (tbl?.columns || []).map((c) => c.name);

    // Smart column auto-detection
    const guessRef =
      colNames.find((c) =>
        ["reference", "reference_code", "pro_code", "no_budgeting", "request_number", "no_po_customer", "code", "name", "title"].includes(c),
      ) || "id";
    const guessDate =
      colNames.find((c) => ["date", "doc_date", "start_date", "tanggal_po", "created_at"].includes(c)) ||
      (colNames.includes("created_at") ? "created_at" : "");
    const guessAmount =
      colNames.find((c) => ["grandtotal", "grand_total", "total_amount", "amount", "target_qty", "total"].includes(c)) || "";
    const guessStatus = colNames.includes("status") ? "status" : "";

    setFormData((prev) => ({
      ...prev,
      target_table: tableName,
      ref_column: guessRef,
      date_column: guessDate,
      amount_column: guessAmount,
      status_column: guessStatus,
      auto_trigger: tableName ? true : false,
    }));
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const payload = {
        ...formData,
        target_table: formData.target_table || null,
        amount_column: formData.amount_column || null,
        summary_columns: formData.summary_columns || null,
        auto_trigger: formData.auto_trigger ? 1 : 0,
      };

      if (typeToEdit?.id) {
        await api.put(`/approval-types/${typeToEdit.id}`, payload);
      } else {
        await api.post("/approval-types", payload);
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || "Failed to save type.");
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl w-full max-w-2xl max-h-[92vh] shadow-2xl overflow-hidden flex flex-col">
        <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
          <div>
            <h2 className="text-xl font-bold text-gray-800">
              {typeToEdit ? "Edit Approval Type" : "Add Approval Type"}
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Hubungkan tipe approval ke tabel database agar bekerja otomatis tanpa coding manual.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-gray-100 rounded-full transition-colors text-gray-500"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 overflow-y-auto">
          {error && (
            <div className="bg-red-50 text-red-600 p-4 rounded-xl text-sm flex items-start gap-2">
              <AlertCircle size={18} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-sm font-semibold text-gray-700">
                Approval Code <span className="text-red-500">*</span>
              </label>
              <input
                name="approval_code"
                value={formData.approval_code}
                onChange={handleChange}
                required
                className="w-full px-4 py-2 rounded-xl border border-gray-200 focus:ring-2 focus:ring-emerald-500 outline-none transition-all text-sm"
                placeholder="misal: WO / ADJ / STO"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-semibold text-gray-700">
                Type Name <span className="text-red-500">*</span>
              </label>
              <input
                name="approval_name"
                value={formData.approval_name}
                onChange={handleChange}
                required
                className="w-full px-4 py-2 rounded-xl border border-gray-200 focus:ring-2 focus:ring-emerald-500 outline-none transition-all text-sm"
                placeholder="misal: Work Order Approval"
              />
            </div>
          </div>

          {/* Dynamic Engine Metadata Section */}
          <div className="bg-emerald-50/50 border border-emerald-100 rounded-2xl p-4 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
                <Database size={16} className="text-emerald-600" />
                <span>Konfigurasi Otomatis (Dynamic Approval Engine)</span>
              </div>
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                <Sparkles size={11} /> Auto-Detect
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-gray-600 uppercase tracking-wider">
                  Tabel Sumber Database
                </label>
                <select
                  name="target_table"
                  value={formData.target_table || ""}
                  onChange={(e) => handleTableSelect(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-sm font-medium focus:ring-2 focus:ring-emerald-500 outline-none"
                >
                  <option value="">
                    {loadingSchema ? "Memuat tabel..." : "-- Manual / Pilih Tabel --"}
                  </option>
                  {tables.map((t) => (
                    <option key={t.name} value={t.name}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-gray-600 uppercase tracking-wider">
                  Kapan Approval Dipicu?
                </label>
                <select
                  name="trigger_on"
                  value={formData.trigger_on || "create"}
                  onChange={handleChange}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-sm font-medium focus:ring-2 focus:ring-emerald-500 outline-none"
                >
                  <option value="create">Saat Data Baru Dibuat (Create)</option>
                  <option value="create_or_update">Saat Create &amp; Edit (Update)</option>
                  <option value="manual">Manual / Custom Controller</option>
                </select>
              </div>
            </div>

            {formData.target_table && (
              <>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-gray-500 uppercase">Kolom Nomor/Ref</label>
                    <select
                      name="ref_column"
                      value={formData.ref_column || "id"}
                      onChange={handleChange}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-semibold"
                    >
                      <option value="id">id</option>
                      {availableCols.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-gray-500 uppercase">Kolom Status</label>
                    <select
                      name="status_column"
                      value={formData.status_column || ""}
                      onChange={handleChange}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-semibold"
                    >
                      <option value="">(Tidak Ada)</option>
                      {availableCols.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-gray-500 uppercase">Kolom Nominal/Qty</label>
                    <select
                      name="amount_column"
                      value={formData.amount_column || ""}
                      onChange={handleChange}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-semibold"
                    >
                      <option value="">(Default 0)</option>
                      {availableCols.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-gray-500 uppercase">Kolom Tanggal</label>
                    <select
                      name="date_column"
                      value={formData.date_column || ""}
                      onChange={handleChange}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-semibold"
                    >
                      <option value="created_at">created_at</option>
                      {availableCols.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-gray-500 uppercase">Status Pending</label>
                    <input
                      name="pending_status"
                      value={formData.pending_status || ""}
                      onChange={handleChange}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-semibold"
                      placeholder="Waiting for Approval"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-gray-500 uppercase">Status Approved</label>
                    <input
                      name="approved_status"
                      value={formData.approved_status || ""}
                      onChange={handleChange}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-semibold"
                      placeholder="Approved"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-gray-500 uppercase">Status Rejected</label>
                    <input
                      name="rejected_status"
                      value={formData.rejected_status || ""}
                      onChange={handleChange}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-semibold"
                      placeholder="Rejected"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2.5 pt-1 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={Boolean(formData.auto_trigger)}
                    onChange={(e) =>
                      setFormData((p) => ({ ...p, auto_trigger: e.target.checked }))
                    }
                    className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-gray-300"
                  />
                  <span className="text-xs font-bold text-gray-700">
                    Aktifkan Auto-Trigger otomatis saat ada data tersimpan ke tabel{" "}
                    <code className="bg-white px-1.5 py-0.5 rounded border border-emerald-200 text-emerald-700">
                      {formData.target_table}
                    </code>
                  </span>
                </label>
              </>
            )}
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-gray-100 mt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 rounded-xl text-gray-600 hover:bg-gray-100 font-medium transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex items-center gap-2 bg-emerald-600 text-white px-5 py-2 rounded-xl font-medium hover:bg-emerald-700 disabled:opacity-70 transition-all shadow-sm active:scale-95"
            >
              {submitting ? (
                "Saving..."
              ) : (
                <>
                  <Save size={18} /> Save
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
