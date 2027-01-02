"use client";

/**
 * SkuMultiPickerModal — ของกลาง: เลือกสินค้า (SKU) ได้หลายตัวพร้อมกันด้วย checkbox
 *
 * ใช้เมื่อ: ต้องการ "เพิ่มสินค้าหลายตัวรวดเดียว" (สะดวกกว่า SkuPicker แบบเลือกทีละตัว)
 * - ค้นหาผ่าน /api/pickers/skus (ของกลาง)
 * - excludeIds: ซ่อน/กันเลือกซ้ำกับที่มีอยู่แล้ว
 * - onConfirm คืน SkuPickerValue[] ที่เลือก
 * - 📋 วางรหัสหลายตัวในช่องค้นหา (คัดลอกคอลัมน์จาก Excel / คั่นด้วย , ;) → ติ๊กให้ทุกตัวที่เจอ + บอกรหัสที่ไม่พบ (คัดลอกไปเช็กต่อได้)
 *   หาด้วยรหัสหรือบาร์โค้ด · POST /api/pickers/skus { codes } (lib/parse-pasted-codes)
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import type { SkuPickerValue } from "@/components/pickers";
import { looksLikeCodeList, parsePastedCodes } from "@/lib/parse-pasted-codes";
import { tr } from "@/lib/lang";

const imgUrl = (key: string | null | undefined) =>
  key ? `/api/r2-image?key=${encodeURIComponent(key)}` : null;

const money = (n: number | null | undefined) =>
  Number(n || 0).toLocaleString("th-TH", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

// มิติ sort/group/filter กลาง (นิยามครั้งเดียว ใช้ทุกที่ที่เรียก picker — ไม่ hardcode รายหน้า)
type DimKey = "name" | "code" | "list_price" | "category" | "color" | "uom_name" | "sale_ok";
const SORT_DIMS: { k: DimKey; label: string; en: string }[] = [
  { k: "code", label: "รหัส", en: "Code" }, { k: "name", label: "ชื่อ", en: "Name" }, { k: "list_price", label: "ราคา", en: "Price" },
];
const GROUP_DIMS: { k: DimKey; label: string; en: string }[] = [
  { k: "category", label: "หมวด", en: "Category" }, { k: "color", label: "สี", en: "Colour" }, { k: "uom_name", label: "หน่วย", en: "Unit" }, { k: "sale_ok", label: "สถานะขาย", en: "For sale" },
];
const FILTER_DIMS = GROUP_DIMS;
// ค่าของมิติ (ใช้ทั้ง group/filter/sort) — null → ป้าย "ไม่ระบุ"
const dimVal = (s: SkuPickerValue, k: DimKey): string => {
  if (k === "category") return s.category ?? tr("(ไม่มีหมวด)", "(No category)");
  if (k === "color")    return s.color ?? tr("(ไม่ระบุสี)", "(No colour)");
  if (k === "uom_name") return s.uom_name ?? tr("(ไม่มีหน่วย)", "(No unit)");
  if (k === "sale_ok")  return s.sale_ok ? tr("ขายได้", "For sale") : tr("ไม่ขาย", "Not for sale");
  if (k === "list_price") return String(s.list_price ?? 0);
  return String((s as Record<string, unknown>)[k] ?? "");
};

export function SkuMultiPickerModal({
  open, onClose, onConfirm, excludeIds = [], salesOnly = false, tag, title, description, tagHint, parentSkuId,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: (skus: SkuPickerValue[]) => void;
  excludeIds?: string[];
  salesOnly?: boolean;
  /** กรองเฉพาะ SKU ที่ติดแท็กนี้ (มีช่องติ๊ก "เฉพาะแท็ก …" เปิดไว้ก่อน — เอาออกได้เพื่อค้นทุก SKU) */
  tag?: { id: string; label: string } | null;
  title?: string;
  description?: string;
  /** ข้อความใต้ช่องติ๊กแท็ก เช่น "เพิ่มแล้วระบบติดแท็กให้" */
  tagHint?: string;
  /** แสดงเฉพาะ SKU ลูกของ Parent นี้ (เช่น เลือก SKU ที่แก้ในงาน — 2026-12-14) */
  parentSkuId?: string | null;
}) {
  const [tagOn, setTagOn] = useState(true);
  useEffect(() => { if (open) setTagOn(true); }, [open]);
  const PAGE = 40;
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SkuPickerValue[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState(0);   // จำนวนทั้งหมดที่ตรงเงื่อนไข (จาก server)
  // sort / group / filter (ทำบนรายการที่โหลดมา — มิตินิยามกลางในตัวนี้ ไม่ hardcode รายหน้า)
  const [sortKey, setSortKey] = useState<DimKey>("name");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [groupKey, setGroupKey] = useState<DimKey | "">("");
  const [filterField, setFilterField] = useState<DimKey | "">("");
  const [filterValue, setFilterValue] = useState("");
  // เก็บ object เต็มของตัวที่เลือก (ค้นหาแล้วเปลี่ยนคำ ผลลัพธ์หาย แต่ยังจำที่เลือกไว้)
  const [picked, setPicked] = useState<Map<string, SkuPickerValue>>(new Map());

  const excluded = useMemo(() => new Set(excludeIds), [excludeIds]);
  const toast = useToast();
  // 📋 ผลการวางรหัสหลายตัว
  const [pasteMsg, setPasteMsg] = useState<{ added: number; already: number; missing: string[] } | null>(null);
  const [pasting, setPasting] = useState(false);
  const pasteCodes = async (text: string) => {
    const codes = parsePastedCodes(text);
    if (!codes.length) return;
    setPasting(true);
    try {
      const res = await apiFetch("/api/pickers/skus", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ codes, sales_only: salesOnly }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) throw new Error(j.error || tr("หาไม่สำเร็จ", "Search failed"));
      const rows = (j.data ?? []) as SkuPickerValue[];
      const already = rows.filter((r) => excluded.has(r.id)).length;
      const fresh = rows.filter((r) => !excluded.has(r.id) && !picked.has(r.id));
      setPicked((prev) => { const next = new Map(prev); for (const r of fresh) next.set(r.id, r); return next; });
      setPasteMsg({ added: fresh.length, already, missing: (j.missing ?? []) as string[] });
    } catch (e) {
      setPasteMsg({ added: 0, already: 0, missing: [] });
      toast.error(e instanceof Error ? e.message : tr("หาไม่สำเร็จ", "Search failed"), { details: e });
    } finally { setPasting(false); }
  };

  // ค่าที่เลือกได้ในตัวกรอง (โหลดจากทั้งฐานข้อมูล ครั้งเดียวตอนเปิด)
  const [facets, setFacets] = useState<{ categories: string[]; colors: string[]; uoms: string[] }>({ categories: [], colors: [], uoms: [] });

  // map sort/filter ของ UI → query params ของ API (server-side)
  const buildParams = useCallback((q: string, off: number) => {
    const params = new URLSearchParams({ search: q, limit: String(PAGE), offset: String(off) });
    if (salesOnly) params.set("sales_only", "true");
    if (tag && tagOn) params.set("tag", tag.id);
    if (parentSkuId) params.set("parent_sku_id", parentSkuId);
    params.set("sort", sortKey === "list_price" ? "price" : sortKey === "name" ? "name" : "code");
    params.set("dir", sortDir);
    if (filterField && filterValue) {
      if (filterField === "sale_ok") params.set("sale_ok", filterValue === tr("ขายได้", "For sale") ? "true" : "false");
      else if (filterField === "category") params.set("category", filterValue);
      else if (filterField === "color") params.set("color", filterValue);
      else if (filterField === "uom_name") params.set("uom", filterValue);
    }
    return params;
  }, [salesOnly, sortKey, sortDir, filterField, filterValue, tag, tagOn, parentSkuId]);

  // off=0 → โหลดใหม่ (แทนที่) · off>0 → โหลดเพิ่ม (ต่อท้าย)
  const fetchPage = useCallback(async (q: string, off: number) => {
    if (off > 0) setLoadingMore(true); else setLoading(true);
    try {
      const res = await apiFetch(`/api/pickers/skus?${buildParams(q, off)}`);
      const j = await res.json();
      const rows = (j.data ?? []) as SkuPickerValue[];
      const newTotal = Number(j.total ?? rows.length);
      const loaded = off + rows.length;
      setResults((prev) => (off > 0 ? [...prev, ...rows] : rows));
      setTotal(newTotal);
      setHasMore(rows.length > 0 && loaded < newTotal);   // ยังไม่ครบทั้งหมด → โชว์ "ดูเพิ่มเติม"
      setOffset(loaded);
    } catch { if (off === 0) setResults([]); }
    finally { if (off > 0) setLoadingMore(false); else setLoading(false); }
  }, [buildParams]);

  // โหลด/รีโหลด (offset 0) เมื่อ เปิด / คำค้น / เรียง / กรอง เปลี่ยน — server จัดการให้ทั้งฐาน
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => fetchPage(query, 0), 250);
    return () => clearTimeout(t);
  }, [open, query, fetchPage]);

  // โหลด facets ครั้งเดียวตอนเปิด (ค่าตัวกรองจากทั้งฐานข้อมูล)
  useEffect(() => {
    if (!open) return;
    apiFetch("/api/pickers/skus?facets=1").then((r) => r.json())
      .then((j) => { if (!j.error) setFacets({ categories: j.categories ?? [], colors: j.colors ?? [], uoms: j.uoms ?? [] }); })
      .catch(() => {});
  }, [open]);

  useEffect(() => {
    if (open) { setQuery(""); setPicked(new Map()); setPasteMsg(null); setSortKey("name"); setSortDir("asc"); setGroupKey(""); setFilterField(""); setFilterValue(""); }
  }, [open]);

  const toggle = (sku: SkuPickerValue) => {
    setPicked((prev) => {
      const next = new Map(prev);
      if (next.has(sku.id)) next.delete(sku.id); else next.set(sku.id, sku);
      return next;
    });
  };

  // ตัวที่เลือกได้ในหน้านี้ (ไม่นับตัวที่เพิ่มแล้ว) + สถานะ "เลือกครบหน้า"
  const selectable = results.filter((s) => !excluded.has(s.id));
  const allOnPagePicked = selectable.length > 0 && selectable.every((s) => picked.has(s.id));
  const toggleAll = () => {
    setPicked((prev) => {
      const next = new Map(prev);
      if (allOnPagePicked) selectable.forEach((s) => next.delete(s.id));
      else selectable.forEach((s) => next.set(s.id, s));
      return next;
    });
  };

  // server กรอง/เรียงมาแล้ว — ฝั่ง client แค่ตัดตัวที่เพิ่มแล้วออก แล้วจัดกลุ่ม
  const processed = selectable;

  // ค่าให้เลือกในตัวกรอง — มาจาก facets (ทั้งฐานข้อมูล) ไม่ใช่แค่ที่โหลด
  const filterValues = useMemo(() => {
    if (filterField === "category") return facets.categories;
    if (filterField === "color") return facets.colors;
    if (filterField === "uom_name") return facets.uoms;
    if (filterField === "sale_ok") return [tr("ขายได้", "For sale"), tr("ไม่ขาย", "Not for sale")];
    return [];
  }, [filterField, facets]);

  // จัดกลุ่ม → [ป้ายกลุ่ม, รายการ][]  (ไม่จัดกลุ่ม = กลุ่มเดียวป้ายว่าง)
  const groups = useMemo<[string, SkuPickerValue[]][]>(() => {
    if (!groupKey) return [["", processed]];
    const m = new Map<string, SkuPickerValue[]>();
    for (const s of processed) { const k = dimVal(s, groupKey); (m.get(k) ?? m.set(k, []).get(k)!).push(s); }
    return [...m.entries()];
  }, [processed, groupKey]);

  const toggleGroupPick = (items: SkuPickerValue[]) => {
    const allPicked = items.length > 0 && items.every((s) => picked.has(s.id));
    setPicked((prev) => {
      const next = new Map(prev);
      if (allPicked) items.forEach((s) => next.delete(s.id)); else items.forEach((s) => next.set(s.id, s));
      return next;
    });
  };

  const confirm = () => {
    if (picked.size === 0) return;
    onConfirm(Array.from(picked.values()));
    onClose();
  };

  const renderItem = (sku: SkuPickerValue) => {
    const isExcluded = excluded.has(sku.id);
    const checked = picked.has(sku.id);
    return (
      <li key={sku.id}>
        <button type="button" disabled={isExcluded} onClick={() => toggle(sku)}
          className={`w-full flex items-center gap-3 px-3 py-2 text-left ${isExcluded ? "opacity-40 cursor-not-allowed" : checked ? "bg-pink-50" : "hover:bg-pink-50/50"}`}>
          <input type="checkbox" checked={checked} readOnly disabled={isExcluded}
            className="rounded border-pink-300 text-pink-500 pointer-events-none flex-shrink-0" />
          {imgUrl(sku.image_key)
            ? <img src={imgUrl(sku.image_key)!} alt="" className="w-9 h-9 rounded-lg object-cover border border-pink-100 flex-shrink-0"
                onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />
            : <div className="w-9 h-9 rounded-lg bg-pink-50 flex items-center justify-center text-pink-200 text-sm flex-shrink-0">🖼️</div>}
          <div className="min-w-0 flex-1">
            <div className="font-medium text-slate-700 truncate">{sku.name}</div>
            <div className="font-mono text-xs text-slate-400">{sku.code}{sku.barcode ? ` · ⌗${sku.barcode}` : ""}{isExcluded ? tr(" · เพิ่มแล้ว", " · already added") : ""}</div>
          </div>
          <div className="text-right flex-shrink-0">
            <div className="text-sm font-semibold text-rose-600">฿{money(sku.list_price)}</div>
            <div className="text-[11px] text-slate-400">{sku.uom_name ?? ""}</div>
          </div>
        </button>
      </li>
    );
  };

  return (
    <ERPModal open={open} onClose={onClose} size="lg" title={title ?? tr("เลือกสินค้า", "Pick products")}
      description={description ?? tr("ติ๊กเลือกได้หลายรายการ แล้วกดเพิ่ม", "Tick as many as you like, then press Add")}
      footer={
        <>
          <span className="mr-auto text-xs text-rose-500">{tr("เลือกแล้ว", "Selected")} {picked.size} {tr("รายการ", "items")}</span>
          <button onClick={onClose} className="h-9 px-4 text-sm border border-slate-200 rounded-lg hover:bg-slate-50">{tr("ยกเลิก", "Cancel")}</button>
          <button onClick={confirm} disabled={picked.size === 0}
            className="h-9 px-5 text-sm font-medium bg-gradient-to-r from-pink-500 to-rose-500 text-white rounded-lg hover:from-pink-600 hover:to-rose-600 disabled:opacity-50">
            {tr("เพิ่ม", "Add")} {picked.size > 0 ? `${picked.size} ` : ""}{tr("รายการ", "items")}
          </button>
        </>
      }>
      <div className="space-y-3">
        <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)}
          onPaste={(e) => {
            const text = e.clipboardData.getData("text");
            if (!looksLikeCodeList(text)) return;   // ตัวเดียว = ค้นหาปกติ
            e.preventDefault();
            void pasteCodes(text);
          }}
          placeholder={tr("🔍 ค้นหา SKU / ชื่อสินค้า... · วางรหัสหลายตัวจาก Excel ได้", "🔍 Search SKU / product name... · paste several codes from Excel")}
          className="h-10 w-full rounded-lg border border-pink-200 px-3 text-sm outline-none focus:border-pink-400 focus:ring-1 focus:ring-pink-100" />
        {tag && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-700">
              <input type="checkbox" checked={tagOn} onChange={(e) => setTagOn(e.target.checked)} />
              {tr("เฉพาะ SKU แท็ก", "Only SKUs tagged")} <span className="rounded-full bg-violet-100 px-2 py-0.5 font-medium text-violet-800">{tag.label}</span>
            </label>
            {tagHint && <span className="text-slate-400">{tagHint}</span>}
          </div>
        )}
        {pasting && <div className="text-xs text-slate-500">{tr("กำลังหารหัสที่วาง…", "Finding the pasted codes…")}</div>}
        {pasteMsg && !pasting && (
          <div className={`rounded-lg border px-3 py-2 text-xs ${pasteMsg.missing.length ? "border-amber-200 bg-amber-50 text-amber-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>{tr("📋 ติ๊กให้แล้ว", "📋 Ticked")} {pasteMsg.added} {tr("รายการ", "items")}</span>
              {pasteMsg.already > 0 && <span>{tr("เพิ่มไว้แล้ว", "Already added")} {pasteMsg.already}</span>}
              {pasteMsg.missing.length > 0 && <span className="font-medium">{tr("ไม่พบ", "Not found:")} {pasteMsg.missing.length} {tr("รหัส", "codes")}</span>}
              {pasteMsg.missing.length > 0 && (
                <button type="button" onClick={() => void navigator.clipboard?.writeText(pasteMsg.missing.join("\n"))}
                  className="rounded border border-amber-300 bg-white px-2 py-0.5 hover:bg-amber-100">{tr("คัดลอกรหัสที่ไม่พบ", "Copy codes not found")}</button>
              )}
              <button type="button" onClick={() => setPasteMsg(null)} className="ml-auto text-slate-400 hover:text-slate-600" aria-label={tr("ปิด", "Close")}>✕</button>
            </div>
            {pasteMsg.missing.length > 0 && <div className="mt-1 break-words font-mono text-[11px]">{pasteMsg.missing.slice(0, 40).join(", ")}{pasteMsg.missing.length > 40 ? " …" : ""}</div>}
          </div>
        )}

        {/* แถบ จัดกลุ่ม / เรียง / กรอง (ทำบนรายการที่โหลดมา) */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-slate-400">🗂</span>
          <select value={groupKey} onChange={(e) => setGroupKey(e.target.value as DimKey | "")}
            className="h-8 rounded-lg border border-slate-200 px-2 bg-white" title={tr("จัดกลุ่มตาม", "Group by")}>
            <option value="">{tr("ไม่จัดกลุ่ม", "No grouping")}</option>
            {GROUP_DIMS.map((d) => <option key={d.k} value={d.k}>{tr("กลุ่ม:", "Group:")} {tr(d.label, d.en)}</option>)}
          </select>
          <span className="ml-1 text-slate-400">🔃</span>
          <select value={sortKey} onChange={(e) => setSortKey(e.target.value as DimKey)}
            className="h-8 rounded-lg border border-slate-200 px-2 bg-white" title={tr("เรียงตาม", "Sort by")}>
            {SORT_DIMS.map((d) => <option key={d.k} value={d.k}>{tr("เรียง:", "Sort:")} {tr(d.label, d.en)}</option>)}
          </select>
          <button type="button" onClick={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))}
            className="h-8 w-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50" title={tr("สลับลำดับ", "Reverse order")}>{sortDir === "asc" ? "▲" : "▼"}</button>
          <span className="ml-1 text-slate-400">🔎</span>
          <select value={filterField} onChange={(e) => { setFilterField(e.target.value as DimKey | ""); setFilterValue(""); }}
            className="h-8 rounded-lg border border-slate-200 px-2 bg-white" title={tr("กรองตาม", "Filter by")}>
            <option value="">{tr("— ไม่กรอง —", "— No filter —")}</option>
            {FILTER_DIMS.map((d) => <option key={d.k} value={d.k}>{tr("กรอง:", "Filter:")} {tr(d.label, d.en)}</option>)}
          </select>
          {filterField && (
            <select value={filterValue} onChange={(e) => setFilterValue(e.target.value)}
              className="h-8 rounded-lg border border-slate-200 px-2 bg-white max-w-[160px]" title={tr("ค่าที่กรอง", "Filter value")}>
              <option value="">{tr("ทั้งหมด", "All")}</option>
              {filterValues.map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
          )}
        </div>

        {selectable.length > 0 && (
          <div className="flex items-center justify-between gap-2 px-1">
            <label className="flex items-center gap-2 text-sm text-rose-500 cursor-pointer select-none">
              <input type="checkbox" checked={allOnPagePicked} onChange={toggleAll}
                className="rounded border-pink-300 text-pink-500" />
              {tr("เลือกที่โหลดแล้ว (", "Select loaded (")}{processed.length} {tr("รายการ)", "items)")}
            </label>
            <span className="text-[11px] text-slate-400">
              {tr("พบทั้งหมด", "Found")} {total.toLocaleString("th-TH")} {tr("· แสดง", "· showing")} {results.length}
            </span>
          </div>
        )}
        {total > results.length && (
          <p className="px-1 text-[11px] text-amber-600">
            {tr("⚠ มี", "⚠ There are")} {total.toLocaleString("th-TH")} {tr("รายการ — พิมพ์ให้เจาะจงขึ้น (เช่น รหัส/สี) หรือกด “ดูเพิ่มเติม” ด้านล่างให้ครบ", "items — type something more specific (code/colour) or press “Show more” below")}
          </p>
        )}

        <div className="max-h-[55vh] overflow-auto rounded-lg border border-pink-100">
          {loading ? (
            <div className="px-4 py-10 text-center text-sm text-pink-300">{tr("กำลังโหลด...", "Loading...")}</div>
          ) : processed.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-pink-300">{tr("ไม่พบสินค้า", "No products found")}</div>
          ) : (
            groups.map(([label, items]) => (
              <div key={label || "_"}>
                {groupKey && (
                  <label className="sticky top-0 z-10 flex items-center gap-2 bg-pink-50/90 px-3 py-1.5 text-xs font-medium text-rose-600 border-b border-pink-100 cursor-pointer select-none backdrop-blur">
                    <input type="checkbox" checked={items.length > 0 && items.every((s) => picked.has(s.id))}
                      onChange={() => toggleGroupPick(items)} className="rounded border-pink-300 text-pink-500" />
                    {label} <span className="text-pink-300 font-normal">({items.length})</span>
                  </label>
                )}
                <ul className="divide-y divide-pink-50">{items.map(renderItem)}</ul>
              </div>
            ))
          )}
          {hasMore && !loading && (
            <button type="button" onClick={() => fetchPage(query, offset)} disabled={loadingMore}
              className="w-full py-2.5 text-sm font-medium text-rose-500 hover:bg-pink-50 disabled:opacity-50 border-t border-pink-50">
              {loadingMore ? tr("กำลังโหลด...", "Loading...") : tr("ดูเพิ่มเติม ↓", "Show more ↓")}
            </button>
          )}
        </div>
      </div>
    </ERPModal>
  );
}
