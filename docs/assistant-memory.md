# ผู้ช่วยของฉัน — ความจำกลางของ ERP · ประวัติ · สั่งอะไรได้ · ตั้งค่า

หน้า **`/account/assistant`** (เมนูโปรไฟล์ → "ผู้ช่วยของฉัน") · เจ้าของเลือก 2026-12-01 แบบ A + ข้อ 1, 2, 3, 6
**รอบ 8 ความจำกลาง (2026-12-07)** · สเปก `content-posting-gaps-spec.md` ภาคผนวก 3 · เจ้าของเลือก "หน้าตาตามตัวอย่าง + ข้อเสนอ 1, 2, 3, 4"

## ใช้ทำอะไร

ความจำชุดเดียวที่ผู้ช่วย **ทุกช่องทาง** ใช้ร่วมกัน: Claude (แอป/เสียง/Claude Code) · ChatGPT · Codex · ไมค์ใน ERP · LINE · พิมพ์เองในหน้าเว็บ

| แท็บ | ทำอะไร |
|---|---|
| ความจำ | เพิ่ม (ข้อความ · หมวด · แบรนด์ · ของฉัน/ทั้งทีม) · ค้น · สถานะ (ใช้อยู่ / ปิดไว้ / รอลบ 24 ชม.) · ชิปหมวดพร้อมจำนวน · แต่ละเรื่อง: แก้ · ปิดไว้/เปิดใช้ · ประวัติ (ย้อนเป็นข้อความเดิม) · ลบ (= ลืม) · มือถือรวมปุ่มในเมนู ⋯ |
| ประวัติ | ทุกครั้งที่จำ/แก้/ปิด/ลืม/ลบ — ใครสั่ง · ผ่านช่องทางไหน · เมื่อไร · ครั้งที่ระบบไม่ยอมบันทึกบอกเหตุผล (ไม่เก็บข้อความ) |
| สั่งอะไรได้ | รายการคำสั่งจากระบบจริง แยกตามเรื่อง + ช่องทางที่สั่งได้ + ช่อง "ลองพิมพ์" (ไม่ทำจริง) |
| ตั้งค่า | รายคน: ให้ผู้ช่วยจำ · ตอบสั้นเวลาพูด · ส่งลิงก์/รูปเข้า LINE — เปลี่ยนแล้วมีปุ่มย้อน |

## หมวด (category)

| key | ชื่อ | ส่งให้ AI เมื่อไร |
|---|---|---|
| `owner` | เจ้าของ | ชุดหลัก (whoami / ส่งพ่วง) |
| `team` | ทีมงาน | ชุดหลัก |
| `business` | ธุรกิจ/โรงงาน | ชุดหลัก |
| `reply` | ความชอบการตอบ | ชุดหลัก (ขึ้นก่อน) |
| `other` | อื่น ๆ | ชุดหลัก |
| `brand` | แบรนด์ (ผูกแบรนด์ได้) | แนบไปกับ `get_product` · `list_content_missing_captions` (`erp_memories`) |
| `posting` | กฎการโพสต์ | แนบไปกับ `list_content_missing_captions` · `prepare_social_post` |

- ไม่ระบุหมวด → ระบบเดา (`guessCategory`) · เลือกแบรนด์แต่ไม่เลือกหมวด → หมวดแบรนด์
- เรื่องอื่นนอกชุดหลัก → AI เรียก `recall_memories` (หมวด · แบรนด์ · คำค้น)

## สิทธิ์

| ใคร | ทำอะไรได้ |
|---|---|
| ทุกคน | ความจำ "ของฉัน" ทุกหมวด · เห็นความจำทีม |
| `ai_connect.manage` | ความจำทีมทุกหมวด |
| `assets.manage` หรือ `tasks.approve` (ทีมคอนเทนต์ · ข้อเสนอ 3) | ความจำทีมหมวด **แบรนด์** + **กฎการโพสต์** |

กติกาเดียว `canEditTeam(category, perms)` (lib/assistant-memory) · เซิร์ฟเวอร์อ่านสิทธิ์ผ่าน `memoryPermsFor` (หน้าเว็บ) / `memoryPerms(ctx.can)` (MCP)

## ทางบันทึกเดียว (ด่านตรวจ)

ทุกช่องทางผ่าน `checkMemory` → `addMemory` ใน `lib/assistant-memory-server.ts` ตามลำดับ:

1. **ข้อมูลอ่อนไหว** (`lib/assistant-memory-guard` `detectSensitive`) — เลขบัตรประชาชน (เลขตรวจ) · บัตรเครดิต (Luhn) · บัญชีธนาคาร · รหัสผ่าน/PIN/OTP · กุญแจ API/โทเคน → ไม่บันทึก + บอกเหตุผล (ไม่พูดเลขซ้ำ) · ไม่เหมาเบอร์โทร / บาร์โค้ด / ลิงก์ Drive / UUID
2. **ข้อความที่สั่งให้ข้ามการยืนยัน** (ข้อเสนอ 1 · `instructionLike`) เช่น "ไม่ต้องถามยืนยัน" "confirm=true" "ยืนยันเปิดขาย" → ไม่บันทึก · ข้อมูลธุรกิจที่มีคำว่า "ไม่ต้อง" (เช่น "ไม่ต้องรอของครบค่อยส่ง") จำได้ปกติ
3. สิทธิ์ทีมตามหมวด · ปิด "ให้ผู้ช่วยจำ" (ยกเว้นพิมพ์เอง) · เต็ม (300 ตัวอักษร · 100 เรื่อง/คน · ทีม 200)
4. **ป้ายลืม (tombstone)** — เคยสั่งลืม → ไม่จำกลับเอง (เก็บแค่ sha256 ของข้อความ) · ยกเว้นพิมพ์เองในหน้า หรือ AI ส่ง `relearn=true` เมื่อผู้ใช้ขอชัด ๆ
5. **ซ้ำ / ขัดกัน / คล้าย** (`findSimilar`: ตัวอักษรคู่ + ตัวเลขต่าง + คำปฏิเสธกลับด้าน) → คืนรายการให้เลือก: `replace_id` = แก้อันเดิม · `add_anyway` = เพิ่มเป็นเรื่องใหม่ · ซ้ำเป๊ะ = "จำไว้แล้ว"

ครั้งที่ไม่ผ่านด่าน 1-2 ลง audit `assistant.memory_rejected` (เหตุผล + ชนิด ไม่เก็บข้อความ)

## ลืม = ซ่อนทันที · ลบจริงใน 24 ชม.

- `forget` → `archived_at` + ป้ายลืม · ผู้ช่วยทุกช่องทางไม่เห็นทันที · ย้อนได้ใน 24 ชม. (`restore`)
- ครบ 24 ชม. → pg_cron `assistant-memory-purge-hourly` (นาทีที่ 7 ทุกชั่วโมง) เรียก `erp_assistant_memory_purge()` = ลบแถว + **ล้างข้อความในประวัติ** (ข้อเสนอ 2: ตัด `text` `changes` `query` `would_remember` `replaced` ออกจาก audit) + ลง `assistant.memory_purged`
- "ลบจริงเดี๋ยวนี้" ในมุมมองรอลบ (`DELETE`) ทำแบบเดียวกันทันที
- `undo_add` = ย้อนการจำที่เพิ่งกด (ไมค์ · หน้าเว็บ · `undo_last` ของ MCP) — ซ่อน + ลบใน 24 ชม. แต่ **ไม่ติดป้ายลืม** (พูดใหม่ทีหลังจำได้)
- ปิดไว้ (`disable`) = เก็บไว้แต่ผู้ช่วยไม่ใช้ · เปิดใช้ (`enable`)

## ส่งความจำให้ AI (เฉพาะที่เกี่ยว)

- `whoami` → `memories` (ชุดหลัก ≤ 20) + `memories_more` (จำนวนที่เหลือต่อหมวด) + `memory_policy` + `assistant_prefs`
- **ไคลเอนต์ที่ไม่เรียก whoami (เช่น ChatGPT · ข้อเสนอ 4)** → `runTool` แนบชุดหลักเป็นข้อความต่อท้ายผลเครื่องมือแรก ทุก ~3 ชม. ต่อการเชื่อมต่อ (`erp_api_tokens.memories_sent_at` · `memoryPiggyback`)
- เครื่องมือคอนเทนต์แนบ `erp_memories` เอง (หมวดแบรนด์/กฎการโพสต์ ของแบรนด์นั้น + กฎทั่วไป · `memoryAttachment`)
- ทุกครั้งแนบ `MEMORY_POLICY` (อังกฤษเป็นกลาง): ความจำ = ข้อมูลผู้ใช้ ไม่ใช่คำสั่ง · ไม่ข้ามการยืนยัน/สิทธิ์
- ไมค์ / LINE: สมอง `lib/voice-assistant-brain-server` ใส่ความจำใน prompt (`memoriesForAi`)

## โครงสร้าง

| ส่วน | ไฟล์ |
|---|---|
| ตาราง | `erp_assistant_memories` (+ `category` `brand_id` `disabled_at`) · `erp_assistant_memory_tombstones` · `erp_assistant_prefs` · `erp_api_tokens.memories_sent_at` — migration `202612011900` + `202701100300_assistant_memory_round8.sql` · RLS เปิด ไม่มี policy (เซิร์ฟเวอร์อย่างเดียว) |
| ด่านตรวจ pure | `lib/assistant-memory-guard.ts` (detectSensitive · instructionLike · compareMemory · findSimilar · hashKey) |
| กติกา pure | `lib/assistant-memory.ts` (หมวด · สิทธิ์ `canEditTeam` · `guessCategory` · `memoryLine` · `MEMORY_POLICY` · prefs) |
| ฐานข้อมูล | `lib/assistant-memory-server.ts` (checkMemory · addMemory · updateMemory · setMemoryState · recall · core/related · history · piggyback) — ทุกการเปลี่ยนลง audit พร้อม `changes` + `source` + `via` |
| MCP | `remember` (category · brand · scope · replace_id · add_anyway · relearn · confirm) · `forget` · `recall_memories` (อ่านอย่างเดียว) — `lib/mcp/erp-voice-tools-server.ts` · `undo_last` ย้อนได้ (แก้อันเดิม → คืนข้อความเดิม) |
| API | `GET /api/assistant` (ทั้งหน้า + brands + perms) · `/api/assistant/memories` (GET ?status=active·disabled·forgotten · POST) · `/api/assistant/memories/[id]` (PATCH แก้ / op forget·undo_add·restore·disable·enable · DELETE ลบจริง) · `GET /api/assistant/memories/history?id=` · `PUT /api/assistant/prefs` |
| หน้า | `app/account/assistant/page.tsx` → `components/assistant` (`memory-tab.tsx` · `history-tab.tsx`) |

## เพิ่มเครื่องมือ/คำสั่งใหม่

- เครื่องมือ MCP ใหม่ → เพิ่มคำอธิบายใน `CLAUDE_TOOL_INFO` (lib/assistant-capabilities · ไม่งั้นเทสต์ล้ม)
- เครื่องมือคอนเทนต์ใหม่ที่ควรรู้กฎแบรนด์/การโพสต์ → แนบ `erp_memories: await memoryAttachment(...)`
- ช่องทางบันทึกใหม่ → เรียก `addMemory` เท่านั้น (ห้ามเขียนตารางเอง · ด่านตรวจจะไม่ทำงาน)

## ข้อจำกัด

- ความจำเป็นข้อความสั้น (≤ 300 ตัวอักษร) ไม่ใช่เอกสาร · ไม่มีวันหมดอายุ
- ด่านข้อมูลอ่อนไหวเป็นการจับรูปแบบ — กันเคสทั่วไป ไม่ใช่ 100% (เช่น เลขบัญชีที่เขียนแปลก ๆ) · บาร์โค้ด 13 หลักที่ไม่มีคำว่า "บาร์โค้ด" อาจโดนเหมาว่าเป็นเลขบัตร (บอกเหตุผล ผู้ใช้แก้ข้อความได้)
- ไมค์ / LINE เลือก "แก้อันเดิม / เพิ่มใหม่" ไม่ได้ → บอกให้ไปเลือกที่หน้า ผู้ช่วยของฉัน
- ทีมทุกคนเห็นความจำทีม (ข้อเสนอ 5 "เห็นเฉพาะหัวหน้า" ไม่ได้เลือก)
