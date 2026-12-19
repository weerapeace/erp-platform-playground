"use client";

/**
 * ของกลาง — แถบเลื่อน + ช่องพิมพ์ตัวเลข (ลากหรือพิมพ์ก็ได้)
 *
 *   <RangeInput value={v} min={0} max={160} step={4} hardMax={999} unit="px" onChange={(v) => set({ gap: v })} />
 *
 * - พิมพ์ได้เกินปลายแถบถึง hardMin / hardMax (ไม่ใส่ = เท่าปลายแถบ) → ค่าเกิน แถบค้างที่ปลาย ตัวเลขยังถูก
 * - Enter / คลิกออก = ใช้ค่า · Esc = ยกเลิก · ↑↓ = ทีละ step (Shift = ×10) · พิมพ์ไม่ใช่ตัวเลข = กลับค่าเดิม
 * - ⚠️ ตั้ง hardMax เกินเพดานเดิม ต้องขยายตัวทำความสะอาดค่าด้วย (ERP normalize + เว็บร้าน clamp — memory theme_range_clamp_two_repos)
 * - คลิกช่องตัวเลขแล้วหมุนลูกกลิ้ง = เพิ่ม/ลดทีละ step (Shift = ×10) · หน้าไม่เลื่อนตาม · ไม่ได้คลิกช่อง = ลูกกลิ้งเลื่อนหน้าตามปกติ
 *   onChange ได้ meta.wheel = true (ผู้เรียกเอาไปรวมเป็นย้อน 1 ขั้นได้)
 * - defaultValue = ดับเบิลคลิกแถบ (มือถือแตะสองครั้ง) กลับค่านี้ · onChange ได้ meta.reset = true (ไม่ใส่ = ปิด เหมือนเดิม)
 * - track = พื้นแถบเป็นสี (CSS background เช่น linear-gradient สีรุ้ง) — ใช้กับแถบที่ควรเห็นสีจริง (เฉดสี/ความสด/อุ่น-เย็น)
 * - label = แบบซ้อน: ป้ายชื่อซ้าย + ช่องตัวเลขขวาอยู่บรรทัดบน · แถบเต็มความกว้างอยู่ล่าง
 *   (ใช้ในที่แคบ เช่น แถบคู่ 2 คอลัมน์ในตัวแก้ผืนผ้าใบ — แบบแถวเดียวแถบจะสั้นจนลากยาก)
 * - onCommit = "ปล่อยแถบแล้วค่อยบันทึก" (เจ้าของขอ 2026-12-19: ลากทีเดียวต้องได้แจ้งผล/ย้อนกลับ 1 ครั้ง ไม่ใช่ทุกขั้น)
 *   ใส่แล้ว: onChange = ดูตัวอย่างสดระหว่างลาก (ห้ามบันทึกใน onChange) · onCommit = ตอนปล่อยเมาส์/นิ้ว/ปุ่มลูกศร
 *   พิมพ์ตัวเลข · หมุนลูกกลิ้ง · ดับเบิลคลิกกลับค่า = เรียกทั้ง onChange และ onCommit · ไม่ใส่ = เหมือนเดิมทุกอย่าง
 */
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { tr } from "@/lib/lang";

export type RangeChangeMeta = { reset?: boolean; wheel?: boolean };

/**
 * ของกลาง — ช่องตัวเลขที่ "คลิกแล้วหมุนลูกกลิ้ง" เพิ่ม/ลดได้ (Shift = ×10) · หน้าไม่เลื่อนตาม
 *   ใช้กับช่องตัวเลขที่เขียนเองนอก RangeInput (เช่น ช่อง X Y กว้าง สูง ในตัวออกแบบการ์ด)
 *   const ref = useRef<HTMLInputElement>(null); useWheelNumber(ref, { value, step, onChange: (v) => … })
 *   ต้องโฟกัสช่องก่อน (กันหมุนผ่านแล้วค่าเปลี่ยนโดยไม่ตั้งใจ) · onChange ได้ค่าที่ปัดทศนิยมแล้ว (ยังไม่ clamp)
 */
export function useWheelNumber(
  ref: RefObject<HTMLInputElement | null>,
  opts: { value: number; step: number; onChange: (value: number) => void; disabled?: boolean },
) {
  const live = useRef(opts);
  live.current = opts;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const c = live.current;
      if (c.disabled || document.activeElement !== el || !e.deltaY) return;
      e.preventDefault();
      const d = (e.deltaY < 0 ? 1 : -1) * c.step * (e.shiftKey ? 10 : 1);
      c.onChange(Number((c.value + d).toFixed(4)));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [ref]);
}

export function RangeInput({
  value,
  onChange,
  min,
  max,
  step = 1,
  hardMin,
  hardMax,
  unit,
  className = "w-full",
  disabled,
  ariaLabel,
  onMouseEnter,
  label,
  defaultValue,
  track,
  onCommit,
}: {
  value: number;
  onChange: (value: number, meta?: RangeChangeMeta) => void;
  min: number;
  max: number;
  step?: number;
  /** พิมพ์ได้ต่ำสุด/สูงสุด (เกินปลายแถบได้) */
  hardMin?: number;
  hardMax?: number;
  unit?: string;
  className?: string;
  disabled?: boolean;
  ariaLabel?: string;
  onMouseEnter?: () => void;
  /** ใส่ = แบบซ้อน (ป้ายชื่อ + ช่องตัวเลขบรรทัดบน · แถบเต็มกว้างด้านล่าง) */
  label?: ReactNode;
  /** ดับเบิลคลิกแถบ / แตะสองครั้ง = กลับค่านี้ (ไม่ใส่ = ปิด) */
  defaultValue?: number;
  /** พื้นแถบเป็นสี (CSS background) */
  track?: string;
  /** ปล่อยแถบแล้ว (เมาส์/นิ้ว/ปุ่มลูกศร) = ค่าสุดท้าย → บันทึกตรงนี้ · ใส่แล้ว onChange ใช้แค่ดูตัวอย่างสด */
  onCommit?: (value: number, meta?: RangeChangeMeta) => void;
}) {
  const lo = hardMin ?? min;
  const hi = hardMax ?? max;
  const [draft, setDraft] = useState<string | null>(null);
  const clamp = (n: number) => Math.min(hi, Math.max(lo, n));
  const boxRef = useRef<HTMLInputElement>(null);
  /** ค่าที่ "จบแล้ว" (พิมพ์ · ลูกกลิ้ง · กลับค่า) — ดูตัวอย่าง + บันทึกทันที */
  const done = (n: number, meta?: RangeChangeMeta) => { onChange(n, meta); onCommit?.(n, meta); };
  const commitSlider = onCommit ? (e: { currentTarget: HTMLInputElement }) => onCommit(Number(e.currentTarget.value)) : undefined;
  // หมุนลูกกลิ้งในช่องตัวเลข (ต้องคลิกช่องก่อน)
  useWheelNumber(boxRef, { value, step, disabled, onChange: (v) => { setDraft(null); done(clamp(v), { wheel: true }); } });
  const lastTap = useRef(0);
  const reset = () => {
    if (defaultValue == null || disabled) return;
    setDraft(null);
    done(clamp(defaultValue), { reset: true });
  };
  const commit = () => {
    if (draft == null) return;
    const n = Number(draft.trim().replace(",", "."));
    setDraft(null);
    if (draft.trim() === "" || !Number.isFinite(n)) return;
    done(clamp(n));
  };
  const slider = (
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={Math.min(max, Math.max(min, value))}
      disabled={disabled}
      aria-label={ariaLabel}
      onChange={(e) => onChange(Number(e.target.value))}
      onPointerUp={commitSlider}
      onKeyUp={commitSlider ? (e) => { if (/^(Arrow|Page|Home|End)/.test(e.key)) commitSlider(e); } : undefined}
      onDoubleClick={defaultValue != null ? reset : undefined}
      onTouchEnd={defaultValue != null ? () => { const n = Date.now(); if (n - lastTap.current < 320) reset(); lastTap.current = n; } : undefined}
      title={defaultValue != null ? tr(`ดับเบิลคลิก = กลับค่าเริ่มต้น (${defaultValue})`, `Double-click to reset (${defaultValue})`) : undefined}
      style={track ? { background: track } : undefined}
      className={`${track ? "ri-track " : "accent-blue-600 "}${label != null ? "block w-full" : "flex-1 min-w-0"}`}
    />
  );
  const box = (
    <input
      ref={boxRef}
      type="text"
      inputMode="decimal"
      value={draft ?? String(value)}
      disabled={disabled}
      aria-label={ariaLabel ? `${ariaLabel} (${tr("พิมพ์ตัวเลข", "type a number")})` : tr("พิมพ์ตัวเลข", "Type a number")}
      title={tr(`พิมพ์ตัวเลขได้ ${lo}–${hi}${unit ?? ""} · Enter = ใช้ค่า · ↑↓ หรือคลิกแล้วหมุนลูกกลิ้ง ทีละ ${step} (Shift ×10)`, `Type ${lo}–${hi}${unit ?? ""} · Enter to apply · ↑↓ or click then scroll the wheel, ${step} per step (Shift ×10)`)}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commit();
          e.currentTarget.blur();
        } else if (e.key === "Escape") {
          setDraft(null);
          e.currentTarget.blur();
        } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault();
          const d = (e.key === "ArrowUp" ? 1 : -1) * step * (e.shiftKey ? 10 : 1);
          setDraft(null);
          done(clamp(Number((value + d).toFixed(4))));
        }
      }}
      className="w-14 shrink-0 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-xs text-right tabular-nums text-slate-700 focus:outline-none focus:border-blue-400 disabled:opacity-50"
    />
  );
  const unitEl = unit && <span className="shrink-0 text-[11px] text-slate-400">{unit}</span>;
  if (label != null)
    return (
      <div className={className} onMouseEnter={onMouseEnter}>
        <div className="flex items-center justify-between gap-2">
          {label}
          <span className="flex shrink-0 items-center gap-1">
            {box}
            {unitEl}
          </span>
        </div>
        {slider}
      </div>
    );
  return (
    <div className={`flex items-center gap-2 ${className}`} onMouseEnter={onMouseEnter}>
      {slider}
      {box}
      {unitEl}
    </div>
  );
}
