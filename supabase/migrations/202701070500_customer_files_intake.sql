-- ไฟล์จากลูกค้า แบบ "กลุ่มรับไฟล์" (เจ้าของเลือก 2026-12-07)
--   ทีมเราส่งไฟล์ลูกค้าเข้ากลุ่มไลน์ "รับไฟล์" กลุ่มเดียว · พิมพ์ชื่อ/รหัสลูกค้า หรือเลขใบสั่งขายก่อน → บอทเก็บเข้าลูกค้านั้น
--   kind: 'intake' = กลุ่มรับไฟล์ (เก็บ) · 'customer' = กลุ่มอื่นที่บอทอยู่ (บันทึกไว้ให้เห็น แต่ไม่เก็บไฟล์แล้ว)
--   intake_targets: ลูกค้าที่แต่ละคนพิมพ์ล่าสุด { "<line userId>": { partner_id, so_order_id, label, at, fresh } }
alter table public.customer_file_groups
  add column if not exists kind text not null default 'customer',
  add column if not exists intake_targets jsonb not null default '{}'::jsonb;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'customer_file_groups_kind_check') then
    alter table public.customer_file_groups add constraint customer_file_groups_kind_check check (kind in ('customer', 'intake'));
  end if;
end $$;
alter table public.customer_file_submissions add column if not exists sender_ref text;

-- อัลบั้ม: กลุ่มรับไฟล์แยกตามคนส่ง (p_sender_ref) + ลูกค้าที่พิมพ์ (p_partner/p_so) · กลุ่มลูกค้าแบบเดิมทำงานเหมือนเดิม
drop function if exists public.customer_file_submission_for(uuid, int, boolean, text, text);
create or replace function public.customer_file_submission_for(
  p_group uuid, p_window_min int, p_force_new boolean, p_sender text, p_text text,
  p_sender_ref text default null, p_partner uuid default null, p_so uuid default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  g record;
begin
  perform pg_advisory_xact_lock(hashtextextended('customer_file:' || p_group::text || ':' || coalesce(p_sender_ref, ''), 0));
  select partner_id, so_order_id, kind into g from customer_file_groups where id = p_group;
  if not coalesce(p_force_new, false) then
    select id into v_id from customer_file_submissions
      where group_id = p_group and deleted_at is null
        and (p_sender_ref is null or sender_ref = p_sender_ref)
        and (g.kind <> 'intake' or partner_id is not distinct from p_partner)
        and last_at > now() - make_interval(mins => greatest(1, coalesce(p_window_min, 10)))
      order by last_at desc limit 1;
  end if;
  if v_id is null then
    insert into customer_file_submissions (group_id, partner_id, so_order_id, sender_name, sender_ref, message_text, file_count)
      values (p_group,
              case when g.kind = 'intake' then p_partner else g.partner_id end,
              case when g.kind = 'intake' then p_so else g.so_order_id end,
              nullif(p_sender, ''), p_sender_ref, nullif(p_text, ''), 1)
      returning id into v_id;
  else
    update customer_file_submissions
      set last_at = now(), file_count = file_count + 1, updated_at = now(),
          sender_name = coalesce(sender_name, nullif(p_sender, '')),
          message_text = case
            when nullif(p_text, '') is null then message_text
            when message_text is null then p_text
            when position(p_text in message_text) > 0 then message_text
            else left(message_text || E'\n' || p_text, 2000) end
      where id = v_id;
  end if;
  return v_id;
end $$;
revoke all on function public.customer_file_submission_for(uuid, int, boolean, text, text, text, uuid, uuid) from public, anon, authenticated;
