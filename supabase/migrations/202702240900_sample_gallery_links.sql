-- ลิงก์อัลบั้มตัวอย่างสำหรับลูกค้า (หน้า SAMPLE Images · เจ้าของเลือกแบบ A 2026-12-24)
--   sample_gallery_links   = ลิงก์ 1 อัน ส่งได้หลายอัลบั้ม · ไม่หมดอายุ (เจ้าของเลือก) ใช้ได้จนพนักงานยกเลิก
--   sample_gallery_replies = หัวใจของลูกค้า 1 แถวต่อ 1 เครื่อง (client_key) ส่งเองทุกครั้งที่กด บันทึกทับแถวเดิม
-- ลงฐานข้อมูลจริงแล้ว 2026-12-24 (เจ้าของอนุญาต) · เพิ่มใหม่อย่างเดียว ไม่แตะข้อมูลเดิม

create table if not exists public.sample_gallery_links (
  id uuid primary key default gen_random_uuid(),
  token text not null unique,
  brand_id uuid references public.brands(id) on delete set null,
  title text,   -- ว่าง = ใช้ข้อความกลางของแบรนด์ (sample_gallery_brand_settings)
  message text,
  album_ids uuid[] not null,
  short_url text,
  elephants jsonb,   -- สีช้างชุดเริ่มต้น ["#12395b", …] · null = ค่าเริ่มต้นในโค้ด
  view_count integer not null default 0,
  last_viewed_at timestamptz,
  revoked_at timestamptz,
  created_by uuid,
  created_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sample_gallery_links_albums_chk check (cardinality(album_ids) between 1 and 1000)
);
create index if not exists sample_gallery_links_brand_idx on public.sample_gallery_links (brand_id, created_at desc);

create table if not exists public.sample_gallery_replies (
  id uuid primary key default gen_random_uuid(),
  link_id uuid not null references public.sample_gallery_links(id) on delete cascade,
  client_key uuid not null,
  customer_name text,
  note text,
  items jsonb not null default '[]'::jsonb,
  deleted_at timestamptz,
  notified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sample_gallery_replies_client_uq unique (link_id, client_key)
);
create index if not exists sample_gallery_replies_link_idx on public.sample_gallery_replies (link_id, updated_at desc);

-- อ่าน/เขียนผ่านหลังบ้าน (service role) เท่านั้น
alter table public.sample_gallery_links enable row level security;
alter table public.sample_gallery_replies enable row level security;
revoke all on public.sample_gallery_links from anon, authenticated;
revoke all on public.sample_gallery_replies from anon, authenticated;
