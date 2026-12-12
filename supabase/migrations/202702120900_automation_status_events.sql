-- ⚡ ระบบอัตโนมัติ (หน้า /master/automation · เจ้าของเลือก 2026-12-12)
-- 1) erp_status_events — จดทุกครั้งที่สถานะเอกสาร 6 ชนิดเปลี่ยน (ไม่ว่าเปลี่ยนจากหน้าไหน) → ตัวตั้งเวลา /api/cron/automation อ่านไปเทียบกฎ
--    ไม่แตะข้อมูลเอกสาร · แค่บันทึกเพิ่ม 1 แถวต่อการเปลี่ยน · ลบแถวที่ทำแล้วเกิน 30 วันเอง (lib/automation-chain-server)
-- 2) erp_rpc_as_user — เพิ่มประตูสถานะ ใบขาย / ใบส่งของ / ใบวางบิล ในรายการที่อนุญาต (ใช้กับกฎแบบ "ทำให้เลย" ในนามคนตั้งกฎ · สิทธิ์คนนั้นจริง)

create table if not exists public.erp_status_events (
  id bigint generated always as identity primary key,
  doc text not null,
  record_id uuid not null,
  old_status text,
  new_status text,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);
create index if not exists erp_status_events_todo on public.erp_status_events (id) where processed_at is null;
create index if not exists erp_status_events_created on public.erp_status_events (created_at);
alter table public.erp_status_events enable row level security;
revoke all on public.erp_status_events from anon, authenticated;

create or replace function public.erp_log_status_event()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if old.status is distinct from new.status then
    insert into public.erp_status_events (doc, record_id, old_status, new_status)
    values (tg_argv[0], new.id, old.status, new.status);
  end if;
  return new;
end;
$$;
revoke all on function public.erp_log_status_event() from public, anon, authenticated;

drop trigger if exists erp_status_event_qt on public.erp_playground_quotations;
create trigger erp_status_event_qt after update of status on public.erp_playground_quotations for each row execute function public.erp_log_status_event('qt');
drop trigger if exists erp_status_event_so on public.so_orders;
create trigger erp_status_event_so after update of status on public.so_orders for each row execute function public.erp_log_status_event('so');
drop trigger if exists erp_status_event_iv on public.erp_playground_sales_orders;
create trigger erp_status_event_iv after update of status on public.erp_playground_sales_orders for each row execute function public.erp_log_status_event('iv');
drop trigger if exists erp_status_event_mo on public.manufacturing_orders;
create trigger erp_status_event_mo after update of status on public.manufacturing_orders for each row execute function public.erp_log_status_event('mo');
drop trigger if exists erp_status_event_dn on public.erp_playground_delivery_notes;
create trigger erp_status_event_dn after update of status on public.erp_playground_delivery_notes for each row execute function public.erp_log_status_event('dn');
drop trigger if exists erp_status_event_bn on public.erp_playground_billing_notes;
create trigger erp_status_event_bn after update of status on public.erp_playground_billing_notes for each row execute function public.erp_log_status_event('bn');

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
    else
      raise exception 'ฟังก์ชันนี้ไม่อยู่ในรายการที่อนุญาต: %', p_fn;
  end case;
  return v;
end;
$$;

revoke all on function public.erp_rpc_as_user(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.erp_rpc_as_user(uuid, text, jsonb) to service_role;
