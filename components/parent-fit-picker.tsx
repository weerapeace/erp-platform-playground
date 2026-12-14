"use client";

/**
 * ช่องติ๊กของ Parent SKU — ตั้งค่าบนของกลาง TickListField (components/tick-list-field)
 *   ParentFitField       = "ใส่อะไรได้บ้าง" (product_fit_items · มีขนาด) → parent_skus_v2.fits
 *   ParentHighlightField = "รายละเอียดเพิ่ม (ติ๊ก)" (product_highlight_items) → parent_skus_v2.highlights
 *                          บนเว็บต่อท้ายหัวข้อ "รายละเอียดสินค้า" เป็น "- ข้อความ"
 * ⚠️ ต่อสาย 2 ที่: app/master/parent-skus/page.tsx + MasterRecordDrawer ใน components/master-crud
 */
import { useMemo } from "react";
import { TickListField, type TickListConfig } from "@/components/tick-list-field";
import { useT } from "@/components/i18n";

type TFn = (th: string, en: string) => string;

/** ป้ายตามภาษา — เรียกตอน render (ส่ง t จาก useT) เพื่อให้สลับภาษาได้ */
export const FIT_CFG = (t: TFn): TickListConfig => ({
  catalog: "product_fit_items",
  field: "fits",
  title: t("ใส่อะไรได้บ้าง", "What fits inside"),
  description: t("ติ๊กของที่ใส่ได้ · ของที่มีขนาด เลือกขนาดได้ในแถวเดียวกัน", "Tick items that fit · for items with sizes, pick the size on the same row"),
  withSizes: true,
  summary: "chips",
  columns: 2,
  addPlaceholder: t("เช่น ขวดน้ำ", "e.g. water bottle"),
  emptyHint: t("ติ๊กของที่ใส่ในกระเป๋านี้ได้", "Tick items that fit in this bag"),
  // ตุ๊กตา/ฟิกเกอร์ = คำนวณจาก "ช่องใส่ของ" เอง (lib/fit-check · components/compartments-editor) ไม่ต้องติ๊ก
  hide: (x) => x.kind === "doll",
});

export const HIGHLIGHT_CFG = (t: TFn): TickListConfig => ({
  catalog: "product_highlight_items",
  field: "highlights",
  title: t("รายละเอียดเพิ่ม (ติ๊ก)", "Extra details (tick)"),
  description: t("ติ๊กข้อที่ตรงกับสินค้านี้ · บนเว็บจะต่อท้ายรายละเอียดสินค้าเป็น \"- ข้อความ\"", "Tick the points that match this product · the website appends them to the product details as \"- text\""),
  summary: "lines",
  columns: 1,
  addPlaceholder: t("เช่น ผลิตในประเทศไทย", "e.g. Made in Thailand"),
  emptyHint: t("ติ๊กข้อที่ตรงกับสินค้านี้", "Tick the points that match this product"),
  // ชนิด "ช่อง + ตัวเลข" ต้องใส่จำนวน → ใช้ปุ่ม "＋ แทรก" ที่ Description (components/detail-insert) ไม่ใช่ติ๊ก
  // 🌿 สไตล์ / ข้อความ Lifestyle = เลือกในแท็บ Lifestyle ของปุ่ม "＋ แทรก" (ไม่ใช่รายละเอียดติ๊ก)
  hide: (x) => x.kind === "slot" || x.kind === "style" || x.kind === "lifestyle",
});

type FieldProps = {
  value: unknown;
  mode: "edit" | "view";
  onChange?: (v: unknown) => void;
  onSaved?: (v: unknown) => void;
  recordId?: string | null;
  canEdit?: boolean;
};

export function ParentFitField(p: FieldProps) {
  const t = useT();
  const cfg = useMemo(() => FIT_CFG(t), [t]);
  return <TickListField cfg={cfg} {...p} />;
}

export function ParentHighlightField(p: FieldProps) {
  const t = useT();
  const cfg = useMemo(() => HIGHLIGHT_CFG(t), [t]);
  return <TickListField cfg={cfg} {...p} />;
}
