-- จ่ายงานเหมา รอบ 3 (2026-12-11): ป๊อปเลือกงานแบบไอคอนใหญ่ + ตั้งค่างาน (ไอคอน · ชื่ออังกฤษ · ตัวคูณจำนวนเริ่มต้น)
alter table public.piecework_jobs add column if not exists icon text;
alter table public.piecework_jobs add column if not exists name_en text;
alter table public.piecework_jobs add column if not exists default_multiplier numeric not null default 1;
-- ไอคอนขยับตั้งต้นของ 6 งานเดิม (เฉพาะที่ยังไม่มีไอคอน)
update public.piecework_jobs set icon = case name
  when 'พับชั้น' then 'a:sc-fold' when 'จั้มตอก' then 'a:sc-rivet' when 'เย็บ' then 'a:sc-needle'
  when 'เย็บรอบใบ' then 'a:sc-seam' when 'ติดดาว' then 'a:sc-star' when 'ยัดนุ่น' then 'a:sc-stuff' end
where icon is null and name in ('พับชั้น','จั้มตอก','เย็บ','เย็บรอบใบ','ติดดาว','ยัดนุ่น');
