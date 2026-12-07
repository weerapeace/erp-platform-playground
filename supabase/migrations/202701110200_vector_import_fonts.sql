-- Vector Editor เซสชัน 1 — นำเข้าไฟล์ + ฟอนต์กลาง
-- ทำไม:
--  1) erp_vector_files.font_map — จำว่าฟอนต์ที่หายในไฟล์นี้ ผู้ใช้เลือกแทนด้วยฟอนต์อะไร (หรือเก็บเป็นเส้น)
--     เปิดไฟล์ครั้งหน้าไม่ต้องถามซ้ำ · รูปแบบ { "<ชื่อฟอนต์ในไฟล์>": { "action": "substitute"|"outline", "font": "upload:<id>" | "<Google font>" } }
--  2) gift_card_fonts.uses — ใช้คลังฟอนต์กลางเดิม (Creative Studio) ร่วมกัน แต่ติดหมวด สลัก/ปัก/พิมพ์ ได้ (engrave/embroider/print)
--  3) gift_card_fonts.thai_no_gpos — ฟอนต์ไทยที่ไม่มีตาราง GPOS (ฟอนต์ไทยรุ่นเก่า) วรรณยุกต์อาจลอย → โชว์ป้ายเตือน (ตรวจตอนอัปฟอนต์)
-- เพิ่มคอลัมน์อย่างเดียว ไม่แตะข้อมูลเดิม

ALTER TABLE public.erp_vector_files
  ADD COLUMN IF NOT EXISTS font_map jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.gift_card_fonts
  ADD COLUMN IF NOT EXISTS uses text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS thai_no_gpos boolean;

COMMENT ON COLUMN public.erp_vector_files.font_map IS 'ฟอนต์ที่หายในไฟล์ → ฟอนต์แทน/เก็บเป็นเส้น (Vector Editor)';
COMMENT ON COLUMN public.gift_card_fonts.uses IS 'หมวดการใช้งาน: engrave=สลัก · embroider=ปัก · print=พิมพ์';
COMMENT ON COLUMN public.gift_card_fonts.thai_no_gpos IS 'true = ฟอนต์ไทยไม่มีตาราง GPOS วรรณยุกต์อาจลอย · null = ตรวจไม่ได้/ไม่ใช่ฟอนต์ไทย';
