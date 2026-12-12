"use client";

import { useCallback, useEffect, useRef } from "react";

export type CtrlWheelOpts = {
  /** ห่างกันอย่างน้อยกี่ ms ต่อ 1 ขั้น (ค่าเริ่ม 140) */
  gapMs?: number;
  /** สะสม deltaY ให้ถึงเท่านี้ก่อนนับ 1 ขั้น (ทัชแพดส่งทีละนิด · ค่าเริ่ม 0 = ทุกครั้ง) */
  minDelta?: number;
  /** หลังขยับ 1 ขั้น ล็อกจนกว่าลูกกลิ้ง/การบีบนิ้วจะหยุดนิ่งเท่านี้ ms (กันกระโดดหลายขั้นในการบีบครั้งเดียว · 0 = ไม่ล็อก) */
  idleMs?: number;
  /** ล็อกนานสุดเท่านี้ ms แม้ยังหมุนอยู่ (หมุนยาวต่อเนื่อง = ขยับต่อได้ทีละขั้นช้า ๆ) */
  maxLockMs?: number;
};

/**
 * ตัวจับ Ctrl (⌘) + ลูกกลิ้ง (ของกลาง) — ใช้เมื่อหน้าเก็บ "จำนวนต่อแถว/ขนาด/ระดับซูม" เองที่อื่น (เช่น ธีมบอร์ดงาน /tasks · ปฏิทินกลาง)
 *   const wheelRef = useCtrlWheel((dir, e) => …);   // dir 1 = หมุนลง (ย่อ = เห็นมากขึ้น) · -1 = หมุนขึ้น (ขยาย) · e = เหตุการณ์ (ดูว่าเมาส์ชี้อะไร)
 *   <div ref={wheelRef}>…</div>
 * ฟังที่กล่องเอง passive:false กันเบราว์เซอร์ซูมทั้งหน้า (นอกกล่องซูมหน้าเว็บได้ตามปกติ) · ทัชแพดบีบนิ้วส่งถี่ → ขั้นละครั้งทุก 140ms
 * ระดับที่ต่างกันมาก (เช่น ปฏิทิน สัปดาห์↔ปี) ใส่ opts { minDelta, idleMs } ให้บีบนิ้ว 1 ครั้ง = 1 ขั้น
 * ถ้าหน้าใช้ useGalleryColumns อยู่แล้ว ใช้ wheelRef ของตัวนั้น ไม่ต้องเรียกตัวนี้ซ้ำ
 */
export function useCtrlWheel(onStep: (dir: 1 | -1, e: WheelEvent) => void, enabled = true, opts?: CtrlWheelOpts) {
  const stepRef = useRef(onStep);
  stepRef.current = onStep;
  const gapMs = opts?.gapMs ?? 140, minDelta = opts?.minDelta ?? 0, idleMs = opts?.idleMs ?? 0, maxLockMs = opts?.maxLockMs ?? 700;
  const detach = useRef<(() => void) | null>(null);
  useEffect(() => () => detach.current?.(), []);
  return useCallback((el: HTMLElement | null) => {
    detach.current?.();
    detach.current = null;
    if (!el || !enabled) return;
    let last = 0, acc = 0, lastEvt = 0, locked = false;
    const onWheel = (e: WheelEvent) => {
      // กริดซ้อนกัน (เช่น กริดของกลางอยู่ในพื้นที่การ์ดของหน้า) → ตัวในสุดรับไปแล้ว ตัวนอกไม่ซูมซ้ำ
      if (e.defaultPrevented || !(e.ctrlKey || e.metaKey) || !e.deltaY) return;
      e.preventDefault();
      const now = Date.now();
      // ล็อกหลังขยับ: ปลดเมื่อนิ่งครบ idleMs หรือเกิน maxLockMs
      if (locked && (now - lastEvt >= idleMs || now - last >= maxLockMs)) locked = false;
      lastEvt = now;
      if (locked) return;
      if (minDelta > 0) {
        if (acc && Math.sign(acc) !== Math.sign(e.deltaY)) acc = 0;   // กลับทิศ = เริ่มนับใหม่
        acc += e.deltaY;
        if (Math.abs(acc) < minDelta) return;
      }
      if (now - last < gapMs) return;
      last = now;
      const dir: 1 | -1 = (minDelta > 0 ? acc : e.deltaY) > 0 ? 1 : -1;
      acc = 0;
      if (idleMs > 0) locked = true;
      stepRef.current(dir, e);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    detach.current = () => el.removeEventListener("wheel", onWheel);
  }, [enabled, gapMs, minDelta, idleMs, maxLockMs]);
}
