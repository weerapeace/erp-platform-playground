"use client";
/**
 * ⭐ ของกลาง: ข้อความยาว ย่อไว้ + ปุ่ม "อ่านเพิ่ม / ย่อ" (สเปก 7.2 · เจ้าของเลือก 2026-12-05)
 *   ใช้เมื่อ: คำอธิบายใต้หัวหน้า / โน้ตยาว ที่ไม่อยากให้ดันเนื้อหาลงไปมาก แต่ห้ามตัดทิ้งด้วย "…" จนอ่านไม่ได้
 *   ค่าเริ่ม: จอคอม = โชว์เต็ม (ตัดบรรทัดให้เอง) · มือถือ = ย่อ 2 บรรทัด + "อ่านเพิ่ม" (desktopToo = ย่อทั้งสองจอ)
 *   ปุ่มขึ้นเฉพาะตอนข้อความยาวเกินจริง (วัดจากจอ) · กดแล้วจำไม่ได้ (เปิดหน้าใหม่ = ย่อเหมือนเดิม)
 *   ห้ามใช้: ข้อความที่ต้องเห็นครบเสมอ (คำเตือน/ราคา) · ตาราง (ใช้ช่องตารางของ MiniTable)
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

const CLAMP: Record<number, string> = { 1: "line-clamp-1", 2: "line-clamp-2", 3: "line-clamp-3", 4: "line-clamp-4" };

export function ExpandableText({ children, lines = 2, desktopToo = false, className = "", moreLabel = "อ่านเพิ่ม", lessLabel = "ย่อ" }: {
  children: ReactNode;
  /** จำนวนบรรทัดตอนย่อ (1-4) */
  lines?: 1 | 2 | 3 | 4;
  /** ย่อบนจอคอมด้วย (ค่าเริ่ม = ย่อเฉพาะมือถือ) */
  desktopToo?: boolean;
  className?: string;
  moreLabel?: string;
  lessLabel?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [over, setOver] = useState(false);
  const clamp = `${CLAMP[lines]} ${desktopToo ? "" : "md:line-clamp-none"}`;

  // วัดว่าข้อความยาวเกินที่ย่อไว้จริงไหม (ตอนย่ออยู่) — จอเปลี่ยนขนาดวัดใหม่
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || open) return;
    const measure = () => setOver(el.scrollHeight > el.clientHeight + 1);
    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [open, children, lines, desktopToo]);

  return (
    <div className={className}>
      <div ref={ref} className={`whitespace-pre-line break-words ${open ? "" : clamp}`}>{children}</div>
      {(over || open) && (
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
          className={`mt-0.5 text-[12px] font-medium text-sky-700 hover:underline ${desktopToo ? "" : "md:hidden"}`}>
          {open ? lessLabel : moreLabel}
        </button>
      )}
    </div>
  );
}
