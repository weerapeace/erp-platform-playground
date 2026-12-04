-- คลัง 3D: โหมดทดลองวางผัง (ร่าง) + ที่พักชั้นวาง (2026-12-04)
-- ร่าง = แถวใน erp_wh_floor_versions ที่ kind = 'draft' (ใช้ระบบประวัติผังเดิม ไม่สร้างตารางใหม่)
--   snapshot = ผังร่างล่าสุด (แก้ได้เรื่อย ๆ) · applied_at = ใช้เป็นผังจริงแล้วเมื่อไร
-- ที่พัก = ชั้นวาง/ตู้/กองกล่องที่ยกออกไปพักข้างตึก (parked = true) — ไม่ลบ ของในช่อง/กล่องยังผูกอยู่
--   ตำแหน่ง pos_x/pos_y ของตัวที่พักอยู่ = นับจากมุมของพื้นที่พัก (ไม่ใช่พื้นชั้น) · ไม่นับชน/ทางเดิน/ใบพิมพ์ผัง
alter table public.erp_wh_floor_versions
  add column if not exists kind text not null default 'version',
  add column if not exists applied_at timestamptz;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'erp_wh_floor_versions_kind_chk') then
    alter table public.erp_wh_floor_versions add constraint erp_wh_floor_versions_kind_chk check (kind in ('version', 'draft'));
  end if;
end $$;
create index if not exists erp_wh_floor_versions_floor_kind_idx on public.erp_wh_floor_versions (floor_id, kind, created_at desc) where deleted_at is null;

alter table public.erp_wh_racks add column if not exists parked boolean not null default false;
alter table public.erp_wh_floor_items add column if not exists parked boolean not null default false;
