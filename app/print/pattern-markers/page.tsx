"use client";

/**
 * 🎯 หน้าพิมพ์แผ่น marker สำหรับวัดแพตเทิร์นกระดาษจากรูป (สเปก BOM §5 · เจ้าของเลือก 2026-12-07 ข้อเสนอ 1)
 *   แผ่น A4 (1 หน้า/แผ่น) · แผ่น A3 · การ์ด 10×10 ซม. (4 ใบ/หน้า A4) — วาดเป็น SVG หน่วย มม. = พิมพ์ 100% ได้ขนาดจริง
 *   ไม่มีข้อมูลธุรกิจ (ไม่ดึง API) · เปิดจากกล่อง "ตรวจ marker อัตโนมัติ" ในป๊อปลอกเส้นจากรูป
 *   ⚠️ ต้องสั่งพิมพ์ "ขนาดจริง / 100%" (ไม่ย่อให้พอดีหน้า) แล้ววัดไม้บรรทัด 10 ซม. บนแผ่นให้ตรงก่อนใช้
 * สูตรแผ่น: lib/pattern-markers (refSheetSvg) · คู่มือ docs/pattern-to-bom.md
 */
import { useState } from "react";
import { REF_LABEL, SHEET_COUNT, refSheetSvg, type RefKind } from "@/lib/pattern-markers";

export default function PrintPatternMarkersPage() {
  const [kind, setKind] = useState<RefKind>("a4");
  const [count, setCount] = useState(2);
  const max = SHEET_COUNT[kind], pages: number[] = [];
  if (kind === "card") for (let i = 0; i < Math.min(count, max); i += 4) pages.push(i);
  else for (let i = 0; i < Math.min(count, max); i++) pages.push(i);
  const paper = kind === "a3" ? "A3" : "A4";
  return (
    <div className="min-h-screen bg-slate-100 print:bg-white">
      <style>{`@page { size: ${paper}; margin: 0 } @media print { .no-print { display: none !important } .sheet { margin: 0 !important; box-shadow: none !important; break-after: page } }`}</style>
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-4 py-2 text-sm">
        <b className="font-medium">พิมพ์แผ่น marker</b>
        <div className="inline-flex rounded-lg border border-slate-200 p-0.5" role="group" aria-label="ชนิดแผ่น">
          {(["a4", "a3", "card"] as RefKind[]).map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => { setKind(k); setCount(k === "card" ? 8 : 2); }} className={`h-8 rounded-md px-3 ${kind === k ? "bg-slate-800 text-white" : "text-slate-600 hover:bg-slate-50"}`}>{REF_LABEL[k]}</button>
          ))}
        </div>
        <label className="inline-flex items-center gap-1">จำนวน{kind === "card" ? "ใบ" : "แผ่น"}
          <input type="number" min={1} max={max} value={count} onChange={(e) => setCount(Math.max(1, Math.min(max, Number(e.target.value) || 1)))} className="h-8 w-16 rounded-md border border-slate-200 px-1 text-right" />
          <span className="text-slate-500">(สูงสุด {max})</span>
        </label>
        <button type="button" onClick={() => window.print()} className="ml-auto h-8 rounded-lg bg-blue-600 px-4 text-white hover:bg-blue-700">พิมพ์</button>
        <p className="w-full text-xs text-amber-700">สั่งพิมพ์ “ขนาดจริง / 100%” (ปิด “ย่อให้พอดีหน้า”) แล้ววัดเส้น 10 ซม. บนแผ่นด้วยไม้บรรทัดให้ตรงก่อนใช้ · เลขแผ่นแต่ละแผ่นห้ามซ้ำในรูปเดียวกัน · การ์ดควรติดแผ่นแข็งไม่ให้งอ</p>
      </div>
      <div className="flex flex-col items-center gap-6 py-6 print:block print:py-0">
        {pages.map((i) => (
          <div key={`${kind}-${i}`} className="sheet bg-white shadow" dangerouslySetInnerHTML={{ __html: refSheetSvg(kind, i) }} />
        ))}
      </div>
    </div>
  );
}
