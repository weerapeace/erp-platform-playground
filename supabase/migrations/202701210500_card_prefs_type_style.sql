-- ค่าปรับแต่งส่วนบุคคลของหน้าการเงิน (สเปกการเงินข้อ 0.6 + ข้อ 8) — เก็บต่อผู้ใช้ · เพิ่มตารางใหม่อย่างเดียว ไม่แตะข้อมูลเดิม
--
-- card_prefs           = ตัวตั้งค่าการ์ด (ของกลาง components/card-prefs) — 1 แถวต่อ ผู้ใช้ × หน้า (scope)
--                         prefs = { all: {...}, types: { "<ประเภท>": {...เฉพาะค่าที่ต่างจากค่ากลาง} }, motionOff: bool }
--                         scope ตอนนี้: cashflow_board (กระดานเงินสด) · bank_debts (หน้าหนี้ — รอเปิดใช้)
-- cashflow_type_style  = สี/ไอคอน/แบบแสดงผล ต่อประเภท ของตาราง "ต้องจ่าย" หน้ากระแสเงินสด — 1 แถวต่อ ผู้ใช้ × ประเภท
--
-- อ่าน/เขียนผ่าน API ฝั่งเซิร์ฟเวอร์เท่านั้น (/api/card-prefs · /api/cashflow/type-style ใช้ guardApi + audit)
-- เปิด RLS ไม่มี policy + revoke = anon/ผู้ใช้ทั่วไปแตะตารางตรงไม่ได้

create table if not exists public.card_prefs (
  user_id    uuid not null references auth.users(id) on delete cascade,
  scope      text not null check (char_length(scope) between 1 and 60),
  prefs      jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, scope)
);
alter table public.card_prefs enable row level security;
revoke all on public.card_prefs from anon, authenticated;
comment on table public.card_prefs is 'ตัวตั้งค่าการ์ดต่อผู้ใช้ (components/card-prefs · lib/card-prefs · docs/card-prefs.md)';

create table if not exists public.cashflow_type_style (
  user_id    uuid not null references auth.users(id) on delete cascade,
  type_key   text not null check (char_length(type_key) between 1 and 40),
  color      text,
  icon       text,
  mode       text check (mode is null or mode in ('soft', 'solid', 'row')),
  updated_at timestamptz not null default now(),
  primary key (user_id, type_key)
);
alter table public.cashflow_type_style enable row level security;
revoke all on public.cashflow_type_style from anon, authenticated;
comment on table public.cashflow_type_style is 'สี/ไอคอน/แบบแสดงผลต่อประเภท ตารางต้องจ่าย /cashflow — ต่อผู้ใช้ (lib/cashflow-type-style)';
