"use client";

import { useState, useEffect, useCallback } from "react";
import {
  X,
  Flame,
  AlertTriangle,
  Package,
  Coins,
  CheckCircle2,
  RotateCcw,
  Trash2,
  ArrowRight,
  Plus,
  Loader2,
  RefreshCw,
} from "lucide-react";
import api from "@/lib/api";

type NgCrusherInventoryModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onUpdated?: () => void;
  initialTab?: "ng_queue" | "crusher_materials" | "crusher_history";
  filterProductId?: number | null;
};

export default function NgCrusherInventoryModal({
  isOpen,
  onClose,
  onUpdated,
  initialTab = "ng_queue",
  filterProductId = null,
}: NgCrusherInventoryModalProps) {
  const [activeTab, setActiveTab] = useState<"ng_queue" | "crusher_materials" | "crusher_history">(initialTab);
  const [loading, setLoading] = useState(false);
  const [overview, setOverview] = useState<any>(null);
  const [regrindMaterials, setRegrindMaterials] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [allProducts, setAllProducts] = useState<any[]>([]);

  // Inline Process Disposal Form
  const [processingDisposal, setProcessingDisposal] = useState<any | null>(null);
  const [processAction, setProcessAction] = useState<string>("Sent_To_Crusher");
  const [regrindProductId, setRegrindProductId] = useState<string>("");
  const [qtyRegrindResin, setQtyRegrindResin] = useState<string>("");
  const [destWarehouseId, setDestWarehouseId] = useState<string>("2");
  const [processNotes, setProcessNotes] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);

  // Quick Report / Resolve Warehouse NG Modal Form
  const [showQuickCreate, setShowQuickCreate] = useState(false);
  const [quickForm, setQuickForm] = useState({
    product_id: "",
    source_warehouse_id: "2",
    source_type: "QC_Gate",
    stock_condition: "NG",
    qty: "",
    action_taken: "Sent_To_Crusher",
    reason: "",
    regrind_product_id: "",
    qty_regrind_resin: "",
    destination_warehouse_id: "2",
    deduct_from_ok_first: false,
  });

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    try {
      const [ovRes, regRes, formRes] = await Promise.all([
        api.express.get("/products/ng-crusher-overview"),
        api.express.get("/ng-disposals/regrind-products"),
        api.express.get("/products/form-data"),
      ]);
      setOverview(ovRes.data?.data || null);
      setRegrindMaterials(regRes.data?.data || []);
      setWarehouses(formRes.data?.warehouses || []);
    } catch (e) {
      console.error("Failed loading NG & Crusher overview:", e);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchSelectableProducts = useCallback(async () => {
    try {
      const res = await api.express.get("/products", { page: 1, limit: 250, parent_only: "true" });
      setAllProducts(res.data?.data || []);
    } catch (e) {
      console.error("Failed loading products for selector:", e);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setProcessingDisposal(null);
      setShowQuickCreate(false);
      fetchOverview();
      fetchSelectableProducts();
    }
  }, [isOpen, initialTab, fetchOverview, fetchSelectableProducts]);

  if (!isOpen) return null;

  const summary = overview?.summary || {};
  const ngStocksRaw: any[] = overview?.ng_stocks || [];
  const ngDisposalsRaw: any[] = overview?.ng_disposals || [];
  const crusherMaterials: any[] = overview?.crusher_materials || [];
  const crusherConversionsRaw: any[] = overview?.crusher_conversions || [];

  const ngStocks = filterProductId
    ? ngStocksRaw.filter((s) => Number(s.product_id) === Number(filterProductId))
    : ngStocksRaw;
  const ngDisposals = filterProductId
    ? ngDisposalsRaw.filter(
        (d) =>
          Number(d.product_id) === Number(filterProductId) ||
          Number(d.regrind_product_id) === Number(filterProductId),
      )
    : ngDisposalsRaw;
  const crusherConversions = filterProductId
    ? crusherConversionsRaw.filter(
        (c) =>
          Number(c.component_product_id) === Number(filterProductId) ||
          Number(c.regrind_product_id) === Number(filterProductId),
      )
    : crusherConversionsRaw;

  const startResolveWarehouseStock = (ws: any) => {
    setShowQuickCreate(true);
    setProcessingDisposal(null);
    setQuickForm({
      product_id: String(ws.product_id),
      source_warehouse_id: String(ws.warehouse_id),
      source_type: ws.warehouse_id === 3 ? "Customer_Claim" : "QC_Gate",
      stock_condition: ws.stock_condition || "NG",
      qty: String(ws.qty_stock),
      action_taken: "Sent_To_Crusher",
      reason: `Penyelesaian ${ws.stock_condition || "NG"} dari ${ws.warehouse_name || "Gudang"}`,
      regrind_product_id: "",
      qty_regrind_resin: "",
      destination_warehouse_id: String(ws.warehouse_id || 2),
      deduct_from_ok_first: false,
    });
  };

  const openProcessDisposal = (d: any) => {
    setShowQuickCreate(false);
    setProcessingDisposal(d);
    setProcessAction(d.action_taken || "Sent_To_Crusher");
    setRegrindProductId(d.regrind_product_id ? String(d.regrind_product_id) : "");
    setQtyRegrindResin(d.qty_regrind_resin ? String(d.qty_regrind_resin) : "");
    setDestWarehouseId(String(d.source_warehouse_id || (d.source_type === "Customer_Claim" ? 3 : 2)));
    setProcessNotes("");
  };

  const handleCompleteDisposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!processingDisposal) return;
    setSubmitting(true);
    try {
      await api.express.post(`/ng-disposals/${processingDisposal.id}/process`, {
        action_taken: processAction,
        regrind_product_id: processAction === "Sent_To_Crusher" ? Number(regrindProductId) : null,
        qty_regrind_resin: processAction === "Sent_To_Crusher" ? Number(qtyRegrindResin || 0) : 0,
        destination_warehouse_id: Number(destWarehouseId || 2),
        notes: processNotes,
      });
      setProcessingDisposal(null);
      await fetchOverview();
      onUpdated?.();
    } catch (err: any) {
      alert("Gagal memproses NG: " + (err.response?.data?.message || err.message));
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.express.post("/ng-disposals/from-warehouse", {
        product_id: Number(quickForm.product_id),
        source_warehouse_id: Number(quickForm.source_warehouse_id),
        source_type: quickForm.source_type,
        stock_condition: quickForm.stock_condition,
        qty: Number(quickForm.qty),
        action_taken: quickForm.action_taken,
        reason: quickForm.reason,
        regrind_product_id:
          quickForm.action_taken === "Sent_To_Crusher" && quickForm.regrind_product_id
            ? Number(quickForm.regrind_product_id)
            : null,
        qty_regrind_resin:
          quickForm.action_taken === "Sent_To_Crusher" && quickForm.qty_regrind_resin
            ? Number(quickForm.qty_regrind_resin)
            : 0,
        destination_warehouse_id: Number(quickForm.destination_warehouse_id || 2),
        deduct_from_ok_first: quickForm.deduct_from_ok_first,
      });
      setShowQuickCreate(false);
      await fetchOverview();
      onUpdated?.();
    } catch (err: any) {
      alert("Gagal mencatat/menyelesaikan NG: " + (err.response?.data?.message || err.message));
    } finally {
      setSubmitting(false);
    }
  };

  const formatRp = (val: any) =>
    `Rp ${Math.round(Number(val || 0)).toLocaleString("id-ID")}`;

  const selectedRegObj = regrindMaterials.find((r) => String(r.id) === String(regrindProductId));
  const previewRegrindVal =
    Number(qtyRegrindResin || 0) * Number(selectedRegObj?.unit_cost || 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white rounded-[2rem] w-full max-w-6xl max-h-[92vh] shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-6 py-5 border-b border-gray-100 flex items-center justify-between bg-gradient-to-r from-slate-50 via-white to-red-50/30">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-gradient-to-br from-red-500 to-purple-600 rounded-2xl text-white shadow-lg shadow-red-100">
              <Flame size={22} />
            </div>
            <div>
              <h2 className="text-xl font-black text-gray-900">
                Pusat Stok NG, Crusher & Valuasi Material
              </h2>
              <p className="text-xs text-gray-500 font-medium">
                Pantau stok NG (Produksi, QC, Customer Claim), konversi ke Material Crusher, dan nilai persediaannya hingga selesai.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={fetchOverview}
              className="p-2 text-gray-500 hover:bg-gray-100 rounded-xl transition-colors"
              title="Refresh Data"
            >
              <RefreshCw size={18} className={loading ? "animate-spin" : ""} />
            </button>
            <button
              onClick={onClose}
              className="p-2 text-gray-500 hover:bg-gray-100 rounded-full transition-colors"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Valuation Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 px-6 py-4 bg-gray-50/60 border-b border-gray-100">
          <div className="bg-white p-4 rounded-2xl border border-emerald-100 flex items-center justify-between shadow-sm">
            <div>
              <span className="text-[10px] font-black text-emerald-600 uppercase tracking-wider">
                Total Stok & Nilai Aktual (OK)
              </span>
              <p className="text-lg font-black text-gray-900 mt-0.5">
                {formatRp(summary.total_actual_value)}
              </p>
              <p className="text-[11px] font-bold text-gray-500">
                {Number(summary.total_actual_qty || 0).toLocaleString("id-ID")} unit aktual siap pakai
              </p>
            </div>
            <div className="p-2.5 bg-emerald-50 text-emerald-600 rounded-xl">
              <Package size={20} />
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-red-200 flex items-center justify-between shadow-sm">
            <div>
              <span className="text-[10px] font-black text-red-600 uppercase tracking-wider">
                Total Nilai Stok NG & Quarantine
              </span>
              <p className="text-lg font-black text-red-700 mt-0.5">
                {formatRp(Number(summary.total_ng_value || 0) + Number(summary.total_quarantine_value || 0))}
              </p>
              <p className="text-[11px] font-bold text-gray-500">
                NG: {Number(summary.total_ng_qty || 0).toLocaleString("id-ID")} • Quar: {Number(summary.total_quarantine_qty || 0).toLocaleString("id-ID")} • Antrean: {summary.pending_ng_disposal_count || 0}
              </p>
            </div>
            <div className="p-2.5 bg-red-50 text-red-600 rounded-xl">
              <AlertTriangle size={20} />
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-purple-200 flex items-center justify-between shadow-sm">
            <div>
              <span className="text-[10px] font-black text-purple-600 uppercase tracking-wider">
                Total Nilai Material Crusher (MATKOM)
              </span>
              <p className="text-lg font-black text-purple-800 mt-0.5">
                {formatRp(summary.total_crusher_material_value)}
              </p>
              <p className="text-[11px] font-bold text-gray-500">
                Stok Regrind: {Number(summary.total_crusher_material_qty || 0).toLocaleString("id-ID")} Kg/Unit
              </p>
            </div>
            <div className="p-2.5 bg-purple-50 text-purple-600 rounded-xl">
              <Coins size={20} />
            </div>
          </div>
        </div>

        {/* Navigation Tabs + Quick Report Button */}
        <div className="px-6 py-3 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3 bg-white">
          <div className="flex p-1 bg-gray-100 rounded-xl gap-1">
            <button
              onClick={() => setActiveTab("ng_queue")}
              className={`px-4 py-2 rounded-lg text-xs font-black transition-all ${
                activeTab === "ng_queue"
                  ? "bg-white text-red-600 shadow-sm"
                  : "text-gray-500 hover:text-gray-800"
              }`}
            >
              Stok NG & Penyelesaian ({ngStocks.length + ngDisposals.filter((d) => d.status !== "Completed").length})
            </button>
            <button
              onClick={() => setActiveTab("crusher_materials")}
              className={`px-4 py-2 rounded-lg text-xs font-black transition-all ${
                activeTab === "crusher_materials"
                  ? "bg-white text-purple-700 shadow-sm"
                  : "text-gray-500 hover:text-gray-800"
              }`}
            >
              Material Crusher & Nilai ({crusherMaterials.length})
            </button>
            <button
              onClick={() => setActiveTab("crusher_history")}
              className={`px-4 py-2 rounded-lg text-xs font-black transition-all ${
                activeTab === "crusher_history"
                  ? "bg-white text-emerald-700 shadow-sm"
                  : "text-gray-500 hover:text-gray-800"
              }`}
            >
              Konversi NG → Material Crusher ({crusherConversions.length})
            </button>
          </div>

          <button
            onClick={() => {
              setProcessingDisposal(null);
              setShowQuickCreate((v) => !v);
            }}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-sm transition-all"
          >
            <Plus size={15} />
            <span>Catat / Selesaikan NG Manual</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Quick Report & Resolve NG Form */}
          {showQuickCreate && (
            <form
              onSubmit={handleQuickCreateSubmit}
              className="p-5 rounded-2xl bg-red-50/50 border border-red-200 space-y-4 animate-in fade-in duration-200"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-black text-red-900">
                  Catat & Proses Penyelesaian NG (Produksi / QC / Gudang / Claim)
                </h4>
                <button type="button" onClick={() => setShowQuickCreate(false)} className="text-xs font-bold text-gray-500 hover:text-gray-800">
                  Tutup Form
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div className="md:col-span-2 space-y-1">
                  <label className="text-[10px] font-black text-gray-500 uppercase">Produk (WIP / FG / Material) *</label>
                  <select
                    required
                    value={quickForm.product_id}
                    onChange={(e) => setQuickForm((p) => ({ ...p, product_id: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-bold"
                  >
                    <option value="">-- Pilih Produk --</option>
                    {allProducts.map((p: any) => (
                      <option key={p.id} value={p.id}>
                        {p.product_code ? `[${p.product_code}] ` : ""}{p.product_name} ({p.product_type || "-"})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-black text-gray-500 uppercase">Gudang Asal</label>
                  <select
                    value={quickForm.source_warehouse_id}
                    onChange={(e) => setQuickForm((p) => ({ ...p, source_warehouse_id: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-bold"
                  >
                    {warehouses.map((w: any) => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-black text-gray-500 uppercase">Sumber NG</label>
                  <select
                    value={quickForm.source_type}
                    onChange={(e) => setQuickForm((p) => ({ ...p, source_type: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-bold"
                  >
                    <option value="Production">Retur Produksi</option>
                    <option value="QC_Gate">Quality Control (QC)</option>
                    <option value="Customer_Claim">Customer Claim / Retur</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-black text-gray-500 uppercase">Qty NG *</label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={quickForm.qty}
                    onChange={(e) => setQuickForm((p) => ({ ...p, qty: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-bold"
                    placeholder="Jumlah NG"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-black text-gray-500 uppercase">Tindakan Penyelesaian *</label>
                  <select
                    value={quickForm.action_taken}
                    onChange={(e) => setQuickForm((p) => ({ ...p, action_taken: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-bold"
                  >
                    <option value="Sent_To_Crusher">Crusher (Giling jadi Material)</option>
                    <option value="Rework">Rework (Perbaiki jadi OK)</option>
                    <option value="Released_OK">Rilis OK ke Gudang</option>
                    <option value="Disposed">Disposal / Scrap Final</option>
                    <option value="Returned_To_Vendor">Retur / Claim ke Supplier</option>
                  </select>
                </div>

                <div className="md:col-span-2 space-y-1">
                  <label className="text-[10px] font-black text-gray-500 uppercase">Alasan / Catatan</label>
                  <input
                    value={quickForm.reason}
                    onChange={(e) => setQuickForm((p) => ({ ...p, reason: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-bold"
                    placeholder="Contoh: NG Flash / Reject QC / Retur Customer"
                  />
                </div>
              </div>

              {quickForm.action_taken === "Sent_To_Crusher" && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3.5 bg-purple-50/70 rounded-xl border border-purple-200">
                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-purple-800 uppercase">
                      Menjadi Material Crusher (Opsional langsung selesai)
                    </label>
                    <select
                      value={quickForm.regrind_product_id}
                      onChange={(e) => setQuickForm((p) => ({ ...p, regrind_product_id: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-purple-200 bg-white text-xs font-bold"
                    >
                      <option value="">-- Hanya Kirim ke Antrean Crusher --</option>
                      {regrindMaterials.map((rm: any) => (
                        <option key={rm.id} value={rm.id}>
                          {rm.product_code ? `[${rm.product_code}] ` : ""}{rm.product_name} ({rm.product_unit})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-purple-800 uppercase">
                      Qty Material Hasil Crusher
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={quickForm.qty_regrind_resin}
                      onChange={(e) => setQuickForm((p) => ({ ...p, qty_regrind_resin: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-purple-200 bg-white text-xs font-bold"
                      placeholder="Kosongkan jika belum digiling"
                    />
                  </div>
                </div>
              )}

              {(quickForm.action_taken === "Rework" || quickForm.action_taken === "Released_OK") && (
                <div className="space-y-1 max-w-xs">
                  <label className="text-[10px] font-black text-gray-500 uppercase">Gudang Tujuan Stok OK</label>
                  <select
                    value={quickForm.destination_warehouse_id}
                    onChange={(e) => setQuickForm((p) => ({ ...p, destination_warehouse_id: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-bold"
                  >
                    {warehouses.map((w: any) => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="flex items-center gap-2 text-xs font-bold text-gray-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={quickForm.deduct_from_ok_first}
                    onChange={(e) => setQuickForm((p) => ({ ...p, deduct_from_ok_first: e.target.checked }))}
                    className="rounded text-red-600"
                  />
                  <span>Potong dari Stok Aktual (OK) terlebih dahulu (jika barang baru ditemukan NG di gudang)</span>
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-black shadow-sm flex items-center gap-2"
                >
                  {submitting ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                  <span>Simpan & Proses Stok NG</span>
                </button>
              </div>
            </form>
          )}

          {/* Inline Process / Completion Modal Form */}
          {processingDisposal && (
            <form
              onSubmit={handleCompleteDisposal}
              className="p-5 rounded-2xl bg-purple-50/60 border border-purple-200 space-y-4 animate-in fade-in duration-200"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-black text-purple-900">
                    Selesaikan NG: {processingDisposal.reference_no} — {processingDisposal.product_name}
                  </h4>
                  <p className="text-xs text-purple-700 font-semibold mt-0.5">
                    Qty NG: {Number(processingDisposal.qty)} {processingDisposal.product_unit} • Nilai NG: {formatRp(processingDisposal.computed_ng_value)}
                  </p>
                </div>
                <button type="button" onClick={() => setProcessingDisposal(null)} className="text-xs font-bold text-gray-500">
                  Batal
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-gray-600 uppercase">Tindakan Penyelesaian</label>
                  <select
                    value={processAction}
                    onChange={(e) => setProcessAction(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-purple-200 bg-white text-xs font-bold"
                  >
                    <option value="Sent_To_Crusher">Crusher → Jadi Material Regrind</option>
                    <option value="Rework">Rework → Kembalikan OK ke Gudang</option>
                    <option value="Released_OK">Rilis OK ke Gudang</option>
                    <option value="Disposed">Disposal / Scrap Final</option>
                    <option value="Returned_To_Vendor">Retur / Claim ke Supplier</option>
                  </select>
                </div>

                {processAction === "Sent_To_Crusher" ? (
                  <>
                    <div className="space-y-1">
                      <label className="text-[10px] font-black text-gray-600 uppercase">Material Hasil Crusher *</label>
                      <select
                        required
                        value={regrindProductId}
                        onChange={(e) => setRegrindProductId(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-purple-200 bg-white text-xs font-bold"
                      >
                        <option value="">-- Pilih Material Crusher --</option>
                        {regrindMaterials.map((rm: any) => (
                          <option key={rm.id} value={rm.id}>
                            {rm.product_code ? `[${rm.product_code}] ` : ""}{rm.product_name} ({formatRp(rm.unit_cost)}/{rm.product_unit})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-black text-gray-600 uppercase">Qty Material Hasil Crusher *</label>
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        required
                        value={qtyRegrindResin}
                        onChange={(e) => setQtyRegrindResin(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-purple-200 bg-white text-xs font-bold"
                        placeholder="Kg / Pcs hasil giling"
                      />
                    </div>
                  </>
                ) : (processAction === "Rework" || processAction === "Released_OK") ? (
                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-gray-600 uppercase">Gudang Tujuan Stok OK</label>
                    <select
                      value={destWarehouseId}
                      onChange={(e) => setDestWarehouseId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-purple-200 bg-white text-xs font-bold"
                    >
                      {warehouses.map((w: any) => (
                        <option key={w.id} value={w.id}>{w.name}</option>
                      ))}
                    </select>
                  </div>
                ) : null}
              </div>

              {processAction === "Sent_To_Crusher" && regrindProductId && Number(qtyRegrindResin || 0) > 0 && (
                <div className="p-3 bg-white rounded-xl border border-purple-200 flex flex-wrap items-center gap-4 text-xs">
                  <div>
                    <span className="text-gray-400 font-bold block text-[10px]">PENGURANGAN NG</span>
                    <span className="font-black text-red-600">-{Number(processingDisposal.qty)} {processingDisposal.product_unit} ({formatRp(processingDisposal.computed_ng_value)})</span>
                  </div>
                  <ArrowRight size={16} className="text-purple-500" />
                  <div>
                    <span className="text-gray-400 font-bold block text-[10px]">MASUK MATERIAL CRUSHER (MATKOM)</span>
                    <span className="font-black text-emerald-700">+{Number(qtyRegrindResin)} {selectedRegObj?.product_unit || "Kg"} (Nilai: {formatRp(previewRegrindVal || processingDisposal.computed_ng_value)})</span>
                  </div>
                </div>
              )}

              <div className="flex items-center gap-3">
                <input
                  value={processNotes}
                  onChange={(e) => setProcessNotes(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-xl border border-purple-200 bg-white text-xs"
                  placeholder="Catatan penyelesaian (opsional)..."
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-black shadow-sm flex items-center gap-2"
                >
                  {submitting ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                  <span>Selesaikan & Sinkronkan Stok</span>
                </button>
              </div>
            </form>
          )}

          {/* TAB 1: Stok NG & Antrean Penyelesaian */}
          {activeTab === "ng_queue" && (
            <div className="space-y-6">
              {/* Live NG Stock across Warehouses */}
              <div className="space-y-2">
                <h3 className="text-xs font-black text-gray-700 uppercase tracking-wider">
                  Stok Kondisi NG / Quarantine / Hold di Gudang Saat Ini
                </h3>
                <div className="border border-gray-100 rounded-2xl overflow-hidden shadow-sm">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-gray-50 text-gray-500 font-black uppercase border-b border-gray-100">
                      <tr>
                        <th className="px-4 py-3">Produk</th>
                        <th className="px-4 py-3">Gudang</th>
                        <th className="px-4 py-3 text-center">Kondisi</th>
                        <th className="px-4 py-3 text-right">Qty NG</th>
                        <th className="px-4 py-3 text-right">Total Nilai NG</th>
                        <th className="px-4 py-3 text-center">Aksi Penyelesaian</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {ngStocks.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-4 py-6 text-center text-gray-400 font-bold italic">
                            Tidak ada stok NG / Quarantine yang mengendap di gudang.
                          </td>
                        </tr>
                      ) : (
                        ngStocks.map((ws: any) => (
                          <tr key={ws.id} className="hover:bg-red-50/20">
                            <td className="px-4 py-3">
                              <div className="font-bold text-gray-900">{ws.product_name}</div>
                              <div className="text-[10px] font-mono text-gray-400">{ws.product_code} • {ws.product_type}</div>
                            </td>
                            <td className="px-4 py-3 font-bold text-gray-700">
                              {ws.warehouse_name} ({ws.warehouse_short_name})
                            </td>
                            <td className="px-4 py-3 text-center">
                              <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black border ${
                                ws.stock_condition === "NG"
                                  ? "bg-red-50 text-red-700 border-red-200"
                                  : "bg-amber-50 text-amber-700 border-amber-200"
                              }`}>
                                {ws.stock_condition}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right font-black text-red-600">
                              {Number(ws.qty_stock).toLocaleString("id-ID")} {ws.product_unit}
                            </td>
                            <td className="px-4 py-3 text-right font-black text-gray-900">
                              {formatRp(ws.total_value)}
                            </td>
                            <td className="px-4 py-3 text-center">
                              <button
                                onClick={() => startResolveWarehouseStock(ws)}
                                className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold transition-colors"
                              >
                                Selesaikan NG
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* NG Disposal Workflow Queue */}
              <div className="space-y-2">
                <h3 className="text-xs font-black text-gray-700 uppercase tracking-wider">
                  Daftar Dokumen Penanganan NG (Produksi, QC Gate & Customer Claim)
                </h3>
                <div className="border border-gray-100 rounded-2xl overflow-hidden shadow-sm">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-gray-50 text-gray-500 font-black uppercase border-b border-gray-100">
                      <tr>
                        <th className="px-4 py-3">Ref / Tanggal</th>
                        <th className="px-4 py-3">Barang NG (Asal)</th>
                        <th className="px-4 py-3">Sumber / Tindakan</th>
                        <th className="px-4 py-3 text-right">Qty & Nilai NG</th>
                        <th className="px-4 py-3">Hasil Crusher / Penyelesaian</th>
                        <th className="px-4 py-3 text-center">Status</th>
                        <th className="px-4 py-3 text-center">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {ngDisposals.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-6 text-center text-gray-400 font-bold italic">
                            Belum ada dokumen penanganan NG.
                          </td>
                        </tr>
                      ) : (
                        ngDisposals.map((d: any) => (
                          <tr key={d.id} className="hover:bg-gray-50/70">
                            <td className="px-4 py-3">
                              <div className="font-mono font-bold text-gray-900">{d.reference_no}</div>
                              <div className="text-[10px] text-gray-400">{d.processed_date}</div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-bold text-gray-900">{d.product_name}</div>
                              <div className="text-[10px] text-gray-400">{d.product_code} • {d.product_type}</div>
                            </td>
                            <td className="px-4 py-3">
                              <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-bold text-[10px]">{d.source_type}</span>
                              <div className="text-[11px] font-bold text-gray-600 mt-1">{d.action_taken}</div>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="font-black text-red-600">{Number(d.qty).toLocaleString("id-ID")} {d.product_unit}</div>
                              <div className="text-[11px] font-bold text-gray-700">{formatRp(d.computed_ng_value)}</div>
                            </td>
                            <td className="px-4 py-3">
                              {d.regrind_product_name ? (
                                <div>
                                  <div className="font-bold text-purple-800">{d.regrind_product_name}</div>
                                  <div className="text-[11px] text-emerald-700 font-bold">
                                    +{Number(d.qty_regrind_resin || 0).toLocaleString("id-ID")} {d.regrind_product_unit || "Kg"} ({formatRp(d.regrind_total_value)})
                                  </div>
                                </div>
                              ) : (
                                <span className="text-gray-400">-</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-center">
                              <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black border ${
                                d.status === "Completed"
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : d.status === "In_Progress"
                                    ? "bg-blue-50 text-blue-700 border-blue-200"
                                    : "bg-amber-50 text-amber-700 border-amber-200"
                              }`}>
                                {d.status}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-center">
                              {d.status !== "Completed" ? (
                                <button
                                  onClick={() => openProcessDisposal(d)}
                                  className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-bold"
                                >
                                  Selesaikan
                                </button>
                              ) : (
                                <span className="text-[11px] font-bold text-emerald-600">Selesai</span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: Material Crusher & Total Valuation */}
          {activeTab === "crusher_materials" && (
            <div className="border border-gray-100 rounded-2xl overflow-hidden shadow-sm">
              <table className="w-full text-xs text-left">
                <thead className="bg-purple-50/70 text-purple-900 font-black uppercase border-b border-purple-100">
                  <tr>
                    <th className="px-4 py-3">Kode Material</th>
                    <th className="px-4 py-3">Nama Material Crusher</th>
                    <th className="px-4 py-3 text-right">Stok Aktual (OK)</th>
                    <th className="px-4 py-3 text-right">HPP / Harga Satuan</th>
                    <th className="px-4 py-3 text-right">Total Nilai Material</th>
                    <th className="px-4 py-3 text-right">Total Hasil Gilingan NG</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {crusherMaterials.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-gray-400 font-bold italic">
                        Belum ada data Material Crusher.
                      </td>
                    </tr>
                  ) : (
                    crusherMaterials.map((m: any) => (
                      <tr key={m.id} className="hover:bg-purple-50/20">
                        <td className="px-4 py-3 font-mono font-bold text-gray-700">{m.product_code || "-"}</td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-gray-900">{m.product_name}</div>
                          <div className="text-[10px] text-purple-600 font-bold">{m.product_type}</div>
                        </td>
                        <td className="px-4 py-3 text-right font-black text-emerald-700">
                          {Number(m.actual_stock || 0).toLocaleString("id-ID")} {m.product_unit}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-gray-700">
                          {formatRp(m.unit_cost)}
                        </td>
                        <td className="px-4 py-3 text-right font-black text-purple-800">
                          {formatRp(m.total_material_value)}
                        </td>
                        <td className="px-4 py-3 text-right text-gray-600 font-bold">
                          +{Number(m.total_crushed_qty_produced || 0).toLocaleString("id-ID")} {m.product_unit}
                          <div className="text-[10px] text-gray-400">
                            (Dari {Number(m.total_source_ng_qty || 0).toLocaleString("id-ID")} NG • {formatRp(m.total_source_ng_value)})
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* TAB 3: Crusher Conversion History */}
          {activeTab === "crusher_history" && (
            <div className="border border-gray-100 rounded-2xl overflow-hidden shadow-sm">
              <table className="w-full text-xs text-left">
                <thead className="bg-emerald-50/70 text-emerald-900 font-black uppercase border-b border-emerald-100">
                  <tr>
                    <th className="px-4 py-3">Tanggal / Ref</th>
                    <th className="px-4 py-3">Barang Asal NG (WIP / FG)</th>
                    <th className="px-4 py-3 text-right">Pengurangan NG & Nilai</th>
                    <th className="px-4 py-3">Material Hasil Crusher</th>
                    <th className="px-4 py-3 text-right">Hasil Material & Nilai</th>
                    <th className="px-4 py-3 text-right">Selisih Susut (Loss)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {crusherConversions.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-gray-400 font-bold italic">
                        Belum ada riwayat konversi Crusher.
                      </td>
                    </tr>
                  ) : (
                    crusherConversions.map((c: any) => (
                      <tr key={c.id} className="hover:bg-emerald-50/20">
                        <td className="px-4 py-3">
                          <div className="font-mono font-bold text-gray-900">{c.disposal_reference || c.wo_reference || `CRH-${c.id}`}</div>
                          <div className="text-[10px] text-gray-400">{c.created_at}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-gray-900">{c.original_product_name || "-"}</div>
                          <div className="text-[10px] text-gray-400">{c.original_product_code} • {c.original_product_type || "-"}</div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="font-black text-red-600">-{Number(c.qty_ng_component || 0).toLocaleString("id-ID")} {c.original_product_unit || "Pcs"}</div>
                          <div className="text-[11px] font-bold text-gray-700">{formatRp(c.ng_total_value)}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-purple-800">{c.regrind_product_name || "-"}</div>
                          <div className="text-[10px] text-gray-400 font-mono">{c.regrind_product_code}</div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="font-black text-emerald-700">+{Number(c.qty_regrind_resin || 0).toLocaleString("id-ID")} {c.regrind_product_unit || "Kg"}</div>
                          <div className="text-[11px] font-bold text-purple-700">{formatRp(c.regrind_total_value)}</div>
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-amber-700">
                          {formatRp(c.yield_loss_value)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
