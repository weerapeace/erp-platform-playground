# ห้องแชทรวม (Unified Chat Inbox) — `/chat`

เจ้าของอนุมัติเริ่มเฟส 0+1 (2026-11-15) · เป้าหมาย: ตอบแชทลูกค้าทุกช่องทางจากที่เดียวใน ERP แทน BigSeller

> ⚠️ ระหว่างที่ยังใช้ BigSeller อยู่ — **ให้พนักงานตอบแชทจากที่เดียว** (ร้านไหนย้ายมา ERP แล้ว ให้เลิกตอบร้านนั้นใน BigSeller)
> ไม่งั้นลูกค้าได้คำตอบซ้ำ/ขัดกัน และสถานะ "ตอบแล้ว/ยังไม่ตอบ" สองระบบไม่ตรงกัน

## เฟส

| เฟส | อะไร | สถานะ |
|---|---|---|
| 0 | ตรวจคู่มือ API แชทของทุกแพลตฟอร์ม + หา LINE OA ของร้าน + เช็กลิสต์ให้เจ้าของ | เอกสารนี้ |
| 1 | หน้าแชท 3 ช่อง + LINE (รับ/ตอบ/แจ้งเตือน) | ทำแล้ว 2026-11-15 — รอเจ้าของต่อ OA ร้าน (เช็กลิสต์ A) ถึงจะมีแชทเข้า |
| 2 | Lazada · TikTok · Shopee ทีละร้าน (เมื่อได้สิทธิ์) | ทำแล้ว 2026-11-25 — Shopee LM พร้อมใช้ (ต้องติ๊ก "รับแชท") · TikTok รอสิทธิ์ (เช็กลิสต์ D) · Lazada รอแอปแชท + ห้ามดึงเป็นรอบ (เช็กลิสต์ B) |
| 3 | แผงข้าง: ออเดอร์ · สต็อก · การ์ดสินค้า · ข้อความสำเร็จรูป · มอบหมาย (ครบชุด) | ยังไม่เริ่ม |
| 4 | Facebook / Instagram (รอ Meta App Review) + AI ร่างคำตอบ | ยังไม่เริ่ม |

---

## เฟส 0 — ผลตรวจ

### 0.1 LINE ที่ต่อกับ ERP อยู่ตอนนี้ (ตรวจ 2026-11-15 จาก DB + Vercel env — ดูแค่ชื่อค่า ไม่เปิดรหัสลับ)

- **บอท LINE ใน ERP มีตัวเดียว** = "บอทหลัก" ใน `china_app_settings.line_config` (ไม่มีบอทเสริมใน `bots`)
  - ใช้ส่ง/รับในกลุ่มพนักงาน 8 กลุ่ม: test · bills · creative · transfers · design_idea · design_intake · purchase_capture · purchase_request
  - เป็นบอทภายใน **ไม่ใช่ OA ร้านที่ลูกค้าทักมา**
  - ⚠️ บอทหลักยังไม่ได้ตั้ง Channel secret (ทั้งใน DB และ env `LINE_CHANNEL_SECRET`) → ตัวรับ webhook ไม่ได้ตรวจลายเซ็นของบอทหลัก
    (ระบบกลุ่มเดิมกันของปลอมด้วยการถามกลับไปที่ LINE แทน) — **แชทลูกค้าจะบังคับต้องมี Channel secret เสมอ**
- **LINE OA ของร้านเว็บ** (`LINE_OA_TOKEN_<SLUG>` ใน `lib/webshop-line.ts`) — **ยังไม่ได้ตั้งเลยสักร้าน** (Vercel production ไม่มี env ชื่อ `LINE_OA_TOKEN_*`)
  - `store_settings.line_notify_enabled` = 0 (IG International, Pixiedustie) · Louis Montini ไม่มีค่า
- ร้าน LINE SHOPPING ที่บันทึกใน `platform_accounts` (code `line_shopping`):
  - Louis Montini → `https://shop.line.me/@louismontini`
  - IG International → `https://shop.line.me/@iginternational`
  - → น่าจะเป็น OA `@louismontini` และ `@iginternational` (ต้องให้เจ้าของยืนยัน)
- สรุป: **OA ร้านที่รับแชท LINE SHOPPING ยังไม่ได้ต่อเข้า ERP** → เจ้าของต้องบอกว่าแบรนด์ไหนใช้ OA ไหน แล้วเพิ่มเป็น "บอทเสริม" ในศูนย์ LINE (ใส่ token + Channel secret เอง)
- **Webhook ของ OA ร้านตอนนี้ชี้ไปไหน — ยังตรวจไม่ได้** (ต้องมีโทเคนของ OA นั้นก่อน) → หลังเพิ่มบอทแล้ว หน้าตั้งค่าแชทจะมีปุ่ม "ดู webhook ตอนนี้" (อ่านอย่างเดียว ไม่เปลี่ยนอะไร)

### 0.2 คู่มือ API แชทของแต่ละแพลตฟอร์ม

ตรวจจากคู่มือทางการ 2026-11-15 · [ยังยืนยันไม่ได้] = หน้าคู่มือต้องล็อกอิน/ไม่ได้เขียนไว้

| | LINE | Lazada | Shopee | TikTok Shop | Facebook / IG |
|---|---|---|---|---|---|
| ชื่อ API | Messaging API | IM (Instant Messaging) | `v2.sellerchat.*` | Customer Service API | Messenger Platform / Instagram Messaging |
| ต้องมีอะไร | Channel access token + Channel secret ของ OA | แอปหมวด **"In-house IM Chat"** (ผู้ขายทำเอง) — คนละหมวดกับแอปสินค้า/ออเดอร์ · ยื่นใน App Console รีวิว ~1 วัน | แอปชนิด **Seller In-house System** เท่านั้น (ชนิด ERP System = "ทุก API ยกเว้น Chat") | scope `seller.customer_service` (จำกัด ต้องขออนุมัติ) — ผู้ขายทำเองมีข้อยกเว้น · **ต้องส่งภาพหน้าจอ + คลิป 30–90 วิ ของหน้าแชทที่ทำเสร็จแล้ว** และต้องต่อออเดอร์/คืนสินค้าไว้แล้ว | `pages_messaging` (+`pages_manage_metadata`) · IG `instagram_business_manage_messages` · ต้อง App Review |
| รับข้อความ | webhook (LINE ส่งมาเอง · อาจส่งซ้ำ) | push LPM "IM Send Message" (ต้องตอบ 200 ใน 0.5 วิ · URL ต้องใช้ใบรับรอง **OV/EV** — Vercel เป็น DV ⚠️) หรือดึงเอง `/im/session/list` | push code 10 `webchat_push` (ตอบใน 2 วิ · อาจซ้ำ) — ชนิด ERP System สมัครไม่ได้ | webhook `NEW_MESSAGE` / `NEW_CONVERSATION` | webhook field `messages` |
| ส่ง | reply (ฟรี) / push (นับโควตา) | `/im/message/send` ข้อความ · รูป · วิดีโอ 3–180 วิ · การ์ดสินค้า · การ์ดออเดอร์ · คูปอง | ข้อความ · รูป · การ์ดสินค้า [ยังยืนยันไม่ได้ — หน้าคู่มือต้องล็อกอิน] | ข้อความ · รูป · **วิดีโอได้** · การ์ดสินค้า/ออเดอร์/คืนสินค้า/คูปอง/ขนส่ง | ข้อความ · รูป · วิดีโอ |
| ช่วงเวลาตอบ | โทเคนตอบฟรี **ใช้ได้ 1 นาที** ครั้งเดียว · หลังจากนั้นส่งได้แต่เป็น push นับโควตา (คนที่ไม่ใช่เพื่อน push ได้ 7 วัน) | ไม่ได้เขียนไว้ | ไม่ได้เขียนไว้ | ร้านมี 7 วันก่อนปิดเอง · เริ่มแชทเองได้เฉพาะลูกค้าที่ทักใน 30 วัน / สั่งซื้อใน 60 วัน | **24 ชม.** (แท็ก HUMAN_AGENT = 7 วัน ต้องขอสิทธิ์) · แท็ก POST_PURCHASE_UPDATE ฯลฯ ใช้ไม่ได้แล้วตั้งแต่ 27 เม.ย. 2026 |
| ความยาวข้อความ | 5,000 ตัวอักษร | ไม่ได้เขียนไว้ | ไม่ได้เขียนไว้ | **2,000** ตัวอักษร | IG 1,000 ไบต์ · Messenger ~2,000 [ยังยืนยันไม่ได้] |
| รูป | HTTPS JPEG/PNG ≤10MB · รูปลูกค้าต้องดึงทันที (LINE ลบทีหลัง) | ส่งเป็น URL + กว้าง/สูง | อัปโหลดก่อน | jpg/gif/webp/png ≤10MB อัปโหลดก่อน | IG png/jpeg ≤8MB · วิดีโอ ≤25MB |
| อ่านแล้ว | `markAsRead` ด้วยโทเคนจาก webhook (ต้องเปิดโหมด "แชท") | `/im/session/read` | มี [ยังยืนยันไม่ได้] | `/messages/read` | webhook `message_reads` |

**ข้อสรุปที่ต้องรู้:**

1. **LINE: ตอบช้ากว่า 1 นาที = กินโควตา** — พนักงานส่วนใหญ่ตอบช้ากว่านั้น → คำตอบจาก ERP ส่วนใหญ่จะนับโควตาเดือนของ OA (แพ็กเกจฟรี 300 ข้อความ/เดือน)
   - การตอบในแอป LINE OA เอง (แชท 1:1) โดยทั่วไปไม่นับโควตา [ยังยืนยันไม่ได้ — เช็กแพ็กเกจใน manager.line.biz]
   - คำตอบที่พนักงานพิมพ์ในแอป LINE OA **จะไม่เข้า ERP** (LINE ไม่ส่งสำเนาคำตอบมาที่ webhook) → ห้องใน ERP จะดูเหมือน "ยังไม่ตอบ" → ให้ตอบที่เดียว
   - LINE SHOPPING: แชทผู้ซื้อวิ่งเข้า OA ของร้าน (ข้อมูลภายนอก — คู่มือ LINE SHOPPING เขียนแค่ webhook ออเดอร์) → ต้องทดสอบจริงหลังต่อ OA
2. **ด่านคือ "สิทธิ์" ไม่ใช่เทคนิค**:
   - Lazada ต้องยื่นแอปใหม่หมวด In-house IM Chat (แอป Seller In-house ที่ LM ยื่นไว้เป็นคนละหมวด)
   - Shopee: แอป "Louis Montini ERP" เป็นชนิด **Seller In-house System = มีสิทธิ์ Chat API อยู่แล้ว** ✅ (ต้องเช็กว่าสมัคร push `webchat_push` ได้)
   - TikTok: ต้องมีหน้าแชทที่ใช้งานได้ก่อน แล้วอัดคลิปไปยื่น → ทำเฟส 1 (หน้าแชท + LINE) ก่อน แล้วใช้หน้านั้นยื่น
   - Meta: ต้อง App Review (เฟส 4)
3. **Lazada push ต้องใช้ใบรับรอง OV/EV** — โดเมน Vercel ใช้แบบ DV → push น่าจะสมัครไม่ผ่าน → แผนสำรอง = ดึงข้อความเองทุก 1–2 นาที (cron · `recordWorkerRun`)
4. **ตัวรับ webhook ต้องตอบเร็ว** (Lazada 0.5 วิ · Shopee 2 วิ · LINE ส่งซ้ำได้) → ตอบ 200 ก่อน แล้วค่อยบันทึกใน `after()` · กันข้อความซ้ำด้วยรหัสข้อความ / `webhookEventId`

แหล่งที่อ่าน: developers.line.biz/en/reference/messaging-api · /docs/messaging-api/{mark-as-read,pricing,receiving-messages} ·
open.lazada.com (api /im/message/send, /im/message/list · doc app categories nodeId=10533 · LPM IM push nodeId=29537) ·
open.shopee.com/developer-guide/14 · /push-mechanism/10 ·
partner.tiktokshop.com/docv2/page/{customer-service-api-overview, send-message-202606, get-conversations-202309, upload-image-for-buyer-messages-202309, tts-webhooks-overview, rate-limits} ·
developers.facebook.com/documentation/business-messaging/messenger-platform/{send-messages,policy,webhooks} · instagram-platform messaging-api

---

## เฟส 1 — สิ่งที่ทำ (เจ้าของอนุมัติ 2026-11-15)

### ข้อมูล (ตารางใหม่ 2 ตาราง — แบบเดียวใช้ได้ทุกช่องทาง)

**`chat_conversations`** = ห้องแชท 1 ห้อง ต่อ ลูกค้า 1 คน × บัญชีร้าน 1 บัญชี

| ช่อง | ความหมาย |
|---|---|
| `channel` | ช่องทาง: line · lazada · shopee · tiktok · facebook · instagram |
| `brand_id` | แบรนด์ (จากบัญชีร้านที่รับแชท) |
| `account_ref` | บัญชีที่รับ เช่น คีย์บอท LINE / shop id |
| `external_id` | รหัสห้องฝั่งแพลตฟอร์ม (LINE = userId ของลูกค้า) · ไม่ซ้ำต่อ (channel, account_ref) |
| `customer_name` · `customer_avatar` | ชื่อ/รูปที่ลูกค้าตั้งในแอป |
| `assigned_to` · `assigned_name` | คนรับผิดชอบห้องนี้ |
| `status` | open (ยังเปิด) / done (จบแล้ว) — ลูกค้าทักใหม่ = กลับเป็น open เอง |
| `last_message_at` · `last_preview` · `last_direction` | ข้อความล่าสุด (ไว้เรียงรายการ + รู้ว่า "ยังไม่ตอบ") |
| `unread_count` | ข้อความลูกค้าที่ยังไม่มีใครเปิดอ่าน |
| `reply_until` | ตอบได้ถึงเมื่อไหร่ (กติกาแต่ละช่องทาง) |
| `reply_token` · `reply_token_at` | (LINE) โทเคนตอบกลับฟรีล่าสุด — ไม่ส่งไปหน้าเว็บ |

**`chat_messages`** = ข้อความ 1 ข้อความ

| ช่อง | ความหมาย |
|---|---|
| `conversation_id` | อยู่ห้องไหน |
| `direction` | in (ลูกค้าส่งมา) / out (เราส่งไป) |
| `sender_type` | customer · staff · system |
| `text` | ข้อความ |
| `attachments` | รูป (เก็บเป็นกุญแจไฟล์ R2) / การ์ดสินค้า |
| `external_message_id` | รหัสข้อความฝั่งแพลตฟอร์ม — ไม่ซ้ำในห้อง (กัน LINE ส่งซ้ำ) |
| `sent_by` · `sent_by_name` | พนักงานที่ส่ง |
| `sent_at` | เวลา |
| `send_status` · `send_error` · `send_via` | received / sent / failed · เหตุผลถ้าส่งไม่ได้ · reply (ฟรี) หรือ push (กินโควตา) |

ความปลอดภัย: เปิด RLS ไม่มี policy + ถอนสิทธิ์ anon/authenticated → อ่าน/เขียนได้ทาง API ฝั่งเซิร์ฟเวอร์เท่านั้น (ตรวจสิทธิ์ `chat.*` ทุกครั้ง) · ไม่มีฟังก์ชัน SECURITY DEFINER ใหม่

### สิทธิ์ใหม่ 4 ตัว

`chat.view` ดูห้องแชท · `chat.reply` ตอบลูกค้า · `chat.assign` มอบหมาย/ปิดห้อง · `chat.settings` ตั้งค่า OA/ข้อความสำเร็จรูป
(ค่าเริ่ม: admin + manager ได้ครบ · ตำแหน่งอื่นเจ้าของติ๊กเองที่หน้าสิทธิ์)

### ตัวต่อช่องทาง (`lib/chat/`)

ทุกช่องทางทำตามแบบเดียว: แปลง webhook → ข้อความกลาง · ดึงประวัติ (ช่องที่ต้องถามเอง) · ส่งข้อความ/รูป · ทำเครื่องหมายอ่านแล้ว
เพิ่มช่องทางใหม่ = เพิ่ม 1 ไฟล์ + 1 บรรทัดในทะเบียน · เฟสนี้ทำเฉพาะ LINE

### LINE

- รับ: ใช้ตัวรับกลางเดิม `app/api/china-pay/line-webhook` — เพิ่มทางแยก "แชท 1:1 จาก OA ที่เปิดรับแชท" (กลุ่มเดิมทำงานเหมือนเดิมทุกอย่าง)
  - บังคับตรวจลายเซ็น (ต้องมี Channel secret) · ข้อความซ้ำจาก LINE ไม่บันทึกซ้ำ · รูปเก็บลง R2 (`chat/line/...`)
- ส่ง: ลูกค้าทักมาไม่เกิน ~50 วินาที (โทเคนตอบฟรีของ LINE ใช้ได้ 1 นาที ครั้งเดียว) = ตอบฟรี · เกินนั้น = ส่งแบบ push (นับโควตาเดือน)
  - หน้าแชทโชว์โควตาที่เหลือ + ป้าย "ข้อความนี้จะนับโควตา" ก่อนกดส่ง · โควตาหมด = บอกเป็นภาษาคน (ตัวส่งกลาง `lineErrorText`)
  - เปิดห้อง = ทำเครื่องหมาย "อ่านแล้ว" ฝั่งลูกค้าด้วย `markAsRead` (โทเคนจาก webhook · ต้องเปิดโหมดแชทใน OA)
- กันซ้ำ: LINE อาจส่ง event ซ้ำ → ไม่บันทึกซ้ำ (รหัสข้อความ)
  - ทุกการส่งของพนักงานลง audit (`chat.send`)
- OA ร้านเพิ่มเป็น "บอทเสริม" ในศูนย์ LINE เดิม (ใส่ token + Channel secret เอง) แล้วติ๊ก "รับแชทลูกค้า" + เลือกแบรนด์ในหน้าตั้งค่าแชท

### หน้า `/chat` (3 ช่อง · มือถือ = ทีละช่อง)

- ซ้าย: รายการห้อง · ป้ายช่องทาง · กรองช่องทาง/แบรนด์ · สวิตช์ "ยังไม่ตอบ" · "ของฉัน"
- กลาง: ข้อความ · กล่องตอบ · แนบรูป · ส่งการ์ดสินค้า (`SkuPicker` / `ParentSkuPicker` เดิม) · ข้อความสำเร็จรูป · ป้ายเตือนหมดเวลาตอบ/จะกินโควตา
- ขวา: ลูกค้า · แบรนด์ · ออเดอร์ล่าสุด (ถ้ารู้ว่าเป็นใคร) · สต็อกสินค้าที่ถาม · มอบหมาย (`UserPicker`) · ปุ่ม "จบแล้ว"
- `?brand=<id>` กรองแบรนด์ (ลิงก์จากหน้าแบรนด์)

### ข้อความสำเร็จรูป

ใช้ตัวแทนค่าตัวแปรเดิมของระบบแคปชั่น (`renderCaption` ใน `lib/caption-template.ts`) แต่เก็บรายการแยก (`ui_config` key `chat_quick_replies` · ค่ากลาง + ต่อแบรนด์)
— ไม่ใส่ปนในตารางแม่แบบแคปชั่น เพราะหน้าคอนเทนต์จะเห็นข้อความแชทปนในรายการแม่แบบ

### แจ้งเตือน

- ลูกค้าทักห้องที่ "ตอบแล้ว/ใหม่" → กระดิ่ง 1 ครั้ง (ไม่เด้งทุกข้อความ) ถึงคนที่รับผิดชอบห้อง · ยังไม่มีคนรับ = คนที่มีสิทธิ์ `chat.reply` (ผ่าน `bellAllowed`)
- กระดิ่ง → web push อัตโนมัติ (ประเภทใหม่ "แชทลูกค้า" ใน `PUSH_CATEGORIES` ปิดเองได้รายคน)
- แท็บ "แชท" ในศูนย์แจ้งเตือน (`CENTER_TABS` + `notify-sources`) = ห้องที่ยังไม่ตอบ กดแล้วเปิดห้องนั้น

### รายการไฟล์ (เฟส 1)

ใหม่:

| ไฟล์ | ทำอะไร |
|---|---|
| `supabase/migrations/202612180200_chat_inbox.sql` | 2 ตาราง + RLS + สิทธิ์ 4 ตัว + ให้ admin/manager (**applied 2026-11-15**) |
| `lib/chat/types.ts` | แบบข้อมูลกลาง (ห้อง · ข้อความ · ไฟล์แนบ · ค่าตั้ง) |
| `lib/chat/rules.ts` | กติกาล้วน: ตอบฟรีได้ไหม · ยังไม่ตอบไหม · แจ้งเตือนเมื่อไหร่ · ความยาวข้อความต่อช่องทาง · ตัวกรอง · ข้อความสำเร็จรูป |
| `lib/chat/line.ts` | ตัวต่อ LINE ส่วนกติกาล้วน: เลือก event 1:1 · แปลงเป็นข้อความกลาง |
| `lib/chat/line-server.ts` | ตัวต่อ LINE ส่วนคุยกับ LINE: ดึงชื่อ/รูปลูกค้า · รูปลง R2 · ส่ง reply/push · การ์ดสินค้า Flex · อ่านแล้ว · โควตา · ดู webhook |
| `lib/chat/registry.ts` | ทะเบียนช่องทาง `CHAT_ADAPTERS` (เพิ่มช่องทาง = 1 ไฟล์ + 1 บรรทัด) |
| `lib/chat/store.ts` | บันทึกข้อความเข้า/ออก (`ingestInbound` / `recordOutbound`) + กระดิ่ง `chat.new_message` + นับห้องรอ |
| `lib/chat/products.ts` | การ์ดสินค้าจากข้อมูลจริง (ราคา/ลิงก์จากรายการบนร้านของช่องทางนั้น) + สต็อกสินค้าที่คุย |
| `lib/chat/settings.ts` | อ่าน/บันทึก `ui_config` key `chat_settings` |
| `app/api/chat/conversations/route.ts` · `[id]/route.ts` · `[id]/send/route.ts` · `summary/route.ts` · `settings/route.ts` | API (ตรวจสิทธิ์ `chat.*` · audit ทุกการส่ง/มอบหมาย/ตั้งค่า) |
| `app/chat/page.tsx` + `components/chat-inbox/*` | หน้า 3 ช่อง (รายการ · ข้อความ+กล่องตอบ · ลูกค้า) + ตั้งค่า |
| `components/work-popup/chat-tab.tsx` | แท็บ "แชท" ในศูนย์แจ้งเตือน |
| `lib/__tests__/chat-rules.test.ts` · `chat-line.test.ts` | เทสต์กติกา + การแปลง event LINE |

แก้:

| ไฟล์ | แก้อะไร |
|---|---|
| `app/api/china-pay/line-webhook/route.ts` | เพิ่มทางแยกแชท 1:1 (กลุ่มเดิมไม่แตะ) |
| `lib/menu-permissions.ts` | กฎเมนู `/chat` → `chat.*` |
| `components/work-popup/float-pref.ts` · `index.tsx` · `lib/notify-sources.ts` · `lib/push-categories.ts` | แท็บ + แหล่งแจ้งเตือน + ประเภท push |
| `lib/brand-hub.ts` · `lib/brand-hub-server.ts` · `components/brand-hub/sections.ts` | การ์ด "แชทยังไม่ตอบ" + ตัวนับ + ลิงก์ `/chat?brand=` |
| `lib/audit-entities.ts` | ชื่อสวยในหน้าประวัติ (ห้องแชท) |
| `lib/shared-parts-registry.ts` | ลงทะเบียน key `chat-inbox` (lib/chat) |
| `components/auth/index.tsx` | ชนิดสิทธิ์ `chat.*` + สำรองของ manager |
| `lib/image-resize.ts` | เพิ่ม `toChatJpeg` (ย่อเป็น JPEG — LINE ไม่รับ webp) |

### เพิ่มช่องทางใหม่ (เฟส 2)

1. ตัวต่อ 1 ไฟล์ `lib/chat/<ช่องทาง>-server.ts`: แปลงข้อความเข้าเป็น `ChatInbound` + ฟังก์ชันส่ง/อ่านแล้ว
2. รับเข้า: webhook ของช่องทาง (ตอบ 200 ก่อน แล้วทำใน `after()`) หรือ cron ดึงเอง (เรียก `recordWorkerRun` + ลงทะเบียน `lib/ai-office`) → `ingestInbound`
3. เพิ่ม 1 บรรทัดใน `CHAT_ADAPTERS` (`lib/chat/registry.ts`) — หน้า `/chat` ส่งได้ทันที
4. ช่วงเวลาตอบ/ความยาวข้อความ แก้ที่ `CHAT_CHANNEL_INFO` (`lib/chat/rules.ts`)

ไม่แตะ: ระบบกลุ่มไลน์เดิม (คำสั่งซื้อ/งานออกแบบ/ไอเดีย) · การตั้งค่า OA จริง · BigSeller · สต็อก

---

## เฟส 2 — ร้านค้าออนไลน์ (เจ้าของเลือกข้อ 1–6 จาก widget · 2026-11-25)

### สถานะร้านตอนทำ (ตรวจ DB 2026-11-25)

| ร้าน | การเชื่อมต่อ | แชท |
|---|---|---|
| Shopee · Louis Montini (shop 9944732) | ต่ออยู่ (แอป Seller In-house System) | ✅ ใช้ได้ — ติ๊ก "รับแชท" ในตั้งค่าห้องแชท |
| Shopee · IG International | Shopee ไม่อนุญาต (ไม่ใช่ Mall/Managed) | ❌ |
| TikTok · Louis Montini | ต่ออยู่ · สิทธิ์ 8 ตัว ยังไม่มี `seller.customer_service` | ⏳ เช็กลิสต์ D |
| Lazada · LM + IG | ต่ออยู่ (แอปสินค้า/ออเดอร์) | ⏳ ต้องมีสิทธิ์ IM — กด "ดึงแชทตอนนี้" เพื่อทดสอบ (อ่านอย่างเดียว) · ไม่ได้ = เช็กลิสต์ B |

### ทำงานยังไง

- **ร้านต้องติ๊ก "รับแชท"** ในตั้งค่าห้องแชท (`ChatSettings.shops` key `<ช่องทาง>:<brand_id>`) — ยังไม่ติ๊ก = ไม่ดึง ไม่เด้งกระดิ่ง
- **ดึงเอง** (`lib/chat/shop-sync.ts`): หน้า `/chat` เปิดอยู่ → `POST /api/chat/sync` ทุก 30 วิ · ไม่มีใครเปิด → `/api/cron/chat-sync` ทุก 3 นาที (ออฟฟิศทีม AI "ผู้ดึงแชทร้านค้าออนไลน์")
  - ร้านเดียวกันดึงห่างกันอย่างน้อย 25 วิ ไม่ว่ากี่คนเปิด · จำตำแหน่งที่ดึงถึงใน ui_config `chat_sync:<ช่องทาง>:<brand_id>` (ไม่มีตารางใหม่)
  - ครั้งแรกย้อนหลัง 3 วัน · ข้อความเก่ากว่า 30 นาทีไม่เด้งกระดิ่ง
  - **ข้อความที่ร้านตอบเองนอก ERP** (แอป Shopee / Seller Centre / BigSeller) ดึงมาด้วย → โชว์ "ตอบจากแอป Shopee" + ห้องเป็น "ตอบแล้ว"
  - ตอบอัตโนมัติ/ข้อความระบบของแพลตฟอร์มไม่เก็บ · รูปจากลูกค้าดึงลง R2 ทันที (`chat/<ช่องทาง>/…`)
- **TikTok**: webhook `POST /api/tiktok-shop/webhook` (type 13/14 → ดึงร้านนั้นทันที · ตรวจลายเซ็นหัว Authorization = hex(HMAC-SHA256(app_secret, app_key + body))) — ตั้ง URL ใน Partner Center หลังได้สิทธิ์
- **Lazada**: ⚠️ คู่มือ Lazada ห้ามดึง `/im/session/list` `/im/message/list` เป็นรอบ (ถอนสิทธิ์แชทได้) และ push ต้องใช้โดเมนใบรับรอง OV/EV → **ระบบไม่ดึง Lazada อัตโนมัติ** ดึงเฉพาะตอนกด "ดึงแชทตอนนี้" (ห่าง ≥15 นาที) · ส่ง/อ่านแล้วใช้ได้ตามปกติ
- **ส่ง**: Shopee = ข้อความ · รูป (≤2MB ฝากผ่าน sellerchat/upload_image) · การ์ดสินค้า (item_id จากรายการบนร้าน — ไม่อยู่บนร้าน = ส่งชื่อ+ราคา+ลิงก์เป็นข้อความ) · TikTok = ข้อความ (≤2,000) · รูป · การ์ดสินค้า · Lazada = ข้อความ · การ์ดสินค้า (ยังไม่ส่งรูป — Lazada ไม่มีที่ฝากรูปแชท)
  - รหัส 64 บิตของ Shopee (conversation_id/to_id/item_id) ส่งเป็น JSON ดิบ (`shopeeFetch` `rawBody`) — `JSON.stringify` ทำเลขเพี้ยน
- **ร้านที่ยังไม่มีสิทธิ์แชท**: สถานะ "รอสิทธิ์แชท" · กล่องตอบปิด + บอกเหตุผล (ไม่ให้พิมพ์แล้วส่งไม่ผ่าน)
- **ออเดอร์ของลูกค้า** (`lib/chat/orders.ts` · ดูอย่างเดียว): ออเดอร์ที่แนบในแชท + Shopee จับชื่อผู้ใช้ = `platform_orders.customer_name` (ออเดอร์จาก API) ร้านเดียวกัน · Lazada/TikTok ปิดบังชื่อผู้ซื้อ → เห็นเฉพาะที่แนบในแชท · หัวห้องโชว์ "ออเดอร์ล่าสุด" · แผงขวาโชว์ทั้งหมด
- **หน้า /chat**: แท็บช่องทาง (ตัวเลข = ห้องที่ลูกค้ายังรอ · โชว์เฉพาะช่องทางที่มีร้านเปิดรับ/มีห้องรอ) · ป้ายสถานะร้าน (กดเปิดตั้งค่า)
- **แจ้งเตือนแยกช่องทาง**: `ChatSettings.notify` (false = ไม่เด้งกระดิ่ง แชทยังเข้า) · หัวแจ้งเตือนมีชื่อช่องทาง

### ไฟล์ (เฟส 2)

- `lib/chat/shop-sync.ts` ตัวดึงกลาง + สถานะร้าน · `lib/chat/shop-parse.ts` แปลงข้อความ (pure · เทสต์ `chat-shop-parse.test.ts`) · `lib/chat/shop-common.ts` รูป/รหัสแพลตฟอร์ม
- `lib/chat/{shopee,lazada,tiktok}-chat.ts` ตัวต่อ (ดึง + ส่ง + อ่านแล้ว) · `lib/chat/orders.ts`
- API: `app/api/chat/sync` · `app/api/cron/chat-sync` (vercel.json `*/3`) · `app/api/tiktok-shop/webhook`
- แก้ของกลาง (เพิ่มอย่างเดียว): `lib/shopee.ts` (`rawBody`) · `lib/tiktok-shop.ts` (`ttsCsUploadImage` · `ttsVerifyWebhook` · `TTS_CS_SCOPE`) · `lib/product-shop-links.ts` (`external_id`)

### ที่มาของชื่อช่อง API

คู่มือ Shopee ต้องล็อกอิน → ยืนยันจาก SDK โอเพนซอร์ส (shopeego · MonveChen/shopee-openapi-v2 · EcomPHP/shopee-php) + แอปใช้งานจริง 2 ตัว · Lazada/TikTok จากหน้าคู่มือทางการ (สำเนาใน github lazykern/ecommerce-api-docs)
- ⚠️ **ยังไม่เคยทดสอบกับร้านจริง** — หลังติ๊ก "รับแชท" ร้านแรก ดูผล "ดึงแชทตอนนี้" + ข้อความในห้องว่าตรงกับแอป Shopee

---

## งาน 5+6 — ป้ายลูกค้า · ตอบอัตโนมัติ · สร้างออเดอร์จากแชท · แจ้งเลขพัสดุ · Facebook/IG (เจ้าของเลือก widget 2026-11-30: เลขพัสดุแบบ A + ข้อ 1–4)

ฐานข้อมูล (เจ้าของอนุมัติ · migration `202612301800`): `chat_conversations.tags` · `platform_orders.chat_conversation_id` · `platform_orders.tracking_notice` + trigger เข้าคิว

| เรื่อง | ทำงานยังไง | ไฟล์ |
|---|---|---|
| ป้ายลูกค้า | `@new`/`@returning` ระบบติดเอง (ห้องใหม่ = ใหม่ · เจอออเดอร์ = เก่า · ห้อง Shopee เดิมติดจากชื่อผู้ซื้อ) · ป้ายตั้งเองที่ ⚙️ (ชื่อ+สี) · ติด/เอาออกในแผงลูกค้า (ย้อนกลับได้) · กรองรายการด้วย `?tag=` | `lib/chat/rules` (applyTagOp/markReturning) · `components/chat-inbox/tags.tsx` · PATCH `action:"tags"` |
| ติ๊กหลายห้อง | ตัวเลือกหลายรายการกลาง `select-mode` (ติ๊กห้องแรก = เข้าโหมด · Shift เลือกช่วง · มือถือกดค้าง) → ติด/เอาป้าย · มอบหมาย · จบ/เปิดกลับ · ย้อนกลับในแจ้งผลมุมจอ | `components/chat-inbox/bulk-bar.tsx` · `POST /api/chat/conversations/bulk` |
| ตอบอัตโนมัติ | กฎ คำที่จับ → ข้อความ · ปิด / ทดลอง (กล่องเส้นประในห้อง ไม่ส่ง) / เปิดส่งจริง (ถามยืนยัน) · เฉพาะนอกเวลาทำการ (เวลาไทย) · ห้องเดิมไม่ตอบรัว · ไม่ตอบข้อความเก่า >10 นาที · บอทตอบแล้วห้องยัง "รอคำตอบ" · LINE ตอบทันที = ฟรี | `lib/chat/auto-reply.ts` (เรียกจาก `ingestInbound`) · `autoReplyDecision` |
| สร้างออเดอร์จากแชท | ปุ่มในแผงลูกค้า (LINE/FB/IG · สิทธิ์ `platform_orders.manage`) → ฟอร์มเดิมของศูนย์ออเดอร์ (`ManualOrderModal fromChat`) → ออเดอร์ผูกห้อง + ห้องเป็นลูกค้าเก่า | `app/master/platform-orders/manual-order-modal.tsx` · `POST /api/platform-orders` (`chat_conversation_id`) |
| แจ้งเลขพัสดุ (แบบ A) | ออเดอร์จากแชทได้เลขพัสดุ → trigger ใส่ "รอส่ง" → ปุ่มในแผงลูกค้า + คิวรวม (ไอคอนรถบนหัวรายการ) → ถามยืนยันก่อนส่ง · ไม่ส่ง/กลับไปรอส่งได้ · คัดลอกข้อความไปส่งเองได้ · แม่แบบข้อความตั้งที่ ⚙️ · ระบบไม่ส่งเอง | `GET/POST /api/chat/tracking` · `components/chat-inbox/tracking.tsx` · `renderTrackingMessage` |
| Facebook + Instagram | webhook `/api/meta/webhook` (ตรวจลายเซ็น X-Hub-Signature-256 · ตอบ 200 แล้วบันทึกใน after()) · ส่งผ่านเพจ (IG = เพจที่ผูก IG) · 24 ชม. · echo จาก Business Suite = "ตอบจากแอป" · echo ของ ERP เอง (app_id แอปเรา) ข้าม | `lib/chat/meta.ts` (pure · เทสต์) · `lib/chat/meta-chat.ts` · `lib/meta-graph` (MESSAGING_SCOPES ฯลฯ) · `/api/chat/meta` · `components/chat-inbox/meta-pages.tsx` |

- ข้อ 3 ที่เจ้าของเลือก (ถ่ายรูปจากกล้องมือถือในกล่องตอบ) มีอยู่แล้ว (`usePhotoCapture` ใน composer ตั้งแต่ 2026-11-21)
- ⚠️ ส่งข้อความถึงลูกค้าแล้วดึงกลับไม่ได้ → ทุกจุดที่ส่งจริง (เลขพัสดุ · เปิดตอบอัตโนมัติจริง) ถามยืนยันก่อน · ค่าเริ่มตอบอัตโนมัติ = ปิด

## เช็กลิสต์ให้เจ้าของ (สิ่งที่ระบบทำแทนไม่ได้ — ต้องล็อกอินบัญชีของแพลตฟอร์มเอง)

> ห้ามส่งรหัสลับ/โทเคนทางแชท — ใส่เองในหน้าตั้งค่า ERP หรือ Vercel เท่านั้น

### A. LINE OA ของร้าน (ทำก่อน — เฟส 1 ใช้)

**A1. ดูว่า webhook ของ OA ตอนนี้ชี้ไปไหน (ดูอย่างเดียว ยังไม่ต้องเปลี่ยน)**
1. เข้า https://developers.line.biz/console/ ล็อกอินบัญชี LINE ที่ดูแล OA ร้าน
2. เลือก Provider → เลือก channel ของ OA ร้าน (เช่น Louis Montini) — ถ้าไม่เจอ channel ให้ทำ A2 ข้อ 1–3 ก่อน
3. แท็บ **Messaging API** → เลื่อนถึง **Webhook settings** → ดูช่อง **Webhook URL** และสวิตช์ **Use webhook**
   - ว่าง / ปิดอยู่ = ไม่มีระบบอื่นใช้ → เปลี่ยนมา ERP ได้เลย
   - มี URL ของระบบอื่น (เช่น BigSeller / chatbot / ระบบตอบอัตโนมัติ) = **ถ้าเปลี่ยนเป็น ERP ระบบนั้นจะไม่ได้รับแชทอีก** → บอกผมก่อน
     (ทางเลือก: ให้ ERP รับแล้ว "ส่งต่อ" ให้ระบบเดิมด้วย — LINE ตั้ง webhook ได้แค่ URL เดียว)
4. ทำซ้ำกับ OA ทุกแบรนด์ (Louis Montini · IG International · อื่น ๆ)

**A2. เพิ่ม OA ร้านเข้า ERP (ใส่รหัสเอง)**
1. https://manager.line.biz → เลือก OA ร้าน → **ตั้งค่า** (มุมขวาบน) → **Messaging API**
2. ถ้ายังไม่เปิด → กด **ใช้ Messaging API** → เลือก Provider ที่มีอยู่ (อย่าสร้างใหม่ถ้าไม่จำเป็น)
3. ไป https://developers.line.biz/console/ → channel ของ OA นั้น
   - แท็บ **Basic settings** → **Channel secret** → กดคัดลอก
   - แท็บ **Messaging API** → **Channel access token (long-lived)** → กด **Issue** (ถ้ายังไม่มี) → คัดลอก
4. ERP → หน้า Design Dashboard › กล่องจากไลน์ › ปุ่ม **ศูนย์ LINE** (แอดมิน) → **เพิ่มบอท**
   → ตั้งชื่อเช่น "OA Louis Montini" → วาง token + Channel secret → บันทึก
5. หน้าแชท ERP › ⚙️ ตั้งค่า → ติ๊ก **รับแชทลูกค้า** ที่บอทนั้น + เลือกแบรนด์ (มีหลังเฟส 1 ขึ้นเว็บ)

**A3. ชี้ webhook มาที่ ERP (ทำหลังผมบอกว่าพร้อม + ตกลงเรื่อง A1 แล้วเท่านั้น)**
1. ศูนย์ LINE ใน ERP → คัดลอก Webhook URL ของบอทนั้น (ลงท้าย `?bot=...`)
2. developers.line.biz › channel › แท็บ Messaging API › Webhook URL → **Edit** → วาง → **Update** → **Verify** (ต้องขึ้น Success)
3. เปิดสวิตช์ **Use webhook**
4. manager.line.biz › ตั้งค่า › **การตอบกลับ** (Response settings):
   - **แชท** = เปิด (ยังตอบในแอป LINE OA ได้ตามเดิม)
   - **Webhook** = เปิด
   - ข้อความตอบกลับอัตโนมัติ/คีย์เวิร์ด = ตามเดิม (ไม่กระทบ)

### B. Lazada (เฟส 2)

1. https://open.lazada.com → ล็อกอินบัญชีนักพัฒนาเดิม → **App Console** → **Create App**
2. หมวดแอป (App Category) เลือก **In-house IM Chat** (ผู้ขายใช้เอง) — แอปเดิมของ IG/LM ใช้แชทไม่ได้ เพราะเป็นคนละหมวด
3. กรอกเหตุผล เช่น "ตอบแชทลูกค้าของร้านเราเองจากระบบหลังบ้าน" → ส่ง → รอรีวิว (ปกติ ~1 วัน)
0. **ลองก่อน (เฟส 2 ทำปุ่มไว้แล้ว):** หน้าแชท › ⚙️ › ติ๊ก "รับแชท" ร้าน Lazada → บันทึก → "ดึงแชทตอนนี้" — ถ้าสถานะเป็น "รับแชทอยู่" = แอปเดิมใช้แชทได้ ไม่ต้องทำข้อ 1–4 · ถ้า "รอสิทธิ์แชท" = ทำต่อข้อ 1
4. อนุมัติแล้ว: บอกผมว่าผ่านแล้ว — ผมจะทำช่องใส่ App Key/Secret ของแอปแชทในหน้า ERP › บัญชีร้าน (แยกจากแอปสินค้า/ออเดอร์เดิม) แล้วเจ้าของใส่เอง — **ห้ามส่งรหัสทางแชท**
5. ⚠️ Lazada ห้ามดึงแชทเป็นรอบ (ถอนสิทธิ์ได้) — ระบบจึงดึงเฉพาะตอนกดปุ่ม · การรับอัตโนมัติต้องใช้ push ซึ่งต้องมีโดเมนใบรับรองแบบ OV/EV (เว็บบน Vercel เป็น DV) → ถ้าจะใช้ Lazada จริงจัง ต้องตัดสินใจเรื่องโดเมน/ใบรับรองก่อน (ผมช่วยดูตัวเลือกให้ได้)
6. ทำทีละร้าน: Louis Montini ก่อน แล้ว IG International

### C. Shopee (เฟส 2)

1. https://open.shopee.com → **Console** → **App List** → แอป "Louis Montini ERP" (ชนิด Seller In-house System — มีสิทธิ์ Chat อยู่แล้ว)
2. เมนูแอป → **Push Mechanism** / **Push Setting** → ดูว่ามีหัวข้อ **Webchat Push (code 10)** ให้ติ๊กไหม — **ยังไม่ต้องติ๊ก** ถ่ายรูปหน้าจอส่งผมก่อน
3. ถ้าแอปยังไม่ Live → รอ Go Live ที่ยื่นไว้ (11-13) ผ่านก่อน
4. IG International: ถ้าจะใช้แชทด้วย ต้องสร้างแอป Seller In-house ของ IG แยก (หรือใช้แอปเดียวผูก 2 ร้าน — ผมเช็กให้ตอนถึงเฟสนั้น)

### D. TikTok Shop (เฟส 2 — หลังเฟส 1 ขึ้นเว็บ)

1. หน้าแชทพร้อมแล้ว (เฟส 1+2) — อัดคลิปจากห้อง Shopee/LINE จริงได้ (TikTok ขอดูหน้าแชทที่ใช้งานได้)
   - หลังได้สิทธิ์: Partner Center › Webhooks → ตั้ง URL `https://erp-platform-playground.vercel.app/api/tiktok-shop/webhook` ติ๊ก New message + New conversation · แล้วกดเชื่อมต่อ TikTok ใหม่ (ให้กุญแจได้สิทธิ์แชท) · ติ๊ก "รับแชท" ในตั้งค่าห้องแชท
2. https://partner.tiktokshop.com → **App & Service** → แอปของเรา → **Manage API / Scopes**
3. หา scope **Customer Service** (`seller.customer_service`) → กด **Apply**
4. แนบ: ภาพหน้าจอหน้าแชท ERP ทุกส่วน + คลิปอัดหน้าจอ 30–90 วินาที (เปิดห้อง → ตอบ → ส่งรูป) — ผมเตรียมขั้นตอนอัดให้
5. เลือกว่าเป็นแอป **ผู้ขายใช้เอง (TikTok Shop Seller / own-dev)** — มีข้อยกเว้นเรื่องจำนวนร้าน 1,000 ร้าน
6. รออนุมัติ → แจ้งผม

### E. Facebook Messenger + Instagram DM (งาน 5 · ทำแล้ว 2026-11-30 — เจ้าของต้องทำ 4 ขั้นนี้เอง)

ระบบใช้แอป Meta เดิม "Louis Montini ERP Posts" (ที่ใช้โพสต์) + เพจที่เชื่อมไว้แล้ว (Louis Montini มี IG · IG International ไม่มี IG)

1. **ตั้ง webhook ของแอป (ครั้งเดียว):** https://developers.facebook.com/apps → แอป → **Webhooks** (ถ้าไม่มี กด Add product › Webhooks)
   - เลือก **Page** → **Subscribe to this object** → วาง Callback URL + Verify token (คัดลอกจาก ERP › แชท › ⚙️ › Facebook Messenger + Instagram DM) → **Verify and save** → ติ๊ก `messages` `message_echoes` `message_reads` `messaging_postbacks`
   - เลือก **Instagram** → ทำเหมือนกัน → ติ๊ก `messages` `messaging_postbacks`
2. **ขอสิทธิ์แชท:** ERP › แชท › ⚙️ › แถวเพจ → **ขอสิทธิ์แชท (เชื่อมเพจใหม่)** → ล็อกอิน Facebook → เลือกเพจเดิม (+ บัญชี IG) → อนุญาตทุกข้อ → กลับมาที่ ⚙️ จะขึ้น "ได้สิทธิ์แชทแล้ว"
3. **ให้เพจส่งแชทเข้า ERP:** กด **ให้เพจส่งแชทเข้า ERP** → ติ๊ก **รับแชท Facebook / รับแชท IG** → **บันทึก**
   - ทดสอบ: ใช้บัญชี Facebook ที่เป็นผู้ดูแลแอปทักเพจ → ข้อความต้องขึ้นใน /chat (แอปยังเป็นโหมดพัฒนา = คนอื่นทักยังไม่เข้า)
4. **App Review (ให้ลูกค้าทั่วไปทักเข้า):** developers.facebook.com › แอป › **App Review › Permissions and Features** → ขอ **Advanced Access** ของ `pages_messaging` `pages_manage_metadata` `instagram_manage_messages` (+ Business Verification ถ้า Meta ขอ)
   - แนบคลิป: เปิด /chat → ลูกค้าทัก → ตอบจาก ERP → ส่งรูป/การ์ดสินค้า · อธิบาย "ใช้ตอบแชทลูกค้าของร้านเราเอง"
   - ผ่านแล้วกดสลับแอปเป็น **Live** → ลูกค้าทั่วไปทักเข้า ERP ได้
- ⚠️ ตอบได้แค่ภายใน **24 ชม.** หลังลูกค้าทักล่าสุด (Meta ยกเลิกแท็กแจ้งหลังการขายตั้งแต่ เม.ย. 2026) — เกินนั้นหน้าแชทบอกให้คัดลอกไปตอบเองใน Business Suite
- คำตอบที่พิมพ์ใน Business Suite/แอป Messenger จะเข้า ERP เป็น "ตอบจากแอป" (ห้องนับว่าตอบแล้ว)
