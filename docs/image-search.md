# สแกนหาอะไหล่ด้วยรูป (Image Search)

เจ้าของสั่ง 2026-12-03 · ถ่ายรูปอะไหล่ในมือ → ระบบโชว์วัตถุดิบในคลังที่หน้าตาใกล้ที่สุด 20 อันดับ ให้คนเลือกเอง

## ใช้ทำอะไร / ใช้เมื่อไหร่
- ปุ่ม **ค้นด้วยรูป** ในตัวเลือกวัตถุดิบกลาง (`components/material-picker` → `ComponentPicker` ช่องค้น + ป๊อปค้นหาแบบเต็ม) = มีทุกหน้าที่เลือกวัตถุดิบ (BOM ฯลฯ)
- หน้า **/parts-scan** (มือถือหน้าโกดัง) ถ่ายแล้วเห็นรหัส สต็อก คลัง/ตำแหน่ง · ติดตั้งเป็นแอปเดี่ยวได้ที่ `/solo/parts-scan`
- หน้า **/master/parts-images** ภาพรวมรูปรายหมวด + รายการที่ยังไม่มีรูป (เรียงตามใช้ใน BOM) + ปุ่มเก็บรูปเข้าระบบค้น

## ห้ามใช้เมื่อไหร่
- ค้นด้วยรหัส/ชื่อ → `MaterialPicker` เดิม
- หารูปซ้ำในชุดอัปโหลด → `lib/image-similarity` (dHash ฟรี)

## ทำงานยังไง
1. รูป → ย่อเป็น JPEG ≤512px (`lib/image-embed-server.ts` · sharp) → **Gemini Embedding 2** (`gemini-embedding-2`, 768 มิติ) = "ลายนิ้วมือรูป"
2. เก็บในตาราง `sku_image_embeddings` (pgvector · HNSW cosine) · 1 SKU มีหลายรูปได้: `cover` = รูปปก, `scan` = รูปที่คนถ่ายแล้วผูกกับรหัส
3. ค้นด้วย RPC `match_sku_images(query, model, group_ids, count)` (service role เท่านั้น) → 1 แถวต่อ SKU

## API
| API | ทำอะไร | สิทธิ์ |
|---|---|---|
| `GET/POST /api/bom/components/image-search` | สถานะ / ค้นด้วยรูป (`detail=1` แนบที่เก็บ) | products.view |
| `POST/DELETE/PATCH /api/bom/components/image-photo` | ผูกรูปกับรหัส / เอาออก (soft) / กู้คืน · ไม่มีปก = ตั้งเป็นปก | products.edit หรือ attachments.upload |
| `GET/POST /api/admin/image-embeddings` | สถิติ + รายการยังไม่มีรูป / เก็บรูปปกเข้าระบบค้นทีละชุด | ดู products.view · เก็บ admin.paid_services |

## ค่าใช้จ่าย / ตั้งค่า
- ลงทะเบียนศูนย์ AI ที่เสียเงิน key **`ai.image_search`** (ผู้ให้บริการ Google Gemini) · ~0.005 บาท/รูป ทั้งตอนค้นและตอนเก็บ
- ต้องตั้ง env **`GEMINI_API_KEY`** ใน Vercel (สร้างที่ aistudio.google.com) · ไม่มี = ปุ่มกล้องบอกว่ายังไม่พร้อม
- ปิดฟีเจอร์ / ตั้งงบ ที่ `/admin/paid-services`

## Audit / ย้อนกลับ
- ผูกรูป = `image_scan_add` · เอาออก = `image_scan_remove` · กู้คืน = `image_scan_restore` (entity skus_v2 · changes ของปก) · เก็บชุด = `image_index_batch`
- ไฟล์รูปใน R2 ไม่ลบ → กู้คืนได้เสมอ · toast มีปุ่มย้อนกลับ 10 วินาที

## ข้อจำกัด
- Google บัญชีฟรีจำกัด ~100 รูป/นาที → ปุ่มเก็บรูปเจอ 429 จะรอ 60 วิแล้วทำต่อเอง (ไม่คืบ 5 รอบติด = หยุด) · รูปเสียจริงส่ง `skip` ข้ามไป ไม่ค้างหัวคิว
- หาเจอเฉพาะตัวที่มีรูป (ณ 2026-12-03 อะไหล่มีรูป 27% · ที่ใช้ใน BOM 23%) → ใช้หน้า /master/parts-images ไล่ถ่าย
- ห่วง/หัวเข็มขัดต่างขนาดหรือสีใกล้กัน AI แยกไม่ค่อยได้ → จึงโชว์หลายตัวให้คนเลือก
- % ความใกล้ = cosine similarity ดิบ (ของไม่เกี่ยวกันก็ได้ ~50–60%) ใช้เทียบลำดับ ไม่ใช่ความมั่นใจ
