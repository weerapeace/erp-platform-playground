-- 🎨 Creative Studio รอบ 9 — เก็บผล "AI อ่านรูป" ทุกครั้ง (เจ้าของอนุมัติตาราง 2026-12-05)
--   ใช้ 2 เรื่อง: ① เทียบผล AI เดิมกับที่คนแก้ (สรุปว่าแก้อะไรบ่อยสุด)  ② เทียบโมเดล (อ่านรูปเดิมซ้ำด้วยรุ่นอื่น แล้วเลือกผลที่ชอบ)
--   chosen = ผลที่ใช้อยู่ในรูปนั้น (1 แถวต่อรูป) · ผลที่ไม่ได้เลือกเก็บไว้ดูย้อนหลัง
create table if not exists public.studio_ref_reads (
  id          uuid primary key default gen_random_uuid(),
  ref_id      uuid not null references public.studio_references(id) on delete cascade,
  model       text,
  result      jsonb not null,
  cost_thb    numeric(10,2) not null default 0,
  chosen      boolean not null default false,
  created_by  uuid,
  created_at  timestamptz not null default now()
);
create index if not exists studio_ref_reads_ref_idx on public.studio_ref_reads (ref_id, created_at desc);
create unique index if not exists studio_ref_reads_one_chosen on public.studio_ref_reads (ref_id) where chosen;
alter table public.studio_ref_reads enable row level security;
-- ไม่มี policy = เข้าผ่าน API (service role) เท่านั้น

-- ต้นแบบ: ผลอ่านที่มีอยู่แล้ว (ไม่มีผลดิบก่อนคนแก้ → ใช้ผลปัจจุบันเป็นจุดเริ่มนับ · การแก้หลังจากนี้จึงจะถูกจด)
insert into public.studio_ref_reads (ref_id, model, result, cost_thb, chosen, created_by, created_at)
select r.id, r.ai_model, r.ai_result, coalesce(r.ai_cost_thb, 0), true, r.created_by, coalesce(r.ai_read_at, r.created_at)
from public.studio_references r
where r.ai_result is not null and r.ai_read_at is not null
  and not exists (select 1 from public.studio_ref_reads x where x.ref_id = r.id);
