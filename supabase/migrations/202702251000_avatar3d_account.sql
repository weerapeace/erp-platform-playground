-- ตัวละคร 3D เก็บกับบัญชี + ใช้เป็นรูปโปรไฟล์ (เจ้าของเลือก 2026-12-24) — docs/avatar-3d.md
--   avatar3d_items            ของแต่ละคน: ตัวที่แต่งอยู่ · ตัวละครของฉัน · ลุคแต่งหน้า · ชุดผม · ชิ้นที่นำเข้า · โลโก้กระเป๋า
--     rev        รุ่น (+1 ทุกครั้งที่บันทึก) กันสองเครื่องบันทึกทับกันเงียบ ๆ
--     file_*     ไฟล์ของชิ้นที่นำเข้า อยู่ใน R2 avatar3d/<ผู้ใช้>/<file_up>/<ก้อน>.bin (≤ 10 MB ต่อชิ้น · ≤ 100 MB ต่อคน)
--     deleted_at ถังขยะ 30 วัน เอาคืนได้
--   user_profiles.avatar_3d   รูปโปรไฟล์จากตัวละคร 3D: ใช้อยู่ไหม · ครอป/มุม · ไฟล์รูป 3 ขนาด · รูปเดิมที่จะกลับไปใช้
-- เพิ่มใหม่อย่างเดียว ไม่แก้/ลบข้อมูลเดิม · อ่าน/เขียนผ่าน /api/avatar-3d เท่านั้น (กรองเฉพาะของคนที่ล็อกอิน)
-- ถอดออก: drop table public.avatar3d_items; alter table public.user_profiles drop column avatar_3d;
create table public.avatar3d_items (
  user_id uuid not null references public.user_profiles(id) on delete cascade,
  id text not null check (id ~ '^[A-Za-z0-9][A-Za-z0-9_-]{2,39}$'),
  kind text not null check (kind in ('look', 'slot', 'makeup', 'hair', 'piece', 'logo')),
  name text,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  rev integer not null default 1,
  bytes integer not null default 0 check (bytes >= 0),
  file_up text,
  file_parts smallint,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.avatar3d_items enable row level security;
revoke all on public.avatar3d_items from anon, authenticated;

alter table public.user_profiles add column if not exists avatar_3d jsonb;
