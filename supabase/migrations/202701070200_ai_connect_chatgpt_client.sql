-- 🔑 ประตู AI ของ ERP รับ ChatGPT (Developer mode) — เพิ่มชนิดแอป 'chatgpt' (ขยายรายการที่ยอมรับเท่านั้น ไม่แตะข้อมูลเดิม)
--   ใช้กับ lib/ai-connect.ts AiConnectClient · lib/ai-connect-oauth.ts clientKindOf · docs/ai-connect.md
alter table erp_oauth_clients drop constraint if exists erp_oauth_clients_kind_check;
alter table erp_oauth_clients add constraint erp_oauth_clients_kind_check
  check (kind = any (array['claude_code','codex','claude_app','chatgpt','other']));
alter table erp_api_tokens drop constraint if exists erp_api_tokens_client_check;
alter table erp_api_tokens add constraint erp_api_tokens_client_check
  check (client = any (array['claude_code','codex','claude_app','chatgpt','other']));
