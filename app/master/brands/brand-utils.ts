import type { Brand } from "@/app/api/brands/route";

/** งานลูกค้า หรือ OEM = ไม่ใช่แบรนด์เรา (ลิ้นชักไม่มีแท็บร้าน/คอนเทนต์) — ไฟล์เล็กแยกไว้ ให้หน้าการ์ดไม่ต้องโหลดลิ้นชักทั้งก้อน */
export const isCustomerBrand = (b: Pick<Brand, "is_customer_job" | "pricing_mode">) => !!b.is_customer_job || b.pricing_mode === "oem";

/** ตัวย่อชื่อแบรนด์ (วงกลมแทนโลโก้) */
export const brandInitials = (name: string) =>
  name.replace(/[^A-Za-z0-9ก-๙ ]/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "–";
