-- คลังของแต่งของสตูดิโอวิดีโอโปรโมท (เจ้าของเลือก 2026-12-16 · แบบ A + ข้อเสนอ 1-8)
-- ชิ้นที่ Claude วาด / แยกชิ้น → บันทึกแยกหมวด (ป้ายราคา · สติกเกอร์ · ตัวหนังสือ · กรอบ/ริบบิ้น · พื้นหลัง) + หมวดย่อยตั้งเอง
-- รูปจริงอยู่คลังไฟล์ (R2 · โฟลเดอร์ promo-ai) · ตารางนี้เก็บหมวด ชื่อ 2 ภาษา โค้ดภาพเส้น (แก้ต่อด้วย Claude) ท่าขยับ ขนาดเริ่มต้น
-- ลบ = ลงถังขยะ (deleted_at) · อ่าน/เขียนผ่าน API /api/promo-video/library เท่านั้น (RLS ปิดทุกคน)

CREATE TABLE IF NOT EXISTS erp_promo_video_element_cats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('price','sticker','text','frame','pattern')),
  name text NOT NULL,
  name_en text NULL,
  sort_order int NOT NULL DEFAULT 0,
  created_by uuid NULL, created_by_name text NULL,
  updated_by uuid NULL, updated_by_name text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL, deleted_by uuid NULL, deleted_by_name text NULL
);

CREATE TABLE IF NOT EXISTS erp_promo_video_elements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('price','sticker','text','frame','pattern')),
  cat_id uuid NULL REFERENCES erp_promo_video_element_cats(id) ON DELETE SET NULL,
  name text NOT NULL,
  name_en text NULL,
  image_key text NOT NULL,
  svg text NULL,
  loop text NULL,
  w numeric NULL, h numeric NULL,
  scope text NOT NULL DEFAULT 'team' CHECK (scope IN ('team','me')),
  source text NULL,                          -- claude / split / gemini
  created_by uuid NULL, created_by_name text NULL,
  updated_by uuid NULL, updated_by_name text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL, deleted_by uuid NULL, deleted_by_name text NULL
);
CREATE INDEX IF NOT EXISTS erp_promo_video_elements_kind_idx ON erp_promo_video_elements (kind, created_at DESC) WHERE deleted_at IS NULL;

ALTER TABLE erp_promo_video_element_cats ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp_promo_video_elements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON erp_promo_video_element_cats FROM anon, authenticated;
REVOKE ALL ON erp_promo_video_elements FROM anon, authenticated;
