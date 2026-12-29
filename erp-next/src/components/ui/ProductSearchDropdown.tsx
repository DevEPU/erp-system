"use client";

import { useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import { Search, ChevronDown, Package, X } from "lucide-react";

export type ProductOption = {
  id: number;
  product_name: string;
  product_code?: string;
  product_unit?: string;
  product_price?: number;
  sell_price_l1?: number;
  sale_price?: number;
  is_asset?: boolean | number;
  category_id?: number;
  category_name?: string;
  category?: { id: number; category_name: string };
  [key: string]: any;
};

type Props = {
  products: ProductOption[];
  value: number | string | null | undefined;
  onChange: (product: ProductOption) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  /** Show sale_price instead of product_price in badge */
  useSalePrice?: boolean;
};

export default function ProductSearchDropdown({
  products,
  value,
  onChange,
  placeholder = "Pilih Produk...",
  disabled = false,
  className = "",
  useSalePrice = false,
}: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [coords, setCoords] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const computeCoords = useCallback(() => {
    if (!wrapperRef.current) return null;
    const rect = wrapperRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const panelWidth = Math.min(Math.max(rect.width, 400), window.innerWidth - 24);
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - panelWidth - 12));

    if (spaceBelow < 260 && spaceAbove > spaceBelow) {
      return {
        bottom: window.innerHeight - rect.top + 6,
        left,
        width: panelWidth,
        maxHeight: Math.max(180, Math.min(300, spaceAbove - 90)),
      };
    }
    return {
      top: rect.bottom + 6,
      left,
      width: panelWidth,
      maxHeight: Math.max(180, Math.min(300, spaceBelow - 90)),
    };
  }, []);

  const updatePosition = useCallback(() => {
    const next = computeCoords();
    if (next) setCoords(next);
  }, [computeCoords]);

  // Close on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        wrapperRef.current && !wrapperRef.current.contains(target) &&
        (!panelRef.current || !panelRef.current.contains(target))
      ) {
        setIsOpen(false);
        setSearch("");
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  // Position synchronously BEFORE browser paint so the portal never flashes at left:0
  useLayoutEffect(() => {
    if (!isOpen) return;
    const next = computeCoords();
    if (next) setCoords(next);
  }, [isOpen, computeCoords]);

  // Focus input and reposition on scroll/resize
  useEffect(() => {
    if (!isOpen) return;
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 20);
    const onScrollOrResize = () => updatePosition();
    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [isOpen, updatePosition]);

  const normalize = (s: string) => s.toLowerCase().replace(/\s+/g, "");
  const getCategoryLabel = (p: ProductOption) => p.category?.category_name || p.category_name || "";

  const uniqueProducts = useMemo(() => {
    const seen = new Set<string>();
    const list: ProductOption[] = [];
    for (const p of products) {
      if (!p) continue;
      const key = String(p.id);
      if (seen.has(key)) continue;
      seen.add(key);
      list.push(p);
    }
    return list;
  }, [products]);

  const filtered = uniqueProducts.filter((p) => {
    const q = normalize(search);
    if (!q) return true;
    return (
      normalize(p.product_name || "").includes(q) ||
      normalize(p.product_code || "").includes(q) ||
      normalize(getCategoryLabel(p)).includes(q)
    );
  });

  const selected = uniqueProducts.find((p) => String(p.id) === String(value));

  const displayPrice = (p: ProductOption) => {
    const price = useSalePrice
      ? Number(p.sell_price_l1 || p.sale_price || p.product_price || 0)
      : Number(p.product_price || 0);
    return price > 0 ? `Rp ${price.toLocaleString("id-ID")}` : "–";
  };

  return (
    <div className={`relative ${className}`} ref={wrapperRef}>
      {/* Trigger button */}
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          if (!disabled) {
            if (!isOpen) {
              const next = computeCoords();
              if (next) setCoords(next);
              setIsOpen(true);
            } else {
              setIsOpen(false);
            }
            setSearch("");
          }
        }}
        className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 border rounded-xl bg-white text-left transition-all
          ${disabled ? "opacity-60 cursor-not-allowed bg-gray-50" : "hover:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-300"}
          ${isOpen ? "border-emerald-500 ring-2 ring-emerald-100" : "border-gray-200"}`}
      >
        <div className="flex items-center gap-2 flex-1 min-w-0">
          {selected ? (
            <>
              <div className="shrink-0 w-6 h-6 rounded-lg bg-emerald-100 text-emerald-600 flex items-center justify-center">
                <Package size={12} />
              </div>
              <div className="flex-1 min-w-0">
                <span className="text-[10px] font-black text-blue-600 uppercase tracking-tighter block leading-none">
                  {getCategoryLabel(selected) || "–"}
                </span>
                <span className="text-sm font-bold text-gray-900 truncate block">
                  {selected.product_name}
                </span>
              </div>
              {selected.product_code && (
                <span className="shrink-0 text-[9px] font-black bg-gray-100 border border-gray-200 text-gray-500 px-1.5 py-0.5 rounded uppercase tracking-tighter">
                  {selected.product_code}
                </span>
              )}
            </>
          ) : (
            <span className="text-gray-400 text-sm font-medium truncate">{placeholder}</span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {selected && !disabled && (
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                onChange({ id: 0, product_name: "", product_code: "" } as ProductOption);
              }}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.click()}
              className="p-0.5 rounded-full hover:bg-gray-100 text-gray-300 hover:text-red-400 transition-colors"
            >
              <X size={13} />
            </span>
          )}
          <ChevronDown
            size={15}
            className={`text-gray-400 transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
          />
        </div>
      </button>

      {/* Dropdown panel rendered in Portal so it is NEVER clipped by overflow tables/modals */}
      {isOpen && coords && typeof document !== "undefined" &&
        createPortal(
          <div
            ref={panelRef}
            style={{
              position: "fixed",
              top: coords.top,
              bottom: coords.bottom,
              left: coords.left,
              width: coords.width,
              zIndex: 99999,
            }}
            className="bg-white border border-gray-200 rounded-2xl shadow-2xl overflow-hidden"
          >
            {/* Search input */}
            <div className="flex items-center gap-2 px-3.5 py-2.5 border-b border-gray-100 bg-gray-50/80">
              <Search size={14} className="text-emerald-500 shrink-0" />
              <input
                ref={inputRef}
                type="text"
                placeholder="Cari nama / kode / kategori..."
                className="flex-1 bg-transparent text-sm outline-none placeholder:text-gray-400 font-medium text-gray-900"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            {/* Counter */}
            <div className="px-3.5 py-1.5 bg-gray-50/50 border-b border-gray-100 text-[10px] text-gray-500 font-bold flex items-center justify-between">
              <span>{filtered.length} produk ditemukan</span>
              {search && <span className="text-emerald-600">Filter: &quot;{search}&quot;</span>}
            </div>

            {/* Options list */}
            <div style={{ maxHeight: coords.maxHeight }} className="overflow-y-auto divide-y divide-gray-50">
              {filtered.length === 0 ? (
                <div className="py-8 text-center text-sm text-gray-400 font-medium">
                  Produk tidak ditemukan
                </div>
              ) : (
                filtered.map((p, idx) => {
                  const isSelected = String(p.id) === String(value);
                  return (
                    <button
                      key={`${p.id}-${idx}`}
                      type="button"
                      onClick={() => {
                        onChange(p);
                        setIsOpen(false);
                        setSearch("");
                      }}
                      className={`w-full flex items-start justify-between gap-3 px-4 py-3 text-left transition-colors
                        ${isSelected
                          ? "bg-emerald-50 text-emerald-800"
                          : "hover:bg-gray-50 text-gray-700"
                        }`}
                    >
                      {/* Left: category + name */}
                      <div className="flex-1 min-w-0">
                        <p className="text-[9px] font-black text-blue-600 uppercase tracking-wider leading-none mb-1">
                          {getCategoryLabel(p) || "Tanpa Kategori"}
                        </p>
                        <p className={`font-bold text-sm leading-snug break-words ${isSelected ? "text-emerald-900" : "text-gray-800"}`}>
                          {p.product_name}
                        </p>
                        {p.product_code && (
                          <p className="text-[10px] text-gray-400 font-mono mt-0.5">{p.product_code}</p>
                        )}
                      </div>

                      {/* Right: badges */}
                      <div className="shrink-0 flex flex-col items-end gap-1 mt-0.5">
                        <span className="text-[9px] font-bold text-gray-600 bg-gray-100 border border-gray-200 px-1.5 py-0.5 rounded uppercase">
                          {p.product_unit || "–"}
                        </span>
                        <span className="text-[10px] font-black text-emerald-700 whitespace-nowrap">
                          {displayPrice(p)}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
