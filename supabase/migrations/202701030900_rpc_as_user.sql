-- erp_rpc_as_user — ให้ประตู Claude (MCP · ฝั่งเซิร์ฟเวอร์เท่านั้น) เรียกฟังก์ชันฐานข้อมูลที่เช็กสิทธิ์ด้วย erp_can() "ในนามผู้ใช้ที่คุยอยู่"
-- เหตุผล (เจ้าของอนุมัติ 2026-12-03 · สเปก MCP เต็ม รอบ D3): ฟังก์ชันใบเสนอราคาเช็กสิทธิ์จาก auth.uid() ของคนล็อกอินบนเว็บ
--   แต่ Claude เรียกด้วยบัญชีระบบ (service role) → auth.uid() ว่าง → "ไม่มีสิทธิ์" ทุกครั้ง
--   ตัวนี้ตั้งตัวตนผู้ใช้ชั่วคราว (เฉพาะรายการนี้ · set_config local) แล้วเรียกฟังก์ชันเดิม → กติกา/เลขใบ/ยอดรวม/สิทธิ์ เหมือนหน้าเว็บทุกอย่าง
-- ความปลอดภัย: เรียกได้เฉพาะ service_role (ไม่ให้ anon/authenticated) · ผู้ใช้ต้อง active · เฉพาะฟังก์ชันในรายการที่อนุญาต
-- ใช้ที่: lib/rpc-as-user.ts → lib/mcp/erp-doc-tools-server (save_quotation_draft · undo_last)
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
    else
      raise exception 'ฟังก์ชันนี้ไม่อยู่ในรายการที่อนุญาต: %', p_fn;
  end case;
  return v;
end;
$$;

revoke all on function public.erp_rpc_as_user(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.erp_rpc_as_user(uuid, text, jsonb) to service_role;
