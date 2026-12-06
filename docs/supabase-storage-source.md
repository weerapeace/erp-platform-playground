# คลังไฟล์กลาง › ที่มา "Supabase"

หน้า `/master/assets` แถบซ้าย "ที่มา" → **Supabase** (มือถือ: ชิปบนสุด) · เห็นเฉพาะคนมีสิทธิ์ `assets.manage` (เจ้าของเลือก "เฉพาะแอดมิน" 2026-12-06 เพราะมีสลิปโอนเงิน/ใบแจ้งหนี้)

## ใช้ทำอะไร
ดูว่าเก็บอะไรไว้ใน Supabase Storage แยกตามพื้นที่ (bucket) — ภาพรวม (จำนวนไฟล์ · ขนาด · อัปล่าสุด · ไฟล์ไม่มีใครใช้ · กราฟเติบโตรายเดือน · ไฟล์ชนิดอื่นอยู่ R2/Drive/NAS) → เปิดพื้นที่: โน้ต · โฟลเดอร์ย่อย · ค้นหา · ชนิดไฟล์ · ไม่มีใครใช้ · ใหญ่สุดก่อน · ถังขยะ → กดไฟล์ = รายละเอียด + "ใช้ที่ไหน" + เปิด/คัดลอกลิงก์ (ลิงก์ชั่วคราว 10 นาที)

## หลักการ
- **อ่านสด ไม่ทำดัชนี** (เจ้าของเลือก) — ทุกครั้งที่เปิดไล่รายชื่อไฟล์จาก Supabase + หาเอกสารที่ชี้ถึง (ไฟล์ทั้งหมด ~360 ไฟล์ ใช้ไม่กี่วินาที) · ถ้าไฟล์โตถึงหลายหมื่นค่อยพิจารณาทำดัชนี
- **"ใช้ที่ไหน"** = หา ref `sb:<bucket>/<path>` ในตารางเอกสาร (`REF_SOURCES` ใน `lib/supabase-storage-server.ts`) + ตารางทะเบียนไฟล์ (erp_record_files · subscription_invoices · store_payments)
- **บอก "ไม่มีใครใช้" ได้เฉพาะโฟลเดอร์ที่ลงทะเบียน** `SB_KNOWN_REFS` (lib/supabase-storage.ts) — โฟลเดอร์/bucket อื่น = "ไม่ทราบว่าใช้ที่ไหน" และย้ายลงถังไม่ได้ (กันลบไฟล์ที่ยังใช้)
- **ถังขยะ** = ย้ายไฟล์ไป `trash/<เวลา ms>/<path เดิม>` ในพื้นที่เดิม → กู้คืน = ย้ายกลับ (ที่เดิมมีชื่อซ้ำ = ไม่ทับ) · ลบถาวรได้เฉพาะไฟล์ในถัง (ถามยืนยัน) · ยังไม่มีตัวลบอัตโนมัติหลัง 30 วัน (ตั้งใจ — ให้แอดมินกดเอง)
- ย้ายลงถัง: server เช็กซ้ำว่าไม่มีเอกสารชี้ก่อนย้ายทุกครั้ง · มีปุ่ม "ย้อนกลับ" ในแจ้งผล
- **โน้ตต่อพื้นที่** เก็บ `ui_config` key `supabase_storage_notes` ({bucket: {text, by, at}}) · แก้แล้วย้อนกลับได้จากแจ้งผล

## เพิ่มตารางใหม่ที่เก็บไฟล์ใน Supabase
1. เก็บ ref แบบ `sb:<bucket>/<path>` (ตัวอัปกลาง `uploadFileByRule` ทำให้อยู่แล้ว)
2. เพิ่มตาราง/คอลัมน์ใน `REF_SOURCES` (lib/supabase-storage-server.ts)
3. หมวดใหม่ของ erp-files → เพิ่มใน `SB_KNOWN_REFS["erp-files"]` + ชื่อใน `SB_SUB_LABEL` · bucket ใหม่ → ชื่อ/คำอธิบายใน `SB_AREAS`

## ไฟล์
- `lib/supabase-storage.ts` (ไม่แตะ DB · เทสต์ `lib/supabase-storage.test.ts`) · `lib/supabase-storage-server.ts`
- API `app/api/assets/supabase/route.ts` (GET ภาพรวม / `?bucket=` รายการไฟล์ · PATCH โน้ต) · `app/api/assets/supabase/files/route.ts` (sign · trash · restore · purge)
- UI `components/asset-library/supabase-source.tsx` (เสียบใน index.tsx แบบเดียวกับ Contents)

## audit
`supabase_storage_area` update (โน้ต · changes) · `supabase_storage_file` trash / restore / delete (permanent)
