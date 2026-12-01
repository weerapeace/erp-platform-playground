# ผู้ช่วยของฉัน — ความจำ · สั่งอะไรได้ · ตั้งค่า

หน้า **`/account/assistant`** (เมนูโปรไฟล์ → "ผู้ช่วยของฉัน") · เจ้าของเลือก 2026-12-01 แบบ A + ข้อ 1, 2, 3, 6

## ใช้ทำอะไร

| แท็บ | ทำอะไร |
|---|---|
| ความจำ | เรื่องที่สั่งให้ผู้ช่วยจำ เช่น "Eva ดูแลแบรนด์ JEAN10" — เพิ่มเอง · แก้ · ลบเข้าถัง (ย้อนได้) · กู้ · ลบถาวรจากถัง · **ความจำทีม** (ทุกคนเห็น · ตั้งได้เฉพาะสิทธิ์ `ai_connect.manage`) |
| สั่งอะไรได้ | รายการคำสั่งจากระบบจริง แยกตามเรื่อง + ช่องทางที่สั่งได้ (Claude · ไมค์ ERP · LINE) + ช่อง "ลองพิมพ์" (ไม่ทำจริง · ผ่านสมองไมค์/LINE) |
| ตั้งค่า | รายคน: ให้ผู้ช่วยจำ · ตอบสั้นเวลาพูด · ส่งลิงก์/รูปเข้า LINE — เปลี่ยนแล้วมีปุ่มย้อน |

## ความจำชุดเดียว ใช้ทุกช่องทาง

- **Claude (แอป/เสียง/Claude Code/Codex)**: `whoami` ส่ง `memories` + `assistant_prefs` · เครื่องมือ `remember` / `forget` (ทวนก่อนเสมอ) · `undo_last` ย้อนได้ (audit `ai_connect.remember` / `ai_connect.forget`)
- **ไมค์ใน ERP + LINE**: สมองกลาง `lib/voice-assistant-brain-server` ใส่ความจำใน prompt · คำสั่งใหม่ `remember` (VOICE_COMMANDS) → ถามยืนยัน (ปุ่ม "ใช่ จำไว้") → `addMemory` · ไมค์มีปุ่มย้อนในแจ้งผล
- ปิด "ให้ผู้ช่วยจำ" → ผู้ช่วยจดเพิ่มไม่ได้ และไม่ใช้ความจำส่วนตัว (ความจำทีมยังใช้) · พิมพ์เองในหน้ายังได้

## โครงสร้าง

| ส่วน | ไฟล์ |
|---|---|
| ตาราง | `erp_assistant_memories` (scope mine/team · source claude/mic/line/manual · archived_at = ถัง) · `erp_assistant_prefs` — migration `202612011900_assistant_memories.sql` · RLS เปิด ไม่มี policy (เซิร์ฟเวอร์อย่างเดียว) |
| กติกา pure | `lib/assistant-memory.ts` (cleanMemoryText · prefs · memoryPromptLines · จำกัด 300 ตัวอักษร / 100 เรื่องต่อคน / ใส่ prompt 40 เรื่อง) |
| ฐานข้อมูล | `lib/assistant-memory-server.ts` (list · add · update · archive/restore/purge · find · memoriesForAi · prefs) — ทุกการเปลี่ยนลง audit พร้อม `changes` |
| รายการคำสั่ง | `lib/assistant-capabilities.ts` — `CLAUDE_TOOL_INFO` ต้องมีทุกเครื่องมือของ `/api/mcp` (เทสต์ `assistant-memory.test` เช็ก) · คำสั่งไมค์มาจาก `VOICE_COMMAND_INFO` + ค่าตั้ง /admin/voice-assistant |
| API | `GET /api/assistant` (ทั้งหน้า) · `/api/assistant/memories` (GET ?trash=1 · POST) · `/api/assistant/memories/[id]` (PATCH แก้/op archive·restore · DELETE ลบถาวรจากถัง) · `PUT /api/assistant/prefs` |
| หน้า | `app/account/assistant/page.tsx` → `components/assistant` |

## เพิ่มเครื่องมือ/คำสั่งใหม่

- เครื่องมือ Claude ใหม่ → เพิ่มคำอธิบายใน `CLAUDE_TOOL_INFO` (ไม่งั้นเทสต์ล้ม) · รายการบนหน้าขึ้นเอง
- คำสั่งไมค์/LINE ใหม่ → เพิ่มใน `VOICE_COMMANDS` + `VOICE_TOPIC` / `VOICE_PERM` ใน assistant-capabilities

## ข้อจำกัด

- ความจำเป็นข้อความสั้น (≤ 300 ตัวอักษร) ไม่ใช่เอกสาร · ไม่มีวันหมดอายุ (ข้อเสนอ 5 ไม่ได้เลือก)
- Claude ไม่เสนอจำเอง (ข้อเสนอ 4 ไม่ได้เลือก) — จำเมื่อผู้ใช้สั่งเท่านั้น
- ช่อง "ลองพิมพ์" ลองได้เฉพาะสมองไมค์/LINE (เสียค่า AI ต่อครั้งเหมือนพูดจริง) · คำสั่ง Claude ต้องลองในแอป Claude
