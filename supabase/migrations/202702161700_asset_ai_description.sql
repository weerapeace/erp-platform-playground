-- AI อ่านรูปครั้งเดียว เก็บคำบรรยายไว้ใช้ซ้ำ (วางแผนแบบ Mass · เจ้าของอนุมัติ 2026-12-16)
-- เก็บบนแถวรูปเดิมในคลัง (assets) ไม่สร้างตารางใหม่ · ไม่ทับช่อง description ที่คนเขียนเอง
-- ไม่มีฟังก์ชันใหม่ (ไม่ต้อง revoke anon) · RLS ของ assets เดิมคุมอยู่แล้ว
alter table public.assets
  add column if not exists ai_description text,
  add column if not exists ai_described_at timestamptz,
  add column if not exists ai_described_model text;
comment on column public.assets.ai_description is 'คำบรรยายรูปที่ AI อ่านไว้ (ใช้ซ้ำในวางแผนแบบ Mass · อ่านใหม่ได้ด้วยมือ)';
