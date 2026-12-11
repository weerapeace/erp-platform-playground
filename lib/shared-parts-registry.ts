/**
 * ทะเบียนของกลาง (Shared parts registry) — "มีของกลางอะไรบ้าง ใช้ทำอะไร ใช้เมื่อไหร่ ห้ามใช้เมื่อไหร่ ตัวไหนซ้ำ ตัวไหนเลิกแล้ว"
 *
 * เจ้าของสั่ง 2026-11-06: หน้า /admin/plugins เดิมกรอกมือ 19 ตัว (ตาราง erp_plugins) ตกยุค ตัวเลขพิมพ์เอง สวิตช์ไม่มีผล
 *   → ย้ายมาเป็นทะเบียนในโค้ด + ตัวนับ "ใครใช้บ้าง" จากโค้ดจริงทุกครั้งที่ build (scripts/shared-parts-scan.mjs → lib/shared-parts-usage.json)
 *
 * ไฟล์นี้เก็บแค่ "ของที่คนต้องบอก" (ชื่อ · หมวด · ใช้ทำอะไร · ใช้/ห้ามใช้เมื่อไหร่ · กลุ่มงานเดียวกัน · ตัวเก่า)
 * ส่วน "ใช้กี่ที่ ที่ไหน" ห้ามจดมือ — สคริปต์นับให้ (เหมือน lib/workflow-registry + scripts/where-used.mjs)
 *
 * กติกา:
 *   - สร้างของกลางใหม่ → ค้นที่นี่ก่อนว่ามีตัวที่ทำงานเดียวกันไหม (ช่อง sameJob) · ถ้าไม่มีค่อยสร้าง แล้วลงทะเบียน
 *   - source.path = โฟลเดอร์/ไฟล์ (ไม่ต้องใส่นามสกุล) · source.names = นับเฉพาะชื่อที่ import (ใช้กับไฟล์ที่รวมหลายตัว เช่น components/pickers)
 *   - ⚠️ เขียน source เป็นบรรทัดเดียวแบบ  source: { path: "…", names: ["…"] }  — สคริปต์ build อ่านด้วย regex (ไม่ต้องพึ่ง Node รุ่นที่อ่าน .ts ได้)
 *   - ย้าย/ลบไฟล์ → แก้ทะเบียน (เทสต์ lib/__tests__/shared-parts-registry.test.ts เช็กว่า path มีจริง)
 * ⚠️ ไฟล์นี้ต้อง pure (ไม่ import อะไร) — ใช้ได้ทั้ง API และหน้าจอ
 * คู่มือ: docs/shared-parts-registry.md
 */

export type PartCategory = "layout" | "table" | "popup" | "input" | "pick" | "file" | "data" | "state" | "print" | "notify" | "system" | "feature";

export const PART_CATEGORIES: { key: PartCategory; label: string; icon: string }[] = [
  { key: "layout", label: "โครงหน้า / ส่วนประกอบทั่วไป", icon: "i:layout-dashboard" },
  { key: "table", label: "ตาราง / ปฏิทิน", icon: "i:table" },
  { key: "popup", label: "ป๊อปอัป", icon: "i:layout-sidebar-right" },
  { key: "input", label: "ช่องกรอก / ฟอร์ม", icon: "i:forms" },
  { key: "pick", label: "เลือกข้อมูล", icon: "i:search" },
  { key: "file", label: "รูปและไฟล์", icon: "i:photo" },
  { key: "data", label: "นำเข้า-ส่งออก", icon: "i:file-import" },
  { key: "state", label: "สถานะหน้าจอ", icon: "i:hourglass" },
  { key: "print", label: "พิมพ์", icon: "i:printer" },
  { key: "notify", label: "แจ้งเตือน", icon: "i:bell" },
  { key: "system", label: "ระบบ / สิทธิ์", icon: "i:settings" },
  { key: "feature", label: "ชิ้นงานธุรกิจ (ป๊อป/แผงใหญ่ที่หลายหน้าเปิดใช้)", icon: "i:briefcase" },
];

export type PartSource = {
  /** โฟลเดอร์หรือไฟล์ เช่น "components/data-table", "lib/audit" (ไม่ต้องใส่ .ts/.tsx) */
  path: string;
  /** นับเฉพาะ import ชื่อเหล่านี้ (ไฟล์ที่รวมหลายตัว) — ไม่ใส่ = นับทุกการ import */
  names?: string[];
};

export type SharedPart = {
  /** รหัสสั้น ไม่ซ้ำ */
  key: string;
  /** ชื่อภาษาคน */
  label: string;
  /** ชื่อในโค้ด (ให้ทีมค้นเจอ) */
  code: string;
  category: PartCategory;
  source: PartSource;
  /** ใช้ทำอะไร (ภาษาคน 1-2 ประโยค) */
  what: string;
  /** ใช้เมื่อไหร่ */
  when?: string;
  /** ห้ามใช้เมื่อไหร่ / ใช้ตัวไหนแทน */
  notWhen?: string;
  /** คู่มือใน docs/ (ชื่อไฟล์) */
  doc?: string;
  /** กลุ่มงานเดียวกัน — มีมากกว่า 1 ตัวในกลุ่ม = "ทำงานซ้ำกัน" */
  sameJob?: string;
  /** ตัวหลักของกลุ่ม (ตัวอื่นในกลุ่มควรย้ายมาใช้ตัวนี้) */
  primary?: boolean;
  /** ตัวเก่า ควรเลิกใช้ → ย้ายไปตัวนี้ (key) */
  replacedBy?: string;
  /** รหัสในทะเบียนเดิม (ตาราง erp_plugins) */
  legacyKey?: string;
  /** หมายเหตุสำคัญที่เจ้าของควรรู้ */
  note?: string;
};

/** ชื่อกลุ่มงานเดียวกัน (ภาษาคน) */
export const SAME_JOB_LABEL: Record<string, string> = {
  "split-width": "แบ่งกล่องซ้าย-ขวา / ปรับกว้างแผง",
  "line-items": "ตารางบรรทัดเอกสาร",
  "popup": "ป๊อปอัป",
  "select": "ช่องเลือกแบบพิมพ์ค้นหา",
  "file-field": "ช่องไฟล์ในฟอร์ม",
  "markup": "วาดรูปทรง / ข้อความบนรูป",
  "image-box": "ลากกรอบ / จุดบนรูป",
  "drawing-board": "กระดานวาด / แผนผัง",
  "icon-pick": "เลือกไอคอน",
};

/**
 * คำตัดสินของแต่ละกลุ่ม "คล้ายกัน" — เจ้าของงงว่า "ซ้ำ = รวมทุกอย่างไหม" (2026-11-07) → บอกชัดต่อกลุ่ม
 *   merge      = ทำงานเดียวกัน → ย้ายหน้าที่ใช้ตัวรองไปตัวหลัก (ต้องมี primary 1 ตัว) แล้วค่อยขออนุญาตลบตัวรอง
 *   check-data = หน้าตาคล้ายแต่เก็บ/อ่านข้อมูลคนละตาราง → ต้องตัดสินว่าข้อมูลจริงอยู่ไหนก่อน (ถามเจ้าของ)
 *   keep       = คล้ายแต่ตั้งใจใช้คนละงาน → ไม่รวม
 * ทุกกลุ่มใน SAME_JOB_LABEL ต้องมีคำตัดสิน (เทสต์เช็ก)
 */
export type JobVerdict = "merge" | "check-data" | "keep";

export const JOB_VERDICT_LABEL: Record<JobVerdict, { label: string; hint: string }> = {
  merge: { label: "ควรรวม", hint: "ทำงานเดียวกัน — ย้ายหน้าที่ใช้ตัวรองไปใช้ตัวหลัก พอตัวรองไม่มีใครใช้แล้วค่อยขออนุญาตลบ" },
  "check-data": { label: "ต้องเช็กข้อมูลก่อน", hint: "หน้าตาคล้ายกันแต่เก็บข้อมูลคนละตาราง — ต้องตัดสินใจก่อนว่าข้อมูลจริงอยู่ที่ไหน แล้วค่อยรวม" },
  keep: { label: "ใช้คนละงาน เก็บทั้งคู่", hint: "คล้ายกันแต่ตั้งใจใช้คนละสถานการณ์ — ไม่ต้องรวม ดูว่าตัวไหนใช้เมื่อไหร่ในรายละเอียด" },
};

export const SAME_JOB_VERDICT: Record<string, { verdict: JobVerdict; why: string }> = {
  "icon-pick": { verdict: "merge", why: "2026-11-23 รวมแล้ว: ช่องไอคอนทุกที่ใช้ IconField · IconPicker ชื่อเดิมเป็นแค่ทางผ่านไป IconField · ป๊อปใหญ่ IconPickerModal เป็นส่วน \"ดูทั้งหมด\" ของ IconField (ใช้ตรงที่ /admin/icons)" },
  "select": { verdict: "keep", why: "ดูโค้ดแล้ว (2026-11-07) ไม่ใช่ตัวซ้ำ: แบบที่ 2 พิมพ์แล้วสั่งทำทันที + ปักดาวโปรด (ใช้ย้ายหมวดในหน้าจัดเว็บร้าน) · ตัวหลักเป็นช่องเลือกที่เก็บค่าในฟอร์ม" },
  "popup": { verdict: "keep", why: "ดูโค้ดแล้ว (2026-11-07) ไม่ใช่ตัวซ้ำ: ป๊อปฝังหน้าอื่นต้องใช้พื้นที่เต็มไม่มีขอบ มีปุ่มเปิดเต็มจอ และกันเมาส์หลุดตอนลาก ซึ่งป๊อปอัปกลางยังไม่มี · ใช้ผ่าน EmbedModal เท่านั้น" },
  "file-field": { verdict: "merge", why: "ช่องหลายไฟล์ใช้จุดเดียว และยังไม่ทำตามกฎที่เก็บไฟล์ ควรให้ช่องไฟล์เดี่ยวรับหลายไฟล์ได้แทน" },
  "markup": { verdict: "merge", why: "ทั้งคู่วาดรูปทรง/ข้อความบนรูป ตัวกลางที่เลือกไว้คือกระดานวาดของใบงานออกแบบ · งานใหญ่ ต้องลองกับรูปสินค้าจริงก่อน" },
  "image-box": { verdict: "merge", why: "ทั้งคู่ลากกรอบบนรูปเป็น % ของรูป · ตัวหลักต้องเพิ่มทรงกรอบ (วงรี/หัวใจ) ก่อน กรอบบนรูปถึงย้ายมาได้" },
  "line-items": { verdict: "keep", why: "ตารางขายมีส่วนลด ภาษี สีของสินค้า เฉพาะเอกสารขาย · ถ้าจะเปลี่ยนหน้าตาตารางขายต้องถามเจ้าของก่อน" },
  "split-width": { verdict: "keep", why: "ดูโค้ดแล้ว (2026-12-03) ไม่ใช่ตัวซ้ำ: SplitPanes = กดกล่องไหนกล่องนั้นขยาย (ไม่มีเส้นให้ลาก) · SplitHandle = เส้นแบ่งลากปรับความกว้างแผงขวาเป็น px แล้วจำต่อคน" },
  "drawing-board": { verdict: "keep", why: "เจ้าของเลือกเอง (2026-11-08): กระดานวาดอิสระ (Excalidraw) ไว้วางรูป/การ์ด/วาดมือ · กระดาน flowchart (React Flow) ไว้ผังกล่องต่อเส้นที่เส้นติดกล่องเสมอ · เก็บตารางเดียวกันแต่รูปแบบข้อมูลคนละแบบ ย้ายข้ามกันไม่ได้" },
};

export const SHARED_PARTS: SharedPart[] = [
  // ───────── ตาราง ─────────
  {
    key: "data-table", label: "ตารางกลาง", code: "DataTable", category: "table",
    source: { path: "components/data-table" },
    what: "ตารางรายการครบชุด: ค้นหา กรอง เรียง มุมมองที่บันทึก จัดคอลัมน์ ติ๊กหลายแถว แก้หลายรายการ ส่งออก · ปุ่ม 📌 ตรึงคอลัมน์แรกไว้ซ้าย · ปุ่ม Σ รวม = แถวรวม/เฉลี่ยคอลัมน์ตัวเลขที่เห็นอยู่ (คอลัมน์ไม่มีสิทธิ์ไม่ถูกรวม · lib/table-totals) · ปุ่ม ↕ ความสูง + ลากแถบใต้ตาราง = ตั้งความสูงกรอบเอง (พอดีจอ/ตามจำนวนแถว/กำหนดแถว · จำต่อคนต่อตาราง · เก็บในมุมมอง · ผู้ดูแลตั้งค่าเริ่มต้นได้ · lib/table-height) · stickyMode=\"page\" = เลื่อนทั้งหน้า หัวคอลัมน์+แถบเครื่องมือติดใต้แถบเมนู แถวรวมติดล่างจอ ล็อกคอลัมน์แรกเองเมื่อตารางกว้างกว่าจอ (page-sticky.ts · ห้ามใช้ในลิ้นชัก/ป๊อป) · defaultTotals = เปิด Σ ไว้ก่อน · search + onSearchChange = หน้าคุมคำค้นเอง (ช่องค้นช่องเดียว · ซ่อนช่องของตาราง · ไม่ใส่ = เหมือนเดิม) · ค่าเริ่มต้นความหนาแน่น = แน่น (2026-12-10) · toolbarMore = ยุบปุ่มรอง (ตรึง/รวม/ตั้งค่าฟิลด์/ตาราง-การ์ด/แน่น/ความสูง/Export) ไว้หลังปุ่ม ⋯ เปิดใช้เฉพาะหน้า",
    when: "หน้ารายการหลักที่ต้องค้น กรอง ส่งออก หรือแก้หลายรายการพร้อมกัน",
    notWhen: "ตารางย่อยในป๊อปอัปหรือแท็บ ให้ใช้ตารางเล็ก (MiniTable) · หน้าข้อมูลหลักแบบตาราง+ลิ้นชัก ให้ใช้ MasterCRUD",
    legacyKey: "data_table",
    doc: "data-table-spec.md",
  },
  {
    key: "master-crud", label: "หน้าจัดการข้อมูลหลัก", code: "MasterCRUD", category: "table",
    source: { path: "components/master-crud" },
    what: "สร้างหน้า ตาราง + ลิ้นชักดู/แก้ ครบชุดจากการตั้งค่า (ฟิลด์ สิทธิ์ ประวัติ ไฟล์แนบ) ไม่ต้องเขียนหน้าเอง · ลิ้นชัก: ลูกศร ← → เปิดรายการก่อน/ถัดไป · ⧉ ทำสำเนา (รหัส/ช่องห้ามซ้ำเว้นว่าง · ปิดด้วย duplicate:false) · Ctrl+S บันทึก · ลบชั่วคราว = แจ้ง + ปุ่มย้อนกลับ 5 วินาที (toast.undo) · กู้ข้อมูลที่พิมพ์ค้าง (formDraft:false = ปิด)",
    when: "หน้าข้อมูลหลัก เช่น ลูกค้า คลัง หน่วย แผนก สินค้า",
    notWhen: "หน้าที่มีขั้นตอนเฉพาะมาก เช่น บอร์ดจ่ายงาน หน้าแดชบอร์ด",
    doc: "crud-complete.md",
  },
  {
    key: "mini-table", label: "ตารางเล็ก", code: "MiniTable", category: "table",
    source: { path: "components/mini-table" },
    what: "ตารางย่อยในป๊อปอัป แผงข้าง แท็บ มีค้นหา เรียง จัดกลุ่ม ติ๊กเลือก กางแถว ในตัว · activeRow = ไฮไลต์แถวที่เปิดลิ้นชักอยู่ · onVisibleRowsChange = ลำดับแถวที่เห็น (ทำลูกศรใบก่อน/ถัดไป) · ปุ่ม ⬇ Excel ในตัว (exportOpts · ตัดคอลัมน์ไม่มีสิทธิ์ exportPermission · บันทึกประวัติส่งออก) · stickyHeader = หัวค้างในกรอบ (คู่ maxHeightClass) + ล็อกคอลัมน์ซ้าย",
    when: "ตารางย่อยที่ไม่ต้องกรองละเอียดหรือส่งออก",
    notWhen: "หน้ารายการหลักที่ต้องมีมุมมอง/ส่งออก ให้ใช้ตารางกลาง (DataTable)",
    doc: "mini-table.md",
  },
  {
    key: "bom-where-used", label: "ใช้ที่ไหน (ย้อน BOM)", code: "BomWhereUsed", category: "feature",
    source: { path: "components/bom-where-used" },
    what: "วัตถุดิบชิ้นนี้อยู่ในสูตรของสินค้าไหน · แท็บ สูตรปัจจุบัน (จัดกลุ่มตามรุ่น · เวอร์ชัน) / ใบสั่งผลิตที่เปิดอยู่ / ประวัติ (สูตรที่ปิด + ใบที่ปิด) · หลายรหัสพร้อมกันได้ (skuCodes)",
    when: "แท็บ BOM ในหน้า SKU · แผงผ้า · ที่ไหนก็ได้ที่ต้องรู้ว่าวัตถุดิบถูกใช้ที่ไหนก่อนเปลี่ยน/เลิกใช้",
    notWhen: "ดูสูตรของสินค้าตัวนี้ (มันผลิตจากอะไร) — ใช้หน้า /master/bom หรือ /master/bom/view",
    doc: "bom-health.md",
  },
  {
    key: "bom-health", label: "ตรวจสุขภาพ BOM", code: "BomHealthBadge / lib/bom-health", category: "feature",
    source: { path: "components/bom-health-badge" },
    what: "หาจุดผิดในสูตรผลิต: จำนวน 0/ติดลบ · รหัสหาไม่เจอ · วัตถุดิบเลิกใช้ (ต้องแก้) · หน่วย/ขนาดไม่ตรง SKU · บรรทัดซ้ำ · สีในรุ่นยังไม่มีสูตร (ควรดู) · ยกเว้นพร้อมเหตุผลได้ · ป้ายต่อสูตร BomHealthBadge · หน้ารวม /master/bom/health · ป้ายในลิ้นชักรุ่น",
    when: "จุดที่ต้องบอกว่าสูตรนี้/รุ่นนี้มีปัญหาไหม (หัวสูตร · ลิ้นชักรุ่น · ก่อนเปิดใบสั่งผลิต)",
    notWhen: "ตรวจข้อมูลใบรวมทั้งรุ่นตอนพิมพ์ใบสั่งผลิต — ใช้ lib/family-checks (ตรวจชั้นใบสั่งผลิต) · ค่าไม่ตรง SKU รายบรรทัดในหน้าแก้สูตร — lib/bom-sku-drift",
    doc: "bom-health.md",
  },
  {
    key: "line-items-grid", label: "ตารางบรรทัดเอกสาร", code: "LineItemsGrid", category: "table",
    source: { path: "components/line-items-grid" },
    what: "ตารางรายการในเอกสาร (สินค้า จำนวน ราคา) แก้ในตารางได้ เพิ่ม/ลบบรรทัด",
    when: "บรรทัดรายการในเอกสาร เช่น BOM ใบสั่งผลิต",
    doc: "line-items-grid.md", sameJob: "line-items",
  },
  {
    key: "col-resize", label: "ลากขยายคอลัมน์ (ตารางที่เขียนเอง)", code: "useColWidths / ColGrip", category: "table",
    source: { path: "components/col-resize" },
    what: "ลากเส้นที่หัวคอลัมน์เพื่อปรับความกว้าง · ดับเบิลคลิก = พอดีเนื้อหา · คืนความกว้างเดิมได้ · จำต่อคน ตามไปทุกเครื่อง",
    when: "ตาราง/กริดที่เขียนเองและยังย้ายไปตารางกลางไม่ได้ (เช่น แถวบิลร้านที่กางแก้ในแถว · ตารางกล่องในใบส่งของ)",
    notWhen: "ตารางกลาง MiniTable / DataTable / LineItemsGrid มีลากขยายในตัวแล้ว — ห้ามใช้ซ้อน · ตารางใหม่ให้ใช้ตารางกลางก่อน",
    doc: "col-resize.md",
  },
  {
    key: "sales-line-items", label: "ตารางบรรทัดเอกสารขาย", code: "SalesLineItems", category: "table",
    source: { path: "components/sales-line-items" },
    what: "บรรทัดสินค้าในใบเสนอราคา ใบสั่งขาย ใบส่งของ (เลือก SKU หน่วย ราคา ส่วนลด)",
    when: "เอกสารฝั่งขาย",
    notWhen: "เอกสารที่ไม่ใช่ฝั่งขาย (BOM, PR, PO, ใบรับของ) ให้ใช้ตารางบรรทัดเอกสารกลาง (LineItemsGrid)",
    sameJob: "line-items",
  },
  {
    key: "pager", label: "แถบแบ่งหน้า", code: "Pager", category: "table",
    source: { path: "components/pager" },
    what: "บอกจำนวนทั้งหมด + ปุ่มหน้าก่อน/ถัดไป + เลือกจำนวนต่อหน้า · ไม่รู้จำนวนทั้งหมดก็ได้ (ส่ง count + hasMore)",
    when: "รายการยาวที่ต้องแบ่งหน้า (ตารางกลางมีให้ในตัวแล้ว) รวมถึงรายการในป๊อปค้นหา",
  },
  {
    key: "bulk-action-bar", label: "แถบคำสั่งหลายรายการ", code: "BulkActionBar", category: "table",
    source: { path: "components/bulk-action-bar" },
    what: "แถบลอยล่างจอเมื่อติ๊กหลายแถว: แก้หลายรายการ ส่งออก ลบ เปลี่ยนสถานะ",
    when: "ทุกตาราง/กริดที่ติ๊กเลือกหลายรายการได้ · ในป๊อปอัปใช้ placement=\"inline\" (ติดขอบล่างกล่องเลื่อนของป๊อป ไม่จมใต้ป๊อป/ไม่บังปุ่มท้ายป๊อป)",
    notWhen: "ห้ามทำแถบปุ่มหลายรายการเองในหน้า",
    doc: "bulk-action-bar.md",
  },
  {
    key: "select-mode", label: "โหมดเลือก + Shift เลือกเป็นช่วง", code: "useSelectMode · SelectModeBar", category: "table",
    source: { path: "components/select-mode" },
    what: "เลือกหลายรายการแบบกดง่าย — Shift+กด = เลือกทั้งช่วงตามลำดับที่เห็น (ตัวตั้งต้นไม่ได้ติ๊ก = เอาออกทั้งช่วง แบบ Gmail) · ติ๊กช่องแรก = เข้าโหมดเลือกเอง (ไม่มีปุ่ม \"เลือก\" — เจ้าของ 2026-11-23) กดตรงไหนของแถว/การ์ดก็ติ๊ก แทนการเปิดรายละเอียด · ล้างหมด = ออก · มือถือกดค้าง ~0.45 วิ = ติ๊กตัวนั้น · Ctrl+A = เลือกทั้งหมดที่เห็น · ข้อมูลหลายหน้า: SelectModeBar รับ filteredTotal+onAllFiltered → ปุ่ม \"เลือกหน้านี้\" + \"เลือกทั้งหมด N ที่ตรงตัวกรอง\" + บรรทัด note (DataTable ใช้แล้ว · เลือกเกิน 500 แล้วสั่งงาน = ยืนยันก่อน) · กฎ pure lib/range-select (มีเทสต์)",
    when: "มีให้ในตัวแล้วในตารางกลาง MiniTable (selectable) และ DataTable (ช่องติ๊ก) — ทุกหน้าได้เอง · รายการ/กริดที่เขียนเองและติ๊กได้ ให้เรียก useSelectMode แทนการเขียน shift/โหมดเลือกเอง",
    notWhen: "ห้ามเขียน shift-click / โหมดเลือก / กดค้างเลือกเองในหน้า · เรียงลำดับด้วยการลากใช้ SortableList (มีเลือกหลายตัวของมันเอง)",
    doc: "select-mode.md",
  },
  {
    key: "sort-th", label: "หัวคอลัมน์กดเรียง", code: "SortTh", category: "table",
    source: { path: "components/sort-th" },
    what: "หัวคอลัมน์ที่กดแล้วเรียงน้อยไปมาก / มากไปน้อย",
    notWhen: "ตารางใหม่ให้ใช้ MiniTable หรือ DataTable ซึ่งเรียงได้ในตัว",
  },
  {
    key: "stat-filter-cards", label: "การ์ดตัวเลขกดกรอง", code: "StatFilterCards · StatFilterDropdown · StatFilterCardsCustom · useStatCardsLook · lib/stat-cards-look", category: "table",
    source: { path: "components/stat-filter-cards" },
    what: "แถวการ์ดตัวเลขสรุปที่กดแล้วกรองรายการด้านล่าง · ใบแรก = ทั้งหมด · กดใบที่เลือกซ้ำ = กลับใบแรก · ตัวเลขยังไม่มา = ขึ้นแถบรอ · การ์ดที่เป็น 0 ซ่อนเอง (ยกเว้นใบแรก/ใบที่เลือก · keep หรือ showZero = โชว์) · StatFilterDropdown = ข้อมูลชุดเดียวกันแต่ยุบเป็นปุ่ม “ชื่อ: ที่เลือก (n) ▾” (ค้นได้เมื่อ ≥7 ตัวเลือก · ลูกศร/Enter/Esc · การ์ด alert มีของ = จุดแดงบนปุ่ม) · tinted = พื้นอ่อนตามสี + การ์ดที่เลือกขอบดำเข้ม + display ข้อความแทนตัวเลข (เงิน/ช่วงวันที่ · หน้าคลังสินค้า) · iconTiles = การ์ดไอคอนใหญ่ (ไอคอน+ตัวเลข+ป้าย ตรงกลาง · มือถือ 3 ใบ/แถว) สำหรับกรองชนิดงานที่จำด้วยภาพ · StatFilterCardsCustom (./custom · 2026-12-10 หน้า Partners) = การ์ดที่ผู้ใช้แต่งเองได้ — ปุ่ม แต่งการ์ด เลือกใบที่โชว์/เรียง · สีเดียวหรือตามการ์ด · พื้นหลัง ไม่มี/สีอ่อน/ลายคลื่น/ลายจุด/รูปของฉัน · เก็บต่อคน (useUserPref) + แอดมินตั้งค่าทีม (ui_config admin_stat_cards) · คืนค่าเริ่มต้น/ย้อนกลับได้ · useStatCardsLook = อ่านหน้าตาเดียวกันไปใช้ที่อื่น (เช่น แถบปก drawer)",
    when: "หัวรายการที่อยากให้ตัวเลขสรุปเป็นปุ่มกรองในชิ้นเดียว เช่น สินค้าบนแพลตฟอร์ม (จับคู่แล้ว/รอยืนยัน) · กองงานในมุมมองหน้าร้าน · ตัวกรองหลายกลุ่มในแถวเดียว (จอเล็ก/ตัวเลือกเยอะ) = StatFilterDropdown",
    notWhen: "ตัวเลขที่ไม่ได้กรองอะไร (แดชบอร์ด/สรุปเฉย ๆ) — คนจะกดแล้วงง",
  },

  // ───────── ป๊อปอัป ─────────
  {
    key: "modal", label: "หน้าต่างเด้ง + ยืนยัน + ลิ้นชัก", code: "ERPModal · ConfirmDialog · Drawer · DrawerShell · DrawerSection · DrawerRow · DrawerTabs · DrawerFooterBar · DrawerRelated360 · BottomSheet", category: "popup",
    source: { path: "components/modal" },
    what: "ป๊อปอัปกลางทุกแบบ ถามก่อนปิดเมื่อมีข้อมูลยังไม่บันทึก มีแบบปุ่มอันตราย จำขนาดที่ผู้ใช้ลากไว้ · BottomSheet = แผ่นเลื่อนจากล่างสำหรับจอมือถือ · Esc ปิดทีละชั้น (กองกลาง lib/esc-stack ร่วมกับดูรูปเต็มจอ/แผ่นล่าง — ชั้นลอยใหม่ใช้ useEscLayer) · ปุ่ม ➖ ย่อเป็นแถบมุมจอ ดูหน้าข้างหลังแล้วกลับมาทำต่อ (ข้อมูลไม่หาย · ป๊อปเล็ก size=sm ไม่มี)",
    when: "ทุกป๊อปอัป ทุกการยืนยันลบ / อนุมัติ / ยกเลิก ทุกลิ้นชักด้านข้าง · ลิ้นชัก (2026-12-05): ส่ง nav={{ids,id,onNavigate}} = ปุ่มก่อนหน้า/ถัดไป + ลูกศร ↑↓ · ปุ่มขยายเต็ม 80% · ลากกว้าง 400px–80% · เลื่อนเข้า+จาง (ลดการเคลื่อนไหว=ปิด) · ย้าย/คืนโฟกัส · เนื้อหาแบ่งการ์ด DrawerSection + แถว DrawerRow · ตารางในลิ้นชักใช้ MiniTable กำหนดความกว้างทุกคอลัมน์ · ตารางกลาง DataTable drawerContent ใช้ Drawer นี้แล้ว · กรอบสำเร็จรูป (2026-12-08 สเปกการเงิน 0.1): subtitle/badges · tabs มีตัวเลข · expandWidths=[540,860] · footer=DrawerFooterBar (ก่อนหน้า/ถัดไป/ทำสำเนา/ลบ/ปิด/แก้ไข) · แท็บ 360 = DrawerRelated360 (สลับ ตาราง/รูปภาพ) — สำหรับ drawer ที่ไม่ได้ดึงจากตารางหลัก · (2026-12-08 รอบ 2) drawer ข้อมูลหลัก (MasterCRUD/MasterRecordDrawer) ใช้ DrawerFooterBar แล้ว ปุ่มแก้ไขส้มทุกหน้า · ปุ่มของโมดูล = moreActions (มือถือเข้า ⋯) · config.drawerHeader (ชื่อ+รหัส+ป้าย) · drawerTopSections (ก้อนบนสุดเหนือแท็บ) · drawerExpandWidths [540,860] — ตัวอย่างใช้จริง: drawer หนี้ /bank-debts",
    notWhen: "ห้ามเขียนป๊อปอัป/ลิ้นชักเองในหน้า (เทสต์ lib/__tests__/drawer-central-guard จับลิ้นชักติดขอบขวาที่เขียนเอง)",
    doc: "popup-policy.md", sameJob: "popup", primary: true, legacyKey: "erp_modal",
  },
  {
    key: "resizable-modal", label: "ป๊อปฝังหน้าอื่น (ลากขยายได้)", code: "ResizableModal", category: "popup",
    source: { path: "components/resizable-modal" },
    what: "ป๊อปที่ฝังทั้งหน้าอื่นไว้ข้างใน (iframe) ใช้พื้นที่เต็มไม่มีขอบ หัวมีปุ่มเปิดเต็มจอ กันเมาส์หลุดตอนลากขอบ",
    when: "เปิดหน้าอื่นทั้งหน้าเป็นป๊อป — เรียกผ่าน EmbedModal",
    notWhen: "ป๊อปทั่วไป (ฟอร์ม ยืนยัน รายละเอียด) ให้ใช้ป๊อปอัปกลาง ERPModal",
    sameJob: "popup",
  },
  {
    key: "popover", label: "เมนูลอยเล็ก", code: "Popover", category: "popup",
    source: { path: "components/popover" },
    what: "เมนูหรือแผงเล็กที่ลอยออกมาจากปุ่ม ไม่โดนกล่องอื่นบัง",
    when: "เมนูตัวเลือกเล็ก ๆ ข้างปุ่ม",
    notWhen: "เนื้อหายาวหรือมีฟอร์ม ให้ใช้ป๊อปอัปกลาง",
  },
  {
    key: "collapsible-sections", label: "หมวดพับได้ + จัดหน้า (แดชบอร์ด)", code: "CollapsibleSections · useSectionLayout", category: "layout",
    source: { path: "components/collapsible-sections" },
    what: "หน้าแดชบอร์ดหลายหมวด: กดหัวหมวด (ลูกศร + ไอคอน + ชื่อ) พับ/กาง · พับแล้วโชว์ตัวเลขสรุปข้างชื่อ · ปุ่มพับทั้งหมด/กางทั้งหมด + ปุ่ม จัดหน้า มุมขวาบน (ป๊อปลากสลับ (SortableList) + ติ๊กซ่อน/แสดง + คืนค่าเดิม · หัวหมวดไม่มีที่จับลากแล้ว) · หมวดใหม่แทรกตามตำแหน่งตั้งต้น (lib/section-order) · จำลำดับ+หมวดที่พับ+ที่ซ่อนรายคน (user_ui_prefs sections:<key>) · หมวดที่พับแล้วยังมีเนื้อหาย่อได้ (keepWhenCollapsed + children เป็นฟังก์ชัน)",
    when: "แดชบอร์ด/หน้าแรกของแอปที่มีหลายหมวดและแต่ละคนอยากซ่อน/จัดลำดับเอง — ตอนนี้: แดชบอร์ดผลิต /master/production-home",
    notWhen: "ฟอร์ม/ป๊อปยาวหลายหัวข้อ → SectionJumpNav · กล่องค้นหา/ตัวกรอง → FilterPanel · แถบเมนูลัด → ShortcutBar",
  },
  {
    key: "mo-job-row", label: "แถวงานผลิตแบบบอร์ดจ่ายงาน", code: "MoJobRow · MoJobRowHeader · MoDueText · MoAgeCell · MoRemainCell · BuyText · lib/mo-due-text", category: "feature",
    source: { path: "components/mo-job-row" },
    what: "ช่องย่อยของแถว \"รอจ่าย\" ในบอร์ดจ่ายงาน (วันกำหนด+เหลือ/เลยกี่วัน · สร้างเมื่อ+กี่วันที่แล้ว · เหลือ/ทั้งหมด+ยังไม่จ่าย · ซื้อของแบบคำพูด) — บอร์ดใช้ตัวเดียวกันนี้ · แถวเต็ม MoJobRow: รูป · รหัส/ชื่อ/เลขใบ · ป้ายชนิดสี · จำนวน · อายุใบ · แถบวัตถุดิบ (MoProgressCell) · ช่าง/กำหนด · โน้ต · มือถือ 2 บรรทัด · ชนิด ส่งลูกค้า (ส่งแล้ว/สั่ง) และ งานที่ช่าง (ส่งคืน/รับไป) โครงเดียวกัน",
    when: "โชว์ใบสั่งผลิต/งานที่ช่าง/บรรทัดส่งลูกค้าเป็นแถวรายการนอกบอร์ด ให้หน้าตาเหมือนบอร์ด — แดชบอร์ดผลิต (รายการรายวันในปฏิทิน · ตารางกองต้องจัดการ ผ่าน app/master/production-home/job-list) · ข้อมูลแถวใบผลิต /api/mo/job-rows (ตัวคิดเดียวกับบอร์ด เฉพาะใบบนจอ)",
    notWhen: "ตารางในบอร์ดจ่ายงานเอง → MiniTable + ช่องย่อยข้างบน · ดูรายละเอียด/เช็กลิสต์ → MoStatusModal",
  },
  {
    key: "floating-panel", label: "หน้าต่างลอย ลากย้าย/ปรับขนาดได้", code: "FloatingPanel", category: "popup",
    source: { path: "components/floating-panel" },
    what: "กล่องลอยเหนือหน้า ไม่บังทั้งจอ ลากหัวย้าย · ลากมุมขวาล่างปรับขนาด · ย่อ/ขยายเต็มจอ · Esc ปิด · มือถือเปิดเต็มจอ · storageKey = จำตำแหน่งต่อเครื่อง · userPrefKey = จำรายคน (ข้ามเครื่อง) · minimizedBadge = ย่อเป็นปุ่มกลมบอกตัวเลข",
    when: "ทำงานในกล่อง \"พร้อมกับ\" ดูหน้าหลัก เช่น ลากใบจากหน้าต่างลอย \"ยังไม่มีวัน\" ลงปฏิทินแดชบอร์ดผลิต · จัดใบนำเสนอขณะดูบอร์ด",
    notWhen: "ฟอร์มที่ต้องกรอกให้จบก่อน → ERPModal · รายละเอียดข้างจอ → Drawer · หน้าต่างลอยทับทุกโปรแกรม (นอกเบราว์เซอร์) → usePipWindow",
  },
  {
    key: "floating-dropdown", label: "ตัวช่วยให้ dropdown ลอยทับ", code: "FloatingDropdown", category: "popup",
    source: { path: "components/floating-dropdown" },
    what: "ทำให้รายการ dropdown ลอยทับเนื้อหา ไม่โดนตารางหรือป๊อปอัปตัดขอบ",
    when: "สร้างช่องเลือกแบบใหม่ที่ต้องมีรายการลอย",
  },
  {
    key: "pip-window", label: "หน้าต่างจิ๋วลอยทับทุกโปรแกรม", code: "usePipWindow · PipPortal", category: "popup",
    source: { path: "components/pip-window" },
    what: "ดึงตัวเลข/สถานะเล็ก ๆ ออกไปเป็นหน้าต่างจิ๋วที่ลอยทับทุกโปรแกรม ไปทำงานแท็บอื่นก็ยังเห็น (Chrome/Edge บนคอม)",
    when: "อยากให้เห็นตลอดขณะทำอย่างอื่น เช่น นับถอยหลังขึ้นเว็บ (/admin/deploy) จับเวลา สถานะงานยาว",
    notWhen: "แผงลอยแค่ในหน้าเว็บ ให้ใช้ FloatingPanel · ฟอร์มที่ต้องกรอก ให้ใช้ป๊อปอัปกลาง · แจ้งผลสั้น ๆ ให้ใช้ Toast",
    doc: "pip-window.md",
  },
  {
    key: "menu-bar", label: "แถบเมนูชี้แล้วเด้ง", code: "MenuBar", category: "popup",
    source: { path: "components/menu-bar" },
    what: "รวมปุ่มเยอะ ๆ ในแถบเครื่องมือเป็นเมนูไม่กี่หัว ชี้เมาส์แล้วเมนูโผล่ (จอสัมผัสกดเปิด) มีเมนูย่อยซ้อน ตัวเลือกแบบเลือก 1/ติ๊ก/สวิตช์ ไอคอนเส้น · เมนูที่กำลังกรองอยู่เป็นสีฟ้า มี × ล้าง",
    when: "แถบเครื่องมือ/แถบปุ่มล่างของป๊อปที่ปุ่มเรียงยาวจนรก (Design Dashboard · ป๊อปใบงานออกแบบ แท็บตีราคา + ปุ่มล่าง) · เด้งขึ้นด้านบนได้ (placement=\"up\")",
    notWhen: "เมนูเล็กกดเปิดข้างปุ่มเดียว ให้ใช้ Popover · เนื้อหายาวหรือมีฟอร์มหลายช่อง ให้ใช้ป๊อปอัปกลาง",
    doc: "menu-bar.md",
  },
  {
    key: "context-menu", label: "เมนูคลิกขวา", code: "useContextMenu", category: "popup",
    source: { path: "components/context-menu" },
    what: "คลิกขวาบนการ์ด/แถว/ช่อง แล้วเมนูขึ้นตรงจุดที่คลิก (ไม่ล้นจอ) · มือถือกดค้าง ~0.45 วิ เป็นแผ่นเลื่อนจากล่าง · Shift+คลิกขวา = เมนูเบราว์เซอร์ปกติ · มีเมนูย่อย · คำสั่งอันตรายสีแดงอยู่ท้ายเอง · โชว์ปุ่มลัดและกดปุ่มลัดได้ (แป้นไทยก็ได้) · วาดรายการด้วยตัวเดียวกับ MenuBar",
    when: "คำสั่งที่ทำกับ \"สิ่งของชิ้นนั้น\" (การ์ดงาน · แถวตาราง · ช่องวันในปฏิทิน · แบรนด์) ให้กดได้เร็วโดยไม่ต้องเปิดป๊อปก่อน — Design Dashboard ใช้แรก",
    notWhen: "แถบหัวเมนูที่มองเห็นตลอดให้ใช้ MenuBar · เมนูเปิดจากปุ่ม ให้ใช้ Popover/MenuBar · อย่าใส่คำสั่งที่ไม่มีทางอื่นกด (คนไม่รู้ว่ามีคลิกขวา ต้องมีปุ่มปกติด้วยเสมอ)",
    doc: "context-menu.md",
  },

  // ───────── ช่องกรอก / ฟอร์ม ─────────
  {
    key: "form", label: "ฟอร์มกลาง", code: "ERPForm", category: "input",
    source: { path: "components/form" },
    what: "ฟอร์มพร้อมตรวจข้อมูล ช่องบังคับ ข้อความผิดพลาด บันทึกร่าง กันกดซ้ำ สิทธิ์รายช่อง · Ctrl+S บันทึก (useSaveShortcut ใช้ร่วมกับ SaveBar/ลิ้นชัก MasterCRUD) · กู้ข้อมูลที่พิมพ์ค้าง useFormDraft (เก็บในเครื่อง ไม่เก็บช่องลับ · ลิ้นชัก MasterCRUD ใช้แล้ว)",
    when: "ฟอร์มสร้าง/แก้ข้อมูลที่ไม่ได้อยู่ใน MasterCRUD",
    legacyKey: "erp_form",
  },
  {
    key: "money-input", label: "ช่องจำนวนเงิน", code: "MoneyInput", category: "input",
    source: { path: "components/money-input" },
    what: "ใส่คอมมาให้ ปัดทศนิยม กันพิมพ์ผิด · พิมพ์สูตรได้ เช่น 1200*3+50 แล้ว Enter (lib/calc-expression ไม่ใช้ eval)",
    when: "ทุกช่องที่เป็นเงิน",
    notWhen: "ช่องจำนวนชิ้น ให้ใช้ StepInput หรือช่องตัวเลขปกติ",
    doc: "money-input.md",
  },
  {
    key: "fx-rate-quick", label: "ตัวตั้งเรทเงินวันนี้", code: "FxRateQuickModal", category: "input",
    source: { path: "components/fx-rate-quick" },
    what: "ป๊อปเปลี่ยนเรท ฿/สกุลต่างประเทศของเอกสาร · ติ๊ก \"ตั้งเป็นเรทกลางวันนี้ด้วย\" = อัปเดตเรทหยวนกลาง (daily_rates) ผ่าน API กลาง /api/master-v2/daily-rates · บอกเรทกลางล่าสุด + ป้าย \"เรทกลางเก่า n วัน\" (RateStaleChip · เกิน 3 วัน) · ตั้งเรทกลางแล้วมีปุ่มย้อนกลับ · กติกาใน lib/daily-rate",
    when: "เอกสารที่มีเรทแปลงเงิน (ใบสำคัญรับ · ต่อไป PO / บิลจีน) และอยากให้คนออกเอกสารอัปเดตเรทกลางได้ทันที",
    notWhen: "เอกสารที่ล็อกแล้ว (ยืนยัน/ไม่มีสิทธิ์แก้) · หน้าจัดการเรทเต็ม (ประวัติ/ลบ) ยังอยู่ที่แอปโอนเงินจีน แท็บเรท",
    doc: "fx-rate-quick.md",
  },
  {
    key: "risky-buyer", label: "ผู้ซื้อเสี่ยง (ป้าย · แถบเตือน · ปุ่มเพิ่ม)", code: "useOrderRisks · RiskyBuyerChip · RiskyBuyerBanner · RiskyBuyerButton · RiskyBuyerModal", category: "feature",
    source: { path: "components/risky-buyer" },
    what: "บอกว่าออเดอร์เป็นของผู้ซื้อในรายชื่อผู้ซื้อเสี่ยงไหม (เฝ้าระวัง/แบล็กลิสต์) · ป้ายในแถว · แถบเตือนเต็มกว้าง · ปุ่ม \"เพิ่มผู้ซื้อเสี่ยง\" จากออเดอร์ (ย้อนกลับได้) · เตือนอย่างเดียว ไม่ยกเลิกออเดอร์บนร้าน",
    when: "หน้าที่โชว์ออเดอร์ออนไลน์แล้วควรเตือน/จดผู้ซื้อ (ศูนย์ออเดอร์ · สถานีแพ็ค · หน้าออเดอร์ · สแกนรับคืน · เรื่องปัญหา)",
    notWhen: "ลูกค้าขายส่ง/ตัวแทน (ไม่ใช่ผู้ซื้อบนร้าน) · ห้ามทำรายชื่อ/ตัวจับผู้ซื้อซ้ำเอง (ใช้ตัวนี้ + หน้า /order-ops/risky-buyers)",
    doc: "risky-buyers.md",
  },
  {
    key: "date-input", label: "ช่องวันที่", code: "DateInput", category: "input",
    source: { path: "components/date-input" },
    what: "ช่องเลือกวันที่/เวลา แบบ 24 ชั่วโมง ใช้เหมือนกันทุกหน้า · คลิกช่องมีปุ่มลัด วันนี้/พรุ่งนี้/+7 วัน/สิ้นเดือน (เวลาไทย) · เลือกช่วงวันที่ในปฏิทินเดียว = DateRangeInput (components/date-input/range · คลิก/ลาก + ปุ่ม 7 วัน/เดือนนี้/เดือนก่อน)",
    when: "ทุกช่องวันที่",
  },
  {
    key: "scan-input", label: "ช่องสแกน (เครื่องยิง / กล้อง / พิมพ์) + เคอร์เซอร์รอในช่องยิง", code: "ScanInput · useScanGun · useScanInBox · useScanFocus · ScanReadyBadge", category: "input",
    source: { path: "components/scan-input" },
    what: "รับรหัสจากเครื่องยิง USB/บลูทูธ (แป้นไทยก็ได้รหัสถูก) · กล้องมือถือ · พิมพ์มือ · PC เปิดหน้า = เคอร์เซอร์อยู่ในช่องยิงเลย กดปุ่มอื่นเสร็จ/สลับหน้าต่างกลับมา = กลับเอง (ไม่แย่งตอนพิมพ์ช่องอื่นหรือมีป๊อป) · ป้ายพร้อมยิง/เคอร์เซอร์หลุด · Esc ล้างช่อง · มือถือไม่โฟกัสเอง (กันคีย์บอร์ดเด้ง)",
    when: "ทุกหน้าที่มีช่องสแกน (สแกนรับคืน · สถานีแพ็ค · นับสต๊อก · POS · /scan) — ใช้ ScanInput ทั้งชุด หรือช่องของหน้าเอง + useScanFocus + useScanGun(allowIn)",
    notWhen: "ช่องค้นในตัวเลือกข้อมูล (ใช้ useScanInBox ในตัวเลือกกลางแล้ว) · ห้ามเขียนตัวจับเครื่องยิง/ตัวคืนเคอร์เซอร์เองในหน้า",
  },
  {
    key: "date-cards", label: "การ์ดวันสำคัญ + เส้นเวลา", code: "DateCards", category: "input",
    source: { path: "components/date-cards" },
    what: "การ์ดวันละใบ เลขวันตัวใหญ่ + ป้าย อีก/เลยกี่วัน (สีตามความใกล้) กดการ์ดเลือกวัน + เส้นเวลาจากวันเริ่มถึงกำหนด ที่แคบเป็นแถวเตี้ย",
    when: "หัวเอกสารที่มีวันสำคัญ 2-4 วันให้เห็นทันที เช่น วันสั่ง / วันนัด / Deadline (เริ่มที่ใบงานออกแบบ)",
    notWhen: "ช่องกรอกวันที่ทั่วไปในฟอร์ม ให้ใช้ DateInput · มุมมองปฏิทินทั้งเดือน ให้ใช้ปฏิทินเอกสาร",
    doc: "date-cards.md",
  },
  {
    key: "step-input", label: "ช่องตัวเลข + ปุ่ม −/+", code: "StepInput", category: "input",
    source: { path: "components/step-input" },
    what: "ช่องตัวเลขที่กด −/+ หรือหมุนลูกกลิ้งเมาส์ปรับทีละขั้น",
    when: "จำนวนชิ้น จำนวนแถว ค่าที่ปรับทีละนิด",
    doc: "step-input.md",
  },
  {
    key: "save-bar", label: "แถบบันทึกติดขอบล่างหน้า", code: "SaveBar", category: "input",
    source: { path: "components/save-bar" },
    what: "ปุ่มบันทึก/ยกเลิก โผล่ติดขอบล่างเมื่อมีการแก้ไข · Ctrl+S = บันทึก (แป้นไทยใช้ได้)",
    when: "หน้าตั้งค่า/หน้าแก้ข้อมูลเต็มหน้า · หน้าเต็มจอที่ห้ามเลื่อน ใช้ variant=\"inline\" วางปุ่มในแถบบนแทน (หน้าแก้ลายปัก)",
    notWhen: "แท็บย่อยในป๊อปอัปหรือลิ้นชัก ให้ใช้ FooterSave",
    doc: "save-bar.md",
  },
  {
    key: "save-button", label: "ปุ่มบันทึกกลาง (Ctrl+S ในตัว)", code: "SaveButton", category: "input",
    source: { path: "components/save-button" },
    what: "ปุ่ม \"บันทึก\" ตัวเดียวใช้ทุกหน้า/ทุกป๊อป · Ctrl+S (⌘S) กดปุ่มนี้ แป้นไทยได้ · ขึ้น \"กำลังบันทึก…\" และกดซ้ำไม่ได้จนเสร็จ (onSave คืน Promise) · ยังไม่มีอะไรให้บันทึก = แจ้งมุมจอ",
    when: "ป๊อป/หน้าที่มีปุ่มบันทึกเดี่ยว ๆ ที่ยังเขียนปุ่มเอง — หน้าใหม่ใช้ตัวนี้ หน้าเก่าค่อยย้าย",
    notWhen: "ฟอร์มที่ใช้ ERPForm / SaveBar / SaveAllBar / FooterSave อยู่แล้ว (มีปุ่ม + Ctrl+S ในตัว) · ปุ่มที่ทำอย่างอื่น เช่น ส่งอนุมัติ/ยืนยันลบ",
    doc: "save-shortcut.md",
  },
  {
    key: "save-shortcut", label: "Ctrl+S = บันทึก ทั้งระบบ", code: "useSaveShortcut · lib/save-shortcut", category: "system",
    source: { path: "lib/save-shortcut" },
    what: "กด Ctrl+S (⌘S) แล้วระบบหาตัวบันทึกบนสุดให้เอง: ตัวที่ลงทะเบียน (useSaveShortcut) → ถ้าป๊อปกลางที่เปิดทับไม่ได้ลงทะเบียน จะกดปุ่ม \"บันทึก\" ในป๊อปให้อัตโนมัติ (ปุ่มบันทึกหลายปุ่ม = ไม่กด กันกดผิด) → ยังไม่มีอะไรให้บันทึก = แจ้งมุมจอ · แป้นไทยได้",
    when: "ฟอร์ม/กระดานที่บันทึกด้วยปุ่มของตัวเอง → เรียก useSaveShortcut(save, { enabled: dirty && !saving }) · ปุ่มที่ไม่อยากให้ Ctrl+S กด → ใส่ data-no-save-shortcut",
    notWhen: "เขียน keydown เช็ก Ctrl+S เอง (ห้าม — ป๊อปซ้อนจะบันทึกผิดตัว) · หน้าที่บันทึกอัตโนมัติทุกการแก้",
    doc: "save-shortcut.md",
  },
  {
    key: "save-all", label: "บันทึกทั้งหมด (แก้หลายแถว)", code: "useSaveAll / SaveAllBar", category: "input",
    source: { path: "components/save-bar/save-all" },
    what: "แก้หลายแถวแล้วกด \"บันทึกทั้งหมด (N)\" ครั้งเดียว · แถวที่แก้ค้างมีแถบส้ม · บอกผลสำเร็จ/พลาด · ย้อนกลับได้ · Ctrl+S",
    when: "ตาราง/ป๊อปที่แต่ละแถวแก้ได้และต้องบันทึก เช่น ค่าเริ่มต้น SKU ต่อประเภท · เทอมจ่ายร้าน",
    notWhen: "ฟอร์มเดียว ใช้ SaveBar · หน้าที่บันทึกทันทีทุกการแก้ไม่ต้องมีปุ่ม",
    doc: "save-bar.md",
  },
  {
    key: "split-panes", label: "กล่องแบ่งซ้าย-ขวา ดันกันได้", code: "SplitPanes", category: "input",
    source: { path: "components/split-panes" },
    what: "แบ่งหน้าเป็น 2 กล่องซ้าย-ขวา กดกล่องไหนกล่องนั้นขยายดันอีกฝั่งให้แคบ (หรือพับเหลือแถบ) จำฝั่งที่ขยายต่อคน ที่แคบเรียงบน-ล่างเอง",
    when: "ฟอร์มที่มีข้อมูล 2 ก้อนใช้คู่กัน เช่น ช่องข้อมูล + กล่องรายละเอียดยาว (เริ่มที่ใบงานออกแบบ แท็บข้อมูลงาน)",
    notWhen: "เนื้อหาคนละเรื่องที่ไม่ต้องดูพร้อมกัน ให้ใช้แท็บ · ปรับขนาดหน้าต่างทั้งใบ ให้ใช้ป๊อปอัปกลาง · แบ่งทั้งจอเป็น 2 หน้า ให้ใช้ SplitScreen",
    doc: "split-panes.md", sameJob: "split-width",
  },
  {
    key: "split-handle", label: "เส้นแบ่งลากปรับกว้างแผงซ้าย/ขวา (จำต่อคน)", code: "SplitHandle · useSplitWidth", category: "input",
    source: { path: "components/split-handle" },
    what: "เส้นแบ่งแนวตั้งระหว่างเนื้อหาซ้ายกับแผงขวา ลากเพื่อปรับความกว้างแผงขวา (หรือแผงซ้ายด้วย side left + cssVar คนละชื่อ ใช้ 2 เส้นในหน้าเดียวได้) · ปล่อย = จำต่อคน (ตามไปทุกเครื่อง) · ดับเบิลคลิก = ค่าเริ่ม · ซ่อนบนจอเล็ก",
    when: "หน้าที่มีภาพ/พรีวิวใหญ่ซ้าย + แผงตั้งค่าขวา แล้วอยากให้คนปรับสัดส่วนเอง (หน้าแก้ Section เว็บ · แท็บดีไซน์เว็บ · คลัง 3D · หน้าแก้ลายปัก 3 คอลัมน์)",
    notWhen: "อยากให้กดกล่องแล้วขยาย ใช้ SplitPanes · ปรับขนาดป๊อปอัป ใช้ ERPModal (ลากขอบได้อยู่แล้ว) · แบ่งทั้งจอ 2 หน้า ใช้ SplitScreen",
    sameJob: "split-width",
  },
  {
    key: "split-screen", label: "แบ่งจอ 2 หน้า (Ctrl+คลิก/ลากแท็บ)", code: "SplitScreenHost / openSplit", category: "input",
    source: { path: "components/split-screen" },
    what: "กด Ctrl ค้างแล้วคลิกหรือลากแท็บไปขอบขวา = แบ่งจอทั้งแอป หน้าเดิมซ้าย แท็บนั้นขวา (หน้าจริงฝัง) ลากเส้นกลางปรับขนาด · วางที่ app/layout ครั้งเดียว ใช้ได้กับแท็บทุกหน้าที่มี role=tab / data-tab-key / กลุ่มปุ่มสลับ",
    when: "อยากดู 2 มุมมองพร้อมกัน เช่น ปฏิทินซ้าย กระดานขวา · แท็บใหม่ใส่ role=\"tab\" + data-split-href (ลิงก์เปิดแท็บนั้นตรง ๆ) ก็แบ่งจอได้เลย",
    notWhen: "2 กล่องในหน้าเดียวกัน ให้ใช้ SplitPanes · จอแคบกว่า 1024px / มือถือ ไม่ทำงาน",
    doc: "split-screen.md",
  },
  {
    key: "list-detail-layout", label: "หน้าสองคอลัมน์ รายการซ้าย + รายละเอียดขวา (ล็อกติดจอ)", code: "ListDetailLayout · ListDetailBody · ListDetailFooter · ldItem", category: "layout",
    source: { path: "components/list-detail-layout" },
    what: "รายการซ้าย + รายละเอียดขวาเต็มความสูงจอ · ตัวกรองล็อกบน · ซ้าย/ขวาเลื่อนแยกกัน (ขวาไม่หนีตอนเลื่อนรายการ) · แถบล่างของขวาติดจอ (ช่องตอบ + ปุ่มส่ง) · เปลี่ยนรายการแล้วขวากลับบนสุด · ลูกศร ↑↓ เลื่อนรายการ (มีป๊อปเปิด/กำลังพิมพ์ = ไม่เลื่อน) + ▲ n/N ▼ · ลากเส้นแบ่งปรับกว้าง จำต่อคน · มือถือ = รายการเต็มหน้า แตะแล้วรายละเอียดเต็มจอ มีปุ่มกลับ",
    when: "หน้าที่ไล่ทำทีละรายการ ดูรายละเอียด/ตอบข้างรายการ เช่น รีวิวสินค้า (/order-ops/reviews) · ต่อไป แชท · คำสั่งพิเศษ",
    notWhen: "ในลิ้นชัก/ป๊อป ใช้ Drawer + nav · ตารางหลายคอลัมน์ ใช้ DataTable · 2 กล่องข้อมูลในฟอร์ม ใช้ SplitPanes · แบ่งทั้งจอ 2 หน้า ใช้ SplitScreen",
    doc: "list-detail-layout.md",
  },
  {
    key: "footer-save", label: "ปุ่มบันทึกที่แถบล่างของป๊อปอัป", code: "FooterSave", category: "input",
    source: { path: "components/footer-save" },
    what: "ย้ายปุ่มบันทึกของแท็บย่อยไปอยู่แถบล่างของหน้าต่าง",
    when: "แท็บย่อยในลิ้นชัก/ป๊อปอัป",
    notWhen: "หน้าเต็ม ให้ใช้ SaveBar",
  },
  {
    key: "searchable-select", label: "ช่องเลือกแบบพิมพ์ค้นหา", code: "SearchableSelect · SearchableMultiSelect", category: "input",
    source: { path: "components/searchable-select" },
    what: "dropdown ที่พิมพ์กรองรายการได้ ใช้แทน select ธรรมดา · แบบเลือกหลายค่า (SearchableMultiSelect) = ติ๊กได้หลายตัว ชิปไม่กางเต็มจอ (+N) ป้ายค่าที่ระบบแนะนำ พิมพ์ค่าเองได้ · ค้นไม่ต้องตรงเป๊ะ (lib/fuzzy-rank: เป๊ะก่อน · ข้ามตัวคั่น · ลืมสลับแป้นไทย/อังกฤษ) · ปุ่ม + สร้างใหม่ท้ายรายการ (onCreate + createPermission · Enter สร้าง) · ค้นไม่ต้องตรงเป๊ะ (lib/fuzzy-rank: เป๊ะก่อน · ข้ามตัวคั่น · ลืมสลับแป้นไทย/อังกฤษ) · ปุ่ม + สร้างใหม่ท้ายรายการ (onCreate + createPermission · Enter สร้าง) · ค้นไม่ต้องตรงเป๊ะ (lib/fuzzy-rank: เป๊ะก่อน · ข้ามตัวคั่น · ลืมสลับแป้นไทย/อังกฤษ) · ปุ่ม + สร้างใหม่ท้ายรายการ (onCreate + createPermission · Enter สร้าง)",
    when: "รายการตัวเลือกยาวกว่า ~10 ตัว · ช่องเลือกหลายค่า เช่น คุณลักษณะของหมวดร้านค้า (LazadaAttrField ใช้อยู่)",
    notWhen: "เลือกข้อมูลหลัก (สินค้า ร้าน ลูกค้า) ให้ใช้ Picker เฉพาะของมัน",
    sameJob: "select", primary: true,
  },
  {
    key: "free-text-picker", label: "ช่องพิมพ์ชื่อเอง + รายการประจำ", code: "FreeTextPicker", category: "input",
    source: { path: "components/free-text-picker" },
    what: "ช่องพิมพ์ข้อความอิสระ กดแล้วมีรายการชื่อที่ใช้บ่อย (ใช้บ่อยขึ้นก่อน) · พิมพ์ชื่อใหม่ใช้ครั้งเดียวได้ หรือกดเพิ่มเข้ารายการ · แก้ชื่อ/ลบในรายการ (สิทธิ์ products.edit) · แยกชุดด้วย kind (ตาราง free_text_names) · เก็บเป็นข้อความ ไม่ผูก id",
    when: "ช่องชื่อที่ยังไม่มีรหัสจริงแต่อยากให้เลือกซ้ำได้ — kind=\"bom_material\" วัตถุดิบในคำขอแก้สูตร · kind=\"cut_piece\" ชื่อชิ้นตัด (สูตร BOM · หน้าคิดผ้า /fabric-calc) · ช่องใหม่ = ตั้ง kind ใหม่ ไม่ต้องสร้างตาราง",
    notWhen: "เลือกจากรายการตายตัวที่ห้ามพิมพ์เอง → SearchableSelect · เลือกข้อมูลหลัก (สินค้า ผ้า ร้าน) → Picker เฉพาะของมัน",
  },
  {
    key: "search-pick", label: "ช่องพิมพ์ค้นแล้วสั่งทำทันที (มีดาวโปรด)", code: "SearchPick", category: "input",
    source: { path: "components/search-pick" },
    what: "พิมพ์ค้น กดรายการแล้วสั่งทำทันที (ไม่ได้เก็บค่า) + ปักดาวรายการโปรด เช่น ย้ายสินค้าไปหมวดอื่น",
    when: "ปุ่มลัดแบบ เลือกแล้วทำเลย ที่รายการยาว",
    notWhen: "ช่องในฟอร์มที่ต้องเก็บค่าที่เลือก ให้ใช้ SearchableSelect",
    sameJob: "select",
  },

  // ───────── เลือกข้อมูล ─────────
  {
    key: "sku-picker", label: "เลือกสินค้า (SKU)", code: "SkuPicker", category: "pick",
    source: { path: "components/pickers", names: ["SkuPicker"] },
    what: "ค้นหาสินค้าด้วยรหัสหรือชื่อ มีรูปย่อ จำตัวที่เลือกล่าสุด · ยิงบาร์โค้ดเข้าช่องค้นได้ (แป้นไทยก็ถูก · ตรงเป๊ะตัวเดียว = เลือกให้เลย · useScanInBox) · หน้าจัดซื้อใส่ showSourcing = ป้าย Taobao ¥ (สินค้าที่จับคู่การ์ด Taobao · ราคาเห็นเฉพาะคนมีสิทธิ์ต้นทุน · กดป้ายเปิดร้าน)",
    when: "ทุกช่องที่ต้องเลือกสินค้า 1 ตัว",
    notWhen: "เลือกหลายตัวพร้อมกัน ให้ใช้ SkuMultiPicker",
    note: "ตัวที่ใช้จริงทั้งระบบ — ProductPicker ตัวเก่า (สินค้าชุดทดลอง) ลบแล้ว 2026-11-07",
  },
  {
    key: "stock-adjust-modal", label: "ป๊อปปรับสต๊อก / โอนเข้าคลังออนไลน์", code: "StockAdjustModal · StockTransferModal", category: "popup",
    source: { path: "components/online-stock/adjust-modal", names: ["StockAdjustModal", "StockTransferModal"] },
    what: "เพิ่ม/ลด/ตั้งยอดสต๊อก (คลังออนไลน์ หรือคลังสินค้าสำเร็จ) ทีละตัวหรือหลายตัว · เหตุผลบังคับ · ดูยอดเดิม→ใหม่ก่อนบันทึก · กันติดลบ · ลง ledger กลาง (erp_stock_post_internal) เป็นชุด → ปุ่มย้อนในแจ้งผล + ประวัติ · ป๊อปโอน = คลังสินค้าสำเร็จ → คลังออนไลน์ (ย้อน = โอนกลับ)",
    when: "ทุกที่ที่ต้องเพิ่ม/แก้ยอดสต๊อกขายออนไลน์ — หน้าสต๊อกรวม · ตัวช่วยลงสินค้า (เพิ่มสต๊อกก่อนเปิดขาย) · ส่ง defaultMode/defaultReason/defaultNote/source ได้",
    notWhen: "ยอดที่ส่งขึ้นร้านให้อ่านจาก getOnlineAvailable (lib/online-stock-available-server) · ชุดสินค้าปรับไม่ได้ (ปรับที่ชิ้น) · ห้ามเขียน stock_balances เอง",
    doc: "online-stock.md",
  },
  {
    key: "sku-matcher", label: "ตัวจับคู่สินค้า (รหัสจากที่อื่น ↔ SKU)", code: "SkuMatchDialog · lib/sku-matcher", category: "pick",
    source: { path: "components/sku-matcher", names: ["SkuMatchDialog"] },
    what: "ป๊อปจับคู่รหัสจากที่อื่น (รหัสบนร้าน / ไฟล์ BigSeller / รายการออเดอร์) กับ SKU ในระบบ — ยืนยันตามที่ระบบเดา · เลือก SKU เอง (SkuPicker) · ＋ สร้าง SKU ใหม่ด้วยฟอร์ม SKU กลาง (SkuFormModal คัดลอกจาก SKU ที่ใกล้สุด · ไซซ์ใส่ในชื่อ) แล้วจับคู่ทันที · สร้างครบทุกไซซ์ของสีนั้นผ่าน /api/skus/variant-matrix (แกน = lib/sku-variant-create ตัวเดียวกับจับคู่อัตโนมัติ) · ไม่ต้องจับคู่ / ยกเลิกจับคู่ (ถ้าหน้าส่ง callback มา) · ปุ่ม \"จับคู่อัตโนมัติ\" (components/sku-matcher/auto-match · กติกา lib/sku-auto-match) จับคู่ทั้งก้อน + สร้าง SKU ไซซ์ทีละส่วน ย้อนทั้งชุดได้",
    when: "ทุกงานที่ต้องบอกว่า \"รหัสนี้คือ SKU ไหน\" — แท็บจับคู่รหัสร้าน (หน้าสต็อกขายออนไลน์) · หน้าซิงค์สต๊อก BigSeller · (ต่อไป) รายการออเดอร์/ออเดอร์จากเมล/รับคืนที่จับคู่ไม่ได้",
    notWhen: "เลือกสินค้าเฉย ๆ ในฟอร์ม ใช้ SkuPicker · ป๊อปนี้ไม่บันทึกเอง — หน้าที่เรียกต้องส่ง onMatch ที่บันทึกลงที่ของตัวเอง",
    doc: "online-stock.md",
  },
  {
    key: "order-line-match", label: "จับคู่รายการในออเดอร์ที่ยังไม่รู้ SKU (จากหน้ารายงาน)", code: "OrderLineMatchDialog · useOrderLineMatch · lib/order-line-match", category: "pick",
    source: { path: "components/order-line-match" },
    what: "ปุ่ม/ป๊อปจับคู่รายการขายที่ยังไม่รู้ว่าเป็น SKU ไหน ในหน้ารายงาน (ห่อ SkuMatchDialog) — ออเดอร์จากร้าน = จำคู่ร้าน+รหัส (ที่เดียวกับแท็บรหัสบนร้าน) · ออเดอร์จากเมล = กฎจับคู่ของหน้าดึงเมล · เติม SKU ให้ยอดย้อนหลังทันที · แจ้งมุมจอพร้อม \"ย้อนกลับ\" 10 วินาที · matchMany = ยืนยันหลายรายการ (เช่น ทุกตัวที่ระบบเดา) ย้อนกลับทั้งชุดได้ · บันทึกผ่าน /api/order-line-match (audit order_line_match)",
    when: "หน้ารายงานยอดขาย/กำไรที่มีแถว \"ยังไม่จับคู่ SKU\" แล้วอยากให้กดจับคู่ได้ในหน้านั้นเลย (/master/platform-sales · ต่อไป /master/platform-profit)",
    notWhen: "จับคู่รหัสบนร้านทีละมาก ๆ → แท็บจับคู่รหัสร้านในหน้าสต็อกขายออนไลน์ · เลือกสินค้าในฟอร์ม → SkuPicker",
    doc: "platform-sales.md",
  },
  {
    key: "parent-link-param", label: "เติมสินค้าจากลิงก์ ?parent=รหัสรุ่น", code: "parentsFromParam", category: "pick",
    source: { path: "components/pickers/parent-param" },
    what: "หน้าปลายทางอ่าน ?parent=CODE1,CODE2 จากลิงก์ แล้วหา Parent SKU ให้ (รหัสที่ไม่เจอข้ามเงียบ ๆ · สูงสุด 30) — ไว้ทำปุ่มทางลัดข้ามหน้าที่เปิดฟอร์มสร้างพร้อมสินค้า",
    when: "ทำปุ่มทางลัด \"สร้าง X ของสินค้านี้\" จากหน้าอื่น — ตอนนี้: Creative Studio (?new=1&parent=) · งาน (/tasks?new=1&parent=) · ปฏิทินคอนเทนต์ (?new=1&parent=)",
    notWhen: "ให้ผู้ใช้เลือกสินค้าเองในฟอร์ม → ParentSkuPicker · เปิดหน้าสินค้า → /master/parent-skus?open=<id>",
    doc: "platform-sales.md",
  },
  {
    key: "sku-multi-picker", label: "เลือกสินค้าหลายตัว", code: "SkuMultiPickerModal", category: "pick",
    source: { path: "components/sku-multi-picker" },
    what: "ป๊อปเลือกสินค้าหลายตัวพร้อมกัน กรองตามแท็ก/แบรนด์ · วางรหัสหลายตัวจาก Excel ในช่องค้น → ติ๊กให้ + บอกรหัสที่ไม่พบ (POST /api/pickers/skus { codes }) · วางรหัสหลายตัวจาก Excel ในช่องค้น → ติ๊กให้ + บอกรหัสที่ไม่พบ (POST /api/pickers/skus { codes }) · วางรหัสหลายตัวจาก Excel ในช่องค้น → ติ๊กให้ + บอกรหัสที่ไม่พบ (POST /api/pickers/skus { codes })",
    when: "ส่งสินค้าหลายตัวเข้าเอกสารหรือแผน",
  },
  {
    key: "parent-sku-picker", label: "เลือกรุ่นสินค้า (Parent SKU)", code: "ParentSkuPicker", category: "pick",
    source: { path: "components/pickers", names: ["ParentSkuPicker"] },
    what: "ค้นหารุ่นสินค้า (แม่ของหลายสี/ไซซ์)",
    when: "งานที่ผูกกับรุ่น ไม่ใช่ SKU รายตัว",
  },
  {
    key: "creative-task-picker", label: "เลือกใบงาน Creative", code: "CreativeTaskPicker", category: "pick",
    source: { path: "components/pickers", names: ["CreativeTaskPicker"] },
    what: "ค้นใบงาน Creative (เลขใบงาน / ชื่องาน / สินค้า) จากตาราง erp_creative_tasks ผ่าน /api/pickers/creative-tasks · มีเคยใช้ล่าสุด/ปักหมุด (ตัดใบที่ปิดแล้วออกเอง)",
    when: "ช่องผูกงานกับใบงาน Creative เช่น โปรเจกต์ Creative Studio",
    notWhen: "เลือกคนทำงาน ใช้ UserPicker",
  },
  {
    key: "supplier-picker", label: "เลือกร้าน / ผู้จำหน่าย", code: "SupplierPicker", category: "pick",
    source: { path: "components/supplier-picker" },
    what: "ค้นร้านจากทะเบียนคู่ค้าจริง (partners) + ปุ่มเพิ่มร้านใหม่",
    when: "ทุกช่องเลือกร้าน",
    notWhen: "ตัวเก่าใน components/pickers (ร้านทดลอง 5 ร้าน) ลบแล้ว 2026-11-07 — ใช้ตัวนี้ตัวเดียว",
  },
  {
    key: "customer-picker", label: "เลือกลูกค้า", code: "CustomerPicker", category: "pick",
    source: { path: "components/pickers", names: ["CustomerPicker"] },
    what: "ค้นหาลูกค้าด้วยรหัส/ชื่อ จำตัวล่าสุด",
    when: "เอกสารขายทุกใบ",
    note: "เลือกหลายราย: ใส่ onPickMany (ติ๊กหลายรายการ + ติ๊กทั้งหมดที่ค้นเจอ) + exclude (ซ่อนตัวที่เลือกแล้ว) — มีในทุก Picker ข้อมูลหลักที่สร้างจาก createMasterPicker (ลูกค้า ผู้ใช้ คลัง แผนก หน่วย ภาษี) · ใช้ที่หน้าแบรนด์ (ลูกค้าประจำหลายสาขา)",
  },
  {
    key: "menu-page-picker", label: "เลือกหน้าใน ERP (จากเมนูจริง)", code: "MenuPagePickerModal", category: "pick",
    source: { path: "components/menu-page-picker" },
    what: "ป๊อปเลือกหน้าในระบบจากเมนูจริง (erp_menu_items + erp_app_groups) จัดกลุ่มตามแอป ค้นชื่อหน้า/ลิงก์/ชื่อแอป ไม่ต้องพิมพ์ลิงก์เอง · มี useMenuPages ไว้เช็กว่าหน้ายังอยู่ในเมนูไหม",
    when: "อยากให้ผู้ใช้ชี้ไปหน้าใดหน้าหนึ่งในระบบ เช่น กล่อง \"หน้าใน ERP\" ในกระดาน flowchart (แผนผังการเก็บไฟล์)",
    notWhen: "เพิ่ม/เอาเมนูออกจากแอป → แท็บ \"เมนูและคนเห็น\" ใน ⚙️ ตั้งค่าแอป (components/app-settings-panel — ตัวเลือกในนั้นทำงานคนละแบบ: เติมเมนูเข้าแอป + สร้างลิงก์ใหม่) · ลิงก์ออกนอกระบบ → ช่องลิงก์ธรรมดา",
    doc: "menu-page-picker.md",
    note: "ไม่กรองตามสิทธิ์ — โชว์ทุกหน้าที่เปิดอยู่ในเมนู หน้าปลายทางตรวจสิทธิ์เองตอนเปิด · ตรรกะล้วน + เทสต์ lib/menu-pages.ts · ต้องการเฉพาะเมนูที่คนนั้นมีสิทธิ์ (ปุ่มลัด) → ShortcutBar",
  },
  {
    key: "shortcut-bar", label: "แถบเมนูลัด (ไอคอนสี่เหลี่ยม ลากสลับได้)", code: "ShortcutBar · lib/shortcut-bar", category: "layout",
    source: { path: "components/shortcut-bar" },
    what: "แถวปุ่มไอคอนสี่เหลี่ยมมุมมน (ไอคอนสี + ชื่อใต้ไอคอน) บนสุดของหน้าแดชบอร์ด กดแล้วเข้าเมนูนั้น · มือถือ 4 คอลัมน์ · โหมด \"ตั้งค่าเมนู\": ลากสลับ · × เอาออก · + เพิ่ม (เมนูในแอปนี้ก่อน เลือกแอปอื่นได้ · เฉพาะเมนูที่มีสิทธิ์) · แก้ชื่อ (ไทย/อังกฤษ) ไอคอน สี (IconField) · ทุกการแก้ = ชุดของฉัน (user_ui_prefs shortcut_bar:<scope>) + ย้อนกลับในแจ้งผล · แอดมินตั้งชุดกลาง (ui_config admin_shortcut_bar_<scope> · ลง audit) · ตัวเลขแจ้งงานบนไอคอน (prop badges ให้หน้าโหลดทีหลัง)",
    when: "หน้าแรก/แดชบอร์ดของแอปที่อยากมีทางลัดไปหน้าที่ใช้บ่อย ให้แต่ละคนจัดเองได้ — ตอนนี้: แดชบอร์ดผลิต /master/production-home (scope production)",
    notWhen: "เลือกหน้าเดียวไปเก็บเป็นค่า (กล่องหน้าใน ERP) → MenuPagePickerModal · จัดเมนูของแอปทั้งระบบ → ⚙️ ตั้งค่าแอป แท็บ เมนูและคนเห็น · หน้าแรกรวมแอป → /apps",
    doc: "shortcut-bar.md",
    note: "ปุ่ม ← กลับแดชบอร์ด (components/shortcut-bar/back-link · ทะเบียนแอป lib/shortcut-scopes) ขึ้นเองในแถบหัวกลางของเชลล์ทุกหน้าที่อยู่ในชุดของคนนั้น — ห้ามใส่ปุ่มกลับทีละหน้า · แอปใหม่ = เพิ่ม scope ใน SHORTCUT_SCOPES · เทสต์ lib/__tests__/shortcut-bar.test.ts · ไอคอน (2026-12-11): แถวกึ่งกลาง · เมนูหลักที่ผู้ใช้ไม่ได้ตั้งไอคอนเอง = ไอคอนฉากขยับตามความหมาย (ค่า a:sc-* ในระบบไอคอนกลาง lib/icon-scenes · ผูกกับ href ใน SHORTCUT_SCENES) วนตอนชี้ค้าง · ไอคอนที่ตั้งเอง/เมนูอื่น = ท่าเด้ง · ป้ายตัวเลขเต้นเบา ๆ · ขยับพร้อมกันครั้งเดียวต่อการโหลดหน้า · ปิดทุกท่าเมื่อเครื่องตั้งลดการเคลื่อนไหว · ไม่ซ้ำ MenuPagePickerModal เพราะต้องกรองตามสิทธิ์ (permission_key ของเมนู + ใครเห็นเมนู + กฎ lib/menu-permissions) และจัดลำดับ/แต่งไอคอนได้",
  },
  {
    key: "file-preview-maker", label: "ทำรูปพรีวิว JPEG ของไฟล์งาน (PDF/AI/EPS/PSD)", code: "makeFilePreview", category: "file",
    source: { path: "lib/file-preview", names: ["makeFilePreview", "makePlaceholderJpeg"] },
    what: "ทำรูปพรีวิว JPEG ≤2400px ในเครื่องผู้ใช้ ลำดับ: ภาพที่ฝังในไฟล์ → แปลงไฟล์ (Ghostscript/รวมเลเยอร์) → ตัวแปลงสำรอง MuPDF → ไม่ได้ = via none (ให้ขึ้นปุ่มแนบรูปพรีวิว)",
    when: "ลง/แนบไฟล์งาน PDF AI EPS PSD ที่ต้องโชว์เป็นรูปบนการ์ด/ตัวดูรูป/ส่งต่อ — หน้า SAMPLE Images · ห้องใบเสนอราคา/ใบสั่งขาย (ไฟล์จากลูกค้า)",
    notWhen: "รูปธรรมดา (jpg/png/heic) → prepareResizedImage · แยกเวกเตอร์/เลเยอร์เป็นหลายไฟล์ → vector-splitter / psd-splitter · ฝั่งเซิร์ฟเวอร์/เทสต์ใช้แค่ lib/file-preview-kind (previewKindOf/fitWithin)",
    doc: "file-preview.md",
    note: "ตัวแปลงทุกตัวอยู่ public/vendor โหลดตอนใช้ (pdf.js · MuPDF · Ghostscript ~16MB · ag-psd) · SAMPLE Images รอบ 4 2026-12-09",
  },
  {
    key: "file-preview-thumb", label: "ป้าย/การ์ดพรีวิวไฟล์งาน + ปุ่มแนบรูปพรีวิว", code: "FilePreviewThumb", category: "file",
    source: { path: "components/file-preview", names: ["FilePreviewThumb", "FilePreviewBadge", "AttachPreviewButton"] },
    what: "ป้ายมุมรูป (ชนิดไฟล์ · ชื่อ · ขนาด) · การ์ดพรีวิวพร้อมแถบเตือน \"สร้างรูปพรีวิวไม่ได้\" · ปุ่มเลือกรูปจากเครื่องมาเป็นพรีวิว (ส่งไฟล์กลับ คนเรียกบันทึกเอง)",
    when: "โชว์ไฟล์งานที่มีรูปพรีวิวแทน (คู่กับ makeFilePreview) — SAMPLE Images · ไฟล์จากลูกค้าในใบเสนอราคา/ใบสั่งขาย",
    notWhen: "ไอคอนชนิดไฟล์อย่างเดียว → FileTypeIcon · แนบรูปทั่วไป → ImageAttach",
    doc: "file-preview.md",
  },
  {
    key: "album-cover", label: "ปกอัลบั้ม (รูปรวมบนการ์ดแฟ้ม)", code: "AlbumCover", category: "file",
    source: { path: "components/album-cover" },
    what: "ปกรวมรูปบนการ์ดอัลบั้ม/แฟ้ม แบบปรับตามจำนวนรูป: 1 รูป เต็มปก · 2 ซ้ายขวา · 3 ใหญ่ 1 + เล็ก 2 · 4+ ใหญ่ 1 + เล็ก 3 ช่องสุดท้าย +N (ทรงเดียวกับการ์ดอัลบั้ม Contents แต่ไม่มีช่องว่าง)",
    when: "การ์ดอัลบั้ม/แฟ้มรูปที่อยากเห็นรูปข้างในก่อนกดเปิด — ใช้ที่หน้า SAMPLE Images",
    notWhen: "แกลเลอรีรูปเต็มในอัลบั้ม → กริดรูป/ImageManager · รูปเดี่ยว → img/HoverImage · หน้า Contents ยังเขียนปกของตัวเอง (ย้ายมาใช้ตัวนี้ได้ทีหลัง)",
    doc: "album-cover.md",
    note: "เจ้าของเลือกแบบ C จาก widget 4 แบบ (2026-11-14) · ตรรกะแบบปก + เทสต์ lib/album-cover.ts",
  },
  {
    key: "design-sheet-picker", label: "เลือกใบงานออกแบบ (มีรูป ค้นได้)", code: "DesignSheetPickerModal", category: "pick",
    source: { path: "components/design-sheet-picker" },
    what: "ป๊อปเลือกใบงานออกแบบ 1 ใบ (ใบงานใน Design Dashboard): ค้นรหัส/ชื่องาน/แบรนด์ (ไฮไลต์คำที่ตรง) · รูปปกทุกใบ · สลับการ์ดรูป ↔ รายการ (จำต่อคน) · กรองแบรนด์ · ซ่อนงานปิดแล้ว · ใช้ล่าสุด · เปิดมากรองแบรนด์ได้ (initialBrand) · เลือกแล้วกดยืนยัน",
    when: "ต้องให้ผู้ใช้ชี้ใบงานออกแบบใบเดียว เช่น หน้า SAMPLE Images ย้ายรูปตัวอย่างเข้าใบงาน",
    notWhen: "เลือกหลายใบพร้อมกัน → SearchMultiPick (ตัวเลือกใบงานบนกระดานแคมเปญ app/tasks/campaigns/[id]/multi-picks.tsx — ทำงานคนละแบบ: ติ๊กหลายใบ) · เปิดดู/แก้ใบงาน → DesignSheetsDetail",
    doc: "design-sheet-picker.md",
    note: "ข้อมูลชุดเดียวกับ Design Dashboard (GET /api/design-sheets + /statuses · สิทธิ์ products.view) · จำนวนการ์ดต่อแถวใช้ของกลาง gallery-columns",
  },
  {
    key: "user-picker", label: "เลือกผู้ใช้", code: "UserPicker", category: "pick",
    source: { path: "components/pickers", names: ["UserPicker"] },
    what: "เลือกผู้ใช้ระบบ (คนรับงาน ผู้อนุมัติ) จำตัวล่าสุด",
    when: "มอบหมายงาน ผู้รับผิดชอบ",
    notWhen: "เลือกพนักงานในงาน HR / เงินเดือน ให้ใช้ RealEmployeePicker",
  },
  {
    key: "warehouse-picker", label: "เลือกคลัง", code: "WarehousePicker", category: "pick",
    source: { path: "components/pickers", names: ["WarehousePicker"] },
    what: "เลือกคลังสินค้า",
  },
  {
    key: "uom-picker", label: "เลือกหน่วยนับ", code: "UomPicker", category: "pick",
    source: { path: "components/uom-picker" },
    what: "เลือกหน่วยนับจากทะเบียนหน่วยจริง (ตาราง uoms — ตัวเดียวกับหน่วยของสินค้า) โชว์ 2 ภาษา \"หลา · Yard\" ค้นได้ทั้งไทย/อังกฤษ/ชื่ออื่น เก็บเป็นชื่อหลักของหน่วย พิมพ์หน่วยใหม่ได้ · ชื่อ/เทียบ/หาหน่วยซ้ำ = lib/uom-names (docs/uom-bilingual.md)",
    when: "ทุกช่องหน่วยนับ (บรรทัดใบขาย ร้านที่จำหน่าย ขอเพิ่มวัตถุดิบ)",
    notWhen: "ห้ามสร้างหน่วยใหม่ที่ความหมายเดียวกับหน่วยเดิม (หลา/Yard) — ใส่เป็นชื่ออังกฤษ/ชื่ออื่นของหน่วยเดิม หรือกด \"รวมหน่วยซ้ำ\" ที่ /master/uoms",
  },
  {
    key: "option-manager", label: "ตัวเลือก + จัดการตัวเลือก (แท็ก · ประเภท · สี · หน่วย)", code: "OptionPicker · OptionManagerModal · useOptions · bulkTag", category: "pick",
    source: { path: "components/option-manager" },
    what: "ช่องเลือกตัวเดียว/หลายตัว ค้นได้ · พิมพ์ชื่อใหม่ + Enter = สร้างทันที (เตือนชื่อคล้ายก่อน กันซ้ำ) · ป๊อป \"จัดการ\" เพิ่ม/เปลี่ยนชื่อ/รวมตัวซ้ำ (ย้ายสินค้าให้)/ลบเข้าถังขยะ (เตือนจำนวนสินค้าที่ใช้)/ตั้งสี/ตั้งรหัสนำหน้า SKU ของประเภท · inlineManage = จัดการในดรอปดาวน์เลย (ช่องเพิ่มล่างสุด · ดินสอเปลี่ยนชื่อ · ✕ ลบยืนยันในแถวบอกจำนวนที่ใช้ · ห้ามลบจนเหลือ 0) ไม่ส่ง = แบบเดิม · ทุกการแก้ลง audit + ย้อนกลับได้ · ข้อมูลจริง: product_families (แท็ก/ประเภท) · erp_color_dictionary (สี) · uoms (หน่วย) ผ่าน /api/options",
    when: "ฟอร์มที่ต้องเลือกแท็กสินค้า ประเภท สี หน่วย แล้วอยากให้เพิ่ม/แก้ตัวเลือกได้ในที่เดียว (ใช้ที่ฟอร์มสินค้าใหม่หน้านับสต๊อก)",
    notWhen: "เลือกแท็กแบบไล่หมวดซ้าย-ขวา ใช้ tag-columns · กรองตารางด้วยแท็ก ใช้ tag-filter · แท็กคลังไฟล์ (asset_tags) ใช้ asset-tag-picker · เพิ่มหน่วยใหม่ทำที่ /master/uoms (ตัวนี้เลือก/รวม/เปลี่ยนชื่อหน่วยได้ แต่ไม่สร้างหน่วย)",
    doc: "option-manager.md",
    note: "สิทธิ์: สร้างใหม่ = products.edit · เปลี่ยนชื่อ/รวม/ลบ/ตั้งสี = products.options.manage (แอดมิน/ผู้จัดการ) · ประเภท = แท็กในกลุ่ม วัตถุดิบ / หมวดหมู่สินค้า",
  },
  {
    key: "real-employee-picker", label: "เลือกพนักงานจริง (HR)", code: "RealEmployeePicker", category: "pick",
    source: { path: "components/real-employee-picker" },
    what: "เลือกพนักงานจากตารางพนักงานจริงของ HR / เงินเดือน",
    when: "งาน HR เงินเดือน บันทึกงาน",
    notWhen: "คนที่ล็อกอินได้ (เซลส์ คนรับงาน ผู้อนุมัติ) ให้ใช้ UserPicker",
  },
  {
    key: "relation-picker", label: "เลือกข้อมูลที่ผูกกัน (ช่องอ้างอิง)", code: "RelationPicker", category: "pick",
    source: { path: "components/relation-picker" },
    what: "ช่องเลือกข้อมูลจากตารางอื่นแบบค้นหาได้ ใช้กับช่องที่ผูกตาราง (FK) ทั่วไป",
    when: "ช่องผูกตารางที่ยังไม่มี Picker เฉพาะ",
  },
  {
    key: "material-picker", label: "เลือกวัตถุดิบ", code: "MaterialPicker", category: "pick",
    source: { path: "components/material-picker" },
    what: "เลือกวัตถุดิบ/ชิ้นส่วน พร้อมรูปและสต๊อก · MaterialSearchPanel = เนื้อในค้นแบบเต็ม (การ์ดรูป + ปุ่มกรองแท็ก/คำค้น) ฝังในป๊อปอื่นได้",
    when: "BOM ขอซื้อวัตถุดิบ · ป๊อปเลือกวัสดุ Design Library (แท็บรายการ/ค้นทั้งหมด)",
  },
  {
    key: "image-search", label: "ค้นวัตถุดิบ/อะไหล่ด้วยรูป", code: "ImageSearchModal · ImageSearchPanel", category: "pick",
    source: { path: "components/image-search" },
    what: "กล้องสด (ค่าเริ่ม · LiveCameraSearch: ส่องในกรอบเขียว ถือนิ่ง ~1 วิค้นเอง · ภาพเดิมไม่ค้นซ้ำ · 30 วิไม่ขยับ = พักกล้อง · ปรับ/จำขนาดกรอบ · ไฟฉาย/สลับกล้อง · ไม่บันทึกรูป) หรือถ่าย/วาง/ลากรูป → โชว์วัตถุดิบที่หน้าตาใกล้ที่สุด 20 อันดับ (รูป · รหัส · % ความใกล้ · สต็อก) ให้เลือกเอง · กรองหมวดก่อนค้น · ไม่เจอ = ผูกรูปกับรหัส (ย้อนกลับได้) · โหมด scan โชว์ที่เก็บ",
    when: "ปุ่มกล้องในตัวเลือกวัตถุดิบ (MaterialPicker) และในช่องค้นของ SkuPicker ทุกหน้า · หน้าสแกนอะไหล่ /parts-scan",
    notWhen: "ค้นด้วยการพิมพ์รหัส/ชื่อ ใช้ MaterialPicker · หารูปซ้ำในชุดอัปโหลด ใช้ lib/image-similarity (dHash ฟรี ไม่เสียเงิน)",
  },
  {
    key: "material-quick-pick", label: "เลือกวัสดุสินค้าแบบย่อ (ชิป + ค้น + ใช้บ่อย)", code: "MaterialQuickPick", category: "pick",
    source: { path: "components/material-quick-pick" },
    what: "เลือกวัสดุของสินค้า (ตาราง product_materials) แบบย่อ: ที่เลือกแล้วเป็นชิป ✕ + แนะนำจากข้อมูลฝ่ายผลิต + ค้นหา + ใช้บ่อย + ดูทั้งหมด · คืน id ตามลำดับที่กด ไม่บันทึกเอง",
    when: "ป๊อปแทรกรายละเอียด (ขั้นวัสดุ) · ป๊อปให้ AI คิดรายละเอียด (ขั้นประเภท & จุดเด่น)",
    notWhen: "วัตถุดิบผลิต/ชิ้นส่วนที่มีสต๊อก ใช้ MaterialPicker · วัสดุตีราคา (design_price_items) ใช้ MaterialAddSelect",
  },
  {
    key: "material-quick-create", label: "เลือก + เพิ่มวัสดุตีราคาด่วน", code: "MaterialAddSelect · MaterialQuickCreate", category: "pick",
    source: { path: "components/material-quick-create", names: ["MaterialAddSelect", "MaterialQuickCreate", "useCanCreateMaterial"] },
    what: "ช่องค้นหาวัสดุตีราคา (design_price_items) ค้นไม่เจอ → \"＋ เพิ่มวัสดุใหม่\" เลือกชนิดวัสดุ + เตือนชื่อคล้ายที่มีอยู่แล้ว → สร้างแล้วเลือกให้ทันที · ไม่มีสิทธิ์ products.create = ค้นเลือกอย่างเดียว · ส่วนไม่ใช่หน้าจอ lib/material-quick-create (similarMaterials · createDesignMaterial ใบงานออกแบบใช้ด้วย)",
    when: "แผงชิ้นในสตูดิโอแพทเทิร์น (กระดาน + แกะจากรูป · วัสดุที่ AI อ่านได้แต่ไม่มีในรายการ) · ที่ไหนก็ได้ที่ต้องเลือกวัสดุตีราคาแล้วอยากเพิ่มตัวใหม่ทันที",
    notWhen: "วัตถุดิบ/SKU จริงที่ต้องผ่านอนุมัติ → MaterialRequestForm · เลือกวัตถุดิบในสูตร BOM (มีรูป/สต๊อก) → MaterialPicker",
    doc: "material-quick-create.md",
  },
  {
    key: "parts-cart-modal", label: "เพิ่มอะไหล่ · ซิป · เทป แบบตะกร้า (+ ชุดอะไหล่)", code: "PartsCartModal · lib/parts-cart", category: "pick",
    source: { path: "components/parts-cart-modal", names: ["PartsCartModal"] },
    what: "ป๊อปเลือกวัสดุตีราคาเฉพาะกลุ่มนับชิ้น/ตามยาว (อะไหล่ ซิป เทป) แบบช้อปปิ้ง: ตาราง ↔ การ์ด (จำต่อคน) · ใส่ตะกร้า ปรับจำนวน/ยาวต่อเส้น → ลงตารางทีเดียว (ตัวเดียวกันบวกเข้าบรรทัดเดิม) · ชุด (design_price_items.set_items) ถามหัวซิป/หางซิปให้ติ๊ก · เพิ่ม (MaterialQuickCreate) / แก้ชื่อ-ราคา-หน่วย / เอาออก (ปิดใช้งาน) / ตั้งชุด ผ่าน API กลาง master-v2",
    when: "ตารางตีราคาที่อยากลงอะไหล่หลายตัวพร้อมกัน — ใบงานออกแบบ (ปุ่ม เพิ่มอะไหล่)",
    notWhen: "วัสดุชิ้นตัด/ผ้าที่มีขนาด → ช่องวัสดุในตาราง / MaterialAddSelect · ซิปตามขอบบนกระดานแพทเทิร์น → TrimsModal",
    doc: "parts-cart.md",
  },
  {
    key: "mo-picker", label: "เลือกใบสั่งผลิต", code: "MoMultiPickerModal", category: "pick",
    source: { path: "components/mo-picker" },
    what: "ป๊อปเลือกใบสั่งผลิตได้หลายใบ ค้นหา/กรองได้",
  },
  {
    key: "platform-order-picker", label: "เลือกออเดอร์ออนไลน์ (ศูนย์ออเดอร์)", code: "PlatformOrderPicker", category: "pick",
    source: { path: "components/platform-order-picker" },
    what: "ป๊อปเลือกออเดอร์ Shopee/Lazada/TikTok/LINE/เว็บ — ออเดอร์ที่ลูกค้าเขียนหมายเหตุขึ้นก่อน ค้นได้ แล้วคืนช่องทาง/ลูกค้า/สินค้า/หมายเหตุไปเติมฟอร์ม",
    when: "ฟอร์มที่ผูกกับออเดอร์ออนไลน์ เช่น คำสั่งพิเศษ ซ่อม/คืน รอของ",
    notWhen: "เลือกใบสั่งขายในระบบ (SO) หรือใบสั่งผลิต (mo-picker) · ออเดอร์จากเมลไม่อยู่ในรายการ",
  },
  {
    key: "mo-create", label: "ป๊อปสร้างใบสั่งผลิตใหม่", code: "MoCreateModal", category: "popup",
    source: { path: "components/mo-create" },
    what: "ป๊อปเดียวสำหรับสร้างใบสั่งผลิต (ยิง POST /api/mo — เลขใบ/กางสูตร/audit ฝั่งเซิร์ฟเวอร์) · ใบเดียว หรือ เพิ่มหลายรายการ/วางจาก Excel · ส่วนใบสั่งขาย (MoSoLinkSection — งานลูกค้าต้องผูก) · ด้านบนมีรายการใบสั่งขายที่ยังเปิดผลิตไม่ครบ (GET /api/mo/so-pending) ติ๊กหยิบมาสร้างได้ ติ๊กหลายรายการ = สร้างหลายใบ แต่ละใบผูกรายการของตัวเอง · รายการไม่มีรหัสเลือกรหัสในแถว = บันทึกกลับเข้าใบสั่งขาย",
    when: "ทุกปุ่ม \"สร้างใบสั่งผลิต\" (หน้าใบสั่งผลิต · บอร์ดจ่ายงาน · หน้าใหม่ที่อยากสร้าง MO)",
    notWhen: "แก้ใบที่มีแล้ว (ฟอร์มใหญ่ในหน้าใบสั่งผลิต) · เปิดใบผลิตทั้งใบสั่งขายทีเดียว → ปุ่มเปิดใบสั่งผลิตในหน้าใบสั่งขาย (open-mo) · เลิกผูกใบผลิตกับใบสั่งขาย → ปุ่ม \"เลิกผูก\" ในหน้าใบสั่งขาย",
  },
  {
    key: "order-detail-drawer", label: "drawer ออเดอร์ร้านออนไลน์ (พร้อมกำไร)", code: "OrderDetailDrawer · OrderDetailView · OrderProfitSection", category: "popup",
    source: { path: "app/master/platform-orders/order-detail-drawer" },
    what: "กดออเดอร์แล้วเปิดลิ้นชักข้างขวา (มือถือเต็มจอ): ข้อมูล · สินค้ามีรูป · วงกลมกำไร (ร้านหัก/ต้นทุน/ค่าแพ็ก/กำไร · ขาดทุนมีเส้นแดง · ยังไม่รู้เป็นลายเส้น) · ร้านหักแยกหมวด + ป้าย จริง/ประมาณ/ยังไม่รู้/รอตัดรอบ · ต้นทุนและกำไรต่อรายการ + กรอกต้นทุนที่ขาด (ย้อนกลับได้) · การชำระเงิน · ประวัติ · ปุ่มจัดการออเดอร์ · ปุ่มก่อนหน้า/ถัดไป + ลูกศร ↑↓ · กำไร = GET /api/platform-profit/order (สูตรเดียวกับหน้ากำไร lib/order-profit-one)",
    when: "ทุกที่ที่กดออเดอร์ร้านออนไลน์ (platform_orders) แล้วอยากดูรายละเอียด — ศูนย์ออเดอร์ · แดชบอร์ดช่องทางขาย · หน้ากำไร-ขาดทุน · ส่ง ids ของรายการมาด้วยเพื่อให้เลื่อนก่อนหน้า/ถัดไปได้",
    notWhen: "ใบสั่งขายของระบบขายส่ง (sales orders) · ห้ามเขียนลิ้นชักออเดอร์เองในหน้าใหม่ · ต้นทุน/กำไรตัดที่ server ตามสิทธิ์ products.cost.view อยู่แล้ว ไม่ต้องซ่อนเองในหน้า",
  },

  {
    key: "so-order-read-view", label: "หน้าสถานะใบสั่งขาย (อ่านอย่างเดียว)", code: "SoOrderReadView · soOrderStatusChip", category: "feature",
    source: { path: "components/so-order-read-view" },
    what: "หัวใบเป็นตัวหนังสือ + แถบความคืบหน้า 5 ขั้น (กดกรอง) + ตารางรายการมีรูป/ส่งแล้ว/นัดส่ง/สถานะใบผลิต + จัดกลุ่มตามรุ่น + เตือนยังไม่ผูก/จำนวนไม่ตรง + ปุ่มต่อรายการ (ผูกใบที่มี/เปิดใบใหม่/เลิกผูก) ตามที่หน้าแม่ส่ง · hidePrices = ซ่อนราคา/ยอดเงินทั้งหมด · 2 ภาษา",
    when: "ทุกที่ที่โชว์ใบสั่งขาย (so_orders) แบบอ่าน — ป๊อปในหน้า /sales/orders · ลิ้นชักใบสั่งขาย (so-order-drawer)",
    notWhen: "ฟอร์มแก้ใบ → SOLineEditor ในหน้า /sales/orders · ใบขาย/บิล (erp_playground_sales_orders) เป็นคนละระบบ · ห้ามซ่อนราคาเองฝั่งหน้าจอ — คนไม่มีสิทธิ์ API ตัดให้แล้ว (lib/so-price-access)",
  },
  {
    key: "so-order-drawer", label: "ลิ้นชักดูใบสั่งขาย", code: "SoOrderDrawer", category: "popup",
    source: { path: "components/so-order-drawer" },
    what: "ส่ง orderId → ลิ้นชักขวา (มือถือ = แผ่นเต็มจอ ปัดลงปิด) โชว์ SoOrderReadView จาก GET /api/so-orders/[id] · ปุ่มเปิดหน้าเต็ม (/sales/orders?open=) · พิมพ์ใบเช็กสถานะ · ผูกใบสั่งผลิตที่มี (ย้อนกลับได้) / เปิดใบใหม่ต่อรายการ (สิทธิ์ so.create · audit ฝั่ง API) · ไม่มีสิทธิ์ดูราคา = ซ่อนราคา",
    when: "หน้าอื่นที่มีเลขใบสั่งขายแล้วอยากให้กดดูสถานะใบโดยไม่ออกจากหน้า — แดชบอร์ดผลิต /master/production-home",
    notWhen: "ในหน้า /sales/orders เอง (มีป๊อปเต็มของหน้า) · ห้ามสร้างหน้าดู/ลิ้นชักใบสั่งขายตัวที่ 2",
  },

  {
    key: "so-doc-path", label: "เส้นทางเอกสารใบสั่งขาย (แถบ 6 ช่อง + แผง)", code: "SoDocPathStrip · SoDocPathPanel · useSoDocPaths", category: "feature",
    source: { path: "components/so-doc-path" },
    what: "เสนอราคา → สั่งขาย → สั่งผลิต → ซื้อวัตถุดิบ → ส่งของ → วางบิล/ใบขาย · สี เสร็จ/กำลังทำ/ติดปัญหา/ยังไม่ถึง · คิดที่ lib/so-doc-path (+ lib/so-doc-path-server รวบรวมเป็นชุด) ผ่าน GET /api/so-orders/path?ids= · แผงมีเลขเอกสารกดเปิด + ปุ่มทำขั้นต่อไป (ผู้เรียกส่งฟังก์ชันเดิมของโมดูลมาทาง actions) · ไม่มียอดเงิน",
    when: "ที่ไหนก็ตามที่อยากรู้ว่าใบสั่งขายค้างอยู่ขั้นไหน — ตาราง /sales/orders (แถบ + ตัวกรองค้างขั้น) · ป๊อปใบ · ลิ้นชัก SoOrderDrawer (แดชบอร์ดผลิต)",
    notWhen: "ขั้นของรายการ/ชุดในใบ (รอเปิดผลิต → ส่งแล้ว) ใช้ lib/so-order-stage · ห้ามคิดสีขั้นเองในหน้า",
    doc: "so-doc-path.md",
  },

  {
    key: "produce-now", label: "ปุ่มสั่งผลิตด่วน (จำนวนแนะนำ)", code: "ProduceNowButton · ProduceNowModal", category: "feature",
    source: { path: "components/produce-now" },
    what: "ปุ่ม \"สั่งผลิต\" ข้างสินค้าใกล้หมด (เฉพาะแอดมิน · เฉพาะตัวที่ผลิตเอง) → ป๊อปบอกยอดบนร้าน/ขาย 30 วัน + จำนวนแนะนำ (สูตรเดียวกับหน้าแนะนำสั่ง lib/reorder · เร่งยอด 14 วัน · ตัวคูณเทศกาล) → สร้างใบสั่งผลิตจริงทันที (POST /api/reorder/produce → /api/mo · audit) · มีใบผลิตค้าง = โชว์ \"ผลิตอยู่ MO-…\" แทนปุ่ม + เตือนซ้ำ · แจ้งผลมีปุ่ม \"ยกเลิกใบ\" 15 วิ (ยกเลิกแบบเก็บไว้)",
    when: "การ์ด/ตารางที่โชว์สินค้าใกล้หมดแล้วอยากให้แอดมินสั่งผลิตได้ในคลิกเดียว — แดชบอร์ดช่องทางขาย · หน้าสินค้าที่ขายได้ (ข้อ 2.6)",
    notWhen: "สร้างใบสั่งผลิตทั่วไป/หลายรายการ/ผูกใบสั่งขาย → MoCreateModal (components/mo-create) · สินค้าที่ซื้อมาขาย (ปุ่มซ่อนเอง) · ห้ามคิดจำนวนแนะนำเองในหน้า ใช้ produceInfo/fillQty ใน lib/reorder",
    doc: "reorder.md",
  },
  {
    key: "charts", label: "กราฟกลาง (เส้น · แท่งซ้อน · แท่งนอน · โดนัท · แท่ง+เส้น)", code: "LineCompareChart · StackedBarChart · HBarChart · DonutChart · BarLineChart", category: "layout",
    source: { path: "components/charts" },
    what: "กราฟ SVG/HTML ล้วน ไม่ต้องลง library หน้าตาเดียวกัน · กว้างตามกล่องจริง (มือถืออ่านง่าย) · ชี้/แตะ = กล่องบอกค่า · แอนิเมชันครั้งแรก (เคารพ reduced motion) · เส้นเทียบหลายช่วง / แท่งตั้งซ้อนแยกกลุ่ม / แท่งนอนจัดอันดับมีรูป / โดนัทสัดส่วนกดได้ / แท่ง+เส้นเฉลี่ย",
    when: "ทุกกราฟใหม่ในแดชบอร์ด/รายงาน — แดชบอร์ดช่องทางขาย · หน้าสินค้าที่ขายได้",
    notWhen: "แท่งตั้งชุดเดียวเฉย ๆ → SimpleBarChart (components/bar-chart) · ห้ามเขียนกราฟ SVG เองในหน้า · ห้ามลง npm chart library เพิ่มโดยไม่ถามเจ้าของ",
    doc: "charts.md",
  },
  {
    key: "auto-rotate-tabs", label: "แท็บสลับเอง (ฉายจอ/ทีวี)", code: "AutoRotateTabs", category: "layout",
    source: { path: "components/auto-rotate-tabs" },
    what: "การ์ดแท็บที่สลับแท็บถัดไปเองทุก 5/10/15 วิ (เลือกได้ จำในเครื่อง) วนกลับ · แถบนับถอยหลัง + ปุ่มหยุด/เล่น · ชี้เมาส์ = พัก · กดกราฟ/กดแท็บเอง = หยุดจนกดเล่นต่อ · ไม่สลับเองเมื่อเครื่องตั้งลดการเคลื่อนไหวหรือซ่อนแท็บ · ปุ่มขยายเต็มจอ (Esc ย่อ) · แท็บใช้ ScrollTabs",
    when: "การ์ดที่รวมกราฟ/ตัวเลขหลายมุมมองให้ดูวนเอง เช่น แดชบอร์ดช่องทางขาย · จอทีวีโรงงาน",
    notWhen: "แท็บที่มีฟอร์มกรอกข้อมูล (สลับเองแล้วงานหาย) · แท็บธรรมดาที่ผู้ใช้กดเอง → ScrollTabs · เลือก 1 อย่างจากการ์ดมีภาพ → Carousel",
    doc: "auto-rotate-tabs.md",
  },
  {
    key: "tv-dashboard", label: "จอทีวีโรงงาน (วาดจอ + ตัวเล่น + ตัวจัดจอลากวาง)", code: "TvStage / TvScreenView / TvKiosk / TvLayoutEditor", category: "layout",
    source: { path: "components/tv-dashboard/screen" },
    what: "จอสถานะแผนกขนาด 1920×1080 ย่อพอดีกรอบ · ตาราง 16×9 ช่อง วางกล่อง ตัวเลข/กราฟ/รายการ/ปฏิทิน/พร้อม-ไม่พร้อม/นาฬิกา/ข้อความ/นับถอยหลัง/รูป · ข้อมูลจาก STATUS_SOURCES ชุดเดียวกับ /status · ตัวเล่น (kiosk) วนแผนก รีโมต กลางคืน กันจอค้าง เสียง แถบแดง · หัวจอกลาง TvTopBar (top-bar.tsx ค้างทุกจอ เลือกชิ้นได้ที่ TvSettings.head) · ตัวจัด (editor) ลากวาง/ปุ่มลูกศร ร่าง-เผยแพร่-เวอร์ชัน",
    when: "จอที่ฉายค้างให้คนดูจากไกล (ทีวีโรงงาน /tv · ดูตัวอย่าง /admin/tv · จัดจอ /admin/tv/editor) · อยากได้จอใหม่ที่วางกล่องเองได้",
    notWhen: "แดชบอร์ดที่คนกดใช้งานบนคอม/มือถือ → หน้า /status หรือ AutoRotateTabs · ห้ามให้ทีวีเขียนข้อมูล (โทเคนอ่านอย่างเดียว)",
    doc: "tv-kiosk.md",
  },
  {
    key: "sound-slot", label: "ช่องเสียงตั้งได้ (อัด/อัป/ความดัง/ย้อนกลับ)", code: "SoundSlotRow / putSoundSlot / playBuffer", category: "input",
    source: { path: "components/sound-slot/index" },
    what: "แถวตั้งเสียง 1 ช่อง: ▶ ฟัง · อัปไฟล์ mp3/wav/ogg · อัดจากไมค์ · ความดัง 0–150% · คืนค่าเดิม · ย้อนเสียงก่อนหน้า · แจ้งผลมีปุ่มย้อนกลับ · แปลงเป็น WAV โมโนตัดเงียบหัว (ยาวสุดตั้งได้) · ฝั่งเซิร์ฟเวอร์ lib/sound-slot-server อ่าน/บันทึก + ลงประวัติ · ตัวเล่น components/sound-slot/player (AudioContext ตัวเดียว)",
    when: "ที่ไหนก็ได้ที่ให้หัวหน้าตั้งเสียงเอง — สถานีแพ็ค (packing_sounds · 2 วิ) · ทีวีโรงงาน (erp_tv_sounds · 5 วิ) · ตารางใหม่ต้องมีคอลัมน์ชุดเดียวกัน",
    notWhen: "เสียงสังเคราะห์ที่ไม่ต้องเก็บ → playTone ใน player · ไฟล์เสียง/วิดีโอยาว → ระบบไฟล์แนบ",
    doc: "tv-kiosk.md",
  },
  {
    key: "po-create-modal", label: "ป๊อปเปิดใบสั่งซื้อ (PO) ใหม่", code: "PoCreateModal", category: "popup",
    source: { path: "app/purchasing/po-list/create-modal" },
    what: "สร้างใบสั่งซื้อเองไม่ต้องผ่านใบขอซื้อ · เลือกร้าน (เดาสกุลหยวนจากร้านจีน) · เพิ่มสินค้าจากตัวเลือก SKU · บริษัท · กำหนดรับ · กรอกไว้ให้ได้ (initialSeller / initialLines / initialNote / initialCurrency) ผู้ใช้ตรวจแก้ก่อนบันทึก · บันทึกผ่าน /api/purchasing/po-manual (เลขเอกสารกลาง · สิทธิ์ products.edit)",
    when: "ปุ่มสั่งซื้อทุกที่ที่ต้องได้ PO ตรง — หน้ารายการใบสั่งซื้อ · หน้ารายละเอียดคู่ค้า · การ์ดสต๊อกใกล้หมดในแดชบอร์ดช่องทางขาย",
    notWhen: "ขอซื้อเข้าตะกร้าเพื่อรออนุมัติ → PrCreateModal · ระบบเก่า /purchase-orders (ตารางคนละชุด ห้ามใช้)",
    doc: "po-create-modal.md",
  },
  // ───────── รูปและไฟล์ ─────────
  {
    key: "asset-picker", label: "เลือกรูปจากคลังกลาง", code: "AssetPicker", category: "file",
    source: { path: "components/asset-picker" },
    what: "เปิดคลังรูป/วิดีโอแล้วเลือกมาใช้ ไม่ต้องอัปโหลดซ้ำ · มีแท็บ SAMPLE Images (อัลบั้มรูปตัวอย่างประจำแบรนด์ หน้าตาเดียวกับหน้า /tasks/samples) · แท็บ ⏱ ใช้ล่าสุด (30 รูป จำในเครื่อง) · เลือกหลายรูปโชว์เลขลำดับตามที่คลิก",
    when: "ทุกช่องรูปที่น่าจะมีรูปในคลังอยู่แล้ว",
  },
  {
    key: "model-picker", label: "เลือกโมเดล 3D จากคลังโมเดลกลาง", code: "ModelPicker", category: "file",
    source: { path: "components/model-library/picker" },
    what: "ป๊อปอัปเลือกโมเดล 3D ตัวเดียวใช้ทุกหน้า 3D · ค้นหา ใช้ล่าสุด หมวด อัปโหลดใหม่ (แยกชิ้น+ย่อรูปพื้นผิวให้) · ได้ไฟล์ .glb + ขนาดจริง (ซม.) ที่ตั้งในคลัง · มือถือเป็นแผ่นเลื่อนขึ้น",
    when: "ทุกหน้าที่ให้ผู้ใช้หยิบโมเดล 3D มาวาง (คลัง 3D · แอปจัดร้าน · สตูดิโอแอนิเมชัน)",
    notWhen: "เลือกรูป/วิดีโอ → AssetPicker · จัดการคลัง (แก้/ลบ) → หน้าคลังไฟล์กลาง → โมเดล 3D (components/model-library)",
    doc: "models3d-library.md",
  },
  {
    key: "vector-splitter", label: "แยกชิ้นจากไฟล์ออกแบบเป็น PNG (.ai/.eps/.pdf/.svg → เลือกชิ้น → อัลบั้ม)", code: "VectorSplitterModal · lib/vector-split · lib/eps-convert", category: "file",
    source: { path: "components/vector-splitter" },
    what: "โยนไฟล์เวกเตอร์ที่มีหลายชิ้นในแผ่นเดียว → หาชิ้นอัตโนมัติจากช่องว่าง (ลบพื้นขาวได้) → ติ๊ก/รวม/แยก/ลากกรอบเอง/ย้อน Ctrl+Z → ตั้งชื่อ heart_01… → PNG พื้นใส 512/1024/2048/เท่าจริง 300 DPI + ขอบใส → เข้าอัลบั้ม · ไฟล์ต้นฉบับเก็บในคลังและผูกทุกชิ้น (assets.source_asset_id) หน้ารายละเอียดโชว์ \"แยกมาจากไฟล์ + ชิ้นพี่น้อง\" (SplitFamily)",
    when: "ตัดสติกเกอร์/ไอคอน/ลายเส้นจากไฟล์ชุด .ai .pdf .svg เป็นรูปแยก (ปุ่ม ✂️ ในคลังไฟล์ · ลากไฟล์ออกแบบวางหน้าคลัง)",
    notWhen: "รูป JPG/PNG ธรรมดา → ImageCropPicker · ต้องการเส้นตัด/ขนาดบล็อกพิมพ์ → block-print",
    doc: "vector-splitter.md",
    note: "✂️ รอบ 5 (2026-12-06): เลือกไฟล์ต้นทางจากคลัง (AssetPicker splitSources · หลายไฟล์เป็นคิว · ค่าตั้งตามไปไฟล์ถัดไป) · ปุ่มแยกชิ้นในรายละเอียด/แถบล่าง · โหลด Drive ทีละ 4MB · ย่อขนาด px/ซม./% (lib/split-size ชั่วคราว รอรวมตัวคำนวณขนาดกลาง) · PNG Artwork ผูก source_asset_id + อัป Google Drive แบรนด์›ชิ้นจากไฟล์ออกแบบ›ชื่อไฟล์ (lib/split-pieces-server · ลองใหม่อัตโนมัติ) · ลบทั้งชุดย้อนได้ · 📄 .psd (2026-11-29 เจ้าของเลือกข้อ 1,2,3,5) = ตัวนี้เปิด components/psd-splitter เอง: เลือกเลเยอร์ · กลุ่มรวม/แยก · PNG ตัดขอบเข้าอัลบั้มย่อยชื่อไฟล์ · AssetPicker ส่ง onPlaceLayout = วางลงงานตามตำแหน่งเดิม + เลเยอร์ล่างเป็นพื้น (ตัวออกแบบการ์ด) · ตัวอ่าน ag-psd ใน public/vendor (MIT ~1MB) · ตรรกะ lib/psd-layers · เจ้าของเลือกจาก widget 2026-11-27 (ข้อเสนอ 1 ตั้งชื่ออัตโนมัติ · 2 ลบพื้นขาว · 3 มาจากไฟล์ไหน · 6 ลากรูปลงอัลบั้มย่อย) · ไฟล์ต้นฉบับ >4MB เก็บเป็นภาพรวมแผ่นแทน (Vercel รับ ≤4.5MB) · .eps แปลงด้วย Ghostscript wasm ใน public/vendor (AGPL · โหลดตอนใช้ ~16MB) เจ้าของสั่ง 2026-11-27",
  },
  {
    key: "vector-handoff", label: "ส่งงานเข้าตัวแก้ไข Vector แล้วรับกลับเมื่อบันทึก", code: "startVectorHandoff · onHandoffResult · publishHandoffResult (lib/vector-editor/handoff)", category: "file",
    source: { path: "lib/vector-editor/handoff", names: ["startVectorHandoff", "onHandoffResult", "publishHandoffResult", "readVectorHandoff", "findHandoffFile"] },
    what: "หน้าอื่นส่ง SVG เข้าคลัง Vector (กุญแจต้นทางซ้ำ = งานเดิม) แล้วเปิดตัวแก้ไข · ตัวแก้ไขโชว์แถบ “ส่งมาจาก …” + ลิงก์กลับ · กดบันทึก = ส่ง SVG กลับหน้าผู้ส่งข้ามแท็บ (BroadcastChannel + localStorage · ค้างได้ 7 วัน)",
    when: "อยากให้ผู้ใช้แก้รูปทรงด้วยเครื่องมือเต็มของตัวแก้ไข (ปากกา/แก้จุด) แล้วเอาผลกลับไปใช้ที่หน้าเดิม — เช่น สร้างฟอนต์เอง “แก้เส้นใน Editor”",
    notWhen: "แค่เปิดไฟล์จากที่อื่นเข้าคลัง Vector โดยไม่ต้องรับกลับ → ทะเบียนเปิดด้วย (lib/open-with) · ไฟล์หลายหน้า (PDF) ไม่ส่งกลับ",
    doc: "vector-handoff.md",
  },
  {
    key: "image-tracer", label: "แปลงรูปเป็นเส้นเวกเตอร์ (ขาวดำ/หลายสี · vtracer ในเบราว์เซอร์)", code: "traceImage · traceRaster (lib/vector-editor/trace-color) · traceInBackground (lib/vector-editor/trace-run · Web Worker + ยกเลิก) · lib/vector-editor/trace", category: "file",
    source: { path: "lib/vector-editor/trace", names: ["traceImage", "parsePathD", "normalizeWinding"] },
    what: "รูปพื้นขาวหมึกดำ → เส้นโค้ง (contours: M/L/Q/C) + SVG · ทำในเครื่องผู้ใช้ ไม่เสียค่าบริการ · มีตัวช่วย อ่าน path d (คำสั่งครบ) · กรอบ · ย่อ/ย้าย · กลับทิศขอบนอก/รู (เตรียมทำฟอนต์)",
    when: "ต้องการเส้นจากรูปสแกน/รูป AI — สร้างฟอนต์เอง (/design/vector/font-creator) · หน้าแปลงรูปเป็นเส้น (/design/vector/trace · หลายสี/พรีเซ็ต/เตือนคุณภาพ = traceRaster)",
    notWhen: "ภาพถ่ายจริง (ได้ผลไม่ดี) · แยกชิ้นจากไฟล์เวกเตอร์ที่เป็นเส้นอยู่แล้ว → vector-splitter · ลอกเส้นรอบชิ้นแพทเทิร์นกระดาษเป็นหน่วย ซม. → lib/pattern-trace (คนละงาน: ได้รูปทรงตัววาดแพทเทิร์น ไม่ใช่ SVG)",
    doc: "font-creator.md",
    note: "vtracer 0.1.2 (MIT) อยู่ public/vendor/vectortracer-0.1.2 โหลดตอนใช้ (~200KB wasm) · เทสต์ตั้ง __VTRACER_URL__/__VTRACER_WASM__ · R-E 2026-12-09 · เซสชัน 8: lib/vector-editor/trace-color = เตรียมภาพไม่ใช้ AI (ย่อ/ขยาย/median/ลบพื้น) + หลายสี (k-means → ซ้อนชั้นไม่มีรอยแตก) + พรีเซ็ต + เตือนคุณภาพ · potrace ไม่ใช้ (GPL · เจ้าของเลือก vtracer)",
  },
  {
    key: "asset-recolor", label: "เปลี่ยนสีรูปในคลัง → สำเนาใหม่ (ทีละสีจากเวกเตอร์ / สีเดียวทั้งชิ้น)", code: "AssetRecolorModal · lib/svg-recolor · /api/assets/vector · lib/brand-swatches", category: "file",
    source: { path: "components/asset-recolor" },
    what: "รูปที่มีเวกเตอร์คู่ (assets.vector_key · ตัวแยกชิ้นเก็บ SVG ให้) = เปลี่ยนทีละสี (พื้น/เส้น/จุด) + ทาสีเดียวทั้งชิ้น · PNG ธรรมดา = ทาสีเดียวคงความโปร่งใส · ปุ่มสีแบรนด์ · บันทึก = PNG + SVG ชุดใหม่ผูกกลับไฟล์ต้นทาง (source_asset_id) · ย้อนกลับจากแจ้งผล (ลงถังขยะ) · lib/svg-recolor = หาสี/แทนสี/ตัดสคริปต์ (ใช้ร่วมกับตัวออกแบบการ์ดที่เปลี่ยนสีชิ้นบนการ์ดโดยไม่สร้างสำเนา)",
    when: "เปลี่ยนสีสติกเกอร์/ไอคอน/ลายเส้นในคลังให้เป็นสีแบรนด์อื่น (ปุ่ม 🎨 เปลี่ยนสี หน้ารายละเอียดไฟล์)",
    notWhen: "ปรับแสง/ตัด/หมุนรูปถ่าย → ImageCropPicker · ลงสีชิ้นส่วนสินค้าตามตัวเลือก → product-configurator (recolor_slot)",
    doc: "vector-splitter.md",
    note: "เจ้าของเลือกแบบ A (PNG + SVG คู่) + ข้อเสนอ 1, 2, 3, 5 จาก widget 2026-11-27 · .ai/.pdf/.eps → SVG ด้วย MuPDF wasm ใน public/vendor/mupdf-1.27.0 (AGPL · โหลดตอนใช้ ~10MB) · ColorPicker/ColorInput รับ swatches (สีลัด) แล้ว",
  },
  {
    key: "album-picker", label: "เลือกอัลบั้มคลังไฟล์ (ค้นได้ · โชว์อัลบั้มแม่ · ย่อเกิน 6)", code: "AlbumMultiPicker · AlbumSelect · AlbumTree · lib/album-options", category: "pick",
    source: { path: "components/album-picker" },
    what: "เลือกอัลบั้มหลายอัน (ชิปเฉพาะที่เลือก + ปุ่ม \"+ เพิ่มอัลบั้ม\") หรืออันเดียว (แทน select ยาว) · ค้นชื่อหรือชื่อแม่ได้ ไม่ต้องตรงเป๊ะ · ทุกอันโชว์เส้นทางแม่ (\"SAMPLE … › Product 012 › Version 2\") · ใช้ล่าสุดขึ้นบน · กลุ่ม SAMPLE ยุบตามแบรนด์ กางทีละชั้น · รายการไหนเกิน 6 อัน = โชว์ 6 + \"ดูอีก N\" · AlbumTree = ต้นไม้เดียวกันให้แถบข้างวาดแถวเอง",
    when: "ทุกช่องที่เลือก/กรองอัลบั้มของคลังไฟล์ (รายละเอียดไฟล์ · เพิ่ม Artwork · ลงหลายไฟล์ · สแกน Drive · เพิ่มเข้าอัลบั้ม · อัปโหลด · ตัวกรองใน AssetPicker · แถบซ้ายคลังไฟล์)",
    notWhen: "เลือกอัลบั้ม SAMPLE แบบเห็นรูปปก → SampleAlbumPickerModal · อัลบั้มหน้า Contents → แถบ Contents ของมัน",
    doc: "album-picker.md",
    note: "เจ้าของเลือกจาก widget 2026-11-19 (ชิป + ค้น + เส้นทางแม่ · ข้อเสนอ 1-5) · ข้อมูลแม่/กลุ่มมาจาก /api/assets/collections (parent_id + group) · CollectionMultiSelect ในคลังไฟล์ = ตัวห่อที่สร้างอัลบั้มใหม่",
  },
  {
    key: "image-input", label: "ช่องรูปเดี่ยว", code: "ImageInput", category: "file",
    source: { path: "components/image-input" },
    what: "อัปโหลดรูป 1 รูป + ดูตัวอย่าง + ลบ",
    when: "ช่องรูปเดี่ยว เช่น โลโก้ รูปปก",
  },
  {
    key: "logo-picker", label: "โลโก้แอป/บริการ + ตัวหาโลโก้", code: "AppLogo · LogoPicker", category: "file",
    source: { path: "components/logo-picker", names: ["AppLogo", "LogoPicker"] },
    what: "AppLogo โชว์โลโก้ (ลิงก์รูป หรือรูปที่อัปขึ้นคลัง) ไม่มีก็เป็นตัวอักษรแรกบนพื้นสี · LogoPicker เดาเว็บจากลิงก์/ชื่อ แล้วให้เลือกไอคอนจากเว็บ วาง/ลาก/อัปรูปเอง หรือค้น Google รูป",
    when: "อะไรที่มีชื่อ + เว็บ แล้วอยากมีโลโก้ เช่น แอป subscription ร้านค้า แพลตฟอร์ม",
    notWhen: "รูปสินค้า/รูปงานหลายรูป ให้ใช้ ImageAttach หรือ ImageManager",
  },
  {
    key: "image-attach", label: "แนบรูปหลายรูป", code: "ImageAttach", category: "file",
    source: { path: "components/image-attach" },
    what: "แนบรูปหลายรูป: ลากวาง วาง (Ctrl+V) หรือเลือกไฟล์ ย่อขนาดให้ · มือถือมีปุ่มถ่ายรูป (PhotoCapture) · ปุ่ม “เลือกจากคลังรูป” ในตัว (AssetPicker · ป้ายแนบแล้ว · จำอัลบั้มล่าสุดต่อจุด · usage = บันทึกถูกใช้ที่ไหน · library={false} ซ่อนปุ่ม)",
    when: "คอมเมนต์ งาน โน้ต ที่แนบรูปได้หลายรูป",
  },
  {
    key: "upload-resize", label: "ขนาดรูปตอนอัปโหลด (ตั้งค่าแยกจุด)", code: "useUploadResize", category: "file",
    source: { path: "components/upload-resize", names: ["useUploadResize", "useImageUploadRule", "ResizeToggle", "ImageUploadRulesPanel"] },
    what: "อ่านกฎย่อรูปของแต่ละจุด (ย่อ / ไม่ย่อ / ถามทุกครั้ง · ขนาด px · คุณภาพ JPG) ที่แอดมินตั้งใน /master/storage-rules?tab=image + สวิตช์ “ย่อ | ต้นฉบับ” ให้ผู้ใช้เลือกเฉพาะรอบนี้ · applyResize / fitOriginal ย่อหรือลดไฟล์ให้พอดีเพดานส่ง ~4 MB",
    when: "ช่องอัปรูปที่ย่อรูปก่อนส่ง — ห้ามตั้งขนาดย่อตายตัวเองในช่องใหม่ ให้เพิ่มจุดใน lib/image-upload-rules.ts แล้วใช้ useUploadResize",
    notWhen: "ไฟล์งานใหญ่ที่ไม่ใช่รูปเว็บ (AI/PSD) → DriveUploadBox · กล้องมือถือมีตัวย่อของมันเอง (PhotoCapture)",
    doc: "image-upload-rules.md",
  },
  {
    key: "photo-capture", label: "ถ่ายรูปจากมือถือ/กล้อง", code: "PhotoCapture", category: "file",
    source: { path: "components/photo-capture" },
    what: "มือถือ: ปุ่ม ถ่ายรูป (เปิดกล้องตรง) + เลือกจากคลัง + กล้องในเว็บมีเส้นกริด · ถาดตรวจรูปก่อนใส่ (ถ่ายต่อเนื่อง · ครอป/หมุน · ดัดรูปเอียงให้ตรง 4 มุม · ลบแล้วย้อนกลับได้) · ย่อรูป ≤2400px ก่อนส่ง · PC มีเว็บแคม = ลิงก์เล็ก",
    when: "ช่องอัปรูปที่คนอาจกดจากโทรศัพท์ — เสียบแล้วในช่องอัปของกลาง (ImageAttach · ImageInput · FileInput · FileMultiInput · SlipPicker · SellerBillIntake ฯลฯ) + หน้างาน (โอนเงินจีน ใบจดผลงาน แจ้งปัญหา แพ็ค ฯลฯ) · หน้าเดิมที่มีปุ่มเลือกรูปเอง → วาง CameraButton ข้างปุ่ม",
    notWhen: "ไม่อัปโหลดเอง — ผู้เรียกอัปตามทางเดิม · ไฟล์งานใหญ่ (AI/PSD) → DriveUploadBox · เลือกรูปที่มีในคลัง R2 → AssetPicker",
    doc: "photo-capture.md",
  },
  {
    key: "image-manager", label: "จัดการรูปสินค้า", code: "ImageManager", category: "file",
    source: { path: "components/image-manager" },
    what: "อัปโหลด จัดเรียง ตั้งรูปหลัก ซูมเมื่อชี้",
    notWhen: "ต้องการแค่รูปย่อ (ตาราง/ตัวเลือก) → ใช้ ImageThumbnail จาก components/image-manager/thumbnail (เบา) · ตัวนี้หนัก ถ้าใช้ในหน้า/ลิ้นชักที่ไม่ได้เปิดตลอด ให้โหลดด้วย dynamic()",
    legacyKey: "image_manager",
  },
  {
    key: "image-thumbnail", label: "รูปย่อ + ชี้ขยาย", code: "ImageThumbnail", category: "file",
    source: { path: "components/image-manager/thumbnail" },
    what: "รูปเล็กในตาราง/ตัวเลือก · ชี้แล้วขยาย · enlargeable = คลิกดูเต็มจอ + พิมพ์รูป (printImageWindow)",
    when: "ทุกที่ที่โชว์รูปย่อ (DataTable · ตัวเลือก SKU/Parent · รายการขาย) — แยกไฟล์ 2026-11-25 ลดไซส์หน้า (เดิม import จาก image-manager ดึงตัวจัดการรูปทั้งก้อน)",
    notWhen: "ห้ามเพิ่ม import ของหนักในไฟล์นี้ · อัปโหลด/จัดการรูป → ImageManager",
  },
  {
    key: "upload-progress", label: "แถบกำลังอัปโหลด", code: "UploadProgress", category: "file",
    source: { path: "components/upload-progress" },
    what: "บอกผู้ใช้ว่าไฟล์กำลังส่ง กี่เปอร์เซ็นต์",
    when: "ทุกจุดที่อัปโหลดไฟล์",
    doc: "upload-progress.md",
  },
  {
    key: "duplicate-upload", label: "ตรวจรูปซ้ำก่อนอัปโหลด", code: "DuplicateUpload", category: "file",
    source: { path: "components/duplicate-upload" },
    what: "ถามว่าจะใช้รูปเดิมในคลังหรืออัปโหลดใหม่ เมื่อรูปซ้ำกับที่มีอยู่",
    when: "อัปโหลดเข้าคลังรูป",
    doc: "duplicate-upload.md",
  },
  {
    key: "drive-upload-box", label: "กล่องอัปไฟล์ขึ้น Google Drive", code: "DriveUploadBox", category: "file",
    source: { path: "components/drive-upload-box" },
    what: "ลากวาง / กดแนบไฟล์งาน (AI · PSD · PDF ฯลฯ ใหญ่ได้ถึง 5GB) ขึ้นโฟลเดอร์ Drive ของรายการ + โชว์ไฟล์ในโฟลเดอร์ · ส่งทีละชิ้นผ่าน lib/drive-chunk-upload",
    when: "รายการที่มีโฟลเดอร์ Drive ของตัวเอง (เช่น ใบงานออกแบบ) — API ของโมดูลคุมเองว่าโฟลเดอร์อยู่ไหน ใครอัปได้ และลงประวัติ",
    notWhen: "รูปสินค้า/รูปเล็กที่ต้องโชว์ในระบบ → ImageManager / ไฟล์แนบ R2 (FileInput, Attachments) · ไฟล์ปริ้น → Drive ตามกฎที่เก็บไฟล์",
    doc: "drive-upload-box.md",
    note: "ใบสั่งแพทเทิร์น / คลัง Contents ยังมีปุ่มอัป Drive ของตัวเอง — ย้ายมาใช้ตัวนี้ได้ภายหลัง · prop list / actions = รายการแบบของโมดูล + ปุ่มเสริม (ไฟล์แนบสินค้าใช้)",
  },
  {
    key: "vector-upload-box", label: "กล่องอัปไฟล์งาน Vector (ต้นฉบับล็อกใน Drive)", code: "VectorUploadBox", category: "file",
    source: { path: "components/vector-editor/upload-box" },
    what: "ประกอบจาก DriveUploadBox · ตรวจชนิด/ขนาด/หัวไฟล์ + sha256 ใน Web Worker · ไฟล์ซ้ำถามก่อน · อัปเสร็จลงรายการ erp_vector_files (ต้นฉบับล็อกอ่านอย่างเดียว) หรือเพิ่มเวอร์ชันใหม่",
    when: "รับไฟล์งานลูกค้า (SVG/PDF/AI/EPS/DXF/PNG/JPG) เข้า Vector Editor — คลังไฟล์ · ใบสั่งขาย · ตัวแก้ไข",
    notWhen: "ไฟล์งานทั่วไปของรายการอื่น → DriveUploadBox ตรง ๆ · รูปเว็บ/รูปสินค้า → ImageManager",
    doc: "vector-editor.md",
  },
  {
    key: "vector-nav", label: "เมนูซ้ายของ Vector Editor (คลังไฟล์ · ล่าสุด · ปักหมุด · ฟอนต์ · สร้างฟอนต์ · ถังขยะ)", code: "VectorNav · VectorPageLayout", category: "layout",
    source: { path: "components/vector-editor/vector-nav" },
    what: "เมนูเดียวของทุกหน้า Vector Editor · prop active = หน้าที่เปิดอยู่ · counts = ตัวเลขท้ายเมนู · extra = ของเพิ่มใต้เมนู (PC · ใส่แล้วเมนูกางค้าง) · PC ค่าเริ่มต้น = แถบไอคอนแคบ 48px ชี้ดูชื่อ กางได้ จำต่อคน (vector_nav_expanded) · onSelect คืน true = หน้าจัดการเอง · มือถือ = แถบล่างของ Vector (คลังไฟล์ · ล่าสุด · ฟอนต์ · ถังขยะ · เพิ่มเติม→ที่เหลือ + เมนูแอป ERP) ซ่อนเมนูล่างของแอปเฉพาะหน้า Vector ผ่าน usePhoneBottomBarOverride · VectorPageLayout = เมนู + พื้นที่เนื้อหาพร้อมใช้",
    when: "ทุกหน้าใต้ /design/vector (คลังไฟล์ · คลังฟอนต์ · สร้างฟอนต์ · ถังขยะ)",
    notWhen: "ตัวแก้ไขไฟล์ /design/vector/[id] (มีแถบเครื่องมือของตัวเอง) · หน้าอื่นนอก Vector Editor",
    doc: "vector-editor.md",
  },
  {
    key: "drive-folder-files", label: "รายการไฟล์ในโฟลเดอร์ Drive", code: "DriveFolderFiles", category: "file",
    source: { path: "components/drive-folder-files" },
    what: "โชว์ว่าในโฟลเดอร์ Google Drive มีไฟล์อะไร + ปุ่มเปิดใน Drive (โหลดแบบไม่บล็อกป๊อปอัป) · เสริม thumbs = ภาพตัวอย่างที่ Drive ทำไว้ (รูป/PDF/PSD/AI) · badge · onRemove · files ส่งมาเอง · ส่งออก DriveThumb + driveThumbUrl",
    when: "มีลิงก์โฟลเดอร์ Drive แล้วอยากให้เห็นไฟล์ข้างใน — อยากอัปด้วยใช้ DriveUploadBox ซึ่งรวมตัวนี้ไว้แล้ว (prop list = ส่งรายการแบบมีภาพตัวอย่างเข้าไปแทน)",
    doc: "drive-upload-box.md",
  },
  {
    key: "open-with", label: "เปิดด้วย… (เปิดไฟล์ในแอปอื่นของ ERP)", code: "OpenWithButtons", category: "file",
    source: { path: "components/open-with" },
    what: "ปุ่ม \"เปิดใน …\" ตามชนิดไฟล์ จากทะเบียน lib/open-with (ตอนนี้: เปิดใน Vector Editor สำหรับ .ai .pdf .eps .svg .dxf .psd) · ไม่มีสิทธิ์ = ไม่โชว์ · ใหญ่เกิน = ปุ่มจาง+เหตุผล · กดแล้ว ทำสำเนาเข้าคลัง Vector เป็นต้นฉบับ (ล็อก) จำว่ามาจากไหน เปิดซ้ำ = งานเดิม · ไฟล์ Drive ทำสำเนาฝั่ง Google · ไฟล์อื่นโหลดในเบราว์เซอร์มีแถบ % · เอกสารลับ (พนักงาน/เงินเดือน/สัญญา/บัญชี) ไม่โชว์ (openWithAllowedFor) · ฝังแล้วใน DriveFolderFiles (→ DriveUploadBox · ไฟล์ Drive สินค้า · ใบงานออกแบบ) · RecordFilesField · ป๊อปรายละเอียดคลังรูป (→ ไฟล์ลูกค้าจาก LINE)",
    when: "ชิ้นแสดงไฟล์ใหม่ที่อยากให้กดเปิดไฟล์ในแอปของ ERP ได้ — ใส่ <OpenWithButtons file source /> ข้างปุ่มเปิด/ดาวน์โหลด · แอปใหม่ที่เปิดไฟล์ได้ = เพิ่มแถวใน OPEN_WITH_APPS",
    notWhen: "ห้ามทำปุ่ม \"เปิดใน Vector Editor\" เองทีละหน้า · ไฟล์ที่ยังไม่มีที่อยู่ถาวร (กำลังอัป) → ส่ง source=null",
    doc: "open-with.md",
  },
  {
    key: "drive-file-picker", label: "เลือกไฟล์จากโฟลเดอร์กลางใน Drive", code: "DriveFilePicker", category: "file",
    source: { path: "components/drive-file-picker" },
    what: "หน้าต่างเดินดูโฟลเดอร์กลางของแบรนด์ (<โฟลเดอร์แบรนด์>/ไฟล์กลาง) · เข้า-ออกโฟลเดอร์ย่อย · ค้นชื่อ · สลับแบรนด์ · ภาพตัวอย่าง + ดูรูปใหญ่ · ติ๊กหลายไฟล์ → onPick(files, brandId)",
    when: "ให้คนเลือกไฟล์ที่มีอยู่แล้วใน Drive (โลโก้ ป้าย แพ็กเกจ) มาแนบกับรายการ — ผู้เรียกทำต่อเอง เช่น สร้างทางลัด (/api/product-drive/.../link)",
    notWhen: "อัปไฟล์ใหม่จากเครื่อง → DriveUploadBox · เลือกรูปในคลังรูป R2 → AssetPicker · เลือกรูปจากโฟลเดอร์ Drive มานำเข้าคลัง → ฟอร์มนำเข้า (/api/drive/folder-images)",
    doc: "product-drive-files.md",
  },
  {
    key: "product-drive-files", label: "ไฟล์แนบสินค้าใน Google Drive", code: "ProductDriveFiles", category: "file",
    source: { path: "components/product-drive-files" },
    what: "กล่องไฟล์แนบ Parent SKU / SKU ลูก: อัปขึ้นโฟลเดอร์สินค้าใน Drive (ถึง 5GB มีแถบ %) + เลือกจากโฟลเดอร์กลาง (ทางลัด) + ภาพตัวอย่าง + ป้ายที่มา + เอาออกแบบกู้ได้ · ไฟล์เดิม (Supabase) โชว์ต่อด้านล่าง",
    when: "ลิ้นชัก MasterCRUD ของสินค้า — ตั้ง fileAttachments.storage = \"drive\" (Parent/SKU ตั้งไว้แล้ว)",
    notWhen: "เอกสารอื่น (ใบเสนอราคา/SO/พนักงาน) → RecordFilesField · รายการอื่นที่มีโฟลเดอร์ Drive ของตัวเอง → DriveUploadBox + API ของโมดูล",
    doc: "product-drive-files.md",
  },
  {
    key: "file-drop", label: "ลากไฟล์มาวาง", code: "useFileDrop", category: "file",
    source: { path: "components/file-drop" },
    what: "ให้กล่องไหนก็ได้รับไฟล์ที่ลากมาวาง · ชี้เมาส์ที่กล่องแล้ว Ctrl+V วางรูปจากคลิปบอร์ดได้ทุกกล่อง (paste:false = ปิด) · ลากทั้งโฟลเดอร์ได้ทุกกล่อง (folders:false = ปิด)",
    when: "ทุกจุดที่อัปโหลดได้",
    doc: "file-drop.md",
  },
  {
    key: "ai-prompt-mode", label: "โหมด prompt (ใช้ AI ฟรีแทน API)", code: "AiPromptPanel · AiPromptDialog · AiModeSwitch · useAiPrompt · lib/ai-prompt-mode", category: "system",
    source: { path: "components/ai-prompt-mode" },
    what: "ปุ่ม AI ที่เสียเงิน: บริการปิด/งบหมด/ผู้ใช้เลือกเอง → 3 ขั้น คัดลอก prompt + รูป (กดครั้งเดียว · มือถือแชร์ได้หลายรูป) → เปิด ChatGPT/Gemini → วางผลกลับ (รูป ลาก/Ctrl+V · ข้อความ วางในกล่อง) · แก้ prompt ครั้งนี้ได้ · กดดาวเก็บ prompt (แก้ชื่อ/ลบ/ย้อน) · prompt กลางของปุ่ม แอดมินแก้ที่ศูนย์ AI (มีประวัติ)",
    when: "ทุกปุ่มที่เรียก AI ผ่านศูนย์ AI — ลงทะเบียนปุ่มใน AI_PROMPT_BUTTONS (key เดียวกับศูนย์ AI) แล้วใช้ AiPromptPanel คู่กับปุ่มเดิม · ใช้ prompt ตัวเดียวกันทั้ง 2 โหมด",
    notWhen: "AI ฟรีที่ไม่มีงบ (Cloudflare) · งานอัตโนมัติเบื้องหลังที่ไม่มีคนกด · ห้ามแนบรูปสินค้าที่ยังไม่เปิดตัวใน images",
    doc: "ai-prompt-mode.md",
  },
  {
    key: "pdf-merge", label: "รวม PDF หลายไฟล์เป็นไฟล์เดียว", code: "PdfMergeTool · mergePdfBlobs · lib/pdf-merge", category: "file",
    source: { path: "components/pdf-merge" },
    what: "ลาก PDF / รูป มาวาง → การ์ดรูปหน้าแรก ลากสลับลำดับ · โหมดทีละหน้า ลาก/ลบ/หมุนรายหน้า · ตั้งชื่อ → รวมแล้วดาวน์โหลด · ทำในเบราว์เซอร์ ไฟล์ไม่ขึ้นเซิร์ฟเวอร์ · ย้อนกลับได้ทุกการเอาออก/ย้าย/ล้าง · กู้งานค้าง (storageKey) · หน้าอื่นรวมไฟล์ในโค้ดเลยใช้ mergePdfBlobs (lib/pdf-merge-engine)",
    when: "ผู้ใช้อยากรวมไฟล์เอง (/misc/pdf-merge) หรือหน้าที่ทำ PDF หลายใบแล้วอยากได้ไฟล์เดียว (เช่น พิมพ์เอกสารหลายใบ) — ส่ง initialFiles เข้า PdfMergeTool หรือเรียก mergePdfBlobs",
    notWhen: "เก็บไฟล์แนบเข้าระบบ → FileInput / DriveUploadBox · สร้าง PDF จากหน้าเว็บ → แผงพิมพ์ (print-panels) · อ่านข้อความใน PDF ฝั่งเซิร์ฟเวอร์ → lib/parse-pdf-server",
    doc: "pdf-merge.md",
    note: "ไลบรารีวางใน public/vendor (pdf-lib ของ pdfme + pdf.js 5.7.284) — ห้ามลงเป็นแพ็กเกจ npm (build บน Vercel หน่วยความจำหมด)",
  },
  {
    key: "file-input", label: "ช่องไฟล์แนบเดี่ยว", code: "FileInput", category: "file",
    source: { path: "components/file-input" },
    what: "อัปโหลดไฟล์แนบ 1 ไฟล์ (รูปหรือ PDF) เก็บตามกฎที่เก็บไฟล์ · ลากไฟล์มาวาง / Ctrl+V ได้ · multiple = รับหลายไฟล์ (onChange ทีละไฟล์)",
    sameJob: "file-field", primary: true,
  },
  {
    key: "file-multi-input", label: "ช่องไฟล์แนบหลายไฟล์", code: "FileMultiInput", category: "file",
    source: { path: "components/file-multi-input" },
    what: "อัปโหลดไฟล์แนบหลายไฟล์ (รูปและ PDF) · ลากไฟล์มาวาง / Ctrl+V ได้ (pasteFromPage = ทั้งหน้า) · มีแถบความคืบหน้า · ส่ง category = เก็บตามกฎที่เก็บไฟล์ (เช่น Supabase ส่วนตัว) · ไม่ส่ง = R2 ทางเดิม",
    sameJob: "file-field",
  },
  {
    key: "record-files", label: "ไฟล์แนบของเอกสาร / รายการ", code: "RecordFilesField", category: "file",
    source: { path: "components/record-files" },
    what: "แนบไฟล์กับรายการใดก็ได้ เก็บในที่เก็บส่วนตัว (Supabase) ลิงก์เปิดไฟล์หมดอายุเอง · สิทธิ์ตามชนิดรายการ (RECORD_FILE_PERMS)",
    when: "ไฟล์แนบเอกสาร (ใบเสนอราคา ใบสั่งขาย เอกสารพนักงาน สลิป) และช่องไฟล์แนบในลิ้นชัก MasterCRUD (สินค้า Parent/SKU ย้ายไป ProductDriveFiles แล้ว — ตัวนี้โชว์ไฟล์เดิมด้วย noUpload + hideWhenEmpty)",
    notWhen: "รูปสินค้า (แกลเลอรี/รูปปก) ใช้ตัวจัดการรูปที่เก็บ R2 · ชนิดรายการใหม่ที่ไม่ใช่สินค้า ต้องเพิ่มสิทธิ์ใน RECORD_FILE_PERMS (lib/record-files.ts)",
  },
  {
    key: "image-markup", label: "วาดบนรูปแบบกระดาน", code: "ImageMarkup", category: "file",
    source: { path: "components/image-markup" },
    what: "วาดสี่เหลี่ยม วงกลม ลูกศร ข้อความ บนรูป",
    doc: "image-markup.md", sameJob: "markup", primary: true,
  },
  {
    key: "image-markup-editor", label: "ตัววาดบนรูป (ในตัวจัดการรูป)", code: "ImageMarkupEditor", category: "file",
    source: { path: "components/image-markup-editor" },
    what: "ปากกา ลูกศร ข้อความ กล่อง บนรูปสินค้า",
    sameJob: "markup",
  },
  {
    key: "image-regions", label: "จุดบนรูป", code: "ImageRegions", category: "file",
    source: { path: "components/image-regions" },
    what: "กรอบสี่เหลี่ยมบนรูปที่ผูกกับข้อมูล",
    doc: "image-regions.md", sameJob: "image-box", primary: true,
  },
  {
    key: "image-area-marker", label: "กรอบบนรูป", code: "ImageAreaMarker", category: "file",
    source: { path: "components/image-area-marker" },
    what: "วาด/ย้าย/ปรับขนาดกรอบบนรูป (ค่าเป็น % ของรูป) มีทรงวงรี/หัวใจ",
    sameJob: "image-box",
  },

  // ───────── นำเข้า-ส่งออก ─────────
  {
    key: "import-wizard", label: "ตัวช่วยนำเข้าไฟล์", code: "ImportWizard", category: "data",
    source: { path: "components/import-wizard" },
    what: "อ่านไฟล์ Excel/CSV → จับคู่คอลัมน์ → ตรวจ → นำเข้า",
  },
  {
    key: "line-import", label: "ลงรายการสินค้าแบบตาราง Excel", code: "LineImport", category: "data",
    source: { path: "components/line-import" },
    what: "โหลดแม่แบบ → กรอกใน Excel → โยนกลับมาเป็นบรรทัดเอกสาร",
    notWhen: "นำเข้าข้อมูลหลักทั้งตาราง (สินค้า ลูกค้า) ให้ใช้ตัวช่วยนำเข้าไฟล์ — ตัวนี้สำหรับบรรทัดในเอกสารเท่านั้น",
  },
  {
    key: "shortcut-key", label: "อ่านปุ่มคีย์ลัด (ทุกภาษาแป้นพิมพ์)", code: "lib/shortcut-key", category: "system",
    source: { path: "lib/shortcut-key" },
    what: "shortcutKey(e) บอกปุ่มที่กด ไม่ขึ้นกับภาษาแป้นพิมพ์ (ตัวอังกฤษ = เชื่อ e.key · ตัวไทย = ดูตำแหน่งปุ่ม e.code) → Ctrl+Z / Ctrl+P / ปุ่ม 1-9 / \"/\" ใช้ได้แม้เปิดแป้นพิมพ์ไทย (e.key จะได้ ผ / ย / ๅ / ฝ)",
    when: "ทุกคีย์ลัดตัวอักษร/ตัวเลข/เครื่องหมาย (มี Ctrl/⌘ หรือไม่มีก็ได้)",
    notWhen: "รับข้อความที่พิมพ์ (ต้องการตัวอักษรตามภาษา) → ใช้ e.key ตามเดิม",
  },
  {
    key: "served-file-headers", label: "หัวความปลอดภัยไฟล์ที่ส่งต่อ (กันไฟล์ HTML/สคริปต์รันบนโดเมน ERP)", code: "lib/served-file-headers", category: "system",
    source: { path: "lib/served-file-headers" },
    what: "servedFileSafetyHeaders(ชนิดไฟล์) → nosniff ทุกไฟล์ + CSP sandbox ให้ไฟล์ที่รันได้ (HTML/SVG/XML/JS) หรือไม่รู้ชนิด · isPassThroughImageType() = รูปจริงที่ส่งไฟล์เดิมได้ (ไม่รวม SVG)",
    when: "route ที่ส่งไฟล์จาก R2 / Google Drive / ที่เก็บอื่นต่อให้เบราว์เซอร์ (r2-image · drive-video · post-image) — โดยเฉพาะเส้นที่เปิดได้โดยไม่ล็อกอิน",
    notWhen: "หน้าเว็บของ ERP เอง (หัวกลางอยู่ใน next.config) · คำตอบ JSON ของ API ทั่วไป",
  },
  {
    key: "erp-theme", label: "ธีมกลาง ERP (ตัวแปรสีหลัก/สีเน้น)", code: "lib/erp-theme", category: "system",
    source: { path: "lib/erp-theme" },
    what: "คลาส blue-* / brand-* (สีหลัก) และ violet-* (สีเน้นรอง) ทั้งระบบอ่านสีจากตัวแปร --tm-* แทนสีตายตัว · ค่าเริ่ม = ส้ม/ม่วงเดิม · themeVars() ได้ชุดตัวแปรไปวางที่กล่องครอบเพื่อเปลี่ยนสีทั้งก้อน · scaleFromHex() สร้าง 11 เฉดจากสีเดียว · status-blue-* / status-violet-* = ชุดล็อกสีสถานะ (ไม่ตามธีม)",
    when: "หน้าใหม่ใช้คลาส blue-*/violet-* ตามปกติ = ตามธีมเอง · ทำธีมของโมดูล/ผู้ใช้ (เฟสถัดไป) ให้ใช้ themeVars() · สีสถานะ/ป้ายที่มีความหมายตายตัว ใช้ status-blue-*/status-violet-*",
    notWhen: "ป้ายสถานะ (ร่าง/อนุมัติ/ไม่อนุมัติ) — ห้ามใช้ blue-*/violet-* เพราะจะเปลี่ยนตามธีม · เว็บร้าน (storefront) มีระบบธีมของตัวเอง (lib/website-theme)",
  },
  {
    key: "erp-theme-config", label: "ค่าตั้งธีม 9 หมวด + ธีมสำเร็จรูป + เช็กสีอ่านยาก", code: "lib/erp-theme-config", category: "system",
    source: { path: "lib/erp-theme-config" },
    what: "normalizeThemeConfig (กรองค่าธีมให้ครบ/อยู่ในช่วง · รวมเอฟเฟกต์/ขอบ/เงาจาก lib/erp-theme-fx) · THEME_PRESETS 8 ชุด · themeIssues + autoFixContrast (เตือน/แก้สีอ่านยาก) · paletteFromPixels (ดูดสีจากรูป) · mobileLiteConfig (โหมดเบามือถือ) · themeCssVars (ตัวแปร CSS ทั้งชุด) · ข้อมูลอยู่ตาราง erp_themes / erp_theme_versions ผ่าน /api/themes",
    when: "ทุกที่ที่อ่าน/เขียน/วาดธีมกลาง ERP (คลังธีม · ธีมของโมดูลเฟส 3 · ค่าส่วนตัวเฟส 5)",
    notWhen: "ธีมแบรนด์บนแดชบอร์ดออกแบบ (lib/brand-theme — จะรวมเข้ามาเฟส 6) · ธีมเว็บร้าน (lib/website-theme)",
  },
  {
    key: "erp-theme-applier", label: "ทาธีมของแอปที่เปิดอยู่ (เชลล์/แอปเดี่ยว)", code: "ThemeApplier · useActiveThemes · lib/erp-theme-assign", category: "system",
    source: { path: "components/erp-theme/theme-applier", names: ["ThemeApplier"] },
    what: "อ่านธีมที่เผยแพร่ของแอป (→ ธีมบริษัท → ไม่มี = หน้าตาเดิม) จาก /api/themes/active แล้วทาตัวแปร --tm-* + attr data-tm-* ที่ <html> (ป๊อปอัปได้สีเดียวกัน · เอฟเฟกต์จาก lib/erp-theme-effects + CSS globals) + โหลดฟอนต์ + ชั้นพื้นหลัง/มาสคอต (ThemeBanner = แบนเนอร์ใน <main>) · จำใน localStorage กันกระพริบ · แถบบนแอปเดี่ยวใช้ themeTopbarStyle เว้นแอปที่ตั้งสีแถบบนเอง (hasOwnHeader) · ตั้งที่ /admin/themes?tab=apps (ตาราง erp_theme_assignments)",
    when: "เชลล์ใหม่/แอปเดี่ยวแบบใหม่ที่ต้องตามธีม → วาง <ThemeApplier appKey=…/> · หลังบันทึกธีมของแอปเรียก refreshActiveThemes()",
    notWhen: "พรีวิวในตัวแก้ธีม (ใช้ ThemePreviewBridge — ตัวทาธีมจะไม่ทาทับเมื่อมี data-theme-preview) · เว็บร้าน",
  },
  {
    key: "theme-particles", label: "อนุภาคตกแต่ง (หิมะ/ดาว/ฟอง/ซากุระ)", code: "ThemeParticles", category: "feature",
    source: { path: "components/erp-theme/particles", names: ["ThemeParticles"] },
    what: "อนุภาคลอยด้วย CSS ล้วน ตำแหน่งคงที่ กดทะลุได้ เคารพลดการเคลื่อนไหว ไม่พิมพ์ · fixed = เต็มจอหลังเนื้อหา · ไม่ fixed = เต็มกล่องแม่",
    when: "ของตกแต่งตามธีม/เทศกาล (ธีมกลาง ThemeApplier + พรีวิวธีม)",
    notWhen: "แจ้งผลสำเร็จแบบพลุ → lib/confetti · มือถือ/ผู้ใช้ปิดแอนิเมชัน (themeEffects คืน null ให้อยู่แล้ว)",
  },
  {
    key: "erp-theme-preview", label: "พรีวิวธีม + แผงปรับธีม 9 หมวด", code: "ThemePreview · ThemeEditorPanel", category: "feature",
    source: { path: "components/erp-theme/preview", names: ["ThemePreview"] },
    what: "หน้าตัวอย่าง ERP ที่วาดตามค่าธีมครบ (แถบบน เมนูข้าง แบนเนอร์ การ์ดตัวเลข ตาราง ช่องกรอก ป๊อปอัป มาสคอต แอนิเมชัน) PC/มือถือ/มืด · compact = การ์ดย่อ · แผงปรับ components/erp-theme/editor-panel · พรีวิวหน้าจริงผ่าน iframe + ThemePreviewBridge (app/layout)",
    when: "หน้าที่ต้องให้ผู้ใช้เห็นหน้าตาธีมก่อนเลือก (คลังธีม · เลือกธีมให้โมดูล · ตั้งค่าส่วนตัว)",
    notWhen: "พรีวิวธีมเว็บร้าน (ใช้พรีวิว iframe ของเว็บร้าน) · ธีมแบรนด์ (BrandThemeBuilder)",
  },
  {
    key: "step-history", label: "ปุ่มย้อน (Back / ปุ่มเมาส์) ย้อนทีละก้าวในหน้า", code: "useStepHistory", category: "system",
    source: { path: "lib/use-step-history" },
    what: "หน้าที่เดินลึกด้วย state (แฟ้ม → อัลบั้ม → อัลบั้มย่อย · กลุ่ม → แท็ก · แบรนด์ → รุ่น · รายเดือน → รายวัน) กด Back ของเบราว์เซอร์/ปุ่มย้อนของเมาส์/มือถือ แล้วถอยทีละชั้น ไม่เด้งออกหน้า · push = จดก้าว · replace = จดหน้าตาตอนนี้ (ทั้งคู่ส่ง url ที่ 2 ได้ เช่น ?view=daily&date= ให้แชร์ลิงก์/refresh ตรงหน้าเดิม) · readStep/patchStep = อ่าน/แก้ก้าวปัจจุบัน (refresh แล้วอยู่ที่เดิม) · ข้ามการปิดลิ้นชักของกลางให้เอง",
    when: "ทุกหน้าที่มีการเดินเข้าออกหลายชั้นในหน้าเดียว (ใช้ที่ SAMPLE Images · เลือกดูสินค้าตามแท็ก · อัลบั้มแบรนด์)",
    notWhen: "ป๊อป/จอซ้อนชั้นเดียว (เปิด-ปิด) → lib/use-back-close · ลิ้นชัก → lib/drawer-history · เปลี่ยนหน้า (URL) → router ปกติ",
  },
  {
    key: "count-up", label: "ตัวเลขนับขึ้น (การ์ดสรุป)", code: "CountUp", category: "layout",
    source: { path: "components/count-up" },
    what: "ตัวเลขในการ์ดสรุปวิ่งจาก 0 ถึงค่าจริง · playKey = เล่นเฉพาะตอนเปิดหน้า/เปลี่ยนตัวกรอง (รีเฟรชเบื้องหลังเปลี่ยนเลขเงียบ ๆ ไม่วิ่งซ้ำ) · delay = ไล่ทีละการ์ด · โปรแกรมอ่านหน้าจออ่านค่าจริงทันที · ผู้ใช้ตั้งลดการเคลื่อนไหว = ไม่วิ่ง",
    when: "ตัวเลขหลักในการ์ดสรุปของแดชบอร์ด/รายงาน (แดชบอร์ดช่องทางขาย · แดชบอร์ดการตลาด · สินค้าที่ขายได้)",
    notWhen: "ตัวเลขในตาราง/รายการยาว ๆ (วิ่งพร้อมกันเยอะ = รก) · ตัวเลขที่ผู้ใช้กำลังแก้",
    doc: "platform-sales.md",
  },
  {
    key: "expandable-text", label: "ข้อความยาว ย่อ + อ่านเพิ่ม", code: "ExpandableText", category: "layout",
    source: { path: "components/expandable-text" },
    what: "ย่อข้อความยาวไว้ N บรรทัด (1-4) + ปุ่ม \"อ่านเพิ่ม / ย่อ\" ที่ขึ้นเฉพาะตอนยาวเกินจริง · ค่าเริ่ม = จอคอมโชว์เต็ม (ตัดบรรทัดเอง) มือถือย่อ 2 บรรทัด · desktopToo = ย่อทั้งสองจอ",
    when: "คำอธิบายใต้หัวหน้า · โน้ตยาวในการ์ด/ลิ้นชัก ที่ไม่อยากให้ดันเนื้อหาลงไป (แทนการตัดด้วย \"…\" ที่อ่านไม่ได้)",
    notWhen: "ข้อความที่ต้องเห็นครบเสมอ (คำเตือน/ราคา/ยอดเงิน) · ช่องในตาราง (ใช้ช่องของตารางกลาง)",
    doc: "order-gift-cards.md",
  },
  {
    key: "sku-set", label: "ชุดสินค้า (Gift set) — ยอดชุด / แตกชุดเป็นชิ้น / ต้นทุนชุด", code: "lib/sku-set · lib/sku-set-server", category: "system",
    source: { path: "lib/sku-set-server" },
    what: "ชุดเสมือน: ชุดไม่เก็บยอดเอง ยอดชุด = ชิ้นที่เหลือน้อยสุด ÷ จำนวนต่อชุด (setAvailable) · ขาย/แพ็ก/หยิบ/รายงาน แตกชุดเป็นชิ้นด้วย explodeSetLines / explodeOrderItemsForPrint · ต้นทุนชุด = รวมต้นทุนชิ้น (setUnitCost) · สูตรอยู่ตาราง sku_bundles kind='set' + sku_bundle_items · หน้าจัดการ = แท็บ Bundle → ชุดขาย ใน /master/skus",
    when: "ทุกที่ที่อ่านรายการออเดอร์แล้วต้องรู้ \"ชิ้นจริงที่ออกไป\" (ตัดสต๊อก · คืนของ · หน้าแพ็ก · ใบหยิบ · รายงานแตกชิ้น · ต้นทุน) และทุกที่ที่โชว์/ส่งยอดของ SKU ที่เป็นชุด",
    notWhen: "กลุ่มสั่งของ Taobao (kind='group') = /api/sku-bundles คนละงาน · ชุดวัสดุแพ็ก = lib/packaging · ห้ามเขียนสูตร min/แตกชุดเองในหน้า",
    doc: "sku-sets.md",
    note: "เจ้าของเลือก 2026-12-03 (แบบ A + ข้อ 1-6) · ใช้ที่ ตัวตัด/คืนคลังออนไลน์ · หน้าสต็อกออนไลน์ · สถานีแพ็ก · ใบหยิบ/ใบแพ็ก · รายงานขายแพลตฟอร์ม · กำไรต่อออเดอร์",
  },
  {
    key: "shipping-provider", label: "ตัวเรียกขนส่ง (ดูราคา/จอง/ใบปะหน้า/สถานะ)", code: "lib/shipping/provider", category: "system",
    source: { path: "lib/shipping/provider", names: ["shippingProvider"] },
    what: "ชั้นกลางเรียกตัวกลางขนส่ง: ดูราคาทุกเจ้า · จอง+ยืนยัน · ใบปะหน้า (A4/A5/A6/สติกเกอร์ 4×6) · ถามสถานะ · ยกเลิก · ตอนนี้เสียบ SHIPPOP · โหมดจำลอง/ทดลอง/จริงตามกุญแจ",
    when: "ทุกที่ที่ต้องจองขนส่งเองให้ออเดอร์ช่องทางของร้าน (แชต/เว็บ/โทร/LINE SHOPPING) · ค่าส่งจริงบันทึกผ่าน lib/shipping/cost · สถานะเข้าออเดอร์ผ่าน lib/shipping/order-status-db",
    notWhen: "ออเดอร์ Shopee/Lazada/TikTok — ต้องใช้ขนส่งของแพลตฟอร์ม (canShipViaShippop กันไว้) · เว็บร้านยังเรียก lib/shippop ตรง (ย้ายมาได้)",
  },
  {
    key: "ship-arrange", label: "พร้อมส่ง (นัดส่งกับร้าน) + พิมพ์ใบปะหน้าจริง", code: "ArrangeModal · lib/ship-arrange · RealLabelPanel", category: "system",
    source: { path: "components/ship-arrange/arrange-modal", names: ["ArrangeModal"] },
    what: "กด “พร้อมส่ง” ให้ออเดอร์ Shopee · TikTok · Lazada จากระบบ: แยกตามร้าน เลือกนัดรับ (ที่อยู่ + วันรับ) / ไปส่งเอง · จำวิธีส่งต่อร้านในเครื่อง · ยืนยันก่อน (เกิน 20 ใบพิมพ์คำยืนยัน) · ลง audit ทีละใบ · เสร็จแล้วเปิดหน้าพิมพ์ใบปะหน้าจริง (+ หน้าโน้ตต่อท้าย SKU×จำนวน/ข้อความลูกค้า) · สถานีแพ็คตั้งให้ “แพ็คเสร็จ → พร้อมส่ง” ได้",
    when: "ทุกปุ่มที่นัดส่งออเดอร์แพลตฟอร์ม (ศูนย์ออเดอร์ · สถานีแพ็ค) — เพิ่มร้านใหม่ = ตัวนัดใน app/api/platform-orders/arrange/adapters.ts + enabled ใน lib/ship-arrange",
    notWhen: "ออเดอร์ช่องทางของเรา (แชต/โทร/เว็บ) → ปุ่ม “จัดส่ง” (SHIPPOP · shipping-provider) · ออเดอร์จากเมล = ห้าม",
    doc: "ship-arrange.md",
  },
  {
    key: "order-pull-status", label: "สถานะการดึงออเดอร์ทุกร้าน (จดผลรอบ · เตือนกระดิ่ง)", code: "lib/order-pull-server · lib/order-pull-health", category: "system",
    source: { path: "lib/order-pull-server", names: ["recordShopPull", "loadPullBoard", "sendPullAlerts"] },
    what: "จดผลรอบดึงออเดอร์ของแต่ละร้าน (ui_config order_pull:*) · ตัดสินสถานะ ปกติ/ต้องดู/หยุดดึง/มีปัญหา/กุญแจใกล้หมด/ยังไม่ต่อ · เด้งกระดิ่ง orders.pull_problem วันละครั้งต่อเรื่อง · หน้า /master/platform-orders/pull-status (ภาพเคลื่อนไหว + ดึงตอนนี้)",
    when: "เพิ่มตัวดึงออเดอร์ร้านใหม่ → เรียก pullShop (app/api/platform-orders/pull-runner) หรือ recordShopPull หลังดึงทุกรอบ แล้วเพิ่มร้านใน loadPullInputs",
    notWhen: "งานตั้งเวลาทั่วไปที่ไม่ใช่การดึงออเดอร์ → recordWorkerRun (ออฟฟิศทีม AI)",
  },
  {
    key: "export", label: "ส่งออก CSV / Excel", code: "lib/export", category: "data",
    source: { path: "lib/export" },
    what: "ส่งออกแถวที่เห็น / ที่เลือก / ทั้งหมดที่กรองไว้ เป็น CSV หรือ Excel",
    when: "ทุกปุ่มส่งออกของตาราง",
    notWhen: "ไฟล์รายละเอียดสินค้าหลายรุ่น (ไทย/อังกฤษ · แยกแถวตามสี · ฝังรูป) ให้ใช้หน้า /master/parent-skus/export (lib/spec-export)",
    legacyKey: "export_service",
  },
  {
    key: "paste-table", label: "วางตารางจาก Excel", code: "lib/paste-table", category: "data",
    source: { path: "lib/paste-table" },
    what: "อ่านข้อความที่คัดลอกจาก Excel/Sheets มาเป็นแถว",
    doc: "paste-table.md",
  },

  // ───────── สถานะหน้าจอ ─────────
  {
    key: "state-views", label: "กำลังโหลด / ว่าง / โหลดพลาด", code: "LoadingState · EmptyState · ErrorState", category: "state",
    source: { path: "components/state-views" },
    what: "กล่องมาตรฐานตอนโหลด ไม่มีข้อมูล หรือโหลดพลาด พร้อมปุ่มลองใหม่ · ตอนโหลดเป็นโครงสีเทา (skeleton) · กล่องว่างมีปุ่มล้างตัวกรอง/สร้างใหม่ (onClearFilters/onCreate)",
    when: "ทุกหน้าและทุกแผงที่โหลดข้อมูล",
    notWhen: "ห้ามเขียนข้อความกำลังโหลดเอง",
    doc: "state-views.md",
  },
  {
    key: "spinner", label: "วงหมุนกำลังทำงาน", code: "Spinner · LoadingOverlay", category: "state",
    source: { path: "components/spinner" },
    what: "วงหมุนในปุ่ม หรือคลุมกล่องระหว่างบันทึก/ประมวลผล",
    when: "ระหว่างกดบันทึก ส่ง ประมวลผล",
    notWhen: "ตอนโหลดหน้า ให้ใช้ LoadingState",
  },
  {
    key: "toast", label: "แจ้งผลลอยมุมจอ", code: "Toast", category: "state",
    source: { path: "components/toast" },
    what: "ข้อความ สำเร็จ / ผิดพลาด / เตือน ลอยมุมขวาบน · ผิดพลาดมีปุ่มคัดลอกรายละเอียด · toast.undo() ปุ่มย้อนกลับนับ 5 วินาที หลังลบ/ย้าย",
    when: "หลังบันทึก ลบ ส่ง ทุกครั้ง",
  },
  {
    key: "tone-chip", label: "ป้ายสีตามความหมาย 5 สี", code: "ToneChip · ToneLegend · lib/tone", category: "state",
    source: { path: "components/tone-chip" },
    what: "ป้าย/การ์ด/ตัวเลข สีเดียวกันทุกหน้า: ด่วน(แดง) เตือน(เหลือง) เรียบร้อย(เขียว) ข้อมูล(ฟ้า) ทั่วไป(เทา) · toneClass(tone, chip|card|text|dot) สำหรับพื้น/เส้นขอบที่ไม่ใช่ชิป",
    when: "ป้ายเตือน · ชิปในตาราง · การ์ดงานค้าง ที่ไม่ได้มาจากรหัสสถานะเอกสาร · หน้าเก่าที่มี TONE/TONE_CLS เอง ย้ายมาตัวนี้ (toneFromLegacy แปลงชื่อเก่า)",
    notWhen: "ป้ายสถานะเอกสารที่มีรหัส (draft/approved/…) ใช้ StatusBadge + lib/status-config",
    doc: "tone-chip.md",
  },
  {
    key: "page-guide", label: "คู่มือประจำหน้า + ทัวร์ครั้งแรก", code: "usePageGuide · PageGuideLayer · lib/page-guide", category: "layout",
    source: { path: "components/page-guide" },
    what: "เปิดหน้าครั้งแรกโชว์การ์ดแนะนำทีละขั้น (จำต่อคน · คู่มือถูกแก้ = โชว์อีกรอบ) + ปุ่ม \"หน้านี้ใช้ยังไง\" ในแถบซ้าย · เนื้อหา = erp_help_guides guide_key \"page:<path>\" แก้ที่ /master/help-guides",
    when: "อยากให้หน้าไหนมีคำอธิบาย/ทัวร์ → เพิ่มคู่มือ guide_key page:/<path> ที่ /master/help-guides (3-5 ขั้น · คั่นข้อด้วย \" · \") ไม่ต้องแก้โค้ด · เชลล์ใส่ให้ทุกหน้าแล้ว",
    notWhen: "คำอธิบายสั้น ๆ ข้างปุ่ม/ช่อง ใช้ InfoHint · คู่มือหลายหัวข้อในหน้า ใช้ HelpTabsButton / HelpButton",
    doc: "page-guide.md",
  },

  {
    key: "mo-actual-usage", label: "แท็บใช้จริงของใบสั่งผลิต (เบิก/คืน/เศษ/ของเสีย)", code: "MoActualUsagePanel · lib/mo-usage", category: "feature",
    source: { path: "components/mo-actual-usage" },
    what: "บันทึกเบิก · คืน · เศษใช้ต่อได้ · ของเสีย · ล็อต · หน้ากว้างจริง ต่อใบสั่งผลิต (กันกดซ้ำ · ลบแล้วย้อนกลับได้ · ปรับสต็อกได้) → ใช้จริงต่อใบเทียบมาตรฐาน + ประวัติงานก่อนหน้า + ยอดแนะนำ (ไม่แก้สูตรเอง ส่งผ่านคำขอแก้สูตร) · ผ้าที่ครบส่งผลไปป้าย วัดจริงแล้ว หน้าคิดผ้า",
    when: "ทุกที่ที่ต้องบันทึก/ดูการใช้วัสดุจริงของใบสั่งผลิต — ตอนนี้เป็นแท็บที่ 3 ของ MoMaterialChecklist (ความพร้อมวัตถุดิบ · สแกนเตรียม/ตัด)",
    notWhen: "วัดผ้าก่อนผลิตจากหน้าคิดผ้า (ไม่ผูกใบ) ใช้ MeasureModal ใน app/fabric-calc/cut-check · คิดสุทธิ/ต่อใบ/ยอดแนะนำ ต้องเรียก lib/mo-usage ห้ามคิดเอง · material_requests คือคิวขอเปิด SKU วัตถุดิบใหม่ ไม่เกี่ยว",
    doc: "mo-actual-usage.md",
  },
  // ───────── พิมพ์ ─────────
  {
    key: "fabric-cut-sheet", label: "ใบวิธีตัดผ้า", code: "lib/fabric-cut-sheet", category: "print",
    source: { path: "lib/fabric-cut-sheet" },
    what: "หาแบบตัดที่วางซ้ำได้ (ได้ N ใบ × M รอบ + แบบเศษ) แล้วพิมพ์ใบวิธีตัด: เลขชิ้นในผังตรงกับตารางชิ้น · ม้วนยาวตัดช่วงละ 90 ซม. มี “ต่อ” · ตรา คาดการณ์/พิสูจน์แล้ว · ช่องกรอกผ้าที่ใช้จริง",
    when: "ทุกปุ่มพิมพ์วิธีตัด/ใบตัดผ้าที่มีชิ้นตัด (คิดผ้าก่อนซื้อ · ป๊อปคำนวณผ้าในใบออกแบบ) · เลขชิ้นบนจอ = pieceNumbers ส่งให้ FabricLayoutPreview",
    notWhen: "ใบตัดผ้าที่รวมหลายใบสั่งผลิต (แบ่งผ้าคืนต่อใบ) ใช้ lib/fabric-plan-print · คิดตัวเลขซื้อผ้าใช้ lib/fabric-buy",
    doc: "fabric-buy.md",
  },
  {
    key: "print-panels", label: "พิมพ์เอกสาร / พิมพ์ตาราง", code: "DocPrintPanel · ListPrintPanel · usePrintLog", category: "print",
    source: { path: "components/report" },
    what: "แผงตั้งค่าพิมพ์ เลือกคอลัมน์ บันทึกประวัติการพิมพ์ บันทึกเป็นรูป · ปุ่ม ⤓ พอดี 1 หน้า (ListPrintPanel ส่ง pageGroups · fitListToOnePage) · แผงพิมพ์เอกสารจำค่าที่ใช้ล่าสุดต่อคน · ปุ่ม 📤 ส่ง PDF ในแถบพิมพ์ (SendPdfButton · ทำ PDF ในเครื่อง → Drive → LINE ลิงก์ / อีเมลแนบ · /api/print-send · lib/print-send) · ปุ่มคัดลอกรูป (วางไลน์ Ctrl+V · ปุ่มลัด Ctrl+Shift+C) / แชร์รูปเข้าไลน์ (มือถือ) / บันทึก JPG ในแถบพิมพ์ทุกหน้าที่มีกรอบพรีวิว (PrintImageActions ใน save-image-button · ปิดด้วย PrintToolbar imageButtons={false})",
    when: "ทุกหน้าพิมพ์เอกสารและพิมพ์รายการ",
    doc: "list-print.md",
  },
  {
    key: "barcode-print", label: "พิมพ์ฉลากบาร์โค้ด / QR (A4 + ม้วน)", code: "BarcodePrintModal · openBarcodePrint · ROLL_PRESETS", category: "print",
    source: { path: "components/barcode-print" },
    what: "ตั้งค่าและพิมพ์ฉลาก Code128/Code39/QR ของ SKU · A4 สำเร็จรูป หรือกำหนดเอง/ม้วนสติกเกอร์ (เครื่องพิมพ์ความร้อน แยกทีละแถว) · แม่แบบ ⭐ · หน้าพิมพ์แก้จำนวน + พิมพ์ทดสอบ 1 แถว · openBarcodePrint เปิดหน้าพิมพ์จากหน้าอื่นด้วยรายการ {skuId, qty} (ไม่มี SKU = รอรหัส ข้าม)",
    when: "ทุกปุ่มพิมพ์ฉลาก/สติกเกอร์บาร์โค้ดสินค้า (หน้า SKU · หน้านับสต๊อก)",
    notWhen: "ใบปะหน้าขนส่ง → shipping label · เอกสาร/ตาราง → แผงพิมพ์ (print-panels)",
    doc: "barcode-print.md",
  },
  {
    key: "doc-print-settings", label: "แถบตั้งค่าการพิมพ์เอกสาร", code: "DocPrintSettings", category: "print",
    source: { path: "components/doc-print-settings" },
    what: "เลือกแม่แบบ + ติ๊กคอลัมน์ที่จะโชว์ บนหน้าพิมพ์เอกสาร + สวิตช์พิมพ์ต้นฉบับ+สำเนา (CopiesSwitch · withCopies · ช่อง {{copy_label}} ในแม่แบบ · หลายใบเรียงทีละใบ) · ตัวเลือกเฉพาะเอกสาร (DOC_OPTIONS — ติ๊ก/ปุ่มเลือก · แผงวาดให้เอง เก็บใน prefs.options) · แถวหัวกลุ่มในตาราง ({ __group, __sum })",
  },
  {
    key: "print-presets", label: "เมนูแบบที่บันทึกของหน้าพิมพ์", code: "PrintPresetMenu", category: "print",
    source: { path: "components/print-presets" },
    what: "บันทึกหน้าตาการพิมพ์เป็นแบบหลายชุด ตั้งชื่อได้ (ของทีม/ของฉัน) · เลือกโหลด · บันทึกทับ · เปลี่ยนชื่อ · ลบ (ย้อนกลับได้) · ตั้ง/ใช้ค่าเริ่มต้น · เก็บในระบบมุมมองที่บันทึก (/api/saved-views · table_id print:<เอกสาร>) ไม่มีที่เก็บแยก",
    when: "หน้าพิมพ์ที่ผู้ใช้ปรับหน้าตาได้แล้วอยากเก็บไว้ใช้ซ้ำ (ใช้แล้ว: ใบเสนอราคา) — ส่งเป็น leading ของ ReportLayoutControls",
    notWhen: "มุมมองตาราง (DataTable มีของตัวเอง) · แม่แบบในฐานข้อมูล ใช้ตัวออกแบบแม่แบบ",
    doc: "print-part-style.md",
  },
  {
    key: "quotation-form-modal", label: "ป๊อปฟอร์มใบเสนอราคา", code: "QuotationFormModal", category: "popup",
    source: { path: "components/quotation-form-modal" },
    what: "ฟอร์มสร้าง/แก้ใบเสนอราคา (ลูกค้า เซลส์ วันที่ รายการ VAT ส่วนลด หมายเหตุ ยอดรวม) · ถามก่อนปิดเมื่อยังไม่บันทึก · บันทึกผ่าน /api/quotations",
    when: "ทุกที่ที่ต้องสร้าง/แก้ใบเสนอราคา (ใช้แล้ว: หน้าใบเสนอราคา · หน้าพิมพ์ใบเสนอราคา)",
    notWhen: "ส่งจากใบงานออกแบบเข้าใบเสนอราคา ใช้ตะกร้าในใบงาน",
  },
  {
    key: "print-blocks", label: "จัดหน้าเอกสารพิมพ์เอง (ช่องในการ์ด + กล่องบนหน้า)", code: "usePrintBlocksEditor · lib/print-blocks", category: "print",
    source: { path: "components/print-blocks-editor" },
    what: "เพิ่มช่องในการ์ดจากข้อมูล SKU ที่ผูก (วัสดุ ซิป สาย ซับใน อะไหล่ โลโก้ สี คำอธิบาย MOQ บาร์โค้ด) / บรรทัดเอกสาร / ข้อความเอง · ลากเรียง แก้ป้าย ลบ (ย้อนกลับได้) · ค่าว่างไม่วาดแถว · กล่องบนหน้า ข้อความ/รูป/เส้นคั่น วาง 4 จุด (กด + เพิ่มกล่องตรงนี้ ในใบ) · ทุกช่อง/กล่องกดแก้หน้าตาด้วย print-part-style · เก็บใน ReportLayoutSettings (เข้าแบบที่บันทึกด้วย)",
    when: "เอกสารพิมพ์แบบการ์ด/สร้างจากโค้ดที่อยากให้ผู้ใช้จัดเนื้อหาเอง (ใช้แล้ว: ใบเสนอราคาแบบการ์ด)",
    notWhen: "แม่แบบในฐานข้อมูล (แบบตาราง) ใช้ตัวออกแบบแม่แบบ · ลากวางอิสระ (ไม่รองรับ — ใบหลายหน้าเพี้ยน)",
    doc: "print-part-style.md",
  },
  {
    key: "print-part-style", label: "กดกล่องในใบพิมพ์แล้วแก้หน้าตา", code: "usePrintPartEditor · lib/print-part-style", category: "print",
    source: { path: "components/print-part-style" },
    what: "กดกล่องในพรีวิวเอกสารพิมพ์ (data-pp) → แผงแก้ ซ่อน (ทุกการ์ด/เฉพาะการ์ด) · ขนาด · ฟอนต์ · ตัวหนา · ตำแหน่ง · สีตัวอักษร/พื้น · รูปสูง/พอดี-เต็มกรอบ · ย้อนกลับ Ctrl+Z · คัดลอก/วางสไตล์ · คืนค่าทีละกล่อง/ทั้งใบ · กรอบเลือกโชว์แค่บนจอ ไม่ติดตอนพิมพ์",
    when: "เอกสารพิมพ์ที่สร้างจากโค้ดแล้วอยากให้ผู้ใช้ปรับหน้าตาเองทีละส่วน (ใช้แล้ว: ใบเสนอราคาแบบการ์ดรูปใหญ่) — เอกสารประกาศกล่องด้วย data-pp + ทะเบียนกล่อง (PrintPartDef)",
    notWhen: "แม่แบบในฐานข้อมูล (แบบตาราง) ให้ใช้ตัวออกแบบแม่แบบ · หน้าเว็บร้าน ให้ใช้ PartStyleEditor (website-part-style-editor)",
    doc: "print-part-style.md",
  },
  {
    key: "print-setup-dialog", label: "หน้าปรับก่อนพิมพ์", code: "PrintSetupDialog", category: "print",
    source: { path: "components/print-setup-dialog" },
    what: "กดพิมพ์แล้วเปิดหน้าปรับก่อน ปรับแล้วเห็นผลทันที",
  },
  {
    key: "pattern-sheet", label: "แพทเทิร์นจากขนาดชิ้น (พิมพ์ 1:1 / DXF) + วาดชิ้นวัสดุ", code: "PatternPiecesSvg · PatternPrintView · ShapeEditor · lib/pattern-sheet · lib/pattern-shape", category: "print",
    source: { path: "components/pattern-sheet" },
    what: "เอากว้าง×ยาว×จำนวนชิ้นจากตาราง มาวาดเป็นชิ้นแพทเทิร์นขนาดจริง พิมพ์แบ่งหน้า A4 แล้วต่อกัน (มีกรอบสอบเทียบ 100 × 100 มม.) หรือดาวน์โหลด DXF/SVG ส่งเครื่องตัด · ShapeEditor = หน้าต่างวาดชิ้นขนาดจริง (สี่เหลี่ยม วงกลม ปากกา วางจาก Illustrator ไม้บรรทัด ดูดเข้า พิมพ์ขนาด) → บรรทัดตีราคา + ชิ้นแพทเทิร์นรูปทรงจริง · เผื่อเย็บตั้งรายขอบได้ (เช่น ขอบปากพับ 3 ซม.) · PatternPrintView = ตัวหน้าพิมพ์กลาง (ภาพรวม + วางบนผ้า + A4 ขนาดจริง + DXF/SVG) ส่งบรรทัดเข้าไปก็ได้ทั้งหน้า",
    when: "งานที่มีขนาดชิ้นตัด เช่น ตีราคาใบงานออกแบบ (/print/design-sheet/<id>/pattern) และแอปสตูดิโอแพทเทิร์น (/print/pattern-project/<id>) — หน้าใหม่ที่ต้องพิมพ์แพทเทิร์นให้ส่งบรรทัดเข้า PatternPrintView",
    notWhen: "คำนวณผ้าที่ต้องใช้ ให้ใช้เครื่องคิดเลขผ้า (lib/fabric-calc + FabricLayoutPreview) · วาดอิสระ/แปะรูป/วางการ์ด (ไม่มีขนาดจริง) ให้ใช้กระดานวาด (CanvasSketch) · วาดบนรูปสินค้า ให้ใช้ ImageMarkup",
    doc: "pattern-sheet.md",
  },
  {
    key: "pattern-studio", label: "สตูดิโอแพทเทิร์น (กระดานวาด + ภาพ 3D + แม่แบบทรงกระเป๋า)", code: "PatternStudio · BagTemplateWizard · SewView · AssemblyView · SendCostingModal · PreflightModal · LearnCard · LessonCatalog · ToolDemo · BagPartsModal · ColorwayBar · ComparePanel · GradingPanel · NestPanel · CoachPanel · HandlesPanel · lib/pattern-lessons · lib/pattern-tools · lib/bag-templates · lib/pattern-seams · lib/pattern-assembly · lib/pattern-costing · lib/pattern-check · lib/pattern-edge-map · lib/pattern-edit · lib/pattern-shaping · lib/pattern-bagparts · lib/glb-export · lib/pattern-export · lib/pattern-constraints · lib/pattern-grading · lib/pattern-nest · lib/pattern-photo · lib/pattern-coach · lib/pattern-import-assist · lib/pattern-handles · lib/length-units", category: "feature",
    source: { path: "components/pattern-studio" },
    what: "ครอบตัววาดชิ้นวัสดุเดิม แล้วเพิ่มปุ่มสร้างชิ้นจากแม่แบบทรงกระเป๋า (ใส่ขนาด → ได้ชิ้นแพทเทิร์นครบพร้อมภาพกระเป๋าที่เย็บแล้ว) กับภาพ 3D ของชิ้นบนกระดานที่ขยับตามทันที เลือกชิ้นฝั่งไหนอีกฝั่งสว่างตาม · SewView = เครื่องมือเย็บ (จับคู่ขอบที่เย็บติดกัน + เตือนความยาวไม่เท่ากัน) · AssemblyView = ประกอบชิ้นเป็นกระเป๋า 3D จากตะเข็บ + เย็บทีละขั้น + ติดหู/แผ่นปิดหลังช่องเอง · SendCostingModal = ส่งชิ้นไปเป็นบรรทัดตีราคาของใบงานออกแบบ (ไม่ลบบรรทัดเดิม) · PhotoModal = แกะจากรูป (ลอกเส้นจากรูปแพทเทิร์นกระดาษ ไม่ใช้ AI / คัดลอกคำสั่งไปใช้ AI ของผู้ใช้เองแล้ววางคำตอบกลับ ฟรี / ให้ AI ในระบบประมาณขนาดจากรูปกระเป๋า เสียเงิน) · เครื่องมือเย็บ/แก้ตะเข็บแบบ CLO อยู่บนกระดานวาดเอง (ส่ง sew → ShapeEditor seams) · ใช้ในแอปสตูดิโอแพทเทิร์น /pattern-studio",
    when: "หน้าที่ให้ผู้ใช้ทำแพทเทิร์นกระเป๋า/ชิ้นวัสดุแล้วอยากเห็นภาพ 3D ไปด้วย เช่น แท็บตีราคา (แบบวาด) ใบงานออกแบบ — รับค่าชุดเดียวกับ ShapeEditor แบบฝัง",
    notWhen: "ป๊อปวาดชิ้นเดี่ยวที่ไม่ต้องการ 3D ให้ใช้ ShapeEditor ตรง ๆ · การประกอบเป็นกระเป๋าต้องมีข้อมูลตะเข็บ จึงมีเฉพาะในแอปสตูดิโอแพทเทิร์น (ในแท็บตีราคาเห็นเป็นชิ้นแบน)",
    doc: "pattern-studio.md",
  },
  {
    key: "app-change", label: "ศูนย์งานแก้แอป (ป๊อปขอแก้หน้านี้ + หน้าภาพรวม)", code: "AppChangeRequestModal · useAppChangeMenu · AppChangeHub · lib/app-change", category: "feature",
    source: { path: "components/app-change" },
    what: "จดงานแก้ดีไซน์/จุกจิกผูกกับหน้า — ระบบใส่หน้า + ของกลางที่หน้านั้นใช้ + กล่องในแผนผังการทำงานให้เอง แนบภาพหน้าจอได้ · หน้า /admin/app-changes จัดกลุ่มตามหน้า/ของกลาง/สถานะ ดูผลกระทบของกลาง ส่งเข้าแผนทีม สร้างคำสั่งให้ AI · ป้ายรอขึ้นเว็บ/ขึ้นเว็บแล้วจากรหัส [CH-xxxxxx] ใน commit · เก็บใน issue_reports (page_path/parts/flow_refs)",
    when: "อยากจดว่าหน้านี้ควรแก้อะไร (เมนูโปรไฟล์ → ขอแก้หน้านี้) · ชิ้นงานอื่นอยากรู้ว่าหน้าไหนใช้ของกลางอะไร → partsForPage / pagesForPart ใน lib/app-change",
    notWhen: "พนักงานแจ้งปัญหาการใช้งานทั่วไป ใช้หน้า /issue-report เดิม (ตารางเดียวกัน แต่ไม่มี page_path) · ห้ามทำปุ่มลอยแยก — ศูนย์แจ้งเตือน Pet เป็นของลอยตัวเดียว",
    doc: "app-changes.md",
  },
  {
    key: "block-print", label: "บล็อกพิมพ์ (เปิด .ai → เลือก/รวมชิ้น → ตั้งขนาด → PDF มีเส้นบอกขนาด)", code: "BlockPrintList · BlockPrintEditor · BlockPieceGrouper · BlockLayoutEditor · BlockSymbolsPage · SymbolPickerModal · lib/block-print-layout · lib/block-print-text · lib/block-print-svg · lib/block-print-symbols · lib/block-print · lib/block-print-ai · lib/block-print-pdf", category: "feature",
    source: { path: "components/block-print" },
    what: "เปิดไฟล์ .ai (แบบ PDF Compatible) หรือ .pdf แล้วแยกชิ้นเวกเตอร์ที่เติมสีออกมา ตั้งกว้าง/สูงจริงเป็น ซม./มม. แล้วส่งออก PDF ที่มีแค่ลายสีดำ + เส้นไกด์ + เส้นบอกขนาด ส่งโรงงานทำบล็อก · ภาพบนจอกับ PDF ใช้สูตรวางตำแหน่ง/เส้นบอกขนาดตัวเดียวกัน",
    when: "งานที่ต้องส่งไฟล์ลายขนาดจริงให้โรงงานทำบล็อกปั๊ม/บล็อกพิมพ์ · ที่อื่นที่อยากอ่านเวกเตอร์จากไฟล์ .ai ให้เรียก readAiFile / piecesFromOperatorList ตัวนี้ ไม่เขียนตัวอ่านใหม่",
    notWhen: "ชิ้นแพทเทิร์นตัดผ้า/หนังที่มีเผื่อเย็บ ให้ใช้ ShapeEditor / สตูดิโอแพทเทิร์น · พิมพ์แบ่งหน้า A4 ต่อกัน ให้ใช้ pattern-sheet · วาดอิสระไม่มีขนาดจริง ให้ใช้กระดานวาด",
    doc: "block-print.md",
  },
  {
    key: "fabric-lay", label: "วางแบบบนผ้าลาย (อัลบั้มผ้า + แบบตัดต่อสินค้า + วางชิ้นบนผ้าขนาดจริง → JPEG สรุป)", code: "FabricLayHome · FabricAlbum · FabricModal · PatternEditor · PlanEditor · FabricLayPrintSheet · renderBagSummary · lib/fabric-lay", category: "feature",
    source: { path: "components/fabric-lay" },
    what: "อัลบั้มผ้าลายผืนจริง (รูปถ่าย → จิ้ม 4 มุมดัดตรง StraightenModal + ขนาดจริง + ตรวจระยะ 2 จุด · กรองประเภท/ขนาด) · แบบตัดเก็บต่อ Parent SKU หรือใบงานออกแบบ (ชิ้น = lib/pattern-shape ซม. · ส่วนของกระเป๋า · จำนวน · คู่พลิก · เผื่อเย็บ · โยน SVG/DXF/PNG หรือดึงจากสตูดิโอแพทเทิร์น) · แผนวาง: กระเป๋าหลายใบบนผ้า 1 ผืน ลาก/หมุน/พลิก เตือนล้นผ้า/ทับกัน/ทับส่วนที่ตัดแล้ว · JPEG สรุปต่อใบ (รูปกระเป๋า + ตำแหน่งบนผ้า + ชิ้นที่ตัดออกมา + คำอธิบาย) + คำสั่ง ChatGPT · ใบตัดผ้า · กดตัดแล้ว = หักพื้นที่ผ้า",
    when: "ตัดชิ้นกระเป๋าจากผ้าลายผืนใหญ่ที่ต้องเลือกตำแหน่งลาย (ผ้าทอ/ผ้าพิมพ์ลายภาพ) แล้วอยากเห็นผล/สั่ง AI วาดรูปสินค้า · สูตรวางชิ้นบนผ้า (หมุน/พลิก/เช็กทับ/คำอธิบายตำแหน่ง) เรียก lib/fabric-lay ไม่เขียนใหม่",
    notWhen: "คิดผ้าที่ต้องซื้อ/วางชิ้นอัตโนมัติให้ประหยัด (ผ้าพื้น ไม่สนลาย) → เครื่องคิดเลขผ้า lib/fabric-calc / วางแผนตัดผ้า lib/fabric-plan · วาดแพทเทิร์นใหม่ → สตูดิโอแพทเทิร์น · ดัดรูปเอกสารทั่วไป → photo-capture",
    doc: "fabric-lay.md",
  },
  {
    key: "embroidery", label: "ไฟล์ปัก (โลโก้เวกเตอร์ → ฝีเข็ม → .DST ส่งร้านปัก)", code: "EmbroideryList · EmbroideryEditor · SelectStep · StitchPreview · EmbroiderySheet · lib/embroidery · lib/embroidery-pes", category: "feature",
    source: { path: "components/embroidery" },
    what: "เปิดโลโก้ .ai/.pdf/.svg (ตัวอ่านเดียวกับบล็อกพิมพ์ — ได้สีพื้นด้วย) → ตั้งขนาดจริง ความแน่นตามผ้า ชนิดฝีเข็มตามสี (อัตโนมัติ/ถมเต็ม/ซิกแซก/เดินเส้น) → คำนวณฝีเข็มในเบราว์เซอร์ ดูตัวอย่าง+เล่นลำดับ → ดาวน์โหลด .DST / .PES + ใบสั่งปัก · ขั้นเลือกส่วนที่จะปัก (แยกหลายงานได้) · ซูม/คลิกชิ้นตั้งฝีเข็ม · เตือนแบบกลุ่ม · ผูก Parent SKU",
    when: "อยากได้ไฟล์เครื่องปัก (.DST) จากลายเวกเตอร์ · ที่อื่นที่ต้องการฝีเข็ม/เขียน-อ่านไฟล์ DST ให้เรียก buildPlan / buildDst / readDst ใน lib/embroidery ไม่เขียนใหม่",
    notWhen: "ลายจากรูปถ่าย/บิตแมป (ต้องวาดเวกเตอร์ก่อน) · งานพิมพ์บล็อก/สกรีน ใช้บล็อกพิมพ์ · ไฟล์ปักที่ต้องสวยระดับร้าน digitize (ตัวหนังสือเล็กมาก) ยังต้องให้คนทำ",
    doc: "embroidery.md",
  },
  {
    key: "pattern-3d", label: "ตัวแสดงชิ้นแพทเทิร์นเป็นภาพ 3D", code: "Pattern3D · lib/three-loader", category: "feature",
    source: { path: "components/pattern-3d" },
    what: "วาดชิ้นแพทเทิร์นเป็นแผ่น 3D วางบนโต๊ะ (มีรูเจาะจริง เส้นเย็บ ป้ายชื่อ) หรือวาดกระเป๋าที่ประกอบแล้วจากแม่แบบทรง หรือกระเป๋าที่ประกอบจากชิ้นจริงกับตะเข็บ (mode assembly) หรือภาพจำลองวัสดุทิ้งตัวแบบทดลอง (mode sim · lib/pattern-sim) หมุน ซูม แยกชิ้นดู คลิกเลือกชิ้นได้ ไลบรารี 3D โหลดจาก public/vendor ตอนเปิดครั้งแรก ไม่ทำให้หน้าอื่นหนัก",
    when: "ต้องการให้เห็นชิ้นแพทเทิร์นหรือกระเป๋าจากแม่แบบเป็นภาพ 3D",
    notWhen: "รูปสินค้าจริง/ภาพถ่าย ใช้ตัวแสดงรูปเดิม · ห้ามลง three.js เป็นแพ็กเกจ (ขั้น build เสี่ยงหน่วยความจำหมด) ให้ใช้ loadThree จาก lib/three-loader",
    doc: "pattern-studio.md",
  },
  {
    key: "warehouse-3d", label: "ภาพผังคลัง 3 มิติ (สาขา › ตึก › ชั้น › ชั้นวาง)", code: "Warehouse3D · siteModel/buildingModel/floorModel · lib/warehouse-layout", category: "feature",
    source: { path: "components/warehouse-3d" },
    what: "วาดผังคลังเป็นภาพ 3D: ภาพรวมตึกในสาขา · ตึกเดียวที่ทุกชั้นลอยซ้อนกัน · ผังชั้นที่เห็นชั้นวางทุกระดับ/ช่อง หมุน ซูม เลื่อน กดเลือก (Shift = หลายตัว) ลากย้าย จุดจับยืด/หด/หมุนบนโมเดล มุมมองบน 2D (เมาส์และนิ้ว) · ชั้นวางเหล็กเปิดโล่ง ความสูงแต่ละระดับไม่เท่ากันได้ · โครงอาคาร (ผนังรอบตึกอัตโนมัติ · ผนังภายใน · เสา · ประตู/หน้าต่างเลื่อนตามผนัง · บันได) · เครื่องมือ setTool (เลือก/มือ/หมุนมุมมอง/ปรับขนาด/วัดระยะ/วาดผนัง · Space ค้าง = มือ) ใช้คู่กล่องเครื่องมือ board-kit · โซนพื้นเป็นโมเดล (โต๊ะแพ็ก/บันไดขึ้นลง/ลิฟต์/ประตูโหลดของ/ทางเดิน+ลูกศร) · วัตถุ 15 ชนิด (ตู้ ล็อกเกอร์ pegboard โต๊ะ ชั้นเลื่อนบนราง พาเลท ฯลฯ · ITEM_DEF) · กองกล่องจริงทีละใบ (ของในกล่อง/ขนาด/ซ้อนกี่ชั้น · ในช่องชั้นวางได้ · ลากย้าย · ค้นของ · ป้าย QR /inventory/layout/box-labels) · ตัวกั้น + ของติดผนัง (snapWallItem) · พรีวิวเวอร์ชัน (กรอบส้ม/แผ่นแดง) · ตัวช่วยคำนวณผัง (ชนกันไหม หาที่ว่างใกล้สุด หมุนรอบจุดกลาง ทางเดินแคบ จัดแนว วางเป็นแถว สีตามโซน รหัสช่อง คัดลอกชั้น ผนัง/ที่เปิดประตู เทมเพลต เทียบเวอร์ชัน) อยู่ที่ lib/warehouse-layout · ใบพิมพ์ผัง lib/warehouse-layout-print",
    when: "ต้องการแสดงหรือจัดตำแหน่งของในคลังเป็นภาพ 3 มิติ (หน้า /inventory/layout)",
    notWhen: "ผังไหลของสต็อกตามโซน (ซื้อ→RAW→WIP→FG) ใช้หน้า /inventory/map · ชิ้นแพทเทิร์น/กระเป๋า ใช้ pattern-3d · ห้ามลง three.js เป็นแพ็กเกจ ใช้ loadThree",
    doc: "warehouse-layout-3d.md",
  },
  {
    key: "warehouse-bin-picker", label: "ป๊อปเลือกช่องเก็บจากผังคลัง 3D", code: "WarehouseBinPickerModal · WarehouseScopePickerModal · findNextUncountedBin · useCountDiffRule · DiffRuleField · CountLegend", category: "feature",
    source: { path: "components/warehouse-bin-picker" },
    what: "เปิดผังคลัง 3D (ตัววาดเดิม warehouse-3d) ให้แตะช่อง/ชั้น แล้วส่งรหัสช่องกลับ (A-2F-R-03-2-1) · เห็นของในช่องก่อนเลือก (รูป ชื่อ ยอดล่าสุด · วางตรง/ในกล่อง/ผลนับรอบนี้) · ระบายสีรอบนับ 4 แบบ ยังไม่นับ/กำลังนับ (มีคนบันทึกใน 10 นาที + ชื่อ)/นับแล้ว/ต่างจากระบบมาก (เกณฑ์ % หรือชิ้น จำต่อคน) · ค้นสินค้าแล้วไฮไลต์ช่องทุกชั้นของคลัง · ปุ่มช่องว่าง (เรียงใกล้ช่องปัจจุบัน) + เตือนช่องเต็ม/ใกล้เต็ม (กล่อง ≥90% หรือเกิน 3 ชนิด) · findNextUncountedBin = ช่องถัดไปที่ยังไม่นับ (ไม่โหลด 3D · ส่ง holders = เฉพาะส่วนของฉัน) · โหมดเลือกขอบเขต WarehouseScopePickerModal (./scope) = เลือกทั้งตึก/ทั้งชั้น/ทั้งโซน/หลายชั้นวาง + คนนับ + เตือนซ้อนกับส่วนที่มีคนนับ (เปิดรอบนับจากผัง · กติกา lib/stock-count-parts) · กติกา pure lib/warehouse-bin-picker (มีเทสต์)",
    when: "หน้าไหนต้องให้คนเลือกช่องเก็บของในคลัง (นับสต๊อก · รับของเข้าช่อง · ย้ายของ) — ใช้ป๊อปนี้คู่กับช่องพิมพ์/สแกนรหัสช่องเดิม · หน้าที่มีปุ่มเปิดป๊อปให้ import แบบ dynamic (โหลดตอนกดเท่านั้น)",
    notWhen: "จัดผัง/ใส่-ย้ายของในช่องจริง ใช้หน้า /inventory/layout · ห้ามทำตัววาดผังหรือตัวเลือกช่องตัวที่ 2 · ห้ามคิดสีสถานะรอบนับเอง ใช้ binCountStatus (lib/warehouse-layout)",
    doc: "warehouse-bin-picker.md",
  },
  {
    key: "print-history", label: "ป้ายพิมพ์แล้ว N ครั้ง", code: "PrintHistoryBadge", category: "print",
    source: { path: "components/print-history" },
    what: "บอกว่าเอกสารนี้พิมพ์ไปกี่ครั้ง ล่าสุดเมื่อไหร่ ใครพิมพ์",
  },
  {
    key: "doc-print-lock", label: "พิมพ์แล้วล็อก + ปลดล็อก", code: "DocLockBanner · DocPrintChip · useDocLock", category: "print",
    source: { path: "components/doc-print-lock" },
    what: "เอกสารที่พิมพ์ให้ลูกค้าแล้วล็อกไม่ให้แก้ · ป้ายพิมพ์แล้ว/ยังไม่พิมพ์ในตาราง · ปลดล็อกต้องมีสิทธิ์ sales.unlock_printed + เหตุผล · ล็อกกลับได้ · ทำเป็นใบใหม่",
    when: "เอกสารขายที่ส่งให้ลูกค้าแล้วห้ามแก้เงียบ ๆ (ใบเสนอราคา · ใบสั่งขาย) — เพิ่มประเภทที่ LOCK_DOC_TYPES ใน lib/doc-print-lock + เช็กฝั่ง API ด้วย docLockError",
    notWhen: "แค่อยากโชว์ว่าพิมพ์กี่ครั้ง (ไม่ล็อก) — ใช้ PrintHistoryBadge · ใบเช็กภายใน/ใบงาน ไม่ต้องล็อก",
    doc: "doc-print-lock.md",
  },
  {
    key: "pdfme-designer", label: "ตัวออกแบบเอกสารแบบลากวาง", code: "PdfmeDesigner", category: "print",
    source: { path: "components/pdfme-designer" },
    what: "ลากช่องข้อความ/ตาราง/รูป วางบนกระดาษ (pdfme) ฟอนต์ไทยพร้อม เก็บเป็นแม่แบบใน erp_report_templates",
    when: "ออกแบบแม่แบบเอกสารแบบไม่เขียนโค้ด (ตอนนี้หน้าพิมพ์ที่ใช้ได้จริง = ใบสั่งงานผลิต)",
    notWhen: "แม่แบบ HTML ปกติ — แก้ที่หน้าแม่แบบเอกสาร /admin/report-templates",
    doc: "report-template-designer.md",
  },
  {
    key: "report-usage", label: "ทะเบียนหน้าพิมพ์ที่ใช้แม่แบบ", code: "REPORT_USAGES · usageMatch", category: "print",
    source: { path: "lib/report-usage" },
    what: "บอกว่าเอกสารแต่ละประเภทพิมพ์ที่หน้าไหน และหน้านั้นหยิบแม่แบบใบไหน (หลัก / ที่เลือก / ตามรหัส)",
    when: "ทำหน้าพิมพ์ใหม่ที่อ่านแม่แบบจาก /api/admin/report-templates → เพิ่มแถวที่นี่",
    doc: "report-template-designer.md",
  },

  // ───────── แจ้งเตือน ─────────
  {
    key: "notification-bell", label: "กระดิ่งแจ้งเตือน", code: "NotificationBell", category: "notify",
    source: { path: "components/notification-bell" },
    what: "รายการแจ้งเตือนในแอป กดอ่านแล้ว",
    legacyKey: "notification_bell",
  },
  {
    key: "web-push", label: "แจ้งเตือนเด้งบนเครื่อง", code: "useWebPush", category: "notify",
    source: { path: "components/web-push" },
    what: "เปิด/ปิดรับแจ้งเตือนเด้งบนมือถือและคอม",
    doc: "web-push.md",
  },
  {
    key: "work-popup", label: "ป๊อปเตือนงานตอนเข้าระบบ", code: "WorkPopupHost", category: "notify",
    source: { path: "components/work-popup" },
    what: "เด้งเตือนงานค้างตอนเปิด ERP (ตั้งเงื่อนไขได้) + ศูนย์แจ้งเตือนแบบแท็บ (ตัว Pet) — ปรับความกว้างได้ ยิ่งกว้างยิ่งเตี้ย · จัดลำดับ/เปิด-ปิดแท็บเองได้",
    when: "แจ้งเตือนของแอปใหม่ที่อยากรวมไว้ที่เดียว → เพิ่มเป็นแท็บ (FloatTab + CENTER_TABS)",
    notWhen: "ห้ามสร้างป๊อป/ปุ่มลอยแจ้งเตือนแยกของแต่ละแอป",
  },
  {
    key: "line-send", label: "ส่งข้อความ LINE", code: "lib/line-send", category: "notify",
    source: { path: "lib/line-send" },
    what: "ด่านกลางส่งข้อความ LINE (นับโควตา กันส่งซ้ำ)",
    when: "ทุกการส่ง LINE",
    notWhen: "ห้ามยิง LINE API เองในหน้า/API อื่น",
  },
  {
    key: "discord-events", label: "แจ้ง Discord ตามเหตุการณ์ (คิว + ช่วงเงียบ)", code: "lib/discord-events-server", category: "notify",
    source: { path: "lib/discord-events-server" },
    what: "enqueueDiscordEvent(admin, key, {vars, link, dedupeKey}) — ลงคิวแล้วส่งเข้าห้องตามค่าตั้งหน้า /admin/discord แท็บแจ้งเหตุการณ์ · ช่วงเวลาเงียบ/สรุปรายวัน/กันซ้ำ/ลองใหม่/ประวัติ ครบในตัว · ไม่แท็กใคร",
    when: "เหตุการณ์ใหม่ที่อยากแจ้งเข้า Discord → เพิ่ม 1 รายการใน DISCORD_EVENTS (lib/discord-events) + เรียก enqueue 1 บรรทัดที่จุดเกิดเหตุ",
    notWhen: "ห้ามเรียก discordSend เองเพื่อแจ้งเหตุการณ์ (ข้ามช่วงเงียบ/ไม่มีประวัติ) · การ์ดรูปเดิม (รูป Parent SKU · SAMPLE) ใช้ discordQuietFor + logDiscordCardSent",
  },
  {
    key: "chat-inbox", label: "ห้องแชทรวม (แชทลูกค้าทุกช่องทาง)", code: "lib/chat", category: "notify",
    source: { path: "lib/chat" },
    what: "รับ/ตอบแชทลูกค้าทุกช่องทางที่เดียว (/chat) — ตาราง chat_conversations/chat_messages + ตัวต่อช่องทางแบบเดียวกัน · กติกาตอบฟรี/ยังไม่ตอบ/แจ้งเตือน",
    when: "ต่อแชทช่องทางใหม่ (Lazada/Shopee/TikTok/Meta) → ไฟล์ตัวต่อ 1 ไฟล์ + 1 บรรทัดใน lib/chat/registry · ข้อความเข้าทุกช่องทาง → ingestInbound (lib/chat/store)",
    notWhen: "ห้ามทำหน้าแชท/ตารางเก็บแชทแยกต่อช่องทาง · ส่ง LINE ถึงลูกค้าต้องผ่านตัวส่งกลาง lib/line-send",
    doc: "chat-inbox.md",
  },
  {
    key: "line-erp-user", label: "คนไลน์ → บัญชี ERP", code: "lib/line-erp-user-server", category: "notify",
    source: { path: "lib/line-erp-user-server" },
    what: "บอกว่าคนไลน์คนนี้ใช้บัญชี ERP ไหนทำงานแทน (ผูกเองที่ /account/line หรือพนักงานที่ HR ยืนยันแล้ว + มีบัญชี) · ยังใช้ไม่ได้ = เหตุผล not_linked / wait_hr / blocked",
    when: "ทุกอย่างที่ทำงานใน ERP แทนคนนั้นผ่านไลน์ — ผู้ช่วยสั่งงานในแชต · หน้าเล็ก \"งานของฉัน\" (/a?me=tasks) · สิทธิ์ใช้ loadUserAccess ต่อ",
    notWhen: "ห้ามค้น user_profiles.line_user_id เองในแต่ละงาน · หน้าเว็บต้องตรวจ id_token ใหม่ทุกครั้ง (verifyLineIdToken) ไม่เชื่อ userId จากเบราว์เซอร์",
    doc: "line-task-view.md",
  },
  {
    key: "line-task-view", label: "หน้าเล็ก \"งานของฉัน\" ในไลน์", code: "app/a/tasks-view · lib/line-task-view(-server)", category: "feature",
    source: { path: "lib/line-task-view" },
    what: "LIFF /a?me=tasks[&task=] ล็อกอินด้วยไลน์ — งานรอฉันตรวจ/ฉันทำอยู่/เกินกำหนด · รูป · รายละเอียดสินค้า + ความพร้อม · อนุมัติ/ตีกลับ (เหตุผล + แนบรูป) · รับงาน · งานย่อย เริ่ม/ส่งตรวจ/อนุมัติ/ขอแก้ · ย้อนได้ 10 นาที",
    when: "ลิงก์งานจากไลน์ (ปุ่มเมนูล่าง \"งานของฉัน\" · การ์ดผู้ช่วย \"เหลืองานอะไร\" · แจ้งเตือนกลุ่มงาน {link}) → ใช้ taskLiffLink(id)",
    notWhen: "ห้ามทำหน้าอนุมัติงานในไลน์หน้าที่ 2 · ทุกการแก้ต้องผ่าน updateCreativeTask / updateCreativeSubtask (ตัวเดียวกับหน้าเว็บ)",
    doc: "line-task-view.md",
  },
  {
    key: "creative-subtask-update", label: "ตัวแก้งานย่อย (Task)", code: "lib/creative-subtask-update-server", category: "data",
    source: { path: "lib/creative-subtask-update-server" },
    what: "แก้งานย่อยครบทุกกติกา: สิทธิ์อนุมัติ/ขอแก้/ยกเลิก · เส้นทางสถานะ · เริ่ม/ยกเลิกเริ่ม · sync รูป/ข้อความเข้าสินค้า + ถอดกลับ · แจ้งเตือน + กลุ่มไลน์ · audit · เลื่อนสถานะงานหลัก",
    when: "ทุกที่ที่เปลี่ยนงานย่อย — PATCH /api/creative-tasks/[id]/subtasks (หน้าเว็บ) · หน้าเล็กในไลน์ (lib/line-task-view-server)",
    notWhen: "ห้าม update erp_creative_subtasks.status ตรง ๆ (ข้าม sync/แจ้งเตือน/audit)",
    doc: "line-task-view.md",
  },
  {
    key: "voice-assistant-brain", label: "สมองผู้ช่วยสั่งงาน (ปุ่มไมค์ + LINE)", code: "lib/voice-assistant-brain-server", category: "notify",
    source: { path: "lib/voice-assistant-brain-server" },
    what: "ข้อความ/คำพูด → จะทำอะไร (เปิดหน้า · เปิดเอกสาร · เพิ่ม SKU · สถานะร้าน ฯลฯ) ผ่านด่าน AI กลาง · เห็นเฉพาะหน้าที่คนนั้นมีสิทธิ์ · ลงประวัติ voice_command ทุกครั้ง",
    when: "ทุกช่องทางที่ให้คนสั่งงานด้วยภาษาคน — ปุ่มไมค์บนเว็บ (/api/voice-assistant/command) · แชต LINE บอทบริษัท (lib/voice-line-server) · คำสั่งใหม่เพิ่มที่ lib/voice-assistant ที่เดียว",
    notWhen: "ห้ามทำตัวเข้าใจคำสั่งตัวที่ 2 ต่อช่องทาง · ห้ามให้ผู้ช่วยบันทึกเองโดยไม่มีคนกด (LINE = ส่งลิงก์ฟอร์มที่กรอกไว้ lib/voice-link-token)",
    doc: "voice-assistant.md",
  },
  {
    key: "ai-connect", label: "ประตู ERP ให้ Claude / Codex (MCP)", code: "app/api/mcp · lib/ai-connect · lib/ai-connect-server · lib/ai-connect-oauth · lib/mcp/erp-tools-server", category: "system",
    source: { path: "lib/ai-connect-server" },
    what: "ให้ AI ภายนอก (Claude Code · Codex · แอป Claude เว็บ/มือถือ) เรียกเครื่องมือ ERP ด้วยรหัสส่วนตัว erp_pat_ หรือล็อกอินด้วยบัญชี ERP (OAuth 2.1 · erp_oat_ · หน้าอนุญาต /auth/authorize) — ทั้งสองแบบอยู่ในตาราง erp_api_tokens จัดการที่ /account/ai-connect · ทำได้เท่าสิทธิ์เจ้าของรหัส · ระดับ บันทึกตรง/ร่าง/อ่าน/ปิด ตั้งตามตำแหน่ง+ยกเว้นรายคน · ภาษาที่คุยรายคน (EN = แปลไทยกลับให้ดู) · จำกัด 60 ครั้ง/นาที · ลง audit ai_connect.tool ทุกครั้ง · ไม่กินเครดิต AI ของ ERP · งานที่ Claude ทำได้ (แท็บ ?tab=jobs · ตาราง erp_ai_connect_jobs · เครื่องมือ start_job + กล่องติ๊กในแชต MCP Apps ui://erp/job-checklist) · กล่องแกลเลอรีรูป ui://erp/photo-gallery · สร้างงาน (create_task ใช้ lib/creative-task-create-server ตัวเดียวกับหน้าเว็บ) · อ่าน Design Dashboard / Content Calendar / Contents (lib/mcp/erp-content-tools-server) · สั่งด้วยเสียง (lib/mcp/erp-voice-tools-server · ฟังรหัส lib/voice-code · ย้อนทั้งรอบ lib/record-version-round-server) · สร้าง/แก้/ย้ายสถานะงาน = lib/creative-task-create-server + lib/creative-task-update-server (ตัวเดียวกับหน้าเว็บ) · แม่แบบงาน lib/task-template-apply · ร่างสินค้าใหม่ lib/ai-new-product-drafts-server (ฟอร์ม master-crud ?new=1&ai_draft=)",
    when: "เพิ่มงานให้ Claude/Codex สั่งได้ → เพิ่มเครื่องมือใน ERP_TOOLS + runTool (lib/mcp/erp-tools-server) หรือแยกโมดูลแบบ lib/mcp/erp-task-tools-server (งาน WIP + ความพร้อม) · ตรวจรหัสด้วย authenticateAiConnect",
    notWhen: "ห้ามใช้ guardApi กับรหัสส่วนตัว (guardApi อ่าน Bearer เป็นการล็อกอินเบราว์เซอร์) · ห้ามให้ AI เขียนช่องคำนวณ (platform_description) · ห้ามทำประตู/ตัวตรวจรหัส/ประตูล็อกอิน OAuth ตัวที่ 2 (ต่อยอด lib/ai-connect-oauth-server)",
    doc: "ai-connect.md",
  },
  {
    key: "ai-draft-review", label: "ร่างจาก AI + กล่องตรวจร่าง", code: "AiDraftReview · lib/ai-drafts-server", category: "feature",
    source: { path: "components/ai-draft-review" },
    what: "ที่เก็บร่างกลาง (ตาราง ai_drafts) + กล่องตรวจบนป๊อป Parent SKU: เทียบของเดิม→ร่างทีละช่อง · ติ๊กเลือก · แก้ก่อนใช้ · ส่งกลับให้แก้ (แจ้งคนร่าง) · ทิ้ง (กู้คืน 30 วัน) · ใช้ร่าง = บันทึกตามทางกลาง + ปุ่มย้อนกลับ · โชว์คำแปลกลับ Meaning",
    when: "งานที่ AI/คนนอกเขียนแล้วต้องให้หัวหน้าตรวจก่อนลงข้อมูลจริง (รอบนี้ = ข้อความสินค้าจาก Claude/Codex บัญชีระดับ \"ร่าง\")",
    notWhen: "ร่างฟอร์มที่ผู้ใช้พิมพ์ค้างในเบราว์เซอร์ ใช้ useFormDraft · ห้ามสร้างตารางร่างตัวที่ 2",
    doc: "ai-connect.md",
  },
  {
    key: "product-text-save", label: "ทางบันทึกข้อมูลสินค้าฝั่งเซิร์ฟเวอร์ (ข้อความ · หมวด · รับประกัน · ขนาด · สี SKU)", code: "saveProductFields · saveProductText", category: "system",
    source: { path: "lib/product-text-save-server" },
    what: "บันทึกชื่อ/แนะนำ/รายละเอียด (ไทย+อังกฤษ) ของ Parent SKU เหมือนปุ่มบันทึก: สิทธิ์ระดับฟิลด์ตามตำแหน่ง · จดเวอร์ชันเก่าติดป้ายรอบ (ย้อนทั้งรอบได้) · audit จากอะไรเป็นอะไร · Platform Description คำนวณใหม่",
    when: "งานที่ไม่มีการล็อกอินผ่านเบราว์เซอร์แต่ต้องแก้ข้อความสินค้า (ประตู Claude/Codex · หัวหน้ากดใช้ร่าง AI)",
    notWhen: "หน้าจอที่ผู้ใช้กดบันทึกเองใช้ PATCH /api/master-v2 ตามเดิม · ช่องอื่นนอกข้อความ 6 ช่องยังไม่รองรับ",
    doc: "ai-connect.md",
  },
  {
    key: "product-writing-context", label: "ข้อมูลประกอบการเขียนรายละเอียดสินค้า", code: "loadProductWritingFacts · loadWritingPrompts", category: "system",
    source: { path: "lib/product-writing-context-server" },
    what: "รวมข้อมูลสินค้า แบรนด์+การ์ดแบรนด์ Collection หมวด แท็ก กฎตามประเภท สี/ไซซ์/ราคาจาก SKU ลูก ขนาดที่วัด + คำสั่งการเขียนของเจ้าของ (รวม+รายช่อง) + FIELD_SHAPE",
    when: "ทุก AI ที่เขียนรายละเอียดสินค้า — ปุ่ม AI ในระบบ (/api/ai/product-detail) และประตู Claude/Codex (get_product) ใช้ชุดเดียวกัน",
    notWhen: "ห้ามดึงกฎ/คำสั่งการเขียนเองในแต่ละ route",
    doc: "ai-connect.md",
  },
  {
    key: "parent-sku-search", label: "ค้นหาสินค้าแม่ (รหัส/ชื่อ) ฝั่งเซิร์ฟเวอร์", code: "searchParentSkus", category: "system",
    source: { path: "lib/parent-sku-search-server" },
    what: "ค้น Parent SKU ทุกคำต้องเจอในรหัส/ชื่อไทย/อังกฤษ/ชื่อ SKU · ข้ามที่ปิดใช้ · รหัสตรงขึ้นก่อน",
    when: "ผู้ช่วย LINE · ประตู Claude/Codex · งานฝั่งเซิร์ฟเวอร์ที่ต้องหาสินค้าจากคำพิมพ์",
    notWhen: "หน้าจอให้คนเลือกสินค้าใช้ ParentSkuPicker",
  },
  {
    key: "line-identity", label: "ตัวแยกคนในไลน์ (พนักงาน/ลูกค้า)", code: "lib/line-identity", category: "notify",
    source: { path: "lib/line-identity" },
    what: "บอกว่าคนไลน์คนนี้เป็นแอดมิน (บัญชี ERP + สิทธิ์ admin.users) พนักงานคนไหน ลูกค้าร้านไหน ถูกระงับ หรือไม่รู้จัก — อ่าน user_profiles + line_memberships + line_customer_links",
    when: "ทุกงานที่บอทต้องรู้ว่าใครทักมาก่อนให้ข้อมูลส่วนตัว (ไลน์บริษัท · สลิป · งานเหมา · ออเดอร์ลูกค้า)",
    notWhen: "ห้ามค้น line_user_id เองในแต่ละงาน · หน้าที่โชว์ตัวเงินต้องตรวจ ID token ใหม่ (verifyLineIdToken) ไม่ใช่เชื่อ userId จากแชตอย่างเดียว",
    doc: "line-company-oa.md",
  },
  {
    key: "line-company", label: "ไลน์บริษัท (เมนูล่างจอต่อคน)", code: "lib/line-company", category: "notify",
    source: { path: "lib/line-company" },
    what: "LINE OA ตัวเดียวให้พนักงาน+ลูกค้า+แอดมินทักแชท · เมนูล่างจอ 4 ชุดสลับตามคน (แอดมินเป็นแท็บ) · ปุ่มตั้งเองได้ในศูนย์ LINE (ย้อนได้) · QR 3 ใบ + QR รายร้าน (lib/line-company-qr) สแกนแล้วผูกตัวตนตามชนิด · ปุ่มเมนู = postback cmp=… ตอบฟรี · ปุ่มเงินเดือน/ใบเตือน/งานเหมา (lib/line-self-view) + สถานะงาน/ตารางส่งงานลูกค้า (lib/line-customer-view · ไม่มีราคา) = เปิดหน้าเล็กในไลน์ /a?me= · แชทลูกค้าส่งต่อห้องแชทรวม",
    when: "เพิ่มงานใหม่ให้พนักงาน/ลูกค้าในไลน์ → เพิ่มปุ่มใน COMPANY_ACTIONS + companyReplyText (lib/line-company) แล้วไปเพิ่มปุ่มในศูนย์ LINE → สร้างเมนูในไลน์ใหม่",
    notWhen: "ห้ามทำบอท/ตัวรับไลน์ตัวที่ 2 สำหรับพนักงานหรือลูกค้า · ห้ามพิมพ์ตัวเงินในแชต",
    doc: "line-company-oa.md",
  },
  {
    key: "bell-switch", label: "สวิตช์เปิด/ปิดกระดิ่งที่ส่งตรง", code: "lib/bell-switch", category: "notify",
    source: { path: "lib/bell-switch" },
    what: "เช็กว่าแอดมินปิดกระดิ่งเรื่องนี้ไว้ไหม ก่อนส่งกระดิ่งที่โค้ดส่งตรง (ไม่ผ่านกฎ) · สวิตช์อยู่ในแผงกระดิ่งของแผนผังการทำงาน",
    when: "ส่งกระดิ่งถึงคนที่เกี่ยวข้องกับเอกสารด้วยโค้ดเอง (insert erp_notifications / erp_notify) → bellAllowed / dropDisabledBells ก่อนส่ง แล้วลงเรื่องใน lib/flow-map-notify",
    notWhen: "กระดิ่งที่ส่งตามกฎ (erp_notify_for_event) เปิด/ปิดที่กฎอยู่แล้ว · ความปลอดภัย/ปุ่มกดขอเอง ห้ามให้ปิด",
    doc: "flow-map.md",
  },

  // ───────── ระบบ / สิทธิ์ ─────────
  {
    key: "auth", label: "สิทธิ์ผู้ใช้ (หน้าจอ)", code: "usePermission · AccessDenied", category: "system",
    source: { path: "components/auth" },
    what: "เช็กว่าใครเห็นหรือกดอะไรได้ ซ่อนปุ่มที่ไม่มีสิทธิ์ โชว์หน้าไม่มีสิทธิ์",
    when: "ทุกหน้าและทุกปุ่มที่ต้องมีสิทธิ์",
    doc: "phase-1-1-permissions.md",
  },
  {
    key: "api-auth", label: "ด่านสิทธิ์ฝั่งเซิร์ฟเวอร์", code: "guardApi · apiCan", category: "system",
    source: { path: "lib/api-auth" },
    what: "เช็กสิทธิ์ก่อนให้ API ทำงาน (ไม่มีสิทธิ์ = ตอบ 401)",
    when: "ทุก API ที่อ่าน/แก้ข้อมูลสำคัญ",
  },
  {
    key: "audit", label: "ประวัติว่าใครทำอะไร", code: "lib/audit", category: "system",
    source: { path: "lib/audit" },
    what: "บันทึกการสร้าง แก้ ลบ อนุมัติ พร้อมค่าเก่า/ใหม่รายช่อง",
    when: "ทุกการบันทึกข้อมูลสำคัญ",
    legacyKey: "audit_log",
  },
  {
    key: "icon", label: "ไอคอนกลาง", code: "Icon", category: "system",
    source: { path: "components/icon" },
    what: "วาดไอคอนจากทะเบียนไอคอน แอดมินเปลี่ยนชุด/สีได้ที่ /admin/icons",
    when: "ทุกไอคอนในหน้าจอ",
    notWhen: "ห้ามใช้อีโมจิในหน้าใหม่ · บอกชนิดไฟล์ (JPG/PSD/PDF) → ใช้ไอคอนประเภทไฟล์ (FileTypeIcon)",
    doc: "icon-system.md",
  },
  {
    key: "file-type-icon", label: "ไอคอนประเภทไฟล์", code: "FileTypeIcon", category: "file",
    source: { path: "components/file-type-icon" },
    what: "ไอคอนกระดาษพับมุม + แถบสีบอกนามสกุล (JPG · CR2 · PSD · AI · PDF · DXF · SEW ... 65 ชนิด 13 กลุ่ม) + ป๊อปเลือกประเภทไฟล์ (FileTypePickerModal) · ทะเบียนนามสกุล/สีอยู่ lib/file-types",
    when: "บอกว่าไฟล์ชนิดไหนด้วยภาพ: กล่องไฟล์ในกระดาน flowchart · รายการไฟล์แนบ · คลังไฟล์ · รายการไฟล์ใน Drive",
    notWhen: "ไอคอนเมนู/ปุ่มทั่วไป → ใช้ไอคอนกลาง (Icon) · รูปตัวอย่างของไฟล์จริง → ใช้ภาพ thumbnail",
    doc: "file-type-icon.md",
  },
  {
    key: "i18n", label: "สลับภาษา ไทย / อังกฤษ", code: "useT", category: "system",
    source: { path: "components/i18n" },
    what: "แปลข้อความตรงจุด ตามภาษาที่ผู้ใช้เลือก",
    doc: "bilingual-content.md",
  },
  {
    key: "money-calc", label: "คำนวณเงิน", code: "lib/money", category: "system",
    source: { path: "lib/money" },
    what: "ปัดเศษ จัดรูปแบบตัวเลขเงิน ใช้สูตรเดียวกันทั้งระบบ",
    notWhen: "ห้ามคำนวณ/ปัดเศษเงินเองในหน้า",
  },
  {
    key: "recent-picks", label: "จำตัวที่เลือกล่าสุด", code: "lib/recent-picks", category: "system",
    source: { path: "lib/recent-picks" },
    what: "จำรายการที่ผู้ใช้เลือกบ่อย/ล่าสุด ให้ขึ้นก่อนในตัวเลือก",
    doc: "recent-picks.md",
  },
  {
    key: "refresh-bus", label: "สั่งหน้าอื่นโหลดใหม่", code: "lib/refresh-bus", category: "system",
    source: { path: "lib/refresh-bus" },
    what: "บันทึกที่หนึ่ง แล้วหน้า/แผงอื่นที่เปิดอยู่โหลดข้อมูลใหม่เอง",
  },
  {
    key: "storage-policy", label: "กฎที่เก็บไฟล์", code: "lib/storage-policy", category: "system",
    source: { path: "lib/storage-policy" },
    what: "ไฟล์หมวดไหนเก็บที่ R2 / Supabase / Google Drive",
    doc: "storage-policy.md",
  },
  {
    key: "r2", label: "ที่เก็บรูป Cloudflare R2", code: "lib/r2", category: "system",
    source: { path: "lib/r2" },
    what: "อัปโหลด/อ่าน/ลบไฟล์ใน R2",
    legacyKey: "cloudflare_r2",
  },
  {
    key: "paid-services", label: "ทะเบียน AI / API ที่เสียเงิน", code: "lib/paid-services", category: "system",
    source: { path: "lib/paid-services" },
    what: "จุดที่ใช้ AI หรือบริการเสียเงิน เปิด/ปิด งบต่อเดือน",
    when: "เพิ่มการเรียก AI หรือ API เสียเงินใหม่ ต้องลงทะเบียนที่นี่",
    doc: "paid-services.md",
  },
  {
    key: "flow-map", label: "แผนผังการทำงาน", code: "lib/flow-map", category: "system",
    source: { path: "lib/flow-map" },
    what: "กดอะไรแล้วไปอัปเดตอะไรต่อ ของ ซื้อ ผลิต จ่ายงาน (หน้า /master/flow-map)",
    doc: "flow-map.md",
  },

  // ───────── ลงทะเบียนเพิ่ม 2026-11-07: ทุกตัวที่ใช้ตั้งแต่ 3 จุดขึ้นไป (ตัวที่ใช้ 1-2 จุด = ชิ้นเฉพาะหน้า ยังไม่ลง) ─────────

  // โครงหน้า / ส่วนประกอบทั่วไป
  {
    key: "playground-shell", label: "เปลือกหน้าหลัก (เมนูข้าง + แถบบน)", code: "PlaygroundShell", category: "layout",
    source: { path: "components/playground-shell" },
    what: "ครอบทุกหน้าในระบบ: เมนูข้าง แถบบน ค้นหารวม เมนูบัญชี ล็อกแอปตามสิทธิ์ · usePhoneBottomBarOverride() = หน้าที่มีแถบล่างของตัวเองบนมือถือ ซ่อนเมนูล่างของแอปเฉพาะจอ < 768px ขณะเปิดหน้านั้น + คืน openAppMenu() ไว้ทำปุ่มกลับเมนูแอป (ไม่เรียก = เหมือนเดิม)",
    when: "หน้าใหม่ทั่วไปในระบบ ERP",
    notWhen: "แอปที่อยากเปิดแยกเต็มจอไม่มีเมนูข้าง ให้ใช้ StandaloneShell",
  },
  {
    key: "standalone-shell", label: "เปลือกแอปแยกเต็มจอ", code: "StandaloneShell", category: "layout",
    source: { path: "components/standalone-shell" },
    what: "หน้าแบบแอปแยก ไม่มีเมนูข้าง ERP มีแถบบนของตัวเอง (เช่น แอปจัดการงาน)",
    when: "โมดูลหลักที่คนใช้ทั้งวันและอยากเปิดเป็นแท็บแยก",
    notWhen: "หน้าทั่วไป ให้ใช้ PlaygroundShell",
  },
  {
    key: "fullscreen-stage", label: "โหมดเต็มจอของกระดาน/ผัง", code: "FullscreenStage", category: "layout",
    source: { path: "components/fullscreen-stage" },
    what: "ปุ่ม + คีย์ F ทำให้กระดาน/ผังใช้พื้นที่เต็มจอ (ซ่อนหัวเว็บ เมนูแอป แถบปุ่มของหน้า) แบบ Miro · Esc ออก · จำต่อคน · มือถือเต็มจอเสมอ · ไม่โหลดกระดานใหม่ตอนสลับ · autoHide: แถบปุ่ม (FullscreenBar) ซ่อนขอบบน ชี้แล้วโชว์ + ชิปสรุป (FullscreenPeek) + ปักไว้ · เปิดในแอปเดี่ยวก็ซ่อนหัวแอปให้",
    when: "หน้ากระดานวาด / ผังงาน / canvas ที่อยากได้พื้นที่มากสุด (ตอนนี้ใช้ที่แท็บกระดานของแผนงานทีม)",
    notWhen: "ป๊อปฝังหน้าอื่น ใช้ EmbedModal · ดูรูปเต็มจอ ใช้ ImageLightbox · ทั้งแอปไม่มีเมนูข้าง ใช้ StandaloneShell",
    doc: "fullscreen-stage.md",
  },
  {
    key: "board-kit", label: "ชุดกระดานแก้งาน (กล่องเครื่องมือลอย · ปุ่มลัด · เต็มจอ)", code: "BoardToolbox · BoardShortcuts · BoardFullscreenButton · wheelAction", category: "layout",
    source: { path: "components/board-kit" },
    what: "ของที่ทุกกระดานแก้งานใช้ร่วมกัน (ไม่มีระบบล็อกกระดานแล้ว — เจ้าของสั่งเอาออก 2026-11-28 · ลูกกลิ้ง = เลื่อนหน้าเว็บ · Ctrl+ลูกกลิ้ง = ซูม · wheelAction): กล่องเครื่องมือลอยซ้าย (ไอคอน + ชื่อ + ปุ่มลัด · ลากย้าย · ย่อเหลือไอคอน · จำตำแหน่งต่อคน · มือถือเป็นแถบล่าง · layout rail = แถบไอคอนผอมชิดซ้าย ชื่อ+ปุ่มลัดขึ้นตอนชี้ ไม่บังงาน · layout bar + phone hide = มือถือวางแถบไว้ใต้กระดานแทนทับภาพ (ชุด R ไฟล์ปัก 2026-12-05)) · ป๊อปปุ่มลัดทั้งหมด (?) · ปุ่มขยายเต็มจอขนาดเท่าปุ่มซูม (คู่ FullscreenStage phoneAlways:false)",
    when: "หน้าที่มีกระดาน/ภาพให้แก้งาน มีเครื่องมือหลายแบบ และซูมด้วยลูกกลิ้ง (ตอนนี้: ไฟล์ปัก · บล็อกพิมพ์ หน้าเลือกชิ้น/จัดวาง · วางแบบบนผ้าลาย · ShapeEditor ใช้แค่ wheelAction) · กล่องที่เลื่อนดูได้ใช้ useCanvasZoom(box, 1, true) · ห้ามใส่ระบบล็อกกลับ · ห้ามใช้ปุ่มลัด F (= เต็มจอ)",
    notWhen: "กระดานวาด Excalidraw (CanvasSketch) / ผัง FlowchartBoard มีแถบเครื่องมือของตัวเอง · ดูรูปซูมเฉย ๆ ไม่มีเครื่องมือ → ZoomBox · ปุ่มเต็มจอแบบมีปุ่มข้อความ → FullscreenToggle",
    doc: "board-kit.md",
  },
  {
    key: "app-access-gate", label: "ด่านว่าใครเข้าแอปนี้ได้ + ล็อกพนักงานในแอป", code: "AppAccessGate · AppLockGate · lib/app-lock", category: "layout",
    source: { path: "components/app-access-gate" },
    what: "กันคนที่ไม่มีสิทธิ์เข้าแอปแยก ใช้กฎเดียวกับเมนูหลัก · AppLockGate (ครอบทั้งเว็บที่ root layout) = คนที่ถูกล็อกในแอปพนักงานเปิดหน้านอกแอป → หน้า “หน้านี้ไม่อยู่ในแอป X” + ขอสิทธิ์",
    when: "หน้าที่ใช้ StandaloneShell หรือเปลือกของตัวเอง (เปลือกหลักกันให้อยู่แล้ว)",
  },
  {
    key: "staff-app-home", label: "หน้าแรกแอปพนักงาน (ปุ่มเมนูใหญ่)", code: "StaffAppHome · useStaffAppPrefs · AppAnnouncements", category: "layout",
    source: { path: "components/staff-app-home" },
    what: "หน้าแรกของแอปพนักงาน: ปุ่มเมนูใหญ่จัดตามหัวข้อ (มือถือ 2 คอลัมน์) · ตัวเลขงานค้างบนปุ่ม · กล่องประกาศจากหัวหน้า · ค้นหาเมนู · ปักโปรด/ใช้ล่าสุดรายคน · TH/EN",
    when: "แอปเดี่ยว /app/<key> ที่เป็นแอปพนักงาน + ตัวอย่างหน้าจอในตัวช่วยสร้างแอป",
    notWhen: "หน้ารวมทุกแอป (/apps launcher) · แถบเมนูของแอปหลัก (เชลล์แอปเดี่ยวจัดให้แล้ว)",
    doc: "staff-apps.md",
  },
  {
    key: "staff-app-builder", label: "ตัวช่วยสร้างแอปพนักงาน", code: "StaffAppBuilder · StaffAppCreateModal · StaffAppTrash · lib/staff-apps", category: "feature",
    source: { path: "components/staff-app-builder" },
    what: "สร้างแอปให้พนักงาน 3 ขั้น (ชื่อ+ไอคอน+สี → ติ๊ก/ลากเรียงเมนู ตั้งชื่อเฉพาะแอป 2 ภาษา → ใครเห็น) · แม่แบบ/คัดลอก · ร่าง→เผยแพร่ · ประวัติเวอร์ชัน · ถังขยะแอป",
    when: "สร้าง/แก้แอปพนักงาน (อยู่ใน /admin/app-manager)",
    notWhen: "จัดเมนูของแอปหลักเดิม (ใช้ AppSettingsPanel) · แก้ชื่อเมนูกลาง (/admin/menu)",
    doc: "staff-apps.md",
  },
  {
    key: "master-page", label: "ตัวช่วยสร้างหน้าข้อมูลหลัก", code: "MasterPage", category: "layout",
    source: { path: "components/master-page" },
    what: "สร้างหน้ารายการ + ฟอร์มจากทะเบียน field ในไม่กี่บรรทัด (ห่อ MasterCRUD ให้)",
    when: "หน้าข้อมูลหลักธรรมดาที่ไม่ต้องจัดหน้าพิเศษ",
    notWhen: "หน้าที่ต้องปรับเยอะ ให้ใช้ MasterCRUD ตรง ๆ",
  },
  {
    key: "page-chrome", label: "วางชื่อหน้า / ค้นหา / ปุ่ม บนแถบบน", code: "usePageChrome", category: "layout",
    source: { path: "components/page-chrome" },
    what: "ให้หน้าเอาชื่อหน้า ช่องค้นหา ปุ่ม ไปวางบนแถบบนของเปลือก แบบแอป",
    doc: "page-chrome.md",
  },
  {
    key: "brand-strip", label: "แถบสีแบรนด์ซ้ายการ์ด", code: "BrandStrip", category: "layout",
    source: { path: "components/brand-strip", names: ["BrandStrip"] },
    what: "แถบสีบาง ๆ ด้านซ้ายการ์ด บอกว่าเป็นงานของแบรนด์ไหน สีมาจากเมนูแบรนด์ สีอ่อนเกินจะเข้มให้เอง ไม่มีสี = เทา",
    when: "การ์ดบนบอร์ดที่ปนหลายแบรนด์ (Design Dashboard, บอร์ดงาน)",
    notWhen: "อย่าใช้ขอบทั้งใบหรือเงาสีแบรนด์แทน (เจ้าของเลือกแถบซ้าย) · อย่าใช้สีแดงบอกแบรนด์ แดง = เตือนเกินกำหนด",
    doc: "brand-strip.md",
  },
  {
    key: "account-menu", label: "เมนูบัญชีผู้ใช้", code: "AccountMenu", category: "layout",
    source: { path: "components/account-menu" },
    what: "เมนูโปรไฟล์ตัวเดียวทั้งระบบ กดรูป/ชื่อผู้ใช้แล้วได้ โปรไฟล์ รหัสผ่าน ความปลอดภัย สีธีม ภาษา เปิด/ซ่อนตัว Pet (ค่าตั้งอื่นของ Pet อยู่ที่ตัว Pet — คลิกขวา) ติดตั้งแอป ดูแบบ iPhone/iPad ออกจากระบบ (แถบบนและการ์ดชื่อในแถบข้างใช้ตัวนี้ตัวเดียว)",
    when: "ทุกเปลือกหน้าที่มีปุ่มผู้ใช้ · แถบบนใช้ค่าเริ่ม · การ์ดชื่อล่างแถบข้างใส่ placement=\"sidebar\" · โหมดแอปส่ง onDark + device · เพิ่มแถวตั้งค่าส่วนตัวใหม่ = เพิ่มในไฟล์นี้ที่เดียว",
    notWhen: "อย่าเขียนเมนูโปรไฟล์/ปุ่มออกจากระบบแยกในเปลือกใหม่ · หน้าเดียวกันมี AccountMenu 2 ตัว ให้ตัวที่ 2 ใส่ sync={false} (กันซิงก์สีธีมซ้ำ)",
    doc: "account-menu.md",
  },
  {
    key: "global-search", label: "ค้นหารวมทั้งระบบ", code: "GlobalSearch", category: "layout",
    source: { path: "components/global-search" },
    what: "พิมพ์รหัส/ชื่อ แล้วเจอสินค้า เอกสาร คน หรือคำสั่งลัด โดยไม่ต้องรู้ว่าอยู่โมดูลไหน",
    doc: "global-search.md",
  },
  {
    key: "voice-assistant", label: "ผู้ช่วยเสียง (ปุ่มไมค์มุมจอ)", code: "VoiceAssistant", category: "layout",
    source: { path: "components/voice-assistant" },
    what: "กดค้างแล้วพูดคำสั่งภาษาไทย → คำสั่งพื้นฐานทุกหน้า (เปิดเอกสาร · ค้นในตาราง · สร้างใหม่พร้อมค่า) · คำสั่ง Platform (ลงทุกร้าน · ลงร้านไหนแล้ว · ลงร้านอื่น · ตรวจข้ามร้าน) · เพิ่ม SKU · ทำรายละเอียดสินค้า · ตอบเป็นเสียง · ตัวฟังเสียง = useVoiceInput · หน้าประกาศคำสั่ง = useVoiceHandler",
    when: "วางในเปลือกหน้ากลางแล้ว (PlaygroundShell / StandaloneShell) ขึ้นทุกหน้าเอง — คำสั่งใหม่ให้เพิ่มใน lib/voice-assistant (VOICE_ACTIONS + VOICE_COMMANDS/VOICE_COMMAND_INFO + normalizeVoiceReply) · ปุ่มกดค้างพูดในหน้าอื่น = useVoiceInput",
    notWhen: "อย่าเขียนตัวอัดเสียง/ตัวฟังเสียงเองในหน้าใด ๆ (ใช้ useVoiceInput) · อย่าให้ผู้ช่วยบันทึกโดยไม่มีคนกด — โหมด confirm ต้องโชว์สรุปให้กดยืนยันก่อน และบันทึกผ่าน API เดิม",
    doc: "voice-assistant.md",
    note: "คำสั่งไหนเปิด · ทำได้แค่ไหน · ตัวอย่างคำพูด · ลองพูดทดสอบ · ประวัติคำสั่ง = /admin/voice-assistant · เปิด-ปิดทั้งระบบ · ใครใช้ได้ · งบ · รุ่น AI = /admin/paid-services",
  },
  {
    key: "brand", label: "โลโก้และชื่อระบบ", code: "Logo / Wordmark", category: "layout",
    source: { path: "components/brand" },
    what: "โลโก้ ชื่อระบบ สีหลักของแบรนด์ แก้ที่เดียวเปลี่ยนทั้งระบบ",
  },
  {
    key: "device-view", label: "ดูแบบ จอคอม / แท็บเล็ต / มือถือ", code: "DeviceView", category: "layout",
    source: { path: "components/device-view" },
    what: "ให้แดชบอร์ดหรือบอร์ดสลับดูตามขนาดจอได้ + รู้ว่าจอที่เปิดอยู่เป็นแบบไหน",
    doc: "device-view.md",
  },
  {
    key: "device-preview", label: "หน้าต่างลอย ดูแบบ iPhone / iPad", code: "DevicePreviewModal", category: "layout",
    source: { path: "components/device-preview", names: ["DevicePreviewModal", "DevicePreviewButton"] },
    what: "หน้าต่างลอยโชว์หน้าที่เปิดอยู่ในขนาดจอ iPhone หรือ iPad ไม่บังหน้า PC ลากย้ายได้ หมุนจอ ย่อกรอบ 50-100% เปลี่ยนหน้าบน PC แล้วกรอบเปลี่ยนตาม จำตำแหน่ง/เครื่องต่อเครื่อง",
    when: "อยากดูหน้าเว็บปกติแบบมือถือ/แท็บเล็ตเทียบกับจอคอม (ปุ่มอยู่ในเมนูโปรไฟล์แล้ว ทุกหน้าใช้ได้เลย)",
    notWhen: "หน้าที่ต้องเปลี่ยนหน้าตาตามโหมดเอง ใช้ useDeviceMode / useIpadMode (device-view) · โหมดแอป /app/<key> ใช้ชุดมุมมองอุปกรณ์ในเมนูโปรไฟล์ · อย่าเขียนกรอบ iframe มือถือเอง",
    doc: "device-view.md",
  },
  {
    key: "scroll-tabs", label: "แท็บกลาง (หน้าตาตั้งจากธีม)", code: "ScrollTabs · useRememberedTab · lib/tab-kit", category: "layout",
    source: { path: "components/scroll-tabs" },
    what: "แถบแท็บกลาง: ส่งรายการแท็บ (items) แล้วระบบวาดปุ่มเอง — 5 หน้าตา (เม็ดยา · ขีดเส้นใต้ · กล่องติดกัน · ขั้นตอน · แท็บแฟ้ม) + สี/ขนาด/มุมโค้ง/ระยะห่าง/ไอคอน/เลขขั้นตอน/ป้ายตัวเลข ตั้งที่ /admin/themes › ชิ้นส่วน › แท็บ (ธีมของแอปตั้งต่างได้) · มือถือรวมเป็นปุ่มเมนู · จุดส้มแท็บที่ยังไม่บันทึก · จำแท็บล่าสุด + ลิงก์ ?tab= (useRememberedTab) · แท็บยาวเลื่อนได้ + ปุ่ม ‹ › · คีย์ ← →",
    when: "ทุกหน้า/ลิ้นชักที่มีแถบแท็บ — แท็บน้อย (≤ 5) อยากให้ไม่มีแถบเลื่อน = fill (กว้างเท่ากัน ไอคอนบนชื่อ · ลิ้นชักส่ง Drawer tabsFill — ตัวอย่าง ลิ้นชักแบรนด์ /master/brands 2026-12-10) · หน้าใหม่ใช้แบบ items เสมอ · หน้าเก่าที่วาดเองยังห่อด้วย ScrollTabs ได้ (รายชื่อรอย้ายใน docs/scroll-tabs.md) · แท็บสีประจำตัว (ภาพรวมเขียว/ประวัติน้ำเงิน ฯลฯ) = variant=\"color\" + color ต่อแท็บ (หน้าคลังสินค้า)",
    notWhen: "หัวข้อเกิน ~8 แบ่งหมวด ใช้ SettingsNavLayout · ฟอร์มยาวเลื่อนต่อกัน ใช้ SectionJumpNav · ห้ามเขียนแถบแท็บเองในหน้าใหม่",
    doc: "scroll-tabs.md",
  },
  {
    key: "storage-provider-badge", label: "ป้ายบอกที่เก็บไฟล์ (R2 / Supabase / Drive)", code: "StorageProviderBadge", category: "file",
    source: { path: "components/storage-rules/badge" },
    what: "ป้ายเล็กสีประจำที่เก็บ บอกว่าไฟล์อยู่ R2 / Supabase / Google Drive · ใส่ href = กดเปิดไฟล์ปลายทาง · small = ขนาดเล็กในการ์ด",
    when: "การ์ด/หน้ารายละเอียดไฟล์ที่ต้องบอกว่าไฟล์เก็บที่ไหน (คลังไฟล์กลาง · การ์ดพื้นที่ · กฎที่เก็บไฟล์ · กระดาน flow) · import จาก components/storage-rules/badge (เบา ไม่ดึงหน้ากฎทั้งหน้า)",
    notWhen: "เลือกที่เก็บ (ฟอร์ม) ใช้หน้ากฎ /master/storage-rules · ห้ามทำป้ายสีที่เก็บเองในหน้าใหม่",
    doc: "storage-policy.md",
  },
  {
    key: "app-bar", label: "แถบเลือกแอปด้านบน + ตารางแอป", code: "AppBar · AppGridButton · lib/app-bar", category: "layout",
    source: { path: "components/app-bar" },
    what: "แถบแอปบนสุดของเชลล์หลัก: โชว์แอปที่ปักหมุด (ต่อคน) ไอคอนเส้นมีสีจากระบบกลาง · ล้นจอเลื่อนได้แต่ไม่มีแถบเลื่อน (ขอบจาง + ลูกศรกลม + ลูกกลิ้งเมาส์) · ปุ่มตารางแอป (Alt+A) ค้นหา/ปัก/ลากเรียง/คืนค่าเริ่มต้น มีปุ่มย้อนกลับ · แอปที่เปิดอยู่แต่ไม่ได้ปักโผล่ชั่วคราว",
    when: "สลับแอป (erp_app_groups) ในเชลล์หลัก — แถบบนจอคอม + ปุ่มเลือกแอปในเมนูซ้ายของมือถือ",
    notWhen: "แท็บภายในหน้า/ลิ้นชัก ใช้ ScrollTabs · เมนูของแอปเดียว ใช้เมนูซ้าย/แถบล่างของเชลล์ · หน้ารวมแอปเต็มจอ ใช้ /apps (วงแอป)",
    doc: "app-bar.md",
  },
  {
    key: "filter-panel", label: "กล่องค้นหาและตัวกรอง พับได้ (ไอคอนกรวย)", code: "FilterPanel", category: "layout",
    source: { path: "components/filter-panel" },
    what: "กล่อง \"ค้นหาและตัวกรอง\" ที่พับได้ด้วยไอคอนกรวยเล็ก ๆ (ไม่ใช่ปุ่มข้อความ) · พับแล้วเหลือบรรทัดสรุปว่ากำลังกรองอะไร · กรองค้างแต่พับไว้ = จุดสีบนกรวย · rememberKey = จำพับ/กางต่อเครื่อง",
    when: "หัวรายการที่ตัวกรองหลายแถวกินที่ อยากให้พับเก็บได้ (เริ่มที่หน้าคลังสินค้า /inventory ทุกแท็บ)",
    notWhen: "ตัวกรองแถวเดียวสั้น ๆ (วางตรง ๆ ได้) · ช่องค้นหาในตารางกลาง DataTable (มีของมันเอง) · ห้ามเขียนกล่องตัวกรองพับได้เองในหน้า",
    doc: "filter-panel.md",
  },
  {
    key: "underline-choices", label: "แถวตัวเลือกขีดเส้นใต้ (ไม่มีกรอบ)", code: "UnderlineChoices", category: "input",
    source: { path: "components/underline-choices" },
    what: "ตัวเลือกค่าเดียวแบบตัวหนังสือล้วน ไม่มีกรอบ ไม่มีสีพื้น ตัวที่เลือกขีดเส้นใต้ + ตัวหนา · มีไอคอนเส้นนำหน้าได้ · ยาวเกิน = เลื่อนข้าง · ช่วงวันที่แบบนี้ = PeriodPicker look=\"underline\" (เดือนนี้/วันนี้/เมื่อวาน/ทั้งหมด + ตั้งแต่-ถึง)",
    when: "ตัวกรองค่าเดียวที่อยากให้เบา ๆ เช่น เลือกคลัง (หน้าคลังสินค้า) · ช่วงวันที่ลัด",
    notWhen: "สลับแท็บหลักของหน้า (ใช้ ScrollTabs) · ตัวเลือกที่ต้องโชว์ตัวเลขนับ (ใช้ StatFilterCards) · เลือกหลายค่า",
    doc: "filter-panel.md",
  },
  {
    key: "settings-nav", label: "เมนูซ้ายจัดหมวด + ค้นหา", code: "SettingsNavLayout", category: "layout",
    source: { path: "components/settings-nav" },
    what: "หน้าที่มีหัวข้อเยอะ: เมนูซ้ายแบ่งหมวด มีช่องค้นหา กดแล้วโชว์เนื้อหาด้านขวา (มือถือเป็นช่องเลือกจัดหมวด)",
    when: "หน้าตั้งค่า/หน้ารวมตารางที่มีเกิน ~5 หัวข้อ (ตั้งค่างาน · หน้าดีไซน์เว็บร้าน · ข้อมูลตั้งต้น)",
    notWhen: "มีแค่ 2–4 หัวข้อ ให้ใช้แท็บธรรมดาหรือ ScrollTabs · แท็บในป๊อปอัป/ลิ้นชัก",
  },
  {
    key: "section-jump-nav", label: "เมนูกระโดดไปหัวข้อ + กล่องหัวข้อแถบสี", code: "SectionJumpNav · SectionBlock · useSectionSpy", category: "layout",
    source: { path: "components/section-jump-nav", names: ["SectionJumpNav", "SectionBlock", "useSectionSpy"] },
    what: "ฟอร์ม/ป๊อปยาวหลายหัวข้อ: ทุกส่วนอยู่หน้าเดียวเลื่อนยาว มีเมนูซ้าย (PC) / แถบชิป (มือถือ) กดแล้วเลื่อนไปหัวข้อนั้น ไฮไลต์หัวข้อที่ดูอยู่ ป้ายเตือนต่อหัวข้อ · ป้ายจำนวน (count) · จุดเหลือง (dot) · จำหัวข้อล่าสุด (useSectionSpy rememberKey) · ผูกหัวข้อกับลิงก์ #id (useSectionSpy hash) · SectionBlock = กล่องที่มีแถบหัวสีคั่นหัวข้อ",
    when: "ป๊อป/ลิ้นชัก/หน้า ที่มี ~5 หัวข้อขึ้นไปและอยากให้เห็นต่อกัน (ป๊อปแก้ใบสั่งผลิต · ป๊อปแก้สูตร BOM = แถบชิปติดบน · หน้าตั้งค่าคำสั่งพิเศษ = แถบชิปติดบน + #ลิงก์)",
    notWhen: "กดแล้วเปลี่ยนเนื้อหาทั้งก้อน ใช้ SettingsNavLayout · แท็บธรรมดา ใช้ ScrollTabs",
  },
  {
    key: "choice-tile", label: "ปุ่มไอคอนใหญ่เลือกชนิด (มีอนิเมชัน)", code: "ChoiceTile", category: "input",
    source: { path: "components/choice-tile" },
    what: "ปุ่มไอคอนใหญ่สำหรับเลือกชนิดงาน กดแล้วเพิ่มกล่อง/การ์ดของชนิดนั้น · ชี้แล้วยกตัว + คลื่นน้ำตอนกด + ป้ายติ๊กเด้งเข้า + ปุ่ม x เอาออก · aria-pressed + คีย์บอร์ดครบ · ปิดอนิเมชันเองเมื่อเครื่องตั้งลดการเคลื่อนไหว",
    when: "แผงเลือกชนิด 3-12 ตัวที่เลือกได้หลายตัว และอยากให้กดง่ายบนมือถือ (ปุ่มคำสั่งพิเศษในลิ้นชักคำสั่งพิเศษ)",
    notWhen: "ตัวกรองตาราง ใช้ StatFilterCards/ชิป · เลือกได้ตัวเดียวในฟอร์ม ใช้ปุ่มกลุ่ม/Select · ปุ่มคำสั่งทั่วไป ใช้ปุ่มปกติ",
    note: "กดตัวปุ่มซ้ำตอนเลือกแล้ว = เรียก onSelect อีกครั้ง (หน้าใช้งานตัดสินเอง เช่น เลื่อนไปการ์ดนั้น) · คลื่นน้ำใช้ .tm-ripple-dot ใน globals.css",
  },
  {
    key: "chip-overflow", label: "ชิปยาว โชว์ไม่กี่ตัว แล้วกดดูที่เหลือ", code: "ChipOverflow", category: "layout",
    source: { path: "components/chip-overflow" },
    what: "รายการชิปที่ยาวมาก (เช่น ลูกค้า 30 สาขา) โชว์แค่ 3 ตัวแรก + ปุ่ม \"+N ดูทั้งหมด\" กางแล้วจัดกลุ่มได้ มีปุ่มย่อกลับ",
    when: "ชิป/ป้ายจำนวนไม่แน่นอนในแถวตาราง การ์ด หรือหัวข้อ ที่ยาวจนแถวสูงเกิน (ลูกค้า สาขา แท็ก ผู้รับผิดชอบ)",
    notWhen: "ต้องติ๊กเลือกชิป ให้ใช้ FieldChipsPicker หรือ Picker กลาง · กรองตามแท็ก ให้ใช้ TagGroupFilter",
    doc: "chip-overflow.md",
    note: "จัดกลุ่มตามบริษัทจากชื่อคู่ค้า (\"…จำกัด ( สาขา 1 )\") ใช้ lib/company-branch · ใช้ที่หน้าแบรนด์ (ลูกค้าประจำแบรนด์)",
  },
  {
    key: "block-layout", label: "จัดกล่องในหน้า (ลากสลับ · ซ่อน · เต็ม/ครึ่ง)", code: "useBlockLayout · BlockLayoutRows · BlockLayoutEditor · lib/block-layout", category: "layout",
    source: { path: "components/block-layout", names: ["useBlockLayout", "BlockLayoutRows", "BlockLayoutEditor"] },
    what: "ให้ทีม (แอดมิน) และแต่ละคนจัดกล่องในหน้าเองได้ — ลากสลับลำดับ เปิด/ปิด ขนาดเต็มหรือครึ่ง (ครึ่ง 2 ใบติดกัน = วางคู่) · ทีมเก็บ ui_config admin_block_layout:<หน้า> · ของฉันเก็บ user_ui_prefs",
    when: "หน้าที่เขียนเองแบ่งเป็นกล่อง (เช่น หน้าใบงานมือถือ หน้าภาพรวม) แล้วอยากให้คนจัดเอง",
    notWhen: "ฟอร์ม/หน้าข้อมูล MasterCRUD (ใช้ตัวออกแบบฟอร์ม StudioPanel) · คอลัมน์ตาราง (Column Manager ของตารางกลาง) · แท็บในศูนย์แจ้งเตือน (CENTER_TABS)",
    doc: "block-layout.md",
  },
  {
    key: "carousel", label: "การ์ดเลื่อนแนวนอน (การ์ดกลางขยาย)", code: "Carousel", category: "layout",
    source: { path: "components/carousel", names: ["Carousel"] },
    what: "การ์ดเรียงแนวนอน การ์ดกลางขยาย ข้าง ๆ หดและจาง · ลูกศร · จุดบอกตำแหน่ง · ปัดนิ้ว · คีย์ ←→/Enter · CSS ล้วน (ไม่มีโปรแกรมแอนิเมชันเสริม)",
    when: "หน้าเลือก 1 อย่างจากไม่กี่สิบอย่างแบบมีภาพ เช่น เลือกแบรนด์ (/brand-hub)",
    notWhen: "รายการยาวที่ต้องค้นหา/กรอง (ตารางกลาง/การ์ดกริด) · ดูรูปทีละรูป (ตัวดูรูปกลาง)",
    doc: "brand-hub.md",
  },
  {
    key: "ticker-banner", label: "ป้ายเลื่อน / ป้ายประกาศขยับ (วิ่ง · เลื่อนขึ้น · กระพริบ)", code: "TickerBanner · lib/announce-ticker", category: "layout",
    source: { path: "components/ticker-banner", names: ["TickerBanner"] },
    what: "แถบข้อความสีตามระดับ (ทั่วไป/สำคัญ/ด่วน) มีแอนิเมชัน 8 แบบ (นิ่ง · เลื่อนขึ้นทีละข้อ · วิ่งซ้าย · วิ่ง+กระพริบ · แสงวิ่ง · ป้ายกระพริบ · ขอบเต้น · สั่น) · ปรับขนาด/สี/ตัวหนา/เอียง/ขีดเส้นใต้/ไฮไลต์ · ชี้/แตะค้าง = หยุด · เครื่องตั้งลดการเคลื่อนไหว = นิ่งเอง · CSS ล้วน",
    when: "ข้อความแจ้งเตือนที่ต้องเด่นบนหน้า เช่น ประกาศหน้าแรกแอปพนักงาน · ค่าที่ใช้ได้/ตรวจค่า = lib/announce-ticker",
    notWhen: "แจ้งผลหลังกดปุ่ม (toast) · ป๊อปต้องกดรับทราบ (ERPModal) · แจ้งเตือนส่วนตัว (ศูนย์แจ้งเตือน)",
    doc: "staff-apps.md",
  },
  {
    key: "swipe-nav", label: "ปัดซ้าย-ขวาเปลี่ยนแท็บ (มือถือ)", code: "useSwipeNav", category: "layout",
    source: { path: "lib/use-swipe-nav", names: ["useSwipeNav"] },
    what: "ปัดตรงรายการเพื่อไปแท็บถัดไป/ก่อนหน้า (ปัดซ้าย = ถัดไป แบบ LINE/IG) · เลื่อนตามนิ้ว · กันปัดพลาด (ต้องแนวนอนชัด เกิน 60px · ขอบจอไม่นับ · ปัดแล้วไม่เปิดการ์ด)",
    when: "หน้ามือถือที่เป็นแท็บเรียงกัน เช่น แท็บสถานะบอร์ด",
    notWhen: "รูปที่ปัดดูทีละรูป / แถวที่เลื่อนแนวนอนเอง (ใส่ data-no-swipe) · จอคอมที่ลากวางการ์ด",
  },
  {
    key: "app-shell-bar", label: "หน้าบอกแอปเดี่ยวให้ซ่อนแถบของเชลล์ (แถบล่างซ้อน · เต็มจอ)", code: "usePageOwnsBottomBar · usePageWantsFullFrame", category: "layout",
    source: { path: "lib/app-shell-bar", names: ["usePageOwnsBottomBar", "useEmbeddedPageBar", "usePageWantsFullFrame", "useEmbeddedFullFrame"] },
    what: "หน้าที่มีแถบล่างของตัวเองเปิดในแอปเดี่ยว /app/<key> → เชลล์ซ่อนแถบเมนูแอป (เมนูแอปอยู่ที่ ☰) · หน้าขอเต็มจอ → เชลล์ซ่อนหัวแอป + แถบเมนูแอป · หน้าอื่นอยู่ตามเดิม",
    when: "หน้ามือถือที่ทำแถบล่างของตัวเอง → usePageOwnsBottomBar(isPhone) · หน้าเต็มจอ → ใช้ FullscreenStage (เรียก usePageWantsFullFrame ให้เอง)",
    notWhen: "หน้าที่ไม่มีแถบล่างเอง (ไม่ต้องเรียก)",
  },
  {
    key: "gallery-columns", label: "มุมมองการ์ดกลาง (ขนาดการ์ด · Ctrl+ลูกกลิ้ง · โหลด/ว่าง/พลาด)", code: "GalleryColumns · CardGrid · CardViewBar · CardZoom · useCtrlWheel", category: "layout",
    source: { path: "components/gallery-columns" },
    what: "ปุ่มเลือกว่ามุมมองกริดจะโชว์กี่การ์ดต่อแถว สูงสุด 16 (จำค่าไว้แยกต่อหน้า) · จอแคบลดจำนวนเอง (การ์ดไม่เล็กกว่า 70px) · Ctrl + หมุนลูกกลิ้งบนกริดย่อ/ขยาย (เปิดเป็นค่าเริ่มต้น ผูก wheelRef ที่กริด) · {...compactAttr} + class GALLERY_LABEL = 12 ใบขึ้นไปซ่อนชื่อใต้การ์ด · thumbW(base) = ขนาดรูปย่อตามขนาดการ์ด · กริดที่ทำเองด้วย CSS var ใช้ galleryTemplate(cols, gap) · options GALLERY_COL_CHOICES มี 2 ต่อแถวสำหรับการ์ดใหญ่",
    when: "ทุกหน้าที่โชว์การ์ด/รูปเป็นกริด → CardGrid (กริด + สถานะ โหลด/ว่าง/พลาด + Ctrl+ลูกกลิ้ง) + CardViewBar (จำนวน · ปุ่มของหน้า · สลับการ์ด/ตาราง · ขนาด − N +) · ของกลางที่มีหลายกริด/ป๊อปอัป → CardZoom หรือ useGalleryColumns({ enabled: open }) · MiniTable ใส่ cardZoom · DataTable โหมดการ์ดได้เองทุกตาราง · ห้ามเขียน grid-template auto-fill เองในหน้า (2026-11-20) · ลองเล่นได้ที่ drawer หน้า /admin/plugins",
    notWhen: "ตารางแถว → DataTable / MiniTable · กระดานลากวางอิสระ → CanvasSketch · การ์ดสูงไม่เท่ากันแบบ masonry",
    doc: "gallery-columns.md",
  },
  {
    key: "info-hint", label: "ปุ่มคำอธิบายสั้น ๆ", code: "InfoHint", category: "layout",
    source: { path: "components/info-hint" },
    what: "ปุ่มเล็กข้างปุ่มหรือช่อง กดแล้วเด้งคำอธิบาย ไม่รกหน้าจอ",
    when: "อยากบอกว่าปุ่ม/ช่องนี้ทำอะไร",
  },
  {
    key: "copy-button", label: "ปุ่มคัดลอก", code: "CopyButton", category: "layout",
    source: { path: "components/copy-button" },
    what: "กดแล้วคัดลอกข้อความ โชว์เครื่องหมายถูกชั่วครู่ ไม่ไปโดนการกดแถว",
  },
  {
    key: "short-links", label: "ลิงก์สั้น (ย่อลิงก์)", code: "ShortLinksManager · useShortLinkMap · lib/short-links", category: "feature",
    source: { path: "components/short-links" },
    what: "ย่อลิงก์ยาวเป็น louismontini.co.th/go/xxxxx (เว็บร้านพาไปปลายทาง) · นับคลิกแยกที่มา Facebook/IG/LINE/TikTok/QR · แก้ปลายทางได้ลิงก์เดิมไม่เปลี่ยน · ใช้ลิงก์เดิมซ้ำ · ตั้งชื่อเองได้ · ปิด/ลบลงถังขยะ/กู้คืน · หน้าจัดการ /tasks/short-links",
    when: "งานไหนจะส่งลิงก์ให้ลูกค้า (แคปชั่นโพสต์ · LINE · ใบเสนอราคา · QR บนป้าย/ถุง) → ensureShortLinks / useShortLinkMap (lib/short-links-client) · ฝั่ง server ensureShortLinks (lib/short-links-db)",
    notWhen: "ห้ามทำตารางย่อลิงก์/redirect ของตัวเองในโมดูล · คลายลิงก์สั้นของคนอื่น (vt.tiktok/pin.it) เป็นอีกงาน ใช้ /api/social-embed",
    doc: "short-links.md",
  },
  {
    key: "qr-code", label: "รูป QR", code: "QrCode", category: "layout",
    source: { path: "components/qr-code" },
    what: "สร้างรูป QR จากลิงก์หรือรหัส (โหลดไลบรารีเฉพาะตอนใช้)",
  },
  {
    key: "platform-icon", label: "โลโก้ช่องทางขาย (ไอคอนแพลตฟอร์ม)", code: "PlatformIcon · PlatformIconRow · PlatformBadge · resolvePlatform", category: "layout",
    source: { path: "components/platform-icon" },
    doc: "platform-icon.md",
    what: "โลโก้จริง Shopee / Lazada / TikTok ฯลฯ จากหน้าตั้งค่าแพลตฟอร์ม — ส่งแค่ code หรือชื่อช่องทางก็หาโลโก้เอง · ชี้ = ชื่อเต็ม 'ช่องทาง · ร้าน' · ขนาด 16/20/24 · โหมดมืดมีขอบขาว · หลายช่องทางในแถว = PlatformIconRow (+N)",
    when: "ทุกที่ที่แสดงช่องทางขาย (ตาราง · ตัวกรอง · การ์ด · ลิ้นชักออเดอร์)",
    notWhen: "ห้ามใช้อีโมจิ 🛍️🛒🎵 แทนช่องทาง · ห้ามเขียนตารางโลโก้เอง · ใน <option> ใส่รูปไม่ได้ ให้ใช้ชื่อ + โชว์ PlatformIcon ข้างช่องเลือก",
  },
  {
    key: "animated-icon", label: "ไอคอนเคลื่อนไหว", code: "AnimatedIcon", category: "layout",
    source: { path: "components/animated-icon" },
    what: "ไอคอนขยับจากไฟล์ Lottie / GIF ที่เก็บใน R2",
    notWhen: "เรียกผ่าน Icon กลาง (ค่า img:*.json) ไม่ต้องเรียกตรง",
  },
  {
    key: "result-burst", label: "แอนิเมชันบอกผล สำเร็จ/ไม่สำเร็จ", code: "ResultBurst", category: "layout",
    source: { path: "components/result-burst" },
    what: "วงกลมเด้ง + ขีดถูก/กากบาท/! + จุดกระจาย (สำเร็จ) / สั่น (ไม่สำเร็จ) ตอนโชว์หน้าผลลัพธ์ · resultTone(สำเร็จ, ไม่สำเร็จ) เลือกสีให้",
    when: "จบงานที่ส่งข้อมูลออกนอกระบบหรือทำหลายตัว (ลงสินค้า · ส่งขึ้นร้าน · นำเข้า) แล้วโชว์หน้าสรุปผล",
    notWhen: "แจ้งผลสั้น ๆ ทั่วไป (ใช้ toast) · ไอคอนเมนู/ปุ่ม (ใช้ Icon / AnimatedIcon)",
  },
  {
    key: "install-app", label: "ป๊อปติดตั้งแอป", code: "InstallApp", category: "layout",
    source: { path: "components/install-app" },
    what: "ป๊อปวิธีติดตั้งแอปลงเครื่อง เปิดจากเมนู ⋯ ของหน้าไหนก็ได้ (ข้างในใช้ปุ่มติดตั้งแอป)",
  },
  {
    key: "pwa-install-button", label: "ปุ่มติดตั้งแอป", code: "PwaInstallButton", category: "layout",
    source: { path: "components/pwa-install-button" },
    what: "ปุ่ม ติดตั้งแอปนี้ โชว์เมื่อเบราว์เซอร์รองรับ กดแล้วได้ไอคอนแอปบนเครื่อง",
  },
  {
    key: "help-guides", label: "คู่มือวิธีใช้งาน", code: "HelpGuides", category: "layout",
    source: { path: "components/help-guides" },
    what: "คู่มือที่ตั้งและแก้เองในเว็บได้ ไม่ต้องแก้โค้ด",
  },
  {
    key: "legacy-moved", label: "หน้าแจ้ง หน้านี้ย้ายไปแล้ว", code: "LegacyMovedNotice", category: "layout",
    source: { path: "components/legacy-moved" },
    what: "แทนหน้าระบบเก่าที่ปิดแล้ว บอกว่าไปใช้หน้าไหนแทน + ปุ่มพาไป (ข้อมูลเก่าไม่ลบ)",
    when: "ปิดหน้าเก่าที่คนอาจบุ๊กมาร์กไว้ เช่น ระบบจัดซื้อชุดเก่า (2026-11-07)",
  },

  // ตาราง / ปฏิทิน
  {
    key: "sortable-list", label: "ลากจัดลำดับรายการ", code: "SortableList", category: "table",
    source: { path: "components/sortable-list" },
    what: "ลากเรียงลำดับรายการในลิสต์ตั้งค่า (ประเภทงาน สถานะ ฟิลด์ ฯลฯ) · ลากที่หูจับ (handleProps) หรือกดค้างที่ตัวการ์ดแล้วลาก (holdProps — นิ้วค้าง ~0.35 วิ · เมาส์ลากได้เลย · คลิกเฉย ๆ ยังทำงาน) · แตะหูจับ ⠿ = เมนู ขึ้น/ลง/บนสุด/ล่างสุด (มือถือไม่ต้องลาก) · เลือกหลายรายการ (Ctrl/Shift+คลิกหูจับ หรือเมนู ☑) แล้วลาก/เมนู ย้ายพร้อมกัน (lib/reorder-many)",
    when: "ทุกที่ที่ให้คนเรียงลำดับเอง · การ์ดรูป/ไทล์ที่ควรกดค้างลากได้ทั้งใบ = holdProps",
  },
  {
    key: "line-item-columns", label: "จัดคอลัมน์ตารางบรรทัดเอกสาร", code: "LineColumnsManager", category: "table",
    source: { path: "components/line-item-columns" },
    what: "เลือกโชว์/ซ่อน ลากเรียง ตั้งชื่อคอลัมน์ ของตารางบรรทัดในใบเสนอ",
  },
  {
    key: "doc-calendar", label: "ปฏิทินเอกสาร", code: "DocCalendar", category: "table",
    source: { path: "components/doc-calendar" },
    what: "เอาเอกสารที่มีวันที่มาวางบนปฏิทินรายเดือน · compact = ปฏิทินย่อ (ช่องเตี้ย ชิปเลขเอกสาร 2 ใบ/วัน ใส่ใน dashboard ได้) · onPickDay กดวันเพื่อกรอง/เลือกวัน · onDropDay รับการ์ดที่ลากมาจากที่อื่นมาวางบนวัน (เช่น ลากการ์ดบอร์ดมาเลื่อนกำหนดส่ง) · listRows = ช่องวันเรียงงานเป็นรายการ รูปเล็ก+ชื่อ+แถบสี (+n กางดู · กดแถว = onPick · wrapItem ห่อแถวชี้แล้วรูปใหญ่) · actions = ปุ่มเสริมท้ายแถบเดือน (ปักหมุด/สรุป) · focusWeeks = ย่อโชว์ N สัปดาห์ (ปฏิทินปักหมุดค้างจอ) · settingsKey = ปุ่ม ⚙️ ตั้งค่าปฏิทินต่อคน (ป้ายแสดงอะไร · สีตาม doc.colors · เริ่มสัปดาห์ · ซ่อนเสาร์-อาทิตย์ · งานต่อช่อง · วันหยุดราชการ+บริษัท · settingsExtras สวิตช์เฉพาะหน้า อ่านด้วย useCalSettings)",
    notWhen: "ถ้าต้องมีกล่องงานยังไม่ลงวัน + ลากจัดตารางเต็มรูปแบบ ให้ใช้ ScheduleBoard",
  },
  {
    key: "schedule-board", label: "ปฏิทินลากวางตั้งวัน", code: "ScheduleBoard", category: "table",
    source: { path: "components/schedule-board" },
    what: "ปฏิทิน + กล่องยังไม่ลงวันที่ ลากการ์ดไปวางเพื่อตั้งวัน · มีในตัว: เดือน/สัปดาห์/รายการ · ค้นหา · ความแน่น · +N กดได้ · ป๊อปดูงาน (renderPopView) · เลือกหลายงานเลื่อนทั้งชุด · วันหยุดไทย · พิมพ์",
    notWhen: "ถ้าแค่โชว์เอกสารตามวัน ให้ใช้ DocCalendar",
  },
  {
    key: "period-timeline", label: "ไทม์ไลน์ช่วงเวลา (แถบหลายวัน)", code: "PeriodTimeline", category: "table",
    source: { path: "components/period-timeline" },
    what: "แถว × วัน วางของที่กินเวลาหลายวันเป็นแถบยาว (แถบซ้อนเวลาแตกชั้นเอง · เส้นวันนี้ · ปลายตัด ‹ › · ป้ายเตือนท้ายแถบ · จอแคบเลื่อนซ้าย-ขวา) · ใช้ที่ศูนย์โปรโมชันทุกร้าน (โปร + ชุดปกโปร)",
    when: "ช่วงเวลาหลายวัน เช่น โปรโมชัน · ช่วงลา · ช่วงผลิต · แคมเปญ",
    notWhen: "ของที่เป็นวันเดียว ใช้ DocCalendar · ต้องลากวางตั้งวัน ใช้ ScheduleBoard",
    doc: "promo-center.md",
  },

  // ช่องกรอก
  {
    key: "color-picker", label: "เลือกสี", code: "ColorPicker / ColorInput / ColorChip", category: "input",
    source: { path: "components/color-picker" },
    what: "แผงเลือกสีแบบลากได้ + ช่องรหัสสี ใช้ง่ายกว่าช่องสีของเบราว์เซอร์ · สีที่ใช้ล่าสุด 8 สี (จำในเครื่อง) · 💧 ดูดสีจากจอ (Chrome/Edge)",
    // ColorChip = ช่องโชว์สี (สีใส = ตารางหมากรุก) · ColorInput onNone = ปุ่ม "ไม่มีสี" ช่องแรก (2026-12-10)
  },
  {
    key: "color-family-picker", label: "เลือกสีแบบแม่สี → เฉดย่อย", code: "ColorFamilyPicker · useColorFamilies · lib/color-families", category: "input",
    source: { path: "components/color-picker/family-picker", names: ["ColorFamilyPicker"] },
    what: "กดแม่สี (ทอง · เงิน · น้ำตาล · แดง …) แล้วกางเฉดย่อยให้เลือก · เปิดโทนของสีปัจจุบันให้เอง · ปุ่ม \"เลือกเอง\" = จานสีเดิม ส่งค่าตอนปล่อยเมาส์ (ไม่รัวระหว่างลาก) · ชุดสี hardware (โทนโลหะ) / edge (เพ้นท์ขอบ) / general · แอดมินแก้ชุดสีได้ที่ /admin/color-families (china_app_settings color_families · audit)",
    when: "เลือกสีจากชุดสีที่ตั้งไว้ เช่น สีอะไหล่ · สีเพ้นท์ขอบ · สีพื้นของชิ้น (แผนวางผ้า ผ่าน HardwareEditor) · ชุดใหม่ = เพิ่มใน COLOR_FAMILY_SETS",
    notWhen: "เลือกชื่อสีจากพจนานุกรมสีสินค้า (สีของ SKU) ใช้ OptionPicker kind สี · จานสีอิสระล้วน ใช้ ColorInput",
    doc: "color-families.md",
    note: "อ่านชุดสี: products.view หรือ fabric_lay.view · แก้ชุดสี: app.settings",
  },
  {
    key: "text-style-control", label: "ตั้งค่าตัวอักษร", code: "TextStyleControl · lib/text-style", category: "input",
    source: { path: "components/text-style-control" },
    what: "แถบไอคอนแถวเดียว กดแล้วมีเมนูให้เลือก: ฟอนต์ · ขนาด 6-25 px · หนา/เอียง/ขีดเส้นใต้/ขีดฆ่า · สีตัวอักษรทุกสี · ไฮไลต์ทุกสี · จัดซ้าย/กลาง/ขวา · bullets/เลข · ปุ่มค่าเริ่มต้น (สีใช้ตัวเลือกสีกลาง มีสีล่าสุด+ดูดสี)",
    when: "ทุกที่ที่ให้ผู้ใช้ตั้งหน้าตาตัวอักษร เช่น ตั้งค่าการ์ดบนกระดาน · ป้ายประเภทงาน · ส่งรายการฟอนต์เองได้ ซ่อนส่วนที่ไม่ใช้ได้ (hide) · บอกส่วนที่ทำไม่ได้ (notes)",
    notWhen: "ช่องพิมพ์ข้อความยาวแบบมีหัวข้อ/รูป (เอกสาร) ให้ใช้ตัวแก้ข้อความแบบจัดรูปแบบ · ถ้าแค่เลือกสีอย่างเดียว ใช้ ColorInput",
    doc: "text-style-control.md",
  },
  {
    key: "bilingual-field", label: "ช่องกรอก 2 ภาษา", code: "BilingualField", category: "input",
    source: { path: "components/bilingual-field" },
    what: "กรอกไทย/อังกฤษ แบบสลับภาษาทั้งแผง (ข้อความที่ลูกค้าเห็นบนเว็บร้าน)",
    doc: "bilingual-content.md",
  },
  {
    key: "translation-table", label: "ตารางคำแปล ไทย | อังกฤษ", code: "TranslationTable", category: "input",
    source: { path: "components/translation-table" },
    what: "แปลข้อมูลซ้อนหลายชั้นทีเดียวเป็นตาราง (เมนู หมวด คอลเลกชันของเว็บร้าน)",
  },
  {
    key: "range-input", label: "แถบเลื่อน + ช่องตัวเลข", code: "RangeInput", category: "input",
    source: { path: "components/range-input" },
    what: "ปรับตัวเลขด้วยการลากหรือพิมพ์ก็ได้",
  },
  {
    key: "wheel-select", label: "กล่องเลือกหมุนล้อเมาส์", code: "WheelSelect", category: "input",
    source: { path: "components/wheel-select" },
    what: "กล่องเล็ก + ▴▾ หมุนล้อเมาส์เพื่อเปลี่ยนค่า",
    doc: "wheel-select.md",
  },
  {
    key: "toggle-switch", label: "สวิตช์เปิด/ปิด", code: "ToggleSwitch", category: "input",
    source: { path: "components/toggle-switch" },
    what: "สวิตช์เปิด/ปิด (เขียว = เปิด) แทนการเขียนสวิตช์เองแต่ละหน้า",
    doc: "toggle-switch.md",
  },
  {
    key: "font-select", label: "เลือกฟอนต์", code: "FontSelect", category: "input",
    source: { path: "components/font-select" },
    what: "เลือกฟอนต์โดยเห็นหน้าตาตัวอักษรจริง",
    doc: "font-select.md",
  },
  {
    key: "rich-text", label: "กล่องข้อความจัดรูปแบบ", code: "RichTextEditor", category: "input",
    source: { path: "components/rich-text" },
    what: "พิมพ์ข้อความมีหัวข้อ ตัวหนา สี ตาราง รูป (เก็บเป็น HTML)",
  },
  {
    key: "text-format-bar", label: "แถบจัดข้อความตอนพิมพ์", code: "TextFormatBar", category: "input",
    source: { path: "components/text-format-bar", names: ["TextFormatBar", "domTextAdapter", "useTextFormatTarget", "applyTextShortcut"] },
    what: "แถบตัวหนา/เอียง/ขีด/ขนาด/สี/ไฮไลต์/จัดชิด/รายการ/ลิงก์ ที่ขึ้นมาแทนเครื่องมือเดิมตอนกำลังพิมพ์หรือคลุมดำ · ปุ่มลัด Ctrl+B/I/U/K (แป้นไทยได้) · มือถือติดเหนือแป้นพิมพ์",
    when: "ช่องพิมพ์ข้อความจัดรูปแบบแบบ contentEditable (กระดาน flowchart: กล่อง · ข้อในรายการงาน · ชื่อการ์ด) · ตัวแก้แบบอื่นส่ง adapter ของตัวเอง",
    notWhen: "ช่องกรอกข้อความล้วน (input/textarea) · กล่องข้อความยาวที่มีตาราง/รูป → RichTextEditor",
    doc: "text-format-bar.md",
  },
  {
    key: "inline-edit", label: "โชว์ค่าก่อน กดถึงแก้", code: "InlineEdit", category: "input",
    source: { path: "components/inline-edit" },
    what: "โชว์ค่าเป็นข้อความสะอาด กดแล้วค่อยกลายเป็นช่องกรอก กันพิมพ์ทับเผลอ · InlineField (2026-11-16) = แบบเดียวกันแต่ตัวกรอกเป็นอะไรก็ได้ (วัน+เวลา · เลือกคน · แท็ก · ตัวเลือก): มีค่าแล้วล็อก ดับเบิลคลิก/แตะ 2 ครั้งถึงแก้ · ว่างกดใส่ได้เลย",
    when: "หน้าที่มีช่องกรอกเรียงกันเยอะ ๆ · ป๊อปรายละเอียดที่อยากให้ช่องที่กรอกแล้วล็อกทีละช่อง (ใช้แล้วที่ ป๊อปงานในแผนงาน)",
    notWhen: "ล็อกทั้งฟอร์มแล้วดับเบิลคลิกปลดทั้งฟอร์ม → DblClickToEdit",
  },
  {
    key: "dbl-click-edit", label: "ดับเบิลคลิกช่องที่ล็อกเพื่อแก้ทั้งฟอร์ม", code: "DblClickToEdit", category: "input",
    source: { path: "components/dbl-click-edit", names: ["DblClickToEdit"] },
    what: "ฟอร์มที่เปิดมาแบบดูอย่างเดียว ดับเบิลคลิก (หรือแตะ 2 ครั้ง) ช่องไหนก็ได้ = เข้าโหมดแก้ไขทั้งฟอร์ม แล้วเคอร์เซอร์ไปรอที่ช่องนั้น ไม่ต้องมีปุ่ม \"แก้ไข\"",
    when: "ป๊อปอัป/หน้ารายละเอียดที่มีโหมดดู ↔ โหมดแก้ (เช่น ใบงานออกแบบ)",
    notWhen: "แก้ทีละช่องแล้วบันทึกทันที ใช้ InlineEdit · ตารางรายการใช้ LineItemsGrid readonly + onRequestEdit",
    doc: "dbl-click-edit.md",
  },
  {
    key: "credit-term-input", label: "ช่องเครดิต (วันจ่าย)", code: "PurchaseCreditTermInput", category: "input",
    source: { path: "components/purchase-credit-term-input" },
    what: "ตั้งเครดิตร้าน/ลูกค้า เช่น จ่ายทันที สิ้นเดือน หรือ N วัน (กติกาคิดวันอยู่ที่ศูนย์กลาง)",
  },
  {
    key: "lead-time-input", label: "ช่องระยะเวลาส่งของ", code: "PurchaseLeadTimeInput", category: "input",
    source: { path: "components/purchase-lead-time-input" },
    what: "ตั้งว่าร้านส่งของกี่วัน นับจากวันสั่งหรือหลังจ่ายเงิน",
  },

  // เลือกข้อมูล
  {
    key: "supplier-wizard", label: "เพิ่มร้าน / คู่ค้าใหม่", code: "SupplierWizard", category: "pick",
    source: { path: "components/supplier-wizard" },
    what: "ฟอร์มเพิ่มคู่ค้าหลายหน้า (กรอกแค่ชื่อก็บันทึกได้) เข้าทะเบียนคู่ค้าจริง",
    when: "ปุ่ม + เพิ่มร้านใหม่ ข้างตัวเลือกร้าน",
  },
  {
    key: "brand-select", label: "เลือกแบรนด์", code: "BrandSelect", category: "pick",
    source: { path: "components/brand-select" },
    what: "ช่องเลือกแบรนด์จากทะเบียนแบรนด์",
    doc: "brand-select.md",
  },
  {
    key: "field-chips-picker", label: "เลือกหลายฟิลด์แบบชิป", code: "FieldChipsPicker", category: "pick",
    source: { path: "components/field-chips-picker" },
    what: "เลือกหลายฟิลด์ โชว์ที่เลือกเป็นชิป + ป๊อปค้นหา/จัดกลุ่ม · groupNav = รายชื่อหมวดด้านซ้าย (ฟิลด์เยอะหลายหมวด)",
  },
  {
    key: "table-column-select", label: "เลือกคอลัมน์จากตารางปลายทาง", code: "TableColumnSelect", category: "pick",
    source: { path: "components/table-column-select" },
    what: "ตอนสร้างช่องอ้างอิง เลือกว่าจะโชว์คอลัมน์ไหนของตารางปลายทาง (เลือกจากของจริง ไม่ต้องพิมพ์)",
  },
  {
    key: "icon-field", label: "ช่องเลือกไอคอน", code: "IconField", category: "pick",
    source: { path: "components/icon/icon-field" },
    what: "ช่องเลือกไอคอนเส้นกลางแบบดรอปดาวน์ติดช่อง: ค้นหาไทย/อังกฤษ · แนะนำจากชื่อ · ล่าสุด/ยอดนิยม · เลือกสีเส้น · ดูทั้งหมดแบ่งหมวด · ค่าอีโมจิเก่าโชว์ได้+แนะนำไอคอนใกล้เคียง · มีย้อนกลับ",
    when: "ทุกช่องที่ให้ผู้ใช้ตั้งไอคอน (แอป · เมนู · หมวด · ประเภท · ป้าย · การ์ด) — ค่าที่ได้วาดด้วย Icon",
    notWhen: "ห้ามทำช่องพิมพ์อีโมจิเอง · เว็บร้านใช้ SiteIconPicker (ชุดไอคอนร้าน) · ไอคอนติดตั้งแอป (PWA) ต้องเป็นรูป ใช้ ImageInput",
    doc: "icon-system.md",
    sameJob: "icon-pick", primary: true,
  },
  {
    key: "icon-picker-modal", label: "ป๊อปเลือกไอคอน (ทั้งหมด)", code: "IconPickerModal", category: "pick",
    source: { path: "components/icon/icon-picker-modal" },
    what: "ป๊อปใหญ่เลือกไอคอนเส้นทั้งชุดแบ่งหมวด + อัปโหลดไอคอนของฉัน + แถบสี — ปุ่ม \"ดูทั้งหมด\" ของ IconField เปิดตัวนี้",
    when: "หน้าตั้งค่าไอคอนทั้งระบบ (/admin/icons) หรือที่ต้องอัปโหลดไอคอนของฉันด้วย",
    notWhen: "ช่องไอคอนทั่วไปในฟอร์ม ให้ใช้ IconField (มีป๊อปนี้ให้อยู่แล้ว)",
    doc: "icon-system.md",
    sameJob: "icon-pick",
  },
  {
    key: "icon-picker", label: "เลือกไอคอน (ชื่อเดิม)", code: "IconPicker", category: "pick",
    source: { path: "components/icon-picker" },
    what: "ชื่อเดิมของช่องเลือกไอคอน (เคยเป็นอีโมจิ) — ตอนนี้ส่งต่อไป IconField ทั้งหมด โค้ดเดิมได้ไอคอนเส้นอัตโนมัติ",
    notWhen: "หน้าใหม่ให้ใช้ IconField ตรง ๆ",
    sameJob: "icon-pick", replacedBy: "icon-field",
  },
  {
    key: "site-icon-picker", label: "เลือกไอคอนเว็บร้าน", code: "SiteIconPicker", category: "pick",
    source: { path: "components/site-icon-picker" },
    what: "เลือก/อัปโหลดไอคอนในหน้าจัดการเว็บร้าน (ไอคอนเส้นสีตามธีมร้าน)",
    doc: "site-icons.md",
  },
  {
    key: "central-category-picker", label: "เลือกหมวดกลางสำหรับลงขาย", code: "CentralCategoryPicker", category: "pick",
    source: { path: "components/central-category-picker" },
    what: "ค้นหาหมวดลงขาย + ปุ่มเพิ่มหมวดใหม่ในตัว",
    note: "ใส่ webParentId (Parent SKU) → ใต้ช่องมีกล่อง 🌐 หมวดบนเว็บ แก้หมวดเว็บแต่ละร้านได้ (components/parent-web-categories) · ใช้ในฟอร์ม/หน้าดู Parent SKU + แท็บแพลตฟอร์ม",
  },
  {
    key: "company-filter", label: "เลือกดูทีละบริษัท", code: "CompanyFilter", category: "pick",
    source: { path: "components/company-filter" },
    what: "สลับดูข้อมูลทีละบริษัทในกลุ่ม",
  },
  {
    key: "month-nav", label: "เลือกเดือน", code: "MonthNav", category: "pick",
    source: { path: "components/month-nav" },
    what: "ตัวเลือก เดือน/ปี + ปุ่มเดือนนี้ ของหน้ารายงานรายเดือน",
  },
  {
    key: "mo-group-picker", label: "เลือกชุดใบสั่งงาน", code: "MoGroupOptions / useMoGroups", category: "pick",
    source: { path: "components/mo-group-picker" },
    what: "รายการชุด (กลุ่มใบสั่งงาน) แหล่งเดียวของทุกหน้า",
  },
  {
    key: "bank-picker", label: "เลือกธนาคาร", code: "BankPicker", category: "pick",
    source: { path: "components/bank-picker" },
    what: "ค้นหาธนาคาร + เพิ่มธนาคารใหม่ได้",
    when: "ทุกช่องชื่อธนาคาร (บัญชีพนักงาน บัญชีร้าน บิลโอน)",
  },
  {
    key: "source-doc-picker", label: "ดึงจากเอกสารต้นทาง", code: "SourceDocPickerModal", category: "pick",
    source: { path: "components/source-doc-picker" },
    what: "ติ๊กเลือกใบเสนอราคาหรือใบสั่งผลิตหลายใบ เพื่อดึงเข้าเอกสารปลายทาง",
  },
  {
    key: "tag-filter", label: "กรองตามแท็ก", code: "TagGroupFilter", category: "pick",
    source: { path: "components/tag-filter" },
    what: "ป๊อปกรองแท็กสินค้า แบ่งตามกลุ่ม ติ๊กได้หลายอัน",
  },
  {
    key: "sku-tag-browser", label: "เลือกดูสินค้าตามกลุ่มแท็ก", code: "SkuTagBrowser", category: "pick",
    source: { path: "components/sku-tag-browser" },
    what: "ไล่ดูสินค้าจากกลุ่มหลัก → กลุ่มย่อย → แท็ก (มี Taobao และขอเพิ่มวัตถุดิบในตัว)",
  },
  {
    key: "tag-columns", label: "เลือกแท็กแบบหมวดซ้าย·แท็กขวา", code: "TagColumns", category: "pick",
    source: { path: "components/tag-columns" },
    what: "แสดงแท็กสินค้าแบบเมนูหน้าเว็บ: หมวดอยู่ซ้าย แท็กในหมวดอยู่ขวา (หมวดย่อยเป็นหัวข้อคั่น) · ค้นหาข้ามทุกหมวด · จำหมวดล่าสุด · มือถือแตะหมวดแล้วเข้าไปดูแท็ก",
    when: "ให้ผู้ใช้เลือกแท็ก (ตัวเดียวหรือหลายตัว) — ผู้เรียกส่งแถวแท็ก (renderTag) มาเอง เช่น ป๊อปเลือกแท็กในฟอร์มสินค้า · ช่องประเภทในป๊อปเพิ่ม SKU",
    notWhen: "กรองตารางด้วยแท็ก ใช้ tag-filter · ไล่ดูสินค้าตามแท็ก ใช้ sku-tag-browser",
  },
  {
    key: "asset-tag-picker", label: "เลือกแท็กของคลังไฟล์ (มีกลุ่ม + ค้นหา + แท็กใหม่)", code: "AssetTagPicker / TagPickerField", category: "pick",
    source: { path: "components/asset-library/tag-picker", names: ["AssetTagPicker"] },
    what: "เลือกแท็กของคลังไฟล์กลาง (asset_tags) หลายตัว แบ่งตามกลุ่มแท็กที่เจ้าของตั้ง · ค้นหา (รวมชื่อเก่าของแท็กที่ถูกรวม) · พิมพ์ชื่อใหม่ + Enter = สร้างแท็ก · แสดงผลด้วย TagColumns",
    when: "ช่องแท็กของไฟล์ในคลัง: ป๊อปอัปโหลด · ติดแท็กหลายไฟล์ · Artwork / งานพิมพ์ / รายละเอียดไฟล์ (ผ่าน TagPickerField ใน asset-fields)",
    notWhen: "แท็กสินค้า (product_families) ใช้ tag-columns / tag-filter · กรองไฟล์ในแถบซ้าย ใช้ AssetTagBar (components/asset-library/tag-bar) · จัดการ เปลี่ยนชื่อ/รวม/กลุ่ม ใช้ TagManagerModal",
    doc: "asset-library-tags.md",
    note: "ติดแท็กด้วยชื่อฝั่ง server ต้องผ่าน resolveTagIds / attachTags (app/api/assets/shared) — รู้จักชื่อเก่า ไม่สร้างแท็กที่ถูกรวมกลับมา",
  },
  {
    key: "tag-suggest", label: "ระบบช่วยเดาแท็ก", code: "TagSuggestModal", category: "feature",
    source: { path: "components/tag-suggest" },
    what: "เดาแท็กให้สินค้าที่ยังไม่มี จากแบรนด์/หมวดของ Parent และรหัส/คำในชื่อ แล้วให้คนยืนยันทีละกลุ่มก่อนบันทึก (ไม่ใช้ AI)",
    when: "อยากเติมแท็กให้สินค้าจำนวนมากที่ยังว่าง · เพิ่มกฎคำ → แท็ก ที่ lib/tag-suggest-rules",
    notWhen: "ใส่แท็กชุดเดียวกันให้สินค้าที่เลือกเอง ให้ใช้ตะกร้าในหน้า Tags Manager · แท็กย่อยอะไหล่ใน Design Library ใช้ป๊อปของ Design Library (คำอะไหล่ชุดเดียวกัน)",
    doc: "tag-suggest.md",
  },
  {
    key: "marketing-sku-picker", label: "ป๊อปเลือกรุ่นแบบการ์ดรูป", code: "MarketingSkuPickerModal", category: "pick",
    source: { path: "components/marketing-sku-picker-modal" },
    what: "เลือกรุ่นจากการ์ดรูป แยกแบรนด์ กรองป้าย (แบบหน้า SKU การตลาด) · หลายรุ่น หรือ single = รุ่นเดียว + below = ส่วนเสริมใต้ตาราง (เช่น ติ๊ก SKU ลูก · ใช้ที่เชื่อมอัลบั้ม SAMPLE)",
    notWhen: "เลือกรุ่นเดียวในช่องฟอร์ม ให้ใช้ ParentSkuPicker",
  },

  // รูปและไฟล์
  {
    key: "hover-image", label: "ชี้รูปแล้วเห็นรูปใหญ่", code: "HoverImage", category: "file",
    source: { path: "components/hover-image" },
    what: "รูปย่อ ชี้เมาส์แล้วรูปใหญ่ลอยทับทุกอย่าง (ไม่โดนกรอบตัด) มือถือแตะได้ · หมุนล้อเมาส์ = ซูมรูปลอย · หน่วงก่อนโชว์ตั้งต่อคนที่เมนูโปรไฟล์ (lib/hover-delay) หรือ prop delay",
    when: "รูปในตาราง/การ์ดทุกที่",
  },
  {
    key: "hover-card", label: "ชี้การ์ดแล้วเห็นรายละเอียด", code: "HoverCardWrap", category: "file",
    source: { path: "components/hover-card" },
    what: "ชี้ที่การ์ดค้างแล้วเห็นรูปใหญ่ + รายละเอียดข้างการ์ด",
    notWhen: "ถ้าแค่อยากขยายรูป ให้ใช้ HoverImage",
    doc: "hover-card.md",
  },
  {
    key: "image-lightbox", label: "ดูรูปเต็มจอ", code: "ImageLightbox", category: "file",
    source: { path: "components/image-lightbox" },
    what: "กดรูปแล้วขยายเต็มจอ เลื่อนดูรูปถัดไป ซูม ปัดนิ้วได้ · เสริมได้ (ไม่บังคับ): ชิปกลุ่ม (groups) + แถบรูปเล็ก (thumbnails)",
    note: "ImageGallery ใน components/image-input ยังมีจอเต็มของตัวเอง ไม่ได้ใช้ตัวนี้",
  },
  {
    key: "grouped-image-viewer", label: "ดูรูปแบ่งกลุ่ม (ดูอย่างเดียว)", code: "GroupedImageViewer", category: "file",
    source: { path: "components/grouped-image-viewer" },
    what: "ป๊อปดูรูปทั้งชุดแบบดูอย่างเดียว แบ่งกลุ่ม → เจ้าของรูป (เช่น Parent · SKU แต่ละสี · Description · คอนเทนต์) · ชิปกรองกลุ่ม · ตัวที่ยังไม่มีรูปขึ้นเตือน · กดรูป = เต็มจอพร้อมชิปกลุ่ม + แถบรูปเล็ก",
    when: "ให้คนตรวจงาน/ดูรูปทั้งชุดของเรื่องหนึ่งเร็ว ๆ โดยไม่แก้ (ตอนนี้: ลิ้นชักงาน Task Manager ปุ่ม ดูรูป)",
    notWhen: "จัดการรูปสินค้า (เรียง/ลบ/ตั้งปก) ให้ใช้ ProductImageGallery · เลือกรูปไปใช้ต่อ ให้ใช้ AssetPicker · รูปชุดเดียวไม่ต้องแบ่งกลุ่ม ใช้ ImageLightbox ตรง ๆ",
    doc: "grouped-image-viewer.md",
  },
  {
    key: "image-crop-box", label: "เลือกส่วนที่เห็นของรูป", code: "ImageCropBox", category: "file",
    source: { path: "components/image-crop-box" },
    what: "ลากกรอบสัดส่วนคงที่บนรูป เลือกส่วนที่จะโชว์จริง",
    notWhen: "อยากได้ไฟล์รูปใหม่เฉพาะส่วน (ตัดทิ้งจริง) ให้ใช้ ImageCropPicker / ImageFreeCropModal",
  },
  {
    key: "image-crop-picker", label: "ครอปรูปเป็นไฟล์ใหม่ (สัดส่วนคงที่ / กรอบอิสระ + หมุน)", code: "ImageCropPicker · ImageFreeCropModal", category: "file",
    source: { path: "components/image-crop-picker", names: ["ImageCropPicker", "ImageFreeCropModal", "cropImageSource", "rotateImageSource"] },
    what: "ImageCropPicker = เลือกรูปจากกลุ่ม (เช่น รูป SKU) แล้วตัดกรอบสัดส่วนคงที่ อัปเป็นไฟล์ใหม่ · ImageFreeCropModal = รูปเดียว (ไฟล์ในเครื่องหรือรูป r2) กรอบสัดส่วนอะไรก็ได้ + หมุน 90° คืนเป็น Blob ให้ผู้เรียกอัปเอง (บอกกรอบ/การหมุน เพื่อเลื่อนจุดบนรูปตามได้)",
    when: "ต้องตัดรูปทิ้งจริงก่อนเก็บ เช่น ครอปรูปแผงผ้าตอนเพิ่มแผ่น Swatch · ตัดลายจากรูปสินค้าไปเป็นจุดสี",
    notWhen: "แค่เลื่อน/ซูมการแสดงผลของรูปเดิม (ไม่สร้างไฟล์ใหม่) ให้ใช้ ImageCropBox · วาด/เขียนบนรูป ให้ใช้ ImageMarkup · ครอปเกินขอบรูป (เติมสีพื้น) / ลากขยับสินค้าในกรอบ / ยางลบเชือก ให้ใช้ ImageEditModal",
    doc: "image-crop-picker.md",
  },
  {
    key: "image-edit-modal", label: "แต่งรูป: ครอปเกินขอบ + เติมสีพื้น + ขยับ + ยางลบ", code: "ImageEditModal", category: "file",
    source: { path: "components/image-edit-modal", names: ["ImageEditModal"] },
    what: "ป๊อปแต่งรูปเดียว: สัดส่วน (ตามรูปเดิม/1:1/4:5/3:4) · ซูมเข้า (ครอป) / ซูมออกเกินขอบรูป → เติมสี อัตโนมัติจากขอบรูป/ขาว/เลือกเอง · ลากรูปขยับทุกทิศ ดูดเข้ากึ่งกลาง + ปุ่มลูกศร + จัดกลาง (หาสินค้าจากสีพื้น) · ยางลบระบายแล้วเติมจากรอบข้าง (ทำในเครื่อง ฟรี) · ย้อน Ctrl+Z · ปิดตอนมีการแก้ = ถามก่อน · คืน Blob ให้ผู้เรียกบันทึกเอง · ตรรกะ lib/image-edit (เทสต์)",
    when: "แต่งรูปสินค้า/รูปตัวอย่างก่อนใช้งาน เช่น ลบเชือกแขวนกระเป๋า · จัดสินค้าให้อยู่กลางรูปสัดส่วนร้านค้า · หน้า SAMPLE Images (บันทึกผ่าน /api/assets/[id]/replace เก็บต้นฉบับเป็นเวอร์ชัน)",
    notWhen: "ตัดเฉพาะส่วนในรูป + หมุน 90° ให้ใช้ ImageFreeCropModal · วาด/เขียนลูกศรบนรูป ให้ใช้ ImageMarkup · ลบพื้นหลังทั้งรูป/ทำเงา ไม่ใช่งานนี้ · พื้นมีลายซับซ้อน ยางลบอาจเห็นรอย",
    doc: "image-edit-modal.md",
  },
  {
    key: "zoom-box", label: "กล่องซูมรูป (Ctrl + ลูกกลิ้ง)", code: "ZoomBox · ZoomControls", category: "file",
    source: { path: "components/zoom-box", names: ["ZoomBox", "ZoomControls"] },
    what: "กล่องดูรูป/เนื้อหาที่ซูมได้: Ctrl (⌘) + หมุนลูกกลิ้ง = ซูมตรงจุดที่ชี้ · หมุนเฉย ๆ = เลื่อน · มือถือสองนิ้ว = ซูม/เลื่อน · dragPan = ลูกกลิ้ง/Space ค้างแล้วลาก = เลื่อน · 100% = พอดีกล่อง (ส่ง aspect ของรูป) · ปุ่ม − % + แยกวางได้ · ข้างในใช้กรอบ % (ImageRegions) ได้ตรงทุกระดับซูม",
    when: "รูปที่ต้องดูรายละเอียด/ตีกรอบชิ้นเล็ก ๆ เช่น แผงผ้า Swatch (ป๊อปเพิ่มแผ่น · ตั้งค่า · ดู) · ครอปกรอบอิสระ · ป๊อปแกะจากรูป (ระบายยางลบ + ซูม)",
    notWhen: "ดูรูปเต็มจอเลื่อนรูปถัดไป ให้ใช้ ImageLightbox · วาด/เขียนบนรูป ให้ใช้ ImageMarkup (มีซูมของตัวเอง) · เลื่อน/ซูมการแสดงผลที่ต้องจำค่าไว้ ให้ใช้ ImageCropBox",
    doc: "zoom-box.md",
  },
  {
    key: "video-thumb", label: "ภาพย่อวิดีโอ", code: "VideoThumb", category: "file",
    source: { path: "components/video-thumb" },
    what: "ภาพย่อของวิดีโอในคลังและช่องวิดีโอ",
  },
  {
    key: "video-segment", label: "เล่นคลิปเฉพาะช่วง (ตัดเริ่ม-จบ)", code: "VideoSegmentPlayer", category: "file",
    source: { path: "components/video-segment" },
    what: "ฝังเล่นคลิปจากลิงก์ YouTube / TikTok เฉพาะช่วงเริ่ม-จบ แล้ววน/หยุดเอง · Pinterest / Instagram เล่นทั้งคลิป + ป้ายบอกช่วง · ไม่ดาวน์โหลดไฟล์ · กติกาลิงก์ lib/video-shot · ตัวตัดคลิป (ตั้งเริ่ม/จบจากจุดที่หยุด · ½ วิ · ปุ่มลัด I/O/Space) = VideoTrimmer ในโฟลเดอร์เดียวกัน (components/video-segment/trimmer.tsx)",
    when: "โชว์คลิปตัวอย่างเฉพาะบางช่วง — คลัง Video Shot และคลิปของขั้นตอนบทเรียน (/misc/learn)",
    notWhen: "ไฟล์วิดีโอที่อัปขึ้นระบบเอง ใช้ <video> / VideoThumb · ฝังลิงก์ Pinterest/TikTok บนกระดานวาด ใช้ social-embed-frame ของ CanvasSketch",
  },
  {
    key: "file-ref", label: "เปิดดูไฟล์จากที่อยู่กลาง", code: "FileRefLink", category: "file",
    source: { path: "components/file-ref" },
    what: "เปิดไฟล์ที่เก็บไว้ไม่ว่าอยู่ R2 หรือ Supabase ส่วนตัว ด้วยรูปแบบที่อยู่เดียว (useFileRefUrls · useFileRefResolver · fetchFileRefBlob)",
  },
  {
    key: "upload-permission", label: "เช็กสิทธิ์อัปโหลดไฟล์", code: "useFileUploadAccess", category: "file",
    source: { path: "components/upload-permission" },
    what: "บอกว่าคนนี้อัปโหลดได้ไหม (สิทธิ์ files.upload) + ข้อความเมื่อไม่ได้",
    when: "ช่องอัปโหลดใหม่ทุกช่อง",
  },
  {
    key: "product-image-router", label: "จัดรูปหลายโฟลเดอร์ลงช่องรูปสินค้า", code: "ProductImageRouter", category: "file",
    source: { path: "components/product-image-router" },
    what: "ลากหลายโฟลเดอร์ ชื่อโฟลเดอร์ = รหัสสี แล้วระบบจัดรูปลงสินค้าให้",
    doc: "product-image-router.md",
  },
  {
    key: "parent-description-images", label: "รูป Description ของรุ่น", code: "ParentDescriptionImages", category: "file",
    source: { path: "components/parent-description-images" },
    what: "อัปรูปบรรยายสินค้าแบบมีลำดับ เข้าคลังกลางแล้วผูกกับรุ่น",
  },

  // แจ้งเตือน
  {
    key: "line-console", label: "ศูนย์จัดการ LINE", code: "LineConsole", category: "notify",
    source: { path: "components/line-console" },
    what: "ตั้งโทเคนบอท กลุ่มปลายทาง เปิด/ปิดการแจ้งต่อเหตุการณ์ ของทุกระบบในที่เดียว · ป๊อป LineConsole + เนื้อหา LineConsoleBody (หน้าเต็ม /admin/line ใช้ตัวเดียวกัน)",
    when: "อยากให้แอดมินตั้งค่าไลน์จากหน้าไหน → ลิงก์ไป /admin/line?tab=… หรือเปิดป๊อป LineConsole · ห้ามทำหน้าตั้งค่าไลน์ตัวที่ 2",
    notWhen: "การส่งข้อความจริงให้ผ่าน lib/line-send",
  },

  // ระบบ
  {
    key: "activity-feed", label: "ไทม์ไลน์ประวัติ", code: "ActivityFeed", category: "system",
    source: { path: "components/activity-feed" },
    what: "โชว์ประวัติว่าใครทำอะไร เปลี่ยนจากอะไรเป็นอะไร แบบไทม์ไลน์ · ลิ้นชักประวัติรายการ (RecordHistoryDrawer) · ฝังในป๊อป (RecordHistoryInline)",
    when: "กล่องประวัติของรายการ หรือหน้าประวัติทั้งระบบ",
    doc: "audit-log.md",
  },

  // สถานะหน้าจอ
  {
    key: "po-pay-chip", label: "ป้ายสถานะจ่ายเงินใบสั่งซื้อ", code: "PoPayChip", category: "state",
    source: { path: "components/po-pay-chip" },
    what: "ป้ายสีบอกว่าใบสั่งซื้อจ่ายแล้วหรือยัง เลยกำหนดไหม (กติกาอยู่ lib/po-pay-state)",
  },

  // พิมพ์
  {
    key: "wo-print-columns", label: "ตั้งค่าตารางใบสั่งงานผลิต", code: "useWoPrintColumns", category: "print",
    source: { path: "components/wo-print-columns" },
    what: "เลือกคอลัมน์ ความกว้าง ช่องรูป ของใบสั่งงานผลิตตอนพิมพ์ (ค่ากลางของระบบ)",
  },
  {
    key: "pending-data-report", label: "รายงานรายการค้าง", code: "PendingDataReport", category: "print",
    source: { path: "components/pending-data-report" },
    what: "รายงานข้อมูลที่ยังกรอกไม่ครบ ใช้ทั้งแดชบอร์ดจัดซื้อและผลิต (พิมพ์ได้)",
  },

  // ชิ้นงานธุรกิจ
  {
    key: "po-detail-modal", label: "ป๊อปรายละเอียดใบสั่งซื้อ", code: "PoDetailModal", category: "feature",
    source: { path: "components/po-detail-modal" },
    what: "ดู/แก้ใบสั่งซื้อ 1 ใบ พร้อมภาษี หลักฐาน สถานะจ่าย",
    when: "ทุกหน้าที่กดเปิดใบสั่งซื้อ",
  },
  {
    key: "gr-detail-modal", label: "ป๊อปรายละเอียดใบรับสินค้า", code: "GrDetailModal", category: "feature",
    source: { path: "components/gr-detail-modal" },
    what: "ดู/แก้ใบรับสินค้า 1 ใบ รายการที่รับ ของเสีย ไฟล์แนบ",
  },
  {
    key: "receive-line-modal", label: "รับของทีละบรรทัด", code: "ReceiveLineModal", category: "feature",
    source: { path: "components/receive-line-modal" },
    what: "รับของเข้าทีละบรรทัดของใบสั่งซื้อ",
  },
  {
    key: "sku-supplier-list", label: "ราคาหลายร้านต่อสินค้า", code: "SkuSupplierList", category: "feature",
    source: { path: "components/sku-supplier-list" },
    what: "1 สินค้ามีหลายร้าน แต่ละร้านมีราคา ตั้งร้านหลักได้ 1 ร้าน",
  },
  {
    key: "mo-status-modal", label: "ป๊อปสถานะงานผลิต", code: "MoStatusModal", category: "feature",
    source: { path: "components/mo-status-modal" },
    what: "สถานะ 9 ขั้นของใบสั่งผลิต 1 ใบ + รายละเอียดแต่ละขั้น",
  },
  {
    key: "mo-material-progress", label: "ความคืบหน้าซื้อวัตถุดิบของใบสั่งผลิต", code: "MoMaterialProgress", category: "feature",
    source: { path: "components/mo-material-progress" },
    what: "วัตถุดิบของใบสั่งผลิตซื้อแล้ว/มาถึงแล้วกี่รายการ",
  },
  {
    key: "work-instruction", label: "แผงรายละเอียดสั่งงาน", code: "WorkInstructionPanel", category: "feature",
    source: { path: "components/work-instruction" },
    what: "รวมข้อมูลสั่งงานจากสินค้าและรุ่น + วิธีทำ ในแผงเดียว",
  },
  {
    key: "bom-editor-modal", label: "เปิดตัวทำสูตร (BOM) เป็นป๊อป", code: "BomEditorModal", category: "feature",
    source: { path: "components/bom-editor-modal" },
    what: "เปิดหน้าทำสูตรตัวจริงเป็นป๊อปจากหน้าไหนก็ได้",
  },
  {
    key: "bom-change-request", label: "ขอเพิ่ม/แก้สูตร", code: "BomChangeRequest", category: "feature",
    source: { path: "components/bom-change-request" },
    what: "หน้างานขอแก้สูตร โดยไม่แตะสูตรจริงจนกว่าจะอนุมัติ",
  },
  {
    key: "material-request", label: "ขอเพิ่มวัตถุดิบ", code: "MaterialRequestForm", category: "feature",
    source: { path: "components/material-request" },
    what: "พนักงานกรอกเท่าที่รู้ → รออนุมัติ → อนุมัติแล้วกลายเป็นสินค้าจริง",
  },
  {
    key: "order-batch-entry", label: "ลงออเดอร์ทีละหลายรายการ", code: "OrderBatchEntryModal", category: "feature",
    source: { path: "components/order-batch-entry" },
    what: "ลงออเดอร์ลูกค้าหลายรายการพร้อมกัน วางจาก Excel ได้ + จับชุด",
    doc: "order-batch-entry.md",
  },
  {
    key: "delete-draft-doc", label: "ปุ่มลบใบร่างเอกสารขาย", code: "DeleteDraftButton", category: "feature",
    source: { path: "components/delete-draft-doc" },
    what: "ลบใบเสนอราคา/ใบขาย/ใบวางบิลที่ยังเป็นร่าง พร้อมหน้าต่างยืนยัน",
  },
  {
    key: "design-sheet-detail", label: "ใบงานออกแบบ (ทั้งชุด)", code: "DesignSheetDetail", category: "feature",
    source: { path: "components/design-sheet-detail" },
    what: "ป๊อป/หน้าใบงานออกแบบ: ข้อมูล รูป สเปก ตีราคา ส่งงาน",
  },
  {
    key: "design-sheet-present", label: "ใบนำเสนอ A4 ของใบงานออกแบบ", code: "DesignSheetPresentPanel", category: "feature",
    source: { path: "components/design-sheet-present" },
    what: "เลือกรูป + แม่แบบ แล้วได้ใบนำเสนอ A4",
    doc: "design-sheet-present.md",
  },
  {
    key: "campaign-board-send", label: "ส่งใบงานขึ้นกระดานแคมเปญ", code: "CampaignBoardSend", category: "feature",
    source: { path: "components/campaign-board-send" },
    what: "ส่งใบงานออกแบบไปวางบนกระดานวางแผนของแคมเปญ",
  },
  {
    key: "canvas-sketch", label: "กระดานวาด", code: "CanvasSketch", category: "feature",
    source: { path: "components/canvas-sketch" },
    what: "กระดานแบบ miro วางรูป กล่อง ลูกศร ข้อความ วาดอิสระ · มีการ์ดโฟลเดอร์ (folder-card) ดับเบิลคลิกเปิดโฟลเดอร์ในเครื่อง",
    when: "งานที่ต้องวาดมือ แปะรูป วางการ์ดสินค้า/งาน/คอนเทนต์ หรือจัดโซนอิสระ (กระดานแคมเปญ · ใบงานออกแบบ · บอร์ดจ่ายงาน · กระดานอ้างอิงของงาน TaskReferenceBoard)",
    notWhen: "ผังขั้นตอน/ผังตัดสินใจแบบกล่องต่อเส้น → ใช้กระดาน flowchart (FlowchartBoard)",
    doc: "canvas-sketch.md", sameJob: "drawing-board", primary: true,
  },
  {
    key: "canvas-cards", label: "ชุดการ์ดบนกระดาน (การ์ดจากระบบอื่น)", code: "useCardKit", category: "feature",
    source: { path: "components/canvas-cards" },
    what: "ปุ่ม \"เพิ่มการ์ด\" + ป๊อปเลือก + ป๊อปเปิดดูเมื่อดับเบิลคลิก + ซิงค์การ์ดสด ของการ์ด SKU · Parent SKU · SKU การตลาด · งาน (Task) · คอนเทนต์ · เทรนด์ · ใบงานออกแบบ (เปิดป๊อปเดียวกับ Design Dashboard) · รูปจากคลัง · โฟลเดอร์ · ตารางคำนวณ · โซน (กรอบ) — ใช้คู่กับกระดานวาด (CanvasSketch) · + ปุ่ม \"แตกเช็กลิสต์\" (useChecklistExplode): เลือกการ์ดที่มีเช็กลิสต์ (งานในแผน · ใบงานออกแบบ · งาน) → กล่องรายการข้างการ์ด ติ๊ก/เพิ่มข้อได้ · การ์ดชนิดใหม่ที่มีเช็กลิสต์ เพิ่มที่ CHECKLIST_SOURCES (checklist-box.ts)",
    when: "กระดานที่อยากวางการ์ดจากระบบอื่น — ใช้แล้วที่ กระดานแคมเปญ + กระดานแผนงานทีม (ยกมาจากกระดานแคมเปญ 2026-11-15)",
    notWhen: "การ์ดเฉพาะของโมดูลตัวเอง (เช่น การ์ดงานในแผน · การ์ดบอร์ดจ่ายงาน) → ทำในโมดูลนั้นแล้วจัดการดับเบิลคลิกเองเมื่อ onCardOpen คืน false · กระดานแบบผังกล่องต่อเส้น → FlowchartBoard",
    doc: "canvas-sketch.md",
  },
  {
    key: "card-designer", label: "ตัวออกแบบการ์ดขนาดจริง (ลากวางแบบ Canva)", code: "CardDesigner · CardPreview · CardQuickEdit · lib/gift-card-design", category: "feature",
    source: { path: "components/card-designer", names: ["CardDesigner", "CardPreview", "CardQuickEdit"] },
    what: "ออกแบบการ์ด/ป้ายขนาดจริง (มม.) แบบลากวาง: ข้อความหลายกล่อง (ฟอนต์ไทย-อังกฤษ 20 แบบ + ฟอนต์แบรนด์ที่อัปโหลด · ใช้ TextStyleControl กลาง) · รูป PNG พื้นโปร่ง (อัปโหลด/คลังรูปกลาง) · สติ๊กเกอร์ในตัว · รูปทรง · สีพื้น/รูปพื้น · ลาก ย่อขยาย หมุน ดูดกึ่งกลาง/ขอบ · ชั้น ซ่อน ล็อก · ย้อนกลับ/ทำซ้ำ · ชิ้นข้อความตั้ง role (ข้อความหลัก/ถึง/จาก) ให้แม่แบบเติมข้อความเองได้ · โหมดพิกเซล (prop unit/plain/lockSize/sizeNote/addSlot — Creative Studio แบบร่าง: 1 หน่วย = studioScale(ขนาด) px · ช่องเสริมแท็บเพิ่มผ่าน addSlot ลงประวัติย้อนได้) · พิมพ์ด้วย cardsPrintHtml (A4 มีเส้นตัด / 1 ใบต่อแผ่น) · PNG ด้วย lib/gift-card-png · แก้ด่วน CardQuickEdit (ไฟล์เบา preview.tsx: ลากข้อความบนการ์ด + พิมพ์/เพิ่ม/ลบข้อความ ใช้ในป๊อปคำสั่งพิเศษ · ตัวออกแบบเต็มโหลดแยกด้วย next/dynamic)",
    when: "การ์ดของขวัญจากหมายเหตุออเดอร์ (/order-ops/gift-cards + แม่แบบ) · แบบร่างแบนเนอร์ Creative Studio (/tasks/studio แท็บแบบร่าง · lib/creative-studio-drafts) · งานอื่นที่ต้องออกแบบชิ้นงานพิมพ์ขนาดเล็กขนาดเป๊ะ มีรูป/ฟอนต์อิสระ (การ์ดขอบคุณ ป้ายแขวน ฯลฯ)",
    notWhen: "เอกสารมีตาราง/ช่องข้อมูลจากระบบ → PdfmeDesigner หรือแม่แบบเอกสาร · วาดอิสระ/วางการ์ดบนกระดานไม่มีขนาดจริง → CanvasSketch · ไฟล์เส้นให้โรงงาน (ข้อความเป็นเส้น) → บล็อกพิมพ์ (lib/block-print-layout) · การ์ดที่ลูกค้าเลือกเองบนเว็บร้าน → lib/website-gift-cards",
    doc: "order-gift-cards.md",
  },
  {
    key: "flowchart-board", label: "กระดาน flowchart", code: "FlowchartBoard", category: "feature",
    source: { path: "components/flowchart-board" },
    what: "ผังกล่องต่อเส้นแบบ flowchart: กล่อง ข้อความ (ไม่มีกรอบ · จัดรูปแบบคำได้ หนา/เอียง/สี RGB/ขนาด/จัดชิด/รายการ + สีพื้น/เส้นขอบ RGB) เริ่ม/จบ คำถาม ใช่/ไม่ใช่ ที่เก็บ (ไอคอน Google Drive/R2/NAS ... จาก lib/storage-places) ไฟล์ โฟลเดอร์ หน้าใน ERP (เลือกจากเมนูจริง กดเปิดหน้าได้) โน้ต กรอบโซน (ลากหัวกรอบ = ย้ายทั้งกลุ่ม) · เส้นติดกล่องเสมอ ลูกศร 3 แบบ (หักมุม · ตรง · โค้ง) · คัดลอก/วาง (วางข้ามหน้าได้ · วางข้อความจากที่อื่น = กล่องใหม่) · บันทึกอัตโนมัติ · บันทึกเป็นรูป · พิมพ์/PDF · ค้นหากล่อง · กล่องที่เก็บผูกกฎที่เก็บจริง (เตือนเมื่อไม่ตรง) · ชั้นล็อก (prop locked: ผังที่ระบบสร้าง + วาดเสริมทับ ปลดล็อกทีละกล่อง)",
    when: "ผังขั้นตอนงาน ผังตัดสินใจ ผังว่าอะไรไปเก็บที่ไหน (แผนผังการเก็บไฟล์) · ผังที่ระบบสร้างแล้วอยากให้คนวาดเสริมทับ (ส่ง locked — แผนผังการทำงาน)",
    notWhen: "วาดมือ แปะรูป วางการ์ดสินค้า → ใช้กระดานวาด (CanvasSketch)",
    doc: "flowchart-board.md", sameJob: "drawing-board",
  },
  {
    key: "team-plan", label: "แผนงานทีม", code: "TeamPlan", category: "feature",
    source: { path: "components/team-plan" },
    what: "กระดานงานจัดตามความด่วน/ความสำคัญ เพิ่มงานจากหน้าไหนก็ได้ · มุมมองกระดาน (canvas) วางงานคู่การ์ดจากระบบอื่น ลากเส้น = ผูกงาน",
    doc: "team-plan.md",
  },
  {
    key: "plan-linked-badge", label: "ป้าย \"อยู่ในแผนงาน N งาน\"", code: "PlanLinkedBadge", category: "feature",
    source: { path: "components/team-plan/linked-badge" },
    what: "โชว์กลับในเรื่องที่ถูกผูกกับงานในแผนงานทีม (ผูกจากเส้นบนกระดานแผนงาน หรือกด \"ใส่แผนงาน\" จากเรื่องนั้น) กดแล้วกางรายการงาน → เปิดในหน้าแผนงาน · ไม่มีงาน/ไม่มีสิทธิ์ = ไม่โชว์",
    when: "ป๊อป/หน้ารายละเอียดของเรื่องที่ผูกกับแผนงานได้ (ชนิดตามการ์ดบนกระดาน: ใบงานออกแบบ · SKU · Parent · งาน · คอนเทนต์ · เทรนด์) — ใช้แล้วที่ ป๊อปใบงานออกแบบ · ป๊อปโพสต์คอนเทนต์ · ป๊อปงาน",
    notWhen: "สร้างงานใหม่เข้าแผน → AddToPlanButton / AddToPlanModal",
    doc: "team-plan.md",
  },
  {
    key: "record-tasks", label: "เช็กลิสต์งานของรายการ", code: "RecordTasksButton", category: "feature",
    source: { path: "components/record-tasks" },
    what: "ปุ่ม + ลิ้นชักเช็กลิสต์งาน/โน้ต ผูกกับรายการไหนก็ได้ · ฝังในฟอร์ม (RecordChecklist + แม่แบบหลายข้อ) · ป้ายบนการ์ด (แถวสิ่งที่รอ / เสร็จ 2/4) · เลือกข้อตอนสร้าง (ChecklistSeedPicker) · ป๊อปตั้งค่าค่าใช้บ่อยเปิดจากที่อื่น (ChecklistPresetsEditor) · RecordChecklist variant=\"focus\" (2026-11-16) = เน้นเช็กลิสต์ ตัวใหญ่ ติ๊กวงกลม ช่องเพิ่มข้อบรรทัดเดียว แม่แบบ/ตั้งค่าในปุ่ม ⋯ (ใช้ที่ป๊อปงานในแผนงาน · ค่าเริ่ม = หน้าตาเดิม)",
    doc: "record-tasks.md",
  },
  {
    key: "comment-thread", label: "กล่องคอมเมนต์", code: "CommentThread", category: "feature",
    source: { path: "components/comment-thread" },
    what: "คอมเมนต์ใต้รายการ (ใคร พิมพ์อะไร เมื่อไหร่)",
  },
  {
    key: "parent-issues-panel", label: "แผงปัญหาของสินค้า", code: "ParentIssuesPanel", category: "feature",
    source: { path: "components/parent-issues-panel" },
    what: "จดปัญหาของรุ่นสินค้า แชร์ทุกสี ใช้ใน QC หน้ารุ่น ใบสั่งผลิต",
    notWhen: "เช็กอัตโนมัติว่าข้อมูลลงขายครบไหม (Description/ชื่อสี/ราคา/รูป) ให้ใช้ ProductQuickCheck + lib/product-listing-checks",
  },
  {
    key: "product-quick-check", label: "แผงตรวจสินค้าเร็ว (ดูอย่างเดียว)", code: "ProductQuickCheck", category: "feature",
    source: { path: "components/product-quick-check" },
    what: "ลิ้นชักข้างจอ ดูข้อมูลลงขายของสินค้าทีเดียว: กล่อง \"ระบบเช็กเจอ\" (กดแล้วเลื่อนไปจุดนั้น) · รูป · Description ไทย/อังกฤษ (บรรทัดซ้ำขึ้นสี) · ตารางชื่อสี + ราคาขาย/ขีดฆ่า (ช่องผิดขึ้นสี · รวมตามสีเมื่อแบบย่อยเยอะ) · ช่อง footer ให้ผู้เรียกใส่ปุ่มของตัวเอง · ตัวเช็ก = lib/product-listing-checks (เตือนอย่างเดียว)",
    when: "ตรวจงาน/สินค้าเร็ว ๆ ก่อนอนุมัติ (ตอนนี้: ลิ้นชักงาน Task Manager ปุ่ม ตรวจเร็ว)",
    notWhen: "แก้ข้อมูลสินค้า ให้เปิด MasterRecordDrawer (หน้าเต็ม) · จดปัญหาด้วยมือ ให้ใช้ ParentIssuesPanel · ห้ามส่งต้นทุนเข้ามา",
    doc: "product-quick-check.md",
  },
  {
    key: "compartments-editor", label: "ช่องใส่ของ (ขนาดด้านใน)", code: "CompartmentsEditor", category: "feature",
    source: { path: "components/compartments-editor" },
    what: "กรอกช่องใส่ของของรุ่นสินค้า หน้าตาเดียวกัน 3 ที่",
  },
  {
    key: "parent-web-listings", label: "ตั้งค่าเว็บของสินค้า", code: "ParentWebListings", category: "feature",
    source: { path: "components/parent-web-listings" },
    what: "ตั้งค่าการขึ้นเว็บร้านของรุ่นสินค้า ทุกร้านหรือร้านเดียว",
  },
  {
    key: "product-platform-manager", label: "ศูนย์เตรียมลงขายหลายแพลตฟอร์ม", code: "ProductPlatformManager", category: "feature",
    source: { path: "components/product-platform-manager" },
    what: "ร่างข้อมูลลงขายต่อแพลตฟอร์มของรุ่นสินค้า",
  },
  {
    key: "add-to-platform-wizard", label: "ตัวช่วยลงสินค้าขึ้นร้าน", code: "AddToPlatformWizard", category: "feature",
    source: { path: "components/platform-listing/add-to-platform-wizard" },
    what: "ลงสินค้าหลายตัวขึ้นหลายร้านใน 3 ขั้น: เลือกร้าน → ดูและแก้รายละเอียด (LINE: ทุกช่องที่จะส่ง + มาจากไหน + แก้ได้ · ราคาแก้ = ราคาในระบบ / ร้านอื่น: ความครบ + แก้เลย/สร้างงานเติม/ข้าม) → ยืนยัน · ข้ามตัวที่มีบนร้านแล้ว · ร้านที่มีตัวเชื่อมจริง (LINE) ลงจริงทีละตัว ร้านอื่นบันทึกร่าง",
    when: "ทุกปุ่ม \"ลงสินค้าขึ้นร้าน\" — มุมมองหน้าร้าน (แท็บยังไม่ลง) · แท็บแพลตฟอร์มใน Parent SKU · ติ๊กหลายรุ่นในหน้ารายการ Parent SKU · \"ลงร้านอื่นจากรายการนี้\" (prop sources = ใช้รายการบนร้านเป็นต้นแบบ)",
    notWhen: "แก้รายละเอียดสินค้า 1 ตัวต่อร้าน (ชื่อ/หมวด/รูป/ราคา) ให้ใช้ ProductPlatformManager · ห้ามเรียกสร้างสินค้าบนร้านตรง ๆ จากหน้าอื่น (จะข้ามด่านกันซ้ำ)",
    doc: "platform-catalog.md",
  },
  {
    key: "copy-listing-mapping", label: "ลงร้านอื่นจากรายการนี้ (ตารางจับคู่ช่อง)", code: "CopyMappingTable · lib/listing-copy-map · lib/listing-copy-source", category: "feature",
    source: { path: "components/platform-listing/copy-mapping-table" },
    what: "ใช้รายการบนร้านหนึ่ง (Lazada / Shopee) เป็นต้นแบบ ลงสินค้าเดียวกันบนอีกร้าน — โชว์ทุกช่องของร้านปลายทางว่าใช้ค่าจาก ร้านต้นทาง / ข้อมูลในระบบ (Parent SKU → SKU) / ร่างที่แก้ไว้ เลือกได้ทีละช่อง · เขียนลงร่างเท่านั้น · ราคาที่ในระบบยังว่างกดเติมจากร้านต้นทางได้ · สต๊อกไม่คัดลอก",
    when: "อยู่ในตัวช่วยลงสินค้า (AddToPlatformWizard) เมื่อเปิดจากปุ่ม \"ลงร้านอื่นจากรายการนี้\" ในลิ้นชักสินค้าบนร้าน หรือติ๊กหลายรายการในมุมมองหน้าร้าน · เฟส 1 ปลายทาง = LINE SHOPPING",
    notWhen: "ลงสินค้าจากข้อมูลในระบบล้วน ให้ใช้ตัวช่วยลงสินค้าเฉย ๆ · แก้สินค้าที่มีบนร้านแล้ว ให้ใช้ลิ้นชักสินค้าบนร้าน · ห้ามประกอบข้อมูลส่ง LINE เอง (ใช้ lib/line-create-payload ที่อ่านร่างนี้)",
    doc: "platform-catalog.md",
  },
  {
    key: "lazada-create-preview", label: "ดูก่อนส่ง + สร้างสินค้าใหม่บน Lazada", code: "LazadaCreatePreviewEditor · lib/lazada-create-plan · /api/lazada/create-product", category: "feature",
    source: { path: "components/platform-listing/lazada-create-preview" },
    what: "แท็บ Lazada ในตัวช่วยลงสินค้า — ทุกช่องที่จะส่งขึ้น Lazada + มาจากไหน + ที่ขาด (หมวด · รูป ≤ 8 · ชั้นตัวเลือก color_family/size/กำหนดเอง · ราคาเต็ม/ลด · น้ำหนัก/กล่อง · ช่องบังคับของหมวด) แก้ลงร่าง Lazada ได้ · ตัวประกอบข้อมูลตัวเดียวกับตอนลงจริง",
    when: "ตัวช่วยลงสินค้าเมื่อเลือก Lazada (รวม \"ลงทุกร้าน\") · ลงจริงเปิดด้วย LAZADA_CREATE_LIVE ใน lib/platform-create-registry",
    notWhen: "แก้สินค้าที่มีบน Lazada แล้ว ให้ใช้ลิ้นชักสินค้าบนร้าน (lazada-listing-panels) · ห้ามประกอบ payload สร้างสินค้า Lazada ที่อื่น (ใช้ lib/lazada-create-plan)",
    doc: "lazada-connector.md",
  },
  {
    key: "line-display-toggle", label: "เปิด/ปิดขายสินค้าบน LINE", code: "useLineDisplay", category: "feature",
    source: { path: "components/platform-catalog/use-line-display" },
    what: "เปิด/ปิดขายรายการบนร้าน LINE ทีละตัวหรือหลายตัว — ถามก่อนเสมอ (เกิน 20 ต้องพิมพ์ยืนยัน) · ส่งทีละ 200 · แก้สำเนาในระบบ + ประวัติฝั่ง API (/api/line-shopping/listing-display)",
    when: "สวิตช์ \"เปิดขาย\" ในแถว/การ์ด/ลิ้นชักสินค้าบนร้าน + ปุ่มเปิด/ปิดขายของแถบเลือกหลายตัว (แท็บจับคู่ · มุมมองหน้าร้าน)",
    notWhen: "เปิด/ปิดขายจากหน้า Parent SKU (ใช้ร่างของสินค้า) ให้ใช้ /api/line-shopping/set-display เดิมใน ProductPlatformManager",
    doc: "platform-catalog.md",
  },
  {
    key: "listing-images", label: "รูปสินค้าบนร้าน (เรียง/ปก/ลบ/เพิ่มจากระบบ)", code: "ListingImageGrid", category: "feature",
    source: { path: "components/platform-catalog/listing-images" },
    what: "ตารางรูปสินค้าของรายการบนร้าน (ช่องเล็ก ~88px เต็มแถวอัตโนมัติ · ชี้ = รูปใหญ่ HoverPreview) — ลากเรียง · ตั้งปก · ลบ (เหลือ ≥ 1) · ปุ่มเพิ่มจากคลังรูปของสินค้าที่จับคู่ + ป๊อปเลือกรูป (ListingImagePicker: เพิ่มรูปสินค้า / รูปตัวเลือก) · รูปจากระบบอยู่ในฟอร์มเป็น \"r2:<key>\" · useSystemImages(id, { withSkuImages: true }) ได้รูปทั้งหมดของแต่ละ SKU ด้วย (skuImages)",
    when: "ลิ้นชักสินค้าบนร้าน: แท็บรูป LINE + Lazada + Shopee · รูปในรายละเอียด Shopee · ป๊อปเลือกรูปตัวเลือก (LINE รายละเอียดตัวเลือก · Lazada รูป·น้ำหนัก·กล่อง) · ป๊อปเลือกรูปมีปุ่ม \"อัปโหลดจากเครื่อง / คลังรูปทั้งหมด\" (AssetPicker · 2026-11-23 · ปิดด้วย allowLibrary={false})",
    notWhen: "คลังรูปของสินค้าในระบบ (หน้า Parent SKU) ให้ใช้ ProductImageGallery · อัปโหลดไฟล์ใหม่ ให้ใช้ ImageAttach",
    doc: "platform-catalog.md",
  },
  {
    key: "listing-remove", label: "ปิดการขาย / ลบถาวร / กู้คืน สินค้าบนร้าน (admin)", code: "useListingRemove · ListingTrashView", category: "feature",
    source: { path: "components/platform-catalog/listing-remove" },
    what: "2 ขั้น: ปิดการขาย (ย้อนได้ — มีปุ่มเปิดขายกลับหลังทำ) → ลบถาวร (พิมพ์รหัสสินค้า / จำนวนรายการ) · หลายรายการพร้อมแถบความคืบหน้า + สรุปผลรายตัว (สำเร็จ/ข้าม+เหตุผล/ไม่สำเร็จ) · ลบได้เฉพาะตัวที่ปิดขายแล้ว · ออเดอร์ค้าง/โปรโมชัน = ข้าม · เก็บสำเนาลงถังขยะก่อนลบ · TikTok กู้คืนได้ · ทุก Shopee/Lazada/TikTok/LINE (กติกา lib/platform-listing-remove · API /api/platform-catalog/listing-remove)",
    when: "ทุกที่ที่ให้ admin ปิดขาย/ลบสินค้าบนร้าน: แถบติ๊กหลายรายการหน้าร้าน · หัวลิ้นชักสินค้าบนร้าน · หน้าสินค้าซ้ำ · ถังขยะ (?view=trash)",
    notWhen: "เปิด/ปิดขายทีละตัวแบบเดิมของคนที่มีสิทธิ์ส่งขึ้นร้าน (สวิตช์หัวลิ้นชัก useXxxDisplay) · ปิดขายทีละตัวเลือก Lazada (คอลัมน์ขาย) · สร้าง/แก้สินค้า",
    doc: "platform-catalog.md",
  },
  {
    key: "listing-check", label: "โหมดเช็กกับระบบ (ลิ้นชักสินค้าบนร้าน)", code: "useListingCheck · CheckBadge · CheckSysBox · CheckSummaryBar", category: "feature",
    source: { path: "components/platform-catalog/listing-check" },
    what: "ปุ่ม \"เช็กกับระบบ\" ที่หัวลิ้นชัก → เทียบสด (ตัวเทียบกลาง lib/platform-listing-drift) แล้วโชว์ป้าย ตรงแล้ว/ไม่ตรง ในแต่ละช่อง + ค่าของระบบใต้ช่อง · \"ใช้ตามระบบ\" = เติมลงฟอร์ม (ยังไม่ส่ง) · \"ใช้ตามระบบทั้งหมด\" · \"ให้ระบบใช้ค่านี้\" = ค่าบนร้าน → ร่างของร้านนี้ (ชื่อ/รายละเอียด/ข้อมูลจำเพาะ · ย้อนได้)",
    when: "ทุกแผงของลิ้นชักสินค้าบนร้านที่อยากให้เทียบกับระบบ (เริ่ม Shopee 2026-11-23 · TikTok/Lazada/LINE ตามมา)",
    notWhen: "ห้ามเขียนตัวเทียบร้าน↔ระบบตัวที่ 2 — ค่าเทียบมาจาก /api/platform-catalog/drift เท่านั้น · ส่งหลายเรื่องจากหน้าเทียบรวมใช้ MatchSystemDialog",
    doc: "platform-catalog.md",
  },
  {
    key: "listing-option-sync", label: "ตัวเลือกบนร้าน ↔ สีในระบบ (แท็บตัวเลือกในลิ้นชักสินค้าบนร้าน)", code: "useSysVariants · sysVariantsNotOnShop · sysVariantOfOption · sizeSkusForNewColor", category: "feature",
    source: { path: "components/platform-catalog/use-sys-variants" },
    what: "โหลดสีในระบบของสินค้าที่จับคู่ (รหัส · ชื่อตัวเลือกที่ตัวช่วยลงสินค้าจะส่ง · ราคา · รูป · สต๊อก) แล้วหา \"สีที่มีในระบบแต่ยังไม่อยู่บนร้าน\" · ชื่อตามระบบของแต่ละตัวเลือก · รหัส/ราคาต่อไซซ์ของสีใหม่ (สินค้าสี×ไซซ์) — กติกา pure อยู่ lib/listing-option-sync",
    when: "แท็บตัวเลือก & ราคาของลิ้นชักสินค้าบนร้าน ทุกร้าน (เริ่ม Shopee 2026-11-24 · TikTok/Lazada/LINE ตามมา) — แถว \"มีในระบบ ยังไม่อยู่บนร้าน\" + ปุ่มเพิ่ม · ปุ่ม \"ชื่อตามระบบ\"",
    notWhen: "ห้ามจับคู่ตัวเลือก↔SKU เองในหน้า (ใช้ skuMatchesSys/sysVariantOfOption) · ห้ามดึงสีในระบบจากตารางเองในหน้า (ใช้ GET /api/platform-catalog/drift?part=variants)",
    doc: "platform-catalog.md",
  },
  {
    key: "attr-suggest-box", label: "แนะนำช่องคุณลักษณะ (จับคำฟรี / AI ช่วยเติม)", code: "useAttrSuggest", category: "feature",
    source: { path: "components/platform-catalog/attr-suggest-box" },
    what: "ปุ่ม \"แนะนำจากชื่อ/รายละเอียด (ฟรี)\" (lib/attr-suggest) + \"ให้ AI ช่วยเติม\" (POST /api/ai/attr-fill · ด่านกลาง aiChat \"ai.attr_fill\" · lib/attr-ai-fill) → กล่องผล (AI ติดป้าย \"AI เดา · ตรวจก่อน\") → ใส่ทั้งหมด (applyAttrHits เติมเฉพาะช่องที่ว่าง)",
    when: "ช่องคุณลักษณะของหมวดตอนลง/แก้สินค้าบนร้าน (Shopee ใช้แล้ว · TikTok/Lazada ย้ายมาใช้ได้) — ช่องรูปแบบ TtsAttrField",
    notWhen: "เดาแท็กสินค้าในระบบ ให้ใช้ lib/tag-suggest-rules · ห้ามเติมแล้วส่งขึ้นร้านอัตโนมัติ (คนต้องกดใส่ + บันทึกเอง)",
    doc: "shopee-connector.md",
  },
  {
    key: "listing-variant-table", label: "ตารางตัวเลือก & ราคา (หน้าลงสินค้าใหม่บนร้าน)", code: "ListingVariantTable", category: "feature",
    source: { path: "components/platform-listing/listing-variant-table" },
    what: "ตารางตัวเลือกของหน้าลงสินค้า — แก้ราคาต่อแถว (MoneyInput) · ชื่อสีจาก Color Platform [TH]/พิมพ์ใหม่ (SearchableSelect) · รูป single (รูปประจำสี) หรือ all (โชว์ทุกรูป ไม่พับ · ชี้ดูรูปใหญ่) · สต๊อกล็อก 0 · แก้ค้างแล้วบันทึกครั้งเดียว (onSave ได้ prices/names/imgs) · ปุ่มย้อนต่อช่อง + กลับไปใช้ค่าจากระบบ · PC ตาราง/มือถือการ์ด",
    when: "หน้าดูก่อนลงสินค้าใหม่ของร้าน (Shopee + Lazada ใช้แล้ว · TikTok ต่อได้) — เก็บลงร่างของร้านเอง (extra.<ร้าน>_prices / _option_names)",
    notWhen: "แก้สินค้าที่มีบนร้านแล้ว (ใช้ลิ้นชักสินค้าบนร้าน) · ห้ามเขียนกลับราคา/สีในระบบ",
    doc: "shopee-connector.md",
  },
  {
    key: "listing-description-box", label: "กล่องรายละเอียด (หน้าตาบนร้าน + กดแก้ + รูปในรายละเอียด)", code: "ListingDescriptionBox", category: "feature",
    source: { path: "components/platform-listing/listing-description-box" },
    what: "แบบ B ที่เจ้าของเลือก — ปกติโชว์หน้าตาบนร้าน (HTML ผ่าน sanitizeRichHtml หรือข้อความตามบรรทัด · ตัดบรรทัดเอง · ดูทั้งหมด/ย่อ) · กด \"แก้\" = ช่องพิมพ์สูงตามข้อความ + นับตัวอักษร · images = รูปต่อท้ายรายละเอียด (ListingImageGrid ลากเรียง/เอาออก/เพิ่มจากคลังรูป · ไม่ใส่รูป · กลับไปใช้รูปอัตโนมัติ)",
    when: "รายละเอียดในหน้าลงสินค้าใหม่ของร้าน (Shopee ข้อความล้วน · Lazada HTML + รูปในรายละเอียด)",
    notWhen: "แก้รายละเอียดสินค้าในระบบ (ใช้ RichTextEditor ที่หน้าสินค้า) · ลิ้นชักสินค้าบนร้าน (มีตัวแก้ของร้านนั้นแล้ว)",
    doc: "lazada-connector.md",
  },
  {
    key: "listing-attrs-panel", label: "แผงคุณลักษณะสินค้าบนร้าน (แบ่งกลุ่ม · คำแนะนำ · AI · ค่าเริ่มต้นร้าน)", code: "ListingAttrsPanel", category: "feature",
    source: { path: "components/platform-catalog/listing-attrs-panel" },
    what: "ช่องคุณลักษณะตามหมวดของร้าน แบ่ง 3 กลุ่ม (ช่องบังคับ · ข้อมูลทั่วไป · แบตเตอรี่/สินค้าอันตราย พับได้) · ปุ่ม \"คำแนะนำ N รายการ\" (ฟรี: ค่าเริ่มต้นร้าน + จับคำจากชื่อ/รายละเอียด) · \"ให้ AI ช่วยเติม\" · \"ค่าเริ่มต้นของร้าน\" (AttrDefaultsDialog) · ป้ายที่มาของค่าแต่ละช่อง (ร่าง / ย้ายจากหมวดเดิม / ค่าเริ่มต้น / ข้อมูลสินค้า) · แจ้งช่องที่หายเมื่อเปลี่ยนหมวด · กติกา pure lib/listing-attr-panel (attrGroupOf · attrsByName · carryAttrsByName · freeAttrHits)",
    when: "ทุกที่ที่กรอกคุณลักษณะของหมวดร้าน: ตัวช่วยสร้างสินค้า TikTok + ลิ้นชักสินค้าบนร้าน TikTok (เริ่ม 2026-12-07 · Shopee/Lazada ย้ายมาได้)",
    notWhen: "ห้ามเขียนกล่องคุณลักษณะ/ปุ่มแนะนำของร้านใหม่เอง — ใช้ตัวนี้ · ช่องเดี่ยวใช้ LazadaAttrField · ข้อมูลจำเพาะของสินค้ากลาง (ไม่ผูกร้าน) ไม่ใช่ตัวนี้",
    doc: "platform-catalog.md",
  },
  {
    key: "attr-defaults-dialog", label: "ค่าเริ่มต้นช่องคุณลักษณะของร้าน (ป๊อปตั้งค่า)", code: "AttrDefaultsDialog", category: "feature",
    source: { path: "components/platform-catalog/attr-defaults-dialog" },
    what: "ป๊อปตั้งกติกา \"ชื่อช่อง → ใส่ค่าอะไร\" ต่อร้าน×แบรนด์ (ค่าตายตัว เช่น ประเทศ = ไทย · หรือดึงจากสินค้า: รับประกัน / ขนาด ยาว×กว้าง×สูง / น้ำหนัก) · เก็บ ui_config listingAttrDefaultsKey · กติกา pure lib/listing-attr-defaults (matchAttrRule · attrRuleValue · attrDefaultVals) · ยังไม่ตั้ง = DEFAULT_ATTR_RULES · บันทึกแล้วย้อนกลับได้",
    when: "ช่องคุณลักษณะของหมวดตอนลงสินค้าใหม่บนร้าน (Shopee ใช้แล้ว · TikTok/Lazada ย้ายมาใช้ได้ — ตัวประกอบข้อมูลของร้านเรียก matchAttrRule/attrRuleValue/attrDefaultVals เติมช่องที่ว่าง)",
    notWhen: "ค่าที่ต่างกันทุกสินค้า (ให้กรอกในร่าง / AI ช่วยเติม attr-suggest-box) · ห้ามเติมทับค่าที่บันทึกไว้ในร่าง",
    doc: "shopee-connector.md",
  },
  {
    key: "listing-links", label: "ปุ่มดูหน้าร้าน / Seller Center", code: "ListingLinks", category: "feature",
    source: { path: "components/platform-catalog/listing-links" },
    what: "ปุ่มเปิดหน้าสินค้าที่ลูกค้าเห็น + หลังร้าน (Seller Center) ของรายการบนร้าน ทุกแพลตฟอร์ม — ลิงก์จาก lib/platform-links (listingLinks) · หลังร้านที่ไม่มีลิงก์ตรง = หน้าแรก + คัดลอกรหัส · ตั้งร้านไม่ครบ = บอกว่าต้องตั้งอะไร",
    when: "ทุกที่ที่โชว์สินค้า 1 รายการบนร้าน (ตอนนี้: หัวลิ้นชักสินค้าบนร้าน)",
    notWhen: "ลิงก์หน้าร้านของบัญชี (ไม่ใช่สินค้า) ให้ใช้ platformShopUrl ใน lib/platform-links",
    doc: "platform-catalog.md",
  },
  {
    key: "listing-card", label: "การ์ดสินค้าบนร้าน (รูปใหญ่ / รูปเล็ก)", code: "ListingCard · ShopStateBadge", category: "feature",
    source: { path: "components/platform-catalog/listing-card" },
    what: "การ์ด 1 รายการบนร้าน — รูปจากร้าน · ป้ายสถานะร้าน (ขายอยู่/ใกล้หมด/หมด/ปิดขาย/ไม่อยู่บนร้านแล้ว + สต๊อก) · ซ้ำ ×N · ส่วนลด % · ชื่อ · รหัส · ราคาจ่ายจริง · ส่วนท้ายใส่ปุ่มเอง · variant \"full\" รูปเต็มใบ / \"compact\" รูปเล็กซ้าย (แบบ B แท็บจับคู่) · ShopStateBadge = ป้ายสถานะร้าน ใช้ในตาราง/กล่องตัวซ้ำด้วย",
    when: "ทุกที่ที่โชว์สินค้าบนร้านเป็นการ์ด (แท็บจับคู่ · มุมมองหน้าร้าน · โหมดจับคู่ทีละตัว · แผงสินค้าบนเว็บ) — คู่กับ MiniTable layout=\"cards\" + cardPick",
    notWhen: "การ์ดสินค้าในระบบเรา (Parent SKU) ไม่ใช่รายการบนร้าน",
    doc: "platform-catalog.md",
  },
  {
    key: "push-open", label: "เปิดหน้าให้เช็กหลังส่งขึ้นร้าน", code: "usePushOpen", category: "feature",
    source: { path: "components/push-open" },
    what: "กดส่งขึ้นร้าน → เปิดแท็บรอไว้ทันที (ไม่โดนบล็อก) ส่งเสร็จพาไปหน้าสินค้า / Seller Center ตามที่ผู้ใช้ตั้ง (ต่อคน · แยกรายร้านได้) · หน้าสินค้ายังไม่พร้อม = Seller Center แทน + เหตุผล · เกิน 5 หน้า/เบราว์เซอร์บล็อก = ปุ่มในแจ้งผล · ส่งไม่ผ่าน = ปิดแท็บเอง · หน้าตั้งค่า PushOpenSettingsModal (เมนูโปรไฟล์) + ปุ่ม PushOpenGearButton · กติกา pure lib/push-open · ลิงก์จาก lib/platform-links",
    when: "ทุกปุ่มที่ส่ง/แก้สินค้าบนร้าน (ตัวช่วยลงสินค้า · อัปเดตให้ตรง · เปลี่ยนรูปปก …) — เรียก prepare() ทันทีตอนกด (ก่อน await) แล้ว finish(รายการที่สำเร็จ)",
    notWhen: "ปุ่มดูหน้าร้าน/Seller Center ของรายการเดียว (ให้ใช้ ListingLinks) · งานหลังบ้าน/ตั้งเวลา (ไม่มีคนกด เปิดแท็บไม่ได้)",
    doc: "push-open.md",
  },
  {
    key: "media-upload-field", label: "ช่องอัปรูป/วิดีโอ 1 ไฟล์", code: "MediaUploadField", category: "file",
    source: { path: "components/media-upload-field" },
    what: "ช่องใส่รูป (หรือวิดีโอสั้น) 1 ไฟล์ — อัปโหลด · ลากวาง · คลิกช่องแล้ว Ctrl+V วางรูปที่คัดลอกไว้ · เลือกจากคลังรูป · ไฟล์ใหญ่มีแถบ % · layout stack = รูปเต็มกว้าง ปุ่มใต้รูป (คอลัมน์แคบ)",
    when: "ฟอร์มที่มีรูป 1 รูป เช่น รูปแม่แบบ Design Library · รูปบนเว็บ · New Drops",
    notWhen: "แนบหลายรูป ใช้ ImageAttach / ImageAttachKeys · แกลเลอรีสินค้า ใช้ ImageManager",
    doc: "file-drop.md",
  },
  {
    key: "sku-swatch-browser", label: "แผงผ้า (Swatch) — ดู / ขอซื้อ / เลือกชิ้น", code: "SwatchBrowser", category: "feature",
    source: { path: "components/sku-swatch-browser" },
    what: "รูปแผงตัวอย่างจริง (ผ้า/ด้าย/อะไหล่) 1 แผ่นหลายรูป · ชิ้นบนรูปมีรหัสภายใน SW-0001-01 + สี + ชื่อสี (ผูก SKU ทีหลังได้) · ✨ อ่านจากรูป (AI) หาชิ้นให้ · รายการ: การ์ด/จับกลุ่มแท็ก/ตาราง + ค้นด้วยสี · แผงข้อมูล: รายละเอียด/ร้าน+ราคา/สเปก/BOM/ไฟล์แนบ/ประวัติ · โหมด onPickSkus = ส่งรายการใส่ตะกร้าขอซื้อ · โหมด onPickSpot = เลือก 1 ชิ้นคืนรูปที่ชิ้นอยู่+กรอบ+รหัส/สี+SKU · SwatchTagModal = ป๊อปติดแท็กแผง · saveSwatchTags = บันทึกแท็ก",
    when: "ทุกที่ที่ต้องค้น/เลือก/ดู/ติดแท็กแผงผ้า (เห็นรูปผ้าจริง) เช่น Design Library · ช่องสีในใบงานออกแบบ · ขอซื้อจากแผง",
    notWhen: "เลือก SKU ทั่วไปจากรายการ ใช้ SkuPicker · เลือกวัตถุดิบใน BOM ใช้ ComponentPicker · ⚠ ห้ามยิง /api/sku-swatches ทำรายการแผงเองในหน้าอื่น (เทสต์ lib/__tests__/sku-swatch-guard.test.ts จับ)",
    doc: "sku-swatch.md",
  },
  {
    key: "color-swatch-manager", label: "ทะเบียนสีกลาง", code: "ColorSwatchManager", category: "feature",
    source: { path: "components/color-swatch-manager" },
    what: "ตั้งหน้าตาจุดสีของแต่ละชื่อสี",
    doc: "color-swatch.md",
  },
  {
    key: "create-module-wizard", label: "ตัวช่วยสร้างโมดูลใหม่", code: "CreateModuleWizard", category: "feature",
    source: { path: "components/create-module-wizard" },
    what: "สร้างโมดูล/ตารางใหม่ 3 ขั้น จากแม่แบบ",
  },
  {
    key: "field-creator", label: "เพิ่มช่องใหม่จากเว็บ", code: "FieldCreatorModal", category: "feature",
    source: { path: "components/field-creator" },
    what: "เพิ่มช่องข้อมูลใหม่จากหน้าเว็บ แล้วสร้างคอลัมน์จริงในฐานข้อมูล",
    note: "แตะโครงสร้างฐานข้อมูลจริง เฉพาะแอดมิน",
  },
  {
    key: "asset-library", label: "คลังไฟล์ / อัลบั้มคอนเทนต์", code: "AssetLibrary", category: "feature",
    source: { path: "components/asset-library" },
    what: "อัลบั้มรูป/วิดีโอจากการถ่าย แตกเป็นโพสต์ในปฏิทินคอนเทนต์",
  },
  {
    key: "payroll-parts", label: "ชิ้นส่วนแอปเงินเดือน", code: "components/payroll/*", category: "feature",
    source: { path: "components/payroll" },
    what: "เปลือกและแผงต่าง ๆ ของแอปเงินเดือน (ใช้เฉพาะหน้าเงินเดือน)",
  },
  {
    key: "card-prefs", label: "ตั้งค่าหน้าตาการ์ด (ของฉัน)", code: "CardPrefsModal · useCardPrefs · CardPrefsProvider · useCardLook", category: "input",
    source: { path: "components/card-prefs" },
    what: "ป๊อปให้ผู้ใช้ตั้งหน้าตาการ์ดของตัวเอง (ชุดสำเร็จรูป · สไตล์ · แอนิเมชัน · ฟอนต์ · ขนาด · สี · มุมโค้ง · ความแน่น · เมาส์ชี้) ทั้งหมดหรือรายประเภท พร้อมตัวอย่างสด · เก็บต่อผู้ใช้ในตาราง card_prefs ผ่าน /api/card-prefs (ยืนยันก่อนบันทึก · ย้อนกลับได้ · มีประวัติ)",
    when: "หน้าที่มีการ์ดเรียงเยอะ ๆ (กระดานเงินสด · หน้าหนี้) แล้วอยากให้แต่ละคนปรับหน้าตาเองได้ — ครอบส่วนการ์ดด้วย CardPrefsProvider แล้วในการ์ดเรียก useCardLook(ประเภท)",
    notWhen: "ตั้งหน้าตาตัวหนังสือทั่วไป → TextStyleControl · ธีมทั้งระบบ → ธีมกลาง · หน้าใหม่ต้องเพิ่ม scope ใน CARD_PREF_SCOPES (lib/card-prefs) ก่อน ไม่งั้นบันทึกไม่ได้",
    doc: "card-prefs.md",
  },
];

// ───────── ตัวช่วย (pure) ─────────

/** รหัสอ้างอิงของ source ในไฟล์ผลนับ (lib/shared-parts-usage.json) */
export function sourceId(s: PartSource): string {
  return s.names?.length ? `${s.path}#${[...s.names].sort().join(",")}` : s.path;
}

export type UsagePlace = { label: string; href?: string | null; kind: "page" | "api" | "component" | "lib" | "other" };
export type SourceUsage = { files: number; demo: number; places: UsagePlace[]; placeCount: number };
export type UnitUsage = SourceUsage & { path: string; desc: string; website: boolean; loc: number };
export type SharedPartsUsage = {
  generatedAt: string | null;
  commit: string | null;
  totals: { components: number; website: number; lib: number; pages: number; apis: number };
  handMade: { loadingPages: number; loadingPagesTotal: number; rawTableFiles: number };
  sources: Record<string, SourceUsage>;
  units: UnitUsage[];
};

export type PartFlag = "unused" | "dup" | "deprecated" | "single" | "nodoc" | "check";
export const PART_FLAG_LABEL: Record<PartFlag, string> = {
  unused: "ไม่มีใครใช้",
  dup: "ควรย้ายไปตัวหลัก",
  deprecated: "ตัวเก่า ควรเลิก",
  single: "ใช้ที่เดียว",
  nodoc: "ไม่มีคู่มือ",
  check: "ต้องเช็กข้อมูลก่อน",
};

export type PartRow = SharedPart & {
  usage: SourceUsage | null;
  flags: PartFlag[];
  /** ตัวอื่นในกลุ่มงานเดียวกัน */
  siblings: string[];
  /** คำตัดสินของกลุ่ม (ถ้าอยู่ในกลุ่ม) */
  verdict: JobVerdict | null;
  verdictWhy: string | null;
};

/** รวมทะเบียน + ผลนับ → แถวพร้อมป้าย (ไม่มีใครใช้ / ซ้ำ / ตัวเก่า / ใช้ที่เดียว / ไม่มีคู่มือ) */
export function buildPartRows(parts: SharedPart[], usage: Pick<SharedPartsUsage, "sources">): PartRow[] {
  const byJob = new Map<string, SharedPart[]>();
  for (const p of parts) if (p.sameJob) byJob.set(p.sameJob, [...(byJob.get(p.sameJob) ?? []), p]);
  return parts.map((p) => {
    const u = usage.sources[sourceId(p.source)] ?? null;
    const group = p.sameJob ? byJob.get(p.sameJob) ?? [] : [];
    const siblings = group.filter((g) => g.key !== p.key).map((g) => g.key);
    const v = siblings.length && p.sameJob ? SAME_JOB_VERDICT[p.sameJob] ?? null : null;
    const flags: PartFlag[] = [];
    if (u && u.files === 0) flags.push("unused");
    if (p.replacedBy) flags.push("deprecated");
    // ป้ายตามคำตัดสินของกลุ่ม — "ใช้คนละงาน" ไม่ติดป้าย (ตั้งใจมีหลายตัว)
    if (siblings.length && !p.primary && !p.replacedBy) {
      if (v?.verdict === "merge") flags.push("dup");
      else if (v?.verdict === "check-data") flags.push("check");
      else if (!v) flags.push("check");   // ยังไม่ได้ตัดสิน (เทสต์กันไว้ ไม่ควรเกิด)
    }
    if (u && u.files > 0 && u.placeCount === 1) flags.push("single");
    if (!p.doc && !p.replacedBy && u && u.placeCount >= 3) flags.push("nodoc");
    return { ...p, usage: u, flags, siblings, verdict: v?.verdict ?? null, verdictWhy: v?.why ?? null };
  });
}

/** source path ที่ลงทะเบียนแล้ว (ใช้แยก "ยังไม่ลงทะเบียน") */
export function registeredPaths(parts: SharedPart[] = SHARED_PARTS): Set<string> {
  return new Set(parts.map((p) => p.source.path));
}
