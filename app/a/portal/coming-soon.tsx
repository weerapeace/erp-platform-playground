"use client";
// พอร์ทัลลูกค้า — กล่อง "กำลังเปิดให้ใช้" สำหรับส่วนที่ยังไม่ได้ทำ
import { Icon } from "@/components/icon";

export function ComingSoon({ icon, label }: { icon: string; label: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-500">
      <Icon name={icon} size={32} className="mx-auto text-slate-400" />
      <div className="mt-2 font-semibold text-slate-700">{label}</div>
      <p className="mt-1 text-sm">กำลังเปิดให้ใช้เร็ว ๆ นี้ ระหว่างนี้พิมพ์ถามในแชตได้เลย</p>
    </div>
  );
}
