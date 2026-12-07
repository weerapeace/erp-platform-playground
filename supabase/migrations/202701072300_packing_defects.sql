-- ============================================================
-- 🧯 ของเสียหน้าแพ็ค (สเปก 7 ธ.ค. · docs/packing-station.md · กติกา lib/packing-defect)
--   • รหัสของเสีย D01… ใช้รายการเดียวกับ QC (qc_defect_reasons.code) — QC/แพ็ค/ปัญหารุ่น ใช้ชุดเดียว
--   • เคสของเสีย = after_sales_cases kind 'defect' (ศูนย์ออเดอร์ หลังการขาย เห็นด้วย) — ช่วงแรกจดอย่างเดียว ไม่ตัด/ย้ายสต๊อก
--   • เลขเคส DF-YYYYMM-0000 (ตัวรันเลขกลาง)
-- ============================================================

alter table public.qc_defect_reasons add column if not exists code text;
create unique index if not exists qc_defect_reasons_code_uq on public.qc_defect_reasons (code) where code is not null;

update public.qc_defect_reasons set code = 'D01' where code is null and name = 'หนังมีตำหนิ';
update public.qc_defect_reasons set code = 'D02' where code is null and name = 'เย็บไม่เรียบ';
update public.qc_defect_reasons set code = 'D03' where code is null and name = 'สีเพี้ยน';
update public.qc_defect_reasons set code = 'D04' where code is null and name = 'โครงไม่ได้ขนาด';
update public.qc_defect_reasons set code = 'D99' where code is null and name = 'อื่น ๆ';
insert into public.qc_defect_reasons (name, code, sort_order)
select v.name, v.code, v.sort_order from (values
  ('อะไหล่/หัวเข็มขัดเสีย', 'D05', 50),
  ('สลัก/ปักผิด', 'D06', 60),
  ('เสียหายจากขนส่ง', 'D07', 70)
) as v(name, code, sort_order)
where not exists (select 1 from public.qc_defect_reasons r where r.code = v.code or r.name = v.name);

alter table public.after_sales_cases drop constraint if exists after_sales_cases_kind_check;
alter table public.after_sales_cases add constraint after_sales_cases_kind_check
  check (kind = any (array['repair'::text, 'return'::text, 'problem'::text, 'defect'::text]));

alter table public.after_sales_cases
  add column if not exists case_no text,
  add column if not exists defect_code text,
  add column if not exists defect_reason_id uuid references public.qc_defect_reasons(id) on delete set null,
  add column if not exists found_at text,
  add column if not exists decision text,
  add column if not exists decision_note text,
  add column if not exists decided_at timestamptz,
  add column if not exists decided_by_name text,
  add column if not exists closed_at timestamptz,
  add column if not exists closed_by_name text,
  add column if not exists packing_session_id uuid references public.packing_sessions(id) on delete set null,
  add column if not exists order_action text,
  add column if not exists order_action_at timestamptz,
  add column if not exists order_action_by_name text,
  add column if not exists waitlist_id uuid references public.order_waitlist(id) on delete set null;

create index if not exists after_sales_cases_defect_idx on public.after_sales_cases (status, created_at desc) where kind = 'defect' and deleted_at is null;
create index if not exists after_sales_cases_defect_order_idx on public.after_sales_cases (platform_order_id) where kind = 'defect' and deleted_at is null;

insert into public.erp_numbering_rules (key, label, pattern, reset_policy, notes)
values ('pack_defect', 'เคสของเสีย (หน้าแพ็ค)', 'DF-{YYYYMM}-{0000}', 'monthly', 'ของเสียหน้าแพ็ค — lib/packing-defect')
on conflict (key) do nothing;
