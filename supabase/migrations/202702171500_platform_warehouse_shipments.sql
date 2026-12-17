-- คลังของแพลตฟอร์ม (Shopee ก่อน · Lazada/TikTok ใช้โครงเดียวกันทีหลัง) + ใบส่งของไปฝากคลังแพลตฟอร์ม
-- เจ้าของเลือก 2026-12-17 (รอบ 1): แท็บ "คลัง Shopee" ในหน้าสต็อกขายออนไลน์
--   คลัง = แถวใน erp_playground_warehouses เดิม (ledger กลางเดิม ไม่มีระบบสต็อกตัวที่ 2)
--     platform_code = ร้านเจ้าของคลัง · platform_role = stock (ของที่ฝากอยู่) / transit (ส่งออกจากเราแล้ว รอแพลตฟอร์มรับ)
--   ใบส่งของ: draft → shipped (โอนคลังต้นทาง → ระหว่างทาง) → received (ระหว่างทาง → คลังแพลตฟอร์ม · ส่วนที่ขาดตัดออกจากระหว่างทาง)
--     ยกเลิกใบที่ส่งแล้ว = โอนระหว่างทางกลับคลังต้นทาง · ลบ = เก็บลงถังขยะ (deleted_at) กู้คืนได้

alter table public.erp_playground_warehouses
  add column if not exists platform_code text,
  add column if not exists platform_role text;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'erp_playground_warehouses_platform_role_chk') then
    alter table public.erp_playground_warehouses
      add constraint erp_playground_warehouses_platform_role_chk check (platform_role is null or platform_role in ('stock','transit'));
  end if;
end $$;

insert into public.erp_playground_warehouses (code, name, branch, kind, active, platform_code, platform_role, note)
values
  ('WH-SHOPEE', 'คลัง Shopee (ฝากขาย)', 'Shopee', 'sales', true, 'shopee', 'stock', 'ของที่ฝากไว้คลัง Shopee · ขายได้เฉพาะทาง Shopee · Shopee เป็นคนแพ็คส่ง'),
  ('WH-SHOPEE-TRANSIT', 'ระหว่างทางไปคลัง Shopee', 'Shopee', 'sales', true, 'shopee', 'transit', 'ส่งออกจากเราแล้ว รอ Shopee ยืนยันรับ')
on conflict (code) do update set platform_code = excluded.platform_code, platform_role = excluded.platform_role;

create table if not exists public.platform_wh_shipments (
  id uuid primary key default gen_random_uuid(),
  doc_no text not null unique,
  platform_code text not null default 'shopee',
  from_warehouse_id uuid not null references public.erp_playground_warehouses(id),
  status text not null default 'draft' check (status in ('draft','shipped','received','cancelled')),
  ref_no text,
  note text,
  shipped_at timestamptz,
  received_at timestamptz,
  cancelled_at timestamptz,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists platform_wh_shipments_list_idx on public.platform_wh_shipments (platform_code, created_at desc);

create table if not exists public.platform_wh_shipment_lines (
  id uuid primary key default gen_random_uuid(),
  shipment_id uuid not null references public.platform_wh_shipments(id) on delete cascade,
  sku_id uuid not null,
  qty numeric not null check (qty > 0),
  received_qty numeric check (received_qty is null or received_qty >= 0),
  note text,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists platform_wh_shipment_lines_shipment_idx on public.platform_wh_shipment_lines (shipment_id);
create index if not exists platform_wh_shipment_lines_sku_idx on public.platform_wh_shipment_lines (sku_id);

-- อ่าน/เขียนผ่าน API ฝั่ง server เท่านั้น (service role) — ไม่เปิดให้เบราว์เซอร์แตะตรง
alter table public.platform_wh_shipments enable row level security;
alter table public.platform_wh_shipment_lines enable row level security;
revoke all on public.platform_wh_shipments from anon, authenticated;
revoke all on public.platform_wh_shipment_lines from anon, authenticated;

insert into public.erp_numbering_rules (key, label, pattern, reset_policy, current_value, notes, active)
values ('platform_wh_shipment', 'ใบส่งของไปคลังแพลตฟอร์ม (Shopee ฯลฯ)', 'WHS-{YYYY}{MM}-{0000}', 'monthly', 0, 'ออกตอนสร้างใบ (ร่าง)', true)
on conflict (key) do nothing;
