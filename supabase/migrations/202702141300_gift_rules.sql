-- 🎁 ของแถมตามยอด (ขั้นบันได) + โชว์ที่หน้าแพ็ค — docs/gift-rules.md
-- เจ้าของเลือก 2026-12-13: หน้าตั้งกติกาแบบ A (รายการซ้าย + แก้ขวา) + ข้อเสนอ 1-5
-- เพิ่มอย่างเดียว ไม่แก้/ลบข้อมูลเดิม

-- 1) กติกาของแถม (1 แถว = 1 กติกา · ลบ = ลงถังขยะ deleted_at)
create table if not exists public.gift_rules (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_en text,
  is_active boolean not null default false,
  starts_at timestamptz,                       -- นับตามวันที่ลูกค้าสั่ง (ว่าง = ไม่จำกัด)
  ends_at timestamptz,
  basis text not null default 'shop' check (basis in ('items','shop','buyer','payout')),   -- นับยอดจากไหน (lib/gift-rules GIFT_BASES)
  mode text not null default 'top' check (mode in ('top','stack')),                       -- ขั้นสูงสุดขั้นเดียว / สะสมทุกขั้นที่ถึง
  tiers jsonb not null default '[]'::jsonb,    -- [{ min, items:[{sku_id, code, name, qty}], choose_one }]
  conditions jsonb not null default '{}'::jsonb, -- ช่องทาง · แบรนด์ · ต้องมีสินค้า · ลูกค้าใหม่ · ไม่แถมซ้ำ · รวมกับกติกาอื่น
  quota integer check (quota is null or quota > 0),   -- แจกได้กี่ออเดอร์ (ว่าง = ไม่จำกัด)
  out_of_stock text not null default 'lower' check (out_of_stock in ('lower','substitute','show')),
  substitutes jsonb not null default '[]'::jsonb,     -- ของแทนเมื่อของแถมหมด [{sku_id, code, name, qty}]
  sort integer not null default 0,
  note text,
  created_by uuid,
  created_by_name text,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid
);
create index if not exists idx_gift_rules_active on public.gift_rules(is_active, sort) where deleted_at is null;

-- อ่าน/เขียนผ่าน API ที่เช็กสิทธิ์เท่านั้น
alter table public.gift_rules enable row level security;
revoke all on public.gift_rules from anon, authenticated;

-- 2) ของแถมที่ควรได้/ใส่จริง ต่อการแพ็ค 1 ครั้ง (รายงาน + โควตา + ตัดสต๊อก)
--    [{ rule_id, rule_name, tier_min, basis, amount, estimated, sku_id, code, name, qty, given, reason }]
alter table public.packing_sessions add column if not exists gifts jsonb;
create index if not exists idx_packing_sessions_gifts on public.packing_sessions using gin (gifts jsonb_path_ops) where gifts is not null;

-- 3) สิทธิ์ — ดู = เห็นหน้า/รายงาน · ตั้งค่า = สร้าง/แก้/ลบกติกา + ตั้งค่าตัดสต๊อก
insert into public.erp_permissions (key, label, category, is_dangerous, sort_order) values
  ('gift_rules.view','ดูกติกาของแถม + รายงานของแถม','📦 สินค้า (Products)',false,740),
  ('gift_rules.manage','ตั้งกติกาของแถม (สร้าง/แก้/ลบ/ตัดสต๊อก)','📦 สินค้า (Products)',false,741)
on conflict (key) do nothing;
insert into public.erp_role_permissions (role_key, permission_key)
select r.role_key, r.permission_key from (values
  ('manager','gift_rules.view'),('manager','gift_rules.manage')
) as r(role_key, permission_key)
on conflict (role_key, permission_key) do nothing;

-- 4) เมนู: แอปช่องทางขาย หมวด "ยอดขาย & โปร" ต่อจากโปรโมชัน (เจ้าของสั่ง 2026-12-13: หาไม่เจอ → ย้ายมาอยู่กับโปรโมชัน)
insert into public.erp_menu_items (label, label_en, href, icon, app_keys, section, section_order, sort_order, permission_key, app_overrides, search_keywords)
select * from (values
  ('ของแถมตามยอด', 'Free gifts by spend', '/master/gift-rules', 'i:gift', array['marketplace']::text[], 'งานขายออนไลน์', 20, 42, 'gift_rules.view',
   '{"marketplace":{"sort":165,"label":"ของแถมตามยอด","label_en":"Free gifts by spend","section":"ยอดขาย & โปร"}}'::jsonb,
   array['ของแถม','แถม','ของแจก','gift','free gift','ยอดซื้อ','ขั้นบันได']::text[])
) as v(label, label_en, href, icon, app_keys, section, section_order, sort_order, permission_key, app_overrides, search_keywords)
where not exists (select 1 from public.erp_menu_items m where m.href = v.href);
