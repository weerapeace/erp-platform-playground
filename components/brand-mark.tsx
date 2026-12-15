"use client";

/**
 * BrandMark (ของกลาง) — โลโก้แบรนด์ชิ้นเล็ก (คู่มือ docs/brand-mark.md)
 *   มีโลโก้ (brands.logo_url ตั้งที่ /master/brands) → รูปโลโก้
 *   ยังไม่มีโลโก้ → ช่องสีประจำแบรนด์ + ตัวย่อ 2 ตัวแรกของชื่อ
 *   ชี้ = ชื่อแบรนด์เต็ม (title={false} = ไม่ต้องมี เช่น ข้างชื่ออยู่แล้ว)
 *   ขนาดแนะนำ 16 (บนการ์ด/แถวแน่น) · 24 (ตัวกรอง) · 32 (หัวลิ้นชัก)
 * ใช้คู่ PlatformIcon ได้: [BrandMark] | [PlatformIcon…]
 * ห้ามเขียน <img logo> + ตัวย่อเองในหน้า
 */
import { r2ImageUrl } from "@/lib/r2-image";

export type BrandMarkBrand = { id?: string | null; name: string; color?: string | null; logo_url?: string | null };

/** ตัวย่อจากชื่อแบรนด์ — "Good Goods" → "GG" · "Nekomeow" → "NE" · ไทย → 2 ตัวแรก */
export function brandInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2 && /^[a-z]/i.test(words[0]) && /^[a-z]/i.test(words[1])) return (words[0][0] + words[1][0]).toUpperCase();
  return Array.from(name.trim()).slice(0, 2).join("").toUpperCase();
}

export function BrandMark({ brand, size = 20, title = true, className = "", ring = false }: {
  brand: BrandMarkBrand | null | undefined;
  /** px · null = ให้ className กำหนดขนาดเอง (เช่น h-8 w-8) */
  size?: number | null;
  title?: boolean | string;
  className?: string;
  /** วงสีม่วงรอบโลโก้ (ใช้บอกว่ากำลังเลือก) */
  ring?: boolean;
}) {
  if (!brand) return null;
  const tip = title === false ? undefined : typeof title === "string" ? title : brand.name;
  const logo = brand.logo_url ? r2ImageUrl(brand.logo_url, Math.max(64, (size ?? 32) * 2)) : null;
  const box = size ? { width: size, height: size } : {};
  const ringCls = ring ? "ring-2 ring-violet-500 ring-offset-1" : "";
  if (logo) {
    return <img src={logo} alt={brand.name} title={tip} style={box} loading="lazy"
      className={`inline-block shrink-0 rounded-md border border-slate-200 bg-white object-contain dark:border-white/40 ${ringCls} ${className}`} />;
  }
  return (
    <span title={tip} aria-label={brand.name} role="img" style={{ ...box, background: brand.color || "#94a3b8", ...(size ? { fontSize: Math.max(8, Math.round(size * 0.4)) } : {}) }}
      className={`inline-flex shrink-0 items-center justify-center rounded-md font-semibold ${size ? "" : "text-[10px]"} leading-none text-white ${ringCls} ${className}`}>
      {brandInitials(brand.name)}
    </span>
  );
}
