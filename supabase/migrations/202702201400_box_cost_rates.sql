-- 💰 Box Studio รอบ 4 — ตารางราคาที่ผู้ใช้กรอกเอง (คิดต้นทุนกล่อง: กระดาษ · พิมพ์ · ปั๊ม · บล็อก · ปะกาว · เผื่อเสีย)
--
-- เจ้าของเลือก 2026-12-20 (widget รอบ 4: แบบ A + ตารางราคา R1 หน้าข้อมูลหลัก + ข้อเสนอ 1, 2, 3)
-- ทำไมต้องเป็นตารางใหม่: ยังไม่มีตารางไหนเก็บราคา "ต่อแผ่น/ต่อเมตรเส้นบล็อก/ต่อล็อต" ของงานกล่อง และยังไม่เชื่อมระบบจัดซื้อ
--   (ราคาซื้อจริงในระบบจัดซื้อเป็นราคาต่อหน่วยสินค้า ไม่ใช่ค่าจ้างร้านพิมพ์/ปั๊ม/ทำบล็อก)
-- 1 แถว = 1 ราคา · kind = หน่วยคิดเงิน (lib/box-costing.ts RATE_KINDS) · material ว่าง = ใช้ได้ทุกวัสดุ · กระดาษต้องมีขนาดแผ่น
-- ข้อมูลอ่อนไหว: ดู = box_studio.cost_view · แก้ = box_studio.cost_edit · RLS เปิดไม่มี policy = อ่าน/เขียนผ่าน API เท่านั้น (/api/box-studio/rates · guardApi + audit)
-- ลบ = เก็บไว้ก่อน (is_active=false + deleted_at) กู้คืนได้ · ลบถาวรได้จากหน้าตารางราคา (ยืนยันก่อน)

create table if not exists public.box_cost_rates (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('paper','print','print_setup','diecut','diecut_setup','block_cut','block_crease','glue','spoilage')),
  name        text not null,
  name_en     text,
  material    text,
  sheet_w     numeric(8,2),
  sheet_h     numeric(8,2),
  price       numeric(14,4) not null default 0 check (price >= 0),
  note        text,
  sort_order  integer not null default 100,
  is_active   boolean not null default true,
  deleted_at  timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
comment on table public.box_cost_rates is 'Box Studio: ตารางราคาคิดต้นทุนกล่อง (กรอกเอง) · lib/box-costing.ts · หน้า /misc/box-studio/rates';
create index if not exists box_cost_rates_kind_idx on public.box_cost_rates (kind, is_active, sort_order);

alter table public.box_cost_rates enable row level security;
revoke all on public.box_cost_rates from anon, authenticated;

insert into public.erp_permissions (key, label, category, description, is_dangerous, sort_order) values
  ('box_studio.cost_view', 'ดูต้นทุนกล่อง (Box Studio)', 'ออกแบบกล่อง (Box Studio)', 'เห็นตัวเลขต้นทุนในแท็บจัดแผ่น · ต้นทุน และเปิดดูตารางราคา', false, 2510),
  ('box_studio.cost_edit', 'แก้ตารางราคากล่อง (Box Studio)', 'ออกแบบกล่อง (Box Studio)', 'เพิ่ม แก้ ลบ ราคากระดาษ/พิมพ์/ปั๊ม/บล็อก/ปะกาว/เผื่อเสีย', false, 2515)
on conflict (key) do nothing;

insert into public.erp_role_permissions (role_key, permission_key) values
  ('admin', 'box_studio.cost_view'), ('admin', 'box_studio.cost_edit')
on conflict do nothing;
