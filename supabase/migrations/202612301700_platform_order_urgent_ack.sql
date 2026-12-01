-- 🔔 เตือนงานส่งด่วนในแอปแพ็คกิ้ง (เจ้าของเลือก 2026-12-01 ข้อเสนอ 1: กดรับทราบเครื่องเดียว หายทุกเครื่อง)
--   urgent_ack_at / urgent_ack_by = ใครกด "รับทราบ" ป๊อปงานด่วนเมื่อไหร่ (null = ยังไม่มีคนรับ → ป๊อป+เสียงดังค้าง)
--   ยกเลิกรับทราบ = ตั้งกลับเป็น null · ทุกครั้งลง audit (platform_order.urgent_ack / urgent_unack)
--   ตารางนี้ revoke จาก anon/authenticated แล้ว (202612020200) → อ่าน/เขียนผ่าน API เท่านั้น
alter table public.platform_orders
  add column if not exists urgent_ack_at timestamptz,
  add column if not exists urgent_ack_by uuid;

-- เสียง "งานส่งด่วนเข้า" อยู่ในชุดเสียงสถานีแพ็ค (lib/packing-sound PACK_SOUND_KEYS) → ขยายรายการ key ที่ตารางรับ
alter table public.packing_sounds drop constraint if exists packing_sounds_key_check;
alter table public.packing_sounds add constraint packing_sounds_key_check check (key = any (array['ok','done','error','warn','dup','cancelled','over','urgent']));
