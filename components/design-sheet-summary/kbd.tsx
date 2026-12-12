"use client";
// ⌨ ป้ายคีย์ลัดเล็ก ๆ ท้ายปุ่ม/เมนู (สรุปงาน) — โชว์เฉพาะจอที่มีแป้นพิมพ์ (ซ่อนบนมือถือ)
export function Kbd({ k, className = "" }: { k: string; className?: string }) {
  return (
    <kbd className={`hidden min-w-[18px] rounded border border-b-2 border-slate-300 px-1 text-center font-mono text-[10px] font-normal leading-4 opacity-70 sm:inline-block ${className}`}>{k}</kbd>
  );
}
