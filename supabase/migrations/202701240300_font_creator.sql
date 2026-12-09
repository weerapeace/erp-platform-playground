-- Vector Editor รอบ R-E (2026-12-09) — "สร้างฟอนต์เอง" (/design/vector/font-creator)
--   ChatGPT วาดตัวอักษรเป็นแผ่น → ERP ตัดลงกล่องทีละตัว → แปลงเป็นเส้น (vtracer ในเบราว์เซอร์) → ส่งออก TTF/OTF
-- ชื่อตารางมีคำว่า creator กันชนกับคลังฟอนต์ (R-D) ที่อาจใช้ erp_font_*
--   erp_font_creator_projects = 1 แถวต่อ "ฟอนต์ที่กำลังสร้าง" (ชื่อ สไตล์ ตัวต้นแบบ น้ำหนัก ชุดที่เลือก · ลบแบบเก็บไว้ก่อน)
--   erp_font_creator_glyphs   = 1 แถวต่อ "ตัวอักษร 1 ตัวในฟอนต์นั้น" (สถานะ เส้น ระยะ · history = ค่าเดิมล่าสุด 20 ครั้ง ใช้ย้อนกลับ)
-- สถานะตัวอักษร: 0 ว่าง · 1 ร่าง AI (แปลงเส้นจากรูป AI แล้ว ยังไม่ตรวจ) · 2 แปลงเป็นเส้นแล้ว (ตรวจ/จัดตำแหน่งแล้ว) · 3 อนุมัติ
-- เส้น (path) เก็บเป็น SVG path ในหน่วยฟอนต์ (1000 ต่อ em · แกน y ชี้ขึ้น · เส้นฐาน = 0)
-- RLS เปิด ไม่มี policy → อ่าน/เขียนผ่าน API (service role) เท่านั้น · สิทธิ์ใช้ vector.view / vector.edit เดิม

CREATE TABLE IF NOT EXISTS public.erp_font_creator_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  style_desc text,                         -- สไตล์ภาษาคน (ไทย) โชว์ในแผงซ้าย
  style_prompt text,                       -- สไตล์ภาษาอังกฤษที่ใส่ใน prompt (ว่าง = แปลงจาก tags)
  style_tags text[] NOT NULL DEFAULT '{}',
  weight int NOT NULL DEFAULT 400 CHECK (weight BETWEEN 100 AND 900),
  ref_glyph text,                          -- ตัวต้นแบบ เช่น ก
  sets text[] NOT NULL DEFAULT '{thc,up}', -- ชุดตัวอักษรที่ติ๊กไว้
  test_text text,
  note text,
  created_by uuid, created_by_name text,
  updated_by uuid, updated_by_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  deleted_by uuid, deleted_by_name text
);
CREATE INDEX IF NOT EXISTS idx_font_creator_projects_updated ON public.erp_font_creator_projects (updated_at DESC) WHERE deleted_at IS NULL;
ALTER TABLE public.erp_font_creator_projects ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.erp_font_creator_glyphs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.erp_font_creator_projects(id) ON DELETE CASCADE,
  ch text NOT NULL,
  status smallint NOT NULL DEFAULT 0 CHECK (status BETWEEN 0 AND 3),
  path text,                               -- SVG path หน่วยฟอนต์ (y ขึ้น)
  advance int,                             -- ความกว้างตัว (รวมระยะซ้าย/ขวา) · เครื่องหมายบน/ล่าง = 0
  source text CHECK (source IN ('sheet','upload','ai','editor')),
  ai_options text[] NOT NULL DEFAULT '{}', -- R2 key ของรูป AI 4 แบบล่าสุด (เลือกใหม่ได้ ไม่ต้องสร้างซ้ำ)
  history jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_by uuid, updated_by_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, ch)
);
ALTER TABLE public.erp_font_creator_glyphs ENABLE ROW LEVEL SECURITY;
