-- เทรนด์: คำค้น Pinterest ของหมวดย่อย (หลายคำ) — พนักงานกดคำแล้วเปิดหน้าค้นหา Pinterest
-- เพิ่มช่องใหม่อย่างเดียว ข้อมูลเดิมไม่ถูกแก้ · เริ่มจากว่าง
alter table public.erp_trend_themes add column if not exists search_terms text[] not null default '{}';
comment on column public.erp_trend_themes.search_terms is 'คำค้น Pinterest ของหมวด (สูงสุด 20 คำ · กรอง/ตัดซ้ำที่ lib/trend-themes.ts cleanSearchTerms)';
