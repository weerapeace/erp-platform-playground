"use client";

import React, { useState, useRef, useEffect, useCallback, type ReactNode } from "react";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/auth";
import { ImageThumbnail } from "@/components/image-manager/thumbnail";   // รูปย่อแบบเบา (ไม่ดึงตัวจัดการรูปทั้งก้อน)
import { FloatingDropdown, PICKER_PANEL, PICKER_PANEL_WIDE, PICKER_NAME_CLASS } from "@/components/floating-dropdown";
import { RECENT_KEYS, useRecentPicks } from "@/lib/recent-picks";   // "เคยใช้ล่าสุด" (ของกลาง)
import { useScanInBox } from "@/components/scan-input/use-scan-in-box";   // ยิงบาร์โค้ดเข้าช่องค้น (แป้นไทยก็ถูก)
import { exactScanMatch } from "@/lib/scan-burst";
import dynamic from "next/dynamic";
import { Icon } from "@/components/icon";
import { tr } from "@/lib/lang";
// ค้นด้วยกล้อง/รูป (ของกลาง components/image-search) — โหลดตอนกดปุ่มกล้องครั้งแรก ไม่ถ่วงทุกหน้าที่มีช่องเลือก SKU
const ImageSearchModal = dynamic(() => import("@/components/image-search").then((m) => m.ImageSearchModal), { ssr: false });

// ---- Icons ----

function IconSearch() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" />
    </svg>
  );
}
function IconChevronDown() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}
function IconX() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}
function IconLoader() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="animate-spin">
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
    </svg>
  );
}

// ---- Status badge mini ----

const STATUS_COLOR: Record<string, string> = {
  active: "bg-emerald-100 text-emerald-700",
  inactive: "bg-slate-100 text-slate-500",
  low_stock: "bg-amber-100 text-amber-700",
};
const STATUS_LABEL: Record<string, string> = {
  active: "Active", inactive: "Inactive", low_stock: "Low Stock",
};

// ---- Generic Picker Base ----
// query state lives here so renderList receives it as a plain string — no useState in callbacks

interface PickerDropdownProps<T> {
  value: T | null;
  onChange: (v: T | null) => void;
  placeholder?: string;
  disabled?: boolean;
  loading?: boolean;
  renderTriggerLabel: (v: T) => string;
  renderSearchInput: (query: string, setQuery: (q: string) => void) => React.ReactNode;
  renderList: (onSelect: (v: T) => void, query: string) => React.ReactNode;
  error?: boolean;
}

function PickerDropdown<T>({
  value, onChange, placeholder = tr("เลือก...", "Select..."), disabled, loading,
  renderTriggerLabel, renderSearchInput, renderList, error,
}: PickerDropdownProps<T>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const handleSelect = (v: T) => {
    onChange(v);
    setOpen(false);
    setQuery("");
  };

  return (
    <div ref={ref} className="relative">
      {/* Trigger */}
      <button
        type="button"
        onClick={() => !disabled && setOpen(!open)}
        disabled={disabled}
        className={`w-full h-9 px-3 flex items-center justify-between text-sm border rounded-lg transition-colors text-left
          ${error ? "border-red-300 bg-red-50" : "border-slate-200 bg-white"}
          ${disabled ? "opacity-50 cursor-not-allowed" : "hover:border-blue-400 cursor-pointer"}
          ${open ? "border-blue-500 ring-2 ring-blue-500/20" : ""}
        `}
      >
        <span className={value ? "text-slate-800" : "text-slate-400"}>
          {loading ? (
            <span className="flex items-center gap-1.5 text-slate-400"><IconLoader />{tr("กำลังโหลด...", "Loading...")}</span>
          ) : value ? renderTriggerLabel(value) : placeholder}
        </span>
        <div className="flex items-center gap-1 flex-shrink-0 ml-2">
          {value && !disabled && (
            <span
              onClick={(e) => { e.stopPropagation(); onChange(null); }}
              className="p-0.5 text-slate-400 hover:text-slate-600 rounded"
            >
              <IconX />
            </span>
          )}
          <span className={`text-slate-400 transition-transform ${open ? "rotate-180" : ""}`}>
            <IconChevronDown />
          </span>
        </div>
      </button>

      {/* Dropdown */}
      {open && (
        <div className="absolute top-full left-0 right-0 mt-1 z-30 bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden">
          {/* Search */}
          <div className="p-2 border-b border-slate-100">
            <div className="relative">
              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                <IconSearch />
              </span>
              {renderSearchInput(query, setQuery)}
            </div>
          </div>

          {/* List — query passed as plain value, no useState inside */}
          <div className="max-h-60 overflow-y-auto py-1">
            {renderList(handleSelect, query)}
          </div>
        </div>
      )}
    </div>
  );
}

// ProductPicker ตัวเก่า (อ่านสินค้าชุดทดลอง /api/playground-products) ลบแล้ว 2026-11-07 — ใช้ SkuPicker ด้านล่าง

// ============================================================
// SkuPicker — ใช้ module skus ผ่าน master-v2 กลาง
// ============================================================

export type SkuPickerValue = {
  id: string;
  code: string;
  barcode?: string | null;
  name: string;
  uom_name?: string | null;
  color?: string | null;
  category?: string | null;
  list_price?: number | null;
  fake_price?: number | null;
  image_url?: string | null;
  image_key?: string | null;
  sale_ok?: boolean | null;
  // Parent ของ SKU (จาก /api/pickers/skus) — ใช้เติม Parent SKU ให้อัตโนมัติ
  parent_sku_id?: string | null;
  parent_code?: string | null;
  parent_name?: string | null;
  /** ★ 2026-11-27 จับคู่การ์ด Taobao แล้ว (มาเมื่อ showSourcing) · price_rmb เฉพาะคนที่มีสิทธิ์ดูต้นทุน */
  taobao?: { url: string | null; price_rmb: number | null } | null;
};

export interface SkuPickerProps {
  value: SkuPickerValue | null;
  onChange: (v: SkuPickerValue | null) => void;
  placeholder?: string;
  disabled?: boolean;
  error?: boolean;
  salesOnly?: boolean;
  /** ★ 2026-11-27 หน้าจัดซื้อ: โชว์ป้าย "Taobao ¥x" ถ้าสินค้าจับคู่การ์ด Taobao แล้ว (กดป้าย = เปิดหน้า Taobao แท็บใหม่) */
  showSourcing?: boolean;
}

function skuImageUrl(key: unknown): string | null {
  return key ? `/api/r2-image?key=${encodeURIComponent(String(key))}` : null;
}

/** แถวจาก /api/pickers/skus → SkuPickerValue (ใช้ร่วม: ช่องสแกน+ค้นหาหน้านับสต๊อก) */
export function mapSkuRow(row: Record<string, unknown>): SkuPickerValue {
  const code = String(row.code ?? "");
  const imageKey = row.image_key ?? row.cover_image_r2_key;
  return {
    id: String(row.id),
    code,
    name: String(row.name ?? row.name_th ?? row.sku_name ?? code),
    uom_name: row.uom_name != null ? String(row.uom_name) : row.uom_label != null ? String(row.uom_label) : null,
    color: row.color != null ? String(row.color) : row.color_th != null ? String(row.color_th) : null,
    list_price: row.list_price == null ? null : Number(row.list_price),
    fake_price: row.fake_price == null ? null : Number(row.fake_price),
    image_key: imageKey == null ? null : String(imageKey),
    image_url: skuImageUrl(imageKey),
    taobao: row.taobao && typeof row.taobao === "object" ? { url: (row.taobao as { url?: unknown }).url ? String((row.taobao as { url?: unknown }).url) : null, price_rmb: (row.taobao as { price_rmb?: unknown }).price_rmb == null ? null : Number((row.taobao as { price_rmb?: unknown }).price_rmb) } : null,
    sale_ok: typeof row.sale_ok === "boolean" ? row.sale_ok : null,
    parent_sku_id: row.parent_sku_id == null ? null : String(row.parent_sku_id),
    barcode: row.barcode == null ? null : String(row.barcode),
    parent_code: row.parent_code == null ? null : String(row.parent_code),
    parent_name: row.parent_name == null ? null : String(row.parent_name),
  };
}

/** ★ 2026-11-27 ป้าย Taobao ในแถวผลค้นหา — กดป้าย = เปิดหน้า Taobao แท็บใหม่ (ไม่เลือกสินค้า) · อยู่ในปุ่มแถว จึงใช้ span + กันคลิกทะลุ */
function TaobaoBadge({ tb }: { tb?: { url: string | null; price_rmb: number | null } | null }) {
  if (!tb) return null;
  const open = (e: React.SyntheticEvent) => { e.preventDefault(); e.stopPropagation(); if (tb.url) window.open(tb.url, "_blank", "noopener,noreferrer"); };
  return (
    <span role={tb.url ? "link" : undefined} tabIndex={tb.url ? 0 : undefined} onClick={tb.url ? open : undefined} onMouseDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => { if (tb.url && (e.key === "Enter" || e.key === " ")) open(e); }}
      title={tb.url ? tr("เชื่อม Taobao แล้ว — กดเพื่อเปิดหน้าร้าน Taobao (แท็บใหม่)", "Linked to Taobao — press to open the Taobao shop page (new tab)") : tr("เชื่อม Taobao แล้ว", "Linked to Taobao")}
      className={`shrink-0 inline-flex items-center gap-0.5 text-[10px] leading-4 px-1.5 rounded border border-orange-300 bg-orange-50 text-orange-800 whitespace-nowrap ${tb.url ? "cursor-pointer hover:bg-orange-100" : ""}`}>
      Taobao{tb.price_rmb != null ? ` ¥${tb.price_rmb.toLocaleString("th-TH", { maximumFractionDigits: 4 })}` : ""}{tb.url ? " ↗" : ""}
    </span>
  );
}

/** แถวผลค้นสินค้า (รูป · รหัส · ชื่อ · หน่วย · ช่องขวา) — ตัวเดียวกับรายการของ SkuPicker · ช่องค้นอื่นที่ต้องหน้าตาเดียวกัน (เช่น ช่องสแกนหน้านับสต๊อก) ใช้ตัวนี้
 *  right ไม่ส่ง = ราคาขาย (แบบ SkuPicker) · ส่ง null = ไม่มีช่องขวา */
export function SkuPickerRow({ sku, active, onClick, onMouseEnter, badge, right }: { sku: SkuPickerValue; active?: boolean; onClick: () => void; onMouseEnter?: () => void; badge?: ReactNode; right?: ReactNode | null }) {
  const priceCol = right === undefined;
  return (
    <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={onClick} onMouseEnter={onMouseEnter}
      className={`w-full px-3 py-2 grid ${priceCol || right ? "grid-cols-[34px_minmax(88px,120px)_minmax(0,1fr)_72px]" : "grid-cols-[34px_minmax(88px,120px)_minmax(0,1fr)]"} items-start gap-2 hover:bg-blue-50 transition-colors text-left ${active ? "bg-blue-50" : ""}`}>
      <ImageThumbnail url={sku.image_url} size={30} alt={sku.name} />
      <span className="font-mono text-xs bg-slate-100 px-1.5 py-1 rounded text-slate-600 truncate" title={sku.code}>{sku.code || "-"}</span>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0"><span className={PICKER_NAME_CLASS + " min-w-0"} title={sku.name}>{sku.name}</span>{badge}</div>
        <div className="text-xs text-slate-400 mt-0.5 truncate">
          {sku.uom_name ? <>{tr("หน่วย:", "Unit:")} {sku.uom_name}</> : <span>{tr("ยังไม่ตั้งหน่วย", "No unit set")}</span>}
          {sku.sale_ok === false && <span className="ml-2 text-amber-600">{tr("ไม่เปิดขาย", "Not for sale")}</span>}
        </div>
      </div>
      {priceCol ? (
        <div className="text-right text-xs text-slate-700 tabular-nums">
          {sku.list_price != null ? `฿${Number(sku.list_price).toLocaleString("th-TH")}` : "-"}
          <div className="text-[10px] text-slate-400">{tr("ราคาขาย", "Price")}</div>
        </div>
      ) : right ? <div className="text-right text-xs text-slate-700">{right}</div> : null}
    </button>
  );
}

export function SkuPicker({
  value,
  onChange,
  placeholder = tr("เลือก SKU...", "Select SKU..."),
  disabled,
  error,
  salesOnly = false,
  showSourcing = false,
}: SkuPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SkuPickerValue[]>([]);
  const { recent, remember } = useRecentPicks<SkuPickerValue>(RECENT_KEYS.skus, open);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [imgOpen, setImgOpen] = useState(false);   // ป๊อปค้นด้วยกล้อง/รูป
  const boxRef = useRef<HTMLDivElement>(null);

  const SKU_PAGE = 24;
  const fetchPage = useCallback(async (q: string, offset: number): Promise<{ rows: SkuPickerValue[]; total: number }> => {
    const params = new URLSearchParams({ search: q, limit: String(SKU_PAGE), offset: String(offset) });
    if (!salesOnly) params.set("sales_only", "false");
    if (showSourcing) params.set("with_taobao", "1");
    const res = await apiFetch(`/api/pickers/skus?${params}`);
    const json = await res.json();
    return { rows: ((json.data ?? []) as Record<string, unknown>[]).map(mapSkuRow), total: Number(json.total ?? 0) };
  }, [salesOnly, showSourcing]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    const t = setTimeout(async () => {
      try { const { rows, total } = await fetchPage(query, 0); if (active) { setResults(rows); setTotal(total); } }
      catch { if (active) { setResults([]); setTotal(0); } }
      finally { if (active) setLoading(false); }
    }, 250);
    return () => { active = false; clearTimeout(t); };
  }, [open, query, fetchPage]);

  const loadMore = useCallback(async () => {
    setLoadingMore(true);
    try { const { rows, total } = await fetchPage(query, results.length); setResults(prev => [...prev, ...rows]); setTotal(total); }
    catch { /* ignore */ }
    finally { setLoadingMore(false); }
  }, [fetchPage, query, results.length]);

  const select = useCallback((sku: SkuPickerValue) => {
    onChange(sku);
    remember(sku);
    setOpen(false);
    setQuery("");
  }, [onChange, remember]);

  // 🔫 ยิงบาร์โค้ดเข้าช่องค้น → ค้นด้วยรหัสที่ถูกต้อง (แป้นไทยก็ได้ตัวอังกฤษ) · ตรงเป๊ะตัวเดียว = เลือกให้เลย
  const scan = useScanInBox((code) => {
    setQuery(code);
    void fetchPage(code, 0).then(({ rows }) => { const hit = exactScanMatch(rows, code); if (hit) select(hit); }).catch(() => {});
  });

  // 📷 เลือกจากผลค้นด้วยกล้อง → ดึงข้อมูล SKU เต็ม (ราคา/Parent/หน่วย) ด้วยรหัสตรงตัว · ไม่เจอ = ใช้ข้อมูลจากผลค้น
  const pickFromImage = useCallback((c: { id: string; code: string; name: string; image_key: string | null; uom_name: string | null }) => {
    const fallback: SkuPickerValue = { id: c.id, code: c.code, name: c.name, uom_name: c.uom_name, image_key: c.image_key, image_url: skuImageUrl(c.image_key) };
    void fetchPage(c.code, 0)
      .then(({ rows }) => select(rows.find((r) => r.id === c.id) ?? fallback))
      .catch(() => select(fallback));
  }, [fetchPage, select]);

  // ยังไม่พิมพ์ค้นหา → โชว์ "เคยใช้ล่าสุด" ไว้บนสุด (ไม่ซ้ำกับรายการด้านล่าง)
  const recentShown = query.trim() ? [] : recent;
  const recentIds = new Set(recentShown.map((r) => r.id));

  return (
    <div className="relative" ref={boxRef}>
      <button type="button" disabled={disabled} onClick={() => setOpen(o => !o)}
        className={`w-full h-9 px-3 flex items-center gap-2 text-sm border rounded-lg bg-white text-left transition-colors ${
          error ? "border-red-300" : "border-slate-200"
        } ${disabled ? "bg-slate-50 text-slate-400 cursor-not-allowed" : "hover:border-blue-300"}`}>
        {value && <ImageThumbnail url={value.image_url} size={24} alt={value.name} />}
        <span className="flex-1 truncate">
          {value ? <><span className="font-mono text-xs text-slate-400 mr-1">{value.code}</span>{value.name}</>
                 : <span className="text-slate-400">{placeholder}</span>}
        </span>
        {value && !disabled && (
          <span onClick={e => { e.stopPropagation(); onChange(null); }} className="text-slate-300 hover:text-red-500"><IconX /></span>
        )}
        <span className="text-slate-400"><IconChevronDown /></span>
      </button>

      <FloatingDropdown anchorRef={boxRef} open={open && !disabled} onClose={() => setOpen(false)} {...PICKER_PANEL_WIDE}>
        <div className="bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden">
          <div className="p-2 border-b border-slate-100 relative">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"><IconSearch /></span>
            <input autoFocus type="text" value={query} onChange={e => setQuery(e.target.value)} onKeyDown={scan.onKeyDown}
              placeholder={tr("ค้นหา SKU / ชื่อสินค้า / ยิงบาร์โค้ด...", "Search SKU / product name / scan barcode...")}
              className="w-full h-8 pl-7 pr-10 text-sm bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500" />
            <button type="button" onClick={() => { setOpen(false); setImgOpen(true); }} title={tr("ค้นด้วยกล้อง / รูป (อะไหล่ · วัตถุดิบที่มีรูป)", "Search by camera / photo (parts and materials with photos)")} aria-label={tr("ค้นด้วยกล้อง", "Search by camera")}
              className="absolute right-3 top-1/2 -translate-y-1/2 w-7 h-7 rounded-md text-blue-600 hover:bg-blue-50 flex items-center justify-center"><Icon name="camera" size={16} /></button>
          </div>

          <div className="max-h-64 overflow-y-auto">
            {recentShown.length > 0 && (
              <>
                <div className="px-3 pt-1.5 pb-0.5 text-[11px] text-slate-400">{tr("⏱ เคยใช้ล่าสุด", "⏱ Recently used")}</div>
                {recentShown.map(sku => (
                  <button key={"recent-" + sku.id} type="button" onClick={() => select(sku)}
                    className={`w-full px-3 py-2 flex items-center gap-2 hover:bg-blue-50 transition-colors text-left ${value?.id === sku.id ? "bg-blue-50" : ""}`}>
                    <ImageThumbnail url={sku.image_url} size={26} alt={sku.name} />
                    <span className="font-mono text-xs bg-slate-100 px-1.5 py-1 rounded text-slate-600 truncate max-w-[120px]" title={sku.code}>{sku.code || "-"}</span>
                    <span className={PICKER_NAME_CLASS} title={sku.name}>{sku.name}</span>
                    {showSourcing && <TaobaoBadge tb={sku.taobao} />}
                  </button>
                ))}
                <div className="px-3 pt-1.5 pb-0.5 text-[11px] text-slate-400 border-t border-slate-100">{tr("ทั้งหมด", "All")}</div>
              </>
            )}
            {loading ? (
              <div className="px-3 py-3 flex items-center justify-center gap-2 text-xs text-slate-400"><IconLoader />{tr("กำลังค้นหา...", "Searching...")}</div>
            ) : results.length === 0 ? (
              <div className="px-3 py-4 text-center text-sm text-slate-400">{tr("ไม่พบ SKU", "No SKU found")}</div>
            ) : (
              results.filter(sku => !recentIds.has(sku.id)).map(sku => (
                <SkuPickerRow key={sku.id} sku={sku} active={value?.id === sku.id} onClick={() => select(sku)} badge={showSourcing ? <TaobaoBadge tb={sku.taobao} /> : null} />
              ))
            )}
            {!loading && results.length > 0 && results.length < total && (
              <button type="button" onClick={loadMore} disabled={loadingMore}
                className="w-full px-3 py-2 text-xs font-medium text-blue-600 hover:bg-blue-50 border-t border-slate-100 sticky bottom-0 bg-white disabled:opacity-60">
                {loadingMore ? tr("กำลังโหลด...", "Loading...") : tr(`ดูเพิ่มเติม (เหลืออีก ${total - results.length})`, `Show more (${total - results.length} left)`)}
              </button>
            )}
          </div>
          {!loading && total > 0 && (
            <div className="px-3 py-1.5 border-t border-slate-100 text-[11px] text-slate-400 bg-slate-50/60">
              {tr("แสดง", "Showing")} {results.length} {tr("จาก", "of")} {total} {tr("รายการ", "items")}
            </div>
          )}
        </div>
      </FloatingDropdown>
      {imgOpen && <ImageSearchModal open={imgOpen} zIndex={1100} onClose={() => setImgOpen(false)} onPick={pickFromImage}
        hint={tr("ส่องของให้อยู่ในกรอบ ถือนิ่ง ๆ ระบบค้นเอง · ตอนนี้ค้นเจอเฉพาะอะไหล่/วัตถุดิบที่มีรูป (สินค้าสำเร็จรูปยังไม่ได้เก็บรูปเข้าระบบค้น)", "Keep the item inside the frame and hold still — the search runs by itself · It currently finds only parts/materials with photos (finished products are not in the search yet)")} />}
    </div>
  );
}

// ============================================================
// ParentSkuPicker — เลือก Parent SKU (parent_skus_v2) ผ่าน /api/pickers/parent-skus
// ============================================================

export type ParentSkuPickerValue = { id: string; code: string; name: string; image_key?: string | null; image_url?: string | null };

function mapParentRow(row: Record<string, unknown>): ParentSkuPickerValue {
  const imageKey = row.image_key == null ? null : String(row.image_key);
  return { id: String(row.id), code: String(row.code ?? ""), name: String(row.name ?? row.code ?? ""), image_key: imageKey, image_url: skuImageUrl(imageKey) };
}

/** หา Parent SKU ที่รหัสตรงตัว (ไม่สนตัวพิมพ์) — ไม่เจอ/เรียกไม่ได้ = null · ใช้เดาสินค้าจากชื่อ (เช่น อัลบั้ม "ROAR06") */
export async function findParentSkuByCode(code: string): Promise<ParentSkuPickerValue | null> {
  const want = code.trim().toUpperCase();
  if (!want) return null;
  try {
    const res = await apiFetch(`/api/pickers/parent-skus?${new URLSearchParams({ search: want, limit: "10" })}`);
    if (!res.ok) return null;
    const json = await res.json();
    const rows = ((json.data ?? []) as Record<string, unknown>[]).map(mapParentRow);
    return rows.find((r) => r.code.toUpperCase() === want) ?? null;
  } catch {
    return null;
  }
}

export function ParentSkuPicker({ value, onChange, placeholder = tr("เลือก Parent SKU...", "Select Parent SKU..."), disabled, error, disableCreate, onlyIds, exclude, onPickMany }: {
  value: ParentSkuPickerValue | null;
  onChange: (v: ParentSkuPickerValue | null) => void;
  placeholder?: string;
  disabled?: boolean;
  error?: boolean;
  /** ปิดการสร้าง Parent SKU ใหม่จาก dropdown */
  disableCreate?: boolean;
  /** ให้เลือกได้เฉพาะรุ่นเหล่านี้ (id) เช่น เฉพาะรุ่นสลักชื่อ · ไม่ส่ง = ทุกรุ่น · ส่งแล้ว = ปิดการสร้างใหม่ + เคยใช้ล่าสุดโชว์เฉพาะในรายการ */
  onlyIds?: string[];
  /** ซ่อนรุ่นที่เลือกไปแล้ว (ทั้งผลค้นและเคยใช้ล่าสุด) */
  exclude?: string[];
  /** โหมดติ๊กหลายรุ่น: กดแถว = ติ๊ก · ปุ่ม "เพิ่ม N รุ่น" ส่งทั้งชุด (ส่ง value={null} onChange={() => {}}) · แบบเดียวกับ onPickMany ของ createMasterPicker */
  onPickMany?: (vs: ParentSkuPickerValue[]) => void;
}) {
  const { can } = useAuth();
  const multi = !!onPickMany;
  const excluded = new Set(exclude ?? []);
  const [checked, setChecked] = useState<Map<string, ParentSkuPickerValue>>(new Map());
  const toggleCheck = (p: ParentSkuPickerValue) => setChecked((m) => { const n = new Map(m); if (n.has(p.id)) n.delete(p.id); else n.set(p.id, p); return n; });
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ParentSkuPickerValue[]>([]);
  const { recent, remember } = useRecentPicks<ParentSkuPickerValue>(RECENT_KEYS.parentSkus, open);
  const PARENT_PAGE = 24;                         // โหลดทีละหน้า + ปุ่มโหลดเพิ่ม
  const [total, setTotal] = useState(0);          // ทั้งหมดที่ตรงคำค้น (ไว้บอก + โหลดเพิ่ม)
  const [loadingMore, setLoadingMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const idsKey = onlyIds ? onlyIds.join(",") : null;
  const canCreate = !disableCreate && idsKey === null && can("products.create");
  const pickerParams = useCallback((extra: Record<string, string>) => {
    const p = new URLSearchParams(extra);
    if (idsKey !== null) p.set("ids", idsKey);
    return p;
  }, [idsKey]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await apiFetch(`/api/pickers/parent-skus?${pickerParams({ search: query, limit: String(PARENT_PAGE) })}`);
        const json = await res.json();
        const rows = (json.data ?? []) as Record<string, unknown>[];
        if (active) { setResults(rows.map(mapParentRow)); setTotal(Number(json.total ?? rows.length)); }
      } catch { if (active) { setResults([]); setTotal(0); } }
      finally { if (active) setLoading(false); }
    }, 250);
    return () => { active = false; clearTimeout(t); };
  }, [open, query, pickerParams]);

  const pick1 = useCallback((p: ParentSkuPickerValue) => { onChange(p); remember(p); setOpen(false); setQuery(""); }, [onChange, remember]);
  const select = (p: ParentSkuPickerValue) => (multi ? toggleCheck(p) : pick1(p));
  const checkedCount = [...checked.keys()].filter((id) => !excluded.has(id)).length;
  const confirmMany = () => {
    const vs = [...checked.values()].filter((v) => !excluded.has(v.id));
    if (!vs.length || !onPickMany) return;
    for (const v of vs) remember(v);
    onPickMany(vs); setChecked(new Map()); setOpen(false); setQuery("");
  };
  const allowed = idsKey === null ? null : new Set(idsKey.split(","));
  const recentShown = (query.trim() ? [] : allowed ? recent.filter((r) => allowed.has(r.id)) : recent).filter((r) => !excluded.has(r.id));
  const recentIds = new Set(recentShown.map((r) => r.id));

  // โหลดเพิ่ม (ต่อท้าย) — กันเคสค้นแล้วเจอเกินหน้าแรก เช่นพิมพ์ "WK" เจอ 40 แต่เห็นแค่หน้าละ 24
  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const res = await apiFetch(`/api/pickers/parent-skus?${pickerParams({ search: query, limit: String(PARENT_PAGE), offset: String(results.length) })}`);
      const json = await res.json();
      const rows = ((json.data ?? []) as Record<string, unknown>[]).map(mapParentRow);
      setResults((p) => [...p, ...rows]);
    } catch { /* ignore */ } finally { setLoadingMore(false); }
  };

  // สร้าง Parent SKU ใหม่จากรหัสที่พิมพ์ (code = query) แล้วเลือกทันที
  const createNew = async () => {
    const code = query.trim();
    if (!code) return;
    setCreating(true);
    try {
      const res = await apiFetch("/api/pickers/parent-skus", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
      const json = await res.json();
      if (json.error) { alert(json.error); return; }
      select(mapParentRow(json.data as Record<string, unknown>));
    } catch (e) { alert((e as Error).message); }
    finally { setCreating(false); }
  };
  const exactMatch = results.some((r) => r.code.toLowerCase() === query.trim().toLowerCase());
  const showCreate = canCreate && !!query.trim() && !exactMatch && !loading;

  return (
    <div className="relative" ref={boxRef}>
      <button type="button" disabled={disabled} onClick={() => setOpen((o) => !o)}
        className={`w-full h-9 px-3 flex items-center gap-2 text-sm border rounded-lg bg-white text-left transition-colors ${error ? "border-red-300" : "border-slate-200"} ${disabled ? "bg-slate-50 text-slate-400 cursor-not-allowed" : "hover:border-blue-300"}`}>
        {value && <ImageThumbnail url={value.image_url} size={24} alt={value.name} />}
        <span className="flex-1 truncate">
          {value ? <><span className="font-mono text-xs text-slate-400 mr-1">{value.code}</span>{value.name}</> : <span className="text-slate-400">{placeholder}</span>}
        </span>
        {value && !disabled && <span onClick={(e) => { e.stopPropagation(); onChange(null); }} className="text-slate-300 hover:text-red-500"><IconX /></span>}
        <span className="text-slate-400"><IconChevronDown /></span>
      </button>

      <FloatingDropdown anchorRef={boxRef} open={open && !disabled} onClose={() => setOpen(false)} {...PICKER_PANEL}>
        <div className="bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden">
          <div className="p-2 border-b border-slate-100 relative">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"><IconSearch /></span>
            <input autoFocus type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tr("ค้นหา Parent SKU / ชื่อ...", "Search Parent SKU / name...")}
              className="w-full h-8 pl-7 pr-3 text-sm bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500" />
          </div>
          <div className="max-h-64 overflow-y-auto">
            {recentShown.length > 0 && (
              <>
                <div className="px-3 pt-1.5 pb-0.5 text-[11px] text-slate-400">{tr("⏱ เคยใช้ล่าสุด", "⏱ Recently used")}</div>
                {recentShown.map((p) => (
                  <button key={"recent-" + p.id} type="button" onClick={() => select(p)}
                    className={`w-full px-3 py-2 flex items-start gap-2 hover:bg-blue-50 transition-colors text-left ${(multi ? checked.has(p.id) : value?.id === p.id) ? "bg-blue-50" : ""}`}>
                    {multi && <input type="checkbox" readOnly checked={checked.has(p.id)} tabIndex={-1} className="mt-1.5 h-4 w-4 shrink-0 accent-blue-600 pointer-events-none" />}
                    <ImageThumbnail url={p.image_url} size={26} alt={p.name} />
                    <span className="font-mono text-xs bg-slate-100 px-1.5 py-1 rounded text-slate-600 shrink-0 truncate max-w-[120px]" title={p.code}>{p.code || "-"}</span>
                    <span className={PICKER_NAME_CLASS} title={p.name}>{p.name}</span>
                  </button>
                ))}
                <div className="px-3 pt-1.5 pb-0.5 text-[11px] text-slate-400 border-t border-slate-100">{tr("ทั้งหมด", "All")}</div>
              </>
            )}
            {loading ? (
              <div className="px-3 py-3 flex items-center justify-center gap-2 text-xs text-slate-400"><IconLoader />{tr("กำลังค้นหา...", "Searching...")}</div>
            ) : results.length === 0 ? (
              <div className="px-3 py-4 text-center text-sm text-slate-400">{showCreate ? tr(`ไม่พบ "${query.trim()}"`, `"${query.trim()}" not found`) : tr("ไม่พบ Parent SKU", "No Parent SKU found")}</div>
            ) : (
              results.filter((p) => !recentIds.has(p.id) && !excluded.has(p.id)).map((p) => (
                <button key={p.id} type="button" onClick={() => select(p)}
                  className={`w-full px-3 py-2 flex items-start gap-2 hover:bg-blue-50 transition-colors text-left ${(multi ? checked.has(p.id) : value?.id === p.id) ? "bg-blue-50" : ""}`}>
                  {multi && <input type="checkbox" readOnly checked={checked.has(p.id)} tabIndex={-1} className="mt-2 h-4 w-4 shrink-0 accent-blue-600 pointer-events-none" />}
                  <ImageThumbnail url={p.image_url} size={30} alt={p.name} />
                  <span className="font-mono text-xs bg-slate-100 px-1.5 py-1 rounded text-slate-600 shrink-0 truncate max-w-[120px]" title={p.code}>{p.code || "-"}</span>
                  <span className={PICKER_NAME_CLASS} title={p.name}>{p.name}</span>
                </button>
              ))
            )}
            {/* เจอมากกว่าที่โชว์ → โหลดเพิ่มได้ (ไม่งั้นตัวที่อยู่ท้าย ๆ จะหาไม่เจอ) */}
            {!loading && results.length > 0 && results.length < total && (
              <button type="button" onClick={loadMore} disabled={loadingMore}
                className="w-full px-3 py-2 text-xs text-blue-700 bg-blue-50/60 hover:bg-blue-50 disabled:opacity-50 border-t border-slate-100">
                {loadingMore ? tr("กำลังโหลด…", "Loading…") : tr(`โหลดเพิ่ม (แสดง ${results.length}/${total})`, `Load more (showing ${results.length}/${total})`)}
              </button>
            )}
          </div>
          {showCreate && (
            <button type="button" onClick={createNew} disabled={creating}
              className="w-full px-3 py-2.5 flex items-center gap-2 border-t border-slate-100 text-left text-sm text-violet-700 hover:bg-violet-50 disabled:opacity-50">
              <span className="text-base leading-none">{creating ? "⏳" : "＋"}</span>
              <span>{tr("สร้าง Parent SKU ใหม่", "Create a new Parent SKU")} <span className="font-mono font-medium">&quot;{query.trim()}&quot;</span></span>
            </button>
          )}
          {multi && (
            <div className="flex items-center gap-2 px-3 py-2 border-t border-slate-100 bg-slate-50">
              <span className="flex-1 text-xs text-slate-500">{checkedCount ? tr(`ติ๊กแล้ว ${checkedCount} รุ่น`, `${checkedCount} checked`) : tr("ติ๊กได้หลายรุ่น", "Check several")}</span>
              {checkedCount > 0 && <button type="button" onClick={() => setChecked(new Map())} className="h-7 px-2 text-xs text-slate-500 rounded hover:bg-slate-200">{tr("ล้าง", "Clear")}</button>}
              <button type="button" onClick={confirmMany} disabled={!checkedCount}
                className="h-7 px-3 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40">
                {checkedCount ? tr(`เพิ่ม ${checkedCount} รุ่น`, `Add ${checkedCount}`) : tr("เพิ่ม", "Add")}
              </button>
            </div>
          )}
        </div>
      </FloatingDropdown>
    </div>
  );
}

// SupplierPicker ชุดนี้ (อ่านร้านทดลอง 5 ร้าน /api/playground-suppliers) ลบแล้ว 2026-11-07 — ใช้ SupplierPicker ใน components/supplier-picker

// ---- ตัวเลือกข้อมูลหลัก — ใช้ Master Picker Factory (Supabase) ----
// re-export จาก ./master ที่ใช้ factory pattern
// (EmployeePicker / DepartmentPicker / UnitPicker / TaxPicker ตัวเก่าที่อ่านตารางทดลอง ลบแล้ว 2026-11-07
//  → พนักงาน: RealEmployeePicker · คนที่ล็อกอินได้: UserPicker · หน่วย: UomPicker)
export {
  CustomerPicker, UserPicker, WarehousePicker, CreativeTaskPicker, useRecentUsers,
} from "./master";
export { RecordPeekLink } from "./record-peek-link";
export type {
  CustomerPickerValue, EmployeePickerValue, UserPickerValue, WarehousePickerValue, CreativeTaskPickerValue, MasterValue,
} from "./master";
