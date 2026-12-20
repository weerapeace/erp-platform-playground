/**
 * "ต้องแก้ N อย่าง" ของรุ่นสินค้า (Parent SKU) — ป้ายที่หัวลิ้นชัก กดแล้วพาไปแท็บที่ต้องแก้
 * pure + เทสต์ lib/__tests__/parent-health.test.ts · ข้อมูลจาก GET /api/parent-skus/[id]/health
 *
 * ไม่เช็ก name_platform: ข้อมูลจริงว่าง 1,478/1,509 รุ่น (หน้าจอใช้ชื่อสินค้าแทน) → เตือนทุกตัว = รก
 * เจ้าของขอ 2026-11-11 (ข้อแนะนำ 1): รวมสิ่งที่ยังขาดของสินค้าไว้ที่เดียว ไม่ต้องไล่เปิดทีละแท็บ
 *   required = ขาดแล้วขาย/ทำงานต่อไม่ได้จริง (สีแดง) · suggest = ควรเติม (สีเหลือง)
 *   field = ช่องในฟอร์ม (หน้าจอหาแท็บของช่องนี้เองจาก layout) · tab = แท็บพิเศษ (prices / platforms)
 */
export type HealthLevel = "required" | "suggest";
/** href = เปิดหน้าอื่นในแท็บใหม่ (เช่น หน้าตรวจสุขภาพ BOM ของรุ่นนี้) */
export type HealthItem = { key: string; level: HealthLevel; label: string; /** ป้ายอังกฤษ (ว่าง = ใช้ไทย) */ label_en?: string; field?: string; tab?: string; href?: string };

export type ParentHealthFacts = {
  hasCover: boolean;
  hasCategory: boolean;
  hasPlatformCategory: boolean;
  hasDescription: boolean;
  hasWeight: boolean;
  skuCount: number;
  skuNoPrice: number;          // SKU ที่เปิดขายแต่ยังไม่มีราคากลาง
  hasBom: boolean;             // มีสูตรผลิตอย่างน้อย 1 SKU
  hasBuyPrice: boolean;        // มีราคาซื้ออย่างน้อย 1 SKU (สินค้าซื้อมาขาย)
  notListedOn: string[];       // ร้านขายที่แบรนด์เชื่อมแล้ว แต่รุ่นนี้ยังไม่ลง (ชื่อร้าน)
  /** ปัญหาในสูตรผลิตของรุ่น (lib/bom-health · ไม่นับที่ยกเว้น) — ไม่ส่ง = ไม่เช็ก */
  bomErrors?: number;
  bomWarnings?: number;
  /** ลิงก์หน้าตรวจสุขภาพ BOM ของรุ่นนี้ */
  bomHealthHref?: string;
};

export function parentHealthChecks(f: ParentHealthFacts): HealthItem[] {
  const out: HealthItem[] = [];
  if (!f.hasCover) out.push({ key: "no_cover", level: "required", label: "ยังไม่มีรูปปก (ใส่ที่ช่องรูปด้านซ้าย)", label_en: "No cover image yet (add it in the image box on the left)" });
  // หมวด: ช่องหมวดเก่า (category_id) ถูกซ่อนจากฟอร์มแล้ว → มีหมวดอย่างใดอย่างหนึ่งก็ผ่าน · ว่างทั้งคู่ = พาไปช่องหมวดกลาง (เจ้าของเลือก 2026-11-25)
  const noCategory = !f.hasCategory && !f.hasPlatformCategory;
  if (noCategory) out.push({ key: "no_category", level: "required", label: "ยังไม่เลือกหมวดหมู่สินค้า (หมวดกลางสำหรับลงขาย)", label_en: "No product category yet (central listing category)", field: "platform_category_id" });
  if (f.skuCount === 0) out.push({ key: "no_sku", level: "required", label: "ยังไม่มี SKU ลูก (สี/ไซซ์)", label_en: "No child SKUs yet (colour/size)" });
  if (f.skuNoPrice > 0) out.push({ key: "sku_no_price", level: "required", label: `SKU ยังไม่มีราคากลาง ${f.skuNoPrice} ตัว`, label_en: `${f.skuNoPrice} SKU(s) without a central price`, tab: "prices" });
  if (!f.hasDescription) out.push({ key: "no_description", level: "suggest", label: "ยังไม่มีรายละเอียดสินค้า (Description)", label_en: "No product description yet", field: "description" });
  if (!f.hasWeight) out.push({ key: "no_weight", level: "suggest", label: "ยังไม่ใส่น้ำหนัก (ใช้คิดค่าส่ง)", label_en: "No weight yet (used for shipping fees)", field: "weight_g" });
  if (!f.hasPlatformCategory && !noCategory) out.push({ key: "no_platform_category", level: "suggest", label: "ยังไม่เลือกหมวดกลางสำหรับลงขาย", label_en: "No central listing category yet", tab: "platforms" });
  if (f.skuCount > 0 && !f.hasBom && !f.hasBuyPrice) out.push({ key: "no_cost", level: "suggest", label: "ยังไม่มีต้นทุน (ไม่มีสูตรผลิตและราคาซื้อ)", label_en: "No cost yet (no BOM and no buying price)", tab: "prices" });
  // สูตรผลิต (เจ้าของเลือก 2026-12-07): ต้องแก้ = แดง · ควรดู = เหลือง → กดแล้วเปิดหน้าตรวจสุขภาพ BOM เฉพาะรุ่น
  if ((f.bomErrors ?? 0) > 0) out.push({ key: "bom_errors", level: "required", label: `สูตรผลิตมีจุดต้องแก้ ${f.bomErrors} รายการ`, label_en: `BOM has ${f.bomErrors} issue(s) to fix`, href: f.bomHealthHref });
  else if ((f.bomWarnings ?? 0) > 0) out.push({ key: "bom_warnings", level: "suggest", label: `สูตรผลิตมีจุดควรดู ${f.bomWarnings} รายการ`, label_en: `BOM has ${f.bomWarnings} point(s) to review`, href: f.bomHealthHref });
  if (f.notListedOn.length > 0) out.push({ key: "not_listed", level: "suggest", label: `ยังไม่ลงขายที่ ${f.notListedOn.join(", ")}`, label_en: `Not listed yet on ${f.notListedOn.join(", ")}`, tab: "platforms" });
  return out;
}

/** สรุปบนป้าย: นับ + สีตามระดับที่แรงสุด */
export function healthSummary(items: HealthItem[]): { count: number; level: HealthLevel | null } {
  return { count: items.length, level: items.some((i) => i.level === "required") ? "required" : items.length ? "suggest" : null };
}
