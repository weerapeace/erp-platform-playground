"use client";

/**
 * Popover — ของกลาง: เมนู/แผงเล็กที่ "ลอยออกมา" (render ผ่าน portal ที่ body)
 *
 * แก้ปัญหา: แผง dropdown เล็ก ๆ ถูก container ที่มี overflow (เช่น panel ที่ scroll) บัง/ตัดขอบ
 * วิธีใช้:
 *   <Popover align="left" panelClassName="w-64 p-2"
 *     trigger={(toggle) => <button onClick={toggle}>เปิด</button>}>
 *     {(close) => <div>…เนื้อหาแผง… <button onClick={close}>ปิด</button></div>}
 *   </Popover>
 *
 * แบบไม่มีปุ่มครอบ (เปิดจากเมนูคลิกขวา / จากกล่องบนกระดาน): ส่ง at + onClose — เปิดทันที ปิดแล้วเรียก onClose
 *   {at && <Popover at={() => rect} width={300} onClose={() => setAt(null)}>{(close) => …}</Popover>}
 *
 * - คำนวณตำแหน่งจากปุ่ม (anchor) แล้ววางแบบ fixed → ไม่โดน overflow ตัด
 * - พลิกขึ้นบนอัตโนมัติถ้าพื้นที่ด้านล่างไม่พอ + จำกัดความสูงให้พอดีจอ
 * - ปิดเมื่อคลิกนอกพื้นที่ / กด Escape / เลื่อนหรือย่อขยายจอ (รีตำแหน่ง)
 * - Escape ปิดแค่เมนูนี้ — ดักก่อนป๊อปข้างหลัง (capture ที่ window + หยุดต่อ) ไม่งั้นกด Esc ครั้งเดียวป๊อปใบงานทั้งใบปิดตาม (เจอ 2026-11-10)
 */

import { useState, useRef, useEffect, useLayoutEffect, useCallback, type ReactNode, type CSSProperties } from "react";
import { createPortal } from "react-dom";

export function Popover({ trigger, children, panelClassName = "", align = "left", zIndex = 80, at, width = 280, onClose }: {
  /** กรอบ/จุดบนจอที่จะเกาะ (แทนปุ่ม) */
  at?: () => { left: number; right: number; top: number; bottom: number };
  /** ความกว้างแผง (px) ไว้กันล้นขอบขวา */
  width?: number;
  onClose?: () => void;
  trigger?: (toggle: () => void, open: boolean) => ReactNode;
  children: (close: () => void) => ReactNode;
  panelClassName?: string;
  align?: "left" | "right";
  /** ชั้นซ้อน (เปิดในป๊อปที่ตั้ง zIndex สูง เช่น ตัวแต่งรูปกลาง → ส่งค่าที่สูงกว่า) · ค่าเริ่ม 80 */
  zIndex?: number;
}) {
  const [open, setOpen] = useState(!!at);
  const atRef = useRef(at); atRef.current = at;
  const onCloseRef = useRef(onClose); onCloseRef.current = onClose;
  const anchorRef = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>({ position: "fixed", visibility: "hidden" });

  const place = useCallback(() => {
    const r = atRef.current?.() ?? anchorRef.current?.getBoundingClientRect();
    if (!r) return;
    const spaceBelow = window.innerHeight - r.bottom;
    const above = spaceBelow < 240 && r.top > spaceBelow;
    const s: CSSProperties = { position: "fixed", zIndex };
    if (align === "right") s.right = Math.max(8, window.innerWidth - r.right);
    else s.left = Math.min(Math.max(8, r.left), Math.max(8, window.innerWidth - width - 8));
    if (above) { s.bottom = window.innerHeight - r.top + 4; s.maxHeight = r.top - 12; }
    else { s.top = r.bottom + 4; s.maxHeight = spaceBelow - 12; }
    setStyle(s);
  }, [align, zIndex, width]);

  useLayoutEffect(() => { if (open) place(); }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const onMove = () => place();
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault(); e.stopPropagation();   // ป๊อป (ERPModal) ฟังที่ document — ไม่ให้ถึง
      setOpen(false); onCloseRef.current?.();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open, place]);

  const toggle = useCallback(() => setOpen((o) => !o), []);
  const close  = useCallback(() => { setOpen(false); onCloseRef.current?.(); }, []);

  return (
    <div ref={anchorRef} className="inline-block">
      {trigger?.(toggle, open)}
      {open && typeof document !== "undefined" && createPortal(
        <>
          <div className="fixed inset-0 z-[79]" onClick={close} />
          <div style={style} data-tm-menu="" className={`bg-white border border-slate-200 rounded-lg shadow-xl overflow-y-auto ${panelClassName}`}>
            {children(close)}
          </div>
        </>,
        document.body,
      )}
    </div>
  );
}
