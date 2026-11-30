-- 🧩 งานที่ Claude ทำได้ (ประตู ERP ให้ Claude · หน้า /account/ai-connect แท็บ "งานที่ Claude ทำได้")
-- เจ้าของเลือก 2026-11-30: แบบ A (แท็บในหน้าเชื่อม AI) + ข้อเสนอ 1 (ค่าเริ่ม = เติมเฉพาะช่องว่าง) · 2 (คำสั่งลัด)
--   · 3 (กล่องติ๊กในแชต Claude = MCP Apps) · 4 (ผูกชุดแม่แบบ Theme เดิม ui_config ai_desc_templates) · 6 (ตั้งแยกตามแบรนด์/ประเภทสินค้า)
-- 1 แถว = 1 งาน · fields = {ช่อง: write|ask|skip} · overrides = ตั้งต่างตามแบรนด์/กฎประเภทสินค้า (erp_ai_product_rules)
-- ลบ = ย้ายลงถังขยะ (archived_at) กู้คืนได้ · history = ค่าก่อนแก้ 20 ครั้งล่าสุด (ย้อนกลับได้) · ทุกการแก้ลง audit
-- เข้าถึงผ่านเซิร์ฟเวอร์เท่านั้น (RLS เปิด ไม่มี policy + revoke) · เอกสาร docs/ai-connect.md

create table if not exists public.erp_ai_connect_jobs (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  description     text not null default '',
  shortcuts       text[] not null default '{}',
  fields          jsonb not null default '{}'::jsonb,
  overwrite       text not null default 'empty' check (overwrite in ('empty', 'ask', 'all')),
  theme_id        text,
  overrides       jsonb not null default '[]'::jsonb,
  sort_order      integer not null default 0,
  history         jsonb not null default '[]'::jsonb,
  archived_at     timestamptz,
  archived_by     uuid references public.user_profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  updated_by      uuid references public.user_profiles(id) on delete set null,
  updated_by_name text
);
alter table public.erp_ai_connect_jobs enable row level security;
revoke all on table public.erp_ai_connect_jobs from anon, authenticated;

-- งานตั้งต้น 3 งาน (แก้/ลบได้ในหน้าตั้งค่า)
insert into public.erp_ai_connect_jobs (name, description, shortcuts, fields, overwrite, sort_order)
select * from (values
  ('ทำรายละเอียดสินค้า', 'เขียนชื่อ แนะนำสินค้า รายละเอียด ไทย+อังกฤษ · สเปกอ่านจากรูปแล้วถามก่อนกรอก',
   array['ทำรายละเอียด', 'product details'],
   '{"name_th":"write","name_en":"write","introduction":"write","introduction_en":"write","description":"write","english_description":"write",
     "size_length_cm":"ask","size_height_cm":"ask","size_thickness_cm":"ask","weight_g":"ask","custom_size":"ask","handle_drop_cm":"ask","strap_drop_cm":"ask","strap_drop_max_cm":"ask","show_weight":"skip",
     "category_id":"ask","platform_category_id":"ask","warranty":"skip","engrave_mode":"skip","parcel_size_id":"ask","size_description_id":"ask","special_description_id":"skip",
     "sku_color_th":"write","sku_color":"skip"}'::jsonb,
   'empty', 1),
  ('เติมสเปกจากรูป', 'อ่านขนาด/น้ำหนักจากรูปสเปก แล้วเติมช่องที่ยังว่าง · ไม่แตะข้อความ',
   array['เติมสเปก', 'fill specs'],
   '{"name_th":"skip","name_en":"skip","introduction":"skip","introduction_en":"skip","description":"skip","english_description":"skip",
     "size_length_cm":"write","size_height_cm":"write","size_thickness_cm":"write","weight_g":"write","custom_size":"write","handle_drop_cm":"write","strap_drop_cm":"write","strap_drop_max_cm":"write","show_weight":"skip",
     "category_id":"ask","platform_category_id":"ask","warranty":"skip","engrave_mode":"skip","parcel_size_id":"ask","size_description_id":"ask","special_description_id":"skip",
     "sku_color_th":"skip","sku_color":"skip"}'::jsonb,
   'empty', 2),
  ('แปลเป็นอังกฤษ', 'แปลช่องไทยที่มีอยู่เป็นอังกฤษ (ชื่อ แนะนำ รายละเอียด สี)',
   array['แปลอังกฤษ', 'translate'],
   '{"name_th":"skip","name_en":"write","introduction":"skip","introduction_en":"write","description":"skip","english_description":"write",
     "size_length_cm":"skip","size_height_cm":"skip","size_thickness_cm":"skip","weight_g":"skip","custom_size":"skip","handle_drop_cm":"skip","strap_drop_cm":"skip","strap_drop_max_cm":"skip","show_weight":"skip",
     "category_id":"skip","platform_category_id":"skip","warranty":"skip","engrave_mode":"skip","parcel_size_id":"skip","size_description_id":"skip","special_description_id":"skip",
     "sku_color_th":"skip","sku_color":"write"}'::jsonb,
   'ask', 3)
) as v(name, description, shortcuts, fields, overwrite, sort_order)
where not exists (select 1 from public.erp_ai_connect_jobs);
