-- 📌 แผนโปรโมท (รายการแผน) = แถวในตารางแคมเปญเดิม (ไม่สร้างตารางแผนตัวที่ 2 — กฎของกลาง)
-- สเปก content-posting-gaps ภาคผนวก 1 (รอบ 6) · เจ้าของเลือกแบบ A + ข้อ 1 2 3 4 6 (2026-12-07)
--   kind            campaign = แคมเปญใหญ่เดิม (12.12 ฯลฯ) · plan = แผนโปรโมทที่ AI/คนจด
--   parent_id       แผนย่อยอยู่ใต้แคมเปญใหญ่ (uuid ธรรมดา ไม่ใส่ FK — กัน embed PostgREST กำกวม)
--   goal            push_sales / launch / clear_stock / other
--   platforms       คีย์แพลตฟอร์ม (erp_creative_options kind=platform)
--   parent_sku_ids  รุ่นสินค้า (parent_skus_v2.id) หลายรุ่น
--   upcoming        รุ่นกำลังมา [{name, design_sheet_id, expected_date}]
--   post_target     จำนวนโพสต์ที่ตั้งเป้า (ไว้คิด x/y)
-- สถานะใช้ชุดเดิม: planning=วางแผน · active=กำลังทำ · done=จบแล้ว · cancelled=ข้าม
alter table public.erp_creative_campaigns
  add column if not exists kind text not null default 'campaign',
  add column if not exists parent_id uuid,
  add column if not exists goal text,
  add column if not exists platforms text[] not null default '{}',
  add column if not exists parent_sku_ids uuid[] not null default '{}',
  add column if not exists upcoming jsonb not null default '[]'::jsonb,
  add column if not exists post_target integer;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'erp_creative_campaigns_kind_chk') then
    alter table public.erp_creative_campaigns add constraint erp_creative_campaigns_kind_chk check (kind in ('campaign', 'plan'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'erp_creative_campaigns_goal_chk') then
    alter table public.erp_creative_campaigns add constraint erp_creative_campaigns_goal_chk check (goal is null or goal in ('push_sales', 'launch', 'clear_stock', 'other'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'erp_creative_campaigns_post_target_chk') then
    alter table public.erp_creative_campaigns add constraint erp_creative_campaigns_post_target_chk check (post_target is null or (post_target >= 0 and post_target <= 1000));
  end if;
end $$;

create index if not exists erp_creative_campaigns_kind_dates_idx on public.erp_creative_campaigns (kind, is_active, start_date);
create index if not exists erp_creative_campaigns_parent_idx on public.erp_creative_campaigns (parent_id) where parent_id is not null;
create index if not exists erp_creative_campaigns_skus_idx on public.erp_creative_campaigns using gin (parent_sku_ids);
