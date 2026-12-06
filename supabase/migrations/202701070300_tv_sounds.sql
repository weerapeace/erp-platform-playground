-- 🔊 เสียงทีวีโรงงาน (เจ้าของเลือก 2026-12-06: เสียงอัด/อัปได้ + เสียงเตือน + เสียงแยกแผนก)
-- 1 แถว = 1 ช่องเสียง · key = new / done / alert / stale (ช่องกลาง) หรือ "<ชนิด>@<แผนก>" (เฉพาะแผนก)
-- ไม่มีแถว/ไม่มีไฟล์ = ใช้ช่องกลาง → ไม่มีอีก = เสียงสังเคราะห์ของระบบ
-- ไฟล์ ≤5 วิ (WAV โมโน 22.05kHz ≈ ≤300KB base64) เก็บเป็น data URL ในแถว · prev_* = เสียงก่อนหน้า 1 ชั้น
-- โครงเดียวกับ packing_sounds (ของกลาง lib/sound-slot-server) · แก้ผ่าน /api/tv/sounds (tv.manage) + audit
create table if not exists public.erp_tv_sounds (
  key              text primary key check (key ~ '^(new|done|alert|stale)(@[a-z0-9_-]{1,40})?$'),
  volume           real not null default 1 check (volume >= 0 and volume <= 1.5),
  audio_data       text check (audio_data is null or length(audio_data) <= 400000),
  audio_name       text,
  duration_ms      integer,
  prev_audio_data  text check (prev_audio_data is null or length(prev_audio_data) <= 400000),
  prev_audio_name  text,
  prev_duration_ms integer,
  updated_by       uuid,
  updated_by_name  text,
  updated_at       timestamptz not null default now()
);

alter table public.erp_tv_sounds enable row level security;
revoke all on public.erp_tv_sounds from anon, authenticated;

comment on table public.erp_tv_sounds is 'เสียงทีวีโรงงาน (แก้ผ่าน /api/tv/sounds เท่านั้น · ทีวีอ่านด้วยโทเคน)';
