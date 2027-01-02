"use client";

/**
 * ColorPicker / ColorInput — ของกลางเลือกสี (ลากได้ ใช้ง่ายกว่า <input type="color">)
 * - ColorPicker: แผง HSV (กล่อง saturation/value ลากได้ + แถบ hue ลากได้) + ช่อง hex
 *   + ปุ่ม 💧 ดูดสีจากหน้าจอ (รวมพรีวิวเว็บร้านใน iframe) — EyeDropper ของเบราว์เซอร์ (Chrome/Edge) · ไม่รองรับ = ไม่โชว์ปุ่ม
 * - ColorInput: ปุ่ม swatch + ช่องพิมพ์ hex/rgba → กดเปิด popover (portal ลอยทะลุ modal)
 *
 * - swatches = ปุ่มสีลัด (เช่น สีแบรนด์จาก lib/brand-swatches useBrandSwatches) โชว์แถวบนสุด
 *
 * ใช้แทน <input type="color"> ทุกที่ในระบบ (มาตรฐานกลาง)
 *   <ColorInput value={hex} onChange={setHex} />
 *
 * ⚠️ ลากสี = onChange ยิงครั้งเดียวตอน "ปล่อยเมาส์" (เจ้าของสั่ง 2026-12-13: ลากแล้วแจ้งเตือน/ย้อนกลับเด้งรัว ๆ)
 *   ระหว่างลาก แผงสีขยับเองในตัว · อยากให้ของข้างนอกเปลี่ยนตามสดระหว่างลาก (พรีวิว ห้ามบันทึก/แจ้งเตือน) = ส่ง onPreview
 *   กดสีลัด / สีล่าสุด / ดูดสี / พิมพ์ hex ครบ = onChange ทันที (เป็นการเลือกครั้งเดียวอยู่แล้ว)
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { readRecentColors, rememberColor } from "@/lib/recent-colors";
import { tr } from "@/lib/lang";
import { Icon } from "@/components/icon";

// ── hex ↔ hsv ──
function clamp(n: number, lo = 0, hi = 1) { return Math.max(lo, Math.min(hi, n)); }
function normHex(v: string): string | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((v ?? "").trim());
  if (!m) return null;
  let h = m[1]; if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  return "#" + h.toLowerCase();
}
function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const n = normHex(hex) ?? "#000000";
  const r = parseInt(n.slice(1, 3), 16) / 255, g = parseInt(n.slice(3, 5), 16) / 255, b = parseInt(n.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60; if (h < 0) h += 360;
  }
  return { h, s: max ? d / max : 0, v: max };
}
/** "rgb(r, g, b)" → #rrggbb (ตัวดูดสีบางเบราว์เซอร์คืนแบบนี้) */
function rgbToHex(v: string): string | null {
  const m = /rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(v ?? "");
  if (!m) return null;
  return "#" + [m[1], m[2], m[3]].map((n) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, "0")).join("");
}
function hsvToHex(h: number, s: number, v: number): string {
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0]; else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x]; else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c]; else [r, g, b] = [c, 0, x];
  const to = (n: number) => Math.round((n + m) * 255).toString(16).padStart(2, "0");
  return "#" + to(r) + to(g) + to(b);
}

/** EyeDropper API (ยังไม่อยู่ใน type ของ TypeScript) */
type EyeDropperCtor = new () => { open: () => Promise<{ sRGBHex: string }> };
const eyeDropperCtor = (): EyeDropperCtor | null =>
  typeof window !== "undefined" && "EyeDropper" in window ? (window as unknown as { EyeDropper: EyeDropperCtor }).EyeDropper : null;

export type ColorSwatch = { color: string; label: string };

export function ColorPicker({ value, onChange, onPreview, swatches, onNone, noneOn, size = "md", hideRecent }: {
  value: string;
  /** สีที่เลือกแล้ว — ลากกล่องสี/แถบสี ยิงครั้งเดียวตอนปล่อยเมาส์ */
  onChange: (hex: string) => void;
  /** (ไม่บังคับ) สีระหว่างลาก ยิงทุกจังหวะ — ใช้พรีวิวสดเท่านั้น ห้ามบันทึก/แจ้งเตือนในนี้ */
  onPreview?: (hex: string) => void;
  swatches?: ColorSwatch[]; onNone?: () => void; noneOn?: boolean;
  /** "lg" = กว้างเต็มกล่อง + กล่องสีสูง + ช่องพิมพ์ R G B (เช่น แผงสีชิ้นกระเป๋าบนโมเดล 3D) · ค่าเริ่มต้น "md" = แบบเดิม */
  size?: "md" | "lg";
  /** ไม่โชว์แถวสีล่าสุดในแผง (ผู้เรียกมีแถวของตัวเองแล้ว) */
  hideRecent?: boolean;
}) {
  const lg = size === "lg";
  const hsv = hexToHsv(value);
  const [h, setH] = useState(hsv.h);
  const [s, setS] = useState(hsv.s);
  const [v, setV] = useState(hsv.v);
  const [hexText, setHexText] = useState(normHex(value) ?? "#000000");
  // เช็กหลัง mount (ฝั่งเซิร์ฟเวอร์ไม่มี window → กัน hydration ไม่ตรง)
  const [canDrop, setCanDrop] = useState(false);
  useEffect(() => setCanDrop(!!eyeDropperCtor()), []);
  // สีที่ใช้ล่าสุด 8 สี (จำในเครื่อง) — จดตอนปล่อยเมาส์ / ดูดสี / พิมพ์ hex ครบ / กดสีล่าสุด
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => setRecent(readRecentColors()), []);
  const lastRef = useRef<string>(normHex(value) ?? "");
  const remember = (hex?: string) => { const h = hex ?? lastRef.current; if (h) setRecent(rememberColor(h)); };
  const applyHex = (nh: string) => { const x = hexToHsv(nh); setH(x.h); setS(x.s); setV(x.v); setHexText(nh); lastRef.current = nh; onChange(nh); };
  /** 💧 ดูดสีจากจุดไหนก็ได้บนจอ (กด Esc = ยกเลิก) */
  const pickFromScreen = async () => {
    const Ctor = eyeDropperCtor();
    if (!Ctor) return;
    try {
      const { sRGBHex } = await new Ctor().open();
      const nh = normHex(sRGBHex) ?? rgbToHex(sRGBHex);
      if (!nh) return;
      applyHex(nh);
      remember(nh);
    } catch {
      /* กด Esc / ปิดตัวดูดสี = ไม่เปลี่ยน */
    }
  };

  // sync เมื่อ value นอก เปลี่ยน (และไม่ตรงกับสีปัจจุบัน)
  useEffect(() => {
    const nh = normHex(value);
    if (nh && nh !== hsvToHex(h, s, v)) { const x = hexToHsv(nh); setH(x.h); setS(x.s); setV(x.v); setHexText(nh); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  // ระหว่างลาก = อัปเดตในแผง + onPreview เท่านั้น · onChange รอตอนปล่อย (ดู startDrag)
  const emit = (nh: number, ns: number, nv: number) => { const hex = hsvToHex(nh, ns, nv); setHexText(hex); lastRef.current = hex; onPreview?.(hex); };

  // ลาก: อ่าน element จาก e.currentTarget (ได้ตัวจริงเสมอ ไม่พึ่ง ref ที่ null ตอน render แรก)
  //       + setPointerCapture + window listener จน pointerup → ลากได้ลื่นทั้งกล่อง แม้เมาส์ออกนอกกรอบ
  const startDrag = (onPos: (px: number, py: number) => void) => (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const el = e.currentTarget;
    const startHex = lastRef.current;
    try { el.setPointerCapture(e.pointerId); } catch { /* บางเบราว์เซอร์ไม่รองรับ ก็ใช้ window listener แทน */ }
    const move = (cx: number, cy: number) => {
      const r = el.getBoundingClientRect();
      onPos(clamp((cx - r.left) / r.width), clamp((cy - r.top) / r.height));
    };
    move(e.clientX, e.clientY);
    const mv = (ev: PointerEvent) => move(ev.clientX, ev.clientY);
    const up = () => {
      window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up);
      const fin = lastRef.current;
      if (fin && fin !== startHex) onChange(fin);   // ยืนยันครั้งเดียวตอนปล่อย
      remember();
    };
    window.addEventListener("pointermove", mv);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  const onSv = startDrag((px, py) => { const ns = px, nv = 1 - py; setS(ns); setV(nv); emit(h, ns, nv); });
  const onHue = startDrag((px) => { const nh = px * 360; setH(nh); emit(nh, s, v); });

  return (
    <div className={`${lg ? "w-full" : "w-56"} select-none`}>
      <div onPointerDown={onSv} className={`relative ${lg ? "h-44 md:h-52" : "h-32"} w-full rounded-md cursor-crosshair touch-none`}
        style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, ${hsvToHex(h, 1, 1)})` }}>
        <span className={`absolute ${lg ? "h-4 w-4" : "h-3 w-3"} -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow`}
          style={{ left: `${s * 100}%`, top: `${(1 - v) * 100}%`, background: hsvToHex(h, s, v) }} />
      </div>
      <div onPointerDown={onHue} className={`relative ${lg ? "mt-3 h-3.5" : "mt-2 h-3"} w-full rounded-full cursor-pointer touch-none`}
        style={{ background: "linear-gradient(to right,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)" }}>
        <span className={`absolute top-1/2 ${lg ? "h-5 w-5" : "h-4 w-4"} -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow`} style={{ left: `${(h / 360) * 100}%`, background: hsvToHex(h, 1, 1) }} />
      </div>
      {onNone && (
        <div className="mt-2 flex items-center gap-1.5">
          <button type="button" onClick={onNone} title={tr("ไม่มีสี (ใส)", "No colour (transparent)")} aria-label={tr("ไม่มีสี", "No colour")} aria-pressed={!!noneOn}
            className={`relative h-5 w-5 shrink-0 overflow-hidden rounded border ${noneOn ? "border-blue-500 ring-1 ring-blue-400" : "border-slate-300"}`} style={{ background: CHECKER_BG }}>
            <span className="absolute left-1/2 top-[-2px] h-[26px] w-[1.5px] -translate-x-1/2 rotate-45 bg-red-500" />
          </button>
          <span className="text-[11px] text-slate-500">{tr("ไม่มีสี", "No colour")}</span>
        </div>
      )}
      {swatches && swatches.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1" title={tr("สีแบรนด์", "Brand colours")}>
          {swatches.map((sw) => { const c = normHex(sw.color); return c ? (
            <button key={sw.label + c} type="button" onClick={() => { applyHex(c); remember(c); }} title={`${sw.label} ${c}`}
              className={`h-5 w-5 shrink-0 rounded-full border ${c === normHex(hexText) ? "border-blue-500 ring-1 ring-blue-400" : "border-slate-200"}`} style={{ background: c }} />
          ) : null; })}
        </div>
      )}
      {!hideRecent && recent.length > 0 && (
        <div className="mt-2 flex items-center gap-1" title={tr("สีที่ใช้ล่าสุด", "Recent colours")}>
          {recent.map((c) => (
            <button key={c} type="button" onClick={() => { applyHex(c); remember(c); }} title={c}
              className={`h-5 w-5 shrink-0 rounded border ${c === normHex(hexText) ? "border-blue-500 ring-1 ring-blue-400" : "border-slate-200"}`} style={{ background: c }} />
          ))}
        </div>
      )}
      <div className={`${lg ? "mt-3" : "mt-2"} flex flex-wrap items-center gap-2`}>
        {lg && <RgbBoxes hex={normHex(hexText) ?? hsvToHex(h, s, v)} onHex={(nh) => { applyHex(nh); remember(nh); }} />}
        {!lg && <span className="h-7 w-7 shrink-0 rounded border border-slate-200" style={{ background: hsvToHex(h, s, v) }} />}
        <input value={hexText} onBlur={() => { const nh = normHex(hexText); if (nh) remember(nh); }}
          onChange={(e) => { setHexText(e.target.value); const nh = normHex(e.target.value); if (nh) { const x = hexToHsv(nh); setH(x.h); setS(x.s); setV(x.v); lastRef.current = nh; onChange(nh); } }}
          className={`h-7 ${lg ? "w-[5.5rem] flex-none" : "flex-1 min-w-0"} px-2 text-xs font-mono border border-slate-200 rounded`} />
        {canDrop && (
          <button type="button" onClick={() => void pickFromScreen()} title={tr("ดูดสีจากหน้าจอ — คลิกจุดไหนก็ได้ (Esc = ยกเลิก)", "Pick a colour from anywhere on the screen (Esc = cancel)")}
            className="inline-flex items-center gap-1 whitespace-nowrap h-7 shrink-0 px-2 rounded border border-slate-200 text-xs text-slate-600 hover:border-blue-400 hover:text-blue-700">
            <Icon value="i:color-picker" size={13} /> {tr("ดูดสี", "Pick")}
          </button>
        )}
      </div>
    </div>
  );
}

/** ช่องพิมพ์ R G B (0–255) ของ ColorPicker size="lg" — พิมพ์ครบแล้วกด Enter / คลิกออก = ใช้สี */
function RgbBoxes({ hex, onHex }: { hex: string; onHex: (hex: string) => void }) {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [draft, setDraft] = useState<(string | null)[]>([null, null, null]);
  const commit = (i: number) => {
    const d = draft[i]; if (d == null) return;
    const n = Math.round(Number(d));
    setDraft((x) => x.map((y, j) => (j === i ? null : y)));
    if (!Number.isFinite(n) || d.trim() === "") return;
    const next = rgb.map((c, j) => (j === i ? Math.max(0, Math.min(255, n)) : c));
    const nh = "#" + next.map((c) => c.toString(16).padStart(2, "0")).join("");
    if (nh !== hex) onHex(nh);
  };
  return (
    <span className="inline-flex items-center gap-1">
      {(["R", "G", "B"] as const).map((k, i) => (
        <label key={k} className="inline-flex items-center gap-0.5 text-[11px] text-slate-500">
          {k}
          <input inputMode="numeric" aria-label={k} value={draft[i] ?? String(rgb[i])}
            onChange={(e) => { const v = e.target.value.replace(/[^0-9]/g, "").slice(0, 3); setDraft((x) => x.map((y, j) => (j === i ? v : y))); }}
            onBlur={() => commit(i)} onKeyDown={(e) => { if (e.key === "Enter") commit(i); if (e.key === "Escape") setDraft((x) => x.map((y, j) => (j === i ? null : y))); }}
            className="h-7 w-11 rounded border border-slate-200 px-1 text-center text-xs tabular-nums" />
        </label>
      ))}
    </span>
  );
}

/** ลายตารางหมากรุกขาว-เทาแบบ Photoshop = "สีใส" (ใช้ร่วมทุกช่องสี · ห้ามวาดตารางเองทีละจุด) */
export const CHECKER_BG = "repeating-conic-gradient(#CFCFCF 0 25%, #FFFFFF 0 50%) 0 0 / 8px 8px";
const isNoColor = (c: string | null | undefined) => !c || c === "none" || c === "transparent";
/** พื้นหลัง CSS ของช่องสี: สีใส/ไม่มี = ตาราง · สีโปร่งบางส่วน (rgba / #RRGGBBAA) = สีทับตาราง · css = ไล่สีที่ทำมาแล้ว */
export function swatchBackground(color: string | null | undefined, css?: string): string {
  if (css) return `${css}, ${CHECKER_BG}`;
  if (isNoColor(color)) return CHECKER_BG;
  return `linear-gradient(${color}, ${color}), ${CHECKER_BG}`;
}
/** ช่องสีกลาง (สีใสเห็นเป็นตาราง) — ใช้ทุกที่ที่โชว์สี: ช่องพื้น/เส้น · รายการสี · เมนูคลิกขวา · ตัวเลือกสี */
export function ColorChip({ color, css, size = 16, round, className = "", title }: { color?: string | null; css?: string; size?: number; round?: boolean; className?: string; title?: string }) {
  return <span title={title ?? (isNoColor(color) && !css ? tr("ไม่มีสี (ใส)", "No colour (transparent)") : color ?? undefined)} className={`inline-block shrink-0 border border-[#CFCEC8] ${round ? "rounded-full" : "rounded"} ${className}`} style={{ width: size, height: size, background: swatchBackground(color, css) }} />;
}

// ปุ่ม swatch + ช่องพิมพ์ + popover picker (ลอย portal) — ใช้แทน <input type="color"> + ช่อง hex
export function ColorInput({ value, onChange, onPreview, allowText = true, invalid, swatches, onNone }: {
  value: string; onChange: (v: string) => void; allowText?: boolean; invalid?: boolean; swatches?: ColorSwatch[];
  /** (ไม่บังคับ) สีระหว่างลาก — พรีวิวสดเท่านั้น (onChange ยิงตอนปล่อยเมาส์) */
  onPreview?: (v: string) => void;
  /** ส่งมา = มีปุ่ม "ไม่มีสี" เป็นช่องแรกในแผงเลือกสี (กดทีเดียวเป็นสีใส) */
  onNone?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; up: boolean } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const compute = useCallback(() => {
    const r = btnRef.current?.getBoundingClientRect(); if (!r) return;
    const PANEL = 230, below = window.innerHeight - r.bottom;
    setPos({ left: Math.min(r.left, window.innerWidth - 240), top: below < PANEL ? r.top : r.bottom, up: below < PANEL });
  }, []);
  useLayoutEffect(() => { if (open) compute(); }, [open, compute]);
  useEffect(() => { if (!open) return; const h = () => compute(); window.addEventListener("scroll", h, true); window.addEventListener("resize", h); return () => { window.removeEventListener("scroll", h, true); window.removeEventListener("resize", h); }; }, [open, compute]);
  // ปิดเมื่อกด "นอกแผง" เท่านั้น (ใช้ pointerdown → กด/ลากในแผงไม่ปิด) + Esc — มาตรฐาน popover
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (panelRef.current?.contains(t) || btnRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown, true); document.removeEventListener("keydown", onKey); };
  }, [open]);

  return (
    <div className="flex items-center gap-1.5">
      <button ref={btnRef} type="button" onClick={() => setOpen((o) => !o)} title={tr("เลือกสี (ลากได้)", "Pick a colour")}
        className="h-8 w-9 shrink-0 rounded border border-slate-200 cursor-pointer" style={{ background: swatchBackground(normHex(value) ?? (value || null)) }} />
      {allowText && (
        <input value={value} onChange={(e) => onChange(e.target.value)}
          className={`h-8 flex-1 min-w-0 px-2 text-xs font-mono border rounded ${invalid ? "border-rose-300 bg-rose-50" : "border-slate-200"}`} />
      )}
      {open && pos && createPortal(
        <div ref={panelRef} className="fixed z-[1001] bg-white border border-slate-200 rounded-lg shadow-xl p-2"
          style={{ left: pos.left, top: pos.top, transform: pos.up ? "translateY(calc(-100% - 4px))" : "translateY(4px)" }}>
          <ColorPicker value={normHex(value) ?? "#000000"} onChange={onChange} onPreview={onPreview} swatches={swatches} onNone={onNone ? () => { onNone(); setOpen(false); } : undefined} noneOn={onNone ? isNoColor(value) : undefined} />
        </div>,
        document.body,
      )}
    </div>
  );
}
