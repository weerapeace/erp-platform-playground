-- ระบบอัตโนมัติ "เปิดใบส่งของร่าง" (2026-12-14 · เจ้าของเลือก ป๊อปขั้นงานรอบ 2 ข้อ C)
-- เพิ่ม erp_playground_delivery_note_create ในรายการที่ erp_rpc_as_user เรียกได้ "ในนามคนตั้งกฎ"
--   ฟังก์ชันสร้างใบส่งของเช็ก erp_can('so.create') เอง → คนตั้งกฎไม่มีสิทธิ์ = สร้างไม่ได้ เหมือนกดบนเว็บ
--   ใบที่สร้างเป็น "ร่าง" เสมอ (ไม่ตัดสต็อก) · ย้อน = คำสั่ง cancel ของใบส่งของเดิม
-- ที่เหลือเหมือนเดิมทุกบรรทัด (202702120900_automation_status_events.sql) · เรียกได้เฉพาะ service role
create or replace function public.erp_rpc_as_user(p_user uuid, p_fn text, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v jsonb;
  a jsonb := coalesce(p_args, '{}'::jsonb);
begin
  if p_user is null then raise exception 'ต้องระบุผู้ใช้'; end if;
  if not exists (select 1 from public.user_profiles where id = p_user and active = true) then
    raise exception 'บัญชีผู้ใช้นี้ปิดอยู่หรือไม่พบ';
  end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user::text, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  case p_fn
    when 'erp_playground_quote_create' then
      v := to_jsonb(public.erp_playground_quote_create(
        coalesce(nullif(a->'p_header', 'null'::jsonb), '{}'::jsonb),
        coalesce(nullif(a->'p_lines', 'null'::jsonb), '[]'::jsonb),
        a->>'p_actor'));
    when 'erp_playground_quote_update' then
      v := to_jsonb(public.erp_playground_quote_update(
        (a->>'p_id')::uuid,
        nullif(a->'p_header', 'null'::jsonb),
        nullif(a->'p_lines', 'null'::jsonb),
        a->>'p_actor'));
    when 'erp_playground_quote_transition' then
      v := public.erp_playground_quote_transition((a->>'p_id')::uuid, a->>'p_action', a->>'p_actor', a->>'p_reason');
    when 'erp_playground_so_transition' then
      v := public.erp_playground_so_transition((a->>'p_id')::uuid, a->>'p_action', a->>'p_actor', a->>'p_reason');
    when 'erp_playground_delivery_note_transition' then
      v := public.erp_playground_delivery_note_transition((a->>'p_id')::uuid, a->>'p_action', a->>'p_actor', a->>'p_reason');
    when 'erp_playground_billing_note_transition' then
      v := public.erp_playground_billing_note_transition((a->>'p_id')::uuid, a->>'p_action', a->>'p_actor', a->>'p_reason');
    when 'erp_playground_delivery_note_create' then
      v := to_jsonb(public.erp_playground_delivery_note_create(
        coalesce(nullif(a->'p_header', 'null'::jsonb), '{}'::jsonb),
        coalesce(nullif(a->'p_lines', 'null'::jsonb), '[]'::jsonb),
        a->>'p_actor'));
    else
      raise exception 'ฟังก์ชันนี้ไม่อยู่ในรายการที่อนุญาต: %', p_fn;
  end case;
  return v;
end;
$$;

revoke all on function public.erp_rpc_as_user(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.erp_rpc_as_user(uuid, text, jsonb) to service_role;
