-- ชั้นหนังสือ 3D รอบ 2 (เจ้าของเลือก 2026-12-06 ข้อ 5-6): ผนัง ประตู หน้าต่าง + เฟอร์นิเจอร์ไว้กะตำแหน่ง
-- เพิ่มชนิดใหม่ใน book_places (ของเดิม room/case/box ไม่เปลี่ยน) + คอลัมน์ style = แบบเฟอร์นิเจอร์ (bed/desk/sofa/…)
-- ชนิดใหม่ใส่หนังสือไม่ได้ (API กันไว้) · ลบ = ลงถังขยะเหมือนเดิม

alter table public.book_places drop constraint if exists book_places_kind_check;
alter table public.book_places add constraint book_places_kind_check
  check (kind in ('room', 'case', 'box', 'wall', 'door', 'window', 'furniture'));

alter table public.book_places add column if not exists style text;
