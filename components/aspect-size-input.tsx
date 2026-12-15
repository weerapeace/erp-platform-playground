"use client";

/**
 * 📐 AspectSizeInput — ช่อง "กว้าง × สูง" + กุญแจล็อกสัดส่วน (ของกลาง · 2026-12-15 ป๊อป Artwork คลังไฟล์)
 *
 *   <AspectSizeInput w={s.w} h={s.h} onChange={({ w, h }) => …} ratioHint={img.width / img.height} />
 *   - ประกอบจาก StepInput (ปุ่ม −/+ · ลูกกลิ้งเมาส์ · ↑↓) สองช่อง + ปุ่มกุญแจตรงกลาง
 *   - ล็อก = แก้ช่องหนึ่ง อีกช่องเปลี่ยนตามสัดส่วนที่จำไว้ตอนล็อก · ปลดล็อก = แก้แยกกันได้
 *   - สัดส่วน: จากค่ากว้าง/สูงตอนล็อก → ถ้ายังว่าง ใช้ ratioHint (เช่น ขนาดพิกเซลของรูป) → ไม่มีเลย = ไม่ปรับตาม
 *   - ค่าเริ่มของกุญแจ: defaultLocked (ไม่ส่ง = ล็อก) · คุมเองได้ด้วย locked + onLockedChange
 *   - หน่วยเป็นของผู้เรียก (ส่ง step ให้เหมาะ เช่น นิ้ว 0.1) · ปัดทศนิยมตาม decimals (ค่าเริ่ม 2)
 * ใช้เมื่อ: ขนาดงาน/ขนาดพิมพ์/ขนาดป้าย ที่อยากย่อขยายตามสัดส่วน · ห้ามใช้เมื่อ: ช่องตัวเลขเดี่ยว → StepInput
 * มือถือ: ส่ง inputClassName="h-11 sm:h-9" ให้ปุ่มกดง่าย (44px)
 * เอกสาร: docs/aspect-size-input.md
 */
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { StepInput } from "@/components/step-input";

export type AspectSize = { w: number | null; h: number | null };

const roundTo = (n: number, d: number) => { const p = 10 ** d; return Math.round(n * p) / p; };
const pos = (n: number | null | undefined): n is number => n != null && Number.isFinite(n) && n > 0;

/** สัดส่วน w/h จากค่าปัจจุบัน → ratioHint → null */
export function aspectRatioOf(w: number | null, h: number | null, hint?: number | null): number | null {
  if (pos(w) && pos(h)) return w / h;
  return pos(hint) ? hint : null;
}

/** ค่าใหม่เมื่อแก้ช่องหนึ่งตอนล็อก (ไม่มีสัดส่วน = แก้ช่องเดียว) */
export function applyAspect(side: "w" | "h", v: number | null, ratio: number | null, decimals = 2): AspectSize & { changed: "w" | "h" } {
  if (side === "w") return { w: v, h: pos(v) && ratio ? roundTo(v / ratio, decimals) : null, changed: "w" };
  return { h: v, w: pos(v) && ratio ? roundTo(v * ratio, decimals) : null, changed: "h" };
}

export function AspectSizeInput({
  w, h, onChange, ratioHint, step = 1, min = 0, decimals = 2, defaultLocked = true, locked: lockedProp, onLockedChange,
  disabled, unit, inputClassName = "h-9 w-24", className = "",
}: {
  w: number | null;
  h: number | null;
  onChange: (v: AspectSize) => void;
  /** สัดส่วน w/h สำรองตอนยังไม่มีค่าครบ (เช่น naturalWidth / naturalHeight ของรูป) */
  ratioHint?: number | null;
  step?: number;
  min?: number;
  decimals?: number;
  defaultLocked?: boolean;
  locked?: boolean;
  onLockedChange?: (v: boolean) => void;
  disabled?: boolean;
  unit?: string;
  /** ขนาดของแต่ละช่อง (StepInput) */
  inputClassName?: string;
  className?: string;
}) {
  const t = useT();
  const [lockedSelf, setLockedSelf] = useState(defaultLocked);
  const locked = lockedProp ?? lockedSelf;
  // สัดส่วนที่ล็อกไว้ — จำตอนกดล็อก / ตอนมีค่าครบครั้งแรก (แก้ทีละช่องจะไม่ทำให้สัดส่วนเพี้ยนสะสม)
  const ratioRef = useRef<number | null>(aspectRatioOf(w, h, ratioHint));
  useEffect(() => { if (ratioRef.current == null) ratioRef.current = aspectRatioOf(w, h, ratioHint); }, [w, h, ratioHint]);

  const setLocked = (v: boolean) => {
    if (v) ratioRef.current = aspectRatioOf(w, h, ratioHint);
    if (lockedProp == null) setLockedSelf(v);
    onLockedChange?.(v);
  };
  const edit = (side: "w" | "h", v: number | null) => {
    if (!locked) { onChange(side === "w" ? { w: v, h } : { w, h: v }); return; }
    const r = ratioRef.current ?? aspectRatioOf(w, h, ratioHint);
    if (!r) { onChange(side === "w" ? { w: v, h } : { w, h: v }); return; }
    const n = applyAspect(side, v, r, decimals);
    // ลบค่าจนว่าง → ไม่ล้างอีกช่องทิ้ง
    onChange(v == null ? (side === "w" ? { w: null, h } : { w, h: null }) : { w: n.w, h: n.h });
  };

  return (
    <div className={`flex items-center gap-1.5 ${className}`}>
      <StepInput value={w} onChange={(v) => edit("w", v)} step={step} min={min} unit={unit} disabled={disabled}
        ariaLabel={t("ความกว้าง", "Width")} placeholder={t("กว้าง", "W")} className={inputClassName} />
      <button type="button" onClick={() => setLocked(!locked)} disabled={disabled} aria-pressed={locked}
        aria-label={locked ? t("ปลดล็อกสัดส่วน", "Unlock aspect ratio") : t("ล็อกสัดส่วน", "Lock aspect ratio")}
        title={locked ? t("ล็อกสัดส่วนอยู่ — แก้ช่องหนึ่ง อีกช่องเปลี่ยนตาม (กดเพื่อปลด)", "Aspect locked — editing one side updates the other (click to unlock)")
          : t("แก้กว้าง/สูงแยกกัน (กดเพื่อล็อกสัดส่วน)", "Width/height edited separately (click to lock ratio)")}
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition disabled:opacity-40 ${locked ? "bg-indigo-50 text-indigo-700" : "bg-slate-100 text-slate-500 hover:bg-slate-200"}`}>
        <Icon name={locked ? "lock" : "lock-open"} size={16} />
      </button>
      <StepInput value={h} onChange={(v) => edit("h", v)} step={step} min={min} unit={unit} disabled={disabled}
        ariaLabel={t("ความสูง", "Height")} placeholder={t("สูง", "H")} className={inputClassName} />
    </div>
  );
}
