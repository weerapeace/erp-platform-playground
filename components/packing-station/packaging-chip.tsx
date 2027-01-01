"use client";

/** ป้ายบรรจุภัณฑ์ (รูป SKU เล็ก + ชื่อ + จำนวน) — แยกจาก packaging.tsx เพื่อให้หน้าแพ็คไม่ต้องโหลดแท็บจัดการบรรจุภัณฑ์ทั้งแท็บ */
import { r2ImageUrl } from "@/lib/r2-image";
import { Icon } from "@/components/icon";

export function PackagingChip({ name, imageKey, qty, size = "sm" }: { name: string; imageKey?: string | null; qty?: number; size?: "sm" | "md" }) {
  const img = r2ImageUrl(imageKey ?? null, 64);
  return (
    <span className={`inline-flex max-w-full items-center gap-1 rounded-full bg-violet-50 text-violet-800 ${size === "md" ? "px-2.5 py-1 text-sm" : "px-2 py-0.5 text-[11px]"}`}>
      {img ? <img src={img} alt="" className={`${size === "md" ? "h-5 w-5" : "h-4 w-4"} shrink-0 rounded-full object-cover`} /> : <Icon value="i:gift" />}
      <span className="truncate">{name}{qty && qty > 1 ? ` ×${qty}` : ""}</span>
    </span>
  );
}
