-- นับสต๊อก: แก้รายการที่บันทึกแล้ว (สเปกข้อ 4) + สร้าง Parent SKU จากรายการนับ (ข้อ 5) · เจ้าของเลือกแบบ A 2026-12-07
-- 1) ร่างที่แก้ในรอบนับ (SKU เดิม) — แก้กี่ครั้งก็ได้ในรอบ ยังไม่ทับ SKU หลัก
--    จนกว่าผู้มีสิทธิ์จะติ๊ก "อัปเดต SKU หลัก" แล้วยืนยันหน้า เก่า → ใหม่ (การเขียน SKU หลักจริงผ่าน API กลางเดิม: master-v2 / sku-suppliers / attachments)
--    data = ช่องที่แก้ { name_th, color, hardware, uom_id, list_price, description, size_*, buy_partner_id, buy_price, buy_currency,
--                       images_add:[{key}], images_remove:[attachment_id], primary:"a:<id>"|"k:<r2 key>" }
--    synced_at = ส่งขึ้น SKU หลักแล้ว (แก้ต่อหลังจากนั้น = ร่างใหม่ synced_at กลับเป็น null)
-- 2) สินค้าใหม่ (ยังไม่มี SKU) จำ Parent ที่จะเป็นลูกไว้ก่อน → ตอนเชื่อม SKU จริงค่อยใส่ให้ (คอลัมน์แยก ไม่อยู่ใน data ที่ฟอร์มเขียนทับทั้งก้อน)
-- อ่าน/เขียนผ่าน API (service role) เท่านั้น → เปิด RLS ไม่มี policy

CREATE TABLE IF NOT EXISTS public.erp_stock_count_item_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  count_id uuid NOT NULL REFERENCES public.erp_stock_counts(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.skus_v2(id) ON DELETE CASCADE,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  synced_at timestamptz,
  synced_by text,
  created_by text,
  updated_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_scid_count_product ON public.erp_stock_count_item_drafts (count_id, product_id);
ALTER TABLE public.erp_stock_count_item_drafts ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.erp_stock_count_new_items
  ADD COLUMN IF NOT EXISTS parent_sku_id uuid REFERENCES public.parent_skus_v2(id) ON DELETE SET NULL;
