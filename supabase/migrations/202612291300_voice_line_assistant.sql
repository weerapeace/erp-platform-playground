-- ผู้ช่วยสั่งงานผ่าน LINE (เจ้าของเลือก 2026-11-29 แบบ A + ข้อ 1,2,3) — docs/voice-assistant.md หัวข้อ "สั่งงานผ่าน LINE"
--
-- 1) erp_permissions_of_user(p_user) = รายการสิทธิ์ของผู้ใช้คนหนึ่ง (กฎเดียวกับ erp_my_permissions ทุกบรรทัด)
--    ทำไม: ข้อความ LINE ไม่มีการล็อกอินผ่านเบราว์เซอร์ (auth.uid() ว่าง) แต่ผู้ช่วยต้องเห็นเฉพาะหน้า/ข้อมูลที่คนนั้นมีสิทธิ์
--    ใช้ได้เฉพาะ service role (ฝั่งเซิร์ฟเวอร์) — ห้าม anon/authenticated เรียก (กันคนอ่านสิทธิ์ของคนอื่น)
-- 2) voice_line_sessions = ความจำบทสนทนาสั้น ๆ ต่อคน (ตัวเลือกที่ค้าง + 6 ประโยคล่าสุด · โค้ดถือว่าหมดอายุเมื่อเงียบเกิน 10 นาที)
--    เข้าถึงผ่านเซิร์ฟเวอร์เท่านั้น (RLS เปิด ไม่มี policy + revoke)

create or replace function public.erp_permissions_of_user(p_user uuid)
returns text[]
language plpgsql
stable security definer
set search_path to 'public'
as $function$
declare v_role text; v_perms text[]; v_lock text[];
begin
  select role into v_role from public.user_profiles where id = p_user and active = true;
  if v_role is null then return array[]::text[]; end if;
  if v_role = 'admin' then
    select coalesce(array_agg(key), array[]::text[]) into v_perms from public.erp_permissions;
    return v_perms;
  end if;
  v_lock := public.erp_app_lock_perms(p_user, v_role);
  select coalesce(array_agg(k), array[]::text[]) into v_perms
  from (
    select rp.permission_key as k
    from public.erp_role_permissions rp join public.erp_roles r on r.key = rp.role_key
    where rp.role_key = v_role and r.active = true
    union
    select permission_key from public.erp_user_permissions where user_id = p_user and mode = 'grant'
  ) base
  where k not in (
    select permission_key from public.erp_user_permissions where user_id = p_user and mode = 'revoke'
  )
  and (v_lock is null or k = any(v_lock));
  return v_perms;
end;
$function$;

revoke all on function public.erp_permissions_of_user(uuid) from public, anon, authenticated;
grant execute on function public.erp_permissions_of_user(uuid) to service_role;

create table if not exists public.voice_line_sessions (
  line_user_id text primary key,
  user_id      uuid not null references public.user_profiles(id) on delete cascade,
  turns        jsonb not null default '[]'::jsonb,
  pending      jsonb,
  updated_at   timestamptz not null default now()
);

alter table public.voice_line_sessions enable row level security;
revoke all on table public.voice_line_sessions from anon, authenticated;
