-- หน้าแบรนด์แบบการ์ด (2026-12-10): ชื่ออังกฤษ (กฎ 2 ภาษา) + ลำดับการ์ดที่ลากเรียงเอง
alter table public.brands add column if not exists name_en text, add column if not exists sort_order integer;
update public.brands b set sort_order = s.rn from (select id, row_number() over (order by name) * 10 as rn from public.brands) s where s.id = b.id and b.sort_order is null;
