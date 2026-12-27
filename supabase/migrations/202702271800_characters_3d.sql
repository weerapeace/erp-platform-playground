-- 🧍 ตัวละคร 3D (/misc/characters · แอปงานอื่นๆ) — เจ้าของสั่ง 2026-12-27 (แบบ A คลังก่อน + เก็บลุค + ส่งรูปเข้าคลังไฟล์ · เฉพาะแอดมินก่อน)
-- character3d_looks = ลุคที่บันทึกไว้ 1 ตัว · look (jsonb) = ค่าที่ปรับ (lib/characters-3d.ts cleanLook) · thumb = รูปย่อ webp เล็ก ๆ
-- ลบ = ถังขยะก่อน (is_active=false + deleted_at) กู้คืนได้ · ลบถาวรได้เฉพาะของในถังขยะ · ลุคก่อนแก้เก็บใน audit log
-- RLS: เปิด ไม่มี policy = เข้าได้เฉพาะ service role ผ่าน API (/api/characters-3d/* — guardApi + audit) · คู่มือ docs/characters-3d.md

create table if not exists public.character3d_looks (
  id            uuid primary key default gen_random_uuid(),
  character_key text not null,
  name          text not null,
  look          jsonb not null default '{}'::jsonb,
  thumb         text,
  version       integer not null default 1,
  created_by    text,
  updated_by    text,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz
);
comment on table public.character3d_looks is 'ตัวละคร 3D: ลุคที่บันทึกไว้ · lib/characters-3d.ts · หน้า /misc/characters';
create index if not exists character3d_looks_updated_idx on public.character3d_looks (updated_at desc);
alter table public.character3d_looks enable row level security;
revoke all on public.character3d_looks from anon, authenticated;

insert into public.erp_permissions (key, label, category, description, is_dangerous, sort_order) values
  ('characters3d.view', 'ดูตัวละคร 3D',         'ตัวละคร 3D', 'เปิดคลังตัวละคร 3D ลองปรับ และถ่ายรูป', false, 2540),
  ('characters3d.edit', 'บันทึก/ลบตัวละคร 3D', 'ตัวละคร 3D', 'บันทึก เปลี่ยนชื่อ ทำสำเนา ลบ (กู้คืนได้)', false, 2545)
on conflict (key) do nothing;
insert into public.erp_role_permissions (role_key, permission_key) values
  ('admin', 'characters3d.view'), ('admin', 'characters3d.edit')
on conflict do nothing;

insert into public.erp_menu_items (href, icon, label, label_en, section, app_keys, sort_order, section_order, permission_key, is_active, show_in_sidebar, show_in_launcher, app_overrides)
select '/misc/characters', 'i:user', 'ตัวละคร 3D', '3D characters', 'งานอื่นๆ', array['misc'], 13, 85, 'characters3d.view', true, true, true, '{}'::jsonb
where not exists (select 1 from public.erp_menu_items where href = '/misc/characters');
