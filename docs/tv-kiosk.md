# ทีวีโรงงาน (TV kiosk) — ของกลาง

จอสถานะแผนกบนทีวี วนทีละแผนก ใช้ตัวเลขชุดเดียวกับหน้า `/status/<dept>` และที่ Claude ตอบ (`STATUS_SOURCES` → `lib/dept-status-sources-server.ts`)

## ชิ้นส่วน
| ส่วน | ไฟล์ | หน้าที่ |
|---|---|---|
| ตรรกะล้วน (มีเทสต์) | `lib/tv-dashboard.ts` | ตาราง 16×9 · ชนิดกล่อง (`WIDGET_DEFS`) · ทับ/ล้น/ตัวเล็ก (`layoutProblems`) · แม่แบบ (`templateFor`) · ค่าตั้ง (`cleanTvSettings`) · กลางคืน · รายการวน |
| ฝั่งเซิร์ฟเวอร์ | `lib/tv-dashboard-server.ts` | โทเคน (เก็บแค่ hash) · `buildTvFeed` (cache 25 วิ) · `tvCan` (สิทธิ์ของทีวี = ดูทั่วไป ไม่เห็นราคา/ต้นทุน/เงินเดือน/แอดมิน) · `detectTvOffline` |
| วาดจอ | `components/tv-dashboard/screen.tsx` | `TvStage` (1920×1080 ย่อพอดีกรอบ) · `TvWidgetBody` · `TvScreenView` · `alertsOf` |
| ตัวเล่น | `components/tv-dashboard/kiosk.tsx` | วนจอ · ดึงข้อมูลทุก 60 วิ · รีโมต · กลางคืน · กันจอค้าง · เสียง · แถบแดง/ส้ม |
| ตัวจัดจอ | `components/tv-dashboard/editor.tsx` | ลากวาง/ปรับขนาด · ปุ่มลูกศร (มือถือ) · ย้อนกลับ · ร่าง/เผยแพร่/เวอร์ชัน · คัดลอกจากจออื่น |
| หน้า | `/tv` · `/admin/tv` · `/admin/tv/editor` · `/admin/tv/setup` | ทีวีจริง · ตั้งค่า · จัดจอ · คู่มือกล่อง |
| API | `/api/tv/feed` (โทเคน · GET อย่างเดียว) · `/api/tv/admin` · `/api/tv/layouts/[dept]` · `/api/tv/preview` (สิทธิ์ `tv.manage`) | |
| ตาราง | `erp_tv_devices` · `erp_tv_layouts` · `erp_tv_layout_versions` (RLS ปิดหมด อ่าน/เขียนผ่าน API เท่านั้น) · ค่าตั้ง `china_app_settings` skey `tv_kiosk_settings` | |

## กฎ
- ทีวี **ไม่เขียนข้อมูล** — โทเคนใช้ได้แค่ `GET /api/tv/feed` (อัปเดต `last_seen_at` = สัญญาณชีพ) · จำกัด 20 ครั้ง/นาที/IP
- ทุกการแก้ (ค่าตั้ง · เครื่อง · layout · เผยแพร่ · ย้อนเวอร์ชัน) ลง audit (`tv_settings` / `tv_device` / `tv_layout`)
- ลบเครื่อง = ถังขยะ (`deleted_at`) กู้คืนได้ · ยกเลิกลิงก์ = `revoked_at` คืนได้ · ออกลิงก์ใหม่ = ย้อนไม่ได้ (มีหน้ายืนยัน)
- เพิ่มชนิดกล่องใหม่ → `WIDGET_DEFS` + `TvWidgetBody` + แผงตั้งค่าใน editor + เทสต์
- เพิ่มข้อมูลให้แผนกที่ยังว่าง (QC · งาน WIP · คอนเทนต์) → เพิ่มตัวอ่านใน `STATUS_SOURCES` (`docs/dept-status.md`) ทีวีจะเห็นเอง
- ทีวีหลุด → Discord เหตุการณ์ `tv_offline` (ข้อ 9 · `lib/discord-events.ts`) ตรวจจาก cron `/api/cron/discord-events` · ไม่แจ้งช่วงกลางคืน + ช่วงสั้น ๆ หลังจบกลางคืน (เวลาเตือน + 5 นาที)
- เสียงข่าวดีเงียบตามช่วงเงียบเดียวกับ Discord (`quiet` ใน feed)

## ข้อจำกัด
- เสียงบนกล่อง Android บางรุ่นต้องมีการกดรีโมต 1 ครั้งก่อน (นโยบายเบราว์เซอร์)
- Wake Lock ไม่มีในเบราว์เซอร์กล่องเก่า → ต้องตั้ง "Keep Screen On" ในแอปคีออสก์ (`docs/tv-mi-box-setup.md`)
- รายการต่อการ์ดส่งให้ทีวีสูงสุด 40 แถว (ตัวเลขนับรวมถูกต้องเสมอ)

## เสียงทีวี (2026-12-06)

- แท็บ **เสียง** ที่ `/admin/tv`: เปิด/ปิด · งานใหม่ · งานเสร็จ · เตือนกล่องแดง (ดังซ้ำทุก N นาทีถ้ายังแดง · 0 = ไม่ซ้ำ) · ดังแม้ช่วงงดแจ้งเตือน Discord (กลางคืนยังเงียบ) · ข้อมูลไม่อัปเดต (ปิดไว้ก่อน)
- อัด/อัปเสียงเองได้ ≤5 วิ ต่อช่อง: ช่องกลาง `new` `done` `alert` `stale` + ช่องเฉพาะแผนก `<ชนิด>@<แผนก>` — ลำดับเล่น ช่องแผนก → ช่องกลาง → เสียงสังเคราะห์
- ตาราง `erp_tv_sounds` (โครงเดียวกับ `packing_sounds`) · API `/api/tv/sounds` (แก้ = `tv.manage` · ทีวีอ่านไฟล์ด้วยโทเคน) · ประวัติ `tv.sound_update`
- แถวตั้งเสียง = ของกลาง `components/sound-slot` (สถานีแพ็คใช้ตัวเดียวกัน) · ตัวเล่นทีวี `components/tv-dashboard/tv-sound.ts`
- เสียงเตือนรอบแรกหลังเปิดจอไม่ดัง (กันดังทุกครั้งที่รีโหลด) แต่ถ้ายังแดงจะดังตามรอบซ้ำ
