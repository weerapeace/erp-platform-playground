"use client";

/**
 * ตัวเลขวิ่งขึ้น (ของกลาง) — แอนิเมชันตัวเลขจากค่าเดิมไปค่าใหม่ ~0.8 วิ (ease-out)
 * --------------------------------------------------------------------------
 * เจ้าของขอ 2026-11-22 (แดชบอร์ดช่องทางขาย): "ขอเปลี่ยนดีไซน์เป็นปกติ … แต่อยากให้มี animation ด้วย"
 * ค้นทะเบียนแล้วไม่มีตัวทำงานนี้ (มี AnimatedIcon/ResultBurst สำหรับไอคอน/ผลลัพธ์ — คนละงาน)
 * ใช้: <CountUp value={12345} format={(n) => "฿" + Math.round(n).toLocaleString("th-TH")} />
 *   ค่าเปลี่ยน (เช่น รีเฟรช) = วิ่งจากค่าเดิมไปค่าใหม่ · ผู้ใช้ตั้ง "ลดการเคลื่อนไหว" ในเครื่อง = โชว์ค่าเลย ไม่วิ่ง
 *
 * มาตรฐานทั้งระบบ (เจ้าของเลือก 2026-12-05 สเปกช่องทางขาย ข้อ 2.7 + ข้อเสนอ 5) — ส่ง playKey:
 *   <CountUp value={n} playKey={filterKey} delay={i * 90} duration={1000} />
 *   - playKey เปลี่ยน (เปิดหน้า / เปลี่ยนตัวกรอง-เดือน) = นับจาก 0 ใหม่
 *   - value เปลี่ยนแต่ playKey เดิม (รีเฟรชเบื้องหลัง) = เปลี่ยนเงียบ ๆ ไม่วิ่งซ้ำ
 *   - delay = หน่วงก่อนเริ่ม (การ์ดเข้าทีละใบ) · โปรแกรมอ่านหน้าจออ่านค่าจริงเต็มเสมอ (aria-label) ไม่อ่านตัวเลขระหว่างวิ่ง
 *   ไม่ส่ง playKey = พฤติกรรมเดิม (วิ่งจากค่าเดิมทุกครั้งที่ค่าเปลี่ยน) — หน้าที่ใช้อยู่ไม่เปลี่ยน
 * ห้ามใช้กับช่องกรอก/ตัวเลขที่ต้องอ่านทันที (เช่น ราคาในฟอร์ม)
 */
import { useEffect, useRef, useState } from "react";

export function CountUp({ value, format = (n) => Math.round(n).toLocaleString("th-TH"), duration = 800, className, playKey, delay = 0 }: {
  value: number;
  format?: (n: number) => string;
  duration?: number;
  className?: string;
  /** เปลี่ยนค่านี้ = นับจาก 0 ใหม่ · ค่าเดิม = ค่าเปลี่ยนแบบเงียบ (ไม่ส่ง = วิ่งทุกครั้งที่ค่าเปลี่ยน) */
  playKey?: string | number;
  /** หน่วงก่อนเริ่มนับ (ms) */
  delay?: number;
}) {
  const [shown, setShown] = useState(0);
  const fromRef = useRef(0);
  const keyRef = useRef<string | number | undefined>(undefined);
  const target = Number.isFinite(value) ? value : 0;
  useEffect(() => {
    // ไม่นับ: เครื่องตั้งลดการเคลื่อนไหว · ธีมของแอปปิดตัวนับเลข/ผู้ใช้ปิดแอนิเมชัน (data-tm-count="off" — ธีมกลาง เฟส 4)
    const reduce = typeof window !== "undefined" && (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.tmCount === "off");
    const keyed = playKey !== undefined;
    const fresh = keyed && keyRef.current !== playKey;
    keyRef.current = playKey;
    if (reduce || duration <= 0 || (keyed && !fresh)) { fromRef.current = target; setShown(target); return; }
    const from = fresh ? 0 : fromRef.current;
    if (fresh) setShown(0);
    let raf = 0; let start = 0;
    const tick = (t: number) => {
      if (!start) start = t + delay;
      const p = Math.max(0, Math.min(1, (t - start) / duration));
      setShown(from + (target - from) * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick); else fromRef.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); fromRef.current = target; };
  }, [target, duration, playKey, delay]);
  return (
    <span className={className} data-tm-number="" style={{ fontVariantNumeric: "tabular-nums", display: "inline-block" }}>
      <span aria-hidden="true">{format(shown)}</span>
      <span className="sr-only">{format(target)}</span>
    </span>
  );
}
