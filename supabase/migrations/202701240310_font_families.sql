-- คลังฟอนต์แบบใหม่ (Vector Editor R-D) — ฟอนต์ 1 ตระกูล = หลายน้ำหนัก
-- ทำไม:
--  ตาราง gift_card_fonts เดิม 1 แถว = 1 ไฟล์ฟอนต์ (1 น้ำหนัก) · หน้าคลังใหม่ต้องรวมเป็น "ตระกูล" แล้วกางดูทุกน้ำหนัก
--  เลือกแบบ "เพิ่มคอลัมน์" (ไม่แยกตารางตระกูล) เพื่อให้ Creative Studio + การ์ดของขวัญที่อ่านทีละแถว (upload:<id>) ทำงานเหมือนเดิม 100%
--   family      = ชื่อตระกูล (แถวที่ family เหมือนกัน = ตระกูลเดียวกัน · ว่าง = ใช้ name เป็นตระกูลของตัวเอง)
--   weight      = น้ำหนัก 100–1000 (400 = Regular, 700 = Bold) · italic = ตัวเอียง
--   font_type   = ประเภท 6 แบบ: head มีหัว · modern ไม่มีหัว · hand ลายมือ · script ตัวเขียน · serif Serif อังกฤษ · display ประดิษฐ์
--   covers_thai = ไฟล์บอกว่ามีอักษรไทย (กรองภาษา) · null = ตรวจไม่ได้
--  erp_font_favorites = ฟอนต์โปรดของแต่ละคน (ต่อตระกูล) — เข้าผ่าน API ฝั่งเซิร์ฟเวอร์เท่านั้น
-- เพิ่มอย่างเดียว ไม่แตะ/ไม่ลบข้อมูลเดิม (ตอนทำมีฟอนต์ 0 แถว) · ลบยังเป็นลบแบบเก็บไว้ (deleted_at) เหมือนเดิม

ALTER TABLE public.gift_card_fonts
  ADD COLUMN IF NOT EXISTS family text,
  ADD COLUMN IF NOT EXISTS weight smallint NOT NULL DEFAULT 400,
  ADD COLUMN IF NOT EXISTS italic boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS font_type text,
  ADD COLUMN IF NOT EXISTS covers_thai boolean;

DO $$ BEGIN
  ALTER TABLE public.gift_card_fonts ADD CONSTRAINT gift_card_fonts_weight_chk CHECK (weight BETWEEN 100 AND 1000);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.gift_card_fonts ADD CONSTRAINT gift_card_fonts_type_chk CHECK (font_type IS NULL OR font_type IN ('head', 'modern', 'hand', 'script', 'serif', 'display'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

UPDATE public.gift_card_fonts SET family = name WHERE family IS NULL;

CREATE INDEX IF NOT EXISTS gift_card_fonts_family_idx ON public.gift_card_fonts (lower(family)) WHERE deleted_at IS NULL;

COMMENT ON COLUMN public.gift_card_fonts.family IS 'ชื่อตระกูลฟอนต์ — แถวที่ family เหมือนกัน (ไม่สนตัวพิมพ์) = ตระกูลเดียวกัน';
COMMENT ON COLUMN public.gift_card_fonts.weight IS 'น้ำหนัก 100–1000 (400 Regular · 700 Bold)';
COMMENT ON COLUMN public.gift_card_fonts.italic IS 'ตัวเอียง';
COMMENT ON COLUMN public.gift_card_fonts.font_type IS 'ประเภท: head มีหัว · modern ไม่มีหัว · hand ลายมือ · script ตัวเขียน · serif Serif อังกฤษ · display ประดิษฐ์';
COMMENT ON COLUMN public.gift_card_fonts.covers_thai IS 'ไฟล์ฟอนต์มีอักษรไทย · null = ตรวจไม่ได้';

CREATE TABLE IF NOT EXISTS public.erp_font_favorites (
  user_id    uuid NOT NULL,
  family_key text NOT NULL CHECK (char_length(family_key) BETWEEN 1 AND 80),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, family_key)
);
ALTER TABLE public.erp_font_favorites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.erp_font_favorites FROM anon, authenticated;
COMMENT ON TABLE public.erp_font_favorites IS 'ฟอนต์โปรดต่อคน (family_key = lower(ชื่อตระกูล)) — คลังฟอนต์ Vector Editor';
