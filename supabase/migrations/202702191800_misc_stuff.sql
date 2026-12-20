-- 📦 ของของฉัน (แอป "งานอื่นๆ") — จดของส่วนตัว (แกดเจ็ต สายไฟ ที่ชาร์จ ฯลฯ) ว่าเก็บกล่อง/ชั้นไหน + สถานะ
--
-- เจ้าของสั่ง 2026-12-20 (ดู widget 3 รอบ · เอาทั้ง 3 มุมมองในแอปเดียว + ตัวเลือกแนะนำ 5 ข้อ · สั่งผ่านแชต MCP ได้ทุกอย่าง)
-- ของส่วนตัว = แต่ละคนเห็นแค่ของตัวเอง (owner_id = ผู้ใช้) · ไม่มีใครเห็นของคนอื่น แม้แอดมิน (ผ่าน API)
-- ทุกตาราง: ลบ = ลบแบบเก็บไว้ก่อน (is_active=false + deleted_at) กู้คืนได้ · ลบถาวรได้เฉพาะของในถังขยะ
-- RLS: เปิด ไม่มี policy = เข้าได้เฉพาะ service role ผ่าน API (/api/stuff/* และเครื่องมือแชต stuff_* — สิทธิ์ + audit)
-- กติกาตรวจค่า = lib/stuff.ts · การเขียนทั้งหมด = lib/stuff-server.ts (หน้าเว็บกับแชตใช้ตัวเดียวกัน)

create table if not exists public.misc_stuff_boxes (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null,
  name          text not null,
  name_en       text,
  note          text,
  photo_r2_key  text,
  sort_order    integer not null default 0,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz
);
create index if not exists misc_stuff_boxes_owner_idx on public.misc_stuff_boxes (owner_id, is_active, sort_order);
comment on table public.misc_stuff_boxes is 'ของของฉัน: ที่เก็บ (กล่อง/ชั้น/ลิ้นชัก) ต่อคน · lib/stuff.ts · หน้า /misc/stuff';

create table if not exists public.misc_stuff_statuses (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null,
  name        text not null,
  name_en     text,
  color       text not null default 'slate',
  sort_order  integer not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
create index if not exists misc_stuff_statuses_owner_idx on public.misc_stuff_statuses (owner_id, is_active, sort_order);
comment on table public.misc_stuff_statuses is 'ของของฉัน: สถานะที่ผู้ใช้ตั้งเอง (เริ่มต้น ใช้อยู่/เก็บไว้/เสีย/ให้คนอื่นแล้ว — สร้างให้อัตโนมัติครั้งแรก)';

create table if not exists public.misc_stuff_items (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null,
  name        text not null,
  name_en     text,
  box_id      uuid references public.misc_stuff_boxes(id) on delete set null,
  status_id   uuid references public.misc_stuff_statuses(id) on delete set null,
  qty         integer not null default 1 check (qty >= 0 and qty <= 100000),
  note        text,
  photo_keys  text[] not null default '{}',
  ai_guess    text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
create index if not exists misc_stuff_items_owner_idx on public.misc_stuff_items (owner_id, is_active);
create index if not exists misc_stuff_items_box_idx on public.misc_stuff_items (box_id);
comment on table public.misc_stuff_items is 'ของของฉัน: ของ 1 ชิ้น/รายการ (ชื่อ · รูป · กล่อง · สถานะ · จำนวน)';

alter table public.misc_stuff_boxes enable row level security;
alter table public.misc_stuff_statuses enable row level security;
alter table public.misc_stuff_items enable row level security;

-- ─── สิทธิ์ (ให้แอดมินก่อน · คนอื่นให้รายคนที่ ⚙️ ตั้งค่าแอป → สิทธิ์ตามเมนู) ──
insert into public.erp_permissions (key, label, category, description, is_dangerous, sort_order) values
  ('stuff.use', 'ใช้แอปของของฉัน', 'ของของฉัน (My stuff)', 'จดของส่วนตัว กล่อง สถานะ (เห็นแค่ของตัวเอง)', false, 2480)
on conflict (key) do nothing;

insert into public.erp_role_permissions (role_key, permission_key) values
  ('admin', 'stuff.use')
on conflict do nothing;

-- ─── เมนู: แอปงานอื่นๆ ────────────────────────────────────────────────────
insert into public.erp_menu_items (href, icon, label, section, app_keys, sort_order, section_order, permission_key, is_active, show_in_sidebar, show_in_launcher, app_overrides)
select '/misc/stuff', 'i:box', 'ของของฉัน', 'งานอื่นๆ', array['misc'], 19, 85, 'stuff.use', true, true, true, '{}'::jsonb
where not exists (select 1 from public.erp_menu_items where href = '/misc/stuff');
