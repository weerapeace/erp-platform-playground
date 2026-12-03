-- 🔗 สูตร BOM ตาม SKU (เจ้าของเลือก 2026-12-03)
-- 1) เปลี่ยนรหัส SKU → บรรทัดสูตรที่ใช้รหัสเดิม เปลี่ยนเป็นรหัสใหม่ให้เอง (ทุกทาง: หน้าเว็บ · AI · นำเข้า)
-- 2) เปลี่ยนชื่อ SKU → ชื่อวัตถุดิบในสูตรตามชื่อใหม่ (ชื่อไม่กระทบการคำนวณ)
--    *ค่าที่กระทบการคำนวณ (หน้ากว้าง/ขนาดผืน/หน่วย/มาเป็น) ไม่ทับเงียบ ๆ → หน้าแก้สูตรขึ้นป้ายเตือนให้กดเอง
-- 3) bom_lines.sku_ack = ค่าของ SKU ตอนที่ผู้ใช้กด "คงค่าสูตร" → ไม่เตือนซ้ำจนกว่า SKU เปลี่ยนอีก
-- ไม่แตะใบสั่งผลิต (mo_materials เก็บสำเนาของตัวเองตอนสร้างใบ)

alter table public.bom_lines add column if not exists sku_ack jsonb;
comment on column public.bom_lines.sku_ack is 'ค่าของ SKU ณ ตอนกด "คงค่าสูตร" {face_width_cm, sheet_width, sheet_length, uom, supply_form} — ไม่เตือนซ้ำจนกว่า SKU เปลี่ยนจากค่านี้';

create or replace function public.bom_lines_follow_sku() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.code is distinct from old.code and old.code is not null and new.code is not null then
    update public.bom_lines set component_sku = new.code, updated_at = now() where component_sku = old.code;
  end if;
  if new.name_th is distinct from old.name_th and coalesce(new.name_th, '') <> '' then
    update public.bom_lines set component_name = new.name_th, updated_at = now()
      where component_sku = new.code and component_name is distinct from new.name_th;
  end if;
  return null;
end $$;
revoke all on function public.bom_lines_follow_sku() from public, anon, authenticated;

drop trigger if exists trg_bom_lines_follow_sku on public.skus_v2;
create trigger trg_bom_lines_follow_sku after update of code, name_th on public.skus_v2
  for each row execute function public.bom_lines_follow_sku();
