-- บอทไลน์รับของ: ขั้น need_qty = ลืมใส่จำนวน รอพนักงานตอบแค่ตัวเลข (เจ้าของขอ 2026-12-19)
alter table public.online_receive_line_sessions drop constraint if exists online_receive_line_sessions_step_check;
alter table public.online_receive_line_sessions add constraint online_receive_line_sessions_step_check check (step in ('pick','confirm_qc','confirm_online','done','cancelled','undone','need_qty'));
