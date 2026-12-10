-- ข้อมูลจากตัวนำเข้า (เก็บตอนเปิดไฟล์ในตัวแก้ไข) — ใช้กรองในคลัง "มีเส้นตัด" / "ฟอนต์ขาด" + เตือนในกล่องใบสั่งขาย
-- เพิ่มอย่างเดียว · null = ยังไม่เคยเปิดตรวจ
alter table public.erp_vector_files
  add column if not exists has_cut_line boolean,
  add column if not exists missing_fonts text[],
  add column if not exists live_text_count integer,
  add column if not exists import_checked_at timestamptz;

comment on column public.erp_vector_files.has_cut_line is 'มีเส้นตัด (สี spot/เลเยอร์ชื่อ CutContour, Thru-cut, Die line, เส้นตัด ฯลฯ · PLT = จริงเสมอ) · null = ยังไม่ตรวจ';
comment on column public.erp_vector_files.missing_fonts is 'ชื่อฟอนต์ที่ไม่มีในคลังและยังไม่ได้เลือกแทน ตอนเปิดล่าสุด · null = ยังไม่ตรวจ';
comment on column public.erp_vector_files.live_text_count is 'จำนวนข้อความที่ยังเป็นตัวอักษร (ยังไม่แปลงเป็นเส้น) · null = ยังไม่ตรวจ';

create index if not exists erp_vector_files_has_cut_line_idx on public.erp_vector_files (has_cut_line) where deleted_at is null and has_cut_line;
create index if not exists erp_vector_files_missing_fonts_idx on public.erp_vector_files ((cardinality(missing_fonts))) where deleted_at is null and cardinality(missing_fonts) > 0;
