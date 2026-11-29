-- ↩️ รับของคืน & ออเดอร์ยกเลิก/คืน (/order-ops/returns · เจ้าของเลือก 2026-11-29: สต็อกแบบ A + ข้อเสนอ 1,2,3,4,5,7)
-- ใช้ตารางเดิม after_sales_cases (kind = 'return') — ไม่สร้างตารางใหม่ · ช่องใหม่ว่างได้ทั้งหมด ไม่กระทบข้อมูลเดิม
-- แบบ A = จดว่าได้คืนอะไร สภาพไหน ยังไม่เขียนสต็อก (BigSeller คุมสต็อกออนไลน์อยู่ · ERP ไม่เคยตัดตอนขาย)

alter table public.after_sales_cases
  add column if not exists return_items jsonb not null default '[]'::jsonb,   -- [{key, sku_id, sku_code, name, image_key, qty, ok, missing, damaged}]
  add column if not exists evidence jsonb not null default '{}'::jsonb,       -- {clips:[{local_id, station, size, duration_sec, mime, sha256, created_at}], photos:["sb:…"]}
  add column if not exists received_at timestamptz,
  add column if not exists received_by_name text,
  add column if not exists refund_ref text,                                   -- เลขคำขอคืนเงิน Shopee 15 หลัก (จากเมล)
  add column if not exists tracking_no text,
  add column if not exists platform_status text,                              -- สถานะบนร้านตอนรับคืน (เก็บไว้ดูย้อนหลัง)
  add column if not exists repair_case_id uuid references public.after_sales_cases(id) on delete set null;

-- 1 ออเดอร์ = งานคืนที่ยังไม่ลบได้ 1 ใบ (กันสแกนซ้ำแล้วได้ 2 ใบ)
create unique index if not exists after_sales_cases_return_order_uq
  on public.after_sales_cases (platform_order_id)
  where kind = 'return' and deleted_at is null and platform_order_id is not null;
create index if not exists after_sales_cases_refund_ref_idx on public.after_sales_cases (refund_ref) where refund_ref is not null;

-- สถานะ "รอของกลับ" (waiting) ใช้ช่อง status เดิม (text ไม่มี check) — กติกาอยู่ที่ lib/order-ops.ts RETURN_STATUS

-- ค่าตั้ง: เตือนเมื่อของยังไม่กลับเกิน X วัน (kind return_setting · label alert_days · value = จำนวนวัน)
alter table public.order_ops_options drop constraint if exists order_ops_options_kind_check;
alter table public.order_ops_options add constraint order_ops_options_kind_check
  check (kind in ('instruction_command','repair_topic','engrave_special','engrave_font','engrave_sku_type','engrave_sku_pos','command_choice','command_phrase','special_wrap','card_phrase',
                  'repair_resolution','return_type','return_reason','wait_phrase','return_setting'));
insert into public.order_ops_options (kind, label, value, sort_order)
select 'return_setting', 'alert_days', '10', 1
where not exists (select 1 from public.order_ops_options where kind = 'return_setting' and label = 'alert_days');

-- กฎที่เก็บไฟล์: รูปหลักฐานรับคืน → Supabase ส่วนตัว (มีชื่อ/ที่อยู่ลูกค้าบนกล่อง เปิดได้เฉพาะคนมีสิทธิ์)
insert into public.erp_storage_rules (rule_key, label, label_en, description, file_types, provider, allowed_providers, lock_reason, max_bytes, sort_order, is_active)
select 'return_evidence', 'รูปหลักฐานรับของคืน', 'Return unboxing photos',
       'รูปตอนแกะกล่องของคืน (หน้ารับคืน /order-ops/returns) · คลิปวิดีโอเก็บในเครื่องที่โต๊ะรับคืน',
       array['jpg', 'jpeg', 'png', 'webp'], 'supabase', array['supabase'],
       'เห็นชื่อ/ที่อยู่ลูกค้าบนกล่อง เปิดได้เฉพาะคนที่มีสิทธิ์งานหลังขาย', 10485760, 140, true
where not exists (select 1 from public.erp_storage_rules where rule_key = 'return_evidence');

-- เมนู: แอปขายออนไลน์ › งานขายออนไลน์
insert into public.erp_menu_items (href, icon, label, section, app_keys, sort_order, section_order, permission_key, is_active, show_in_sidebar, show_in_launcher)
select '/order-ops/returns', 'i:package-import', 'รับคืน & ยกเลิก', 'งานขายออนไลน์', array['marketplace'], 24, 20, 'order_ops.view', true, true, true
where not exists (select 1 from public.erp_menu_items where href = '/order-ops/returns');
