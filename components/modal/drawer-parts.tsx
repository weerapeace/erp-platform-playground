"use client";

// 🧩 ชิ้นสำเร็จรูปในลิ้นชัก (ของกลาง · อยู่ในชุด "modal" ของทะเบียน) — สเปกช่องทางขาย หัวข้อ 0 · เจ้าของเลือกข้อ 2 (2026-12-05)
//   DrawerSection = การ์ดมุมโค้ง แบ่งเนื้อหาเป็นก้อน ห่างกัน 12px (ชื่อหัวข้อเล็ก + ปุ่มขวา)
//   DrawerRow     = แถว "ป้ายชื่อ ··· ตัวเลข" ตัวเลขชิดขวา ความกว้างหลักเท่ากัน (tabular) ไม่ชนขอบ
//   ตารางเล็กในลิ้นชัก → ใช้ MiniTable (components/mini-table) กำหนด width ทุกคอลัมน์ ห้ามเขียน <table> เอง
//     เลขออเดอร์ยาว: width ≥ "10.5rem" + font-mono · ช่องทาง: PlatformIcon กว้างคงที่ · ลิ้นชักแคบ = MiniTable เลื่อนแนวนอนเอง
// ใช้:
//   <Drawer ...>
//     <DrawerSection title="สรุป"><DrawerRow label="ยอดขาย" value={baht(935)} /></DrawerSection>
//   </Drawer>

import type { ReactNode } from "react";

export function DrawerSection({ title, right, children, className = "", tone = "plain" }: {
  title?: ReactNode;
  /** ปุ่ม/ป้ายด้านขวาของหัวการ์ด */
  right?: ReactNode;
  children?: ReactNode;
  className?: string;
  /** plain = ขาว · muted = เทาอ่อน (ข้อมูลรอง) · warn = เหลือง (มีเรื่องต้องดู) */
  tone?: "plain" | "muted" | "warn";
}) {
  const bg = tone === "muted" ? "bg-slate-50 border-slate-200" : tone === "warn" ? "bg-amber-50 border-amber-200" : "bg-white border-slate-200";
  return (
    <section className={`mb-3 rounded-xl border px-4 py-3 last:mb-0 ${bg} ${className}`}>
      {(title || right) && (
        <div className="mb-2 flex items-center gap-2">
          {title && <h3 className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-500">{title}</h3>}
          {right && <div className="flex shrink-0 items-center gap-1.5">{right}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function DrawerRow({ label, value, hint, strong, tone }: {
  label: ReactNode;
  value: ReactNode;
  /** ข้อความเล็กใต้ป้ายชื่อ */
  hint?: ReactNode;
  /** ตัวหนา (เช่น แถวรวม) */
  strong?: boolean;
  /** สีตัวเลข: bad = แดง (หัก/ขาดทุน) · good = เขียว (กำไร) */
  tone?: "bad" | "good";
}) {
  const color = tone === "bad" ? "text-rose-600" : tone === "good" ? "text-emerald-700" : "text-slate-800";
  return (
    <div className={`flex items-baseline justify-between gap-3 py-1 text-sm ${strong ? "border-t border-slate-100 pt-2 font-semibold" : ""}`}>
      <div className="min-w-0 text-slate-600">
        <div className="truncate">{label}</div>
        {hint && <div className="text-[11px] text-slate-400">{hint}</div>}
      </div>
      <div className={`shrink-0 text-right tabular-nums ${color}`}>{value}</div>
    </div>
  );
}
