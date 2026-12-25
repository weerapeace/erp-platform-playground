-- สตูดิโอขยับรูปวาด (/marketing/puppet) — ที่เก็บงานกลาง เปิดได้ทุกเครื่อง (เจ้าของสั่ง 2026-12-25 "ทำที่เก็บกลางเลย")
--   1 แถว = 1 ตัวละคร · doc = ชั้น/กระดูก/จังหวะ (lib/puppet2d/types.ts PuppetDoc) · images = {รหัสรูปใน doc: คีย์ R2 โฟลเดอร์ puppet/}
--   rev = เลขรอบบันทึก กันบันทึกทับกันเมื่อเปิด 2 เครื่อง · ลบแบบเก็บไว้ก่อน (deleted_at)
-- RLS เปิด ไม่มี policy → อ่าน/เขียนผ่าน API (service role) เท่านั้น · สิทธิ์ tasks.view / tasks.edit · audit ลง audit_logs
CREATE TABLE IF NOT EXISTS public.erp_puppet_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  doc jsonb NOT NULL,
  images jsonb NOT NULL DEFAULT '{}'::jsonb,
  thumb text,
  rev int NOT NULL DEFAULT 1,
  created_by uuid, created_by_name text,
  updated_by uuid, updated_by_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  deleted_by uuid, deleted_by_name text
);
CREATE INDEX IF NOT EXISTS idx_puppet_projects_updated ON public.erp_puppet_projects (updated_at DESC) WHERE deleted_at IS NULL;
ALTER TABLE public.erp_puppet_projects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.erp_puppet_projects FROM anon, authenticated;
