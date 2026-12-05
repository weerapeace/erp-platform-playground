-- 🎨 Creative Studio รอบ 13 — Freepik เข้า Photoshop ตรง (เจ้าของอนุมัติล่วงหน้า 2026-12-05 ข้อ ค4)
--   1 แถว = ชิ้น Freepik 1 ชิ้นที่กด "ส่ง PS" · เก็บแค่ข้อมูล (ID · ชื่อ · ลิงก์รูปย่อของ Freepik · สิทธิ์ใช้ · สถานะ) ไม่เก็บไฟล์ใน R2
--   แผง ISG Studio ขอลิงก์ดาวน์โหลดใหม่ทุกครั้งตอนวาง (ลิงก์ Freepik หมดอายุได้) แล้ววางเป็นเลเยอร์ในเอกสารที่เปิดอยู่
--   ลบ = ถังขยะ (deleted_at) กู้คืนได้
create table if not exists public.studio_freepik_sends (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid references public.studio_projects(id) on delete set null,
  freepik_id    text not null,
  kind          text not null default 'icon' check (kind in ('icon', 'png')),
  title         text not null default '',
  thumb_url     text,
  page_url      text,
  author        text,
  license       text not null default 'unknown' check (license in ('free', 'premium', 'unknown')),
  status        text not null default 'queued' check (status in ('queued', 'placing', 'done', 'failed', 'cancelled')),
  requested_by  uuid,
  claimed_by    uuid,
  claimed_at    timestamptz,
  machine       text,
  error         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz
);
create index if not exists studio_freepik_sends_project_idx on public.studio_freepik_sends (project_id, created_at desc) where deleted_at is null;
create index if not exists studio_freepik_sends_queue_idx on public.studio_freepik_sends (requested_by, status) where deleted_at is null;
alter table public.studio_freepik_sends enable row level security;
-- ไม่มี policy = เข้าผ่าน API (service role) เท่านั้น
