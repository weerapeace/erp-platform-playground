-- 🎨 Creative Studio รอบ 10 — คลังข้อความแบนเนอร์ + ดาว (เจ้าของอนุมัติตาราง 2026-12-05)
--   ชุดข้อความที่ AI เขียน (หรือคนแก้) แล้วกด "เก็บ" → ใช้ซ้ำกับแบบร่างอื่นของแบรนด์เดียวกัน
--   starred = ชุดที่ชอบ → ใส่เป็นตัวอย่างใน prompt ครั้งหน้า (AI เขียนแนวเดียวกัน)
--   values = { headline, subhead, price, cta, pill, textbar, text } ตามชนิดช่อง (ไม่ผูกกับแบบร่าง)
--   ลบ = ถังขยะ (deleted_at) · กู้คืนได้
create table if not exists public.studio_copy_sets (
  id          uuid primary key default gen_random_uuid(),
  brand_id    uuid,
  project_id  uuid references public.studio_projects(id) on delete set null,
  lang        text not null default 'th',
  tone        text not null default 'luxury',
  values      jsonb not null,
  starred     boolean not null default false,
  note        text not null default '',
  created_by  uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
create index if not exists studio_copy_sets_brand_idx on public.studio_copy_sets (brand_id, created_at desc) where deleted_at is null;
alter table public.studio_copy_sets enable row level security;
-- ไม่มี policy = เข้าผ่าน API (service role) เท่านั้น
