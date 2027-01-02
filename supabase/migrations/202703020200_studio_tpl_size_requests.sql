-- ยังไม่ได้รัน: เจ้าของยังไม่อนุญาตให้เพิ่มตาราง (2027-01-02) · ระหว่างนี้หน้าเว็บเก็บคำขอไว้ในเบราว์เซอร์แทน
-- Creative Studio — คำขอขนาดเพิ่มของเทมเพลต Photoshop · ตารางใหม่ล้วน ไม่แตะข้อมูลเดิม · กติกา lib/studio-size-requests.ts
create table if not exists public.studio_tpl_size_requests (
  id               uuid primary key default gen_random_uuid(),
  template_code    text not null,
  size_key         text not null,
  status           text not null default 'open' check (status in ('open','done','cancelled')),
  requested_by     uuid not null,
  done_at          timestamptz,
  done_template_id uuid,
  created_at       timestamptz not null default now()
);
create unique index if not exists studio_tpl_size_requests_open_uq on public.studio_tpl_size_requests (template_code, size_key, requested_by) where status = 'open';
comment on table public.studio_tpl_size_requests is 'ทีมกดขอขนาดเพิ่มของเทมเพลต Photoshop · ผูกกับรหัสเทมเพลต · เปิดใช้รุ่นที่มีขนาดนั้นแล้วปิดเอง + แจ้งคนขอ';
alter table public.studio_tpl_size_requests enable row level security;
-- ไม่มี policy = เข้าผ่าน API (service role) เท่านั้น
revoke all on table public.studio_tpl_size_requests from anon, authenticated;
