/**
 * ตัวจับคู่สินค้า (ของกลาง) — กติกาล้วน · เทสต์ lib/__tests__/sku-matcher.test.ts
 * เจ้าของเลือก 2026-12-01: ทุกงานที่ต้อง "จับคู่รหัส ↔ SKU" ใช้ตัวเดียวกัน + สร้าง SKU ใหม่ได้ทันทีเมื่อในระบบยังไม่มี
 *   (เช่น ร้านมี MGN188-03L แต่ระบบมีแค่ MGN188-03 → สร้าง MGN188-03L โดยคัดลอกข้อมูลจาก MGN188-03)
 * หน้าตา = components/sku-matcher (SkuMatchDialog) · สร้างหลายไซซ์ = ตัวสร้าง SKU กลาง POST /api/skus/variant-matrix
 */
import { baseOfCode } from "@/lib/product-listing-context";

/** ไซซ์จากรหัส: ส่วนต่อท้ายหลังรหัสสี (MGN188-03L → "L") · หรือจากชื่อตัวเลือก ("ไซซ์: L" / "size: XL") */
export function sizeOfCode(code: string, baseCode?: string | null, label?: string | null): string | null {
  const c = code.trim();
  if (baseCode && c.toUpperCase().startsWith(baseCode.toUpperCase()) && c.length > baseCode.length) {
    const rest = c.slice(baseCode.length).replace(/^[-_/\s]+/, "");
    if (rest) return rest;
  }
  const b = baseOfCode(c);
  if (b && b.length < c.length) return c.slice(b.length);
  const m = (label ?? "").match(/(?:ไซซ์|ไซส์|size)\s*[:：]?\s*([A-Za-z0-9.]+)/i);
  return m ? m[1] : null;
}

/** รหัสบนร้านที่เป็น "พี่น้องไซซ์" ของสีเดียวกัน (ตัดไซซ์แล้วได้รหัสสีเดียวกัน) */
export function sizeSiblings<T extends { code: string }>(code: string, all: T[]): T[] {
  const b = baseOfCode(code.trim());
  if (!b) return [];
  return all.filter((x) => x.code !== code && baseOfCode(x.code.trim()) === b);
}

/** ชื่อ SKU ใหม่ = ชื่อเดิม + ไซซ์ (ระบบไม่มีช่องไซซ์แยก) */
export function nameWithSize(name: string | null | undefined, size: string | null): string | null {
  const n = (name ?? "").trim();
  if (!size) return n || null;
  if (!n) return `ไซซ์ ${size}`;
  return /ไซซ์|ไซส์|size/i.test(n) ? n : `${n} ไซซ์ ${size}`;
}

/** ตรวจรหัสใหม่ก่อนสร้าง: ว่าง / ซ้ำในชุด / ยาวเกิน */
export function validateNewCodes(codes: string[]): string[] {
  const errs: string[] = []; const seen = new Set<string>();
  for (const raw of codes) {
    const c = raw.trim();
    if (!c) { errs.push("มีรหัสว่าง"); continue; }
    if (c.length > 64) errs.push(`${c}: รหัสยาวเกิน 64 ตัวอักษร`);
    if (seen.has(c.toUpperCase())) errs.push(`${c}: ซ้ำในรายการ`);
    seen.add(c.toUpperCase());
  }
  return errs;
}
