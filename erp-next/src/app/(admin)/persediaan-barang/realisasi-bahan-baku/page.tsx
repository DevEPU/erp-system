"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRightLeft,
  Plus,
  Search,
  ScanLine,
  CheckCircle2,
  AlertCircle,
  FileText,
  Boxes,
  Trash2,
  Layers,
  ArrowRight,
  Clock,
  Send,
  Package,
  Check,
  FlaskConical,
  Truck
} from "lucide-react";
import api from "@/lib/api";
import { useBarcodeScanner } from "@/hooks/useBarcodeScanner";
import ProductSearchDropdown from "@/components/ui/ProductSearchDropdown";

interface MaterialIssuanceDetail {
  id: number;
  issuance_id: number;
  product_id: number;
  supplier_id: number | null;
  qty_to_issue: number;
  product_name: string;
  product_code: string;
  product_unit?: string;
  qty_bom_raw?: number | null;
  use_std_packaging?: boolean | number;
  std_packaging_qty?: number | null;
  std_packaging_unit?: string | null;
  product_std_packaging_qty?: number | null;
  product_std_packaging_unit?: string | null;
  is_rounded_up?: boolean | number;
  supplier_name: string | null;
}

interface MaterialIssuance {
  id: number;
  reference: string;
  date: string;
  work_order_id: number;
  status: "Draft" | "Issued";
  note: string;
  wo_reference: string;
  product_name: string;
  product_code: string;
  destination_warehouse_id?: number | null;
  destination_warehouse_short?: string | null;
  destination_warehouse_name?: string | null;
  details: MaterialIssuanceDetail[];
}

interface ScannedLot {
  id: string;
  product_code: string;
  lot_number: string;
  qty: number;
}

export default function RealisasiBahanBakuPage() {
  const router = useRouter();

  // State
  const [issuances, setIssuances] = useState<MaterialIssuance[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedIssuance, setSelectedIssuance] = useState<MaterialIssuance | null>(null);
  
  // Barcode scanning verification states
  const [scannedLots, setScannedLots] = useState<ScannedLot[]>([]);
  const [barcodeInput, setBarcodeInput] = useState("");

  // Create Issuance Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [woList, setWoList] = useState<any[]>([]);
  const [selectedWoId, setSelectedWoId] = useState("");
  const [selectedWoDetails, setSelectedWoDetails] = useState<any | null>(null);
  const [issDate, setIssDate] = useState(new Date().toISOString().split("T")[0]);
  const [issNote, setIssNote] = useState("");
  const [newIssDetails, setNewIssDetails] = useState<any[]>([]);
  const [matkomStocks, setMatkomStocks] = useState<any[]>([]);
  const [stocksLoading, setStocksLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Tab control
  const [activeTab, setActiveTab] = useState<"realisasi" | "mixing" | "dispatch" | "replacement">("realisasi");

  // PREP Warehouse, Material Mixing & Dispatch states
  const [prepWarehouseId, setPrepWarehouseId] = useState<number>(6);
  const [prepStocks, setPrepStocks] = useState<any[]>([]);
  const [prepLoading, setPrepLoading] = useState(false);
  const [mixingBatches, setMixingBatches] = useState<any[]>([]);
  const [allProducts, setAllProducts] = useState<any[]>([]);
  const [mixWoId, setMixWoId] = useState("");
  const [mixWoDetail, setMixWoDetail] = useState<any | null>(null);
  const [mixDate, setMixDate] = useState(new Date().toISOString().split("T")[0]);
  const [mixTargetProductId, setMixTargetProductId] = useState("");
  const [mixTargetQty, setMixTargetQty] = useState<number>(0);
  const [mixNotes, setMixNotes] = useState("");
  const [mixInputs, setMixInputs] = useState<Array<{ key: string; stock_id: string; source_product_id: number; supplier_id: number | null; qty_used: number }>>([]);
  const [isMixingSubmitting, setIsMixingSubmitting] = useState(false);

  // Dispatch PREP -> PROD states
  const [dispatchWoId, setDispatchWoId] = useState("");
  const [dispatchWoDetail, setDispatchWoDetail] = useState<any | null>(null);
  const [dispatchDate, setDispatchDate] = useState(new Date().toISOString().split("T")[0]);
  const [dispatchNotes, setDispatchNotes] = useState("");
  const [dispatchSelected, setDispatchSelected] = useState<Record<number, { checked: boolean; qty: number }>>({});
  const [isDispatchSubmitting, setIsDispatchSubmitting] = useState(false);

  // INCOMING_TO_PREP CheckSheet Receipt states (2-step handover)
  const [incomingToPrepTransfers, setIncomingToPrepTransfers] = useState<any[]>([]);
  const [selectedPrepTransfer, setSelectedPrepTransfer] = useState<any | null>(null);
  const [prepRecvBy, setPrepRecvBy] = useState("");
  const [prepRecvNotes, setPrepRecvNotes] = useState("");
  const [prepRecvChecks, setPrepRecvChecks] = useState({ pack: true, label: true, qty: true });
  const [prepRecvQtys, setPrepRecvQtys] = useState<Record<number, number>>({});
  const [isPrepRecvSubmitting, setIsPrepRecvSubmitting] = useState(false);

  // History & Detail Modal states for Prep & Mixing and PREP -> PROD
  const [prepToProdTransfers, setPrepToProdTransfers] = useState<any[]>([]);
  const [detailMixBatch, setDetailMixBatch] = useState<any | null>(null);
  const [detailTransferDoc, setDetailTransferDoc] = useState<any | null>(null);

  // Replacement States
  const [replacements, setReplacements] = useState<any[]>([]);
  const [replacementsLoading, setReplacementsLoading] = useState(false);
  const [selectedReplacement, setSelectedReplacement] = useState<any | null>(null);
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>("");
  const [shipBarcodeInput, setShipBarcodeInput] = useState("");
  const [scannedShipLot, setScannedShipLot] = useState<any | null>(null);
  const [isShipping, setIsShipping] = useState(false);

  // Fetch All Material Issuances
  const fetchIssuances = async () => {
    setLoading(true);
    try {
      const res = await api.express.get("/manufacturing/material-issuances");
      if (res && res.data && res.data.success) {
        setIssuances(res.data.data || []);
      }
    } catch (err) {
      console.error("Error loading material issuances:", err);
    } finally {
      setLoading(false);
    }
  };

  // Fetch active WOs for creation dropdown
  const fetchActiveWorkOrders = async () => {
    try {
      const res = await api.express.get("/manufacturing/work-orders");
      if (res && res.data && res.data.success) {
        // Only show Pending or Released work orders
        setWoList(res.data.data.filter((wo: any) => wo.status !== "Completed") || []);
      }
    } catch (err) {
      console.error("Error fetching work orders:", err);
    }
  };

  // Load MATKOM stock for vendor allocation in modal
  const loadMatkomStocks = async () => {
    setStocksLoading(true);
    try {
      const res = await api.express.get("/stock-opnames/system-stock", {
        params: { warehouse_id: 1 }
      });
      setMatkomStocks(res.data.data || []);
    } catch (err) {
      console.error("Error loading MATKOM stocks:", err);
    } finally {
      setStocksLoading(false);
    }
  };

  // Fetch replacements
  const fetchReplacements = async () => {
    setReplacementsLoading(true);
    try {
      const res = await api.express.get("/manufacturing/replacements");
      if (res && res.data && res.data.success) {
        setReplacements(res.data.data || []);
      }
    } catch (err) {
      console.error("Error fetching replacements:", err);
    } finally {
      setReplacementsLoading(false);
    }
  };

  // Ship replacement submission
  const handleShipReplacement = async () => {
    if (!selectedReplacement) return;

    const replacementStocks = matkomStocks.filter(
      (s) => String(s.product_id) === String(selectedReplacement.product_id) && s.supplier_id !== null
    );
    const isMultiVendor = replacementStocks.length > 0;

    if (isMultiVendor && !selectedSupplierId) {
      alert("Mohon pilih vendor/supplier spesifik untuk komponen pengganti.");
      return;
    }

    setIsShipping(true);
    try {
      const payload: any = {
        supplier_id: selectedSupplierId ? Number(selectedSupplierId) : null
      };
      if (scannedShipLot) {
        payload.barcode = `${scannedShipLot.product_code}|${scannedShipLot.lot_number}|${scannedShipLot.qty}`;
      }
      const res = await api.express.post(`/manufacturing/replacements/${selectedReplacement.id}/ship`, payload);
      if (res && res.data && res.data.success) {
        alert("Komponen pengganti berhasil dikirim ke lantai produksi!");
        setSelectedReplacement(null);
        setSelectedSupplierId("");
        setScannedShipLot(null);
        setShipBarcodeInput("");
        fetchReplacements();
        loadMatkomStocks();
      }
    } catch (err: any) {
      console.error("Error shipping replacement:", err);
      alert(err.response?.data?.message || err.message || "Gagal mengirim komponen pengganti.");
    } finally {
      setIsShipping(false);
    }
  };

  const processShipBarcode = (barcode: string) => {
    if (!selectedReplacement) return;
    
    const parts = barcode.split("|");
    if (parts.length < 3) {
      alert(`Format barcode tidak valid (${barcode}). Gunakan format [KodeBarang]|[NoLot]|[Kuantitas].`);
      return;
    }

    const [itemCode, lotNo, qtyStr] = parts;
    const qty = Number(qtyStr) || 0;

    if (itemCode.toUpperCase() !== selectedReplacement.product_code.toUpperCase()) {
      alert(`Barang dengan kode "${itemCode}" tidak cocok dengan komponen yang diminta (${selectedReplacement.product_code}).`);
      return;
    }

    if (qty < selectedReplacement.qty_requested) {
      alert(`Kuantitas scan (${qty}) kurang dari kuantitas yang diminta (${selectedReplacement.qty_requested}).`);
      return;
    }

    setScannedShipLot({
      product_code: itemCode,
      lot_number: lotNo,
      qty: qty
    });
  };

  const handleManualShipScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (shipBarcodeInput.trim()) {
      processShipBarcode(shipBarcodeInput.trim());
      setShipBarcodeInput("");
    }
  };

  // Fetch PREP stocks, mixing batches & product list
  const fetchPrepStocks = async () => {
    setPrepLoading(true);
    try {
      const res = await api.express.get("/manufacturing/prep-stocks");
      if (res?.data?.success) {
        if (res.data.prep_warehouse_id) setPrepWarehouseId(Number(res.data.prep_warehouse_id));
        const list = res.data.data || [];
        setPrepStocks(list);
        setDispatchSelected((prev) => {
          const next: Record<number, { checked: boolean; qty: number }> = {};
          list.forEach((s: any) => {
            next[s.id] = prev[s.id]
              ? { checked: prev[s.id].checked, qty: Math.min(prev[s.id].qty, Number(s.qty_stock)) }
              : { checked: true, qty: Number(s.qty_stock) };
          });
          return next;
        });
      }
    } catch (err) {
      console.error("Error fetching PREP stocks:", err);
    } finally {
      setPrepLoading(false);
    }
  };

  const fetchMixingBatches = async () => {
    try {
      const res = await api.express.get("/manufacturing/material-mixing");
      if (res?.data?.success) {
        setMixingBatches(res.data.data || []);
      }
    } catch (err) {
      console.error("Error fetching mixing batches:", err);
    }
  };

  const fetchIncomingToPrepTransfers = async () => {
    try {
      const res = await api.express.get("/internal-transfers", {
        params: { transfer_type: "INCOMING_TO_PREP", status: "all" }
      });
      setIncomingToPrepTransfers(res?.data?.data || []);
    } catch (err) {
      console.error("Error fetching INCOMING_TO_PREP transfers:", err);
    }
  };

  const fetchPrepToProdTransfers = async () => {
    try {
      const res = await api.express.get("/internal-transfers", {
        params: { transfer_type: "PREP_TO_PROD", status: "all" }
      });
      setPrepToProdTransfers(res?.data?.data || []);
    } catch (err) {
      console.error("Error fetching PREP_TO_PROD transfers:", err);
    }
  };

  const openPrepReceiveModal = (trf: any) => {
    setSelectedPrepTransfer(trf);
    setPrepRecvBy("");
    setPrepRecvNotes("");
    setPrepRecvChecks({ pack: true, label: true, qty: true });
    const qtys: Record<number, number> = {};
    (trf.items || []).forEach((it: any) => {
      qtys[it.id] = Number(it.qty_sent || 0);
    });
    setPrepRecvQtys(qtys);
  };

  const handleConfirmPrepReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPrepTransfer) return;
    if (!prepRecvBy.trim()) {
      alert("Mohon isi nama petugas Preparation penerima.");
      return;
    }
    setIsPrepRecvSubmitting(true);
    try {
      const itemsPayload = (selectedPrepTransfer.items || []).map((it: any) => {
        const sent = Number(it.qty_sent || 0);
        const rec = Math.max(0, Number(prepRecvQtys[it.id] ?? sent));
        return {
          id: it.id,
          qty_received: rec,
          qty_rejected: Math.max(0, sent - rec)
        };
      });
      await api.express.post(`/internal-transfers/${selectedPrepTransfer.id}/receive`, {
        received_by: prepRecvBy.trim(),
        received_date: new Date().toISOString().split("T")[0],
        checksheet_data: {
          packaging_ok: prepRecvChecks.pack,
          label_supplier_ok: prepRecvChecks.label,
          quantity_ok: prepRecvChecks.qty
        },
        items: itemsPayload,
        notes: prepRecvNotes || "Verifikasi CheckSheet penerimaan Incoming → PREP selesai"
      });
      alert(`Penerimaan ${selectedPrepTransfer.reference_no} berhasil diverifikasi! Stok kini sudah masuk ke Gudang Preparation (PREP).`);
      setSelectedPrepTransfer(null);
      fetchIncomingToPrepTransfers();
      fetchPrepStocks();
    } catch (err: any) {
      alert(err.response?.data?.message || err.message || "Gagal memverifikasi penerimaan PREP.");
    } finally {
      setIsPrepRecvSubmitting(false);
    }
  };

  const fetchAllProductsList = async () => {
    try {
      const res = await api.express.get("/products", { params: { parent_only: "true", limit: 1000 } });
      setAllProducts(res.data?.data || []);
    } catch (err) {
      console.error("Error fetching products:", err);
    }
  };

  const handleAddMixInput = () => {
    setMixInputs((prev) => [
      ...prev,
      { key: `${Date.now()}-${Math.random()}`, stock_id: "", source_product_id: 0, supplier_id: null, qty_used: 0 }
    ]);
  };

  const handleMixInputChange = (idx: number, field: string, value: any) => {
    setMixInputs((prev) => {
      const updated = [...prev];
      const row = { ...updated[idx] };
      if (field === "stock_id") {
        row.stock_id = value;
        const found = prepStocks.find((s) => String(s.id) === String(value));
        if (found) {
          row.source_product_id = Number(found.product_id);
          row.supplier_id = found.supplier_id ? Number(found.supplier_id) : null;
          row.qty_used = Number(found.qty_stock);
        } else {
          row.source_product_id = 0;
          row.supplier_id = null;
          row.qty_used = 0;
        }
      } else if (field === "qty_used") {
        row.qty_used = Number(value) || 0;
      }
      updated[idx] = row;
      const sumQty = updated.reduce((acc, r) => acc + (Number(r.qty_used) || 0), 0);
      setMixTargetQty(Number(sumQty.toFixed(4)));
      return updated;
    });
  };

  const handleRemoveMixInput = (idx: number) => {
    setMixInputs((prev) => {
      const updated = prev.filter((_, i) => i !== idx);
      const sumQty = updated.reduce((acc, r) => acc + (Number(r.qty_used) || 0), 0);
      setMixTargetQty(Number(sumQty.toFixed(4)));
      return updated;
    });
  };

  const handleSubmitMixing = async (e: React.FormEvent) => {
    e.preventDefault();
    const validInputs = mixInputs.filter((i) => i.source_product_id > 0 && i.qty_used > 0);
    if (validInputs.length === 0) {
      alert("Tambahkan minimal 1 material asal dari Gudang PREP.");
      return;
    }
    if (!mixTargetProductId) {
      alert("Pilih produk target Material Mixing terlebih dahulu.");
      return;
    }
    if (!mixTargetQty || mixTargetQty <= 0) {
      alert("Qty hasil mixing harus lebih dari 0.");
      return;
    }

    setIsMixingSubmitting(true);
    try {
      const res = await api.express.post("/manufacturing/material-mixing", {
        work_order_id: mixWoId ? Number(mixWoId) : null,
        date: mixDate,
        target_product_id: Number(mixTargetProductId),
        target_qty: Number(mixTargetQty),
        notes: mixNotes,
        inputs: validInputs.map((i) => ({
          source_product_id: i.source_product_id,
          supplier_id: i.supplier_id,
          qty_used: Number(i.qty_used)
        }))
      });
      if (res?.data?.success) {
        alert(res.data.message || "Material berhasil dikonversi menjadi Material Mixing!");
        setMixInputs([]);
        setMixTargetProductId("");
        setMixTargetQty(0);
        setMixNotes("");
        await Promise.all([fetchPrepStocks(), fetchMixingBatches()]);
      }
    } catch (err: any) {
      alert(err.response?.data?.message || err.message || "Gagal melakukan konversi mixing.");
    } finally {
      setIsMixingSubmitting(false);
    }
  };

  const handleDispatchPrepToProd = async (e: React.FormEvent) => {
    e.preventDefault();
    const selectedItems = prepStocks
      .filter((s) => dispatchSelected[s.id]?.checked && Number(dispatchSelected[s.id]?.qty) > 0)
      .map((s) => ({
        product_id: Number(s.product_id),
        supplier_id: s.supplier_id ? Number(s.supplier_id) : null,
        qty: Number(dispatchSelected[s.id].qty)
      }));

    if (selectedItems.length === 0) {
      alert("Pilih minimal 1 item di Preparation untuk dikirim ke Produksi.");
      return;
    }

    setIsDispatchSubmitting(true);
    try {
      const res = await api.express.post("/manufacturing/prep-to-prod", {
        work_order_id: dispatchWoId ? Number(dispatchWoId) : null,
        date: dispatchDate,
        notes: dispatchNotes,
        items: selectedItems
      });
      if (res?.data?.success) {
        alert(res.data.message || "Pengiriman dari PREP ke PROD berhasil!");
        setDispatchNotes("");
        await Promise.all([fetchPrepStocks(), fetchMixingBatches(), loadMatkomStocks(), fetchPrepToProdTransfers()]);
      }
    } catch (err: any) {
      alert(err.response?.data?.message || err.message || "Gagal mengirim material ke Produksi.");
    } finally {
      setIsDispatchSubmitting(false);
    }
  };

  useEffect(() => {
    fetchIssuances();
    fetchActiveWorkOrders();
    loadMatkomStocks();
    fetchReplacements();
    fetchPrepStocks();
    fetchMixingBatches();
    fetchIncomingToPrepTransfers();
    fetchPrepToProdTransfers();
    fetchAllProductsList();
  }, []);

  // Sync selected issuance when list updates (to reflect status changes)
  useEffect(() => {
    if (selectedIssuance) {
      const updated = issuances.find(i => i.id === selectedIssuance.id);
      if (updated) {
        setSelectedIssuance(updated);
      }
    }
  }, [issuances]);

  // Global Keyboard Barcode scanner listener via hook
  useBarcodeScanner({
    onScan: (barcode) => {
      processScannedBarcode(barcode);
    },
    enabled: !!selectedIssuance && selectedIssuance.status === "Draft",
  });

  // Process scanned barcode for Draft Verification
  const processScannedBarcode = (barcode: string) => {
    if (!selectedIssuance) return;

    // Expected format: [ItemCode]|[LotNo]|[Qty]
    // Example: EPNS-KNSP4MKWW|LOT-20260620-01|500
    const parts = barcode.split("|");
    if (parts.length < 3) {
      alert(`Format barcode tidak valid (${barcode}). Gunakan format [KodeBarang]|[NoLot]|[Kuantitas].`);
      return;
    }

    const [itemCode, lotNo, qtyStr] = parts;
    const qty = Number(qtyStr) || 0;

    // Verify if item exists in the issuance
    const matchedItem = selectedIssuance.details.find(
      (d) => d.product_code.toUpperCase() === itemCode.toUpperCase()
    );

    if (!matchedItem) {
      alert(`Barang dengan kode "${itemCode}" tidak terdaftar dalam draf pengeluaran ini.`);
      return;
    }

    // Add to scanned lots list
    const newLot: ScannedLot = {
      id: Date.now().toString(),
      product_code: matchedItem.product_code,
      lot_number: lotNo,
      qty: qty
    };

    setScannedLots((prev) => [newLot, ...prev]);
  };

  const handleManualScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (barcodeInput.trim()) {
      processScannedBarcode(barcodeInput.trim());
      setBarcodeInput("");
    }
  };

  // Get total scanned quantity for a specific product
  const getScannedQty = (productCode: string) => {
    return scannedLots
      .filter((l) => l.product_code.toUpperCase() === productCode.toUpperCase())
      .reduce((sum, l) => sum + l.qty, 0);
  };

  // Release material issuance (Draft -> Issued)
  const handleReleaseIssuance = async (issuanceId: number) => {
    if (!confirm("Apakah Anda yakin ingin merilis pengeluaran bahan baku ini? Stok MATKOM akan terpotong secara riil.")) {
      return;
    }

    setLoading(true);
    try {
      const res = await api.express.put(`/manufacturing/material-issuances/${issuanceId}/release`);
      alert(res.data.message || "Material berhasil dirilis dan dikirim ke area produksi!");
      setScannedLots([]);
      await fetchIssuances();
      await fetchPrepStocks();
    } catch (err: any) {
      console.error("Error releasing material issuance:", err);
      alert(err.response?.data?.message || err.message || "Gagal merilis material.");
    } finally {
      setLoading(false);
    }
  };

  const fetchWoStatusForTab = async (woId: string, setter: (d: any | null) => void) => {
    if (!woId) {
      setter(null);
      return;
    }
    try {
      const res = await api.express.get(`/manufacturing/work-orders/${woId}`);
      if (res?.data?.success) {
        setter(res.data.data);
      } else {
        setter(null);
      }
    } catch (err) {
      console.error("Error fetching WO status:", err);
      setter(null);
    }
  };

  // Handle WO Selection in Creation Modal
  const handleWoSelection = async (woId: string) => {
    setSelectedWoId(woId);
    if (!woId) {
      setSelectedWoDetails(null);
      setNewIssDetails([]);
      return;
    }

    try {
      const res = await api.express.get(`/manufacturing/work-orders/${woId}`);
      if (res && res.data && res.data.success) {
        const wo = res.data.data;
        setSelectedWoDetails(wo);

        // Use backend-aggregated material_summary (1 row per product_id, excludes already-issued & Draft qty!)
        const sourceList = Array.isArray(wo.material_summary) && wo.material_summary.length > 0
          ? wo.material_summary
          : (wo.materials || []).map((m: any) => ({
              product_id: m.product_id,
              product_name: m.product_name,
              product_code: m.product_code,
              product_unit: m.product_unit || "Pcs",
              qty_bom_raw: m.qty_bom_raw !== null && m.qty_bom_raw !== undefined ? Number(m.qty_bom_raw) : null,
              use_std_packaging: !!m.use_std_packaging,
              std_packaging_qty: Number(m.std_packaging_qty || m.product_std_packaging_qty || 0),
              std_packaging_unit: m.std_packaging_unit || m.product_std_packaging_unit || "",
              is_rounded_up: !!m.is_rounded_up,
              qty_required: Number(m.qty_required || 0),
              qty_issued: Number(m.qty_issued || 0),
              qty_in_draft: Number(m.qty_in_draft || 0),
              qty_remaining: Math.max(0, Number((Number(m.qty_required || 0) - Number(m.qty_issued || 0) - Number(m.qty_in_draft || 0)).toFixed(4)))
            }));

        const details = sourceList.map((m: any) => {
          const remaining = Math.max(0, Number(m.qty_remaining ?? (Number(m.qty_required || 0) - Number(m.qty_issued || 0) - Number(m.qty_in_draft || 0))));
          return {
            product_id: m.product_id,
            product_name: m.product_name,
            product_code: m.product_code,
            product_unit: m.product_unit || "Pcs",
            qty_bom_raw: m.qty_bom_raw !== null && m.qty_bom_raw !== undefined ? Number(m.qty_bom_raw) : null,
            use_std_packaging: !!m.use_std_packaging,
            std_packaging_qty: Number(m.std_packaging_qty || 0),
            std_packaging_unit: m.std_packaging_unit || "",
            is_rounded_up: !!m.is_rounded_up,
            qty_total_wo: Number(m.qty_required || 0),
            qty_issued: Number(m.qty_issued || 0),
            qty_in_draft: Number(m.qty_in_draft || 0),
            qty_required: remaining, // sisa kekurangan WO (max yang boleh diinput)
            allocations: remaining > 0
              ? [{ key: `${m.product_id}-0`, supplier_id: "", qty_to_issue: remaining }]
              : []
          };
        });
        setNewIssDetails(details);
      }
    } catch (err) {
      console.error("Error loading WO details:", err);
    }
  };

  const handleAddAllocationRow = (matIdx: number) => {
    setNewIssDetails((prev) => {
      const updated = [...prev];
      const item = { ...updated[matIdx] };
      const currentSum = (item.allocations || []).reduce((s: number, a: any) => s + (Number(a.qty_to_issue) || 0), 0);
      const leftover = Math.max(0, Number((Number(item.qty_required) - currentSum).toFixed(4)));
      item.allocations = [
        ...(item.allocations || []),
        { key: `${item.product_id}-${Date.now()}-${Math.random()}`, supplier_id: "", qty_to_issue: leftover }
      ];
      updated[matIdx] = item;
      return updated;
    });
  };

  const handleRemoveAllocationRow = (matIdx: number, allocIdx: number) => {
    setNewIssDetails((prev) => {
      const updated = [...prev];
      const item = { ...updated[matIdx] };
      item.allocations = (item.allocations || []).filter((_: any, i: number) => i !== allocIdx);
      updated[matIdx] = item;
      return updated;
    });
  };

  const handleAllocationChange = (matIdx: number, allocIdx: number, field: string, value: any) => {
    setNewIssDetails((prev) => {
      const updated = [...prev];
      const item = { ...updated[matIdx] };
      const allocs = [...(item.allocations || [])];
      allocs[allocIdx] = { ...allocs[allocIdx], [field]: value };
      item.allocations = allocs;
      updated[matIdx] = item;
      return updated;
    });
  };

  // Submit/Create Draft Material Issuance from modal (supports split multi-supplier & shortage-only!)
  const handleCreateIssuance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWoId || newIssDetails.length === 0) {
      alert("Pilih Work Order dan masukkan minimal satu material.");
      return;
    }

    const flattenedDetails: Array<{ product_id: number; supplier_id: number | null; qty_to_issue: number }> = [];

    for (const det of newIssDetails) {
      const allocs = det.allocations || [];
      const sumAlloc = Number(allocs.reduce((s: number, a: any) => s + (Number(a.qty_to_issue) || 0), 0).toFixed(4));
      if (sumAlloc <= 0) continue;

      if (sumAlloc > Number(det.qty_required) + 0.0001) {
        alert(
          `Total alokasi ${det.product_name} (${sumAlloc} ${det.product_unit}) melebihi sisa kekurangan WO (${det.qty_required} ${det.product_unit}).`
        );
        return;
      }

      const componentStocks = matkomStocks.filter(
        (s) => String(s.product_id) === String(det.product_id) && s.supplier_id !== null
      );
      const isMultiVendor = componentStocks.length > 0;

      for (const a of allocs) {
        const q = Number(a.qty_to_issue) || 0;
        if (q <= 0) continue;
        if (isMultiVendor && !a.supplier_id) {
          alert(`Mohon pilih vendor/supplier spesifik untuk material: ${det.product_name}`);
          return;
        }
        flattenedDetails.push({
          product_id: Number(det.product_id),
          supplier_id: a.supplier_id ? Number(a.supplier_id) : null,
          qty_to_issue: q
        });
      }
    }

    if (flattenedDetails.length === 0) {
      alert("Masukkan minimal 1 alokasi material dengan qty > 0.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await api.express.post("/manufacturing/material-issuances", {
        date: issDate,
        work_order_id: Number(selectedWoId),
        destination_warehouse_id: prepWarehouseId,
        note: issNote,
        details: flattenedDetails
      });

      alert(res.data?.message || "Draf Permintaan Pengeluaran berhasil dibuat (tujuan: Gudang PREP)!");
      setIsModalOpen(false);
      setSelectedWoId("");
      setSelectedWoDetails(null);
      setNewIssDetails([]);
      setIssNote("");
      await Promise.all([fetchIssuances(), fetchPrepStocks()]);
    } catch (err: any) {
      console.error("Error creating material issuance:", err);
      alert(err.response?.data?.message || err.message || "Gagal membuat draf permintaan.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredRealizations = issuances.filter(r => {
    const term = search.toLowerCase();
    return (
      r.reference?.toLowerCase().includes(term) ||
      r.wo_reference?.toLowerCase().includes(term) ||
      r.product_name?.toLowerCase().includes(term) ||
      r.product_code?.toLowerCase().includes(term)
    );
  });

  return (
    <div className="p-8 space-y-8 bg-[#f8fafc] min-h-screen animate-in fade-in duration-500">
      
      {/* Back navigation */}
      <button 
        onClick={() => router.push("/persediaan-barang")}
        className="flex items-center gap-2 text-xs font-black text-emerald-600 hover:text-emerald-800 transition-colors uppercase tracking-widest"
      >
        <ArrowLeft size={14} /> Back to Inventory
      </button>

      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
        <div className="space-y-2">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-gradient-to-br from-emerald-500 to-teal-600 rounded-2xl shadow-lg shadow-emerald-200">
              <ArrowRightLeft className="text-white" size={28} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-700">
                  No. 2
                </span>
                <h1 className="text-4xl font-black tracking-tight text-gray-900">
                  Store ke Preparation <span className="text-emerald-600">(OUT)</span>
                </h1>
              </div>
              <p className="text-gray-500 font-medium ml-1 mt-1 text-xs">
                Alur 3 tahap: <strong>MATKOM Incoming → Preparation (PREP)</strong> → <strong>Convert Material Mixing</strong> → <strong>Kirim ke Produksi (PROD)</strong>.
              </p>
            </div>
          </div>
        </div>
        
        <button
          onClick={() => {
            setIsModalOpen(true);
            loadMatkomStocks();
          }}
          className="group flex items-center gap-3 bg-gray-950 hover:bg-emerald-600 text-white px-8 py-4 rounded-2xl font-black text-sm transition-all shadow-xl hover:shadow-emerald-100 active:scale-95 overflow-hidden"
        >
          <Plus size={20} strokeWidth={3} />
          <span>Buat Permintaan Baru</span>
        </button>
      </div>

      {/* Tab Switcher */}
      <div className="flex flex-wrap border-b border-gray-100 pb-2 gap-6">
        <button
          onClick={() => {
            setActiveTab("realisasi");
            setSelectedIssuance(null);
            setSearch("");
          }}
          className={`pb-3 text-sm font-black uppercase tracking-wider transition-all border-b-2 ${
            activeTab === "realisasi" 
              ? "border-emerald-600 text-emerald-600 font-extrabold" 
              : "border-transparent text-gray-400 hover:text-gray-600"
          }`}
        >
          1. Incoming → PREP
        </button>
        <button
          onClick={() => {
            setActiveTab("mixing");
            setSearch("");
            fetchPrepStocks();
            fetchMixingBatches();
            fetchIncomingToPrepTransfers();
          }}
          className={`pb-3 text-sm font-black uppercase tracking-wider transition-all border-b-2 flex items-center gap-2 ${
            activeTab === "mixing" 
              ? "border-sky-600 text-sky-600 font-extrabold" 
              : "border-transparent text-gray-400 hover:text-gray-600"
          }`}
        >
          <FlaskConical size={15} />
          2. Preparation &amp; Mixing
          {incomingToPrepTransfers.filter(t => t.status !== "Received").length > 0 && (
            <span className="px-1.5 py-0.5 bg-amber-100 text-amber-800 text-[9px] font-black rounded-full animate-pulse">
              {incomingToPrepTransfers.filter(t => t.status !== "Received").length} Terima
            </span>
          )}
          {prepStocks.length > 0 && (
            <span className="px-1.5 py-0.5 bg-sky-100 text-sky-700 text-[9px] font-black rounded-full">
              {prepStocks.length}
            </span>
          )}
        </button>
        <button
          onClick={() => {
            setActiveTab("dispatch");
            setSearch("");
            fetchPrepStocks();
            fetchPrepToProdTransfers();
          }}
          className={`pb-3 text-sm font-black uppercase tracking-wider transition-all border-b-2 flex items-center gap-2 ${
            activeTab === "dispatch" 
              ? "border-orange-600 text-orange-600 font-extrabold" 
              : "border-transparent text-gray-400 hover:text-gray-600"
          }`}
        >
          <Truck size={15} />
          3. Kirim PREP → PROD
          {prepToProdTransfers.length > 0 && (
            <span className="px-1.5 py-0.5 bg-orange-100 text-orange-700 text-[9px] font-black rounded-full">
              {prepToProdTransfers.length}
            </span>
          )}
        </button>
        <button
          onClick={() => {
            setActiveTab("replacement");
            setSelectedReplacement(null);
            setSearch("");
            fetchReplacements();
          }}
          className={`pb-3 text-sm font-black uppercase tracking-wider transition-all border-b-2 flex items-center gap-2 ${
            activeTab === "replacement" 
              ? "border-emerald-600 text-emerald-600 font-extrabold" 
              : "border-transparent text-gray-400 hover:text-gray-600"
          }`}
        >
          Antrean Pengganti Komponen
          {replacements.filter(r => r.status === 'PENDING_QC' || r.status === 'PENDING').length > 0 && (
            <span className="px-1.5 py-0.5 bg-red-500 text-white text-[8px] font-black rounded-full">
              {replacements.filter(r => r.status === 'PENDING_QC' || r.status === 'PENDING').length}
            </span>
          )}
        </button>
      </div>

      {activeTab === "realisasi" ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          
          {/* Table List */}
          <div className={`bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden min-h-[400px] flex flex-col transition-all duration-300 ${selectedIssuance ? "lg:col-span-6" : "lg:col-span-12"}`}>
            <div className="p-5 border-b border-gray-100 flex items-center justify-between gap-4">
              <h3 className="text-base font-black text-gray-900 uppercase tracking-wide">Jurnal Permintaan Bahan Baku</h3>
              <div className="relative w-64">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                <input
                  type="text"
                  placeholder="Cari referensi, No WO..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-12 pr-4 py-2.5 bg-gray-50 border-none rounded-2xl text-xs font-semibold focus:ring-2 focus:ring-emerald-500/20 focus:bg-white outline-none transition-all"
                />
              </div>
            </div>

            <div className="overflow-x-auto flex-1">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50/50">
                    <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">No. Permintaan</th>
                    <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Referensi WO</th>
                    <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Target Item WO</th>
                    <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest text-center">Status</th>
                    <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {loading ? (
                    Array.from({ length: 3 }).map((_, i) => (
                      <tr key={i} className="animate-pulse">
                        <td colSpan={5} className="px-6 py-6"><div className="h-10 bg-gray-50 rounded-xl w-full"></div></td>
                      </tr>
                    ))
                  ) : filteredRealizations.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-6 py-24 text-center font-bold text-gray-400 uppercase tracking-widest text-sm bg-gray-50/10">
                        Tidak Ada Data Permintaan Terdaftar
                      </td>
                    </tr>
                  ) : filteredRealizations.map((r) => (
                    <tr
                      key={r.id}
                      onClick={() => {
                        setSelectedIssuance(r);
                        setScannedLots([]);
                      }}
                      className={`cursor-pointer transition-colors group ${
                        selectedIssuance?.id === r.id ? "bg-emerald-50/30 hover:bg-emerald-50/50" : "hover:bg-gray-50/50"
                      }`}
                    >
                      <td className="px-6 py-5">
                        <div className="font-black text-gray-950 text-sm">{r.reference}</div>
                        <div className="text-[9px] font-bold text-gray-400 mt-0.5">Tanggal: {r.date}</div>
                      </td>
                      <td className="px-6 py-5">
                        <div className="font-black text-emerald-700 text-xs">{r.wo_reference}</div>
                      </td>
                      <td className="px-6 py-5">
                        <div className="font-bold text-gray-800 text-xs truncate max-w-[200px]">{r.product_name}</div>
                        <div className="text-[9px] font-bold text-gray-400 uppercase tracking-wider mt-0.5">{r.product_code}</div>
                      </td>
                      <td className="px-6 py-5 text-center">
                        <div className="flex justify-center">
                          {r.status === "Draft" ? (
                            <span className="px-2.5 py-1 bg-amber-50 text-amber-600 text-[9px] font-black rounded-full uppercase tracking-wider flex items-center gap-1">
                              <Clock size={10} /> Draft
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 bg-emerald-50 text-emerald-600 text-[9px] font-black rounded-full uppercase tracking-wider flex items-center gap-1">
                              <CheckCircle2 size={10} /> Released
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-5 text-center">
                        <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-gray-100 text-gray-400 group-hover:bg-emerald-600 group-hover:text-white transition-all">
                          <ArrowRight size={12} />
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Selected Detail Panel */}
          {selectedIssuance && (
            <div className="lg:col-span-6 bg-white border border-gray-100 rounded-3xl shadow-sm p-6 space-y-6 animate-in slide-in-from-right duration-300">
              <div className="flex justify-between items-start border-b border-gray-100 pb-4">
                <div>
                  <span className="px-2.5 py-1 bg-emerald-50 text-emerald-700 text-[9px] font-black rounded-full uppercase tracking-wider">
                    Detail Permintaan & Verifikasi
                  </span>
                  <h2 className="text-2xl font-black text-gray-900 mt-2">{selectedIssuance.reference}</h2>
                  <p className="text-xs font-semibold text-gray-400 mt-1">
                    Untuk Work Order: <span className="font-bold text-emerald-600">{selectedIssuance.wo_reference}</span> ({selectedIssuance.product_name})
                  </p>
                </div>
                <button 
                  onClick={() => {
                    setSelectedIssuance(null);
                    setScannedLots([]);
                  }}
                  className="px-2.5 py-1 bg-gray-100 text-gray-400 hover:bg-gray-200 rounded-lg text-xs font-bold transition-all"
                >
                  Tutup [X]
                </button>
              </div>

              {selectedIssuance.note && (
                <div className="p-3 bg-gray-50 border border-gray-100 rounded-2xl text-xs font-bold text-gray-600">
                  <span className="text-gray-400 uppercase text-[9px] tracking-wider block mb-0.5">Catatan Draf:</span>
                  {selectedIssuance.note}
                </div>
              )}

              {/* BARCODE SCANNER INTERACTION FOR DRAFT */}
              {selectedIssuance.status === "Draft" && (
                <div className="space-y-4">
                  <div className="p-4 bg-emerald-50 border border-emerald-100 rounded-2xl flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-emerald-500 flex items-center justify-center text-white animate-pulse">
                        <ScanLine size={16} />
                      </div>
                      <div>
                        <h4 className="text-xs font-black text-emerald-950 uppercase tracking-wide">Mode Scan Barcode Aktif</h4>
                        <p className="text-[10px] text-emerald-700 leading-tight mt-0.5">
                          Tembak barcode label lot. Format: <code className="bg-emerald-100 px-1 py-0.5 rounded font-mono">KodeBarang|LotNo|Qty</code>
                        </p>
                      </div>
                    </div>
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping"></span>
                  </div>

                  <form onSubmit={handleManualScanSubmit} className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Contoh: EPNS-KNSP4MKWW|LOT2026-001|2000"
                      value={barcodeInput}
                      onChange={(e) => setBarcodeInput(e.target.value)}
                      className="flex-1 px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-2xl text-xs font-semibold outline-none focus:ring-2 focus:ring-emerald-500/20 focus:bg-white transition-all"
                    />
                    <button
                      type="submit"
                      className="bg-gray-900 hover:bg-emerald-600 text-white px-4 rounded-2xl text-xs font-black uppercase tracking-wider transition-all"
                    >
                      Simulasi Scan
                    </button>
                  </form>
                </div>
              )}

              {/* List of Material items to release */}
              <div className="space-y-4">
                <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest block border-b pb-1.5">
                  Daftar Bahan Baku & Verifikasi Kuantitas
                </span>
                
                <div className="space-y-3">
                  {selectedIssuance.details.map((item) => {
                    const scannedQty = getScannedQty(item.product_code);
                    const isFullyScanned = item.qty_to_issue > 0 && scannedQty >= item.qty_to_issue;
                    const unitLabel = item.product_unit || "Pcs/Kg";
                    const stdQty = Number(item.std_packaging_qty || item.product_std_packaging_qty || 0);
                    const stdUnit = item.std_packaging_unit || item.product_std_packaging_unit || "PACK";
                    const packCount = item.use_std_packaging && stdQty > 0
                      ? Math.ceil((Number(item.qty_to_issue) - 1e-9) / stdQty)
                      : 0;

                    return (
                      <div key={item.id} className={`border p-4 rounded-2xl space-y-2 transition-all ${isFullyScanned && selectedIssuance.status === "Draft" ? "bg-emerald-50/20 border-emerald-200" : "bg-gray-50/30 border-gray-100"}`}>
                        <div className="flex justify-between items-start gap-3">
                          <div>
                            <p className="text-xs font-black text-gray-800">{item.product_name}</p>
                            <p className="text-[9px] font-bold text-gray-400 uppercase mt-0.5">Code: {item.product_code}</p>
                            <div className="flex flex-wrap gap-1 mt-1">
                              {item.supplier_name && (
                                <span className="inline-block px-2 py-0.5 bg-orange-50 text-orange-600 border border-orange-100 rounded text-[8px] font-black uppercase tracking-widest">
                                  Vendor: {item.supplier_name}
                                </span>
                              )}
                              {!!item.use_std_packaging && stdQty > 0 && (
                                <span className="inline-block px-2 py-0.5 bg-sky-50 text-sky-700 border border-sky-200 rounded text-[8px] font-black uppercase tracking-widest">
                                  Std. Pack: {packCount} {stdUnit} (@ {stdQty} {unitLabel})
                                </span>
                              )}
                              {!!item.is_rounded_up && (
                                <span className="inline-block px-2 py-0.5 bg-amber-50 text-amber-700 border border-amber-200 rounded text-[8px] font-black uppercase tracking-widest">
                                  Bulatkan ↑ {item.qty_bom_raw !== null && item.qty_bom_raw !== undefined ? `(BOM: ${Number(item.qty_bom_raw)})` : ""}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-sm font-black text-gray-900">{Number(item.qty_to_issue).toLocaleString()} {unitLabel}</p>
                            <span className="text-[8px] font-bold text-gray-400 uppercase block mt-0.5">Rencana Keluar</span>
                          </div>
                        </div>

                        {/* Scanned Progress Bar for Draft */}
                        {selectedIssuance.status === "Draft" && (
                          <div className="pt-2">
                            <div className="flex justify-between items-center text-[10px] font-black mb-1">
                              <span className="text-gray-400">Verifikasi Scan:</span>
                              <span className={isFullyScanned ? "text-emerald-600" : "text-amber-600"}>
                                {scannedQty.toLocaleString()} / {Number(item.qty_to_issue).toLocaleString()} {unitLabel}
                              </span>
                            </div>
                            <div className="w-full bg-gray-100 h-1.5 rounded-full overflow-hidden flex">
                              <div 
                                className={`h-full transition-all duration-300 ${isFullyScanned ? "bg-emerald-500" : "bg-amber-500"}`}
                                style={{ width: `${Math.min(100, (scannedQty / item.qty_to_issue) * 100)}%` }}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* List of Scanned Lots detail */}
              {scannedLots.length > 0 && selectedIssuance.status === "Draft" && (
                <div className="space-y-3">
                  <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest block border-b pb-1.5 flex items-center gap-1.5">
                    <Boxes size={12} /> Detail Lot Ter-scan
                  </span>
                  <div className="divide-y divide-gray-100 max-h-36 overflow-y-auto bg-gray-50/50 rounded-2xl border border-gray-100 p-3 space-y-1">
                    {scannedLots.map((lot) => (
                      <div key={lot.id} className="flex justify-between items-center py-1.5 text-[11px] font-bold text-gray-600">
                        <div>
                          <span>{lot.product_code}</span>
                          <span className="text-slate-400 font-normal ml-2">Lot: {lot.lot_number}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-emerald-600">{lot.qty} Pcs</span>
                          <button 
                            onClick={() => setScannedLots(scannedLots.filter(l => l.id !== lot.id))}
                            className="text-red-500 hover:text-red-700 font-bold"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Release/Confirm actions */}
              {selectedIssuance.status === "Draft" ? (
                <button
                  onClick={() => handleReleaseIssuance(selectedIssuance.id)}
                  className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl font-black text-xs uppercase tracking-wider transition-all shadow-lg shadow-emerald-100 flex items-center justify-center gap-2 active:scale-95"
                >
                  <Check size={16} strokeWidth={3} />
                  <span>Konfirmasi &amp; Rilis ke {selectedIssuance.destination_warehouse_short || "PREP"}</span>
                </button>
              ) : (
                <div className="p-4 bg-emerald-50 border border-emerald-100 text-emerald-700 rounded-2xl text-center text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5">
                  <CheckCircle2 size={16} /> Stok Telah Dipindahkan ke {selectedIssuance.destination_warehouse_short || "PREP"}
                </div>
              )}

            </div>
          )}

        </div>
      ) : activeTab === "mixing" ? (
        <div className="space-y-8">
          {/* Panel Verifikasi Penerimaan (CheckSheet) dari MATKOM Incoming -> PREP */}
          {incomingToPrepTransfers.filter(t => t.status !== "Received").length > 0 && (
            <div className="bg-amber-50/70 rounded-3xl border border-amber-200 shadow-sm p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-black text-amber-900">
                    Antrean Penerimaan dari MATKOM Incoming (Wajib CheckSheet)
                  </h3>
                  <p className="text-xs font-medium text-amber-800">
                    Stok baru masuk ke <strong>Gudang Preparation (PREP)</strong> setelah Anda memverifikasi fisik (kemasan, label supplier, &amp; qty diterima).
                  </p>
                </div>
                <span className="px-3 py-1 bg-amber-200 text-amber-900 rounded-full text-[10px] font-black uppercase">
                  {incomingToPrepTransfers.filter(t => t.status !== "Received").length} Menunggu
                </span>
              </div>
              <div className="overflow-x-auto bg-white rounded-2xl border border-amber-100">
                <table className="w-full text-left text-xs">
                  <thead className="bg-amber-50/60 text-[10px] font-black text-amber-800 uppercase tracking-wider border-b border-amber-100">
                    <tr>
                      <th className="px-4 py-3">Ref Transfer</th>
                      <th className="px-4 py-3">Ref WO</th>
                      <th className="px-4 py-3">Item &amp; Supplier</th>
                      <th className="px-4 py-3 text-center">Status</th>
                      <th className="px-4 py-3 text-center">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-amber-50">
                    {incomingToPrepTransfers.filter(t => t.status !== "Received").map((trf) => (
                      <tr key={trf.id} className="hover:bg-amber-50/30">
                        <td className="px-4 py-3 font-mono font-bold text-gray-900">{trf.reference_no}</td>
                        <td className="px-4 py-3 font-bold text-emerald-700">{trf.source_reference || "-"}</td>
                        <td className="px-4 py-3">
                          {(trf.items || []).map((it: any) => (
                            <div key={it.id} className="text-[11px] font-semibold text-gray-700">
                              {it.product_name} ({Number(it.qty_sent).toLocaleString()} {it.unit})
                              {it.supplier_name && <span className="text-gray-400"> · {it.supplier_name}</span>}
                            </div>
                          ))}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[9px] font-black uppercase">
                            {trf.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <button
                            type="button"
                            onClick={() => openPrepReceiveModal(trf)}
                            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-[11px] font-black uppercase tracking-wider shadow-sm"
                          >
                            Verifikasi CheckSheet
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Modal CheckSheet Terima Incoming -> PREP */}
          {selectedPrepTransfer && (
            <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
              <div className="bg-white rounded-[2rem] w-full max-w-2xl border border-gray-100 shadow-2xl p-6 space-y-5 max-h-[90vh] overflow-y-auto">
                <div className="flex justify-between items-start border-b border-gray-100 pb-3">
                  <div>
                    <h3 className="text-lg font-black text-gray-900">CheckSheet Penerimaan MATKOM Incoming → PREP</h3>
                    <p className="text-xs font-semibold text-gray-500">{selectedPrepTransfer.reference_no} · WO: {selectedPrepTransfer.source_reference || "-"}</p>
                  </div>
                  <button type="button" onClick={() => setSelectedPrepTransfer(null)} className="text-gray-400 hover:text-gray-700 font-black text-sm">[X]</button>
                </div>

                <form onSubmit={handleConfirmPrepReceipt} className="space-y-4 text-xs">
                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Nama Penerima (Tim Prep &amp; Mixing) *</label>
                    <input
                      type="text"
                      required
                      value={prepRecvBy}
                      onChange={(e) => setPrepRecvBy(e.target.value)}
                      placeholder="Masukkan nama petugas penerima..."
                      className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl font-bold outline-none focus:bg-white"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <label className="flex items-center gap-2 p-2.5 bg-emerald-50/60 border border-emerald-100 rounded-xl font-bold cursor-pointer">
                      <input type="checkbox" checked={prepRecvChecks.pack} onChange={e => setPrepRecvChecks(p => ({ ...p, pack: e.target.checked }))} />
                      <span>Kemasan Utuh</span>
                    </label>
                    <label className="flex items-center gap-2 p-2.5 bg-emerald-50/60 border border-emerald-100 rounded-xl font-bold cursor-pointer">
                      <input type="checkbox" checked={prepRecvChecks.label} onChange={e => setPrepRecvChecks(p => ({ ...p, label: e.target.checked }))} />
                      <span>Label &amp; Supplier Sesuai</span>
                    </label>
                    <label className="flex items-center gap-2 p-2.5 bg-emerald-50/60 border border-emerald-100 rounded-xl font-bold cursor-pointer">
                      <input type="checkbox" checked={prepRecvChecks.qty} onChange={e => setPrepRecvChecks(p => ({ ...p, qty: e.target.checked }))} />
                      <span>Qty Sesuai Fisik</span>
                    </label>
                  </div>

                  <div className="border border-gray-100 rounded-2xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-gray-50 text-[10px] font-black text-gray-400 uppercase border-b border-gray-100">
                        <tr>
                          <th className="px-4 py-2.5">Item &amp; Supplier</th>
                          <th className="px-4 py-2.5 text-center">Dikirim</th>
                          <th className="px-4 py-2.5 text-center">Diterima OK</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50">
                        {(selectedPrepTransfer.items || []).map((it: any) => (
                          <tr key={it.id}>
                            <td className="px-4 py-2.5">
                              <p className="font-bold text-gray-900">{it.product_name}</p>
                              <p className="text-[10px] text-gray-400">{it.product_code} {it.supplier_name ? `· ${it.supplier_name}` : ""}</p>
                            </td>
                            <td className="px-4 py-2.5 text-center font-bold">{Number(it.qty_sent).toLocaleString()} {it.unit}</td>
                            <td className="px-4 py-2.5 text-center">
                              <input
                                type="number"
                                step="any"
                                min={0}
                                max={Number(it.qty_sent)}
                                value={prepRecvQtys[it.id] ?? Number(it.qty_sent)}
                                onChange={(e) => setPrepRecvQtys(p => ({ ...p, [it.id]: Number(e.target.value) }))}
                                className="w-24 px-2 py-1.5 border border-emerald-200 rounded-lg text-center font-black text-emerald-700"
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <textarea
                    placeholder="Catatan tambahan / selisih fisik (opsional)..."
                    value={prepRecvNotes}
                    onChange={(e) => setPrepRecvNotes(e.target.value)}
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl font-semibold h-16 resize-none outline-none"
                  />

                  <div className="flex justify-end gap-2 pt-2">
                    <button type="button" onClick={() => setSelectedPrepTransfer(null)} className="px-5 py-2.5 bg-gray-100 text-gray-600 rounded-xl font-bold">Batal</button>
                    <button type="submit" disabled={isPrepRecvSubmitting} className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black uppercase tracking-wider disabled:opacity-60">
                      {isPrepRecvSubmitting ? "Menyimpan..." : "Konfirmasi Terima ke PREP"}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* Form Convert Material -> Material Mixing */}
          <form onSubmit={handleSubmitMixing} className="bg-white rounded-3xl border border-sky-100 shadow-sm p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-600 flex items-center justify-center">
                  <FlaskConical size={20} />
                </div>
                <div>
                  <h3 className="text-lg font-black text-gray-900">Convert Material → Produk Material Mixing (Area PREP)</h3>
                  <p className="text-xs font-medium text-gray-500">
                    Pilih 1 atau beberapa material yang sudah berada di <strong>Gudang Preparation (PREP)</strong> beserta suppliernya untuk dikonversi menjadi produk Material Mixing.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleAddMixInput}
                className="flex items-center gap-2 px-4 py-2.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-black uppercase tracking-wider"
              >
                <Plus size={14} /> Tambah Material Asal
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Referensi Work Order</label>
                <select
                  value={mixWoId}
                  onChange={(e) => {
                    setMixWoId(e.target.value);
                    fetchWoStatusForTab(e.target.value, setMixWoDetail);
                  }}
                  className="w-full px-3 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold outline-none focus:bg-white h-11"
                >
                  <option value="">-- Opsional / Lintas WO --</option>
                  {woList.map((wo) => (
                    <option key={wo.id} value={wo.id}>{wo.reference} - {wo.product_name}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Produk Material Mixing *</label>
                <ProductSearchDropdown
                  products={allProducts}
                  value={mixTargetProductId}
                  onChange={(prod) => setMixTargetProductId(String(prod.id))}
                  placeholder="Cari kode atau nama produk mixing..."
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Qty Hasil Mixing (KG) *</label>
                <div className="relative">
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={mixTargetQty}
                    onChange={(e) => setMixTargetQty(Number(e.target.value))}
                    required
                    className="w-full pl-3 pr-10 py-2.5 bg-white border border-sky-200 rounded-xl text-xs font-black text-sky-800 text-center h-11"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-black text-sky-600 uppercase">KG</span>
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Tanggal Mixing</label>
                <input
                  type="date"
                  value={mixDate}
                  onChange={(e) => setMixDate(e.target.value)}
                  className="w-full px-3 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold h-11"
                />
              </div>
            </div>

            {/* Status Material & Komponen WO Terpilih */}
            {mixWoDetail && Array.isArray(mixWoDetail.material_summary) && (
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                      Status Material &amp; Komponen untuk {mixWoDetail.reference}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-600">
                      Hanya material yang sudah berada di <strong>Gudang Preparation (PREP)</strong> yang muncul di dropdown konversi.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab("realisasi");
                      setIsModalOpen(true);
                      loadMatkomStocks();
                      handleWoSelection(String(mixWoDetail.id));
                    }}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-[10px] font-black uppercase tracking-wider"
                  >
                    + Keluarkan ke PREP (Tab 1)
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[11px]">
                    <thead>
                      <tr className="text-slate-400 font-black uppercase border-b border-slate-200">
                        <th className="py-1.5 pr-3">Kode / Nama</th>
                        <th className="py-1.5 px-2 text-center">Butuh WO</th>
                        <th className="py-1.5 px-2 text-center">Incoming (WH 1)</th>
                        <th className="py-1.5 px-2 text-center">PREP (WH {prepWarehouseId})</th>
                        <th className="py-1.5 px-2 text-center">PROD (WH 2)</th>
                        <th className="py-1.5 pl-2 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {mixWoDetail.material_summary.map((m: any) => (
                        <tr key={m.product_id}>
                          <td className="py-2 pr-3 font-bold text-slate-800">{m.product_code} — {m.product_name}</td>
                          <td className="py-2 px-2 text-center font-black">{Number(m.qty_required)} {m.product_unit}</td>
                          <td className="py-2 px-2 text-center font-bold text-slate-600">{Number(m.stock_incoming_ok)}</td>
                          <td className="py-2 px-2 text-center font-black text-sky-700">{Number(m.stock_prep_ok)}</td>
                          <td className="py-2 px-2 text-center font-bold text-orange-600">{Number(m.stock_prod_ok)}</td>
                          <td className="py-2 pl-2 text-center">
                            {Number(m.stock_prep_ok) > 0 ? (
                              <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 text-[9px] font-black uppercase">Siap di PREP</span>
                            ) : Number(m.qty_in_draft) > 0 ? (
                              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[9px] font-black uppercase">Draft di Tab 1</span>
                            ) : Number(m.qty_issued) >= Number(m.qty_required) && Number(m.stock_prod_ok) > 0 ? (
                              <span className="px-2 py-0.5 rounded-full bg-orange-100 text-orange-800 text-[9px] font-black uppercase">Sudah di PROD</span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[9px] font-black uppercase">Belum ke PREP</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {prepStocks.length === 0 && (
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs font-bold text-amber-800">
                Gudang Preparation (PREP) saat ini belum memiliki stok. Silakan buat &amp; rilis permintaan di <strong>Tab 1 (Incoming → PREP)</strong> agar material &amp; komponen muncul di sini.
              </div>
            )}

            {/* Source Material Rows */}
            {dispatchWoDetail && Array.isArray(dispatchWoDetail.material_summary) && (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
              <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                Status Material &amp; Komponen WO {dispatchWoDetail.reference}
              </p>
              <div className="flex flex-wrap gap-2">
                {dispatchWoDetail.material_summary.map((m: any) => (
                  <span
                    key={m.product_id}
                    className={`px-2.5 py-1 rounded-xl text-[10px] font-bold border ${
                      Number(m.stock_prep_ok) > 0
                        ? "bg-sky-50 border-sky-200 text-sky-800"
                        : Number(m.stock_prod_ok) > 0 && Number(m.qty_issued) >= Number(m.qty_required)
                        ? "bg-orange-50 border-orange-200 text-orange-800"
                        : "bg-white border-slate-200 text-slate-600"
                    }`}
                  >
                    {m.product_code}: PREP {Number(m.stock_prep_ok)} / PROD {Number(m.stock_prod_ok)} / Butuh {Number(m.qty_required)} {m.product_unit}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="border border-gray-100 rounded-2xl overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-100">
                    <th className="px-4 py-3 text-[10px] font-black text-gray-400 uppercase">Material Asal di PREP (Beserta Supplier)</th>
                    <th className="px-4 py-3 text-[10px] font-black text-gray-400 uppercase text-center w-44">Qty Pakai</th>
                    <th className="px-4 py-3 text-[10px] font-black text-gray-400 uppercase text-center w-20">Hapus</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {mixInputs.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-4 py-8 text-center text-xs font-bold text-gray-400">
                        Klik <strong>+ Tambah Material Asal</strong> untuk memilih material dari stok Gudang PREP.
                      </td>
                    </tr>
                  ) : (
                    mixInputs.map((inp, idx) => {
                      const matched = prepStocks.find((s) => String(s.id) === String(inp.stock_id));
                      return (
                        <tr key={inp.key}>
                          <td className="px-4 py-2.5">
                            <select
                              value={inp.stock_id}
                              onChange={(e) => handleMixInputChange(idx, "stock_id", e.target.value)}
                              required
                              className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-bold outline-none"
                            >
                              <option value="">-- Pilih Stok PREP --</option>
                              {prepStocks.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.product_code} — {s.product_name} {s.supplier_name ? `[Vendor: ${s.supplier_name}]` : "[Global]"} (Tersedia: {Number(s.qty_stock)} {s.product_unit})
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-4 py-2.5 text-center">
                            <div className="flex items-center gap-1.5 justify-center">
                              <input
                                type="number"
                                step="any"
                                min={0}
                                max={matched ? Number(matched.qty_stock) : undefined}
                                value={inp.qty_used}
                                onChange={(e) => handleMixInputChange(idx, "qty_used", e.target.value)}
                                required
                                className="w-28 px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-black text-center"
                              />
                              <span className="text-[10px] font-bold text-gray-400">{matched?.product_unit || ""}</span>
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-center">
                            <button type="button" onClick={() => handleRemoveMixInput(idx)} className="p-2 text-red-500 hover:bg-red-50 rounded-lg">
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
              <div className="flex-1 w-full">
                <input
                  type="text"
                  placeholder="Catatan batch mixing (opsional, mis. Rasio 98% Virgin + 2% Masterbatch)..."
                  value={mixNotes}
                  onChange={(e) => setMixNotes(e.target.value)}
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold outline-none focus:bg-white"
                />
                {mixInputs.length > 0 && (() => {
                  const totalIn = mixInputs.reduce((acc, r) => acc + (Number(r.qty_used) || 0), 0);
                  const loss = Math.max(0, Number((totalIn - Number(mixTargetQty || 0)).toFixed(4)));
                  return (
                    <p className="text-[11px] font-bold text-slate-500 mt-1.5">
                      Total Input: <span className="text-slate-900">{totalIn} KG</span> • Output: <span className="text-sky-700">{mixTargetQty} KG</span> • Susut / Yield Loss: <span className={loss > 0 ? "text-amber-600" : "text-emerald-600"}>{loss} KG</span>
                    </p>
                  );
                })()}
              </div>
              <button
                type="submit"
                disabled={isMixingSubmitting || mixInputs.length === 0 || !mixTargetProductId}
                className="px-8 py-3.5 bg-sky-600 hover:bg-sky-700 disabled:bg-sky-300 text-white rounded-2xl text-xs font-black uppercase tracking-wider shadow-lg shadow-sky-100 shrink-0"
              >
                {isMixingSubmitting ? "Memproses..." : "Convert ke Material Mixing"}
              </button>
            </div>
          </form>

          {/* Riwayat Batch Mixing */}
          <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-gray-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black text-gray-900 uppercase tracking-wider">Riwayat Batch Mixing (PREP)</h3>
                <p className="text-[11px] text-gray-400 font-semibold mt-0.5">Klik baris atau tombol Detail untuk melihat rincian konversi material.</p>
              </div>
              <span className="px-2.5 py-1 bg-sky-50 text-sky-700 rounded-full text-[10px] font-black">{mixingBatches.length} Transaksi</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-100">
                    <th className="px-5 py-3 text-[10px] font-black text-gray-400 uppercase">Ref / Tanggal</th>
                    <th className="px-5 py-3 text-[10px] font-black text-gray-400 uppercase">Work Order</th>
                    <th className="px-5 py-3 text-[10px] font-black text-gray-400 uppercase">Bahan Asal (Supplier)</th>
                    <th className="px-5 py-3 text-[10px] font-black text-gray-400 uppercase">Produk Material Mixing</th>
                    <th className="px-5 py-3 text-[10px] font-black text-gray-400 uppercase text-center">Hasil / Susut</th>
                    <th className="px-5 py-3 text-[10px] font-black text-gray-400 uppercase text-center">Status</th>
                    <th className="px-5 py-3 text-[10px] font-black text-gray-400 uppercase text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50 text-xs">
                  {mixingBatches.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-5 py-12 text-center font-bold text-gray-400 uppercase text-[10px] tracking-widest">
                        Belum ada transaksi convert material mixing
                      </td>
                    </tr>
                  ) : (
                    mixingBatches.map((b) => (
                      <tr key={b.id} onClick={() => setDetailMixBatch(b)} className="hover:bg-sky-50/40 cursor-pointer transition-colors">
                        <td className="px-5 py-4">
                          <div className="font-black text-gray-900">{b.reference}</div>
                          <div className="text-[10px] text-gray-400 font-bold">{b.date}</div>
                        </td>
                        <td className="px-5 py-4 font-bold text-emerald-700">{b.wo_reference || "-"}</td>
                        <td className="px-5 py-4 space-y-1">
                          {(b.inputs || []).map((inp: any) => (
                            <div key={inp.id} className="text-[11px] font-bold text-gray-700">
                              {inp.source_product_code} ({Number(inp.qty_used)} {inp.source_product_unit})
                              {inp.supplier_name && <span className="ml-1 text-orange-600 text-[10px]">[{inp.supplier_name}]</span>}
                            </div>
                          ))}
                        </td>
                        <td className="px-5 py-4">
                          <div className="font-black text-sky-800">{b.target_product_name}</div>
                          <div className="text-[10px] text-gray-400 font-bold">{b.target_product_code}</div>
                        </td>
                        <td className="px-5 py-4 text-center font-black">
                          <span className="text-sky-700">{Number(b.target_qty)} KG</span>
                          {Number(b.yield_loss_qty) > 0 && (
                            <span className="block text-[10px] text-amber-600">Susut: {Number(b.yield_loss_qty)} KG</span>
                          )}
                        </td>
                        <td className="px-5 py-4 text-center">
                          <span className={`px-2.5 py-1 rounded-full text-[9px] font-black uppercase ${b.status === "Sent" ? "bg-emerald-50 text-emerald-700" : "bg-sky-50 text-sky-700"}`}>
                            {b.status === "Sent" ? "Terkirim ke PROD" : "Siap di PREP"}
                          </span>
                        </td>
                        <td className="px-5 py-4 text-center">
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setDetailMixBatch(b); }}
                            className="px-3 py-1.5 bg-sky-50 hover:bg-sky-600 text-sky-700 hover:text-white rounded-xl text-[10px] font-black uppercase tracking-wider transition-all"
                          >
                            Detail
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Riwayat Penerimaan CheckSheet Incoming -> PREP */}
          <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-gray-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black text-gray-900 uppercase tracking-wider">Riwayat Penerimaan Incoming → PREP</h3>
                <p className="text-[11px] text-gray-400 font-semibold mt-0.5">Daftar lengkap pengiriman dari MATKOM Incoming beserta hasil CheckSheet.</p>
              </div>
              <span className="px-2.5 py-1 bg-emerald-50 text-emerald-700 rounded-full text-[10px] font-black">{incomingToPrepTransfers.length} Dokumen</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-100">
                    <th className="px-5 py-3 text-[10px] font-black text-gray-400 uppercase">Ref / Tanggal</th>
                    <th className="px-5 py-3 text-[10px] font-black text-gray-400 uppercase">Work Order</th>
                    <th className="px-5 py-3 text-[10px] font-black text-gray-400 uppercase">Item &amp; Supplier</th>
                    <th className="px-5 py-3 text-[10px] font-black text-gray-400 uppercase">Penerima</th>
                    <th className="px-5 py-3 text-[10px] font-black text-gray-400 uppercase text-center">Status</th>
                    <th className="px-5 py-3 text-[10px] font-black text-gray-400 uppercase text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50 text-xs">
                  {incomingToPrepTransfers.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-10 text-center font-bold text-gray-400 uppercase text-[10px] tracking-widest">
                        Belum ada riwayat penerimaan Incoming → PREP
                      </td>
                    </tr>
                  ) : incomingToPrepTransfers.map((trf) => (
                    <tr key={trf.id} onClick={() => setDetailTransferDoc(trf)} className="hover:bg-emerald-50/30 cursor-pointer transition-colors">
                      <td className="px-5 py-3.5">
                        <div className="font-mono font-black text-gray-900">{trf.reference_no}</div>
                        <div className="text-[10px] text-gray-400 font-bold">{trf.transfer_date?.slice(0, 10) || "-"}</div>
                      </td>
                      <td className="px-5 py-3.5 font-bold text-emerald-700">{trf.source_reference || "-"}</td>
                      <td className="px-5 py-3.5">
                        {(trf.items || []).slice(0, 2).map((it: any) => (
                          <div key={it.id} className="text-[11px] font-semibold text-gray-700">
                            {it.product_name} ({Number(it.qty_sent)} {it.unit})
                            {it.supplier_name && <span className="text-orange-600"> · {it.supplier_name}</span>}
                          </div>
                        ))}
                        {(trf.items || []).length > 2 && (
                          <span className="text-[10px] text-gray-400 font-bold">+{(trf.items || []).length - 2} item lainnya</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-gray-600 font-semibold">{trf.received_by || "-"}</td>
                      <td className="px-5 py-3.5 text-center">
                        <span className={`px-2.5 py-1 rounded-full text-[9px] font-black uppercase ${
                          trf.status === "Received" ? "bg-emerald-50 text-emerald-700" : "bg-amber-100 text-amber-800"
                        }`}>
                          {trf.status === "Received" ? "Diterima PREP" : trf.status}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-center">
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); setDetailTransferDoc(trf); }}
                          className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white rounded-xl text-[10px] font-black uppercase tracking-wider transition-all"
                        >
                          Detail
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : activeTab === "dispatch" ? (
        <div className="space-y-8">
        <form onSubmit={handleDispatchPrepToProd} className="bg-white rounded-3xl border border-orange-100 shadow-sm p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-100 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center">
                <Truck size={20} />
              </div>
              <div>
                <h3 className="text-lg font-black text-gray-900">Pengiriman Barang dari Preparation (PREP) → Produksi (PROD)</h3>
                <p className="text-xs font-medium text-gray-500">
                  Kirim paket siap pakai (Component + Material Non-Mixing + Produk Material Mixing) ke Gudang Produksi.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Referensi Work Order</label>
              <select
                value={dispatchWoId}
                onChange={(e) => {
                  setDispatchWoId(e.target.value);
                  fetchWoStatusForTab(e.target.value, setDispatchWoDetail);
                }}
                className="w-full px-3 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold h-11"
              >
                <option value="">-- Pilih WO (Opsional) --</option>
                {woList.map((wo) => (
                  <option key={wo.id} value={wo.id}>{wo.reference} - {wo.product_name}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Tanggal Kirim</label>
              <input
                type="date"
                value={dispatchDate}
                onChange={(e) => setDispatchDate(e.target.value)}
                className="w-full px-3 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold h-11"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Catatan Pengiriman</label>
              <input
                type="text"
                placeholder="Mis. Shift 1 - Line Injection 2"
                value={dispatchNotes}
                onChange={(e) => setDispatchNotes(e.target.value)}
                className="w-full px-3 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold h-11"
              />
            </div>
          </div>

          {dispatchWoDetail && Array.isArray(dispatchWoDetail.material_summary) && (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
              <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                Status Material &amp; Komponen WO {dispatchWoDetail.reference}
              </p>
              <div className="flex flex-wrap gap-2">
                {dispatchWoDetail.material_summary.map((m: any) => (
                  <span
                    key={m.product_id}
                    className={`px-2.5 py-1 rounded-xl text-[10px] font-bold border ${
                      Number(m.stock_prep_ok) > 0
                        ? "bg-sky-50 border-sky-200 text-sky-800"
                        : Number(m.stock_prod_ok) > 0 && Number(m.qty_issued) >= Number(m.qty_required)
                        ? "bg-orange-50 border-orange-200 text-orange-800"
                        : "bg-white border-slate-200 text-slate-600"
                    }`}
                  >
                    {m.product_code}: PREP {Number(m.stock_prep_ok)} / PROD {Number(m.stock_prod_ok)} / Butuh {Number(m.qty_required)} {m.product_unit}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="border border-gray-100 rounded-2xl overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-100">
                  <th className="px-4 py-3 w-12 text-center">Kirim</th>
                  <th className="px-4 py-3 text-[10px] font-black text-gray-400 uppercase">Kode / Nama Produk</th>
                  <th className="px-4 py-3 text-[10px] font-black text-gray-400 uppercase">Supplier / Asal</th>
                  <th className="px-4 py-3 text-[10px] font-black text-gray-400 uppercase text-center">Stok di PREP</th>
                  <th className="px-4 py-3 text-[10px] font-black text-gray-400 uppercase text-center w-44">Qty Kirim ke PROD</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 text-xs">
                {prepLoading ? (
                  <tr><td colSpan={5} className="px-4 py-10 text-center text-gray-400 font-bold">Memuat stok PREP...</td></tr>
                ) : prepStocks.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-12 text-center text-gray-400 font-bold uppercase text-[10px] tracking-widest">
                      Tidak ada stok siap kirim di Gudang Preparation (PREP)
                    </td>
                  </tr>
                ) : (
                  prepStocks.map((s) => {
                    const sel = dispatchSelected[s.id] || { checked: true, qty: Number(s.qty_stock) };
                    return (
                      <tr key={s.id} className="hover:bg-orange-50/20">
                        <td className="px-4 py-3 text-center">
                          <input
                            type="checkbox"
                            className="w-4 h-4 accent-orange-600 cursor-pointer"
                            checked={!!sel.checked}
                            onChange={(e) =>
                              setDispatchSelected((prev) => ({
                                ...prev,
                                [s.id]: { checked: e.target.checked, qty: sel.qty }
                              }))
                            }
                          />
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-black text-gray-900">{s.product_name}</div>
                          <div className="text-[10px] font-bold text-gray-400">{s.product_code}</div>
                        </td>
                        <td className="px-4 py-3">
                          {s.supplier_name ? (
                            <span className="px-2 py-0.5 rounded bg-orange-50 text-orange-700 border border-orange-100 text-[10px] font-black">{s.supplier_name}</span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-100 text-[10px] font-black">Material Mixing / Global</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center font-black text-gray-700">
                          {Number(s.qty_stock)} {s.product_unit}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <input
                            type="number"
                            step="any"
                            min={0}
                            max={Number(s.qty_stock)}
                            disabled={!sel.checked}
                            value={sel.qty}
                            onChange={(e) =>
                              setDispatchSelected((prev) => ({
                                ...prev,
                                [s.id]: { checked: sel.checked, qty: Number(e.target.value) || 0 }
                              }))
                            }
                            className="w-28 px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-black text-center disabled:opacity-40"
                          />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isDispatchSubmitting || prepStocks.length === 0}
              className="px-8 py-3.5 bg-orange-600 hover:bg-orange-700 disabled:bg-orange-300 text-white rounded-2xl text-xs font-black uppercase tracking-wider shadow-lg shadow-orange-100 flex items-center gap-2"
            >
              <Send size={15} />
              {isDispatchSubmitting ? "Mengirim..." : "Kirim Terpilih ke Produksi (PROD)"}
            </button>
          </div>
        </form>

        {/* Riwayat Pengiriman PREP -> PROD */}
        <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-gray-100 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-black text-gray-900 uppercase tracking-wider">Riwayat Pengiriman PREP → PROD</h3>
              <p className="text-[11px] text-gray-400 font-semibold mt-0.5">Klik baris atau tombol Detail untuk melihat rincian pengiriman dan status verifikasi CheckSheet di Produksi.</p>
            </div>
            <span className="px-2.5 py-1 bg-orange-50 text-orange-700 rounded-full text-[10px] font-black">{prepToProdTransfers.length} Dokumen</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-100">
                  <th className="px-5 py-3 text-[10px] font-black text-gray-400 uppercase">Ref / Tanggal</th>
                  <th className="px-5 py-3 text-[10px] font-black text-gray-400 uppercase">Work Order</th>
                  <th className="px-5 py-3 text-[10px] font-black text-gray-400 uppercase">Item Dikirim</th>
                  <th className="px-5 py-3 text-[10px] font-black text-gray-400 uppercase">Pengirim / Penerima</th>
                  <th className="px-5 py-3 text-[10px] font-black text-gray-400 uppercase text-center">Status</th>
                  <th className="px-5 py-3 text-[10px] font-black text-gray-400 uppercase text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 text-xs">
                {prepToProdTransfers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-12 text-center font-bold text-gray-400 uppercase text-[10px] tracking-widest">
                      Belum ada riwayat pengiriman PREP → PROD
                    </td>
                  </tr>
                ) : prepToProdTransfers.map((trf) => (
                  <tr key={trf.id} onClick={() => setDetailTransferDoc(trf)} className="hover:bg-orange-50/30 cursor-pointer transition-colors">
                    <td className="px-5 py-4">
                      <div className="font-mono font-black text-gray-900">{trf.reference_no}</div>
                      <div className="text-[10px] text-gray-400 font-bold">{trf.transfer_date?.slice(0, 10) || "-"}</div>
                    </td>
                    <td className="px-5 py-4 font-bold text-emerald-700">{trf.source_reference || "-"}</td>
                    <td className="px-5 py-4 space-y-0.5">
                      {(trf.items || []).slice(0, 2).map((it: any) => (
                        <div key={it.id} className="text-[11px] font-semibold text-gray-700">
                          {it.product_name} ({Number(it.qty_sent)} {it.unit})
                          {it.supplier_name && <span className="text-orange-600"> · {it.supplier_name}</span>}
                        </div>
                      ))}
                      {(trf.items || []).length > 2 && (
                        <span className="text-[10px] text-gray-400 font-bold">+{(trf.items || []).length - 2} item lainnya</span>
                      )}
                    </td>
                    <td className="px-5 py-4 text-[11px]">
                      <div className="font-bold text-gray-700">Kirim: {trf.transferred_by || "-"}</div>
                      <div className="text-gray-400 font-semibold">Terima: {trf.received_by || "Menunggu CheckSheet"}</div>
                    </td>
                    <td className="px-5 py-4 text-center">
                      <span className={`px-2.5 py-1 rounded-full text-[9px] font-black uppercase ${
                        trf.status === "Received" ? "bg-emerald-50 text-emerald-700" : "bg-amber-100 text-amber-800"
                      }`}>
                        {trf.status === "Received" ? "Diterima PROD" : trf.status}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-center">
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setDetailTransferDoc(trf); }}
                        className="px-3 py-1.5 bg-orange-50 hover:bg-orange-600 text-orange-700 hover:text-white rounded-xl text-[10px] font-black uppercase tracking-wider transition-all"
                      >
                        Detail
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          
          {/* Replacement Table List */}
          <div className={`bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden min-h-[400px] flex flex-col transition-all duration-300 ${selectedReplacement ? "lg:col-span-6" : "lg:col-span-12"}`}>
            <div className="p-5 border-b border-gray-100 flex items-center justify-between gap-4">
              <h3 className="text-base font-black text-gray-900 uppercase tracking-wide">Antrean Pengiriman Ulang Komponen</h3>
              <div className="relative w-64">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                <input
                  type="text"
                  placeholder="Cari komponen, No WO..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-12 pr-4 py-2.5 bg-gray-50 border-none rounded-2xl text-xs font-semibold focus:ring-2 focus:ring-emerald-500/20 focus:bg-white outline-none transition-all"
                />
              </div>
            </div>

            <div className="overflow-x-auto flex-1">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50/50">
                    <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">ID Tiket</th>
                    <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">No. WO</th>
                    <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Komponen Logam</th>
                    <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest text-center">Jumlah</th>
                    <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest text-center">Status</th>
                    <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {replacementsLoading ? (
                    Array.from({ length: 3 }).map((_, i) => (
                      <tr key={i} className="animate-pulse">
                        <td colSpan={6} className="px-6 py-6"><div className="h-10 bg-gray-50 rounded-xl w-full"></div></td>
                      </tr>
                    ))
                  ) : replacements.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-6 py-24 text-center font-bold text-gray-400 uppercase tracking-widest text-sm bg-gray-50/10">
                        Tidak Ada Antrean Pengganti Komponen
                      </td>
                    </tr>
                  ) : replacements.filter(r => {
                    const term = search.toLowerCase();
                    return (
                      String(r.id).includes(term) ||
                      r.wo_reference?.toLowerCase().includes(term) ||
                      r.product_name?.toLowerCase().includes(term) ||
                      r.product_code?.toLowerCase().includes(term)
                    );
                  }).map((r) => (
                    <tr
                      key={r.id}
                      onClick={() => {
                        setSelectedReplacement(r);
                        setScannedShipLot(null);
                        setSelectedSupplierId("");
                      }}
                      className={`cursor-pointer transition-colors group ${
                        selectedReplacement?.id === r.id ? "bg-emerald-50/30 hover:bg-emerald-50/50" : "hover:bg-gray-50/50"
                      }`}
                    >
                      <td className="px-6 py-5">
                        <div className="font-black text-gray-950 text-sm">REP-{String(r.id).padStart(4, "0")}</div>
                        <div className="text-[9px] font-bold text-gray-400 mt-0.5">Dibuat: {r.created_at?.split("T")[0] || "-"}</div>
                      </td>
                      <td className="px-6 py-5">
                        <div className="font-black text-emerald-700 text-xs">{r.wo_reference}</div>
                      </td>
                      <td className="px-6 py-5">
                        <div className="font-bold text-gray-800 text-xs truncate max-w-[180px]">{r.product_name}</div>
                        <div className="text-[9px] font-bold text-gray-400 uppercase tracking-wider mt-0.5">{r.product_code}</div>
                      </td>
                      <td className="px-6 py-5 text-center font-black text-gray-950 text-xs">
                        {r.qty_requested} Pcs
                      </td>
                      <td className="px-6 py-5 text-center">
                        <div className="flex justify-center">
                          {r.status === "PENDING_QC" ? (
                            <span className="px-2.5 py-1 bg-purple-50 text-purple-600 border border-purple-200 text-[9px] font-black rounded-full uppercase tracking-wider flex items-center gap-1">
                              <Clock size={10} /> Menunggu QC (Molding NG)
                            </span>
                          ) : r.status === "PENDING" ? (
                            <span className="px-2.5 py-1 bg-emerald-50 text-emerald-600 border border-emerald-200 text-[9px] font-black rounded-full uppercase tracking-wider flex items-center gap-1 animate-pulse">
                              <CheckCircle2 size={10} /> Diverifikasi QC (Siap Kirim)
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 bg-blue-50 text-blue-600 border border-blue-200 text-[9px] font-black rounded-full uppercase tracking-wider flex items-center gap-1">
                              <CheckCircle2 size={10} /> Kembali ke Produksi
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-5 text-center">
                        <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-gray-100 text-gray-400 group-hover:bg-emerald-600 group-hover:text-white transition-all">
                          <ArrowRight size={12} />
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Selected Replacement Detail Panel */}
          {selectedReplacement && (
            <div className="lg:col-span-6 bg-white border border-gray-100 rounded-3xl shadow-sm p-6 space-y-6 animate-in slide-in-from-right duration-300">
              <div className="flex justify-between items-start border-b border-gray-100 pb-4">
                <div>
                  <span className="px-2.5 py-1 bg-amber-50 text-amber-700 text-[9px] font-black rounded-full uppercase tracking-wider">
                    Detail Pengiriman Ulang Komponen
                  </span>
                  <h2 className="text-2xl font-black text-gray-900 mt-2">REP-{String(selectedReplacement.id).padStart(4, "0")}</h2>
                  <p className="text-xs font-semibold text-gray-400 mt-1">
                    Untuk Work Order: <span className="font-bold text-emerald-600">{selectedReplacement.wo_reference}</span>
                  </p>
                </div>
                <button 
                  onClick={() => {
                    setSelectedReplacement(null);
                    setScannedShipLot(null);
                  }}
                  className="px-2.5 py-1 bg-gray-100 text-gray-400 hover:bg-gray-200 rounded-lg text-xs font-bold transition-all"
                >
                  Tutup [X]
                </button>
              </div>

              <div className="bg-gray-50/80 border border-gray-100 p-4 rounded-2xl space-y-3">
                <div>
                  <span className="text-[9px] font-black text-gray-400 uppercase tracking-widest">Komponen Logam yang Diminta</span>
                  <p className="text-sm font-black text-gray-900 mt-0.5">{selectedReplacement.product_name}</p>
                  <p className="text-[10px] font-bold text-gray-500 uppercase mt-0.5">{selectedReplacement.product_code}</p>
                </div>
                
                <div className="grid grid-cols-2 gap-4 border-t border-gray-200/50 pt-3">
                  <div>
                    <span className="text-[9px] font-black text-gray-400 uppercase tracking-widest">Jumlah Permintaan</span>
                    <p className="text-sm font-black text-gray-800 mt-0.5">{selectedReplacement.qty_requested} Pcs</p>
                  </div>
                  <div>
                    <span className="text-[9px] font-black text-gray-400 uppercase tracking-widest">Status Pengiriman</span>
                    <p className="text-xs font-black mt-0.5">
                      {selectedReplacement.status === "PENDING_QC" ? (
                        <span className="text-purple-600">MENUNGGU VERIFIKASI QC</span>
                      ) : selectedReplacement.status === "PENDING" ? (
                        <span className="text-emerald-600 font-extrabold">DIVERIFIKASI QC (SIAP KIRIM)</span>
                      ) : (
                        <span className="text-blue-600 font-extrabold">KEMBALI KE PRODUKSI</span>
                      )}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 border-t border-gray-200/50 pt-3">
                  <div>
                    <span className="text-[9px] font-black text-gray-400 uppercase tracking-widest">Asal Gudang</span>
                    <p className="text-xs font-black text-gray-800 mt-0.5">MATKOM (Gudang Utama)</p>
                  </div>
                  <div>
                    <span className="text-[9px] font-black text-gray-400 uppercase tracking-widest">Tujuan Gudang</span>
                    <p className="text-xs font-black text-gray-800 mt-0.5">Produksi (WH 2)</p>
                  </div>
                </div>
              </div>

              {selectedReplacement.status === "PENDING_QC" && (
                <div className="p-5 bg-purple-50 border border-purple-100 text-purple-700 rounded-3xl text-center space-y-2 animate-in fade-in duration-200">
                  <Clock className="mx-auto text-purple-500 animate-pulse" size={24} />
                  <h4 className="text-xs font-black uppercase tracking-widest">Menunggu Verifikasi QC</h4>
                  <p className="text-[10px] font-semibold text-purple-600/80 leading-relaxed">
                    Penggantian bahan baku ini terkunci dan baru dapat dikirim setelah laporan NG diverifikasi oleh Quality Control di menu QC Logs.
                  </p>
                </div>
              )}

              {selectedReplacement.status === "PENDING" && (() => {
                const replacementStocks = matkomStocks.filter(
                  (s) => String(s.product_id) === String(selectedReplacement.product_id) && s.supplier_id !== null
                );
                const isMultiVendor = replacementStocks.length > 0;
                const isShipDisabled = isShipping || (isMultiVendor && !selectedSupplierId);

                return (
                  <div className="space-y-4">
                    {isMultiVendor && (
                      <div className="space-y-2">
                        <label className="text-xs font-black text-gray-500 uppercase tracking-widest block">Pilih Vendor (Stok MATKOM)</label>
                        <select
                          value={selectedSupplierId}
                          onChange={(e) => setSelectedSupplierId(e.target.value)}
                          required
                          className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-2xl text-xs font-bold uppercase tracking-wider outline-none focus:ring-2 focus:ring-emerald-500/20 transition-all h-12"
                        >
                          <option value="">-- Pilih Vendor --</option>
                          {replacementStocks.map((stockItem) => (
                            <option key={stockItem.supplier_id} value={stockItem.supplier_id}>
                              {stockItem.supplier_name} - Tersedia: {Number(stockItem.qty_system).toLocaleString()} Pcs
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="p-4 bg-emerald-50 border border-emerald-100 rounded-2xl flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-emerald-500 flex items-center justify-center text-white animate-pulse">
                          <ScanLine size={16} />
                        </div>
                        <div>
                          <h4 className="text-xs font-black text-emerald-950 uppercase tracking-wide">Scan Barcode untuk Pengiriman</h4>
                          <p className="text-[10px] text-emerald-700 leading-tight mt-0.5">
                            Tembak barcode label lot komponen pengganti. Format: <code className="bg-emerald-100 px-1 py-0.5 rounded font-mono">KodeBarang|LotNo|Qty</code>
                          </p>
                        </div>
                      </div>
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping"></span>
                    </div>

                    <form onSubmit={handleManualShipScanSubmit} className="flex gap-2">
                      <input
                        type="text"
                        placeholder="Contoh: KodeBarang|LOT2026-001|2000"
                        value={shipBarcodeInput}
                        onChange={(e) => setShipBarcodeInput(e.target.value)}
                        className="flex-1 px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-2xl text-xs font-semibold outline-none focus:ring-2 focus:ring-emerald-500/20 focus:bg-white transition-all"
                      />
                      <button
                        type="submit"
                        className="bg-gray-900 hover:bg-emerald-600 text-white px-4 rounded-2xl text-xs font-black uppercase tracking-wider transition-all"
                      >
                        Simulasi Scan
                      </button>
                    </form>

                    {scannedShipLot && (
                      <div className="bg-emerald-50/40 border border-emerald-200 p-4 rounded-2xl space-y-2">
                        <span className="text-[10px] font-black text-emerald-800 uppercase tracking-wider block">Lot Pengganti Terverifikasi</span>
                        <div className="flex justify-between items-center text-xs font-bold text-gray-700">
                          <div>
                            <p>Kode: {scannedShipLot.product_code}</p>
                            <p className="text-gray-400 font-normal mt-0.5">Lot: {scannedShipLot.lot_number}</p>
                          </div>
                          <p className="text-emerald-600 text-sm font-black">{scannedShipLot.qty} Pcs</p>
                        </div>
                      </div>
                    )}

                    <button
                      onClick={handleShipReplacement}
                      disabled={isShipDisabled}
                      className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-300 text-white rounded-2xl font-black text-xs uppercase tracking-wider transition-all shadow-lg shadow-emerald-100 flex items-center justify-center gap-2 active:scale-95"
                    >
                      <Check size={16} strokeWidth={3} />
                      <span>{isShipping ? "Memproses..." : "Konfirmasi & Kirim Pengganti"}</span>
                    </button>
                  </div>
                );
              })()}

              {selectedReplacement.status === "SHIPPED" && (
                <div className="p-4 bg-blue-50 border border-blue-100 text-blue-700 rounded-2xl text-center text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5">
                  <CheckCircle2 size={16} /> Komponen Pengganti Telah Kembali ke Produksi
                </div>
              )}
            </div>
          )}

        </div>
      )}

      {/* CREATE REALIZATION TRANSFER MODAL */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-[2.5rem] w-full max-w-2xl border border-gray-100 shadow-2xl p-8 space-y-6 max-h-[90vh] overflow-y-auto animate-in zoom-in-95 duration-200">
            
            <div className="flex justify-between items-center border-b border-gray-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <ArrowRightLeft size={20} />
                </div>
                <div>
                  <h3 className="text-lg font-black text-gray-900">Buat Permintaan Pengeluaran Material</h3>
                  <p className="text-xs text-gray-400 font-bold mt-0.5">Alokasikan material dari Work Order aktif ke draf pengeluaran baru</p>
                </div>
              </div>
              <button 
                onClick={() => {
                  setIsModalOpen(false);
                  setSelectedWoId("");
                  setSelectedWoDetails(null);
                  setNewIssDetails([]);
                }}
                className="text-gray-400 hover:text-gray-600 font-bold"
              >
                [X]
              </button>
            </div>

            <form onSubmit={handleCreateIssuance} className="space-y-6">
              
              <div className="space-y-2">
                <label className="text-xs font-black text-gray-400 uppercase tracking-widest">Pilih Perintah Kerja (Work Order)</label>
                <select
                  value={selectedWoId}
                  onChange={(e) => handleWoSelection(e.target.value)}
                  required
                  className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-emerald-500/20 focus:bg-white transition-all appearance-none h-12"
                >
                  <option value="">-- Pilih Work Order Aktif --</option>
                  {woList.map(wo => (
                    <option key={wo.id} value={wo.id}>
                      {wo.reference} - {wo.product_name} ({Number(wo.target_qty)} Pcs)
                    </option>
                  ))}
                </select>
              </div>

              {selectedWoDetails && (
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-black text-gray-400 uppercase tracking-widest">Tanggal Keluar</label>
                    <input
                      type="date"
                      value={issDate}
                      onChange={(e) => setIssDate(e.target.value)}
                      required
                      className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold outline-none h-12"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-black text-gray-400 uppercase tracking-widest">Catatan / Penerima</label>
                    <input
                      type="text"
                      placeholder="Contoh: Realisasi Mixing Shift 2"
                      value={issNote}
                      onChange={(e) => setIssNote(e.target.value)}
                      className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold outline-none h-12"
                    />
                  </div>
                </div>
              )}

              {stocksLoading ? (
                <div className="text-center py-8 text-xs font-black text-gray-400 animate-pulse uppercase tracking-wider">
                  Memuat informasi ketersediaan vendor...
                </div>
              ) : (
                selectedWoDetails && newIssDetails.length > 0 && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-1.5">
                      <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">
                        Alokasi Material: MATKOM Incoming → Preparation (PREP)
                      </span>
                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                        Bisa split multi-supplier &amp; parsial sesuai kekurangan WO
                      </span>
                    </div>

                    <div className="space-y-4 max-h-80 overflow-y-auto pr-1">
                      {newIssDetails.map((det, idx) => {
                        const componentStocks = matkomStocks.filter(
                          (s) => String(s.product_id) === String(det.product_id)
                        );
                        const vendorStocks = componentStocks.filter(s => s.supplier_id !== null);
                        const isMultiVendor = vendorStocks.length > 0;
                        const canSplit = vendorStocks.length > 1;
                        const allocs = det.allocations || [];
                        const sumAlloc = Number(allocs.reduce((s: number, a: any) => s + (Number(a.qty_to_issue) || 0), 0).toFixed(4));
                        const remainingAfter = Number((Number(det.qty_required) - sumAlloc).toFixed(4));
                        const isOver = sumAlloc > Number(det.qty_required) + 0.0001;
                        const isFulfilled = Number(det.qty_required) <= 0;

                        return (
                          <div key={det.product_id || idx} className={`border p-4 rounded-2xl space-y-3 ${isFulfilled ? "bg-emerald-50/40 border-emerald-200" : isOver ? "bg-red-50/40 border-red-300" : "bg-gray-50/30 border-gray-100"}`}>
                            <div className="flex justify-between items-start text-xs gap-2">
                              <div>
                                <p className="font-black text-gray-800">{det.product_name}</p>
                                <p className="text-[9px] font-bold text-gray-400 uppercase">{det.product_code}</p>
                                <div className="flex flex-wrap gap-1 mt-1">
                                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[8px] font-black uppercase">
                                    WO: {det.qty_total_wo} | Dirilis: {det.qty_issued} | Draft: {det.qty_in_draft}
                                  </span>
                                  {!!det.use_std_packaging && Number(det.std_packaging_qty || 0) > 0 && (
                                    <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 text-[8px] font-black uppercase">
                                      Std. Pack: {Number(det.std_packaging_qty)} {det.product_unit}/{det.std_packaging_unit || "PACK"}
                                    </span>
                                  )}
                                  {!!det.is_rounded_up && (
                                    <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[8px] font-black uppercase">
                                      Bulatkan ↑ {det.qty_bom_raw !== null && det.qty_bom_raw !== undefined ? `(BOM: ${Number(det.qty_bom_raw)})` : ""}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                {isFulfilled ? (
                                  <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 text-[9px] font-black uppercase">
                                    Terpenuhi (100%)
                                  </span>
                                ) : (
                                  <span className="font-bold text-gray-500">
                                    Sisa Kekurangan: <span className="font-black text-gray-900">{det.qty_required} {det.product_unit || "Pcs"}</span>
                                  </span>
                                )}
                              </div>
                            </div>

                            {!isFulfilled && (
                              <div className="space-y-2">
                                {allocs.map((alloc: any, aIdx: number) => (
                                  <div key={alloc.key || aIdx} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-end">
                                    <div className="md:col-span-7 space-y-1">
                                      <label className="text-[9px] font-black text-gray-400 uppercase tracking-wider">
                                        {isMultiVendor ? `Vendor / Supplier #${aIdx + 1} (Stok Incoming)` : "Stok Komponen Utama (Incoming)"}
                                      </label>
                                      {isMultiVendor ? (
                                        <select
                                          value={alloc.supplier_id}
                                          onChange={(e) => handleAllocationChange(idx, aIdx, "supplier_id", e.target.value)}
                                          required={Number(alloc.qty_to_issue) > 0}
                                          className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-bold outline-none"
                                        >
                                          <option value="">-- Pilih Vendor --</option>
                                          {vendorStocks.map((stockItem) => (
                                            <option key={stockItem.supplier_id} value={stockItem.supplier_id}>
                                              {stockItem.supplier_name} - Tersedia: {Number(stockItem.qty_system)} {det.product_unit}
                                            </option>
                                          ))}
                                        </select>
                                      ) : (
                                        <div className="px-3 py-2 bg-gray-100 rounded-xl text-xs font-bold text-gray-500">
                                          {componentStocks.length > 0
                                            ? `Global Stock Incoming: ${Number(componentStocks[0].qty_system)} ${det.product_unit}`
                                            : "Tidak ada stock di MATKOM Incoming"}
                                        </div>
                                      )}
                                    </div>

                                    <div className={`${allocs.length > 1 ? "md:col-span-4" : "md:col-span-5"} space-y-1`}>
                                      <label className="text-[9px] font-black text-gray-400 uppercase tracking-wider">QTY Dikeluarkan</label>
                                      <div className="flex items-center gap-2">
                                        <input
                                          type="number"
                                          min={0}
                                          step="any"
                                          max={det.qty_required}
                                          value={alloc.qty_to_issue}
                                          onChange={(e) => handleAllocationChange(idx, aIdx, "qty_to_issue", Number(e.target.value))}
                                          className="w-full px-3 py-1.5 bg-white border border-gray-200 rounded-xl text-xs font-black text-center h-[34px]"
                                        />
                                        <span className="text-[10px] font-black text-gray-400 uppercase">{det.product_unit || "Pcs"}</span>
                                      </div>
                                    </div>

                                    {allocs.length > 1 && (
                                      <div className="md:col-span-1 flex justify-center pb-1">
                                        <button
                                          type="button"
                                          onClick={() => handleRemoveAllocationRow(idx, aIdx)}
                                          className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg"
                                          title="Hapus baris split"
                                        >
                                          <Trash2 size={14} />
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                ))}

                                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                  <div>
                                    {canSplit && (
                                      <button
                                        type="button"
                                        onClick={() => handleAddAllocationRow(idx)}
                                        className="text-[10px] font-black text-sky-700 hover:text-sky-900 bg-sky-50 hover:bg-sky-100 border border-sky-200 px-2.5 py-1 rounded-lg uppercase tracking-wider"
                                      >
                                        + Split Supplier
                                      </button>
                                    )}
                                  </div>
                                  <p className={`text-[10px] font-bold ${isOver ? "text-red-600" : remainingAfter > 0 ? "text-amber-700" : "text-emerald-700"}`}>
                                    Total Alokasi: {sumAlloc} / {det.qty_required} {det.product_unit}
                                    {isOver
                                      ? " (Melebihi sisa kekurangan!)"
                                      : remainingAfter > 0
                                      ? ` • Sisa ${remainingAfter} ${det.product_unit} bisa dibuat transaksi susulan`
                                      : " • Pas penuh"}
                                  </p>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )
              )}

              {/* Submit Buttons */}
              <div className="pt-4 flex gap-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => {
                    setIsModalOpen(false);
                    setSelectedWoId("");
                    setSelectedWoDetails(null);
                    setNewIssDetails([]);
                  }}
                  className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-500 py-3.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all h-12"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !selectedWoDetails || newIssDetails.length === 0}
                  className="flex-1 bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-300 text-white py-3.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all shadow-md shadow-emerald-100 h-12"
                >
                  {isSubmitting ? "Menyimpan..." : "Buat Draf Permintaan"}
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* MODAL DETAIL BATCH MIXING */}
      {detailMixBatch && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-[2.5rem] w-full max-w-2xl border border-gray-100 shadow-2xl p-8 space-y-6 max-h-[90vh] overflow-y-auto animate-in zoom-in-95 duration-200">
            <div className="flex justify-between items-start border-b border-gray-100 pb-4">
              <div>
                <span className="px-2.5 py-1 bg-sky-50 text-sky-700 text-[9px] font-black rounded-full uppercase tracking-wider">
                  Detail Transaksi Batch Mixing (PREP)
                </span>
                <h3 className="text-2xl font-black text-gray-900 mt-2">{detailMixBatch.reference}</h3>
                <p className="text-xs font-semibold text-gray-500 mt-0.5">
                  Tanggal: {detailMixBatch.date || "-"} · WO: <span className="font-bold text-emerald-700">{detailMixBatch.wo_reference || "-"}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailMixBatch(null)}
                className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-600 rounded-xl text-xs font-black uppercase"
              >
                Tutup [X]
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="bg-sky-50/70 border border-sky-100 p-3.5 rounded-2xl col-span-2">
                <span className="text-[9px] font-black text-sky-600 uppercase tracking-widest block">Produk Hasil Mixing</span>
                <p className="font-black text-sky-900 mt-1">{detailMixBatch.target_product_name}</p>
                <p className="text-[10px] font-mono text-sky-600">{detailMixBatch.target_product_code}</p>
              </div>
              <div className="bg-gray-50 p-3.5 rounded-2xl">
                <span className="text-[9px] font-black text-gray-400 uppercase tracking-widest block">Qty Output</span>
                <p className="text-lg font-black text-sky-700 mt-0.5">{Number(detailMixBatch.target_qty || 0).toLocaleString()} KG</p>
              </div>
              <div className="bg-amber-50/70 p-3.5 rounded-2xl">
                <span className="text-[9px] font-black text-amber-600 uppercase tracking-widest block">Yield Loss / Susut</span>
                <p className="text-lg font-black text-amber-700 mt-0.5">{Number(detailMixBatch.yield_loss_qty || 0).toLocaleString()} KG</p>
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Daftar Bahan Asal (Input Mixing)</h4>
              <div className="border border-gray-100 rounded-2xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-50 text-[10px] font-black text-gray-400 uppercase border-b border-gray-100">
                    <tr>
                      <th className="px-4 py-3">Kode / Nama Material</th>
                      <th className="px-4 py-3">Supplier Asal</th>
                      <th className="px-4 py-3 text-right">Qty Dipakai</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {(detailMixBatch.inputs || []).map((inp: any) => (
                      <tr key={inp.id}>
                        <td className="px-4 py-3">
                          <p className="font-bold text-gray-900">{inp.source_product_name}</p>
                          <p className="text-[10px] font-mono text-gray-400">{inp.source_product_code}</p>
                        </td>
                        <td className="px-4 py-3 font-semibold text-orange-700">{inp.supplier_name || "Global / Non-Vendor"}</td>
                        <td className="px-4 py-3 text-right font-black text-gray-900">
                          {Number(inp.qty_used || 0).toLocaleString()} {inp.source_product_unit}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-slate-50 rounded-2xl p-4 flex flex-wrap justify-between items-center gap-3 text-xs">
              <div>
                <span className="text-[10px] font-black text-gray-400 uppercase block">Catatan</span>
                <p className="font-semibold text-gray-700 mt-0.5">{detailMixBatch.notes || "-"}</p>
              </div>
              <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase ${detailMixBatch.status === "Sent" ? "bg-emerald-100 text-emerald-700" : "bg-sky-100 text-sky-700"}`}>
                {detailMixBatch.status === "Sent" ? "Terkirim ke PROD" : "Siap di PREP"}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DETAIL TRANSFER (INCOMING -> PREP / PREP -> PROD) */}
      {detailTransferDoc && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-[2.5rem] w-full max-w-2xl border border-gray-100 shadow-2xl p-8 space-y-6 max-h-[90vh] overflow-y-auto animate-in zoom-in-95 duration-200">
            <div className="flex justify-between items-start border-b border-gray-100 pb-4">
              <div>
                <span className={`px-2.5 py-1 text-[9px] font-black rounded-full uppercase tracking-wider ${
                  detailTransferDoc.transfer_type === "INCOMING_TO_PREP"
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-orange-50 text-orange-700"
                }`}>
                  {detailTransferDoc.transfer_type === "INCOMING_TO_PREP"
                    ? "Detail Transfer Incoming → PREP"
                    : "Detail Transfer PREP → PROD"}
                </span>
                <h3 className="text-2xl font-black text-gray-900 mt-2 font-mono">{detailTransferDoc.reference_no}</h3>
                <p className="text-xs font-semibold text-gray-500 mt-0.5">
                  Work Order: <span className="font-bold text-emerald-700">{detailTransferDoc.source_reference || "-"}</span> · Status:{" "}
                  <span className="font-black text-gray-900 uppercase">{detailTransferDoc.status}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailTransferDoc(null)}
                className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-600 rounded-xl text-xs font-black uppercase"
              >
                Tutup [X]
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs">
              <div className="bg-gray-50 p-4 rounded-2xl space-y-1">
                <span className="text-[9px] font-black text-gray-400 uppercase tracking-widest block">Pengiriman</span>
                <p className="font-bold text-gray-900">{detailTransferDoc.from_warehouse_name || "-"}</p>
                <p className="text-gray-500 font-semibold">Oleh: {detailTransferDoc.transferred_by || "-"}</p>
                <p className="text-gray-400 font-semibold">Tanggal: {detailTransferDoc.transfer_date?.slice(0, 10) || "-"}</p>
              </div>
              <div className="bg-emerald-50/50 border border-emerald-100 p-4 rounded-2xl space-y-1">
                <span className="text-[9px] font-black text-emerald-600 uppercase tracking-widest block">Penerimaan (CheckSheet)</span>
                <p className="font-bold text-gray-900">{detailTransferDoc.to_warehouse_name || "-"}</p>
                <p className="text-gray-600 font-semibold">Oleh: {detailTransferDoc.received_by || "Menunggu Verifikasi"}</p>
                <p className="text-gray-400 font-semibold">Tanggal: {detailTransferDoc.received_date?.slice(0, 10) || "-"}</p>
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Daftar Item Transaksi</h4>
              <div className="border border-gray-100 rounded-2xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-50 text-[10px] font-black text-gray-400 uppercase border-b border-gray-100">
                    <tr>
                      <th className="px-4 py-3">Kode / Nama Produk</th>
                      <th className="px-4 py-3">Supplier</th>
                      <th className="px-4 py-3 text-center">Dikirim</th>
                      <th className="px-4 py-3 text-center">Diterima OK</th>
                      <th className="px-4 py-3 text-center">Ditolak</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {(detailTransferDoc.items || []).map((it: any) => (
                      <tr key={it.id}>
                        <td className="px-4 py-3">
                          <p className="font-bold text-gray-900">{it.product_name}</p>
                          <p className="text-[10px] font-mono text-gray-400">{it.product_code}</p>
                        </td>
                        <td className="px-4 py-3 font-semibold text-orange-700">{it.supplier_name || "Mixing / Global"}</td>
                        <td className="px-4 py-3 text-center font-bold">{Number(it.qty_sent || 0).toLocaleString()} {it.unit}</td>
                        <td className="px-4 py-3 text-center font-black text-emerald-700">
                          {detailTransferDoc.status === "Received" ? `${Number(it.qty_received || 0).toLocaleString()} ${it.unit}` : "-"}
                        </td>
                        <td className="px-4 py-3 text-center font-black text-rose-600">
                          {Number(it.qty_rejected || 0) > 0 ? `${Number(it.qty_rejected).toLocaleString()} ${it.unit}` : "-"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {detailTransferDoc.notes && (
              <div className="bg-slate-50 rounded-2xl p-4 text-xs">
                <span className="text-[10px] font-black text-gray-400 uppercase block">Catatan</span>
                <p className="font-semibold text-gray-700 mt-1">{detailTransferDoc.notes}</p>
              </div>
            )}
          </div>
        </div>
      )}

    </div>
  );
}
