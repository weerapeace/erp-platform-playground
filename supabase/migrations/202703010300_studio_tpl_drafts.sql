-- Creative Studio — ดราฟต์ย่อยของเทมเพลต Photoshop (เจ้าของเลือกแบบ A + ข้อ 1–5 · 2027-01-02)
-- ตารางใหม่ล้วน ไม่แตะข้อมูลเดิม · กติกา lib/studio-tpl-drafts.ts · ผูกกับ "รหัส" เทมเพลต ออกรุ่นใหม่แล้วดราฟต์ยังอยู่
create table if not exists public.studio_tpl_drafts (
  id            uuid primary key default gen_random_uuid(),
  template_code text not null,
  name          text not null,
  data          jsonb not null,
  thumb         text,
  rev           integer not null default 1,
  created_by    uuid,
  updated_by    uuid,
  is_active     boolean not null default true,
  deleted_at    timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists studio_tpl_drafts_list_idx on public.studio_tpl_drafts (template_code, is_active, updated_at desc);
comment on table public.studio_tpl_drafts is 'งานที่แต่งค้างไว้ของเทมเพลต Photoshop ทั้งทีมเห็นและแก้ต่อได้ · rev = กันสองคนบันทึกทับกัน';
alter table public.studio_tpl_drafts enable row level security;
-- ไม่มี policy = เข้าผ่าน API (service role) เท่านั้น
revoke all on table public.studio_tpl_drafts from anon, authenticated;
