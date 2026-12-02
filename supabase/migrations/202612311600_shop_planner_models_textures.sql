-- แอปจัดร้าน รอบ 4 (2026-12-02)
-- 1) คลัง "โมเดลที่อัปเอง" ใช้ร่วมกันทั้งทีม — แก้ชื่อ/ขนาด/ราคา/สีได้ · ลบ = เก็บถังขยะ (deleted_at) กู้คืนได้
--    อ่าน/เขียนผ่าน API /api/shop-planner/models เท่านั้น (สิทธิ์ shop_planner.view / .edit · audit ทุกการเขียน)
create table if not exists shop_planner_models (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  model_ref text not null,
  model_name text,
  w numeric not null default 100,
  d numeric not null default 50,
  h numeric not null default 100,
  color text,
  model_color jsonb,
  levels jsonb,
  price numeric not null default 0,
  created_by text,
  updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists shop_planner_models_active_idx on shop_planner_models (deleted_at, updated_at desc);
alter table shop_planner_models enable row level security;
revoke all on shop_planner_models from anon, authenticated;

-- 2) หมวดไฟล์ "รูปลายพื้น/ผนัง + โลโก้ป้าย" ในกฎที่เก็บไฟล์กลาง (/master/storage-rules)
insert into erp_storage_rules (rule_key, label, label_en, description, file_types, provider, allowed_providers, max_bytes, sort_order, is_active)
values ('shop_textures', 'รูปลายพื้น/ผนัง + โลโก้ป้าย (แอปจัดร้าน)', 'Floor/wall textures + sign logos (shop planner)',
        'รูปที่ใช้เป็นลายพื้น ลายผนัง หรือโลโก้บนป้าย ในผังจัดร้าน /misc/shop-planner',
        array['jpg','jpeg','png','webp'], 'supabase', array['supabase'], 10485760, 181, true)
on conflict (rule_key) do nothing;
