/**
 * 🤖 ออฟฟิศทีม AI — ทะเบียนกลางของ "ผู้ช่วยอัตโนมัติ / AI" ที่ระบบมีอยู่จริง
 *
 * - หน้าจอ: /master/ai-office (components/ai-office) · สถานะสด: /api/ai-office/status (app/api/ai-office/live.ts)
 * - ไฟล์นี้ pure (ไม่มี DB/React) — ทั้งหน้า + API + เทสต์ lib/__tests__/ai-office.test.ts อ่านจากที่เดียว
 * - เพิ่ม/ย้าย/เลิกงานอัตโนมัติ (cron · ปุ่ม AI · คิว) เมื่อไร → แก้ OFFICE_WORKERS ที่นี่
 *   (เทสต์บังคับ: ทุก cron ใน vercel.json ต้องมีเจ้าของในทะเบียนนี้)
 * - งานตั้งเวลาของ Vercel จดผลรอบล่าสุดผ่าน lib/ai-office-runs.ts (recordWorkerRun) → ui_config key `ai_office_run:<id>`
 * - คู่มือ: docs/ai-office.md
 */

/** สิทธิ์ดูหน้า — ยังไม่มีแถวใน erp_permissions (แอดมินผ่านเพราะ erp_can/can() ของแอดมิน = true) */
export const AI_OFFICE_PERM = "ai_office.view";
/** สิทธิ์ตกแต่งฉากออฟฟิศ (ตัวละคร/โต๊ะ/ธีม) — ยังไม่มีแถวใน erp_permissions = แอดมินเท่านั้น */
export const AI_OFFICE_EDIT_PERM = "ai_office.edit";

export type OfficeZoneId = "control" | "sales" | "purchase" | "production" | "marketing" | "finance";
/** ai = เรียก AI (มีค่าใช้จ่ายต่อครั้ง) · auto = กติกาอัตโนมัติ ไม่ใช้ AI */
export type WorkerKind = "ai" | "auto";
/** ok ทำงานปกติ · idle ว่าง/ไม่มีงานเข้า · warn ต้องดู · error ติดปัญหา · unknown ยังไม่มีบันทึก */
export type WorkerStatus = "ok" | "idle" | "warn" | "error" | "unknown";

export type OfficeZone = { id: OfficeZoneId; name: string; nameEn: string; note: string };

export const OFFICE_ZONES: OfficeZone[] = [
  { id: "control", name: "ศูนย์ควบคุม", nameEn: "Control room", note: "นาฬิกาปลุก รายงานตามเวลา และงานดูแลระบบ" },
  { id: "sales", name: "ขาย & หน้าร้าน", nameEn: "Sales & shops", note: "ออเดอร์ออนไลน์ และการเชื่อมร้านค้า" },
  { id: "purchase", name: "จัดซื้อ & คลัง", nameEn: "Purchasing & stock", note: "ออเดอร์จาก LINE บิลร้านค้า และสต๊อก" },
  { id: "production", name: "ผลิต & ออกแบบ", nameEn: "Production & design", note: "เตือนงานช่าง และงานออกแบบที่ส่งมาทาง LINE" },
  { id: "marketing", name: "การตลาด & คอนเทนต์", nameEn: "Marketing & content", note: "AI เขียนคอนเทนต์ โพสต์ตามเวลา และคลังรูป" },
  { id: "finance", name: "บัญชี & บุคคล", nameEn: "Finance & people", note: "เงินสด ค่าบริการรายเดือน และเงินเดือน" },
];

export type OfficeWorker = {
  id: string;
  zone: OfficeZoneId;
  kind: WorkerKind;
  title: string;
  titleEn: string;
  /** ค่าไอคอน (อีโมจิ) ส่งให้ <Icon value> — ระบบไอคอนกลางแปลงเป็นไอคอนเส้นตามที่แอดมินตั้ง */
  icon: string;
  /** ทำอะไร — ภาษาคน 1 ประโยค */
  does: string;
  /** ทำงานเมื่อไหร่ */
  trigger: string;
  can: string[];
  cannot: string[];
  /** สถานะบนหน้านี้ดูจากอะไร (ภาษาคน) */
  source: string;
  /** หน้าที่เกี่ยวข้องในระบบ */
  href?: string;
  /** path ใน vercel.json — ตัวที่ต้องพึ่งนาฬิกาปลุกของ Vercel (ถูกปฏิเสธถ้ายังไม่ตั้ง CRON_SECRET) */
  cron?: string;
  /** ควรทำงานอย่างน้อยทุกกี่ชั่วโมง — ใช้ดูว่าเงียบนานผิดปกติไหม */
  everyHours?: number;
  /** โค้ดหลัก (สำหรับทีมพัฒนา) — เทสต์เช็กว่ามีไฟล์จริง */
  files: string[];
};

const DAILY = "ทุกวัน";

export const OFFICE_WORKERS: OfficeWorker[] = [
  // ── ศูนย์ควบคุม ──
  {
    id: "scheduler", zone: "control", kind: "auto", icon: "⏰",
    title: "ผู้ปลุกงานตามเวลา", titleEn: "Scheduler",
    does: "ปลุกงานอัตโนมัติของระบบ (ตามรายการใน vercel.json) ให้ทำงานตามเวลาทุกวัน",
    trigger: "ตามตารางเวลาใน Vercel (vercel.json)",
    can: ["เรียกงานตั้งเวลาทุกตัวตามเวลา"], cannot: ["ทำงานแทนตัวที่ปลุก", "ข้ามการตรวจรหัสลับ"],
    source: "ดูว่าตั้งรหัสลับ CRON_SECRET ไว้หรือยัง (ถ้ายังไม่ตั้ง Vercel จะถูกปฏิเสธทุกครั้ง)",
    files: ["lib/cron-auth.ts", "vercel.json"],
  },
  {
    id: "email-reports", zone: "control", kind: "auto", icon: "📧",
    title: "ผู้ส่งรายงานตามเวลา", titleEn: "Scheduled reports",
    does: "ส่งรายงานตามรอบเวลาทางอีเมล LINE Discord และป๊อปอัป",
    trigger: "ทุก 15 นาที (ตัวตั้งเวลาในฐานข้อมูล)", everyHours: 24,
    can: ["รวบรวมตัวเลขตามรายงานที่ตั้งไว้", "ส่งให้ผู้รับที่ตั้งไว้"], cannot: ["เพิ่มผู้รับเอง", "แก้ข้อมูลในรายงาน"],
    source: "ประวัติการส่งรายงาน (email_report_runs)", href: "/admin/email-reports",
    files: ["app/api/cron/email-reports/route.ts", "lib/email-report/send.ts"],
  },
  {
    id: "print-purge", zone: "control", kind: "auto", icon: "🧹",
    title: "ผู้ลบรูปลูกค้าตาม PDPA", titleEn: "Customer upload purge",
    does: "ลบรูปที่ลูกค้าอัปโหลดมาพิมพ์ลงกระเป๋า เมื่อพ้นระยะเก็บตามนโยบาย",
    trigger: `${DAILY} 10:15`, cron: "/api/cron/print-uploads-purge", everyHours: 24,
    can: ["ลบไฟล์รูปลูกค้าที่หมดระยะเก็บ"], cannot: ["ลบงานออกแบบหรือออเดอร์"],
    source: "บันทึกรอบล่าสุด + เวลาลบรูปล่าสุด (store_print_designs.uploads_purged_at)",
    files: ["app/api/cron/print-uploads-purge/route.ts"],
  },
  {
    id: "vector-trash-purge", zone: "control", kind: "auto", icon: "🧹",
    title: "ผู้ล้างถังขยะ Vector Editor", titleEn: "Vector Editor trash cleanup",
    does: "ลบไฟล์งานเวกเตอร์ที่อยู่ในถังขยะครบ 30 วัน (ไฟล์ใน Google Drive ย้ายไปถังขยะของ Drive ยังกู้ได้อีกระยะ)",
    trigger: `${DAILY} 10:35`, cron: "/api/cron/vector-trash-purge", everyHours: 24,
    can: ["ลบรายการไฟล์ที่อยู่ในถังขยะเกิน 30 วัน", "ย้ายไฟล์ใน Drive ของงานนั้นไปถังขยะ Drive"], cannot: ["ลบไฟล์ที่ยังไม่อยู่ในถังขยะ", "ลบไฟล์ใน Drive ถาวร"],
    source: "บันทึกรอบล่าสุด (จำนวนงานที่ล้าง)",
    files: ["app/api/cron/vector-trash-purge/route.ts", "lib/vector-editor/server.ts"],
  },
  {
    id: "photo-relay-purge", zone: "control", kind: "auto", icon: "🧹",
    title: "ผู้ล้างรูปถ่ายจากมือถือที่ค้าง", titleEn: "Phone photo relay cleanup",
    does: "ลบรูปที่ส่งจากมือถือมาจอ PC แต่ไม่มีใครรับ (ปิดหน้าต่าง QR ก่อน) เมื่อค้างเกิน 1 วัน",
    trigger: `${DAILY} 10:25`, cron: "/api/cron/photo-relay-purge", everyHours: 24,
    can: ["ลบไฟล์ในโฟลเดอร์พักรูปชั่วคราว tmp/photo-relay"], cannot: ["ลบรูปสินค้าหรือไฟล์อื่นนอกโฟลเดอร์พัก"],
    source: "บันทึกรอบล่าสุด (จำนวนไฟล์ที่ลบ)",
    files: ["app/api/cron/photo-relay-purge/route.ts", "lib/photo-relay.ts", "app/api/photo-relay/route.ts"],
  },
  {
    id: "avatar-season", zone: "control", kind: "auto", icon: "🎄",
    title: "ผู้คืนรูปโปรไฟล์หลังเทศกาล", titleEn: "Seasonal profile photo reset",
    does: "หมดเทศกาลแล้ว คืนรูปโปรไฟล์ปกติให้คนที่ได้รูปตัวละครชุดเทศกาลแทนชั่วคราว",
    trigger: "ทุกชั่วโมง", cron: "/api/cron/avatar-season", everyHours: 2,
    can: ["คืนรูปโปรไฟล์เดิม (เฉพาะคนที่รูปตอนนี้ยังเป็นรูปเทศกาล)"], cannot: ["แก้ตัวละครที่ทุกคนบันทึกไว้", "เปลี่ยนรูปที่คนเปลี่ยนเองระหว่างเทศกาล"],
    source: "บันทึกรอบล่าสุด (จำนวนคนที่คืนรูป)", href: "/profile/avatar-parts",
    files: ["app/api/cron/avatar-season/route.ts", "lib/avatar-seasons.ts", "lib/avatar-parts-server.ts"],
  },
  {
    id: "perf-watch", zone: "control", kind: "auto", icon: "⚡",
    title: "ผู้ตรวจความเร็ว", titleEn: "Speed watcher",
    does: "วัดความเร็วหน้าหลักและคำสั่งฐานข้อมูลทุกคืน แล้วเตือนเมื่อช้าลงหรือหนักขึ้นผิดปกติ",
    trigger: `${DAILY} 04:00`, cron: "/api/cron/perf-watch", everyHours: 24,
    can: ["เปิดหน้าหลักแบบไม่ล็อกอิน วัดเวลาและขนาดโค้ด", "อ่านสถิติความเร็วฐานข้อมูล", "ส่งแจ้งเตือน"],
    cannot: ["แก้โค้ดหรือฐานข้อมูล", "เห็นข้อมูลธุรกิจในหน้า"],
    source: "บันทึกรอบล่าสุด + แจ้งเตือน perf.regression (ส่งเฉพาะตอนช้าลง) · ผลเต็มใน ui_config perf_watch_report",
    files: ["app/api/cron/perf-watch/route.ts", "lib/perf-check.ts", "scripts/perf-check.mjs"],
  },

  // ── ขาย & หน้าร้าน ──
  {
    id: "order-email", zone: "sales", kind: "auto", icon: "📨",
    title: "ผู้อ่านอีเมลออเดอร์", titleEn: "Order email reader",
    does: "อ่านอีเมลแจ้งออเดอร์จากแพลตฟอร์ม แล้วนำเข้าระบบอัตโนมัติ",
    trigger: "ทุกครั้งที่ Gmail ส่งอีเมลออเดอร์เข้ามา", everyHours: 24,
    can: ["อ่านอีเมลแจ้งออเดอร์", "สร้างรายการออเดอร์ในระบบ"], cannot: ["ตอบอีเมลลูกค้า", "ยกเลิกออเดอร์"],
    source: "เวลาที่ Gmail ติดต่อล่าสุด + กล่องอีเมลออเดอร์ (platform_email_inbox)", href: "/admin/platform-email",
    files: ["app/api/platform-email/inbound/route.ts"],
  },
  {
    id: "lazada-token", zone: "sales", kind: "auto", icon: "🔑",
    title: "ผู้ต่ออายุกุญแจ Lazada + Shopee", titleEn: "Lazada + Shopee key renewer",
    does: "ต่ออายุกุญแจเชื่อมร้าน Lazada และ Shopee ทุกวัน กันร้านหลุดเงียบ (ตัวต่ออายุ Shopee ใช้ได้ครั้งเดียว อยู่ได้ 30 วัน)",
    trigger: `${DAILY} 07:30 หรือกดเองที่หน้าบัญชีแพลตฟอร์ม`, cron: "/api/cron/lazada-token", everyHours: 24,
    can: ["ขอกุญแจใหม่จาก Lazada / Shopee"], cannot: ["ส่งข้อมูลขึ้นร้าน", "เชื่อมร้านที่หลุดแล้วแทนคน"],
    source: "สถานะกุญแจแต่ละร้าน + บันทึกรอบล่าสุด", href: "/admin/platform-accounts",
    files: ["app/api/cron/lazada-token/route.ts", "lib/lazada.ts", "app/api/shopee/shared.ts", "lib/shopee.ts"],
  },

  {
    id: "platform-readiness", zone: "sales", kind: "auto", icon: "✅",
    title: "ผู้ตรวจความพร้อมลงร้าน", titleEn: "Listing readiness checker",
    does: "ตรวจตอนกลางคืนว่ารุ่นที่ยังไม่ลงบางร้าน ข้อมูลครบพอลงร้านนั้นหรือยัง แล้วจดไว้ให้หน้าเช็กข้ามร้านกรอง \"พร้อมลงเลย\"",
    trigger: `${DAILY} 00:00-04:30 (ทุก 30 นาที)`, cron: "/api/cron/platform-readiness", everyHours: 24,
    can: ["อ่านข้อมูลสินค้าและถามข้อกำหนดของร้าน", "จดผลความพร้อม"], cannot: ["ลงสินค้าขึ้นร้าน", "สร้างร่าง", "แก้ข้อมูลสินค้า"],
    source: "บันทึกรอบล่าสุด + ตาราง platform_create_readiness", href: "/master/platform-catalog",
    files: ["app/api/cron/platform-readiness/route.ts", "lib/platform-create-readiness-server.ts", "lib/platform-readiness-store.ts"],
  },
  {
    id: "platform-drift", zone: "sales", kind: "auto", icon: "🔁",
    title: "ผู้เทียบร้านกับระบบ", titleEn: "Listing drift checker",
    does: "ตอนกลางคืนเทียบสินค้าที่ลงร้านแล้วกับข้อมูลในระบบ (รูป รายละเอียด ชื่อตัวเลือก ราคา) แล้วจดว่าร้านไหนไม่ตรง ให้แท็บแพลตฟอร์มและหน้าเช็กข้ามร้านขึ้นป้าย",
    trigger: `${DAILY} 00:15-04:45 (ทุก 30 นาที)`, cron: "/api/cron/platform-drift", everyHours: 24,
    can: ["อ่านข้อมูลสินค้าในระบบและบนร้าน", "จดผลเทียบ"], cannot: ["ส่งข้อมูลขึ้นร้าน", "แก้ข้อมูลสินค้า", "แตะสต๊อก"],
    source: "บันทึกรอบล่าสุด + ตาราง platform_listing_drift", href: "/master/platform-catalog",
    files: ["app/api/cron/platform-drift/route.ts", "lib/platform-listing-drift-server.ts", "lib/platform-listing-drift.ts"],
  },
  {
    id: "marketing-alert", zone: "marketing", kind: "auto", icon: "📊",
    title: "ผู้เฝ้ายอดขายการตลาด", titleEn: "Marketing watcher",
    does: "ทุกเช้าดูยอดเทียบเป้า ยอดเมื่อวาน ออเดอร์ที่ยกเลิกเพราะฝั่งร้าน และสินค้าขายดีที่กำลังตก แล้วแจ้งกระดิ่ง",
    trigger: `${DAILY} 09:20`, cron: "/api/cron/marketing-alert", everyHours: 24,
    can: ["อ่านออเดอร์ทุกช่องทาง", "ส่งแจ้งเตือน"], cannot: ["แก้เป้า", "แก้ออเดอร์หรือโฆษณา"],
    source: "บันทึกรอบล่าสุด + แจ้งเตือน marketing.alert (ส่งเฉพาะวันที่มีเรื่อง)", href: "/marketing/dashboard",
    files: ["app/api/cron/marketing-alert/route.ts", "lib/marketing-alerts-server.ts", "lib/marketing-overview-calc.ts"],
  },
  {
    id: "marketing-content", zone: "marketing", kind: "auto", icon: "💬",
    title: "ผู้เก็บรีวิวและโพสต์", titleEn: "Reviews & posts collector",
    does: "วันละ 2 รอบดึงรีวิวสินค้าจาก Shopee (ดาว ข้อความ ร้านตอบแล้วหรือยัง) และยอดถูกใจ/คอมเมนต์/แชร์ของโพสต์ Facebook และ Instagram มาไว้ในแท็บรีวิวและคอนเทนต์",
    trigger: `${DAILY} 09:00 + 21:00`, cron: "/api/cron/marketing-content", everyHours: 12,
    can: ["อ่านรีวิวจาก Shopee", "อ่านโพสต์เพจ Facebook/Instagram", "จดในระบบ"], cannot: ["ตอบรีวิว", "โพสต์/ลบโพสต์"],
    source: "บันทึกรอบล่าสุด + ตาราง marketing_reviews / marketing_social_posts", href: "/marketing/dashboard",
    files: ["app/api/cron/marketing-content/route.ts", "lib/marketing-content-server.ts"],
  },
  {
    id: "marketing-weekly", zone: "marketing", kind: "auto", icon: "📝",
    title: "ผู้เขียนสรุปการตลาดรายสัปดาห์", titleEn: "Weekly marketing writer",
    does: "ทุกวันจันทร์เช้ารวมตัวเลขสัปดาห์ที่แล้ว (ยอดขาย ช่องทาง สินค้า โฆษณา รีวิว โพสต์) ให้ AI เขียนบทสรุป สิ่งที่ควรทำ และสรุปรีวิว แล้วแจ้งกระดิ่ง",
    trigger: "ทุกวันจันทร์ 08:30", cron: "/api/cron/marketing-weekly", everyHours: 168,
    can: ["อ่านยอดขาย/โฆษณา/รีวิว/โพสต์", "ใช้ AI เขียนสรุป (มีค่าใช้จ่าย)", "ส่งแจ้งเตือน"], cannot: ["แก้ออเดอร์/โฆษณา/โปร", "ส่ง LINE"],
    source: "บันทึกรอบล่าสุด + ตาราง marketing_weekly_reports + แจ้งเตือน marketing.weekly", href: "/marketing/dashboard",
    files: ["app/api/cron/marketing-weekly/route.ts", "lib/marketing-weekly-server.ts", "lib/marketing-weekly-calc.ts"],
  },
  {
    id: "marketing-promos", zone: "marketing", kind: "auto", icon: "🏷️",
    title: "ผู้เก็บรายการโปร", titleEn: "Promotions collector",
    does: "ทุกเช้าดึงโปรของทุกร้าน (Shopee คูปอง/ลดราคา/แฟลชเซล/Bundle/Add-on · Lazada คูปอง/Flexi Combo/Flash Sale · TikTok) + ราคาโปรรายสินค้า มาไว้ที่ศูนย์โปรโมชันและแท็บโปรโมชั่น แล้วเตือนโปรที่จะเริ่ม/จะจบใน 24 ชม. และคูปองใกล้หมด",
    trigger: `${DAILY} 08:50`, cron: "/api/cron/marketing-promos", everyHours: 24,
    can: ["อ่านรายการโปรจากร้าน", "จดรายการโปรในระบบ", "แจ้งเตือนโปรใกล้เริ่ม/ใกล้จบ"], cannot: ["สร้าง/แก้/ปิดโปร", "แก้ราคา"],
    source: "บันทึกรอบล่าสุด + ตาราง marketing_promotions / marketing_promotion_items", href: "/master/promotions",
    files: ["app/api/cron/marketing-promos/route.ts", "lib/promo-center-server.ts", "lib/marketing-promos-server.ts", "lib/shopee-promos.ts", "lib/promo-center.ts"],
  },
  {
    id: "marketing-traffic", zone: "marketing", kind: "auto", icon: "👀",
    title: "ผู้นับคนดูสินค้า", titleEn: "Product views counter",
    does: "ทุกเที่ยงคืนจดยอดคนดู กดถูกใจ ดาว และรีวิวของสินค้าทุกตัวบน Shopee แล้วลบกับเมื่อวานเป็นยอดรายวัน ให้แท็บคนเข้าร้านและเตือนดาวตก/คนดูพุ่ง",
    trigger: `${DAILY} 00:05`, cron: "/api/cron/marketing-traffic", everyHours: 24,
    can: ["อ่านยอดคนดู/ดาว/รีวิวจากร้าน", "จดยอดในระบบ"], cannot: ["แก้สินค้าบนร้าน", "ตอบรีวิว"],
    source: "บันทึกรอบล่าสุด + ตาราง marketing_item_stats", href: "/marketing/dashboard",
    files: ["app/api/cron/marketing-traffic/route.ts", "lib/marketing-traffic-server.ts", "lib/marketing-traffic-calc.ts"],
  },
  {
    id: "marketing-ads", zone: "marketing", kind: "auto", icon: "📣",
    title: "ผู้เก็บยอดโฆษณา", titleEn: "Ads collector",
    does: "วันละ 2 รอบดึงยอดโฆษณาจาก Shopee Ads และ Meta Ads (ค่าโฆษณา ยอดขายจากโฆษณา คลิก) รายแคมเปญรายวัน มาไว้ในแท็บโฆษณาของหน้าการตลาด",
    trigger: `${DAILY} 08:40 + 20:40`, cron: "/api/cron/marketing-ads", everyHours: 12,
    can: ["อ่านยอดโฆษณาจาก Shopee / Meta", "จดยอดโฆษณาในระบบ"], cannot: ["แก้งบหรือแคมเปญ", "เปิด/ปิดโฆษณา"],
    source: "บันทึกรอบล่าสุด + ตาราง marketing_ads_daily", href: "/marketing/dashboard",
    files: ["app/api/cron/marketing-ads/route.ts", "lib/marketing-ads-server.ts", "lib/shopee-ads.ts", "lib/meta-ads.ts"],
  },
  {
    id: "platform-fees", zone: "marketing", kind: "auto", icon: "💸",
    title: "ผู้เก็บค่าธรรมเนียมร้าน", titleEn: "Platform fee collector",
    does: "ทุก 30 นาทีถาม Shopee และ Lazada ว่าแต่ละออเดอร์โดนค่าธรรมเนียมเท่าไหร่ และร้านได้เงินจริงเท่าไหร่ แล้วเก็บไว้ให้หน้าค่าธรรมเนียม/กำไรของการตลาด",
    trigger: "ทุก 30 นาที", cron: "/api/cron/platform-fees", everyHours: 1,
    can: ["อ่านรายได้ต่อออเดอร์จากร้าน", "จดค่าธรรมเนียมในออเดอร์ของเรา"], cannot: ["แก้อะไรบนร้าน", "แก้สถานะหรือยอดออเดอร์"],
    source: "บันทึกรอบล่าสุด", href: "/marketing/dashboard",
    files: ["app/api/cron/platform-fees/route.ts", "lib/marketing-fees-server.ts", "lib/marketing-profit-calc.ts"],
  },
  {
    id: "buyer-province", zone: "marketing", kind: "auto", icon: "📍",
    title: "ผู้เติมจังหวัดลูกค้า", titleEn: "Buyer province filler",
    does: "ทุก 30 นาทีถาม Shopee, TikTok และ Lazada ว่าออเดอร์ส่งไปจังหวัดไหน แล้วจดแค่ชื่อจังหวัดไว้ให้รายงานลูกค้า (ไม่เก็บชื่อ เบอร์ หรือที่อยู่เต็ม)",
    trigger: "ทุก 30 นาที", cron: "/api/cron/buyer-province", everyHours: 1,
    can: ["อ่านที่อยู่ผู้รับจากร้าน (เก็บแค่จังหวัด)", "จดจังหวัดในออเดอร์ของเรา"], cannot: ["แก้อะไรบนร้าน", "เก็บชื่อ เบอร์ หรือที่อยู่เต็มของลูกค้า"],
    source: "บันทึกรอบล่าสุด", href: "/marketing/dashboard",
    files: ["app/api/cron/buyer-province/route.ts", "app/api/cron/buyer-province/fill.ts", "lib/buyer-province.ts"],
  },
  {
    id: "platform-cross-daily", zone: "sales", kind: "auto", icon: "🧾",
    title: "ผู้สรุปเช็กข้ามร้าน", titleEn: "Cross-shop daily digest",
    does: "ทุกเช้าดูว่ามีรุ่นที่ยังไม่ลงบางร้าน หรือราคาบนร้านไม่ตรงระบบ เพิ่มขึ้นจากเมื่อวานไหม แล้วแจ้งกระดิ่ง",
    trigger: `${DAILY} 09:10`, cron: "/api/cron/platform-cross-daily", everyHours: 24,
    can: ["อ่านรายการบนร้านทุกร้าน", "ส่งแจ้งเตือน"], cannot: ["แก้ราคาบนร้าน", "ลงสินค้าขึ้นร้าน"],
    source: "บันทึกรอบล่าสุด + แจ้งเตือน platform.cross_daily (ส่งเฉพาะวันที่มีของใหม่)", href: "/master/platform-catalog",
    files: ["app/api/cron/platform-cross-daily/route.ts", "lib/platform-cross-shop-server.ts"],
  },
  {
    id: "parent-computed-sync", zone: "sales", kind: "auto", icon: "📝",
    title: "ผู้อัปเดตรายละเอียดสินค้า", titleEn: "Product description refresher",
    does: "ทุกคืนคิด Platform Description / สรุปขนาด ของทุก Parent SKU ตามสูตร (ตัวเดียวกับที่ป๊อป Parent SKU โชว์) แล้วบันทึกตัวที่เปลี่ยน ให้หน้าลง LINE/TikTok · เช็กข้ามร้าน · เว็บร้าน ได้ข้อความล่าสุด",
    trigger: `${DAILY} 03:20`, cron: "/api/cron/parent-computed-sync", everyHours: 24,
    can: ["อ่านข้อมูล Parent SKU", "บันทึก Platform Description / สรุปขนาด ตามสูตร (เก็บค่าเดิมในประวัติเวอร์ชัน)"], cannot: ["แก้ช่องอื่นของสินค้า", "ลบข้อความเดิมเมื่อสูตรคิดได้ค่าว่าง", "ส่งอะไรขึ้นร้าน"],
    source: "บันทึกรอบล่าสุด + ประวัติ audit parent_computed:sync", href: "/master/parent-skus",
    files: ["app/api/cron/parent-computed-sync/route.ts", "lib/parent-computed-sync-server.ts", "lib/parent-computed-sync.ts"],
  },
  {
    id: "promo-covers", zone: "sales", kind: "auto", icon: "🖼️",
    title: "ผู้เปลี่ยนปกโปรทุกร้าน", titleEn: "Promo cover scheduler",
    does: "ทุก 5 นาที ดูชุดโปรที่ถึงเวลา แล้วเปลี่ยนรูปปกบนร้าน (Shopee/Lazada/TikTok/LINE/เว็บ) · ถึงเวลาจบก็ย้อนเป็นปกเดิม · ส่งไม่ผ่านแจ้งกระดิ่ง",
    trigger: "ทุก 5 นาที", cron: "/api/cron/promo-covers", everyHours: 1,
    can: ["เปลี่ยนรูปแรกของสินค้าบนร้าน ตามชุดโปรที่คนยืนยันแล้ว", "ย้อนเป็นปกเดิม", "ส่งแจ้งเตือน"], cannot: ["สร้างชุดโปรเอง", "แก้ชื่อ/ราคา/สต๊อกบนร้าน", "ทับปกที่คนเปลี่ยนเองระหว่างโปร"],
    source: "บันทึกรอบล่าสุด + ตาราง promo_cover_targets (ผลรายร้าน)", href: "/master/promo-covers",
    files: ["app/api/cron/promo-covers/route.ts", "lib/promo-cover-server.ts", "lib/promo-cover.ts"],
  },
  {
    id: "catalog-refresh", zone: "sales", kind: "auto", icon: "🔄",
    title: "ผู้อัปเดตรายการสินค้าบนร้าน", titleEn: "Shop catalog refresher",
    does: "ทุกชั่วโมงดึงสินค้า Lazada / Shopee เฉพาะตัวที่เพิ่ม/แก้บนร้าน (เช่น ลงผ่าน BigSeller) + LINE SHOPPING ทั้งร้าน เข้าระบบ แล้วจับคู่รหัสให้ — แท็บแพลตฟอร์มจะรู้ว่าสินค้าอยู่บนร้านแล้ว และกันลงซ้ำ",
    trigger: "ทุกชั่วโมง (นาทีที่ 40)", cron: "/api/cron/catalog-refresh", everyHours: 1,
    can: ["อ่านรายการสินค้าบนร้าน Lazada / Shopee / LINE SHOPPING", "บันทึก + จับคู่รหัสตรงในรายการสินค้าบนร้าน", "LINE: ติดป้ายตัวที่ร้านลบแล้ว (ดึงครบทั้งร้านทุกรอบ)"], cannot: ["แก้อะไรบนร้าน", "ลงสินค้าขึ้นร้าน", "Lazada/Shopee: ติดป้ายว่าร้านลบแล้ว (ต้องดึงแบบเต็ม)"],
    source: "บันทึกรอบล่าสุด + สถานะต่อร้าน ui_config catalog_refresh:<ร้าน>:<แบรนด์>", href: "/master/platform-catalog",
    files: ["app/api/cron/catalog-refresh/route.ts", "app/api/platform-catalog/refresh-changed.ts", "lib/catalog-refresh-plan.ts"],
  },
  {
    id: "chat-sync", zone: "sales", kind: "auto", icon: "💬",
    title: "ผู้ดึงแชทร้านค้าออนไลน์", titleEn: "Shop chat puller",
    does: "ทุก 3 นาที ดึงแชทลูกค้าจาก Shopee / Lazada / TikTok ร้านที่เปิดรับไว้ เข้าหน้าแชทลูกค้า แล้วเด้งกระดิ่งเมื่อลูกค้าเริ่มรอ (ตอนมีคนเปิดหน้าแชท หน้าเว็บดึงเองทุก ~30 วิ)",
    trigger: "ทุก 3 นาที", cron: "/api/cron/chat-sync", everyHours: 1,
    can: ["อ่านแชทของร้านที่ติ๊ก รับแชท ในตั้งค่าห้องแชท", "บันทึกข้อความเข้าหน้าแชท + เด้งกระดิ่ง"], cannot: ["ตอบลูกค้าเอง", "แก้ออเดอร์/สินค้าบนร้าน", "ดึงร้านที่ไม่ได้เปิดรับ"],
    source: "บันทึกรอบล่าสุด + สถานะต่อร้าน ui_config chat_sync:<ช่องทาง>:<แบรนด์>", href: "/chat",
    files: ["app/api/cron/chat-sync/route.ts", "lib/chat/shop-sync.ts"],
  },

  // ── จัดซื้อ & คลัง ──
  {
    id: "line-order-ai", zone: "purchase", kind: "ai", icon: "💬",
    title: "AI อ่านออเดอร์จาก LINE", titleEn: "LINE order reader",
    does: "อ่านข้อความและรูปในกลุ่ม LINE แล้วร่างรายการสั่งซื้อให้คนยืนยัน",
    trigger: "ทุกครั้งที่มีข้อความเข้ากลุ่ม LINE ที่ผูกไว้",
    can: ["อ่านข้อความและรูปที่ส่งเข้ามา", "ร่างรายการสั่งซื้อ"], cannot: ["ยืนยันรายการเอง", "ส่งใบสั่งซื้อให้ร้าน"],
    source: "รายการรอยืนยัน (purchase_order_captures) + ประวัติการใช้ AI", href: "/purchasing/line-orders",
    files: ["lib/order-capture.ts", "app/api/china-pay/line-webhook/route.ts"],
  },
  {
    id: "seller-bill-ai", zone: "purchase", kind: "ai", icon: "🧾",
    title: "AI อ่านบิลร้านจีน", titleEn: "Supplier bill reader",
    does: "อ่านบิลภาษาจีน แปลไทย แล้วจับคู่กับใบสั่งซื้อให้คนตรวจทุกแถว",
    trigger: "เมื่อมีคนอัปบิลแล้วกดให้ AI อ่าน",
    can: ["อ่านบิลจีนและแปล", "จับคู่กับใบสั่งซื้อของร้านนั้น"], cannot: ["ใส่ลงใบสำคัญเองโดยไม่มีคนเช็ก", "โอนเงิน"],
    source: "ประวัติการใช้ AI (ai_seller_bill_read · ai_seller_bill_intake)", href: "/purchasing/vouchers",
    files: ["lib/seller-bill.ts", "app/api/purchasing/seller-bills/intake/route.ts"],
  },
  {
    id: "stock-daily", zone: "purchase", kind: "auto", icon: "📈",
    title: "ผู้จดสต๊อกรายวัน", titleEn: "Daily stock recorder",
    does: "วันละ 2 รอบ (06:00 และ 18:00) จดยอดสต๊อกบนร้านของทุก SKU ไว้ ให้สูตรแนะนำผลิต/สั่งรู้ว่าวันไหนของหมด จะได้ไม่คิดว่าขายได้น้อยเพราะของขาด",
    trigger: `${DAILY} 06:00 · 18:00`, cron: "/api/cron/stock-daily", everyHours: 12,
    can: ["อ่านยอดสต๊อกบนร้านที่ดึงมาแล้ว", "จดลงตารางประวัติสต๊อกรายวัน"], cannot: ["แก้ยอดสต๊อกบนร้านหรือในคลัง", "ถามร้านเอง"],
    source: "บันทึกรอบล่าสุด", href: "/master/reorder",
    files: ["app/api/cron/stock-daily/route.ts", "lib/reorder-server.ts", "lib/reorder.ts"],
  },
  {
    id: "online-stock", zone: "purchase", kind: "auto", icon: "🏪",
    title: "ผู้ดูสต๊อกขายออนไลน์", titleEn: "Online stock keeper",
    does: "ทุก 10 นาที เติม SKU ให้ออเดอร์ใหม่ตามคู่รหัสที่จับไว้ · ตัด/คืนคลังออนไลน์ และส่งยอดขึ้นร้าน เฉพาะเมื่อเปิดสวิตช์ไว้",
    trigger: "ทุก 10 นาที", cron: "/api/cron/online-stock", everyHours: 1,
    can: ["เติม SKU ให้รายการออเดอร์", "ตัด/คืนคลังออนไลน์เมื่อเปิดใช้", "ส่งยอดขึ้นร้านที่ตั้งโหมดส่งจริง"], cannot: ["เปิดสวิตช์เอง", "ส่งยอดไปร้านที่ยังไม่ตั้งส่งจริง"],
    source: "บันทึกรอบล่าสุด", href: "/master/online-stock",
    files: ["app/api/cron/online-stock/route.ts", "lib/online-stock-ledger-server.ts", "lib/online-stock-push-server.ts"],
  },
  {
    id: "online-stock-fast", zone: "purchase", kind: "auto", icon: "🚀",
    title: "ผู้ส่งยอดทันทีเมื่อมีออเดอร์", titleEn: "Instant stock updater",
    does: "ทุก 2 นาที ดูว่ามีออเดอร์ใหม่ไหม ถ้ามีก็ส่งยอดคงเหลือขึ้นร้านทันที กันขายเกิน — ทำเฉพาะเมื่อเปิดสวิตช์ใหญ่",
    trigger: "ทุก 2 นาที", cron: "/api/cron/online-stock-fast", everyHours: 2,
    can: ["ส่งยอดขึ้นร้านที่ตั้งโหมดส่งจริง", "แจ้งเตือนเมื่อส่งไม่ผ่าน"], cannot: ["เปิดสวิตช์เอง", "แก้ยอดสต๊อกในระบบ"],
    source: "บันทึกรอบล่าสุด (รอบที่ไม่มีงานจดชั่วโมงละครั้ง)", href: "/master/online-stock",
    files: ["app/api/cron/online-stock-fast/route.ts", "lib/online-stock-push-server.ts"],
  },
  {
    id: "order-promo", zone: "sales", kind: "auto", icon: "🏷️",
    title: "ผู้ดึงออเดอร์ช่วงโปร", titleEn: "Promo order puller",
    does: "ช่วงที่เปิดโหมดโปร ดึงออเดอร์ Shopee และ Lazada ทุก 5 นาที (ปกติทุก 15 นาที) กันขายเกิน · หมดเวลาแล้วปิดเอง",
    trigger: "ทุก 5 นาที เฉพาะตอนเปิดโหมดโปร", cron: "/api/cron/order-promo", everyHours: 2,
    can: ["อ่านออเดอร์จากร้าน", "บันทึกออเดอร์เข้าระบบ"], cannot: ["เปิดโหมดโปรเอง", "แก้อะไรบนร้าน"],
    source: "บันทึกรอบล่าสุด (ตอนปิดโหมดโปรจดชั่วโมงละครั้ง)", href: "/admin/stock-migration",
    files: ["app/api/cron/order-promo/route.ts", "lib/stock-migration-server.ts"],
  },
  {
    id: "customer-files", zone: "sales", kind: "auto", icon: "📎",
    title: "ผู้เก็บไฟล์จากลูกค้า", titleEn: "Customer file collector",
    does: "ทุก 5 นาที เก็บไฟล์ที่ลูกค้าส่งในกลุ่ม LINE แล้วยังค้างอยู่ เข้าคลังไฟล์ให้ครบ",
    trigger: "ทุก 5 นาที", cron: "/api/cron/customer-files", everyHours: 2,
    can: ["ดึงไฟล์จากแชต LINE", "เก็บไฟล์ขึ้น Google Drive", "แจ้งทีมเมื่อเก็บไฟล์ที่ค้างได้แล้ว"], cannot: ["ลบไฟล์ของลูกค้า", "ตอบลูกค้าในกลุ่ม"],
    source: "บันทึกรอบล่าสุด (รอบที่ไม่มีไฟล์ค้างจดชั่วโมงละครั้ง)", href: "/master/assets",
    files: ["app/api/cron/customer-files/route.ts", "lib/customer-files-server.ts", "lib/customer-files-line.ts"],
  },
  {
    id: "cat-reminders", zone: "control", kind: "auto", icon: "🐾",
    title: "ผู้เตือนเรื่องแมว", titleEn: "Cat care reminder",
    does: "ทุกเช้าดูวัคซีน ยา และอาหาร/ทรายที่ใกล้หมด แล้วส่งเตือนเข้ากลุ่ม LINE ของแมว 1 ข้อความ",
    trigger: `${DAILY} 08:00`, cron: "/api/cron/cat-reminders", everyHours: 24,
    can: ["อ่านทะเบียนแมว", "ส่งข้อความเข้ากลุ่มแมว"], cannot: ["แก้ข้อมูลแมว", "ส่งเข้ากลุ่มอื่น"],
    source: "บันทึกรอบล่าสุด", href: "/misc/cats",
    files: ["app/api/cron/cat-reminders/route.ts", "lib/cats-notify.ts"],
  },
  {
    id: "stock-sync", zone: "purchase", kind: "auto", icon: "📦",
    title: "ผู้ซิงก์สต๊อกขึ้นร้านค้า", titleEn: "Stock sync",
    does: "นำยอดสต๊อกจากไฟล์ BigSeller เข้าระบบ (เฟส 1 ยังไม่ส่งขึ้นร้านอัตโนมัติ)",
    trigger: "เมื่อมีคนนำเข้าไฟล์",
    can: ["อ่านไฟล์สต๊อก", "อัปเดตยอดในช่องทางที่ตั้งไว้"], cannot: ["ปรับยอดสต๊อกในคลังเอง"],
    source: "เวลานำเข้าล่าสุดของแต่ละช่องทาง (stock_sync_channels)", href: "/master/stock-sync",
    files: ["app/master/stock-sync/page.tsx"],
  },

  // ── ผลิต & ออกแบบ ──
  {
    id: "wo-due-soon", zone: "production", kind: "auto", icon: "🔔",
    title: "ผู้เตือนใบจ่ายงานใกล้กำหนด", titleEn: "Work order due reminder",
    does: "เตือนกระดิ่งและ LINE เมื่อใบจ่ายงานหรือใบสั่งผลิตใกล้หรือเลยกำหนด",
    trigger: `${DAILY} 09:00`, cron: "/api/cron/wo-due-soon", everyHours: 24,
    can: ["ส่งแจ้งเตือนให้คนที่เกี่ยวข้อง"], cannot: ["เลื่อนวันกำหนดส่ง", "เปลี่ยนสถานะงาน"],
    source: "บันทึกรอบล่าสุด + แจ้งเตือน wo.due_soon ที่ส่งออกไป", href: "/master/work-board",
    files: ["app/api/cron/wo-due-soon/route.ts"],
  },
  {
    id: "design-line-ai", zone: "production", kind: "ai", icon: "🎨",
    title: "AI รับงานออกแบบจาก LINE", titleEn: "LINE design inbox",
    does: "อ่านงานออกแบบที่ส่งมาทาง LINE แล้วพักไว้ในกล่องให้คนแปลงเป็นใบงาน",
    trigger: "ทุกครั้งที่มีข้อความเข้ากลุ่ม LINE ที่ผูกไว้",
    can: ["อ่านข้อความและรูป", "สรุปเป็นรายการรอแปลง"], cannot: ["สร้างใบงานออกแบบเอง"],
    source: "กล่องรับงานออกแบบ (design_sheet_line_inbox)", href: "/master/design-sheets/dashboard",
    files: ["lib/design-line-inbox.ts"],
  },

  // ── การตลาด & คอนเทนต์ ──
  {
    id: "ai-caption", zone: "marketing", kind: "ai", icon: "✍️",
    title: "AI เขียนแคปชั่น", titleEn: "Caption writer",
    does: "ดูรูปและการ์ดแบรนด์ แล้วเขียนแคปชั่นกับแฮชแท็กให้แต่ละแพลตฟอร์ม",
    trigger: "เมื่อมีคนกดปุ่ม \"AI เขียนให้\"",
    can: ["อ่านรูป ข้อมูลสินค้า และการ์ดแบรนด์", "เขียนแคปชั่นให้เลือก"], cannot: ["โพสต์ขึ้นเพจเอง"],
    source: "ประวัติการใช้ AI (ai_caption · ai_caption_all)", href: "/tasks/content",
    files: ["app/api/ai/caption/route.ts", "app/api/ai/caption-all/route.ts", "lib/ai-caption.ts"],
  },
  {
    id: "ai-planner", zone: "marketing", kind: "ai", icon: "🗂️",
    title: "AI วางแผนคอนเทนต์", titleEn: "Content planner",
    does: "ร่างแผนโพสต์หลายชิ้น แบ่งงานทีม ร่างการ์ดแบรนด์ และเขียนรายละเอียดสินค้า",
    trigger: "เมื่อมีคนกดปุ่ม AI ในหน้าแผนคอนเทนต์ แผนทีม หรือรายละเอียดสินค้า",
    can: ["ร่างแผนและข้อความให้คนตรวจ"], cannot: ["บันทึกแผนเองโดยไม่มีคนกด"],
    source: "ประวัติการใช้ AI (ai_mass_plan · ai_team_plan_split · ai_brand_profile_draft · ai_product_detail)", href: "/marketing/content-plan",
    files: ["app/api/ai/mass-plan/route.ts", "app/api/team-plan/ai-split/route.ts", "app/api/ai/brand-profile-draft/route.ts", "app/api/ai/product-detail/route.ts"],
  },
  {
    id: "social-publish", zone: "marketing", kind: "auto", icon: "📣",
    title: "ผู้โพสต์ตามเวลา", titleEn: "Scheduled poster",
    does: "โพสต์ Facebook / Instagram ตามเวลาที่ตั้งไว้ในคิว",
    trigger: "ทุก 5 นาที (ตัวตั้งเวลาในฐานข้อมูล)",
    can: ["โพสต์ตามคิวที่คนตั้งไว้"], cannot: ["เพิ่มโพสต์ใหม่เอง", "แก้แคปชั่น"],
    source: "คิวโพสต์ (social_publish_jobs)", href: "/tasks/content",
    files: ["app/api/cron/social-publish/route.ts", "lib/social-publish/queue.ts"],
  },
  {
    id: "album-reminders", zone: "marketing", kind: "auto", icon: "🖼️",
    title: "ผู้เตือนอัลบั้มคอนเทนต์", titleEn: "Album reminder",
    does: "เตือนทีมเมื่ออัลบั้มคอนเทนต์ค้างหรือถึงกำหนด",
    trigger: `${DAILY} 09:30`, cron: "/api/cron/content-album-reminders", everyHours: 24,
    can: ["ส่งแจ้งเตือนในระบบ"], cannot: ["แก้อัลบั้ม"],
    source: "บันทึกรอบล่าสุด + แจ้งเตือน content_album.reminder", href: "/tasks/content",
    files: ["app/api/cron/content-album-reminders/route.ts"],
  },
  {
    id: "drive-check", zone: "marketing", kind: "auto", icon: "🗄️",
    title: "ผู้ตรวจไฟล์หายใน Drive", titleEn: "Drive file checker",
    does: "ตรวจว่าไฟล์คอนเทนต์ที่อยู่ใน Google Drive ยังอยู่ครบไหม",
    trigger: `${DAILY} 11:15`, cron: "/api/cron/content-drive-check", everyHours: 24,
    can: ["ตรวจไฟล์ใน Drive", "ทำเครื่องหมายไฟล์ที่หาย"], cannot: ["ลบหรือย้ายไฟล์"],
    source: "บันทึกรอบล่าสุด + จำนวนไฟล์ที่ถูกทำเครื่องหมายว่าหาย", href: "/master/assets",
    files: ["app/api/cron/content-drive-check/route.ts"],
  },
  {
    id: "look-hash", zone: "marketing", kind: "auto", icon: "🧬",
    title: "ผู้ทำลายนิ้วมือรูป", titleEn: "Image fingerprinter",
    does: "คำนวณลายนิ้วมือรูปในคลัง เพื่อหารูปซ้ำหรือรูปหน้าตาคล้ายกัน · เก็บรูปปก SKU ที่เพิ่งสร้าง/แก้ เข้าระบบค้นด้วยรูป (หน้านับสต๊อก/สแกนอะไหล่)",
    trigger: `${DAILY} 10:45`, cron: "/api/cron/asset-look-hash", everyHours: 24,
    can: ["อ่านรูปในคลัง", "บันทึกลายนิ้วมือรูป"], cannot: ["ลบหรือรวมรูปเอง"],
    source: "บันทึกรอบล่าสุด + จำนวนรูปที่ยังไม่มีลายนิ้วมือ", href: "/master/assets",
    files: ["app/api/cron/asset-look-hash/route.ts"],
  },
  {
    id: "sample-discord", zone: "marketing", kind: "auto", icon: "📸",
    title: "ผู้แจ้งรูป SAMPLE เข้า Discord", titleEn: "SAMPLE image notifier",
    does: "ทุก 10 นาทีดูว่า SAMPLE Image มีอัลบั้มหรือรูปใหม่ไหม แล้วส่งเข้าห้อง Discord (1 ข้อความต่ออัลบั้ม พร้อมรูปตัวอย่าง 4 รูป)",
    trigger: "ทุก 10 นาที", cron: "/api/cron/sample-discord", everyHours: 1,
    can: ["อ่านอัลบั้มและรูป SAMPLE ใหม่", "ส่งข้อความเข้าห้อง Discord ที่ตั้งไว้"], cannot: ["แก้หรือลบรูป", "ส่งเข้าห้องอื่นนอกจากที่ตั้งไว้"],
    source: "บันทึกรอบล่าสุด + ค่าตั้งในหน้าจัดการ Discord", href: "/admin/discord",
    files: ["app/api/cron/sample-discord/route.ts", "lib/sample-discord-server.ts", "lib/sample-discord.ts"],
  },
  {
    id: "task-ready-discord", zone: "marketing", kind: "auto", icon: "🛍️",
    title: "ผู้เตือนงานพร้อมลงร้าน", titleEn: "Ready-to-list reminder",
    does: "ทุกเช้าดูงานสินค้าที่ความพร้อมครบแล้วแต่ยังลงร้านไม่ครบ แล้วเตือนในห้อง Discord พร้อมรูปสินค้าและปุ่มลงแต่ละร้าน จนกว่าจะลงครบ",
    trigger: `${DAILY} 09:00`, cron: "/api/cron/task-ready-discord", everyHours: 24,
    can: ["อ่านความพร้อมของงานและสถานะลงร้าน", "ส่งข้อความเข้าห้อง Discord ที่ตั้งไว้"], cannot: ["ลงสินค้าขึ้นร้านเอง", "แก้ข้อมูลสินค้าหรืองาน"],
    source: "บันทึกรอบล่าสุด + ค่าตั้งในหน้าจัดการ Discord", href: "/admin/discord",
    files: ["app/api/cron/task-ready-discord/route.ts", "lib/task-ready-discord-server.ts", "lib/task-ready-discord.ts"],
  },
  {
    id: "parent-photo-discord", zone: "marketing", kind: "auto", icon: "🖼️",
    title: "ผู้แจ้งรูปสินค้าในงานเข้า Discord", titleEn: "Task product photo notifier",
    does: "ทุก 10 นาทีดูว่า Parent SKU ของงานที่ยังไม่ปิดมีรูปใหม่ไหม แล้วแจ้งในห้อง Discord พร้อมรูปตัวอย่าง สิ่งที่ยังขาด และปุ่มไปทำรายละเอียดสินค้า (งานที่รายละเอียดผ่านแล้วไม่แจ้ง)",
    trigger: "ทุก 10 นาที", cron: "/api/cron/parent-photo-discord", everyHours: 1,
    can: ["อ่านรูปสินค้าใหม่และความพร้อมของงาน", "ส่งข้อความเข้าห้อง Discord ที่ตั้งไว้"], cannot: ["แก้หรือลบรูป", "แก้ข้อมูลสินค้าหรืองาน"],
    source: "บันทึกรอบล่าสุด + ค่าตั้งในหน้าจัดการ Discord", href: "/admin/discord",
    files: ["app/api/cron/parent-photo-discord/route.ts", "lib/parent-photo-discord-server.ts", "lib/parent-photo-discord.ts"],
  },
  {
    id: "discord-events", zone: "marketing", kind: "auto", icon: "🔔",
    title: "ผู้แจ้งเหตุการณ์เข้า Discord", titleEn: "Discord event notifier",
    does: "ทุก 5 นาทีจับงานที่ทำรายละเอียดสินค้าเสร็จ และสินค้าที่เพิ่งลงร้าน แล้วส่งข้อความในคิว (งานใหม่ ฯลฯ) เข้าห้อง Discord ตามที่ตั้งไว้ — ช่วงเวลาเงียบเก็บไว้ส่งรวม ส่งพลาดลองใหม่เอง",
    trigger: "ทุก 5 นาที", cron: "/api/cron/discord-events", everyHours: 1,
    can: ["อ่านความพร้อมงานและสถานะลงร้าน", "ส่งข้อความเข้าห้อง Discord ที่ตั้งไว้"], cannot: ["แก้ข้อมูลสินค้าหรืองาน", "แท็กคน"],
    source: "ประวัติการส่ง (erp_discord_outbox) + ค่าตั้งในหน้าจัดการ Discord", href: "/admin/discord?tab=events",
    files: ["app/api/cron/discord-events/route.ts", "lib/discord-events-server.ts", "lib/discord-events-detect-server.ts", "lib/discord-events.ts"],
  },

  // ── บัญชี & บุคคล ──
  {
    id: "cashflow-alert", zone: "finance", kind: "auto", icon: "💰",
    title: "ผู้เฝ้าเงินสด", titleEn: "Cash watcher",
    does: "ดูประมาณการเงินสด แล้วเตือนเมื่อเงินจะต่ำกว่าที่ตั้งไว้",
    trigger: `${DAILY} 08:05`, cron: "/api/cron/cashflow-alert", everyHours: 24,
    can: ["อ่านประมาณการเงินเข้าออก", "ส่งแจ้งเตือน"], cannot: ["โอนเงิน", "เลื่อนวันจ่าย"],
    source: "บันทึกรอบล่าสุด + แจ้งเตือน cashflow.low_cash (ส่งเฉพาะตอนเงินต่ำ)", href: "/cashflow",
    files: ["app/api/cron/cashflow-alert/route.ts"],
  },
  {
    id: "debt-due", zone: "finance", kind: "auto", icon: "🏦",
    title: "ผู้เตือนหนี้ครบกำหนด", titleEn: "Debt due reminder",
    does: "เตือนก่อนหนี้ครบกำหนด 7 วัน · 1 วัน · วันครบ และเตือนซ้ำทุกสัปดาห์ถ้าเลยแล้ว",
    trigger: `${DAILY} 08:10`, cron: "/api/cron/debt-due", everyHours: 24,
    can: ["อ่านงวดผ่อน / ใบแจ้งยอดบัตร / วันต่ออายุ OD", "ส่งแจ้งเตือนในระบบ (LINE เฉพาะเมื่อเปิดในศูนย์ LINE)"], cannot: ["จ่ายเงิน", "แก้ยอดหนี้"],
    source: "บันทึกรอบล่าสุด + แจ้งเตือน debt.due_soon", href: "/bank-debts",
    files: ["app/api/cron/debt-due/route.ts", "lib/debt-reminders.ts"],
  },
  {
    id: "flow-rules", zone: "production", kind: "auto", icon: "⏰",
    title: "ผู้เช็กกฎตามเวลา (เส้นทางงาน)", titleEn: "Work-flow time rules",
    does: "ทุกเช้าเช็กกฎตามเวลาที่เปิดใช้: ครบกำหนดวันนี้ · เกินกำหนด N วัน · ใกล้ครบกำหนด → ส่งข้อความสรุป 1 ข้อความต่อกฎ",
    trigger: `${DAILY} 08:00`, cron: "/api/cron/flow-rules", everyHours: 24,
    can: ["อ่านวันครบกำหนดของใบสั่งผลิต/ใบสั่งขาย/ใบสั่งซื้อ/ใบวางบิล/ใบจ่ายงาน/งาน", "ส่งแจ้งตามกฎ (กระดิ่ง · LINE กลุ่ม · อีเมล) และสร้างงานถ้ากฎสั่ง"], cannot: ["แก้หรือปิดเอกสาร", "สร้างเอกสารจริง"],
    source: "ประวัติ flow_rule.fire (ดูในป๊อปเส้นทางงาน › ดูประวัติ)", href: "/master/production-home",
    files: ["app/api/cron/flow-rules/route.ts", "lib/flow-steps-server.ts"],
  },
  {
    id: "automation", zone: "production", kind: "auto", icon: "⚡",
    title: "ผู้ทำสถานะต่อกัน (ระบบอัตโนมัติ)", titleEn: "Status-chain automation",
    does: "ทุก 5 นาที ดูว่าเอกสารไหนเปลี่ยนสถานะ แล้วทำตามกฎในหน้าระบบอัตโนมัติ: ขึ้นการ์ดรอยืนยัน หรือเปลี่ยนสถานะเอกสารที่เกี่ยวข้องให้ (ผ่านประตูสถานะเดิม ในนามคนตั้งกฎ)",
    trigger: "ทุก 5 นาที", cron: "/api/cron/automation", everyHours: 1,
    can: ["อ่านการเปลี่ยนสถานะของใบเสนอราคา/ใบสั่งขาย/ใบขาย/ใบสั่งผลิต/ใบส่งของ/ใบวางบิล", "ขึ้นการ์ดรอยืนยัน", "เปลี่ยนสถานะตามกฎแบบทำให้เลย (สิทธิ์ของคนตั้งกฎ)"], cannot: ["แก้ข้อมูลอื่นในเอกสาร", "ทำสิ่งที่คนตั้งกฎไม่มีสิทธิ์"],
    source: "ประวัติ automation.chain (หน้าระบบอัตโนมัติ › ประวัติ)", href: "/master/automation",
    files: ["app/api/cron/automation/route.ts", "lib/automation-chain-server.ts"],
  },
  {
    id: "subscriptions", zone: "finance", kind: "auto", icon: "🗓️",
    title: "ผู้เตือนต่ออายุบริการ", titleEn: "Renewal reminder",
    does: "เตือนก่อนถึงวันต่ออายุบริการรายเดือน/รายปี",
    trigger: `${DAILY} 08:00`, cron: "/api/cron/subscriptions-renewals", everyHours: 24,
    can: ["อ่านวันต่ออายุ", "ส่งแจ้งเตือนในระบบและ LINE"], cannot: ["จ่ายเงินหรือยกเลิกบริการ"],
    source: "บันทึกรอบล่าสุด + แจ้งเตือน subscription.renewal_soon", href: "/subscriptions",
    files: ["app/api/cron/subscriptions-renewals/route.ts"],
  },
  {
    id: "payroll-calc", zone: "finance", kind: "auto", icon: "🧮",
    title: "ผู้คำนวณเงินเดือน", titleEn: "Payroll calculator",
    does: "คำนวณเงินเดือนทั้งงวดแบบเบื้องหลัง ไม่ต้องรอหน้าจอ",
    trigger: "เมื่อฝ่ายบุคคลกดคำนวณงวดเงินเดือน",
    can: ["คำนวณตามสูตรเงินเดือนกลาง"], cannot: ["อนุมัติหรือจ่ายเงินเดือน"],
    source: "งานเบื้องหลัง (erp_jobs ประเภท payroll_calc)", href: "/payroll/periods",
    files: ["app/api/jobs/run/route.ts"],
  },
];

export const WORKER_BY_ID: Record<string, OfficeWorker> = Object.fromEntries(OFFICE_WORKERS.map((w) => [w.id, w]));

/** action ใน audit_logs ที่นับเป็น "การใช้ AI" ต่อผู้ช่วยแต่ละตัว */
export const AI_AUDIT_ACTIONS: Record<string, string[]> = {
  "line-order-ai": ["ai_order_read"],
  "seller-bill-ai": ["ai_seller_bill_read", "ai_seller_bill_intake"],
  "ai-caption": ["ai_caption", "ai_caption_all"],
  "ai-planner": ["ai_mass_plan", "ai_mass_ideas", "ai_team_plan_split", "ai_brand_profile_draft", "ai_product_detail"],
};

/** ป้ายภาษาคนของ action AI (ใช้ในความเคลื่อนไหว) */
export const AI_ACTION_LABEL: Record<string, string> = {
  ai_order_read: "อ่านออเดอร์จาก LINE",
  ai_seller_bill_read: "อ่านบิลร้านจีน",
  ai_seller_bill_intake: "อ่านบิลร้านจีน (รับบิลใหม่)",
  ai_caption: "เขียนแคปชั่น",
  ai_caption_all: "เขียนแคปชั่นทุกแพลตฟอร์ม",
  ai_mass_plan: "ร่างแผนโพสต์หลายชิ้น",
  ai_mass_ideas: "หาไอเดียโพสต์รายวัน",
  ai_team_plan_split: "แบ่งงานแผนทีม",
  ai_brand_profile_draft: "ร่างการ์ดแบรนด์",
  ai_product_detail: "เขียนรายละเอียดสินค้า",
};

// ───────────────────────── สถานะสด (ข้อมูลที่ API ส่งให้หน้าจอ) ─────────────────────────

export type WorkerStat = { label: string; value: string; tone?: "good" | "warn" | "bad" };
export type WorkerLive = {
  status: WorkerStatus;
  /** ประโยคสั้นบนการ์ด (จอเล็กของแต่ละตำแหน่ง) */
  headline: string;
  /** เวลาที่ทำงาน/มีความเคลื่อนไหวล่าสุด (ISO) */
  lastAt: string | null;
  stats: WorkerStat[];
  /** ถ้าติดปัญหา — คนต้องทำอะไร (ภาษาคน) */
  fix?: string;
};
export type OfficeEventTone = "done" | "error" | "info" | "wait";
export type OfficeEvent = { at: string; worker: string; tone: OfficeEventTone; text: string };
export type OfficeLive = {
  workers: Record<string, WorkerLive>;
  events: OfficeEvent[];
  /** ตั้ง CRON_SECRET ไว้หรือยัง (ส่งแค่ true/false ไม่ส่งค่า) */
  cronSecret: boolean;
  /** กดใช้ปุ่ม AI ทั้งหมดกี่ครั้งใน 30 วัน (นับจาก audit_logs) */
  aiUses30: number;
  /** ตัวอ่านข้อมูลที่ล้ม (ชื่อผู้ช่วย) — หน้าจอขึ้นป้ายเหลือง */
  failed: string[];
  at: string;
};

/** ผลรอบล่าสุดที่งานตั้งเวลาจดไว้ (ui_config `ai_office_run:<id>`) */
export type WorkerRun = {
  at: string; ok: boolean; summary?: string; error?: string; last_ok_at?: string | null; fails?: number;
  /** ทำงานจบแต่ทำหน้าที่ไม่ได้เพราะยังขาดการตั้งค่า (เช่น ยังไม่กรอกยอดเงินในบัญชี) → ขึ้น "ต้องดู" */
  warn?: boolean;
};
export const WORKER_RUN_PREFIX = "ai_office_run:";
export const workerRunKey = (id: string) => `${WORKER_RUN_PREFIX}${id}`;

export const STATUS_LABEL: Record<WorkerStatus, { th: string; en: string }> = {
  ok: { th: "ทำงานปกติ", en: "Working" },
  idle: { th: "ว่าง", en: "Idle" },
  warn: { th: "ต้องดู", en: "Check" },
  error: { th: "ติดปัญหา", en: "Problem" },
  unknown: { th: "ยังไม่มีบันทึก", en: "No record" },
};
/** ลำดับความสำคัญ (ติดปัญหาก่อน) — ใช้เรียงกล่องต้องให้คนช่วย/ตาราง */
export const STATUS_RANK: Record<WorkerStatus, number> = { error: 0, warn: 1, unknown: 2, ok: 3, idle: 4 };

export const CRON_SECRET_FIX =
  "ให้ผู้ดูแลระบบตั้งค่า CRON_SECRET (ข้อความสุ่มยาว 32 ตัวขึ้นไป) ใน Vercel → Settings → Environment Variables (Production) แล้ว deploy ใหม่ 1 ครั้ง งานตั้งเวลาทุกตัวจะกลับมาทำงานเอง";

const HOUR = 3_600_000;
function hoursSince(iso: string | null | undefined, now: number): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? (now - t) / HOUR : null;
}

/** สถานะของงานตั้งเวลาที่พึ่งนาฬิกาปลุก Vercel — ยังไม่ตั้งรหัสลับ = ติดปัญหาเสมอ */
export function cronWorkerLive(
  w: Pick<OfficeWorker, "everyHours">,
  o: { cronSecret: boolean; run: WorkerRun | null; stats?: WorkerStat[]; evidenceAt?: string | null },
  now = Date.now(),
): WorkerLive {
  const stats = o.stats ?? [];
  const lastAt = o.run?.at ?? o.evidenceAt ?? null;
  if (!o.cronSecret) {
    return { status: "error", headline: "ถูกปฏิเสธทุกครั้ง เพราะยังไม่ได้ตั้งรหัสลับนาฬิกาปลุก", lastAt, stats, fix: CRON_SECRET_FIX };
  }
  if (!o.run) return { status: "unknown", headline: "ยังไม่มีบันทึกรอบการทำงาน (เริ่มจดหลังตั้งรหัสลับแล้ว)", lastAt, stats };
  if (!o.run.ok) {
    return { status: "error", headline: `รอบล่าสุดล้ม: ${o.run.error || "ไม่ทราบสาเหตุ"}`, lastAt, stats, fix: "เปิดดูรายละเอียดรอบที่ล้ม แล้วแจ้งทีมพัฒนาให้ตรวจ" };
  }
  const h = hoursSince(o.run.at, now);
  const limit = (w.everyHours ?? 24) * 2;
  if (h != null && h > limit) {
    return { status: "warn", headline: `เงียบไป ${Math.round(h)} ชม. (ปกติทำทุก ${w.everyHours ?? 24} ชม.)`, lastAt, stats, fix: "ตรวจว่าตัวตั้งเวลาใน Vercel ยังเปิดอยู่" };
  }
  if (o.run.warn) {
    return { status: "warn", headline: o.run.summary || "ทำงานจบแต่ยังขาดการตั้งค่า", lastAt, stats, fix: "เปิดหน้าที่เกี่ยวข้องแล้วตั้งค่าที่ขาด" };
  }
  return { status: "ok", headline: o.run.summary || "รอบล่าสุดสำเร็จ", lastAt, stats };
}

/** สถานะของปุ่ม AI ที่คนกดใช้ — ไม่มีใครใช้ ≠ เสีย (แค่ว่าง) */
export function aiUsageLive(o: { n7: number; n30: number; lastAt: string | null; stats?: WorkerStat[] }, now = Date.now()): WorkerLive {
  const stats = [{ label: "ใช้ใน 7 วัน", value: `${o.n7} ครั้ง` }, { label: "ใช้ใน 30 วัน", value: `${o.n30} ครั้ง` }, ...(o.stats ?? [])];
  if (o.n7 > 0) return { status: "ok", headline: `ใช้ไป ${o.n7} ครั้งใน 7 วันที่ผ่านมา`, lastAt: o.lastAt, stats };
  if (o.n30 > 0) {
    const d = Math.floor((hoursSince(o.lastAt, now) ?? 0) / 24);
    return { status: "idle", headline: `ใช้ล่าสุด ${d} วันก่อน`, lastAt: o.lastAt, stats };
  }
  return { status: "idle", headline: "ยังไม่มีใครใช้ใน 30 วันที่ผ่านมา", lastAt: o.lastAt, stats };
}

export type StatusCounts = Record<WorkerStatus, number>;
export function countStatuses(live: Record<string, WorkerLive> | null | undefined): StatusCounts {
  const c: StatusCounts = { ok: 0, idle: 0, warn: 0, error: 0, unknown: 0 };
  for (const w of OFFICE_WORKERS) c[live?.[w.id]?.status ?? "unknown"]++;
  return c;
}

/**
 * เรื่องที่ต้องให้คนช่วย (ติดปัญหา/ต้องดู) เรียงตามความหนัก — 1 แถว = 1 เรื่องที่ต้องทำ
 * งานตั้งเวลาที่ติดแค่ "ยังไม่ตั้ง CRON_SECRET" รวมไว้ที่ผู้ปลุกงานตามเวลาแถวเดียว (แก้ครั้งเดียวหายทั้งหมด)
 */
export function workersNeedingHelp(live: Record<string, WorkerLive> | null | undefined): OfficeWorker[] {
  if (!live) return [];
  return OFFICE_WORKERS
    .filter((w) => {
      const x = live[w.id];
      if (!x || (x.status !== "error" && x.status !== "warn")) return false;
      return !(w.cron && x.fix === CRON_SECRET_FIX && live.scheduler?.status === "error");
    })
    .sort((a, b) => STATUS_RANK[live[a.id].status] - STATUS_RANK[live[b.id].status]);
}
