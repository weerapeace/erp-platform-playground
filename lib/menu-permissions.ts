/**
 * 🔑 สิทธิ์ตามเมนู (ของกลาง) — จับคู่ "เมนูบนแถบของแอป" กับ "สิทธิ์ที่เกี่ยวข้อง" ใช้จัดหน้าตั้งค่าสิทธิ์แยกตามเมนู
 * (ไฟล์ pure ห้ามใส่ "use client" — เทสต์ import ได้)
 *
 *   ลำดับการหา: กฎตาม href (ขึ้นต้นยาวสุดชนะ) → ไม่มีกฎ = เดาจาก permission_key ของเมนู (เช่น po.view → po.*)
 *               → ไม่เจอเลย = เมนูนี้ไม่มีสิทธิ์ย่อย (ใครเข้าแอปได้ก็เห็น — ซ่อนได้ที่ "ใครเห็นเมนูไหน")
 *   sameAs = หน้านี้ใช้สิทธิ์ชุดเดียวกับอีกหน้า (ไม่ต้องโชว์ซ้ำ)
 * สิทธิ์เป็นของกลาง — ติ๊กที่หน้านี้มีผลทุกแอปที่ใช้สิทธิ์เดียวกัน
 * ใช้ที่: components/menu-permissions (หน้า 🔑 สิทธิ์ใน /tasks/settings + แท็บใน ⚙️ ตั้งค่าแอป)
 * เพิ่มหน้าใหม่ที่มีสิทธิ์ของตัวเอง → เพิ่มกฎที่ MENU_PERMISSION_RULES ที่เดียว
 */

export type MenuPermRule = { href: string; prefixes?: string[]; keys?: string[]; sameAs?: string };
type CatalogPerm = { key: string; category?: string | null; sort_order?: number | null };

export const MENU_PERMISSION_RULES: MenuPermRule[] = [
  { href: "/tasks", prefixes: ["tasks.", "task_subtask.", "task_template."], keys: ["ai.caption", "product_media.sync", "sku_description.sync"] },
  { href: "/tasks/campaigns", sameAs: "/tasks" },
  { href: "/tasks/system-map", sameAs: "/tasks" },   // ผังวางแผนระบบ (ดู tasks.view · วาด tasks.edit · ทำเป็นงาน tasks.create)
  { href: "/tasks/storefront", sameAs: "/tasks" },   // แต่งหน้าร้าน (ดู tasks.view · สร้าง tasks.create · แก้ tasks.edit · ลบ tasks.delete)
  { href: "/tasks/shoot", sameAs: "/tasks" },   // อ้างอิงถ่ายงาน (คลิป/รูปบนกระดานแคมเปญเป็นอัลบัม · ติ๊กถ่ายแล้ว = tasks.view · ซ่อนอัลบัม = tasks.edit)
  { href: "/tasks/content-calendar", sameAs: "/tasks" },
  { href: "/tasks/plan", sameAs: "/tasks" },   // แผนงานทีม — ใช้สิทธิ์ tasks.view/create/edit/delete
  { href: "/tasks/workflow", sameAs: "/tasks" },   // Workflow แคนวาส (ดู = tasks.view · จัดผัง = admin.users)
  { href: "/tasks/mail-rules", sameAs: "/tasks" },   // อีเมลเป็นงาน — ดู tasks.view · ตั้งกฎ tasks.edit · ลบงานที่สร้างผิด tasks.delete
  { href: "/marketing/content-plan", sameAs: "/tasks" },
  { href: "/tasks/nesting", prefixes: ["nesting."] },
  { href: "/tasks/short-links", prefixes: ["short_links."] },   // ลิงก์สั้น louismontini.co.th/go/ — สร้าง (ย่อลิงก์ในแคปชั่น) / จัดการทั้งหมด
  { href: "/tasks/samples", prefixes: ["assets."], keys: ["attachments.upload"] },   // SAMPLE Images — ดู/ลง/ลบรูปในคลังไฟล์ + ย้ายเข้าใบงาน (แนบไฟล์)
  { href: "/master/skus", prefixes: ["products."], keys: ["attachments.upload", "attachments.delete"] },
  { href: "/master/parent-skus", sameAs: "/master/skus" },
  { href: "/master/parts-images", keys: ["products.view", "products.edit", "attachments.upload", "admin.paid_services"] },   // รูปอะไหล่สำหรับค้นด้วยรูป (ดู · ใส่รูป · เก็บเข้าระบบค้น)
  { href: "/parts-scan", keys: ["products.view"] },   // สแกนอะไหล่ด้วยรูป (มือถือหน้าโกดัง)
  { href: "/master/assets", prefixes: ["assets.", "models3d."] },   // + คลังโมเดล 3D (แท็บ "โมเดล 3D")
  { href: "/master/storage-rules", sameAs: "/master/assets" },
  { href: "/master/storage-plan", sameAs: "/master/assets" },   // แผนผังการเก็บไฟล์ (กระดานวาดเอง)
  // หน้าแรกแอดมิน /admin (lib/admin-hub) — ตั้งใจไม่ใส่กฎ: กฎจับแบบขึ้นต้น ใส่ "/admin" จะไปทับทุกหน้า /admin/* ที่ไม่มีกฎ
  //   หน้านี้ไม่มีสิทธิ์ย่อย (เข้าได้ = app.settings · แต่ละการ์ดกรองตามสิทธิ์ของเมนูนั้นเอง)
  { href: "/admin/paid-services", keys: ["admin.paid_services"] },   // ศูนย์ AI / API ที่เสียเงิน
  { href: "/admin/voice-assistant", sameAs: "/admin/paid-services" },   // ตั้งค่าผู้ช่วยเสียง (คำสั่งไหนเปิด · ทำได้แค่ไหน · ตัวอย่างคำพูด)
  { href: "/admin/mcp", keys: ["ai_connect.manage"] },   // ตั้งค่าเชื่อมต่อ AI (MCP) — แอป AI ทำอะไรได้ · ตามตำแหน่ง/รายคน · งานที่ AI ทำ · การเชื่อมต่อ
  { href: "/admin/deploy", keys: ["admin.users"] },
  { href: "/admin/downloads", keys: ["admin.users"] },   // โปรแกรมให้ดาวน์โหลด (เพิ่ม/แก้/ส่งให้พนักงาน · ติดตามคนเปิด/เชื่อมบัญชี) · หน้าพนักงาน /my-programs ไม่มีสิทธิ์ย่อย
  { href: "/profile/avatar-parts", keys: ["avatar.parts.manage"] },   // คลังชิ้นส่วนตัวละครจิบิ — ทุกคนส่งได้ · สิทธิ์นี้ = อนุมัติ/แก้/ลบ/เรียงลำดับ
  { href: "/admin/cut-machines", keys: ["vector.manage"] },   // โปรไฟล์เครื่องตัด/เลเซอร์ (สี/ชื่อเลเยอร์ต่อประเภทงาน · เลือกตอนส่งออกไฟล์เครื่องตัด)   // ขึ้นเว็บ (คิวรอขึ้นเว็บ + ปุ่มขึ้นทันที)
  { href: "/admin/app-changes", keys: ["report.manage"] },   // ศูนย์งานแก้แอป (งานแก้ผูกหน้า/ของกลาง/แผนผัง · docs/app-changes.md)
  { href: "/sales/dealers", keys: ["dealers.manage", "so.create", "so.confirm", "so.cancel"] },   // ตัวแทนจำหน่าย — ยืนยันคำสั่งซื้อต้องสร้าง/ยืนยันใบขายได้ (docs/dealer-portal-pos.md)
  { href: "/sales/portal-orders", keys: ["so.view", "so.create"] },   // คำสั่งซื้อจากลูกค้า (พอร์ทัลไลน์) — ยืนยัน = สร้างใบสั่งขาย (docs/customer-portal-order.md)
  { href: "/sales/customer-portal", keys: ["so.view", "chat.reply", "admin.users"] },   // พอร์ทัลลูกค้า — ดูร้าน/ลิงก์ QR = so.view · ส่งลิงก์ในแชต = chat.reply · พิมพ์ QR/ตั้งบทบาท = admin.users (docs/customer-portal.md)
  { href: "/sales/pos", keys: ["pos.sell", "so.create", "so.confirm", "so.ship"] },   // POS ขายหน้าร้าน/บูธ — ปิดบิล = ใบขาย + ยืนยัน + จัดส่ง (ตัดสต็อก)
  { href: "/order-ops/reviews", prefixes: ["reviews."] },   // รีวิวสินค้าทุกร้าน — ดู / ตอบ / ตั้งกฎตอบอัตโนมัติ (docs/review-center.md)
  { href: "/chat", prefixes: ["chat."] },   // ห้องแชทรวม — ดู / ตอบ / มอบหมาย / ตั้งค่า (docs/chat-inbox.md)
  { href: "/admin/app-manager", keys: ["admin.users"] },   // จัดการแอป (ทุกแอป + ถังขยะเมนู) — เหมือน /admin/menu
  { href: "/admin/discord", keys: ["admin.email_reports", "admin.users"] },   // จัดการ Discord (บอท · ห้องของรายงาน · คนที่ผูก · ประวัติ) — ยกเลิกผูกของคนอื่นต้อง admin.users
  { href: "/admin/line", keys: ["admin.users"] },   // จัดการ LINE (ไลน์บริษัท · บอท/กลุ่มแจ้งเตือน · คนที่ผูกไลน์ · ประวัติ)
  { href: "/admin/themes", prefixes: ["theme."] },   // คลังธีม (ธีมกลาง ERP · lib/erp-theme-config · docs/erp-theme.md)
  { href: "/website", prefixes: ["website."] },
  { href: "/marketing/skus", prefixes: ["marketing.sku."] },
  // ผลิต → จ่ายงานเหมา: ดู/จ่าย/รับคืน ใช้สิทธิ์สินค้า (เหมือน /api/mo/piecework) · ตั้งรายชื่องานเหมากลาง = production.piecework
  { href: "/master/piecework-dispatch", keys: ["products.view", "products.edit", "production.piecework"] },
  { href: "/master/piecework-jobs", sameAs: "/master/piecework-dispatch" },
  // แดชบอร์ดผลิต (ตัวใหม่) — ดูเทียบใบ = สิทธิ์สินค้า · ผูก/เปิดใบสั่งผลิต/ไม่ต้องตรวจ = สร้างใบสั่งขาย (/api/mo/so-match)
  { href: "/master/production-home", keys: ["products.view", "so.create"] },
  { href: "/master/automation", keys: ["products.view"] },
  { href: "/master/work-logs", sameAs: "/master/piecework-dispatch" },
  // ผลิต → วางแผนตัดผ้า (อ่านอย่างเดียว · API /api/mo/fabric-plan ใช้ products.view)
  { href: "/master/fabric-plan", keys: ["products.view"] },
  // ออฟฟิศทีม AI — ดูสถานะผู้ช่วยอัตโนมัติ (lib/ai-office.ts AI_OFFICE_PERM · ตอนนี้ = แอดมิน)
  { href: "/master/ai-office", keys: ["ai_office.view", "ai_office.edit"] },
  { href: "/master/cost-calculator", keys: ["products.view", "products.edit", "products.cost.view"] },   // เครื่องคิดต้นทุน — ต้องมี "ดูต้นทุน" (2026-11-12)
  // ตั๋วงานช่าง Pattern — ดู / เปิดตั๋ว (ฝ่ายออกแบบ) / รับทำ (ช่าง) / จัดการทั้งหมด
  { href: "/design/pattern-tickets", prefixes: ["pattern."] },
  { href: "/design/vector", prefixes: ["vector."] },   // Vector Editor — ดู / อัป-แก้-ลบลงถัง / ส่งออก / ลบถาวร (docs/vector-editor/HANDOFF.md)
  // 🔤 เมนูแอป "ฟอนต์" (2026-12-10) — คลังฟอนต์กลางใช้ร่วม Vector + Creative Studio: ดู = vector.view/studio.view · อัป-แก้-ลงถัง = vector.edit/studio.edit · นำเข้าชุดทีม = studio.manage
  { href: "/design/fonts", keys: ["vector.view", "vector.edit", "studio.view", "studio.edit", "studio.manage"] },
  { href: "/design/vector/fonts", sameAs: "/design/fonts" },
  { href: "/design/vector/font-creator", sameAs: "/design/fonts" },
  // 📚 Design Library — ดู / สร้าง-แก้สูตร + อัปรูปจาก GPT / จัดการแม่แบบ+ตัวเลือก (2026-11-13)
  { href: "/master/design-library", prefixes: ["design_library."] },
  // 🧱 บล็อกพิมพ์ — ดู+ดาวน์โหลด PDF / เปิดไฟล์ .ai สร้าง-แก้-ลบงาน (2026-11-24)
  { href: "/master/block-print", prefixes: ["block_print."] },
  { href: "/master/embroidery", prefixes: ["embroidery."] },
  { href: "/master/fabric-lay", prefixes: ["fabric_lay."] },
  // หน้าแบรนด์ (เลือกแบรนด์ → หน้าจัดการรวมทุกอย่างของแบรนด์) — ตัวเลขใช้สิทธิ์ดูสินค้าบนแพลตฟอร์ม · ลิงก์ข้างในกรองตามสิทธิ์ของแต่ละหน้า
  { href: "/brand-hub", keys: ["products.platforms.view"] },
  // 🏪 ศูนย์ร้านออนไลน์ (หน้าแรกแอปช่องทางขาย) — ตัวเลขโชว์ตามสิทธิ์: รายการบนร้าน / ยอดขาย+ออเดอร์ / ปุ่มดึงออเดอร์ / รอแพ็ก (docs/channel-portal.md)
  { href: "/master/channel-portal", keys: ["products.platforms.view", "platform_orders.view", "platform_orders.manage", "packing.pack"] },
  // 💰 กำไร-ขาดทุนร้านออนไลน์ — เข้าหน้า = ดูออเดอร์ · ต้นทุน/กำไร = ดูต้นทุน · กรอกต้นทุน/ตั้งค่าค่าแพ็ก = แก้สินค้า (docs/platform-profit.md)
  { href: "/master/platform-profit", keys: ["platform_orders.view", "products.cost.view", "products.edit"] },
  { href: "/master/promo-covers", keys: ["products.platforms.view", "products.platforms.publish"] },
  { href: "/master/promotions", keys: ["products.platforms.view", "products.platforms.publish"] },   // ศูนย์โปรโมชันทุกร้าน — ดูโปร/ดึงจากร้าน / ทำชุดปกให้โปร   // เปลี่ยนปกโปรทุกร้าน — ดู / ตั้งชุดโปร+ส่งขึ้นร้าน
  { href: "/master/sku-match", keys: ["products.platforms.view", "products.platforms.edit", "products.create", "platform_orders.view"] },   // จับคู่รหัส SKU — ดู / จับคู่ / สร้าง SKU ใหม่ / แท็บรายการในออเดอร์
  { href: "/master/online-stock", keys: ["products.platforms.view", "products.platforms.edit", "pr.create", "stock.view", "stock.adjust"] },   // สต๊อกรวม — ดู / ตั้งจุดเตือน+ดึงยอดจากร้าน / เปิดใบขอซื้อ / ดูยอดคลัง+เทียบ / ปรับ+นำเข้า+โอนคลัง
  { href: "/master/online-receive", keys: ["stock.view", "stock.adjust", "products.edit"] },   // รับสินค้าเข้า (ออนไลน์) — ดู / โอนคลังสำเร็จ→ออนไลน์ + ย้อนกลับ / รับจากใบสั่งซื้อ
  { href: "/admin/stock-migration", keys: ["stock.view", "stock.adjust", "products.platforms.edit", "products.platforms.manage_accounts"] },   // ย้ายระบบสต๊อก — ดู / ตั้งสต๊อกกลาง / เริ่มใช้คู่+ติ๊กเช็กลิสต์ / ตัดริบบิ้น+ย้อน
  { href: "/master/dead-stock", keys: ["products.platforms.view", "products.cost.view", "products.edit"] },   // สินค้าจมทุน + ขายดี — ดู / เห็นต้นทุน / กรอกต้นทุนเร็ว
  { href: "/master/reorder", keys: ["products.platforms.view", "products.platforms.edit", "pr.create", "products.edit"] },   // แนะนำสั่งซื้อ/สั่งผลิต — ดู / ตั้งค่ารายรุ่น / ขอซื้อ / สั่งผลิต
  { href: "/inventory/layout", keys: ["stock.view", "stock.layout_edit"] },
  { href: "/inventory/barcode", keys: ["stock.view"] },   // พิมพ์บาร์โค้ด — เลือก SKU ใส่ตะกร้าแล้วพิมพ์ฉลาก (หน้าพิมพ์กลาง)
  { href: "/inventory/where", keys: ["stock.view"] },   // ของอยู่ไหน — ค้นที่เก็บทุกตึก/ชั้น (ดูอย่างเดียว · ค้นจากรูปเสียเงินต่อครั้ง)   // คลัง 3D — ดูผัง / จัดผัง (เพิ่ม/แก้/ลบ ตึก ชั้น ชั้นวาง)
  // สตูดิโอแพทเทิร์น (แอปหลัก) — ดู / สร้าง-แก้ / ลบแพทเทิร์น
  { href: "/pattern-studio", prefixes: ["pattern_studio."] },
  // 📦 แพ็คสินค้า — แพ็ค / ดูคลิป / แดชบอร์ดคนแพ็ค / ตั้งค่า (docs/packing-station.md · 2026-11-17)
  { href: "/packing", prefixes: ["packing."] },
  // 🎁 ชุดสินค้า (Bundle) — ดู / สร้าง-แก้-ลบ (docs/sku-sets.md · 2026-12-25)
  { href: "/master/sku-sets", keys: ["products.view", "sku_sets.edit"] },
  // 🎁 ของแถมตามยอด — ดู/รายงาน · ตั้งกติกา/ตัดสต๊อก (docs/gift-rules.md · 2026-12-13)
  { href: "/master/gift-rules", prefixes: ["gift_rules."] },
  // 🎁 งานหลังขาย — คำสั่งพิเศษ / ซ่อม-คืนสินค้า (ย้ายจากแอปเก่า 2026-11-24)
  { href: "/order-ops/instructions", prefixes: ["order_ops."] },
  { href: "/order-ops/after-sales", sameAs: "/order-ops/instructions" },
  // 💌 เขียนการ์ดของขวัญจากหมายเหตุออเดอร์ (2026-11-24) — ใช้สิทธิ์ชุดงานหลังขาย (แม่แบบ/ฟอนต์ = order_ops.manage)
  { href: "/order-ops/gift-cards", sameAs: "/order-ops/instructions" },
  { href: "/order-ops/customer-preview", sameAs: "/order-ops/instructions" },
  // ↩️ รับคืน & ยกเลิก (docs/order-returns.md · 2026-11-29)
  { href: "/order-ops/returns", sameAs: "/order-ops/instructions" },
  // ⚠️ ผู้ซื้อเสี่ยง (แบล็กลิสต์ · 2026-12-03) — ดู = platform_orders.view (ชื่อผู้ซื้อ) · เพิ่ม/แก้/เอาออก = order_ops.edit
  { href: "/order-ops/risky-buyers", keys: ["platform_orders.view", "order_ops.edit"] },
  // งานอื่นๆ → รวม PDF — ทำในเบราว์เซอร์ ไม่แตะข้อมูล = ไม่มีสิทธิ์ย่อย (เข้าแอปงานอื่นๆ ได้ก็ใช้ได้ · ซ่อนรายคนที่ "ใครเห็นเมนูไหน")
  { href: "/misc/pdf-merge", keys: [] },
  // งานอื่นๆ → แต่งตัวละคร 2D/3D — แก้ตัวละครของตัวเองเท่านั้น = ไม่มีสิทธิ์ย่อย (docs/avatar-3d.md · 2026-12-25)
  { href: "/misc/avatar", keys: [] },
  // งานอื่นๆ → 🧍 ตัวละคร 3D — ดู / บันทึก-ลบ (docs/characters-3d.md · 2026-12-27)
  { href: "/misc/characters", prefixes: ["characters3d."] },
  // งานอื่นๆ → 🐾 ทะเบียนแมว — ดู / เพิ่ม-แก้-ลบ (ใช้ร่วมกันในบ้าน · docs/cat-registry.md · 2026-11-24)
  { href: "/misc/cats", prefixes: ["cats."] },
  // งานอื่นๆ → 📦 ของของฉัน — ของส่วนตัว กล่อง สถานะ (เห็นแค่ของตัวเอง · lib/stuff.ts · 2026-12-20)
  { href: "/misc/stuff", keys: ["stuff.use"] },
  // จัดการงาน → 🎨 Creative Studio — ดู / สร้าง-แก้ / อนุมัติ / ตั้งค่า (lib/creative-studio · 2026-12-04)
  { href: "/tasks/studio", prefixes: ["studio."] },
  // จัดการงาน → 🎀 ทำตัวละครขยับได้ — ดู / สร้าง-แก้-ลบ-ส่งร่างหน้าร้าน (docs/mascot-studio.md)
  { href: "/tasks/mascot-studio", prefixes: ["mascot."] },
  // งานอื่นๆ → 🎓 ศูนย์เรียนรู้ — อ่าน / สร้าง-แก้-เผยแพร่-ลบ (docs/learning-center.md · 2026-11-27)
  { href: "/misc/learn", prefixes: ["learn."] },
  // งานอื่นๆ → 🛋️ จัดร้าน ผัง 2D/3D — ดู / สร้าง-แก้-ลบผัง (docs/shop-planner.md · 2026-12-02)
  { href: "/misc/shop-planner", prefixes: ["shop_planner."] },
  // งานอื่นๆ → 📦 ออกแบบกล่อง (บล็อกตัด) — ดู / สร้าง-แก้-ลบงาน (docs/box-studio.md · 2026-12-20)
  { href: "/misc/box-studio", prefixes: ["box_studio."] },
  // งานอื่นๆ → 🪑 ออกแบบเฟอร์นิเจอร์ 3D — ดู / สร้าง-แก้-ลบแบบ (docs/furniture-studio.md · 2026-12-22)
  { href: "/misc/furniture-studio", prefixes: ["furniture_studio."] },
  // งานอื่นๆ → 🌐 ผังอินเทอร์เน็ต — ดู / แก้ผัง (docs/network-map.md · 2026-12-12)
  { href: "/misc/network-map", prefixes: ["network_map."] },
];

/** หมวดสิทธิ์ของแอปที่ไม่ผูกกับเมนูไหน (โชว์เป็นกลุ่ม "อื่น ๆ ของแอปนี้" กันตกหล่น) */
export const APP_EXTRA_CATEGORIES: Record<string, string[]> = {
  tasks: ["tasks", "📋 งานจัดการ (Tasks)"],
};

const baseHref = (h: string) => h.split("?")[0].replace(/\/+$/, "") || "/";
const hrefMatches = (href: string, rule: string) => href === rule || href.startsWith(`${rule}/`);

/** กฎที่ตรงกับ href (ขึ้นต้นยาวสุดชนะ) */
export function findMenuPermRule(href: string, rules: MenuPermRule[] = MENU_PERMISSION_RULES): MenuPermRule | null {
  const h = baseHref(href);
  let best: MenuPermRule | null = null;
  for (const r of rules) if (hrefMatches(h, r.href) && (!best || r.href.length > best.href.length)) best = r;
  return best;
}

const byOrder = (a: CatalogPerm, b: CatalogPerm) => (a.sort_order ?? 100) - (b.sort_order ?? 100) || a.key.localeCompare(b.key);

function resolveRule(rule: MenuPermRule, catalog: CatalogPerm[]): string[] {
  const out: string[] = [];
  for (const p of rule.prefixes ?? []) for (const c of catalog.filter((x) => x.key.startsWith(p)).sort(byOrder)) if (!out.includes(c.key)) out.push(c.key);
  for (const k of rule.keys ?? []) if (!out.includes(k) && catalog.some((c) => c.key === k)) out.push(k);
  return out;
}

/** สิทธิ์ของเมนูนี้ — keys เรียงพร้อมโชว์ · sameAs = href ของหน้าที่ใช้สิทธิ์ชุดเดียวกัน */
export function menuPermissions(
  menu: { href: string; permission_key?: string | null },
  catalog: CatalogPerm[],
  rules: MenuPermRule[] = MENU_PERMISSION_RULES,
): { keys: string[]; sameAs?: string } {
  const rule = findMenuPermRule(menu.href, rules);
  let keys: string[] = [];
  let sameAs: string | undefined;
  if (rule?.sameAs) {
    const target = rules.find((r) => r.href === rule.sameAs);
    keys = target ? resolveRule(target, catalog) : [];
    sameAs = rule.sameAs;
  } else if (rule) {
    keys = resolveRule(rule, catalog);
  } else if (menu.permission_key && !menu.permission_key.startsWith("app.")) {
    const pk = menu.permission_key;
    const dot = pk.lastIndexOf(".");
    keys = dot > 0 ? catalog.filter((c) => c.key.startsWith(pk.slice(0, dot + 1))).sort(byOrder).map((c) => c.key) : [];
  }
  // สิทธิ์ที่เมนูนี้ใช้กันเข้า ต้องอยู่ในลิสต์เสมอ
  const own = menu.permission_key;
  if (own && !own.startsWith("app.") && !keys.includes(own) && catalog.some((c) => c.key === own)) keys = [own, ...keys];
  return sameAs ? { keys, sameAs } : { keys };
}

/** สิทธิ์ในหมวดของแอปที่ยังไม่อยู่ในเมนูไหน */
export function leftoverPermissions(usedKeys: Iterable<string>, catalog: CatalogPerm[], categories: string[]): string[] {
  const used = new Set(usedKeys);
  return catalog.filter((c) => !used.has(c.key) && !!c.category && categories.includes(c.category)).sort(byOrder).map((c) => c.key);
}
