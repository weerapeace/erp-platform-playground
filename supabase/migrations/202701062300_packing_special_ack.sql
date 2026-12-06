-- 🎁 รับทราบงานพิเศษก่อนแพ็ค (สเปก 6 ธ.ค. 2569 "หน้าแพ็คเตือนงานพิเศษตัวใหญ่ + รับทราบด้วยการสแกน" · เจ้าของเลือกแบบบล็อก)
--   ออเดอร์ที่มีคำสั่งพิเศษ (สลักชื่อ/ห่อ/การ์ด) ต้องรับทราบก่อนยิงสินค้า → เก็บว่าใคร เมื่อไร โต๊ะไหน รับทราบด้วยวิธีไหน
--   เก็บต่อ "บันทึกการแพ็คแต่ละครั้ง" (packing_sessions) — แพ็คใหม่ = ต้องรับทราบใหม่ · ประวัติเดิมไม่หาย
--   ตารางนี้ revoke จาก anon/authenticated แล้ว (202612190300) → อ่าน/เขียนผ่าน /api/packing เท่านั้น · ทุกครั้งลง audit (packing.special_ack)
alter table public.packing_sessions
  add column if not exists special_ack_at timestamptz,
  add column if not exists special_ack_by uuid,
  add column if not exists special_ack_by_name text,
  add column if not exists special_ack_method text,
  add column if not exists special_ack_items jsonb;

-- เสียง "งานพิเศษ" ในชุดเสียงสถานีแพ็ค (lib/packing-sound PACK_SOUND_KEYS) → ขยายรายการ key ที่ตารางรับ
alter table public.packing_sounds drop constraint if exists packing_sounds_key_check;
alter table public.packing_sounds add constraint packing_sounds_key_check check (key = any (array['ok','done','error','warn','dup','cancelled','over','urgent','special']));
