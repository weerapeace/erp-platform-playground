-- บริษัทตั้งต้นของแอปพนักงาน (ใบขายในแอปตั้งบริษัท + กรองให้) — ว่าง = บริษัทตั้งต้นของระบบ
alter table public.erp_app_groups add column if not exists company_code text;
comment on column public.erp_app_groups.company_code is 'บริษัทตั้งต้นของแอป (companies.company_code) — หน้าใบขายในแอปนี้ตั้งบริษัท/กรองให้ · ว่าง = ใช้บริษัทตั้งต้นของระบบ';
