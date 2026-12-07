-- Vector Editor เซสชัน 0 (2026-12-07) — คลังไฟล์งานเวกเตอร์ + เวอร์ชัน + ถังขยะ 30 วัน
-- ตัวไฟล์จริงอยู่ Google Drive ทั้งหมด (เจ้าของเลือก D2) — ตารางนี้เก็บแค่ "รายการ + ลิงก์ Drive"
--   โฟลเดอร์: <แบรนด์>/Vector Editor/<เลขใบสั่งขาย ลูกค้า>/ต้นฉบับ | เวอร์ชัน | ส่งออก
-- เหตุผลที่แยก 2 ตาราง:
--   erp_vector_files          = 1 แถวต่อ "งาน 1 ชิ้น" (ชื่อ แท็ก แบรนด์ ผูกใบสั่งขาย/ลูกค้า/Design sheet/SKU · ลบแบบเก็บไว้ก่อน)
--   erp_vector_file_versions  = ทุกไฟล์ใน Drive ของงานนั้น: ต้นฉบับ (ล็อก ห้ามทับ) / เวอร์ชันระหว่างแก้ / ไฟล์ส่งออก
-- ลบ = ตั้ง deleted_at (ถังขยะ) · ครบ 30 วัน cron /api/cron/vector-trash-purge ย้ายไฟล์ Drive ไปถังขยะ Drive แล้วลบแถว
-- ไม่มีคอลัมน์ "เวอร์ชันล่าสุด" ชี้กลับไปตารางเวอร์ชัน (กัน FK 2 ทางระหว่าง 2 ตาราง → embed ของ PostgREST งง)
-- RLS เปิด ไม่มี policy → อ่าน/เขียนผ่าน API (service role) เท่านั้น เหมือน so_orders

CREATE TABLE IF NOT EXISTS public.erp_vector_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  file_kind text NOT NULL CHECK (file_kind IN ('svg','pdf','ai','eps','dxf','png','jpg')),
  brand_id uuid REFERENCES public.brands(id) ON DELETE SET NULL,
  tags text[] NOT NULL DEFAULT '{}',
  so_order_id uuid REFERENCES public.so_orders(id) ON DELETE SET NULL,
  customer_id uuid REFERENCES public.partners_v2(id) ON DELETE SET NULL,
  design_sheet_id uuid REFERENCES public.design_sheets(id) ON DELETE SET NULL,
  sku_id uuid REFERENCES public.skus_v2(id) ON DELETE SET NULL,
  note text,
  drive_folder_id text,            -- โฟลเดอร์ของใบสั่งขาย (แม่ของ ต้นฉบับ/เวอร์ชัน/ส่งออก)
  drive_folder_url text,
  version_count int NOT NULL DEFAULT 0,
  size_bytes bigint,               -- ขนาดไฟล์ล่าสุด
  created_by uuid, created_by_name text,
  updated_by uuid, updated_by_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,          -- ไม่ว่าง = อยู่ในถังขยะ
  deleted_by uuid, deleted_by_name text
);
CREATE INDEX IF NOT EXISTS idx_vector_files_so ON public.erp_vector_files (so_order_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_vector_files_customer ON public.erp_vector_files (customer_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_vector_files_updated ON public.erp_vector_files (updated_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_vector_files_trash ON public.erp_vector_files (deleted_at) WHERE deleted_at IS NOT NULL;
ALTER TABLE public.erp_vector_files ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.erp_vector_file_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  file_id uuid NOT NULL REFERENCES public.erp_vector_files(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('original','version','export')),
  version_no int NOT NULL DEFAULT 0,   -- ต้นฉบับ = 0 · เวอร์ชัน 1,2,3… · ส่งออกนับแยก
  drive_file_id text NOT NULL,
  drive_url text,
  file_name text NOT NULL,
  mime text,
  size_bytes bigint,
  sha256 text,                          -- ใช้ตรวจไฟล์ซ้ำ
  locked boolean NOT NULL DEFAULT false, -- ต้นฉบับ = ล็อกอ่านอย่างเดียวใน Drive แล้ว
  note text,
  created_by uuid, created_by_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (file_id, kind, version_no)
);
CREATE INDEX IF NOT EXISTS idx_vector_versions_file ON public.erp_vector_file_versions (file_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vector_versions_sha ON public.erp_vector_file_versions (sha256) WHERE sha256 IS NOT NULL;
ALTER TABLE public.erp_vector_file_versions ENABLE ROW LEVEL SECURITY;

-- สิทธิ์ (เจ้าของเลือกแบบ B: ใช้บทบาทเดิม)
--   แอดมิน/ผู้จัดการ = ผู้ดูแล (ทุกข้อ + ลบถาวร) · ฝ่ายออกแบบ = ดู/อัป/แก้/ลบลงถัง/กู้/ส่งออก · พนักงาน = ดูอย่างเดียว
INSERT INTO public.erp_permissions (key, label, category, description, is_dangerous, sort_order) VALUES
 ('vector.view',   'ดูไฟล์ Vector Editor',            'ออกแบบ', 'เปิดคลังไฟล์ ดูไฟล์ เปิดในตัวแก้ไขแบบดูอย่างเดียว', false, 520),
 ('vector.edit',   'อัป/แก้/ลบไฟล์ Vector (ลงถังขยะ)', 'ออกแบบ', 'อัปไฟล์ สร้างเวอร์ชัน แก้ข้อมูลไฟล์ ลบลงถังขยะ และกู้คืน', false, 521),
 ('vector.export', 'ส่งออกไฟล์ Vector',               'ออกแบบ', 'ดาวน์โหลด/ส่งออกไฟล์ (เปิดต้นฉบับใน Drive)', false, 522),
 ('vector.manage', 'ผู้ดูแล Vector Editor (ลบถาวร)',  'ออกแบบ', 'ลบไฟล์ถาวรจากถังขยะทันที (ไฟล์ Drive ย้ายไปถังขยะ Drive)', true, 523)
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.erp_role_permissions (role_key, permission_key) VALUES
 ('admin','vector.view'), ('admin','vector.edit'), ('admin','vector.export'), ('admin','vector.manage'),
 ('manager','vector.view'), ('manager','vector.edit'), ('manager','vector.export'), ('manager','vector.manage'),
 ('designer','vector.view'), ('designer','vector.edit'), ('designer','vector.export'),
 ('staff','vector.view')
ON CONFLICT DO NOTHING;

-- เมนู: แอปออกแบบ หมวด "🎨 ออกแบบสินค้า"
INSERT INTO public.erp_menu_items (href, icon, label, section, app_keys, sort_order, section_order, permission_key, is_active, show_in_sidebar, show_in_launcher, app_overrides)
SELECT '/design/vector', 'i:vector-bezier', 'Vector Editor', '🎨 ออกแบบสินค้า', array['design'], 20, 35, 'vector.view', true, true, true, '{}'::jsonb
WHERE NOT EXISTS (SELECT 1 FROM public.erp_menu_items WHERE href = '/design/vector');

-- ทะเบียนโมดูล
INSERT INTO public.erp_modules (module_key, table_name, label, description, primary_field, source_type, config, is_active, sort_order, group_label)
SELECT 'vector_files', 'erp_vector_files', 'Vector Editor', 'คลังไฟล์งานเวกเตอร์ลูกค้า (ไฟล์อยู่ Google Drive) — หน้าเฉพาะทางที่ /design/vector',
       'name', 'physical', '{"icon":"i:vector-bezier","entity_type":"erp_vector_files","page":"/design/vector"}'::jsonb, true, 215, 'เอกสาร'
WHERE NOT EXISTS (SELECT 1 FROM public.erp_modules WHERE module_key = 'vector_files');
