-- 🚚 หลายรอบส่ง + โหมดเก็บเงิน ของใบสั่งขาย (so_orders) — สเปกข้อ 4-5 · เจ้าของเลือก 2026-12-09 (รอบ 3)
--   ทำไมตารางใหม่: ใบสั่งขาย 1 ใบมีได้หลายรอบ แต่ละรอบมีวันนัด · รายการ+จำนวน · สถานะ · สถานะชำระของตัวเอง
--     (mo_delivery_plan เดิม = แผนส่งต่อ "ใบสั่งผลิต" คนละระดับ · มีแค่ 2 แถว ไม่ใช้แทนกัน)
--   สถานะรอบ: shipped เก็บจริง · รอผลิต/พร้อมส่ง = คำนวณจากใบสั่งผลิต (status_override = คนกดเปลี่ยนเอง)
--   ลบรอบ = is_active false (เก็บไว้ก่อน กู้ได้) · กติกาทั้งหมด lib/so-delivery-rounds.ts
--   เข้าถึงผ่าน API /api/so-orders/[id]/rounds (service role) เท่านั้น

alter table public.so_orders
  add column if not exists collect_mode text not null default 'whole',
  add column if not exists payment_status text not null default 'unbilled';
do $$ begin
  alter table public.so_orders add constraint so_orders_collect_mode_check check (collect_mode in ('whole','per_round'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.so_orders add constraint so_orders_payment_status_check check (payment_status in ('unbilled','billed','paid'));
exception when duplicate_object then null; end $$;

create table if not exists public.so_delivery_rounds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.so_orders(id) on delete cascade,
  round_no integer not null,
  due_date date,
  note text,
  shipped boolean not null default false,
  shipped_at date,
  invoice_so_id uuid,
  status_override text check (status_override in ('waiting','ready')),
  payment_status text not null default 'unbilled' check (payment_status in ('unbilled','billed','paid')),
  is_active boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists so_delivery_rounds_order_idx on public.so_delivery_rounds (order_id) where is_active;

create table if not exists public.so_delivery_round_lines (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.so_delivery_rounds(id) on delete cascade,
  so_line_id uuid not null,
  qty numeric not null check (qty > 0)
);
create index if not exists so_delivery_round_lines_round_idx on public.so_delivery_round_lines (round_id);
create index if not exists so_delivery_round_lines_line_idx on public.so_delivery_round_lines (so_line_id);

alter table public.so_delivery_rounds enable row level security;
alter table public.so_delivery_round_lines enable row level security;
revoke all on public.so_delivery_rounds from anon, authenticated;
revoke all on public.so_delivery_round_lines from anon, authenticated;
