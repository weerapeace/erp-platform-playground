-- 🔔 เตือนงานส่งด่วน: รับทราบ "เฉพาะคน" (เจ้าของสั่ง 2026-12-08 · แทนแบบเดิมที่กดเครื่องเดียวหายทุกเครื่อง)
--   1 แถว = บัญชีนี้รับทราบออเดอร์นี้แล้ว → ป๊อป/เสียงหยุดเฉพาะบัญชีนั้น · บัญชีอื่นที่ยังไม่กดยังเด้งอยู่
--   ยกเลิกรับทราบ = ลบแถวของตัวเอง · ทุกครั้งลง audit (platform_order.urgent_ack / urgent_unack)
--   คอลัมน์เดิม platform_orders.urgent_ack_at/by เลิกใช้ (เก็บไว้ ไม่ลบ) · คัดลอกค่ารับทราบเดิมมาเป็นของคนที่กด
--   อ่าน/เขียนผ่าน API (/api/packing/urgent) เท่านั้น
create table if not exists public.platform_order_urgent_acks (
  order_id uuid not null references public.platform_orders(id) on delete cascade,
  user_id uuid not null,
  acked_at timestamptz not null default now(),
  primary key (order_id, user_id)
);
create index if not exists platform_order_urgent_acks_acked_idx on public.platform_order_urgent_acks (acked_at desc);

alter table public.platform_order_urgent_acks enable row level security;
revoke all on public.platform_order_urgent_acks from anon, authenticated;

insert into public.platform_order_urgent_acks (order_id, user_id, acked_at)
select id, urgent_ack_by, urgent_ack_at from public.platform_orders
where urgent_ack_by is not null and urgent_ack_at is not null
on conflict do nothing;
