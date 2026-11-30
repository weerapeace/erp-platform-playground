-- ประตู Claude/Codex: เพิ่มภาษาพม่า (my) ให้คนที่คุยกับ AI (เจ้าของขอ 2026-11-30 — พนักงานพม่าสั่งเป็นพม่า สลับอังกฤษได้)
-- ร่างจาก AI จดภาษาที่คนสั่งใช้ → ต้องรับค่า 'my' ด้วย · docs/ai-connect.md
alter table public.ai_drafts drop constraint if exists ai_drafts_lang_check;
alter table public.ai_drafts add constraint ai_drafts_lang_check check (lang in ('th', 'en', 'my'));
