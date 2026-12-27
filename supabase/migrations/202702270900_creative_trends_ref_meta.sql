-- เทรนด์: หมวด · โน้ต · ลิงก์ที่มา ของรูปอ้างอิงแต่ละรูป — { r2_key: { cat, note, link } }
alter table public.erp_creative_trends add column if not exists ref_meta jsonb not null default '{}'::jsonb;
comment on column public.erp_creative_trends.ref_meta is 'ข้อมูลต่อรูปอ้างอิง { r2_key: { cat: color|shape|material|pattern|layout, note, link } }';
