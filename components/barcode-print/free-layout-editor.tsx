"use client";

/**
 * จัดหน้าฉลากเอง (ลากวาง) — ของกลางของหน้าพิมพ์บาร์โค้ด
 *   <FreeLayoutEditor open opts sample qr onApply={(free) => …} onClose />
 * - ลากชิ้น (บาร์โค้ด · QR · รหัส · ชื่อ · ราคา · ช่องเก็บ · วันที่ · ข้อความเพิ่ม) ไปวางตรงไหนก็ได้ · ลากมุมขวาล่าง = ย่อ/ขยาย
 * - ลูกศร = ขยับ 0.5 มม. (Shift = 2 มม.) · Ctrl+Z ย้อนกลับ (Ctrl+Shift+Z / Ctrl+Y ทำซ้ำ) · ปุ่มเริ่มใหม่จากค่าที่ติ๊กไว้
 * - ผลเก็บใน opts.free (ไปกับแม่แบบได้) · "เลิกใช้แบบจัดเอง" = กลับไปแบบอัตโนมัติ
 * ตำแหน่งเก็บเป็นมิลลิเมตรของดวง (FreeLayout) — แสดงผลจริงด้วย FreeLabel ตัวเดียวกับตอนพิมพ์
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { useT } from "@/components/i18n";
import { shortcutKey } from "@/lib/shortcut-key";
import { clampFreeElem, defaultFreeLayout, labelCellSize, type FreeElem, type FreeElemKey, type FreeLayout, type PrintItem, type PrintOpts } from "./labels";
import { FreeLabel } from "./label-view";

const MM_PX = 96 / 25.4;   // 1 มม. ที่ 96dpi
const ELEM_LABEL: Record<FreeElemKey, [string, string]> = {
  barcode: ["บาร์โค้ด", "Barcode"], qr: ["QR", "QR"], code: ["รหัส", "Code"], name: ["ชื่อสินค้า", "Name"], price: ["ราคา", "Price"],
  loc: ["ช่องเก็บ", "Bin"], date: ["วันที่นับ", "Count date"], text: ["ข้อความเพิ่ม", "Extra text"],
};

export function FreeLayoutEditor({ open, opts, sample, qr, onApply, onClose }: {
  open: boolean; opts: PrintOpts; sample: PrintItem; qr?: string;
  onApply: (free: FreeLayout | null) => void; onClose: () => void;
}) {
  const t = useT();
  const cell = labelCellSize(opts);
  const start = useMemo(() => {
    const f = opts.free;
    // ขนาดดวงเปลี่ยนจากตอนจัดไว้ = ย่อ/ขยายตามสัดส่วน
    if (f?.elems.length) {
      const sx = cell.w / (f.w || cell.w), sy = cell.h / (f.h || cell.h);
      return { w: cell.w, h: cell.h, elems: f.elems.map((e) => clampFreeElem({ ...e, x: e.x * sx, y: e.y * sy, w: e.w * sx, h: e.h * sy }, cell.w, cell.h)) };
    }
    return defaultFreeLayout(opts, cell.w, cell.h);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const [lay, setLay] = useState<FreeLayout>(start);
  const [sel, setSel] = useState<FreeElemKey | null>("barcode");
  const past = useRef<FreeLayout[]>([]), future = useRef<FreeLayout[]>([]);
  const [, bump] = useState(0);
  useEffect(() => { if (open) { setLay(start); past.current = []; future.current = []; } }, [open, start]);

  // ขนาดจอวาด: ให้ดวงกว้างพอดี ~ 520px (มือถือ = กว้างจอ)
  const [boxW, setBoxW] = useState(520);
  useEffect(() => { const f = () => setBoxW(Math.min(560, window.innerWidth - 130)); f(); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  const px = Math.max(4, Math.min(boxW / lay.w, 360 / lay.h));   // px ต่อ มม.

  const commit = useCallback((next: FreeLayout, prev: FreeLayout) => { past.current.push(prev); if (past.current.length > 100) past.current.shift(); future.current = []; setLay(next); bump((n) => n + 1); }, []);
  const patchElem = (key: FreeElemKey, p: Partial<FreeElem>) => commit({ ...lay, elems: lay.elems.map((e) => (e.key === key ? clampFreeElem({ ...e, ...p }, lay.w, lay.h) : e)) }, lay);
  const undo = useCallback(() => { const p = past.current.pop(); if (!p) return; future.current.push(lay); setLay(p); bump((n) => n + 1); }, [lay]);
  const redo = useCallback(() => { const n = future.current.pop(); if (!n) return; past.current.push(lay); setLay(n); bump((x) => x + 1); }, [lay]);

  // ลาก / ย่อขยาย — เก็บสถานะก่อนลากไว้ย้อนกลับครั้งเดียวต่อการลาก
  const drag = useRef<{ key: FreeElemKey; mode: "move" | "size"; x0: number; y0: number; e0: FreeElem; before: FreeLayout } | null>(null);
  const onDown = (ev: React.PointerEvent, key: FreeElemKey, mode: "move" | "size") => {
    ev.stopPropagation(); ev.preventDefault();
    const e0 = lay.elems.find((e) => e.key === key); if (!e0) return;
    setSel(key);
    (ev.target as HTMLElement).setPointerCapture(ev.pointerId);
    drag.current = { key, mode, x0: ev.clientX, y0: ev.clientY, e0, before: lay };
  };
  const onMove = (ev: React.PointerEvent) => {
    const d = drag.current; if (!d) return;
    const snap = (n: number) => Math.round(n * 2) / 2;
    const dx = (ev.clientX - d.x0) / px, dy = (ev.clientY - d.y0) / px;
    const next = d.mode === "move" ? { ...d.e0, x: snap(d.e0.x + dx), y: snap(d.e0.y + dy) } : { ...d.e0, w: snap(d.e0.w + dx), h: snap(d.e0.h + dy) };
    setLay((l) => ({ ...l, elems: l.elems.map((e) => (e.key === d.key ? clampFreeElem(next, l.w, l.h) : e)) }));
  };
  const onUp = () => {
    const d = drag.current; drag.current = null; if (!d) return;
    const now = lay.elems.find((e) => e.key === d.key);
    if (now && (now.x !== d.e0.x || now.y !== d.e0.y || now.w !== d.e0.w || now.h !== d.e0.h)) { past.current.push(d.before); future.current = []; bump((n) => n + 1); }
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const k = shortcutKey(e);
      if ((e.ctrlKey || e.metaKey) && k === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if ((e.ctrlKey || e.metaKey) && k === "y") { e.preventDefault(); redo(); return; }
      if (!sel) return;
      const step = e.shiftKey ? 2 : 0.5;
      const m: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      const mv = m[e.key]; if (!mv) return;
      e.preventDefault();
      const el = lay.elems.find((x) => x.key === sel); if (el) patchElem(sel, { x: el.x + mv[0], y: el.y + mv[1] });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const cur = lay.elems.find((e) => e.key === sel) ?? null;
  const dirty = JSON.stringify(lay) !== JSON.stringify(start);
  const previewOpts: PrintOpts = { ...opts, free: lay, showBorder: false };
  const btn = "h-8 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-40";

  return (
    <ERPModal open={open} onClose={onClose} size="lg" defaultExpanded={false} hasUnsavedChanges={dirty} storageKey="barcode-free-layout"
      title={t("จัดหน้าฉลากเอง (ลากวาง)", "Custom label layout (drag & drop)")}
      description={t(`ดวง ${lay.w}×${lay.h} มม. · ลากชิ้นไปวาง · ลากมุมขวาล่างเพื่อย่อ/ขยาย · ลูกศรขยับทีละ 0.5 มม. · Ctrl+Z ย้อนกลับ`, `Label ${lay.w}×${lay.h} mm · drag to move · drag the corner to resize · arrows nudge 0.5 mm · Ctrl+Z undo`)}
      footer={<div className="flex w-full flex-wrap items-center gap-2">
        {opts.free && <button type="button" onClick={() => { onApply(null); onClose(); }} className="h-9 rounded-lg px-3 text-sm text-red-600 hover:bg-red-50">{t("เลิกใช้แบบจัดเอง", "Stop using custom layout")}</button>}
        <span className="flex-1" />
        <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-4 text-sm text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
        <button type="button" onClick={() => { onApply(lay); onClose(); }} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700">{t("ใช้แบบนี้", "Use this layout")}</button>
      </div>}>
      <div className="flex flex-col gap-4 lg:flex-row">
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex flex-wrap gap-1.5">
            <button type="button" onClick={undo} disabled={!past.current.length} className={btn}>↶ {t("ย้อนกลับ", "Undo")}</button>
            <button type="button" onClick={redo} disabled={!future.current.length} className={btn}>↷ {t("ทำซ้ำ", "Redo")}</button>
            <button type="button" onClick={() => commit(defaultFreeLayout(opts, cell.w, cell.h), lay)} className={btn} title={t("วางใหม่ตามช่องที่ติ๊กไว้ในหน้าพิมพ์", "Re-place from the options ticked on the print page")}>{t("เริ่มใหม่", "Reset")}</button>
          </div>
          <div className="grid place-items-center overflow-auto rounded-xl bg-slate-100 p-4" onPointerDown={() => setSel(null)}>
            <div className="relative bg-white shadow" style={{ width: lay.w * px, height: lay.h * px }} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
              {/* ผลจริง (ตัวเดียวกับตอนพิมพ์) ย่อ/ขยายให้พอดีจอ */}
              <div className="pointer-events-none absolute left-0 top-0 origin-top-left" style={{ transform: `scale(${px / MM_PX})` }}>
                <FreeLabel it={sample} opts={previewOpts} qr={qr} cellW={lay.w} cellH={lay.h} />
              </div>
              {lay.elems.filter((e) => !e.hidden).map((e) => (
                <div key={e.key} onPointerDown={(ev) => onDown(ev, e.key, "move")}
                  className={`absolute cursor-move touch-none rounded-sm border ${sel === e.key ? "border-blue-500 bg-blue-500/10" : "border-dashed border-slate-300 hover:border-blue-300"}`}
                  style={{ left: e.x * px, top: e.y * px, width: e.w * px, height: e.h * px }} title={t(...ELEM_LABEL[e.key])}>
                  {sel === e.key && <span className="absolute -top-5 left-0 whitespace-nowrap rounded bg-blue-600 px-1 text-[10px] text-white">{t(...ELEM_LABEL[e.key])}</span>}
                  <span onPointerDown={(ev) => onDown(ev, e.key, "size")} className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 cursor-nwse-resize touch-none rounded-sm border border-blue-500 bg-white" aria-label={t("ย่อ/ขยาย", "Resize")} />
                </div>
              ))}
            </div>
          </div>
          <p className="mt-2 text-[11px] text-slate-400">{t(`ตัวอย่างใช้ข้อมูล ${sample.code} · ทุกดวงจะวางตำแหน่งเดียวกัน`, `Preview uses ${sample.code} · every label uses the same positions`)}</p>
        </div>

        <div className="w-full shrink-0 space-y-3 lg:w-60">
          <div>
            <div className="mb-1 text-xs font-medium text-slate-500">{t("ชิ้นบนฉลาก (ติ๊ก = แสดง)", "Parts (tick = show)")}</div>
            <div className="grid grid-cols-2 gap-1 lg:grid-cols-1">
              {lay.elems.map((e) => (
                <label key={e.key} className={`flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-sm ${sel === e.key ? "bg-blue-50 text-blue-800" : "hover:bg-slate-50"}`} onClick={() => setSel(e.key)}>
                  <input type="checkbox" checked={!e.hidden} onChange={(ev) => patchElem(e.key, { hidden: !ev.target.checked })} />
                  {t(...ELEM_LABEL[e.key])}
                </label>
              ))}
            </div>
          </div>
          {cur && !cur.hidden && (
            <div className="space-y-2 rounded-xl border border-slate-200 p-2 text-sm">
              <div className="font-medium text-slate-700">{t(...ELEM_LABEL[cur.key])}</div>
              <div className="grid grid-cols-4 gap-1 text-[11px] text-slate-500">
                {(["x", "y", "w", "h"] as const).map((k) => (
                  <label key={k} className="flex flex-col">{k === "x" ? t("ซ้าย", "X") : k === "y" ? t("บน", "Y") : k === "w" ? t("กว้าง", "W") : t("สูง", "H")}
                    <input type="number" step={0.5} value={cur[k]} onChange={(ev) => patchElem(cur.key, { [k]: Number(ev.target.value) || 0 })} className="h-8 rounded border border-slate-200 px-1 text-xs tabular-nums" />
                  </label>
                ))}
              </div>
              {cur.key !== "barcode" && cur.key !== "qr" && (
                <>
                  <label className="flex items-center gap-2 text-xs text-slate-600">{t("ขนาดตัวอักษร", "Font size")}
                    <input type="number" min={3} max={40} step={0.5} value={cur.font ?? 6} onChange={(ev) => patchElem(cur.key, { font: Math.max(3, Math.min(40, Number(ev.target.value) || 6)) })} className="h-8 w-16 rounded border border-slate-200 px-1 text-xs" /> pt
                  </label>
                  <div className="flex gap-1">
                    {(["left", "center", "right"] as const).map((a) => (
                      <button key={a} type="button" onClick={() => patchElem(cur.key, { align: a })} className={`h-8 flex-1 rounded border text-xs ${(cur.align ?? "center") === a ? "border-blue-400 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600"}`}>
                        {a === "left" ? t("ชิดซ้าย", "Left") : a === "center" ? t("กลาง", "Center") : t("ชิดขวา", "Right")}
                      </button>
                    ))}
                  </div>
                  <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={!!cur.bold} onChange={(ev) => patchElem(cur.key, { bold: ev.target.checked })} /> {t("ตัวหนา", "Bold")}</label>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </ERPModal>
  );
}
