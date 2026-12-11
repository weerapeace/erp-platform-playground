/**
 * 🗄 กฎที่เก็บไฟล์กลาง (Storage Policy) — ไฟล์หมวดไหนเก็บที่ไหน: R2 / Supabase Storage / Google Drive
 *
 * กฎเก็บในตาราง erp_storage_rules (แก้ได้ที่หน้า /master/storage-rules) · ไฟล์นี้ = ชนิดข้อมูล + กฎตรวจ (pure)
 *   ไม่มี "use client" และไม่มี import ฝั่งเซิร์ฟเวอร์ → ใช้ได้ทั้งหน้าจอและ API
 *
 * หลักเลือกที่เก็บ:
 *   ต้องโชว์บนจอบ่อย → R2 · ลับ/ต้องผูกสิทธิ์ → Supabase · คนต้องเปิดแก้ในโปรแกรม → Drive
 * ล็อก = allowed_providers มีตัวเดียว (ฐานข้อมูลกันเปลี่ยนด้วย check constraint อีกชั้น)
 *
 * ⚠️ เฟส 1: กฎยังไม่บังคับทางอัปไฟล์ — ทางอัปแต่ละจุดยังส่งไฟล์ตามที่เขียนไว้ในโค้ด (STORAGE_WIRING)
 *   หน้าตั้งค่าจึงโชว์ "ตอนนี้ระบบส่งไปที่" ตามจริง ไม่ให้เข้าใจผิดว่าเปลี่ยนกฎแล้วมีผลทันที
 * คู่มือ: docs/storage-policy.md
 */

export type StorageProvider = "r2" | "supabase" | "drive";
export const STORAGE_PROVIDER_KEYS: StorageProvider[] = ["r2", "supabase", "drive"];

export type StorageProviderInfo = {
  label: string; en: string;
  /** เก่งเรื่อง (ภาษาคน) */
  goodAt: string; goodAtEn: string;
  /** ไม่เหมาะกับ */
  notFor: string; notForEn: string;
  /** ไอคอนเส้น (lib/erp-icons) */
  icon: string;
  /** สีป้าย (tailwind) */
  badge: string;
};

export const STORAGE_PROVIDERS: Record<StorageProvider, StorageProviderInfo> = {
  r2: {
    label: "R2", en: "R2",
    goodAt: "เปิดรูปเร็ว ไม่คิดค่าดึงไฟล์ ย่อรูปตอนแสดงได้", goodAtEn: "Fast images, no download fees, resized on the fly",
    notFor: "ไฟล์ลับ — ลิงก์เปิดได้โดยไม่ต้อง login", notForEn: "Private files — links open without login",
    icon: "photo", badge: "bg-orange-50 text-orange-700 border-orange-200",
  },
  supabase: {
    label: "Supabase", en: "Supabase",
    goodAt: "ไฟล์ลับ เปิดได้เฉพาะคนที่มีสิทธิ์ ลิงก์หมดอายุเอง", goodAtEn: "Private files, permission-checked, expiring links",
    notFor: "รูปที่โชว์บ่อย — คิดค่าดึงไฟล์เมื่อเกินโควตา", notForEn: "Frequently shown images — download fees over quota",
    icon: "lock", badge: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  drive: {
    label: "Google Drive", en: "Google Drive",
    goodAt: "ไฟล์ต้นฉบับที่ทีมเปิดแก้ในโปรแกรม พื้นที่เยอะ", goodAtEn: "Source files the team edits in desktop apps, lots of space",
    notFor: "รูปบนเว็บ — ช้าและจำกัดจำนวนครั้งที่เรียก", notForEn: "Web images — slow and rate-limited",
    icon: "folder", badge: "bg-sky-50 text-sky-700 border-sky-200",
  },
};

export const isStorageProvider = (v: unknown): v is StorageProvider =>
  typeof v === "string" && (STORAGE_PROVIDER_KEYS as string[]).includes(v);

export type StorageRule = {
  id: string;
  rule_key: string;
  label: string;
  label_en: string | null;
  description: string | null;
  file_types: string[];
  provider: StorageProvider;
  allowed_providers: StorageProvider[];
  lock_reason: string | null;
  max_bytes: number | null;
  sort_order: number;
  updated_by: string | null;
  updated_at: string;
};

export const STORAGE_RULE_SELECT =
  "id, rule_key, label, label_en, description, file_types, provider, allowed_providers, lock_reason, max_bytes, sort_order, updated_by, updated_at";

/** ล็อก = เลือกที่เก็บได้ทางเดียว */
export const isRuleLocked = (r: Pick<StorageRule, "allowed_providers">) => r.allowed_providers.length <= 1;

/**
 * ทางอัปจริงในโค้ดตอนนี้ส่งไฟล์หมวดนี้ไปที่ไหน — อัปเดตเมื่อแก้ทางอัป
 *   "rule" = ทางอัปของหมวดนี้อ่านกฎจากตารางแล้ว (เฟส 2) → เปลี่ยนกฎในหน้าตั้งค่ามีผลทันที
 */
export const STORAGE_WIRING: Record<string, StorageProvider | "rule"> = {
  product_images: "r2",          // /api/attachments
  storefront_media: "r2",        // /api/admin/upload + /api/website/video-upload
  library_uploads: "r2",         // /api/assets + /api/admin/upload (ลงคลังอัตโนมัติ)
  design_previews: "r2",         // รูปการ์ด Artwork/งานพิมพ์ (/api/assets)
  artwork_source: "drive",       // /api/drive/upload (uploadArtworkToDrive) + ตัวแยกไฟล์ ERP ส่งตรงจากเครื่อง (/api/drive prepare · docs/file-sorter.md)
  print_files: "drive",          // lib/print-file-policy.ts กันไม่ให้ลง R2
  nesting_source_png: "r2",      // /api/nesting-jobs/print-files
  task_attachments: "r2",        // /api/admin/upload → /api/creative-tasks/[id]/attachments (+ ก๊อปขึ้น Drive ถ้าเปิดโฟลเดอร์)
  board_images: "r2",            // /api/canvas-sketch + รูปผ้า/ชิ้นแบบ/รูปกระเป๋าของแอปวางแบบบนผ้า (/api/admin/upload folder fabric-lay)
  record_files: "drive",         // ไฟล์แนบสินค้า Parent/SKU → Google Drive โฟลเดอร์สินค้า (ProductDriveFiles · /api/product-drive) · ไฟล์เดิม + ใบเสนอราคา/SO/พนักงาน ยังอยู่ bucket record-files (/api/record-files)
  supplier_bills: "rule",        // FileInput category="supplier_bills" → ตัวอัปกลาง lib/file-upload (เฟส 2)
  finance_private: "supabase",   // bucket invoices + payment-slips
  models3d: "rule",              // คลังโมเดล 3D กลาง (คลังไฟล์กลาง → โมเดล 3D) → ตัวอัปกลาง lib/file-upload
  shop_models: "rule",           // แอปจัดร้าน: ช่องโมเดล .glb → ตัวอัปกลาง lib/file-upload
  shop_textures: "rule",         // แอปจัดร้าน รอบ 4: รูปลายพื้น/ผนัง + โลโก้ป้าย → ตัวอัปกลาง lib/file-upload
  customer_print_uploads: "supabase", // bucket print-uploads
  customer_review_return: "r2",  // lib/website-reviews-server + website-returns-server
  work_logs: "rule",             // รูปใบจดผลงาน /master/work-logs → ตัวอัปกลาง lib/file-upload
  learning_videos: "drive",      // คลิปยาวของบทเรียน → โฟลเดอร์ Drive ต่อบท (/api/learn/[id]/drive · DriveUploadBox) · คลิปสั้นในขั้นตอน = MediaUploadField (คลังกลาง R2)
  return_evidence: "rule",      // รูปหลักฐานรับของคืน /order-ops/returns → ตัวอัปกลาง lib/file-upload (คลิปอยู่ในเครื่องโต๊ะรับคืน)
  china_pay: "rule",            // สลิปโอน/รูปบิลจีน/บิล CTW ในแอปโอนเงินจีน /app/china-pay → ตัวอัปกลาง lib/file-upload
};

/**
 * สิทธิ์ของหมวดที่ใช้ตัวอัปกลาง (lib/file-upload) — อัปได้ / เปิดดูไฟล์ส่วนตัว (Supabase) ได้
 * หมวดที่ไม่อยู่ในนี้ = ตัวอัปกลางไม่รับ (กันเปิดช่องอัปโดยไม่ได้ตั้งสิทธิ์)
 * ตั้งให้ตรงกับสิทธิ์ของหน้าที่ใช้ช่องอัปนั้น (เช่น บิล = ดูใบรับสินค้า products.view / บันทึกรับของ products.edit)
 * view เป็นรายการได้ = มีสิทธิ์ตัวใดตัวหนึ่งก็เปิดดูได้
 */
export const STORAGE_CATEGORY_PERMISSIONS: Record<string, { upload: string; view: string | string[] }> = {
  supplier_bills: { upload: "products.edit", view: "products.view" },
  work_logs: { upload: "products.edit", view: "products.view" },   // เหมือนบอร์ดจ่ายงาน
  // แอปโอนเงินจีน · รูปบิลถูกแนบต่อไปใบสำคัญจ่าย (purchase_delivery_bills) → ฝั่งจัดซื้อ (products.view) เปิดดูได้ด้วย
  china_pay: { upload: "app.china_pay", view: ["app.china_pay", "products.view"] },
  // หน้ารับของคืน (งานหลังขาย /order-ops/returns) · รูปกล่องเห็นชื่อ/ที่อยู่ลูกค้า
  return_evidence: { upload: "order_ops.edit", view: "order_ops.view" },
  // แอปจัดร้าน (/misc/shop-planner) · โมเดล 3D .glb ของเฟอร์นิเจอร์
  // ไฟล์โมเดลเดิมของแอปจัดร้าน = อยู่ในคลังโมเดล 3D กลางแล้ว → คนที่ดูคลังโมเดลเปิดได้ด้วย
  shop_models: { upload: "shop_planner.edit", view: ["shop_planner.view", "models3d.view"] },
  // คลังโมเดล 3D กลาง (รอบ 1 · 2026-12-11) · ไฟล์ .glb + รูปตัวอย่าง
  models3d: { upload: "models3d.upload", view: ["models3d.view", "shop_planner.view"] },
  shop_textures: { upload: "shop_planner.edit", view: "shop_planner.view" },
};

/** สิทธิ์ดูของหมวด เป็นรายการเสมอ (มีตัวใดตัวหนึ่ง = ดูได้) · หมวดไม่รู้จัก = [] */
export function categoryViewPermissions(category: string | null | undefined): string[] {
  const v = category ? STORAGE_CATEGORY_PERMISSIONS[category]?.view : undefined;
  return !v ? [] : Array.isArray(v) ? v : [v];
}

/** ไฟล์นี้เข้าหมวดได้ไหม (ชนิด + ขนาด) — ได้ = null · ไม่ได้ = ข้อความภาษาคน */
export function fileRuleProblem(rule: Pick<StorageRule, "file_types" | "max_bytes">, file: { name: string; size: number }, fallbackMaxBytes: number): string | null {
  const ext = (/\.([a-z0-9]+)$/i.exec(file.name)?.[1] ?? "").toLowerCase();
  if (rule.file_types.length && !rule.file_types.includes(ext))
    return `ไฟล์ชนิดนี้ (${ext ? ext.toUpperCase() : "ไม่มีนามสกุล"}) ใช้ในช่องนี้ไม่ได้ — รับเฉพาะ ${fileTypesLabel(rule.file_types)}`;
  const max = rule.max_bytes ?? fallbackMaxBytes;
  if (file.size > max) return `ไฟล์ใหญ่เกิน ${maxBytesLabel(max)} (ไฟล์นี้ ${maxBytesLabel(file.size)}) — ย่อรูปหรือลดขนาดไฟล์ก่อน`;
  if (file.size <= 0) return "ไฟล์ว่าง อัปไม่ได้";
  return null;
}

export type RuleStatus =
  | { kind: "follows" }                                 // ทางอัปอ่านกฎแล้ว
  | { kind: "matches"; actual: StorageProvider }        // ทางอัปตั้งไว้ในโค้ด ตรงกับกฎ
  | { kind: "mismatch"; actual: StorageProvider }       // ทางอัปยังส่งไปที่อื่น
  | { kind: "unwired" };                                // ยังไม่มีช่องอัปที่ใช้หมวดนี้

export function ruleStatus(rule: Pick<StorageRule, "rule_key" | "provider">, wiring: Record<string, StorageProvider | "rule"> = STORAGE_WIRING): RuleStatus {
  const actual = wiring[rule.rule_key];
  if (!actual) return { kind: "unwired" };
  if (actual === "rule") return { kind: "follows" };
  return actual === rule.provider ? { kind: "matches", actual } : { kind: "mismatch", actual };
}

export type StorageRulePatch = { provider?: unknown; max_bytes?: unknown };

/**
 * ตรวจค่าที่จะแก้ — ผ่าน = { patch } (เฉพาะช่องที่เปลี่ยนจริง) · ไม่ผ่าน = { error } ข้อความภาษาคน
 * ใช้ทั้งหน้าจอ (ก่อนกดบันทึก) และ API (ก่อนเขียนฐานข้อมูล)
 */
export function validateRulePatch(
  rule: Pick<StorageRule, "provider" | "allowed_providers" | "max_bytes" | "lock_reason">,
  input: StorageRulePatch,
): { patch: { provider?: StorageProvider; max_bytes?: number | null }; error?: undefined } | { error: string; patch?: undefined } {
  const patch: { provider?: StorageProvider; max_bytes?: number | null } = {};
  if (input.provider !== undefined && input.provider !== rule.provider) {
    if (!isStorageProvider(input.provider)) return { error: "ที่เก็บไม่ถูกต้อง (ต้องเป็น R2 / Supabase / Google Drive)" };
    if (isRuleLocked(rule)) return { error: `หมวดนี้ล็อกไว้ เปลี่ยนที่เก็บไม่ได้${rule.lock_reason ? ` — ${rule.lock_reason}` : ""}` };
    if (!rule.allowed_providers.includes(input.provider)) return { error: `หมวดนี้เลือกได้เฉพาะ ${rule.allowed_providers.map((p) => STORAGE_PROVIDERS[p].label).join(" / ")}` };
    patch.provider = input.provider;
  }
  if (input.max_bytes !== undefined) {
    const raw = input.max_bytes;
    const next = raw === null || raw === "" ? null : Number(raw);
    if (next !== null && (!Number.isFinite(next) || next <= 0)) return { error: "ขนาดสูงสุดต้องเป็นตัวเลขมากกว่า 0 (เว้นว่าง = ไม่กำหนด)" };
    const rounded = next === null ? null : Math.round(next);
    if (rounded !== rule.max_bytes) patch.max_bytes = rounded;
  }
  return { patch };
}

/** พื้นที่ที่ใช้นอก R2 (นับสดทุกครั้ง — ข้อมูลน้อย เร็ว) · R2 นับแยกเพราะไฟล์เยอะ (/api/assets/storage?refresh=1) */
export type OtherStorageUsage = {
  supabase: { buckets: { bucket_id: string; total_bytes: number; total_objects: number }[]; total_bytes: number; total_objects: number } | null;
  /** Drive วัดขนาดรวมจาก API ไม่ได้ง่าย → นับจำนวนที่ระบบผูกไว้แทน */
  drive: { asset_links: number; task_folders: number; task_files: number } | null;
};

/** ขนาดเป็น MB อ่านง่าย (null = ไม่กำหนด) */
export const maxBytesLabel = (n: number | null) => (n ? `${Math.round((n / 1024 / 1024) * 10) / 10} MB` : null);

/** นามสกุลที่รับ อ่านง่าย (ว่าง = ทุกชนิด) */
export const fileTypesLabel = (types: string[]) => (types.length ? types.map((x) => x.toUpperCase()).join(" · ") : null);

/**
 * แผนผังการเก็บไฟล์ (/master/storage-plan) — กล่อง "ที่เก็บ" ผูกกับกฎที่เก็บจริงแล้ว เทียบว่าแผนตรงกับที่ระบบทำจริงไหม
 *   place = ไอคอนที่เก็บในแผน (lib/storage-places key) · rule = กฎที่ผูก (null = หากฎไม่เจอแล้ว)
 *   warn เมื่อ: หากฎไม่เจอ · แผนบอกที่เก็บหนึ่งแต่กฎตั้งอีกที่ · กฎตั้งไว้แต่ช่องอัปยังส่งไปที่อื่น (ruleStatus mismatch)
 */
export type PlanRuleCheck = { tone: "ok" | "warn"; th: string; en: string };
export function planRuleCheck(
  place: string | null | undefined,
  rule: Pick<StorageRule, "rule_key" | "provider" | "label"> | null,
  wiring: Record<string, StorageProvider | "rule"> = STORAGE_WIRING,
): PlanRuleCheck {
  if (!rule) return { tone: "warn", th: "ไม่พบกฎนี้แล้ว — ผูกกฎใหม่", en: "Rule not found — link again" };
  const want = STORAGE_PROVIDERS[rule.provider];
  if (place && place !== rule.provider) {
    const planned = isStorageProvider(place) ? STORAGE_PROVIDERS[place].label : null;
    return planned
      ? { tone: "warn", th: `ไม่ตรงกฎ: แผนบอก ${planned} แต่กฎ "${rule.label}" ตั้ง ${want.label}`, en: `Mismatch: plan says ${planned}, rule says ${want.en}` }
      : { tone: "warn", th: `ไม่ตรงกฎ: กฎ "${rule.label}" เก็บที่ ${want.label} (ไม่ใช่ที่นี่)`, en: `Mismatch: the rule stores in ${want.en}` };
  }
  const st = ruleStatus(rule, wiring);
  if (st.kind === "mismatch") return { tone: "warn", th: `กฎตั้ง ${want.label} แต่ช่องอัปยังส่งไป ${STORAGE_PROVIDERS[st.actual].label}`, en: `Rule says ${want.en} but uploads still go to ${STORAGE_PROVIDERS[st.actual].en}` };
  return { tone: "ok", th: `ตรงกฎ "${rule.label}" · ${want.label}`, en: `Matches rule · ${want.en}` };
}
