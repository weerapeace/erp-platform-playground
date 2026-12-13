-- 🔔 ตัวจดเหตุการณ์เอกสารทุกแผนก (ป๊อปตั้งค่าแจ้งเตือน · เจ้าของเลือก 2026-12-13 ข้อ 1)
-- เหตุผล: เดิมจดแค่ "เปลี่ยนสถานะ" ของ 6 ชนิดเอกสาร → ตั้งแจ้งเตือน "สร้าง / แก้ไข (ช่องไหน) / ลบ / แนบไฟล์ / ความเห็น" ไม่ได้
--   ขยายตาราง erp_status_events เดิม (ช่อง kind / changed / snap) แทนการทำระบบเหตุการณ์ใหม่ซ้ำ
--   ภาระฐานข้อมูล: เปลี่ยนสถานะจดเสมอ (เกิดไม่บ่อย) · สร้าง/แก้/ลบ/แนบ/ความเห็น จดเฉพาะชนิดที่มีกฎใช้อยู่ (ตาราง erp_event_watch — ระบบเขียนเองตอนบันทึกกฎ)
--   แก้ไข = ตัดช่องที่ระบบขยับเอง (updated_at · odoo_* · *_synced_at · readiness_* · drive_sync_manifest) ทิ้ง
--   trigger แค่ "จด" ไม่เปลี่ยนข้อมูลเอกสาร ไม่ขวางการบันทึก (พังเงียบ)
-- ย้อนกลับ: drop trigger erp_doc_event_* / erp_child_event_* แล้วสร้าง erp_status_event_* แบบเดิม (202702120900)

alter table public.erp_status_events add column if not exists kind text not null default 'status';
alter table public.erp_status_events add column if not exists changed text[];
alter table public.erp_status_events add column if not exists snap jsonb;
create index if not exists erp_status_events_doc_kind on public.erp_status_events (doc, kind, created_at);

create table if not exists public.erp_event_watch (
  doc text not null,
  kind text not null,
  updated_at timestamptz not null default now(),
  primary key (doc, kind)
);
alter table public.erp_event_watch enable row level security;
revoke all on public.erp_event_watch from anon, authenticated;

create or replace function public.erp_log_doc_event()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  d text := tg_argv[0];
  n jsonb; o jsonb; ch text[];
begin
  begin
    if tg_op = 'INSERT' then
      if exists (select 1 from public.erp_event_watch where doc = d and kind = 'create') then
        insert into public.erp_status_events (doc, record_id, kind, new_status) values (d, new.id, 'create', to_jsonb(new)->>'status');
      end if;
      return new;
    elsif tg_op = 'DELETE' then
      if exists (select 1 from public.erp_event_watch where doc = d and kind = 'delete') then
        o := to_jsonb(old);
        insert into public.erp_status_events (doc, record_id, kind, old_status, snap)
        values (d, old.id, 'delete', o->>'status', (select jsonb_object_agg(key, value) from jsonb_each(o) where jsonb_typeof(value) <> 'object' and jsonb_typeof(value) <> 'array'));
      end if;
      return old;
    end if;
    n := to_jsonb(new); o := to_jsonb(old);
    if (n->>'status') is distinct from (o->>'status') then
      insert into public.erp_status_events (doc, record_id, kind, old_status, new_status) values (d, new.id, 'status', o->>'status', n->>'status');
    end if;
    if ((n ? 'is_active') and (o->>'is_active') = 'true' and (n->>'is_active') = 'false')
       or ((n ? 'deleted_at') and (o->>'deleted_at') is null and (n->>'deleted_at') is not null) then
      if exists (select 1 from public.erp_event_watch where doc = d and kind = 'delete') then
        insert into public.erp_status_events (doc, record_id, kind, old_status, new_status) values (d, new.id, 'delete', o->>'status', n->>'status');
      end if;
    end if;
    if exists (select 1 from public.erp_event_watch where doc = d and kind = 'update') then
      select array_agg(e.key order by e.key) into ch from jsonb_each(n) e
      where e.value is distinct from o->e.key
        and e.key not in ('updated_at', 'drive_sync_manifest', 'readiness_done', 'readiness_total', 'readiness_at', 'readiness_core_ok', 'auto_review_at', 'last_seen_at')
        and e.key !~ '^odoo_' and e.key !~ '_synced_at$';
      if ch is not null then
        insert into public.erp_status_events (doc, record_id, kind, old_status, new_status, changed) values (d, new.id, 'update', o->>'status', n->>'status', ch);
      end if;
    end if;
  exception when others then
    raise warning 'erp_log_doc_event %: %', d, sqlerrm;
  end;
  return coalesce(new, old);
end;
$$;
revoke all on function public.erp_log_doc_event() from public, anon, authenticated;

-- แนบไฟล์ / ความเห็น — args: doc, ช่องที่ชี้เอกสารแม่, kind, (entity_type ที่ต้องตรง ถ้ามี)
create or replace function public.erp_log_child_event()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  d text := tg_argv[0]; col text := tg_argv[1]; k text := tg_argv[2]; et text := tg_argv[3];
  n jsonb; pid text;
begin
  begin
    if not exists (select 1 from public.erp_event_watch where doc = d and kind = k) then return new; end if;
    n := to_jsonb(new);
    if et is not null and et <> '' and coalesce(n->>'entity_type', '') <> et then return new; end if;
    pid := n->>col;
    if pid is null or pid !~ '^[0-9a-fA-F-]{36}$' then return new; end if;
    insert into public.erp_status_events (doc, record_id, kind, snap)
    values (d, pid::uuid, k, jsonb_build_object('child_id', n->>'id', 'text', left(coalesce(n->>'body', n->>'file_name', n->>'label', ''), 300)));
  exception when others then
    raise warning 'erp_log_child_event %: %', d, sqlerrm;
  end;
  return new;
end;
$$;
revoke all on function public.erp_log_child_event() from public, anon, authenticated;

-- ตัวจดเดิม (เฉพาะสถานะ) → ตัวจดใหม่
drop trigger if exists erp_status_event_qt on public.erp_playground_quotations;
drop trigger if exists erp_status_event_so on public.so_orders;
drop trigger if exists erp_status_event_iv on public.erp_playground_sales_orders;
drop trigger if exists erp_status_event_mo on public.manufacturing_orders;
drop trigger if exists erp_status_event_dn on public.erp_playground_delivery_notes;
drop trigger if exists erp_status_event_bn on public.erp_playground_billing_notes;

do $$
declare r record;
begin
  for r in select * from (values
    ('ds', 'design_sheets'), ('task', 'erp_creative_tasks'), ('pt', 'pattern_tickets'),
    ('qt', 'erp_playground_quotations'), ('so', 'so_orders'), ('iv', 'erp_playground_sales_orders'), ('dn', 'erp_playground_delivery_notes'), ('as', 'after_sales_cases'),
    ('mo', 'manufacturing_orders'), ('wo', 'mo_work_orders'),
    ('pr', 'purchase_requests_v2'), ('po', 'purchase_orders_v2'), ('gr', 'goods_receipts_v2'),
    ('qc', 'qc_warehouse_items'), ('bn', 'erp_playground_billing_notes'), ('cb', 'china_bills'), ('lv', 'leave_entries')
  ) as t(doc, tbl)
  loop
    execute format('drop trigger if exists %I on public.%I', 'erp_doc_event_' || r.doc, r.tbl);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.erp_log_doc_event(%L)', 'erp_doc_event_' || r.doc, r.tbl, r.doc);
  end loop;
end $$;

drop trigger if exists erp_child_event_ds_att on public.erp_playground_attachments;
create trigger erp_child_event_ds_att after insert on public.erp_playground_attachments for each row execute function public.erp_log_child_event('ds', 'entity_id', 'attach', 'design_sheet');
drop trigger if exists erp_child_event_ds_cmt on public.design_sheet_comments;
create trigger erp_child_event_ds_cmt after insert on public.design_sheet_comments for each row execute function public.erp_log_child_event('ds', 'sheet_id', 'comment', '');
drop trigger if exists erp_child_event_task_att on public.erp_creative_attachments;
create trigger erp_child_event_task_att after insert on public.erp_creative_attachments for each row execute function public.erp_log_child_event('task', 'task_id', 'attach', '');
drop trigger if exists erp_child_event_task_cmt on public.erp_creative_comments;
create trigger erp_child_event_task_cmt after insert on public.erp_creative_comments for each row execute function public.erp_log_child_event('task', 'task_id', 'comment', '');
drop trigger if exists erp_child_event_pt_cmt on public.erp_comments;
create trigger erp_child_event_pt_cmt after insert on public.erp_comments for each row execute function public.erp_log_child_event('pt', 'entity_id', 'comment', 'pattern_tickets');
