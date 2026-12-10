"use client";

/**
 * 🔢 StepInput — ช่องตัวเลข + ปุ่ม −/+ + หมุนลูกกลิ้งเมาส์ปรับทีละขั้น (ของกลาง)
 *
 * ใช้กับช่องตัวเลขที่ "ขยับทีละนิด" บ่อย เช่น ระยะห่าง ขอบ ความกว้าง ความยาว (เจ้าของขอ 2026-10-25: ทีละ 1 mm)
 *   - พิมพ์ได้ลื่น (พิมพ์ "0." / ลบจนว่าง ไม่เด้ง) · ว่าง = null
 *   - ปุ่ม − / + · ลูกศร ↑↓ บนคีย์บอร์ด · หมุนลูกกลิ้ง (ขึ้น = เพิ่ม) → ทีละ step · กด Shift ค้าง = ทีละ step × 10
 *   - ลูกกลิ้งใช้ useWheelStep ตัวเดียวกับ WheelSelect: ต้องขยับเมาส์มาชี้ก่อน (เลื่อนหน้าผ่าน ๆ ค่าไม่เปลี่ยน)
 *   - min / max = ปุ่ม/ลูกกลิ้งไม่พาเกินขอบ (พิมพ์เองยังได้ — ผู้เรียกตรวจเอง)
 *   - compact = ไม่มีปุ่ม −/+ (ช่องแคบ เช่น แผงคุณสมบัติ Vector Editor) · ลูกศร ↑↓ + ลูกกลิ้งยังใช้ได้
 * หน่วยเป็นของผู้เรียก (เช่น แสดง cm ก็ส่ง step = 0.1 ให้ได้ทีละ 1 mm)
 *   - parse (ไม่บังคับ · 2026-12-10) = พิมพ์ข้อความอิสระได้ เช่น "3cm" "30+5" → แปลงตอน Enter / ออกจากช่อง
 *     (ตัวเลขล้วนยังอัปเดตทันทีเหมือนเดิม) · อ่านไม่ได้ = ขึ้นข้อความ parseError ใต้ช่อง แล้วคืนค่าเดิม · Esc = คืนค่าเดิม
 * เอกสาร: docs/step-input.md
 */
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { useWheelStep } from "@/components/wheel-select";

const clean = (n: number) => Number(n.toFixed(6));   // กันเลขเพี้ยน 0.30000000000000004
const show = (v: number | null) => (v == null || !Number.isFinite(v) ? "" : String(clean(v)));

export function StepInput({
  value, onChange, step = 1, min, max, unit, integer = false, className = "", disabled, placeholder, ariaLabel, compact = false, parse, parseError,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  step?: number;
  min?: number;
  max?: number;
  unit?: string;            // ป้ายหน่วยท้ายช่อง (ไม่ใส่ = ไม่แสดง)
  integer?: boolean;
  className?: string;       // ขนาดของทั้งกล่อง (เช่น "h-8 w-full")
  disabled?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  /** ซ่อนปุ่ม −/+ ให้ตัวเลขมีที่ (ช่องแคบ) — ลูกศร ↑↓ / ลูกกลิ้งเมาส์ยังปรับทีละ step ได้ */
  compact?: boolean;
  /** อ่านข้อความที่พิมพ์ (หน่วย/สูตร) → ตัวเลข · null = อ่านไม่ได้ (ใช้ตอน Enter / ออกจากช่อง) */
  parse?: (text: string) => number | null;
  /** ข้อความใต้ช่องเมื่อ parse อ่านไม่ได้ */
  parseError?: string;
}) {
  const t = useT();
  const [text, setText] = useState(show(value));
  const focused = useRef(false);
  const current = useRef(value);   // ค่าล่าสุดทันที (หมุนลูกกลิ้งเร็วหลายขั้นในจังหวะเดียว ไม่ให้หาย)
  current.current = value;
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!focused.current) setText(show(value)); }, [value]);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (!err) return; const h = setTimeout(() => setErr(null), 3500); return () => clearTimeout(h); }, [err]);
  const PLAIN = /^-?d*.?d+$/;
  /** parse: ยืนยันข้อความ (Enter / ออกจากช่อง) */
  const commitText = () => {
    if (!parse) return;
    const raw = text.trim();
    if (raw === "" || PLAIN.test(raw)) return;   // ตัวเลขล้วนอัปเดตไปแล้วตอนพิมพ์
    const n = parse(raw);
    if (n == null || !Number.isFinite(n)) {
      setErr(parseError ?? t("อ่านค่าไม่ได้", "Can't read that value"));
      setText(show(current.current));
      return;
    }
    const v = integer ? Math.round(n) : n;
    current.current = v; setErr(null); setText(show(v)); onChange(v);
  };

  const bump = (dir: 1 | -1, big = false) => {
    if (disabled) return;
    const base = current.current ?? min ?? 0;
    let next = clean(base + dir * step * (big ? 10 : 1));
    if (min != null) next = Math.max(min, next);
    if (max != null) next = Math.min(max, next);
    if (integer) next = Math.round(next);
    current.current = next;
    setText(show(next));
    onChange(next);
  };
  const shift = useRef(false);
  useWheelStep(wrap, (dir) => bump(dir === -1 ? 1 : -1, shift.current), !disabled);   // หมุนขึ้น = เพิ่ม

  const btn = "flex w-7 shrink-0 items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-40 select-none";
  const box = (
    <div ref={wrap} className={`flex items-stretch overflow-hidden rounded-lg border ${err ? "border-red-400" : "border-slate-300"} bg-white focus-within:border-violet-400 ${disabled ? "opacity-60" : ""} ${parse ? "h-full w-full" : className}`}
      onPointerMove={(e) => { shift.current = e.shiftKey; }}>
      {!compact && <button type="button" tabIndex={-1} className={`${btn} border-r border-slate-200`} disabled={disabled}
        aria-label={t("ลด", "Decrease")} title={t("ลด (Shift = ×10) · หมุนลูกกลิ้งเมาส์ได้", "Decrease (Shift = ×10) · mouse wheel works too")} onClick={(e) => bump(-1, e.shiftKey)}>−</button>}
      <input
        type="text"
        inputMode={integer ? "numeric" : "decimal"}
        aria-label={ariaLabel}
        className={`min-w-0 flex-1 bg-transparent outline-none ${compact ? "px-2 text-left" : "px-1.5 text-center text-sm"}`}
        title={compact ? t("↑↓ หรือหมุนลูกกลิ้ง = ปรับทีละขั้น (Shift = ×10)", "↑↓ or mouse wheel = step (Shift = ×10)") : undefined}
        placeholder={placeholder}
        disabled={disabled}
        value={text}
        onFocus={() => { focused.current = true; }}
        onBlur={() => { commitText(); focused.current = false; if (!parse || PLAIN.test(text.trim()) || text.trim() === "") setText(show(current.current)); }}
        aria-invalid={err ? true : undefined}
        onKeyDown={(e) => {
          shift.current = e.shiftKey;
          if (parse && e.key === "Enter") { e.preventDefault(); commitText(); return; }
          if (parse && e.key === "Escape") { setText(show(current.current)); setErr(null); return; }
          if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); bump(e.key === "ArrowUp" ? 1 : -1, e.shiftKey); }
        }}
        onChange={(e) => {
          const raw = e.target.value.replace(",", ".");
          setText(raw);
          if (err) setErr(null);
          if (parse && raw.trim() !== "" && !PLAIN.test(raw.trim())) return;   // ข้อความ/หน่วย/สูตร → รอ Enter
          const n = raw.trim() === "" ? null : Number(raw);
          const v = n == null || !Number.isFinite(n) ? null : integer ? Math.floor(n) : n;
          current.current = v;
          onChange(v);
        }}
      />
      {unit && <span className="flex items-center pr-1 text-[11px] text-slate-400">{unit}</span>}
      {!compact && <button type="button" tabIndex={-1} className={`${btn} border-l border-slate-200`} disabled={disabled}
        aria-label={t("เพิ่ม", "Increase")} title={t("เพิ่ม (Shift = ×10) · หมุนลูกกลิ้งเมาส์ได้", "Increase (Shift = ×10) · mouse wheel works too")} onClick={(e) => bump(1, e.shiftKey)}>+</button>}
    </div>
  );
  if (!parse) return box;
  return (
    <div className={`relative flex ${className}`}>
      {box}
      {err && <div role="alert" className="absolute left-0 top-full z-30 mt-0.5 w-max max-w-[220px] rounded bg-red-600 px-1.5 py-0.5 text-[11px] leading-snug text-white shadow">{err}</div>}
    </div>
  );
}
