/**
 * 📋 รายการ "สั่งอะไรได้บ้าง" (หน้า /account/assistant แท็บ สั่งอะไรได้ · pure)
 *   รวม 2 สมองไว้ในรายการเดียว แยกตามเรื่อง:
 *   - Claude (แอป/เสียง/Claude Code/Codex) = เครื่องมือประตู /api/mcp → CLAUDE_TOOL_INFO (ทุกเครื่องมือต้องมีคำอธิบายที่นี่ — เทสต์ assistant-memory.test เช็ก)
 *   - ไมค์ใน ERP + LINE = คำสั่ง lib/voice-assistant (VOICE_COMMAND_INFO + ค่าตั้งเปิด/ปิดจาก /admin/voice-assistant)
 *   เพิ่มเครื่องมือ/คำสั่งใหม่ → เพิ่มคำอธิบายที่นี่ แล้วรายการบนหน้าจะขึ้นเอง (ไม่ต้องแก้หน้า)
 */
import { VOICE_COMMAND_INFO, VOICE_COMMANDS, VOICE_LINE_UNSUPPORTED, voiceLineCommandOn, type VoiceCommandKey, type VoiceSettings } from "@/lib/voice-assistant";

export type CapChannel = "claude" | "mic" | "line";
export type CapTopic = "task" | "product" | "new_product" | "find" | "platform" | "design" | "briefing" | "memory" | "undo";
export const CAP_TOPICS: { key: CapTopic; label: string; icon: string }[] = [
  { key: "task", label: "งาน", icon: "i:list-check" },
  { key: "product", label: "ข้อมูลสินค้า", icon: "i:package" },
  { key: "new_product", label: "สินค้าใหม่", icon: "i:plus" },
  { key: "find", label: "ค้นหา / เปิดหน้า", icon: "i:search" },
  { key: "platform", label: "ลงสินค้าบนร้าน", icon: "i:building-store" },
  { key: "design", label: "ออกแบบ / คอนเทนต์", icon: "i:palette" },
  { key: "briefing", label: "สรุป / ส่งต่อ", icon: "i:bell" },
  { key: "memory", label: "ความจำ", icon: "i:bulb" },
  { key: "undo", label: "ย้อน", icon: "i:arrow-back-up" },
];
export const CAP_CHANNEL_LABEL: Record<CapChannel, string> = { claude: "Claude", mic: "ไมค์ ERP", line: "LINE" };

type ToolInfo = { topic: CapTopic; label: string; example: string; perm?: string; hidden?: boolean };
/** คำอธิบายภาษาคนของเครื่องมือ Claude ทุกตัว (hidden = ตัวช่วยเบื้องหลัง ไม่ต้องโชว์) */
export const CLAUDE_TOOL_INFO: Record<string, ToolInfo> = {
  whoami: { topic: "briefing", label: "รู้ว่าคุณเป็นใคร ใช้ภาษาอะไร", example: "", hidden: true },
  find_products: { topic: "product", label: "หาสินค้า (พูดรหัสได้ · รหัส SKU ลูกก็เจอ)", example: "หา ทีทีเอ็มศูนย์ศูนย์สี่", perm: "products.view" },
  get_product: { topic: "product", label: "ดูข้อมูลสินค้า", example: "ดูข้อมูล TTM004", perm: "products.view" },
  get_product_images: { topic: "product", label: "ดูรูปสินค้า", example: "ขอดูรูป TTM004", perm: "products.view" },
  save_product_text: { topic: "product", label: "เขียนชื่อ/จุดเด่น/รายละเอียดสินค้า ไทย+อังกฤษ (ทวนก่อนบันทึก)", example: "ทำรายละเอียด KCPB018", perm: "products.edit" },
  list_my_drafts: { topic: "product", label: "ดูร่างที่ส่งให้หัวหน้าตรวจ", example: "ร่างของฉันถึงไหนแล้ว", perm: "products.view" },
  start_job: { topic: "product", label: "ทำงานตามที่ตั้งไว้ (เช่น ทำรายละเอียด · แปลอังกฤษ)", example: "ทำรายละเอียด LY22", perm: "products.view" },
  list_tasks: { topic: "task", label: "ดูงานค้าง เรียงใกล้เสร็จก่อน", example: "งานของฉันมีอะไรบ้าง", perm: "tasks.view" },
  get_task_readiness: { topic: "task", label: "เช็กว่างานขาดข้อมูลอะไร แล้วช่วยเติม", example: "เช็กความพร้อมงาน CT-202611-0008", perm: "tasks.view" },
  get_field_options: { topic: "task", label: "ดูตัวเลือกที่กรอกได้", example: "", hidden: true },
  save_product_fields: { topic: "task", label: "เติมข้อมูลสินค้าที่งานขาด (ทวนก่อนบันทึก)", example: "เติมวัสดุให้ครบ", perm: "products.edit" },
  create_task: { topic: "task", label: "สร้างงานใหม่จาก Template", example: "สร้างงานถ่ายรูป JEAN10 ใช้ Template ถ่ายสินค้า", perm: "tasks.view" },
  update_task: { topic: "task", label: "แก้งาน: ชื่อ · รายละเอียด · วันส่ง · ผูก/เอาสินค้าออก", example: "ผูก TTM004 เข้างาน CT-202611-0008", perm: "tasks.view" },
  change_task_status: { topic: "task", label: "ย้ายสถานะงาน (จบงาน · ผ่าน · ตีกลับ) ตามสิทธิ์", example: "งาน CT-202611-0008 จบงาน", perm: "tasks.view" },
  undo_create_task: { topic: "undo", label: "ลบงานที่เพิ่งสร้าง", example: "", hidden: true },
  create_product_draft: { topic: "new_product", label: "เพิ่ม Parent SKU + SKU สี (มีสิทธิ์ = สร้างเลยหลังยืนยัน · ไม่มี = ส่งร่างให้หัวหน้า)", example: "เพิ่มสินค้าใหม่ BC12 สีดำ สีขาว", perm: "products.view" },
  list_design_sheets: { topic: "design", label: "ดูใบงานออกแบบ", example: "ใบออกแบบที่ค้างมีอะไรบ้าง" },
  get_design_sheet: { topic: "design", label: "เปิดใบงานออกแบบ + รูป", example: "เปิด DS-2026-0012" },
  list_content_calendar: { topic: "design", label: "ดูปฏิทินคอนเทนต์", example: "สัปดาห์นี้ลงโพสต์อะไรบ้าง" },
  list_trends: { topic: "design", label: "ดูเทรนด์", example: "เทรนด์ที่ยังใช้ได้มีอะไรบ้าง" },
  get_trend: { topic: "design", label: "เปิดเทรนด์ + รูปอ้างอิง", example: "เปิดเทรนด์ Y2K" },
  list_content_plan: { topic: "design", label: "ดูงานประจำเดือน (วางแผน)", example: "เดือนนี้มีแบนเนอร์อะไรต้องทำ" },
  create_plan_task: { topic: "design", label: "สร้างงานจากรอบวางแผน", example: "สร้างงานแบนเนอร์เงินเดือนออกรอบ 25 นี้" },
  list_plan_items: { topic: "design", label: "ดูแผนโปรโมท (หน้าวางแผน) + ความคืบหน้า / เลยกำหนด", example: "เดือนนี้มีแผนอะไรบ้าง แผนไหนเลยกำหนด" },
  models_without_plan: { topic: "design", label: "รุ่นที่ยังไม่มีแผนโปรโมท + ยอดขาย 30 วัน + สต็อก", example: "รุ่นไหนยังไม่มีแผนโปรโมทเดือนหน้า" },
  model_sales_stock: { topic: "design", label: "ยอดขาย/สต็อกรายรุ่น (ไม่มีต้นทุน)", example: "Ma tote ขายได้เท่าไร ของเหลือกี่วัน" },
  create_plan_item: { topic: "design", label: "สร้างแผนโปรโมท + โพสต์ร่าง + งานทีม (ยืนยันครั้งเดียว · ย้อนได้ 24 ชม.)", example: "เดือนหน้าดันกระเป๋ารุ่น Ma tote ลง FB IG TikTok สัปดาห์ละ 2 โพสต์", perm: "tasks.create" },
  update_plan_item: { topic: "design", label: "แก้แผนโปรโมท / เพิ่มโพสต์-งานเข้าแผน (ย้อนได้)", example: "เลื่อนแผน Ma tote ไปเริ่ม 5 ม.ค. แล้วเพิ่มงานถ่ายรูปให้มิ้นท์", perm: "tasks.edit" },
  delete_plan_item: { topic: "design", label: "ลบแผนโปรโมท (กู้คืนได้)", example: "ลบแผนเคลียร์สต็อกกระเป๋าผ้า", perm: "tasks.delete" },
  prepare_social_post: { topic: "design", label: "สั่งโพสต์ Facebook/Instagram (ส่งลิงก์หน้ายืนยัน · คนกดโพสต์เอง)", example: "โพสต์ Ma tote ลงเฟซกับไอจี พรุ่งนี้สองทุ่ม", perm: "tasks.edit" },
  create_content_post: { topic: "design", label: "สร้างโพสต์ในปฏิทินคอนเทนต์ (ทั่วไป / จากอัลบั้ม) — ดูก่อน ยืนยันแล้วสร้าง ย้อนได้ 24 ชม.", example: "สร้างโพสต์ Ma tote จากอัลบั้มถ่ายธันวา ลงไอจี", perm: "tasks.create" },
  social_posts_today: { topic: "design", label: "วันนี้โพสต์อะไรไปแล้ว", example: "วันนี้ลงอะไรไปแล้วบ้าง" },
  check_post_readiness: { topic: "design", label: "เช็คความพร้อมก่อนโพสต์ (ขาดอะไร + ข้อความที่จะโพสต์จริง)", example: "โพสต์ Ma tote พร้อมลงไอจีหรือยัง" },
  publish_social_post: { topic: "design", label: "โพสต์ Facebook/Instagram จริง (ดูตัวอย่างก่อน · พิมพ์ “ยืนยันโพสต์” · พนักงาน = ส่งขออนุมัติ)", example: "โพสต์ Ma tote ลงเฟซเลย", perm: "tasks.edit" },
  publish_story: { topic: "design", label: "ลง Story Facebook/Instagram (ข้อความ + ลิงก์สั้นบนภาพ · หลายรูป · ตั้งเวลา · โหมดกดเองในแอป)", example: "ลง Story Ma tote พร้อมลิงก์ Shopee พรุ่งนี้ 2 ทุ่ม", perm: "tasks.edit" },
  brand_hashtags: { topic: "design", label: "ดูแฮชแท็กที่แบรนด์ใช้บ่อย", example: "แฮชแท็ก JEAN10 ที่ใช้บ่อย" },
  cancel_social_post: { topic: "undo", label: "ยกเลิกคิวโพสต์ที่ยังไม่ถึงเวลา", example: "ยกเลิกคิวโพสต์ Ma tote", perm: "tasks.edit" },
  list_content_albums: { topic: "design", label: "ดูอัลบั้มคอนเทนต์", example: "อัลบั้มคอนเทนต์ JEAN10" },
  get_content_album_images: { topic: "design", label: "ดูรูปในอัลบั้ม", example: "ขอรูปในอัลบั้มนี้" },
  daily_briefing: { topic: "briefing", label: "สรุปงานวันนี้", example: "สรุปงานวันนี้" },
  search_erp: { topic: "find", label: "ค้นทุกอย่างในระบบ", example: "หาใบสั่งซื้อร้านเจริญผล" },
  search_files: { topic: "find", label: "ค้นคลังไฟล์กลางทุกแหล่ง (รูปสินค้า · Artwork · Contents · งานพิมพ์ · SAMPLE)", example: "หาไฟล์ PIX33 ทั้งหมด", perm: "assets.view" },
  open_dashboard: { topic: "briefing", label: "เปิดหน้าสถานะแผนกบนจอ (ออกแบบ · ผลิต · ขาย …)", example: "เช็คงานแผนกออกแบบให้หน่อย" },
  system_map_view: { topic: "design", label: "ดูผังวางแผนระบบของแผนก (มีแล้ว / ยังไม่มี / กำลังทำ) + เปิดผังบนจอ", example: "แผนก QC ต้องมีอะไรบ้าง เปิดผังให้ดูหน่อย", perm: "tasks.view" },
  find_erp_pages: { topic: "find", label: "เช็กว่าระบบมีหน้านี้แล้วหรือยัง (ค้นจากเมนูจริง)", example: "ระบบมีหน้าดูของเสียแล้วหรือยัง", perm: "tasks.view" },
  system_map_edit: { topic: "design", label: "วาด/แก้ผังวางแผนระบบ — จอเปลี่ยนสดตอนคุย (ย้อนได้)", example: "เพิ่มกล่อง อัตราของเสียแยกตามช่าง ใต้แดชบอร์ด QC", perm: "tasks.edit" },
  system_map_make_task: { topic: "design", label: "กล่องที่ยังไม่มีในผัง → งานในแผนงานทีม (ยืนยันก่อน)", example: "กล่องของเสียตามช่าง ทำเป็นงานให้แพท ภายในศุกร์", perm: "tasks.create" },
  system_map_alert: { topic: "design", label: "แจ้งเตือนบนเส้นในผังวางแผนระบบ — เพิ่ม · แก้ · เปิด/ปิด · ลบ (กฎชุดเดียวกับหน้า Workflow · ย้อนได้)", example: "โพสต์ลงร้านแล้วแจ้ง Discord ทีมคอนเทนต์" },
  stuff_find: { topic: "find", label: "หาของส่วนตัว (ของของฉัน) — อยู่กล่องไหน · กล่องนี้มีอะไร · เปิดบนจอ ERP", example: "สายไฟ PC อยู่กล่องไหน", perm: "stuff.use" },
  stuff_history: { topic: "find", label: "ประวัติของส่วนตัว 1 ชิ้น — ใครเพิ่ม/ย้าย/แก้ เมื่อไร", example: "สายไฟ PC เคยอยู่ไหนบ้าง", perm: "stuff.use" },
  stuff_item: { topic: "find", label: "จดของส่วนตัว: เพิ่ม · แก้ · ย้ายกล่อง · เปลี่ยนสถานะ · ลบ/กู้คืน (ย้อนได้)", example: "เจอสายไฟ PC เก็บกล่อง A", perm: "stuff.use" },
  stuff_box: { topic: "find", label: "กล่อง/ชั้นเก็บของส่วนตัว: สร้าง · เปลี่ยนชื่อ · ลบ/กู้คืน (ย้อนได้)", example: "สร้างกล่อง C", perm: "stuff.use" },
  stuff_status: { topic: "find", label: "สถานะของส่วนตัวที่ตั้งเอง: สร้าง · เปลี่ยนชื่อ/สี · ลบ/กู้คืน (ย้อนได้)", example: "เพิ่มสถานะ รอซ่อม", perm: "stuff.use" },
  department_summary: { topic: "briefing", label: "สรุปสถานะแผนกในแชต (เลยกำหนดก่อน)", example: "แผนกออกแบบมีงานเลยกำหนดกี่ใบ" },
  list_page_items: { topic: "briefing", label: "ดูรายการงานของหน้าเดียว (ใบสั่งผลิต · บอร์ดจ่ายงาน · โกดัง QC · วัตถุดิบ …) กรองตามคน/สถานะ/เลยกำหนด", example: "โต๊ะโด่งถืองานอะไรอยู่บ้าง" },
  list_material_shortages: { topic: "briefing", label: "วัตถุดิบที่ขาดสำหรับใบสั่งผลิต (เรียงตามจำนวนใบที่รอ + สั่งซื้อไปแล้วหรือยัง)", example: "ตอนนี้ขาดวัตถุดิบอะไรบ้าง" },
  add_note: { topic: "task", label: "จดโน้ตในงาน/ใบออกแบบ", example: "จดในงาน CT-202611-0008 ว่ารอรูปจากโรงงาน", perm: "tasks.view" },
  add_subtask: { topic: "task", label: "เพิ่มงานย่อย", example: "เพิ่มงานย่อยถ่ายรูปสี Pink ให้มิ้นท์", perm: "tasks.view" },
  undo_last: { topic: "undo", label: "ย้อนสิ่งที่เพิ่งทำ (ภายใน 3 ชม.)", example: "ย้อนเมื่อกี้" },
  send_to_me: { topic: "briefing", label: "ส่งลิงก์/รูป/สรุปเข้า LINE", example: "ส่งเข้าไลน์ให้หน่อย" },
  listing_status: { topic: "platform", label: "ดูว่าสินค้าลงร้านไหนแล้ว ขาดอะไร", example: "TTM004 ลงร้านไหนแล้ว ขาดอะไร", perm: "products.platforms.view" },
  prepare_listing: { topic: "platform", label: "เตรียมร่างลงร้าน (เขียนชื่อเฉพาะร้าน · บวกราคา % · ทีละหลายตัว) — ยังไม่ส่งขึ้นร้าน", example: "เตรียมลง Shopee ทุกตัวของ IG ที่ยังไม่ลง บวก 10%", perm: "products.platforms.edit" },
  update_listed_product: { topic: "platform", label: "แก้สินค้าที่ขึ้นร้านแล้ว: เทียบกับ ERP แล้วส่งชื่อ/รายละเอียด/รูป/ราคาใหม่ขึ้นร้าน (ย้อนได้ 1 ชม.)", example: "ชื่อ LINE ของ KCPB018 ให้ตรง ERP", perm: "products.platforms.publish" },
  publish_listing: { topic: "platform", label: "ส่งขึ้นร้านหลังดูร่าง (ปิดขาย / เปิดขายต้องพูด \"ยืนยันเปิดขาย\" · เปิดขายใช้ยอดพร้อมขายจากสต๊อกรวม · ส่งลิงก์จัดการในระบบ + หลังร้านกลับมา)", example: "ลง TTM004 ใน Shopee เปิดขายเลย", perm: "products.platforms.publish" },
  add_skus: { topic: "product", label: "เพิ่ม SKU ลูก (สี/แบบใหม่) พร้อมราคา", example: "เพิ่มสีชมพูใน TTM004 ราคา 299", perm: "products.create" },
  rename_sku_code: { topic: "product", label: "แก้รหัส SKU (เฉพาะตัวที่ยังไม่ถูกใช้)", example: "เปลี่ยนรหัส TTM004-03 เป็น TTM004-PK", perm: "products.edit" },
  check_shop_prices: { topic: "platform", label: "เทียบราคาบนร้านกับ ERP", example: "ราคา KCPB014 บนร้านตรงไหม", perm: "products.view" },
  describe_fields: { topic: "product", label: "ดูทุกช่องของหน้าสินค้า + ช่องไหนกรอกได้/ว่าง", example: "MGN387 ยังว่างช่องไหนบ้าง", perm: "products.view" },
  listing_draft_fields: { topic: "platform", label: "ดูช่องที่ร้านยังขอ (หมวดร้าน · ช่องเฉพาะหมวด · น้ำหนัก) + คุณลักษณะ TikTok ที่แนะนำพร้อมบอกที่มา", example: "ช่วยเติมคุณลักษณะ TikTok ของ PK40", perm: "products.platforms.view" },
  edit_listing_draft: { topic: "platform", label: "กรอกช่องที่ร้านขอลงร่าง (หมวด LINE · Material · น้ำหนักพัสดุ)", example: "ตั้งหมวด LINE ของ KR62 เป็นพวงกุญแจ", perm: "products.platforms.edit" },
  manage_product_images: { topic: "product", label: "จัดรูปสินค้า: เรียง · ตั้งปก · ผูกรูปกับ SKU · เอาออก · เพิ่มจากอัลบั้ม/ใบออกแบบ/ลิงก์", example: "ตั้งรูปที่ 3 เป็นปกของ KR62", perm: "products.edit" },
  find_partners: { topic: "find", label: "หาลูกค้า / ซัพพลายเออร์", example: "หาลูกค้าร้านเจริญผล", perm: "customers.view" },
  save_partner: { topic: "find", label: "เพิ่ม/แก้ลูกค้า-ซัพพลายเออร์ (เบอร์ ที่อยู่ เลขภาษี เครดิต) · เก็บเข้าคลัง", example: "แก้เบอร์ร้านเจริญผลเป็น 0812345678", perm: "customers.edit" },
  update_content_post: { topic: "design", label: "แก้โพสต์ในปฏิทินคอนเทนต์ (วันลง สถานะ ผูกสินค้า)", example: "เลื่อนโพสต์นี้ไปวันศุกร์", perm: "tasks.edit" },
  bom_draft: { topic: "product", label: "ร่างแก้สูตรการผลิต (BOM): ดูสูตร · ค้นวัตถุดิบในคลัง · ส่งคำขอแก้สูตรเข้าคิวรออนุมัติ (ไม่แตะสูตรจริง)", example: "สูตร CTL110-02 เปลี่ยนซิปเป็น 30 ซม.", perm: "products.view" },
  listed_stock: { topic: "platform", label: "ดู/ตั้งสต๊อกบนร้าน (Shopee/TikTok/Lazada · LINE ดูอย่างเดียว) + ยอดกันไว้ต่อร้าน — ส่งได้เฉพาะแบรนด์ที่ปิดซิงก์ BigSeller/Zort แล้ว", example: "สต๊อก KCPB018 บนร้านเท่าไหร่", perm: "products.platforms.view" },
  update_content_album: { topic: "design", label: "แก้อัลบั้มคอนเทนต์ (ชื่อ วันที่ต้องลง สินค้าที่ติด แคปชั่นร่าง)", example: "ตั้งวันลงอัลบั้มนี้เป็น 10 ธ.ค.", perm: "assets.upload" },
  link_design_sheet_album: { topic: "design", label: "เชื่อม/เลิกเชื่อมอัลบั้ม SAMPLE หรือ Contents กับใบงานออกแบบ (ผ่านสินค้า)", example: "เชื่อมอัลบั้ม Product 027 กับ DS-2026-0012", perm: "assets.edit" },
  list_content_missing_captions: { topic: "design", label: "ดูอัลบั้ม/โพสต์ที่ยังไม่มีแคปชั่น (แยกช่องทาง + สินค้า ราคา สี + กฎการเขียน)", example: "อัลบั้มไหนยังไม่มีแคปชั่นบ้าง", perm: "assets.view" },
  save_content_caption: { topic: "design", label: "บันทึกแคปชั่นลงอัลบั้ม/โพสต์ (ทีละรายการ หรือทั้งหมดที่ยังไม่มี)", example: "สร้างแคปชั่นให้ทุกรายการที่ยังไม่มี caption", perm: "assets.upload" },
  create_content_album: { topic: "design", label: "สร้างอัลบั้ม Contents (ชื่อ ParentSKU-N อัตโนมัติ)", example: "สร้างอัลบั้มรูป MGN406", perm: "assets.upload" },
  update_design_sheet: { topic: "design", label: "แก้ใบงานออกแบบ (สถานะ วันส่ง/วันนัด โน้ต รออะไรอยู่) — ตัวเลขต้นทุนแก้ในหน้าเว็บ", example: "เลื่อนวันส่ง DS-2026-0104 เป็น 20 ธ.ค.", perm: "products.edit" },
  save_quotation_draft: { topic: "find", label: "สร้าง/แก้ใบเสนอราคา \"ร่าง\" (ลูกค้า + รหัส SKU + จำนวน · ราคาตั้งต้นจากราคาขาย) — คนส่งลูกค้าเองใน ERP", example: "ทำใบเสนอราคาให้ร้านเจริญผล KR62-01 50 ชิ้น", perm: "qt.create" },
  save_po_draft: { topic: "find", label: "สร้าง/แก้ใบสั่งซื้อ \"ร่าง\" (ร้าน + รหัส SKU + จำนวน + ราคา) — คนกด \"สั่งกับร้านแล้ว\" เองใน ERP", example: "เปิด PO ร่างกับร้าน KAYAN ซิป 100 เส้น เส้นละ 3 หยวน", perm: "products.edit" },
  remember: { topic: "memory", label: "จำเรื่องที่บอก (ทวนก่อนจำ)", example: "จำไว้ว่า Eva ดูแลแบรนด์ JEAN10" },
  forget: { topic: "memory", label: "ลืมเรื่องที่เคยให้จำ (ซ่อนทันที ลบจริงใน 24 ชม.)", example: "ลืมเรื่องสีชมพู" },
  recall_memories: { topic: "memory", label: "เปิดดูความจำตามหมวด/แบรนด์", example: "กฎการโพสต์ของ JEAN10 มีอะไรบ้าง" },
};

/** หมวดของคำสั่งไมค์/LINE */
const VOICE_TOPIC: Record<VoiceCommandKey, CapTopic> = {
  open_record: "find", search_here: "find", create_new: "find", my_tasks: "task",
  list_all_shops: "platform", shop_status: "platform", copy_to_shop: "platform", cross_check: "platform",
  open_page: "find", add_sku: "new_product", product_detail: "product", remember: "memory",
  post_social: "design", posted_today: "design",
};
/** สิทธิ์ของคำสั่งไมค์ (กฎเดียวกับ buildVoiceSystemPrompt) */
const VOICE_PERM: Partial<Record<VoiceCommandKey, string>> = {
  add_sku: "products.create", my_tasks: "tasks.view", product_detail: "products.edit", post_social: "tasks.edit", posted_today: "tasks.view",
  list_all_shops: "products.platforms.view", shop_status: "products.platforms.view", copy_to_shop: "products.platforms.view", cross_check: "products.platforms.view",
};

export type CapItem = {
  key: string; topic: CapTopic; label: string; examples: string[];
  /** ช่องทางที่สั่งได้ · off = ช่องทางนั้นมีคำสั่งนี้ แต่ใช้ไม่ได้ (ผู้ดูแลปิด / ไม่มีสิทธิ์ / ยังไม่เปิดให้บัญชีนี้) */
  channels: { ch: CapChannel; on: boolean; why?: string }[];
};

/**
 * รวมรายการสำหรับคนหนึ่งคน
 * claudeTools = ชื่อเครื่องมือจริงของประตู (ALL_TOOLS) · claudeOn / micOn / lineOn = ช่องทางนั้นเปิดให้บัญชีนี้ไหม
 */
export function buildCapabilities(input: {
  claudeTools: readonly string[]; can: (perm: string) => boolean; voiceSettings: VoiceSettings;
  claudeOn: boolean; micOn: boolean; lineOn: boolean;
}): CapItem[] {
  const out: CapItem[] = [];
  for (const name of input.claudeTools) {
    const info = CLAUDE_TOOL_INFO[name];
    if (!info || info.hidden) continue;
    const permOk = !info.perm || input.can(info.perm);
    out.push({
      key: `claude:${name}`, topic: info.topic, label: info.label, examples: info.example ? [info.example] : [],
      channels: [{ ch: "claude", on: input.claudeOn && permOk, why: !input.claudeOn ? "ยังไม่ได้เปิด Claude ให้บัญชีนี้" : !permOk ? "ไม่มีสิทธิ์" : undefined }],
    });
  }
  for (const k of VOICE_COMMANDS) {
    const info = VOICE_COMMAND_INFO[k];
    const set = input.voiceSettings.commands[k];
    const perm = VOICE_PERM[k];
    const permOk = !perm || input.can(perm);
    const enabled = set.enabled;
    const why = (chOn: boolean, chLabel: string) => (!enabled ? "ผู้ดูแลปิดคำสั่งนี้" : !permOk ? "ไม่มีสิทธิ์" : !chOn ? `ยังไม่ได้เปิด${chLabel}ให้บัญชีนี้` : undefined);
    const channels: CapItem["channels"] = [{ ch: "mic", on: enabled && permOk && input.micOn, why: why(input.micOn, "ไมค์") }];
    if (!VOICE_LINE_UNSUPPORTED.includes(k)) {
      const lineCmdOn = voiceLineCommandOn(input.voiceSettings, k);
      channels.push({ ch: "line", on: lineCmdOn && permOk && input.lineOn, why: !lineCmdOn ? "ปิดใน LINE" : why(input.lineOn, " LINE ") });
    }
    out.push({ key: `voice:${k}`, topic: VOICE_TOPIC[k], label: info.label + (info.desc ? ` — ${info.desc.split(" · ")[0]}` : ""), examples: set.examples.slice(0, 2), channels });
  }
  const order = new Map(CAP_TOPICS.map((t, i) => [t.key, i]));
  return out.sort((a, b) => (order.get(a.topic) ?? 99) - (order.get(b.topic) ?? 99));
}
