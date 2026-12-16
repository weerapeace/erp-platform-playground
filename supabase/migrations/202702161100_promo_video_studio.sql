-- สตูดิโอวิดีโอโปรโมท ระยะ 1 (2026-12-16 · เจ้าของเลือกจาก widget) — /marketing/promo-video
--   erp_promo_video_projects  = 1 แถวต่อ "งานวิดีโอ 1 งาน" (ร่าง) · เทมเพลตที่ใช้ · ของในงาน (สินค้า+ข้อความ) · ลบแบบเก็บไว้ก่อน
--   erp_promo_video_templates = เทมเพลต (engine = ตัววาดในโค้ด lib/promo-video/templates · params = ค่าตั้งต้น) · is_system = ระบบสร้าง ลบไม่ได้
-- RLS เปิด ไม่มี policy → อ่าน/เขียนผ่าน API (service role) เท่านั้น · สิทธิ์ใช้ tasks.view / tasks.edit เดิม
-- ไฟล์ MP4 ส่งออกลงเครื่องผู้ใช้ (ยังไม่เก็บในระบบ) · audit ลง audit_logs ผ่าน lib/audit

CREATE TABLE IF NOT EXISTS public.erp_promo_video_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  engine text NOT NULL,                     -- ตัววาดในโค้ด เช่น pop · unbox · slide
  name text NOT NULL,
  name_en text,
  description text,
  description_en text,
  params jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_system boolean NOT NULL DEFAULT false,
  sort_order int NOT NULL DEFAULT 100,
  created_by uuid, created_by_name text,
  updated_by uuid, updated_by_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  deleted_by uuid, deleted_by_name text
);
ALTER TABLE public.erp_promo_video_templates ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.erp_promo_video_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  template_key text NOT NULL DEFAULT 'pop',
  aspect text NOT NULL DEFAULT '9:16' CHECK (aspect IN ('9:16','4:5','1:1','16:9')),
  items jsonb NOT NULL DEFAULT '[]'::jsonb,   -- ของในงาน: [{sku_id, code, name, image_key, color?}]
  texts jsonb NOT NULL DEFAULT '{}'::jsonb,   -- ข้อความ: {title, subtitle, price, cta}
  options jsonb NOT NULL DEFAULT '{}'::jsonb, -- ค่าตั้งของเทมเพลต (สีพื้น · ความยาว)
  note text,
  created_by uuid, created_by_name text,
  updated_by uuid, updated_by_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  deleted_by uuid, deleted_by_name text
);
CREATE INDEX IF NOT EXISTS idx_promo_video_projects_updated ON public.erp_promo_video_projects (updated_at DESC) WHERE deleted_at IS NULL;
ALTER TABLE public.erp_promo_video_projects ENABLE ROW LEVEL SECURITY;

INSERT INTO public.erp_promo_video_templates (key, engine, name, name_en, description, description_en, is_system, sort_order)
VALUES
  ('pop',   'pop',   'ป๊อปทีละชิ้น',     'Pop one by one',  'สินค้าเด้งขึ้นมาทีละชิ้น แล้วขึ้นราคา', 'Products pop in one at a time, then the price', true, 1),
  ('unbox', 'unbox', 'แกะกล่องโชว์ทีละชิ้น', 'Unbox reveal',    'กล่องเปิด สินค้าโผล่ทีละชิ้น',         'A box opens and products rise one by one',      true, 2),
  ('slide', 'slide', 'เลื่อนสไลด์',       'Slide show',      'สินค้าเลื่อนผ่านทีละชิ้นเต็มจอ',        'Products slide across full screen one by one',  true, 3)
ON CONFLICT (key) DO NOTHING;
