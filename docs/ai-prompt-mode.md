# โหมด prompt — ใช้ AI ฟรีแทนการเรียก API (ของกลาง)

> เจ้าของสั่ง 2026-12-04: "อยากให้มีระบบ prompt แทน API ถ้าไม่มีงบ ของทุกหน้าที่ใช้ AI · copy รูปไปพร้อมกับ prompt"

## ใช้ทำอะไร
ปุ่ม AI ที่เสียเงิน (ผ่านศูนย์ AI `/admin/paid-services`) มี 2 โหมด:

| โหมด | เมื่อไหร่ | ผู้ใช้ทำอะไร |
|---|---|---|
| ให้ AI ทำ | บริการเปิด + มีสิทธิ์ + ไม่เกินงบ | กดปุ่มเดิม ระบบเรียก AI ให้ |
| โหมด prompt (ฟรี) | บริการปิด / งบหมด / ไม่ได้รับสิทธิ์ / ไม่มีรหัส AI — **หรือผู้ใช้เลือกเองแม้มีงบ** | ① คัดลอก prompt + รูป → ② เปิด ChatGPT / Gemini ของเราเองแล้ววาง → ③ เอาผลกลับ (รูป: ลาก/Ctrl+V/เลือกไฟล์ · ข้อความ: วางในกล่อง) |

prompt ที่คัดลอก = ข้อความเดียวกับที่ส่ง AI ทุกตัวอักษร (สร้างจากฟังก์ชันเดียวกัน)

## ชิ้นส่วน
- `lib/ai-prompt-mode.ts` (pure) — ทะเบียนปุ่ม `AI_PROMPT_BUTTONS` · `effectiveMode` · `offReason` · ลิงก์แอป
- `lib/ai-prompt-mode-server.ts` — `promptStatus` (ใช้ได้ไหม + เหตุผล ผ่าน `aiStatus` ในศูนย์ AI) · `loadTemplate` · ประวัติ · prompt ที่เก็บไว้
- `components/ai-prompt-mode` — `useAiPrompt(key)` (จำโหมดที่เลือกต่อคน ข้ามเครื่อง ผ่าน `useUserPref`) · `AiModeSwitch` · `AiPromptPanel` · `AiPromptDialog` (ป๊อปโหมด prompt สำหรับปุ่มที่ไม่มีที่วางแผงในหน้า)
- `lib/ai-caption-prompt.ts` (pure) — รูปแบบคำตอบ + ตัวอ่านคำตอบที่วางกลับของแคปชั่น (`parseCaptionOptions` · `parseSingleCaption`) · `extractJsonObject` (ใน lib/ai-prompt-mode) อ่าน JSON ที่ห่อด้วย ```json / มีคำนำหน้า
- `components/ai-prompt-mode/template-card.tsx` — การ์ด "prompt กลางของปุ่ม AI" ในศูนย์ AI
- API `/api/ai-prompts` (GET สถานะ+prompt · POST ดาว · PUT/DELETE prompt กลาง) · `/api/ai-prompts/<id>` (แก้ชื่อ/ลบ/กู้ prompt ที่เก็บไว้)
- ตาราง `ai_prompts`: `kind=template` (ปุ่มละ 1 อันที่ใช้อยู่ · อันเก่า `is_active=false` = ประวัติ) · `kind=saved` (รายคน)

## วิธีใส่ให้ปุ่ม AI เดิม (รอบถัดไปทยอยทำทีละกลุ่ม)
1. ใส่แถวใน `AI_PROMPT_BUTTONS` (key = key ในศูนย์ AI · `result` = "text" หรือ "image" · `defaultPrompt` + `vars`)
2. ย้ายตัวประกอบ prompt ของฟีเจอร์เป็นฟังก์ชัน pure ที่รับ template (แบบ `typePrompt` ใน `lib/creative-studio-type.ts`) — API กับหน้าจอเรียกตัวเดียวกัน · API อ่าน prompt กลางด้วย `loadTemplate`
3. API ของฟีเจอร์รับ `prompt_only: true` → ประกอบ prompt ด้วยโค้ดเดียวกับตอนเรียก AI แล้วคืน `{ prompt, image_keys }` **โดยไม่เรียก AI** (เช็กแค่สิทธิ์พื้นฐานของปุ่ม · ไม่เช็กงบ/รหัส AI) · ห่อด้วย `buttonPrompt(admin, key, { role, details })` ให้แอดมินเติมข้อความก่อน/หลังได้จากศูนย์ AI
4. หน้าจอ:
```tsx
const ai = useAiPrompt("ai.xxx");            // ai.mode = โหมดที่ใช้จริง (จำต่อคน)
<AiModeSwitch ai={ai} />
{ai.mode === "api" ? <ปุ่มเดิม /> : <AiPromptPanel ai={ai} prompt={prompt} images={urls} result="text" onText={(t) => …} />}
// หรือแบบป๊อป: <AiPromptDialog ai={ai} open={open} title="…" load={() => api(..., { prompt_only: true })} onText={…} onClose={…} />
```
5. ผลแบบข้อความ: ขอคำตอบเป็น JSON ใน prompt · `onText` คืน **ข้อความ error** เมื่ออ่านไม่ออก → แผงโชว์เหตุผล + ปุ่ม "คัดลอกคำขอให้ AI ตอบใหม่" / "คัดลอก prompt ใหม่ทั้งหมด" (คืน void = สำเร็จ) · ใส่ key ที่ไม่ต้องมีโหมด prompt ใน `AI_PROMPT_NOT_NEEDED` (ศูนย์ AI แยกรายการ "ยังไม่มีโหมด prompt" ให้เอง)

## ห้ามใช้เมื่อไหร่
- AI ฟรีตามโควตา (Cloudflare) / งานอัตโนมัติเบื้องหลังที่ไม่มีคนกด
- ห้ามใส่รูปสินค้าที่ยังไม่เปิดตัวใน `images` — ผู้ใช้เป็นคนส่งออกไปแอปภายนอกเอง (สตูดิโอส่งเฉพาะรูปตัวอย่าง)

## สิทธิ์ / ประวัติ
- ใช้ / กดดาว = คนที่ล็อกอิน (หน้าเจ้าของปุ่มเช็กสิทธิ์ของมันเอง) · prompt ที่เก็บไว้เห็นเฉพาะเจ้าของ
- prompt กลาง = สิทธิ์ `admin.paid_services` · บันทึก/คืนค่าเดิม/ใช้อันเก่า → ลง audit (`ai_prompts`, `metadata.changes`) + ปุ่มย้อนกลับในแจ้งผล

## ข้อจำกัด
- คลิปบอร์ดถือรูปได้ทีละรูป → หลายรูปมีปุ่ม "รูป 2, 3…" · บางเบราว์เซอร์/แอปรับแค่รูป ไม่รับข้อความ → มีปุ่ม "เฉพาะข้อความ" แยก
- มือถือใช้ปุ่มแชร์ของเครื่อง (ส่งข้อความ + หลายรูปพร้อมกัน) — ถ้าเครื่องไม่รองรับ จะคัดลอกแทน
- โหมด prompt ไม่นับค่าใช้จ่ายในศูนย์ AI (ใช้บัญชี ChatGPT/Gemini ของผู้ใช้เอง)

## ปุ่มที่มีโหมด prompt แล้ว
| ปุ่ม | key | ผล |
|---|---|---|
| Studio — ตัวหนังสือศิลป์ | `ai.studio_type_art` | รูป |
| Studio — ป้าย/สติกเกอร์ (กล่องป้าย → ทำป้าย/สติกเกอร์) | `ai.studio_element_art` | รูป (พื้นใส) |
| Studio — คิดข้อความในกล่องจากรูป | `ai.studio_copy` | ข้อความ (3 แบบ · JSON หรือทีละบรรทัด) · ส่งรูปตัวอย่างไปด้วย |
| เขียนแคปชั่น AI (ลิ้นชักโพสต์: หลายแพลตฟอร์มในก้อนเดียว · อัลบั้มคอนเทนต์: ทีละแพลตฟอร์ม/คิวทุกแพลตฟอร์ม) | `ai.caption` | ข้อความ (JSON) · ส่งรูปที่เลือกไปด้วย |
| วางแผนคอนเทนต์ทั้งชุด | `ai.mass_plan` | ข้อความ (ตัวอ่านผลเดิม) |
| ร่างโปรไฟล์แบรนด์ | `ai.brand_profile` | ข้อความ (JSON) |
| Design Library — รูปกระเป๋าแต่ละด้าน (หน้าสูตร → ขั้น 1 วาดกรอบ) | `ai.design_library_side` | รูป · ส่งรูปด้านหน้าไปด้วย (ฝั่ง API ใช้ `aiImage(..., { refs })` → /images/edits) |

ยังไม่มี: เขียนแคปชั่นหลายคอนเทนต์ทีเดียว (หน้ารายการคอนเทนต์) = ใช้ AI ในระบบเท่านั้น

## prompt คัดลอกอย่างเดียว (`copyOnly` · 2026-12-14)
ฟีเจอร์ที่ไม่มี AI ในระบบคู่กัน แค่ให้คัดลอก prompt ไปวางเอง แต่อยากให้แอดมินแก้ prompt กลางได้ (มีประวัติ/ย้อนกลับ/audit แบบเดียวกัน):
1. ใส่แถวใน `AI_PROMPT_BUTTONS` พร้อม `copyOnly: true` · key ขึ้นต้น `copy.` · **ไม่ต้อง**ลง `lib/paid-services` (`isPromptKey` ยอมให้ · `promptStatus` คืน available=false ไม่เรียกศูนย์ AI)
2. หน้าจออ่านด้วย `useAiPrompt(key).template` แล้วเติมตัวแปรเอง · แอดมินแก้จากป๊อปของฟีเจอร์ได้ด้วย `PromptTemplateModal` (`components/ai-prompt-mode/template-card.tsx`)
3. ศูนย์ AI โชว์ป้าย "คัดลอกอย่างเดียว" ในรายการ

| ปุ่ม | key | ที่ไหน |
|---|---|---|
| สร้างการ์ดด้วย AI — การ์ดเรียบ / การ์ดพับ (EN + ไทย) | `copy.gift_card_flat` · `copy.gift_card_flat_th` · `copy.gift_card_fold` · `copy.gift_card_fold_th` | แม่แบบการ์ด → ปุ่ม "Prompt การ์ด AI" (docs/order-gift-cards.md) |
| สตูดิโอวิดีโอ — แผ่นสติกเกอร์ / ภาพสมจริง / พื้นหลังฉาก | `copy.promo_sticker_sheet` · `copy.promo_real_image` · `copy.promo_background` | สตูดิโอวิดีโอโปรโมท → แผงซ้าย แท็บ สร้าง → Gemini / ChatGPT (prompt อยู่ `lib/promo-video/create-prompts.ts`) |
