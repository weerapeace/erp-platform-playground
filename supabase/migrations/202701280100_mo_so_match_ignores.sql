-- แดชบอร์ดผลิต · เทียบใบสั่งผลิต↔ใบสั่งขาย — รายการที่กด "ไม่ต้องตรวจ" (เจ้าของเลือก 2026-12-10)
-- issue_key: "mo:<mo_id>" (ใบสั่งผลิต) หรือ "sol:<so_order_id>:<sku>" (รายการใบสั่งขาย — line id เปลี่ยนทุกครั้งที่บันทึกใบ จึงใช้ใบ+รหัส)
-- กดคืน = ลบแถว (ประวัติอยู่ใน audit_logs) · เข้าผ่าน API service-role เท่านั้น (RLS เปิด ไม่มี policy)
create table if not exists public.mo_so_match_ignores (
  id uuid primary key default gen_random_uuid(),
  issue_key text not null unique,
  kind text not null,
  reason text not null,
  created_by uuid,
  created_by_name text,
  created_at timestamptz not null default now()
);
alter table public.mo_so_match_ignores enable row level security;
revoke all on public.mo_so_match_ignores from anon, authenticated;
