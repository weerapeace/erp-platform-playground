-- แคปแชท → คำสั่งพิเศษ (2026-12-15 · เจ้าของเลือกแบบ B + ข้อเสนอ 1-4) — คู่มือ docs/chat-capture.md
-- 1 แถว = รูปแคปแชท 1 ชุด (1 รูปหรือหลายรูป) จากแอปปุ่มลัดบนเครื่อง หรือวางรูปในหน้าคำสั่งพิเศษ
--   รูปเก็บที่ R2 (images[].key) · ผลที่ AI อ่าน (result) · บันทึกแล้วผูกกับคำสั่งพิเศษ (instruction_ids)
-- เข้าถึงผ่าน API ฝั่งเซิร์ฟเวอร์เท่านั้น (เปิด RLS ไม่ตั้ง policy + ถอนสิทธิ์ anon/authenticated) — รูปแชทมีชื่อ/ที่อยู่ลูกค้า

create table public.order_chat_captures (
  id uuid primary key default gen_random_uuid(),
  source text not null default 'desktop' check (source in ('desktop', 'paste')),
  status text not null default 'new' check (status in ('new', 'reading', 'ready', 'failed', 'saved', 'discarded')),
  images jsonb not null default '[]'::jsonb,        -- [{ key, mime, size, at }]
  read_images int not null default 0,                -- อ่านไปแล้วกี่รูป (มีรูปใหม่มากกว่านี้ = ต้องอ่านใหม่)
  result jsonb,                                      -- ผลอ่านที่จัดรูปแล้ว (lib/chat-capture normalizeCaptureResult)
  error text,
  order_no text,
  platform_order_id uuid,
  instruction_ids uuid[] not null default '{}',
  created_by uuid,
  created_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  saved_at timestamptz,
  deleted_at timestamptz
);

create index order_chat_captures_creator_idx on public.order_chat_captures (created_by, created_at desc);
create index order_chat_captures_order_idx on public.order_chat_captures (order_no) where order_no is not null;

alter table public.order_chat_captures enable row level security;
revoke all on public.order_chat_captures from anon, authenticated;
