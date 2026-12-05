"use client";
/**
 * 🧵 การ์ด "ปักแบบช่างมืออาชีพ" (ชุด P · 2026-12-05) — กดครั้งเดียวตั้งทุกชิ้นตามแบบไฟล์ช่างจริง (lib/embroidery proSettings)
 *   ใช้ในหน้าแก้ลายปัก (แท็บชิ้น เมื่อยังไม่เลือกชิ้น + แท็บฝีเข็ม) · ย้อนกลับได้ด้วยปุ่มในแจ้งผล/Ctrl+Z (ประวัติของหน้าแก้)
 *   compact = แถวเดียว (แท็บชิ้น) · ปกติ = การ์ดพร้อมรายการสิ่งที่เปลี่ยน
 */
import { Icon } from "@/components/icon";

export function ProCard({ active, canEdit, onApply, compact }: { active: boolean; canEdit: boolean; onApply: () => void; compact?: boolean }) {
  if (compact) {
    if (active || !canEdit) return null;
    return (
      <button type="button" onClick={onApply}
        className="flex w-full items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-left text-sm text-emerald-900 hover:bg-emerald-100">
        <Icon value="i:sparkles" /> ปักแบบช่างมืออาชีพ <span className="text-xs text-emerald-700">(ซิกแซกส่วนแคบ · ถมตั้ง/นอน · ไม่เดินขอบ · กันช่องไฟ)</span>
        <span className="ml-auto text-xs underline">ใช้เลย</span>
      </button>
    );
  }
  return (
    <section className={`rounded-xl border p-3 ${active ? "border-emerald-200 bg-emerald-50/60" : "border-slate-200 bg-white"}`}>
      <div className="flex items-center gap-2">
        <Icon value="i:sparkles" />
        <span className="text-sm font-medium text-slate-800">ปักแบบช่างมืออาชีพ</span>
        {active && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] text-emerald-800">ใช้อยู่</span>}
        {canEdit && (
          <button type="button" onClick={onApply}
            className={`ml-auto h-8 rounded-lg px-3 text-xs font-medium ${active ? "border border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50" : "bg-emerald-600 text-white hover:bg-emerald-700"}`}>
            {active ? "ตั้งใหม่ทุกชิ้น" : "ใช้แบบช่าง"}
          </button>
        )}
      </div>
      <ul className="mt-2 space-y-0.5 text-[11px] leading-relaxed text-slate-600">
        <li>• ส่วนแคบ (วงรอบ ตัวหนังสือ ยอดเจดีย์) = ซิกแซกเลี้ยวตามโค้ง · รูปซับซ้อน/กว้าง = ถมเต็ม</li>
        <li>• ถมเต็มฝีขนานแนวตั้ง/นอนตามรูปชิ้น ถี่ 0.4 มม. — ผิวเรียบแน่นเต็มผืน</li>
        <li>• ไม่เดินขอบรอบชิ้น (ขอบคมจากปลายฝีเอง) · กันช่องไฟระหว่างชิ้นสีเดียวกัน 0.6 มม.</li>
        <li className="text-slate-400">ล้างชนิดฝี/มุม/ขอบ ที่ตั้งรายชิ้นไว้ (เส้นทิศที่ลากยังอยู่) · ย้อนกลับได้ Ctrl+Z</li>
      </ul>
    </section>
  );
}
