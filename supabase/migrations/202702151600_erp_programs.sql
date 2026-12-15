-- โปรแกรมให้ดาวน์โหลด (/admin/downloads) + ส่งให้พนักงาน (/my-programs) — เจ้าของเลือกแบบ B + ข้อเสนอ 1,2,3,5,6,7 (2026-12-15)
-- ทำไมเป็นตารางใหม่ ไม่ใช่ ui_config: ประวัติการส่งต้องอ้างถึงโปรแกรมทีละตัว (program_id) · แก้/ซ่อน/ลบทีละตัว + audit รายตัว
-- RLS เปิด ไม่มี policy · เข้าผ่าน API (service role) เท่านั้น — คู่มือ docs/downloads-page.md

create table if not exists public.erp_programs (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'download' check (kind in ('download','nas')),
  name text not null,
  name_en text,
  description text,
  description_en text,
  url text,                       -- ไฟล์บนเว็บ ERP (เช่น /downloads/chat-capture.zip)
  nas_path text,                  -- ที่อยู่บน NAS (เช่น Z:\Assets\[99] Programs\Louis Batch)
  platform text,                  -- Windows / Chrome / Photoshop …
  version text,
  updated_on date,
  howto text,                     -- วิธีใช้สั้น ๆ (ไทย)
  howto_en text,
  howto_url text,                 -- ลิงก์หน้าใน ERP ที่ใช้ร่วม (ไม่บังคับ)
  desktop_app text,               -- ชื่อใน DESKTOP_APPS (lib/desktop-link) → นับคนที่เชื่อมบัญชีแล้ว
  verified boolean not null default false,   -- false = ข้อมูลตั้งต้นจากบันทึกเก่า ยังไม่มีคนยืนยัน
  sort_order int not null default 100,
  hidden boolean not null default false,
  deleted_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.erp_program_sends (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.erp_programs(id) on delete cascade,
  batch_id uuid not null,
  user_id uuid not null,
  sent_by uuid,
  message text,
  channels text[] not null default '{}',
  line_sent boolean not null default false,
  sent_at timestamptz not null default now(),
  opened_at timestamptz,
  reminded_at timestamptz,
  remind_count int not null default 0
);
create index if not exists erp_program_sends_program_idx on public.erp_program_sends(program_id, user_id);
create index if not exists erp_program_sends_user_idx on public.erp_program_sends(user_id);

alter table public.erp_programs enable row level security;
alter table public.erp_program_sends enable row level security;
revoke all on public.erp_programs from anon, authenticated;
revoke all on public.erp_program_sends from anon, authenticated;

-- ข้อมูลตั้งต้น (ที่อยู่ NAS ตรวจกับ Z: แล้ว 2026-12-15 · ยังติ๊ก "ยืนยันแล้ว" ไม่ได้จนกว่าแอดมินดูเอง)
insert into public.erp_programs (kind, name, name_en, description, description_en, url, nas_path, platform, version, updated_on, howto, howto_en, howto_url, desktop_app, sort_order)
select * from (values
  ('download','แคปแชท ERP','Chat Capture','กดปุ่มลัด ลากเลือกแชทลูกค้า → ส่งเข้า ERP เป็นคำสั่งพิเศษ (AI อ่านให้)','Hotkey: drag over a customer chat → sent to ERP as a special order (AI reads it)',
   '/downloads/chat-capture.zip',null,'Windows','1.0.0','2026-12-15'::date,
   E'1. ดาวน์โหลด แตกไฟล์ zip\n2. เปิด ChatCapture.exe → กด "เชื่อม ERP" แล้วกดอนุญาตในเบราว์เซอร์\n3. กดปุ่มลัด แล้วลากเลือกส่วนแชท → ตรวจในหน้าคำสั่งพิเศษ',
   E'1. Download and unzip\n2. Open ChatCapture.exe → "Link ERP" and allow in the browser\n3. Press the hotkey, drag over the chat → check it on the special-orders page',
   '/order-ops/instructions','Chat Capture',10),
  ('download','ส่วนเสริม Chrome ปกหนังสือ','Book cover Chrome extension','หาปกหนังสือจากเว็บร้าน แล้วส่งเข้าคลังหนังสือ','Finds book covers on shop sites and sends them to the book library',
   '/downloads/book-cover-extension.zip',null,'Chrome',null,null,
   E'1. ดาวน์โหลด แตกไฟล์ zip\n2. Chrome → chrome://extensions → เปิด Developer mode → Load unpacked เลือกโฟลเดอร์\n3. หน้าคลังหนังสือ → ปุ่มส่วนเสริม → คัดลอกรหัสจับคู่ไปวาง',
   E'1. Download and unzip\n2. Chrome → chrome://extensions → Developer mode → Load unpacked, pick the folder\n3. Book library → Extension button → copy the pairing code into it',
   '/book-library',null,20),
  ('download','ตัวเปิดโฟลเดอร์ (ติดตั้งครั้งเดียว)','Folder opener (install once)','ทำให้ปุ่ม "เปิดโฟลเดอร์" ในเว็บ ERP เปิด File Explorer ได้ทันที','Lets "Open folder" buttons in ERP open File Explorer directly',
   '/erp-open-folder.reg',null,'Windows',null,null,
   E'1. ดาวน์โหลด แล้วดับเบิลคลิกไฟล์ .reg → กด Yes\n2. กลับมากดปุ่ม "เปิดโฟลเดอร์" ในเว็บ ERP ได้เลย',
   E'1. Download, double-click the .reg file → Yes\n2. "Open folder" buttons in ERP now work',
   null,null,30),
  ('nas','Louis Batch','Louis Batch','แต่งรูปสินค้าเป็นชุด (Photoshop)','Batch-edit product photos (Photoshop)',
   null,E'Z:\\Assets\\[99] Programs\\Louis Batch','Windows','1.0.24',null,
   E'1. เปิดโฟลเดอร์ → รัน "Louis Batch Setup" (หรือแตกไฟล์ portable)\n2. ในโปรแกรมกด "เชื่อม ERP"',E'1. Open the folder → run "Louis Batch Setup" (or unzip the portable)\n2. Press "Link ERP" in the app',
   null,'Louis Batch',110),
  ('nas','Nesting Helper','Nesting Helper','ช่วยจัดเรียงงานพิมพ์','Helps arrange print layouts',
   null,E'Z:\\Assets\\[99] Programs\\Nesting Helper','Windows',null,null,E'เปิดโฟลเดอร์แล้วรันโปรแกรม','Open the folder and run the app','/tasks/nesting',null,120),
  ('nas','ERP File Sorter','ERP File Sorter','ลากโฟลเดอร์ไฟล์มาวาง → แยกเข้าที่ตามกติกา','Drop a folder → files are sorted into place',
   null,E'Z:\\Assets\\[99] Programs\\ERP File Sorter','Windows',null,null,E'เปิดโฟลเดอร์แล้วรันไฟล์ .bat','Open the folder and run the .bat file',null,null,130),
  ('nas','Create Folder Tool','Create Folder Tool','สร้างโฟลเดอร์สินค้าใหม่ตามแบบมาตรฐาน','Creates a new-product folder set',
   null,E'Z:\\Work In Process\\[01] New Product','Windows',null,null,E'เปิดโฟลเดอร์ → ดับเบิลคลิก "Create Folder Tool (Launch)"','Open the folder → double-click "Create Folder Tool (Launch)"',null,null,140),
  ('nas','Louis Web Export / Cutout','Louis Web Export / Cutout','ส่งออกรูปขึ้นเว็บ + ไดคัทเงา','Export images for the web + cutout shadow',
   null,E'Z:\\Assets\\[99] Programs\\louis-web-export','Photoshop',null,null,E'เปิดโฟลเดอร์แล้วทำตามไฟล์อ่านก่อน','Open the folder and follow the readme',null,null,150),
  ('nas','Pattern Block Studio','Pattern Block Studio','ทำแพทเทิร์นบล็อก','Pattern block maker',
   null,E'Z:\\Assets\\[99] Programs\\Pattern Block Studio','Windows',null,null,E'เปิดโฟลเดอร์แล้วรันโปรแกรม','Open the folder and run the app',null,null,160),
  ('nas','แผงเสริม Photoshop','Photoshop panels','แผงเครื่องมือ Louis ใน Photoshop','Louis tool panels for Photoshop',
   null,E'Z:\\Assets\\[99] Programs\\louis-panels','Photoshop',null,null,E'เปิดโฟลเดอร์แล้วติดตั้งตามไฟล์อ่านก่อน','Open the folder and install per the readme',null,null,170)
) v(kind,name,name_en,description,description_en,url,nas_path,platform,version,updated_on,howto,howto_en,howto_url,desktop_app,sort_order)
where not exists (select 1 from public.erp_programs);
