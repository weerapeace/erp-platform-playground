"use client";

/**
 * FilterPanel (ของกลาง) — กล่อง "ค้นหาและตัวกรอง" ที่พับได้ด้วยไอคอนกรวยเล็ก ๆ (ไม่ใช่ปุ่มข้อความ)
 *   กาง = เห็นช่องค้นหา/ตัวกรองทั้งหมด (children) · พับ = เหลือบรรทัดสรุปว่ากำลังกรองอะไรอยู่ (summary)
 *   กรองอยู่ (active > 0) แต่พับไว้ = จุดสีบนไอคอนกรวย กันลืมว่ามีตัวกรองค้าง
 *   rememberKey = จำว่าพับ/กางไว้ ต่อเครื่อง (localStorage · เจ้าของเลือก 2026-12-08 ข้อ 4)
 * ใช้เมื่อ: หัวรายการที่ตัวกรองหลายแถวกินที่ อยากให้พับเก็บได้ เช่น หน้าคลังสินค้า (ประวัติเคลื่อนไหว / ยอดคงเหลือ)
 * ห้ามใช้: ตัวกรองแถวเดียวสั้น ๆ (วางตรง ๆ ได้เลย) · แถบค้นหาในตารางกลาง (DataTable มีของมันเอง)
 * ลงทะเบียน lib/shared-parts-registry (key: filter-panel)
 */
import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";

const LS = (k: string) => `erp.filterPanel.${k}`;

export function FilterPanel({ title = "ค้นหาและตัวกรอง", summary, active = 0, rememberKey, defaultOpen = true, className = "", children }: {
  title?: ReactNode;
  /** บรรทัดสรุปตัวกรองที่ใช้อยู่ (โชว์ใต้หัวข้อเสมอ · ตอนพับคือสิ่งเดียวที่เห็น) */
  summary?: ReactNode;
  /** จำนวนตัวกรองที่ใช้อยู่ — > 0 แล้วพับ = จุดบนไอคอนกรวย */
  active?: number;
  /** จำสถานะพับ/กางต่อเครื่อง (ไม่ใส่ = ไม่จำ) */
  rememberKey?: string;
  defaultOpen?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  useEffect(() => {
    if (!rememberKey) return;
    try { const v = localStorage.getItem(LS(rememberKey)); if (v === "0" || v === "1") setOpen(v === "1"); } catch { /* ปิด storage = ใช้ค่าเริ่ม */ }
  }, [rememberKey]);
  const toggle = () => setOpen((o) => {
    const next = !o;
    if (rememberKey) { try { localStorage.setItem(LS(rememberKey), next ? "1" : "0"); } catch { /* ข้าม */ } }
    return next;
  });
  const label = open ? "พับตัวกรอง" : "ขยายตัวกรอง";

  return (
    <section className={`rounded-xl border border-slate-200 bg-white p-3 md:p-4 ${className}`}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-800">{title}</h2>
          {summary != null && <div className="mt-0.5 truncate text-xs text-slate-500" title={typeof summary === "string" ? summary : undefined}>{summary}</div>}
        </div>
        <button type="button" onClick={toggle} aria-expanded={open} aria-label={label} title={label}
          className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border text-[18px] transition-colors ${open ? "border-slate-300 bg-slate-100 text-slate-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
          <Icon value="i:filter" />
          {!open && active > 0 && <span aria-hidden className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-blue-600" />}
        </button>
      </div>
      {open && <div className="mt-3 flex flex-col gap-2">{children}</div>}
    </section>
  );
}
