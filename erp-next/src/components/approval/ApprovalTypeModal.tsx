"use client";

import { useState, useEffect, useMemo } from "react";
import {
  X,
  Save,
  AlertCircle,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Layers,
  CheckCircle2,
  SlidersHorizontal,
} from "lucide-react";
import api from "@/lib/api";

type ApprovalType = {
  id?: number;
  approval_code: string;
  approval_name: string;
  menu_key?: string | null;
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

type ApprovalMenuPreset = {
  menu_key: string;
  module: string;
  label: string;
  description: string;
  approval_code: string;
  approval_name: string;
  target_table: string;
  ref_column: string;
  amount_column: string | null;
  date_column: string;
  status_column: string;
  pending_status: string;
  approved_status: string;
  rejected_status: string;
  trigger_on: string;
  auto_trigger: boolean;
  summary_columns: string;
  columns?: { name: string; type: string }[];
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

const EMPTY_FORM: ApprovalType = {
  approval_code: "",
  approval_name: "",
  menu_key: "",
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
};

export default function ApprovalTypeModal({
  isOpen,
  onClose,
  onSuccess,
  typeToEdit,
}: ApprovalTypeModalProps) {
  const [formData, setFormData] = useState<ApprovalType>(EMPTY_FORM);
  const [menus, setMenus] = useState<ApprovalMenuPreset[]>([]);
  const [tables, setTables] = useState<DBTableSchema[]>([]);
  const [loadingMenus, setLoadingMenus] = useState(false);
  const [loadingTables, setLoadingTables] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [isCustomMode, setIsCustomMode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setShowAdvanced(false);

    const init = async () => {
      setLoadingMenus(true);
      let loadedMenus: ApprovalMenuPreset[] = [];
      try {
        const res = await api.get("/approval-types/menus");
        loadedMenus = res.data?.menus || [];
        setMenus(loadedMenus);
      } catch (e) {
        console.error("Failed to load menu presets:", e);
      } finally {
        setLoadingMenus(false);
      }

      if (typeToEdit) {
        // Resolve matching preset by menu_key, approval_code, or target_table
        const matchedPreset =
          loadedMenus.find((m) => m.menu_key === typeToEdit.menu_key) ||
          loadedMenus.find(
            (m) =>
              m.approval_code.toLowerCase() ===
              (typeToEdit.approval_code || "").toLowerCase(),
          ) ||
          loadedMenus.find((m) => m.target_table === typeToEdit.target_table);

        const resolvedMenuKey =
          typeToEdit.menu_key || matchedPreset?.menu_key || (typeToEdit.target_table ? "__custom__" : "");

        setIsCustomMode(resolvedMenuKey === "__custom__");
        setFormData({
          ...EMPTY_FORM,
          ...typeToEdit,
          menu_key: resolvedMenuKey,
          target_table: typeToEdit.target_table || "",
          model_class: typeToEdit.model_class || "",
          ref_column: typeToEdit.ref_column || "id",
          amount_column: typeToEdit.amount_column || "",
          date_column: typeToEdit.date_column || "created_at",
          status_column: typeToEdit.status_column || "status",
          pending_status: typeToEdit.pending_status || "Waiting for Approval",
          approved_status: typeToEdit.approved_status || "Approved",
          rejected_status: typeToEdit.rejected_status || "Rejected",
          auto_trigger:
            typeToEdit.auto_trigger !== undefined
              ? Boolean(typeToEdit.auto_trigger)
              : false,
          trigger_on: typeToEdit.trigger_on || "create",
          summary_columns: typeToEdit.summary_columns || "",
        });
      } else {
        setIsCustomMode(false);
        setFormData(EMPTY_FORM);
      }
    };

    init();
  }, [isOpen, typeToEdit]);

  // Lazy-load raw database tables only if user enters custom mode or opens technical settings
  useEffect(() => {
    if ((showAdvanced || isCustomMode) && tables.length === 0 && !loadingTables) {
      setLoadingTables(true);
      api
        .get("/approval-types/tables")
        .then((res) => setTables(res.data?.tables || []))
        .catch((e) => console.error("Failed to load DB schema:", e))
        .finally(() => setLoadingTables(false));
    }
  }, [showAdvanced, isCustomMode, tables.length, loadingTables]);

  const groupedMenus = useMemo(() => {
    const groups: Record<string, ApprovalMenuPreset[]> = {};
    for (const item of menus) {
      if (!groups[item.module]) groups[item.module] = [];
      groups[item.module].push(item);
    }
    return Object.entries(groups);
  }, [menus]);

  const selectedPreset = useMemo(
    () => menus.find((m) => m.menu_key === formData.menu_key) || null,
    [menus, formData.menu_key],
  );

  const availableCols = useMemo(() => {
    if (selectedPreset && selectedPreset.target_table === formData.target_table && selectedPreset.columns) {
      return selectedPreset.columns;
    }
    return tables.find((t) => t.name === formData.target_table)?.columns || [];
  }, [selectedPreset, tables, formData.target_table]);

  const handleMenuSelect = (menuKey: string) => {
    if (!menuKey) {
      setIsCustomMode(false);
      setFormData((prev) => ({
        ...EMPTY_FORM,
        id: prev.id,
      }));
      return;
    }

    if (menuKey === "__custom__") {
      setIsCustomMode(true);
      setShowAdvanced(true);
      setFormData((prev) => ({
        ...prev,
        menu_key: "__custom__",
      }));
      return;
    }

    const preset = menus.find((m) => m.menu_key === menuKey);
    if (!preset) return;

    setIsCustomMode(false);
    setFormData((prev) => ({
      ...prev,
      menu_key: preset.menu_key,
      approval_code: preset.approval_code,
      approval_name: preset.approval_name,
      target_table: preset.target_table,
      model_class: prev.id ? prev.model_class : preset.approval_name,
      ref_column: preset.ref_column,
      amount_column: preset.amount_column || "",
      date_column: preset.date_column,
      status_column: preset.status_column,
      pending_status: preset.pending_status,
      approved_status: preset.approved_status,
      rejected_status: preset.rejected_status,
      trigger_on: preset.trigger_on,
      auto_trigger: preset.auto_trigger,
      summary_columns: preset.summary_columns,
    }));
  };

  const handleTableSelect = (tableName: string) => {
    const tbl = tables.find((t) => t.name === tableName);
    const colNames = (tbl?.columns || []).map((c) => c.name);

    const guessRef =
      colNames.find((c) =>
        [
          "reference",
          "reference_code",
          "pro_code",
          "no_budgeting",
          "request_number",
          "no_po_customer",
          "product_name",
          "code",
          "name",
          "title",
        ].includes(c),
      ) || "id";
    const guessDate =
      colNames.find((c) =>
        ["date", "doc_date", "start_date", "tanggal_po", "created_at"].includes(c),
      ) || (colNames.includes("created_at") ? "created_at" : "");
    const guessAmount =
      colNames.find((c) =>
        ["grandtotal", "grand_total", "total_amount", "amount", "product_price", "target_qty", "total"].includes(c),
      ) || "";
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
      const cleanMenuKey =
        formData.menu_key && formData.menu_key !== "__custom__"
          ? formData.menu_key
          : null;

      const payload = {
        ...formData,
        menu_key: cleanMenuKey,
        target_table: formData.target_table || null,
        amount_column: formData.amount_column || null,
        status_column: formData.status_column || null,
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
              Pilih menu ERP yang ingin diberi alur approval — pengaturan teknis akan mengikuti otomatis.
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

          {/* Primary Menu Selector */}
          <div className="bg-emerald-50/60 border border-emerald-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-emerald-900 font-bold text-sm">
                <Layers size={16} className="text-emerald-600" />
                <span>Pilih Menu ERP</span>
              </div>
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                <Sparkles size={11} /> Otomatis Mengikuti
              </span>
            </div>

            <select
              name="menu_key"
              value={formData.menu_key || ""}
              onChange={(e) => handleMenuSelect(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-emerald-200 bg-white text-sm font-semibold text-gray-800 focus:ring-2 focus:ring-emerald-500 outline-none shadow-sm"
            >
              <option value="">
                {loadingMenus ? "Memuat daftar menu..." : "-- Pilih Menu ERP --"}
              </option>
              {groupedMenus.map(([moduleName, items]) => (
                <optgroup key={moduleName} label={`📁 ${moduleName}`}>
                  {items.map((m) => (
                    <option key={m.menu_key} value={m.menu_key}>
                      {m.label}
                    </option>
                  ))}
                </optgroup>
              ))}
              <optgroup label="⚙️ Lainnya">
                <option value="__custom__">Kustom / Manual (Konfigurasi Lanjutan)</option>
              </optgroup>
            </select>

            {selectedPreset && (
              <div className="bg-white/90 border border-emerald-100 rounded-xl p-3 space-y-2">
                <div className="flex items-start gap-2 text-xs text-gray-700">
                  <CheckCircle2 size={15} className="text-emerald-600 shrink-0 mt-0.5" />
                  <span>{selectedPreset.description}</span>
                </div>
                <div className="flex flex-wrap gap-2 text-[11px] font-medium text-gray-600 pl-5">
                  <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-100">
                    Pemicu:{" "}
                    {formData.trigger_on === "create_or_update"
                      ? "Saat Tambah & Edit"
                      : "Saat Tambah Data Baru"}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-slate-50 text-slate-600 border border-slate-200">
                    Alur Status: {formData.pending_status} → {formData.approved_status} /{" "}
                    {formData.rejected_status}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Readable Name & Code (auto-filled when Menu selected, editable anytime) */}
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
                placeholder="Otomatis terisi saat memilih menu"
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
                placeholder="Otomatis terisi saat memilih menu"
              />
            </div>
          </div>

          {/* Simple Trigger Controls */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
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

            <label className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50/70 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={Boolean(formData.auto_trigger)}
                onChange={(e) =>
                  setFormData((p) => ({ ...p, auto_trigger: e.target.checked }))
                }
                className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-gray-300"
              />
              <span className="text-xs font-bold text-gray-700">
                Aktifkan Approval Otomatis untuk menu ini
              </span>
            </label>
          </div>

          {/* Collapsible Technical Settings (Hidden by Default) */}
          <div className="border border-gray-200 rounded-2xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="w-full px-4 py-3 bg-gray-50/80 hover:bg-gray-100/70 flex items-center justify-between text-xs font-bold text-gray-600 transition-colors"
            >
              <span className="flex items-center gap-2">
                <SlidersHorizontal size={14} className="text-gray-500" />
                Pengaturan Teknis Lanjutan (Opsional)
              </span>
              {showAdvanced ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>

            {showAdvanced && (
              <div className="p-4 space-y-4 bg-white border-t border-gray-100">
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
                      {loadingTables ? "Memuat tabel..." : "-- Manual / Pilih Tabel --"}
                    </option>
                    {tables.map((t) => (
                      <option key={t.name} value={t.name}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>

                {formData.target_table && (
                  <>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-gray-500 uppercase">
                          Kolom Nomor/Ref
                        </label>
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
                        <label className="text-[11px] font-bold text-gray-500 uppercase">
                          Kolom Status
                        </label>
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
                        <label className="text-[11px] font-bold text-gray-500 uppercase">
                          Kolom Nominal/Qty
                        </label>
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
                        <label className="text-[11px] font-bold text-gray-500 uppercase">
                          Kolom Tanggal
                        </label>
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
                        <label className="text-[11px] font-bold text-gray-500 uppercase">
                          Status Pending
                        </label>
                        <input
                          name="pending_status"
                          value={formData.pending_status || ""}
                          onChange={handleChange}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-semibold"
                          placeholder="Waiting for Approval"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-gray-500 uppercase">
                          Status Approved
                        </label>
                        <input
                          name="approved_status"
                          value={formData.approved_status || ""}
                          onChange={handleChange}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-semibold"
                          placeholder="Approved"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-gray-500 uppercase">
                          Status Rejected
                        </label>
                        <input
                          name="rejected_status"
                          value={formData.rejected_status || ""}
                          onChange={handleChange}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-semibold"
                          placeholder="Rejected"
                        />
                      </div>
                    </div>
                  </>
                )}
              </div>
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
