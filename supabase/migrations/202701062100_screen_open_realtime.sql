-- 🖥️ "เปิดหน้าบนจอ" (lib/screen-open): ห้อง Realtime private "screen:<user id>"
-- ฟังได้เฉพาะเจ้าของบัญชีเอง · ส่งได้เฉพาะเซิร์ฟเวอร์ (service role — ไม่ต้องมี policy INSERT ให้ผู้ใช้)
drop policy if exists screen_owner_read on realtime.messages;
create policy screen_owner_read on realtime.messages
  for select to authenticated
  using (realtime.topic() = 'screen:' || auth.uid()::text);
