-- หน้ารีวิวสินค้า (ทุกร้าน) /order-ops/reviews — เจ้าของเลือก 2026-12-01 (แบบในตัวอย่าง + ข้อเสนอ 1, 2, 3, 6)
-- ใช้ตารางรีวิวเดิม marketing_reviews (ไม่สร้างตารางที่ 2) — เพิ่มช่องว่า "ใครตอบ ตอบด้วยอะไร" + ร่างจากกฎ (โหมดทดลอง) + ป้ายปัญหาที่ AI อ่าน
-- ปัญหาของสินค้า = parent_sku_issues ตัวเดิม (ตัวเดียวกับที่ฝ่ายผลิต/QC เห็น) — เพิ่ม review_ids (นับครั้ง "จากรีวิว ×n" เหมือน case_ids)
-- ทุกช่องใหม่ = เพิ่มอย่างเดียว ไม่เปลี่ยน/ลบของเดิม · ตัว cron ดึงรีวิวเดิมไม่ได้เขียนช่องเหล่านี้ (upsert เฉพาะช่องที่ส่ง) → ไม่ทับกัน

alter table public.marketing_reviews
  add column if not exists reply_source    text,          -- manual | template | ai | auto | bulk (null = ตอบจากที่อื่น เช่น แอป Shopee / BigSeller)
  add column if not exists replied_by      uuid,
  add column if not exists replied_by_name text,
  add column if not exists reply_error     text,          -- ส่งไม่ผ่านครั้งล่าสุด (ภาษาคน)
  add column if not exists draft_reply     text,          -- ร่างคำตอบ (กฎโหมดทดลอง / ร่างที่พนักงานพิมพ์ค้างไว้) — ยังไม่ส่งถึงลูกค้า
  add column if not exists draft_rule      text,          -- id กฎที่ร่าง (null = คนพิมพ์)
  add column if not exists draft_at        timestamptz,
  add column if not exists ai_tags         jsonb,         -- ปัญหาที่ AI อ่านได้จากรีวิวนี้ ["รูเข็มขัดใหญ่", …] · [] = อ่านแล้วไม่มีปัญหา · null = ยังไม่อ่าน
  add column if not exists ai_tagged_at    timestamptz;

create index if not exists marketing_reviews_open_idx on public.marketing_reviews (platform, created_at_shop desc) where reply is null;

alter table public.parent_sku_issues
  add column if not exists review_ids jsonb not null default '[]'::jsonb;

-- สิทธิ์ใหม่ 3 ตัว (ค่าเริ่ม: admin + manager · ตำแหน่งอื่นเจ้าของติ๊กเองที่หน้าสิทธิ์)
insert into public.erp_permissions (key, label, category, description, is_dangerous, sort_order) values
 ('reviews.view',     'ดูรีวิวสินค้า',          'รีวิวสินค้า (Reviews)', 'เปิดหน้ารีวิวทุกร้าน · ดูสรุปปัญหาที่ลูกค้าบ่น', false, 2450),
 ('reviews.reply',    'ตอบรีวิวบนร้าน',         'รีวิวสินค้า (Reviews)', 'ส่งคำตอบขึ้นร้านจริง (ลูกค้าเห็นทันที · Shopee ตอบได้ครั้งเดียว แก้/ลบไม่ได้) · ให้ AI ร่าง · จดเป็นปัญหาของสินค้า', true, 2451),
 ('reviews.settings', 'ตั้งค่าตอบรีวิวอัตโนมัติ', 'รีวิวสินค้า (Reviews)', 'สร้าง/แก้/ลบกฎตอบอัตโนมัติ · เปิดโหมดทดลอง/ตอบจริง', true, 2452)
on conflict (key) do nothing;

insert into public.erp_role_permissions (role_key, permission_key) values
 ('admin','reviews.view'),   ('admin','reviews.reply'),   ('admin','reviews.settings'),
 ('manager','reviews.view'), ('manager','reviews.reply'), ('manager','reviews.settings')
on conflict do nothing;

-- เมนู: แอป "ช่องทางขาย" หมวดงานขายออนไลน์ (ถัดจากแชทลูกค้า)
insert into public.erp_menu_items (section, section_order, sort_order, icon, label, href, show_in_sidebar, show_in_launcher, permission_key, is_active, app_keys)
select 'งานขายออนไลน์', 20, 82, 'i:message-star', 'รีวิวสินค้า', '/order-ops/reviews', true, true, 'reviews.view', true, array['marketplace']
where not exists (select 1 from public.erp_menu_items where href = '/order-ops/reviews');
