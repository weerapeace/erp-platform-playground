-- พอร์ทัลลูกค้า · งานตัวอย่าง (เจ้าของเลือก 2026-12-11 ข้อ 1-4)
--   1) ลูกค้าพิมพ์คอมเมนต์ได้ · 2) ปุ่มอนุมัติ/ขอแก้ (ลงเป็นคอมเมนต์ — พนักงานเปลี่ยนสถานะเอง) · 3) แนบรูปได้
--   → design_sheet_comments รู้ว่าใครเขียน: staff (เดิมทั้งหมด) / customer (พิมพ์จากพอร์ทัล)
--   4) ลิงก์แชร์รายใบ ไม่ต้องล็อกอิน ดูอย่างเดียว หมดอายุได้ ยกเลิกได้ → design_sheet_share_links
-- เพิ่มอย่างเดียว ไม่แตะข้อมูลเดิม (แถวเดิม = staff)

alter table public.design_sheet_comments
  add column if not exists source text not null default 'staff',
  add column if not exists portal_partner_id uuid,
  add column if not exists portal_author text,
  add column if not exists portal_kind text;

do $$ begin
  alter table public.design_sheet_comments add constraint design_sheet_comments_source_chk check (source in ('staff','customer'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.design_sheet_comments add constraint design_sheet_comments_portal_kind_chk check (portal_kind is null or portal_kind in ('comment','approve','revise'));
exception when duplicate_object then null; end $$;

create index if not exists design_sheet_comments_portal_partner_idx on public.design_sheet_comments (portal_partner_id) where portal_partner_id is not null;

create table if not exists public.design_sheet_share_links (
  id uuid primary key default gen_random_uuid(),
  sheet_id uuid not null references public.design_sheets(id) on delete cascade,
  token text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid,
  created_by_name text,
  created_at timestamptz not null default now()
);
create index if not exists design_sheet_share_links_sheet_idx on public.design_sheet_share_links (sheet_id);

-- อ่าน/เขียนผ่านหลังบ้าน (service role) เท่านั้น
alter table public.design_sheet_share_links enable row level security;
revoke all on public.design_sheet_share_links from anon, authenticated;
