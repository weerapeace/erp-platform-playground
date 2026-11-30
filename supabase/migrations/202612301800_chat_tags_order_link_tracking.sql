-- ห้องแชทรวม งาน 5+6 (เจ้าของเลือก widget 2026-11-30: ส่งเลขพัสดุแบบ A รอพนักงานยืนยัน + ข้อเสนอ 1-4)
--   เพิ่มช่อง 3 ช่อง ไม่มีตารางใหม่ · ไม่มีฟังก์ชัน SECURITY DEFINER ใหม่ · คู่มือ docs/chat-inbox.md
--   1) chat_conversations.tags         ป้ายลูกค้าของห้อง ('@new' / '@returning' = ระบบติดเอง · อื่น ๆ = ป้ายที่ตั้งในหน้าตั้งค่าแชท)
--   2) platform_orders.chat_conversation_id  ออเดอร์นี้สร้างจากห้องแชทไหน (ปุ่ม "สร้างออเดอร์จากแชทนี้")
--   3) platform_orders.tracking_notice       สถานะแจ้งเลขพัสดุทางแชท {status: pending|sent|failed|skipped, tracking_no, carrier, ...}

-- 1) ป้ายลูกค้า
alter table public.chat_conversations add column if not exists tags text[] not null default '{}';
create index if not exists chat_conversations_tags_idx on public.chat_conversations using gin (tags);

-- 2) ออเดอร์จากแชท (ลบห้อง = ออเดอร์อยู่ต่อ แค่ไม่ผูกแล้ว)
alter table public.platform_orders add column if not exists chat_conversation_id uuid references public.chat_conversations(id) on delete set null;
create index if not exists platform_orders_chat_conv_idx on public.platform_orders (chat_conversation_id) where chat_conversation_id is not null;

-- 3) คิวแจ้งเลขพัสดุ — ได้เลขพัสดุใหม่ของออเดอร์ที่มาจากแชท → "รอส่ง" (พนักงานกดส่งเองในหน้าแชท · ระบบไม่ส่งเอง)
alter table public.platform_orders add column if not exists tracking_notice jsonb;
create index if not exists platform_orders_tracking_notice_idx on public.platform_orders ((tracking_notice->>'status')) where chat_conversation_id is not null;

create or replace function public.platform_orders_tracking_notice_queue() returns trigger
language plpgsql as $$
begin
  if new.chat_conversation_id is not null and coalesce(new.tracking_no, '') <> ''
     and (tg_op = 'INSERT' or new.tracking_no is distinct from old.tracking_no) then
    new.tracking_notice := jsonb_build_object('status', 'pending', 'tracking_no', new.tracking_no, 'carrier', new.carrier, 'queued_at', now());
  end if;
  return new;
end $$;
revoke all on function public.platform_orders_tracking_notice_queue() from public, anon, authenticated;

drop trigger if exists platform_orders_tracking_notice on public.platform_orders;
create trigger platform_orders_tracking_notice
  before insert or update of tracking_no on public.platform_orders
  for each row execute function public.platform_orders_tracking_notice_queue();

-- 4) ป้ายอัตโนมัติของห้องที่มีอยู่: Shopee ชื่อผู้ซื้อตรงกับออเดอร์ในร้านเดียวกัน = ลูกค้าเก่า · ที่เหลือ = ลูกค้าใหม่ (ยังไม่พบออเดอร์)
update public.chat_conversations c set tags = array['@returning']
where c.channel = 'shopee' and coalesce(c.customer_name, '') <> '' and position('*' in c.customer_name) = 0
  and exists (
    select 1 from public.platform_orders o join public.erp_platforms p on p.id = o.platform_id
    where p.code = 'shopee' and o.brand_id = c.brand_id and o.customer_name = c.customer_name
  );
update public.chat_conversations set tags = array['@new'] where tags = '{}';
