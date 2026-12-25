-- 🎀 ทำตัวละครขยับได้ (Mascot Studio · /tasks/mascot-studio) — เจ้าของสั่ง 2026-12-25 (แบบ A + ข้อ 1,2,4,5) · คู่มือ docs/mascot-studio.md
-- mascot_characters          = ตัวละคร 1 ตัว · doc (jsonb) = MascotDoc (ภาพต้นทาง · จุดขยับ · ท่า · คำพูด · ชุดที่ส่งขึ้นเว็บ) · lib/mascot/rig.ts
-- mascot_character_versions  = ทุกครั้งที่กดบันทึก (ย้อนได้) · ลบ = ถังขยะก่อน · ลบถาวรได้เฉพาะของในถังขยะ
-- RLS: เปิด ไม่มี policy = เข้าได้เฉพาะ service role ผ่าน API (/api/mascot-studio/* — guardApi + audit)

create table if not exists public.mascot_characters (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  name_en     text,
  note        text,
  doc         jsonb not null,
  version     integer not null default 1,
  created_by  text,
  updated_by  text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
comment on table public.mascot_characters is 'Mascot Studio: ตัวละครขยับได้ (doc = MascotDoc) · lib/mascot/rig.ts · หน้า /tasks/mascot-studio';
create index if not exists mascot_characters_active_idx on public.mascot_characters (is_active, updated_at desc);

create table if not exists public.mascot_character_versions (
  id            uuid primary key default gen_random_uuid(),
  character_id  uuid not null references public.mascot_characters(id) on delete cascade,
  version       integer not null,
  label         text,
  doc           jsonb not null,
  created_by    text,
  created_at    timestamptz not null default now(),
  unique (character_id, version)
);
comment on table public.mascot_character_versions is 'Mascot Studio: ประวัติทุกครั้งที่บันทึก (ย้อนเวอร์ชันได้)';

alter table public.mascot_characters enable row level security;
alter table public.mascot_character_versions enable row level security;
revoke all on public.mascot_characters from anon, authenticated;
revoke all on public.mascot_character_versions from anon, authenticated;

-- สิทธิ์ (ให้แอดมินก่อน · คนอื่นให้ที่ ⚙️ ตั้งค่าแอป → สิทธิ์ตามเมนู)
insert into public.erp_permissions (key, label, category, description, is_dangerous, sort_order) values
  ('mascot.view', 'ดูตัวละครขยับได้ (Mascot Studio)',        'ตัวละครขยับได้ (Mascot Studio)', 'เปิดดูตัวละคร ลองท่า และเก็บเป็นไฟล์', false, 2530),
  ('mascot.edit', 'สร้าง/แก้ตัวละครขยับได้ (Mascot Studio)', 'ตัวละครขยับได้ (Mascot Studio)', 'สร้าง แก้ บันทึก ลบ (กู้คืนได้) · ใส่ในร่างหน้าร้านต้องมีสิทธิ์เว็บร้านนั้นด้วย', false, 2535)
on conflict (key) do nothing;

insert into public.erp_role_permissions (role_key, permission_key) values
  ('admin', 'mascot.view'), ('admin', 'mascot.edit')
on conflict do nothing;

-- เมนู: แอปจัดการงาน (ถัดจาก Creative Studio)
insert into public.erp_menu_items (href, icon, label, label_en, section, app_keys, sort_order, section_order, permission_key, is_active, show_in_sidebar, show_in_launcher, app_overrides)
select '/tasks/mascot-studio', 'i:sparkles', 'ทำตัวละครขยับได้', 'Mascot Studio', s.section, s.app_keys, s.sort_order + 1, s.section_order, 'mascot.view', true, true, true, '{}'::jsonb
from public.erp_menu_items s
where s.href = '/tasks/studio' and not exists (select 1 from public.erp_menu_items where href = '/tasks/mascot-studio')
limit 1;
