/**
 * 🔗 อ่านสินค้า (Parent SKU) จากลิงก์ ?parent=CODE1,CODE2 (ของกลาง) — ปุ่มทางลัดจากหน้าอื่นส่งรหัสรุ่นมา หน้าปลายทางเติมสินค้าให้ในฟอร์มสร้าง
 *   const parents = await parentsFromParam(new URLSearchParams(location.search).get("parent"))
 *   ใช้ที่: /tasks/studio · /tasks · /tasks/content-calendar (ทางลัดจาก /master/platform-sales)
 *   รหัสที่หาไม่เจอ = ข้ามเงียบ ๆ · สูงสุด 30 รหัส
 */
import { findParentSkuByCode, type ParentSkuPickerValue } from "@/components/pickers";

export async function parentsFromParam(v: string | null | undefined): Promise<ParentSkuPickerValue[]> {
  const codes = [...new Set((v ?? "").split(",").map((c) => c.trim()).filter(Boolean))].slice(0, 30);
  const found = await Promise.all(codes.map((c) => findParentSkuByCode(c).catch(() => null)));
  return found.filter((p): p is ParentSkuPickerValue => !!p);
}
