-- 🏷️ เปลี่ยนแบรนด์สินค้า → ติดป้าย "แบรนด์เปลี่ยน ตรวจก่อนส่ง" ที่ร่างลงร้านของสินค้านั้น (เจ้าของสั่ง 2026-12-10 · ข้อ 3)
-- ทำไมเป็น trigger: เปลี่ยนแบรนด์ได้หลายทาง (หน้า Parent SKU · Claude/ChatGPT · รายงานสินค้าไม่มีแบรนด์ · ย้อนเวอร์ชัน)
--   ติดป้ายที่ฐานข้อมูลที่เดียว ไม่มีทางไหนหลุด · ไม่ส่งอะไรขึ้นร้าน แค่จดป้ายไว้ให้คนตรวจ
-- brand_changed = { from_id, from, to_id, to, at, on_shop } · ว่าง = ไม่มีป้าย · กด "รับทราบ" ในแท็บแพลตฟอร์ม = ล้าง
-- เปลี่ยนกลับเป็นแบรนด์เดิม (ย้อนกลับ) = ล้างป้ายเอง · ใส่แบรนด์ครั้งแรก (เดิมว่าง) = ไม่ติดป้าย (ร่างตอนไม่มีแบรนด์ส่งไม่ได้อยู่แล้ว)
alter table public.platform_listing_drafts add column if not exists brand_changed jsonb;

create or replace function public.trg_parent_brand_changed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.brand_id is not distinct from old.brand_id then return new; end if;
  update platform_listing_drafts d set brand_changed = case
      -- กลับไปแบรนด์ตั้งต้นของป้าย (ย้อนกลับ) = ล้างป้าย
      when d.brand_changed is not null and d.brand_changed->>'from_id' is not distinct from new.brand_id::text then null
      -- ใส่แบรนด์ครั้งแรก (เดิมว่าง · ไม่มีป้ายค้าง) = ไม่ติดป้าย
      when d.brand_changed is null and old.brand_id is null then null
      else jsonb_build_object(
        'from_id', coalesce(d.brand_changed->>'from_id', old.brand_id::text),
        'from', coalesce(d.brand_changed->>'from', (select name from brands where id = old.brand_id)),
        'to_id', new.brand_id, 'to', (select name from brands where id = new.brand_id),
        'at', now(), 'on_shop', d.platform_product_id is not null)
    end
   where d.parent_sku_id = new.id;
  return new;
end $$;
revoke all on function public.trg_parent_brand_changed() from public, anon, authenticated;

drop trigger if exists parent_brand_changed on public.parent_skus_v2;
create trigger parent_brand_changed after update of brand_id on public.parent_skus_v2
  for each row execute function public.trg_parent_brand_changed();
