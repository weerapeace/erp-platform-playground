"use client";

/**
 * ช่องสแกน + ค้นหา ช่องเดียว (หน้านับสต๊อก · สเปก B/E9 · เจ้าของเลือก 2026-12-09)
 *   ยิงบาร์โค้ด / พิมพ์รหัสแล้ว Enter = สแกน (หน้าเรียก onScan) · พิมพ์ชื่อ = รายการแนะนำใต้ช่อง (↑↓ Enter หรือคลิก)
 *   ไอคอนกล้องอยู่ริมขวาในช่อง (ของกลาง ScanInput แบบ compact) · ผลค้นใช้ /api/pickers/skus (เรียงผลแบบเดียวกับ SkuPicker)
 *   สินค้าใหม่ในรอบนี้ (รหัสชั่วคราว) ค้นเจอด้วย
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ScanInput } from "@/components/scan-input";
import { mapSkuRow, type SkuPickerValue } from "@/components/pickers";
import { apiFetch } from "@/lib/api";
import type { CountNewItem } from "@/app/api/inventory/count/route";

type Sug = { kind: "sku"; sku: SkuPickerValue } | { kind: "new"; item: CountNewItem };

export function CountScanBox({ onScan, onPickSku, onPickNew, newItems, paused, disabled }: {
  onScan: (code: string) => void;
  onPickSku: (v: SkuPickerValue) => void;
  onPickNew: (n: CountNewItem) => void;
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
  const boxRef = useRef<HTMLDivElement>(null);

  const q = text.trim();
  useEffect(() => {
    setHi(-1);
    if (q.length < 2) { setRows([]); setOpen(false); return; }
    let alive = true;
    setLoading(true); setOpen(true);
    const t = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ search: q, limit: "8", offset: "0", sales_only: "false" });
        const j = await apiFetch(`/api/pickers/skus?${params}`).then((r) => r.json());
        if (alive) setRows(((j.data ?? []) as Record<string, unknown>[]).map(mapSkuRow));
      } catch { if (alive) setRows([]); }
      finally { if (alive) setLoading(false); }
    }, 250);
    return () => { alive = false; clearTimeout(t); };
  }, [q]);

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
      <ScanInput compact allowTypedRepeat scanGun paused={paused || disabled} clearSignal={clear}
        placeholder="ยิงบาร์โค้ด หรือพิมพ์ชื่อ / รหัส แล้วกด Enter"
        onTextChange={setText}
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
            {!loading && !sugs.length && <div className="px-3 py-2 text-sm text-slate-500">ไม่พบสินค้า — กด Enter เพื่อสแกนรหัสนี้ หรือกด &ldquo;เพิ่มสินค้าใหม่&rdquo;</div>}
            {sugs.map((s, i) => {
              const img = s.kind === "sku" ? s.sku.image_url : s.item.images?.[0]?.key ? `/api/r2-image?key=${encodeURIComponent(s.item.images[0].key)}&w=80` : null;
              return (
                <button key={s.kind === "sku" ? s.sku.id : `n-${s.item.id}`} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(s)}
                  onMouseEnter={() => setHi(i)}
                  className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm ${i === hi ? "bg-blue-50" : "hover:bg-slate-50"}`}>
                  <span className="h-8 w-8 shrink-0 overflow-hidden rounded bg-slate-100">{img && <img src={img.includes("&w=") ? img : `${img}&w=80`} alt="" className="h-full w-full object-cover" />}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-mono text-xs text-slate-500">{s.kind === "sku" ? s.sku.code : s.item.temp_code}</span>
                    <span className="block truncate text-slate-800">{s.kind === "sku" ? s.sku.name : s.item.name || "สินค้าใหม่ (ยังไม่มีชื่อ)"}</span>
                  </span>
                  {s.kind === "new" ? <span className="shrink-0 rounded bg-amber-50 px-1.5 text-[11px] text-amber-700">สินค้าใหม่ในรอบ</span>
                    : s.sku.uom_name ? <span className="shrink-0 text-xs text-slate-400">{s.sku.uom_name}</span> : null}
                </button>
              );
            })}
          </div>
        )} />
    </div>
  );
}
