"use client";

/**
 * ช่องสแกน + ค้นหา ช่องเดียว (หน้านับสต๊อก · สเปก B/E9 · เจ้าของเลือก 2026-12-09)
 *   ยิงบาร์โค้ด / พิมพ์รหัสแล้ว Enter = สแกน (หน้าเรียก onScan) · พิมพ์ชื่อ = รายการแนะนำใต้ช่อง (↑↓ Enter หรือคลิก)
 *   ไอคอนกล้องอยู่ริมขวาในช่อง (ของกลาง ScanInput แบบ compact) · ผลค้นใช้ /api/pickers/skus (เรียงผลแบบเดียวกับ SkuPicker)
 *   สินค้าใหม่ในรอบนี้ (รหัสชั่วคราว) ค้นเจอด้วย
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ScanInput } from "@/components/scan-input";
import dynamic from "next/dynamic";
import { mapSkuRow, SkuPickerRow, type SkuPickerValue } from "@/components/pickers";
import { useT } from "@/components/i18n";

// ป๊อปดูสินค้าทั้งหมด (ของกลาง · กรอง/จัดกลุ่มได้) — โหลดตอนกด
const SkuMultiPickerModal = dynamic(() => import("@/components/sku-multi-picker").then((m) => m.SkuMultiPickerModal), { ssr: false });
const PAGE = 8;
import { apiFetch } from "@/lib/api";
import type { CountNewItem } from "@/app/api/inventory/count/route";

type Sug = { kind: "sku"; sku: SkuPickerValue } | { kind: "new"; item: CountNewItem };

export function CountScanBox({ onScan, onPickSku, onPickNew, onAddNew, onTyped, clearKey = 0, newItems, paused, disabled }: {
  onScan: (code: string) => void;
  onPickSku: (v: SkuPickerValue) => void;
  onPickNew: (n: CountNewItem) => void;
  /** ไม่เจอ → เพิ่มเป็นสินค้าใหม่ โดยใช้ข้อความที่พิมพ์เป็นรหัส/ชื่อ */
  onAddNew: (text: string) => void;
  /** ข้อความที่ค้างในช่อง (ปุ่ม "เพิ่มสินค้าใหม่" ข้างช่องใช้ต่อ) */
  onTyped?: (text: string) => void;
  /** เปลี่ยนค่า = ล้างช่อง */
  clearKey?: number;
  newItems: CountNewItem[];
  paused?: boolean;
  disabled?: boolean;
}) {
  const [text, setText] = useState("");
  const [rows, setRows] = useState<SkuPickerValue[]>([]);
  const [loading, setLoading] = useState(false);
  const [hi, setHi] = useState(-1);
  const [open, setOpen] = useState(false);
  const [clear, setClear] = useState(0);
  const [total, setTotal] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [browse, setBrowse] = useState(false);
  const t = useT();
  const boxRef = useRef<HTMLDivElement>(null);

  const q = text.trim();
  const fetchPage = async (search: string, offset: number) => {
    const params = new URLSearchParams({ search, limit: String(PAGE), offset: String(offset), sales_only: "false" });
    const j = await apiFetch(`/api/pickers/skus?${params}`).then((r) => r.json());
    return { rows: ((j.data ?? []) as Record<string, unknown>[]).map(mapSkuRow), total: Number(j.total ?? 0) };
  };
  useEffect(() => {
    setHi(-1);
    if (q.length < 2) { setRows([]); setTotal(0); setOpen(false); return; }
    let alive = true;
    setLoading(true); setOpen(true);
    const t = setTimeout(async () => {
      try {
        const p = await fetchPage(q, 0);
        if (alive) { setRows(p.rows); setTotal(p.total); }
      } catch { if (alive) { setRows([]); setTotal(0); } }
      finally { if (alive) setLoading(false); }
    }, 250);
    return () => { alive = false; clearTimeout(t); };
  }, [q]);

  // โหลดเพิ่ม (แบบเดียวกับ SkuPicker) — ค้นเจอเกินหน้าแรกก็ไล่ดูต่อได้
  const loadMore = async () => {
    setLoadingMore(true);
    try { const p = await fetchPage(q, rows.length); setRows((r) => [...r, ...p.rows.filter((x) => !r.some((y) => y.id === x.id))]); setTotal(p.total); }
    catch { /* ไม่เป็นไร กดใหม่ได้ */ }
    finally { setLoadingMore(false); }
  };

  const sugs: Sug[] = useMemo(() => {
    const up = q.toUpperCase();
    const news = q.length < 2 ? [] : newItems
      .filter((n) => n.temp_code.toUpperCase().includes(up) || (n.name ?? "").toUpperCase().includes(up))
      .slice(0, 3).map((item) => ({ kind: "new" as const, item }));
    return [...news, ...rows.map((sku) => ({ kind: "sku" as const, sku }))];
  }, [q, rows, newItems]);

  // คลิกนอกกล่อง = ปิดรายการ
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (!boxRef.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);

  const pick = (s: Sug) => {
    if (s.kind === "sku") onPickSku(s.sku); else onPickNew(s.item);
    setOpen(false); setRows([]); setClear((c) => c + 1);
  };

  return (
    <div ref={boxRef} className={disabled ? "pointer-events-none opacity-60" : ""}>
      <ScanInput compact allowTypedRepeat scanGun paused={paused || disabled} clearSignal={clear + clearKey}
        placeholder="ยิงบาร์โค้ด หรือพิมพ์ชื่อ / รหัส แล้วกด Enter"
        onTextChange={(v) => { setText(v); onTyped?.(v); }}
        onScan={(code) => { setOpen(false); setRows([]); onScan(code); }}
        onKeyDownFirst={(e) => {
          if (!open || !sugs.length) return false;
          if (e.key === "ArrowDown") { setHi((i) => Math.min(sugs.length - 1, i + 1)); return true; }
          if (e.key === "ArrowUp") { setHi((i) => Math.max(-1, i - 1)); return true; }
          if (e.key === "Escape") { setOpen(false); return true; }
          if (e.key === "Enter" && hi >= 0 && sugs[hi]) { pick(sugs[hi]); return true; }
          return false;   // Enter ไม่ได้เลือกรายการ = ส่งเป็นการสแกนรหัส
        }}
        below={open && (
          <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-80 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
            {loading && !sugs.length && <div className="px-3 py-2 text-sm text-slate-500">กำลังค้นหา…</div>}
            {!loading && !sugs.length && (
              <div className="px-3 py-3 text-center">
                <div className="text-sm text-slate-500">{t(`ไม่พบ "${q}"`, `No match for "${q}"`)}</div>
                <div className="mt-2 flex flex-wrap justify-center gap-2">
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { setOpen(false); onAddNew(q); }}
                    className="inline-flex min-h-[40px] max-w-full items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700"><span className="truncate">{t(`+ เพิ่ม "${q}" เป็นสินค้าใหม่`, `+ Add "${q}" as a new product`)}</span></button>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { setOpen(false); setBrowse(true); }}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50">{t("ดูสินค้าทั้งหมด", "Browse all products")}</button>
                </div>
              </div>
            )}
            {sugs.map((s, i) => {
              if (s.kind === "sku") return <SkuPickerRow key={s.sku.id} sku={s.sku} active={i === hi} onClick={() => pick(s)} onMouseEnter={() => setHi(i)} right={null} />;
              const it = s.item;
              const img = it.images?.[0]?.key ? `/api/r2-image?key=${encodeURIComponent(it.images[0].key)}&w=80` : null;
              return (
                <button key={`n-${it.id}`} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(s)}
                  onMouseEnter={() => setHi(i)}
                  className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm ${i === hi ? "bg-blue-50" : "hover:bg-slate-50"}`}>
                  <span className="h-8 w-8 shrink-0 overflow-hidden rounded bg-slate-100">{img && <img src={img} alt="" className="h-full w-full object-cover" />}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-mono text-xs text-slate-500">{it.temp_code}</span>
                    <span className="block truncate text-slate-800">{it.name || t("สินค้าใหม่ (ยังไม่มีชื่อ)", "New item (no name yet)")}</span>
                  </span>
                  <span className="shrink-0 rounded bg-amber-50 px-1.5 text-[11px] text-amber-700">{t("สินค้าใหม่ในรอบ", "New in this round")}</span>
                </button>
              );
            })}
            {!loading && rows.length > 0 && rows.length < total && (
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => void loadMore()} disabled={loadingMore}
                className="sticky bottom-0 w-full border-t border-slate-100 bg-white px-3 py-2 text-xs font-medium text-blue-600 hover:bg-blue-50 disabled:opacity-60">
                {loadingMore ? t("กำลังโหลด…", "Loading…") : t(`ดูเพิ่มเติม (เหลืออีก ${total - rows.length})`, `Show more (${total - rows.length} left)`)}
              </button>
            )}
            {!loading && rows.length > 0 && (
              <div className="flex items-center gap-2 border-t border-slate-100 bg-slate-50/60 px-3 py-1.5 text-[11px] text-slate-500">
                <span className="flex-1">{t(`แสดง ${rows.length} จาก ${total} รายการ`, `Showing ${rows.length} of ${total}`)}</span>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { setOpen(false); setBrowse(true); }} className="font-medium text-blue-700 underline">{t("ดูสินค้าทั้งหมด", "Browse all")}</button>
              </div>
            )}
          </div>
        )} />
      {browse && (
        <SkuMultiPickerModal open onClose={() => setBrowse(false)} title={t("ดูสินค้าทั้งหมด — เลือกตัวที่นับ", "Browse all — pick the item you are counting")}
          description={t("กรอง/จัดกลุ่มได้ · ติ๊ก 1 ตัวแล้วกดเพิ่ม (ติ๊กหลายตัว = ใช้ตัวแรก)", "Filter or group · tick one and add (more than one = first is used)")}
          onConfirm={(list) => { setBrowse(false); if (list[0]) { onPickSku(list[0]); setClear((c) => c + 1); } }} />
      )}
    </div>
  );
}
