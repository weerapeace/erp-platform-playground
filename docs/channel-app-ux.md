# ปรับ UX ทั้งแอป "ช่องทางขาย" (เจ้าของเลือก widget 2026-12-03)

เลือกแบบตามตัวอย่าง: งานวันนี้ + เมนูตามงาน + ค้นหา / + ทัวร์ + ป้ายสี 5 สี · ข้อเสนอ 1-6 ทั้งหมด

| รอบ | งาน | ของกลางที่ใช้ |
|---|---|---|
| 1 | การ์ด "งานวันนี้" ในศูนย์ร้านออนไลน์ | buildPortalTodos · /api/channel-portal/today · ToneChip (ใหม่) |
| 2 | จัดเมนูตามงาน + พับหมวดตั้งค่า + แถบล่างมือถือ + ซ่อนเมนูเว็บไซต์ในแอปนี้ | app_overrides (lib/app-menu-layout) · playground-shell |
| 3 | เลขงานค้างบนเมนู | (ดูด้านล่าง) |
| 4 | ค้นหาเฉพาะช่องทางขาย + คำพ้อง | GlobalSearch scope |
| 5 | ป้ายสีกลาง ย้ายหน้าเก่า | ToneChip / lib/tone |
| 6 | ทัวร์ครั้งแรก + ปุ่ม "หน้านี้ใช้ยังไง" | |
| 7 | ปุ่มย้อนกลับในหน้าที่ยังไม่มี | toast.undo |

## รอบ 2 — เมนูแอป marketplace (แก้ที่ฐานข้อมูล ไม่ลบหน้าไหน)
เขียน `erp_menu_items.app_overrides.marketplace` 31 แถว + `erp_app_groups.menu_more_label = 'ตั้งค่า'` (audit `menu.update` / `menu_app.update`)

- หน้าแรก: งานวันนี้ (= ศูนย์ร้านออนไลน์)
- ออเดอร์: ศูนย์ออเดอร์ · แพ็คสินค้า · คืน · ยกเลิก · ซ่อม · เปลี่ยน · รอของ · คำสั่งพิเศษ & การ์ด
- ลูกค้า: แชท · รีวิว
- สินค้า & สต๊อก: สินค้าบนร้าน · สต๊อกออนไลน์ · เทียบสต๊อกระบบ ↔ ร้าน · แนะนำสั่งซื้อ · สินค้าจมทุน
- ยอดขาย & โปร: แดชบอร์ด · สินค้าที่ขายได้ · กำไร-ขาดทุน · โปรโมชัน · ปกโปรทุกร้าน
- ตั้งค่า (place "more" = กลุ่มพับท้ายแถบซ้าย / ปุ่ม "ตั้งค่า ▾" ในแอปเดี่ยว): บัญชีร้าน · จับคู่ SKU · จับคู่หมวดหมู่ · หมวด Lazada · สถานะดึงออเดอร์ · ดึงออเดอร์จากเมล · แจ้งเตือนอัตโนมัติ · หน้าแบรนด์
- ซ่อนในแอปนี้ (place "hidden"): เช็กข้ามร้าน · สินค้าซ้ำ (= แท็บในหน้า "สินค้าบนร้าน") · สินค้าบนเว็บ · Belt Builder · ตัวประกอบสินค้า (ยังอยู่ในแอป "หน้าหลัก")
- ⚠️ "เทียบสต๊อก" (/master/stock-sync) กับแท็บ "ส่งยอดขึ้นร้าน" ในสต๊อกออนไลน์ = คนละงาน → ไม่รวม
- แถบล่างมือถือ: `app_overrides[app].bottom` = 1 งานวันนี้ · 2 ศูนย์ออเดอร์ · 3 แชท (+ ปุ่ม "เพิ่มเติม" เดิม) — แอปที่ไม่ตั้ง = 4 เมนูแรกเหมือนเดิม (bottomBarItems)
- ทางลัดในศูนย์ร้าน (PORTAL_GROUPS) จัดกลุ่มเดียวกับเมนู

### ย้อนกลับรอบ 2
แก้ทีละเมนูได้ที่ /admin/menu (ลากวาง) · ย้อนทั้งชุด:
```sql
update erp_menu_items set app_overrides = app_overrides - 'marketplace' where 'marketplace' = any(app_keys);
update erp_menu_items set app_overrides = app_overrides || '{"marketplace":{"sort":13,"label":"แจ้งเตือนอัตโนมัติ","section":"ตั้งค่า"}}' where id = '2177e067-b6ff-4dc5-82be-575bc6e62b0b';
update erp_app_groups set menu_more_label = null where key = 'marketplace';
```
(ก่อนรอบ 2 มีแค่เมนู "ส่งอีเมลรายงาน" ที่ตั้งค่าแอปนี้ไว้ — ค่าเดิมทุกแถวอยู่ใน audit_logs metadata.changes.app_overrides.from)

## รอบ 3 — เลขงานค้างบนเมนู (ข้อเสนอ 1)
- ใช้ระบบตัวนับเดิมของแอปพนักงาน (ไม่มีระบบนับตัวที่ 2): `app_overrides[app].counter` = key ใน FLOW_METRICS (lib/flow-map) → `/api/staff-apps/counters?app=` (แคช 60 วิ · ส่งเฉพาะเมนูที่คนนี้มีสิทธิ์)
- ตัวนับใหม่ 4 ตัว (นับด้วยกติกาเดียวกับการ์ดงานวันนี้ — lib/channel-portal-today-server): `ch_to_ship` (bad = แดง) · `ch_reviews_open` · `ch_returns_open` · `ch_low_stock`
- แถบซ้ายเว็บ + แถบล่างมือถือ (playground-shell) โชว์ป้ายเลขแล้ว (เดิมมีแค่ในแอปพนักงาน) — แอปไหนอยากได้ ตั้ง counter ให้เมนูนั้น
- ตั้งแล้ว: ศูนย์ออเดอร์ = ch_to_ship · คืน·ยกเลิก = ch_returns_open · รีวิว = ch_reviews_open · สต๊อกออนไลน์ = ch_low_stock
- ย้อน: `update erp_menu_items set app_overrides = app_overrides #- '{marketplace,counter}' where 'marketplace' = any(app_keys);`

## รอบ 4 — ค้นหาเฉพาะช่องทางขาย + คำพ้อง (ข้อเสนอ 6)
- scope `marketplace` (lib/search-scopes · `inShell: true`) — แถบซ้ายเว็บใช้ scope นี้เองตอนเปิดแอปช่องทางขาย (กด / หรือ Ctrl+K) · มีปุ่ม "🌐 ค้นทั้งระบบ" สลับออกได้เสมอ (`<GlobalSearch allowAll>`)
- ชนิดข้อมูลใหม่ (lib/global-search-server SOURCES): `platform_order` ออเดอร์ทุกร้าน (เลข/เลขร้าน/ชื่อลูกค้า/เลขพัสดุ → /master/platform-orders/<id> · ค้นรวมก็เจอ) · `chat_customer` ลูกค้าในแชท (→ /chat?c=) · `shop_listing` สินค้าบนร้าน (→ หน้าสินค้าบนร้านของแบรนด์) — 2 ตัวหลังเฉพาะใน scope
- คำพ้อง: migration `202701020900_menu_search_keywords` (คอลัมน์ `erp_menu_items.search_keywords` ที่ค้างมาตั้งแต่ 2026-09) + ใส่คำชุดแรก 22 เมนูของแอปนี้ (audit) · แก้ได้ที่ /admin/menu?classic=1 ช่อง "🔍 คำค้นเพิ่ม" · ตอนนี้แอปอื่นก็ใส่คำพ้องได้แล้ว

## รอบ 5 — ป้ายสีกลาง (docs/tone-chip.md) · รอบ 6 — คู่มือประจำหน้า + ทัวร์ (docs/page-guide.md)
- ย้ายชุดสีเอง 10 จุดในแอปนี้ไปใช้ lib/tone (แดงแทนชมพู) — ไม่แตะตรรกะ
- คู่มือ 11 หน้า (erp_help_guides `page:*` · หมวด "ช่องทางขาย (คู่มือประจำหน้า)") — เชลล์โชว์ทัวร์ครั้งแรก + ปุ่ม "หน้านี้ใช้ยังไง" ให้ทุกหน้าที่มีคู่มือ (ทุกแอป)
