/**
 * 🗂 ทะเบียนกลาง "อัลบั้มอัตโนมัติ" ของคลังไฟล์กลาง (/master/assets) — ที่เดียวที่ตั้งชื่อ/ไอคอน/การรวมโฟลเดอร์
 *
 *   • ที่มาตอนอัป = ส่วนแรกของ assets.r2_key (ชื่อโฟลเดอร์ที่ /api/admin/upload ใช้) → FOLDER_GROUPS
 *   • หน้าที่ใช้   = asset_usages.module → USAGE_GROUPS
 *   • LIBRARY_FOLDER_LABEL = แท็กที่ติดตอนลงคลัง (ค่าเดิม ห้ามเปลี่ยนข้อความ ไม่งั้นได้แท็กใหม่ซ้ำ) — อยู่ไฟล์นี้ไฟล์เดียว
 *
 * โฟลเดอร์ใหม่ที่ยังไม่อยู่ในทะเบียน → กลุ่ม "อื่น ๆ" + แอดมินเห็นแถบเตือนให้ตั้งชื่อ
 * เทสต์ lib/__tests__/asset-auto-groups.test.ts ตรวจว่าทุก folder ที่โค้ดส่งให้ตัวอัปมีชื่อในทะเบียน
 * นับจำนวนที่ฐานข้อมูล: erp_asset_auto_groups / erp_asset_auto_subgroups / erp_asset_auto_list (ผ่าน /api/assets/auto-groups, /api/assets)
 */

/** แท็กตามที่มา (ค่าเดิมจาก app/api/assets/shared.ts — ย้ายมาไว้ทะเบียนเดียว) */
export const LIBRARY_FOLDER_LABEL: Record<string, string> = {
  "parent-skus": "สินค้า (Parent)", "skus": "สินค้า (SKU)",
  "app-icons": "ไอคอนแอป", "erp-icons": "ไอคอนระบบ", "anim-icons": "ไอคอนขยับ", "section-icons": "ไอคอนหมวด", "overview-theme": "ธีมภาพรวม",
  "design-sheets": "งานออกแบบ", "uploads": "อัปทั่วไป", "promo-ai": "AI สร้าง (สตูดิโอวิดีโอ)", "tv-urgent": "ประกาศด่วนทีวี",
  "storefront-hero": "รูปเปิดหน้าสินค้า (เว็บ)", "storefront-products": "รูปสินค้า (เว็บ)",
  "storefront-videos": "วิดีโอเว็บ", "storefront-images": "รูปเว็บ", "storefront-drops": "ปกชุดมาใหม่ (เว็บ)",
  "color-swatches": "จุดสี (ทะเบียนสี)",
  "belt-parts": "ชิ้นส่วนเข็มขัด (Belt Builder)",
  "pattern-icons": "ไอคอนตั๋วงาน Pattern",
  "pattern-reverse": "รูปกระเป๋าจริง (แกะแพทเทิร์น)",
  "configurator-parts": "ชิ้นส่วนตัวประกอบสินค้า",
  "product-originals": "รูปสินค้าตัวเต็ม (ไม่ลดขนาด)",
  "app-logos": "โลโก้แอป/บริการ",
  "gift-cards": "รูปการ์ด",
  "characters-3d": "ตัวละคร 3D",
};

export type AutoGroupDef = {
  key: string;
  th: string;
  en: string;
  /** ค่าไอคอนระบบกลาง <Icon value> แบบ i:ชื่อ#สี */
  icon: string;
};
export type FolderGroupDef = AutoGroupDef & { folders: string[] };
export type UsageGroupDef = AutoGroupDef & { modules: string[]; modulePrefixes?: string[]; subTh?: string; subEn?: string };

/** กลุ่ม "ที่มาตอนอัป" — รวมโฟลเดอร์ที่ทำงานเดียวกัน (เช่น canvassketch + canvas-sketch) */
export const FOLDER_GROUPS: FolderGroupDef[] = [
  { key: "web-products", th: "รูปสินค้าบนเว็บ", en: "Web product images", icon: "i:world#0284c7", folders: ["storefront-products"] },
  { key: "sku", th: "รูป SKU", en: "SKU images", icon: "i:tag#4f46e5", folders: ["skus", "skus-v2", "sku", "product_skus"] },
  { key: "parent", th: "รูปสินค้าหลัก (Parent)", en: "Parent product images", icon: "i:package#7c3aed",
    folders: ["parent_skus", "parent-skus", "parent-skuspng", "products", "product-originals", "parent_materials", "erp_playground_product"] },
  { key: "library", th: "อัปเข้าคลังโดยตรง", en: "Uploaded to library", icon: "i:cloud-upload#64748b", folders: ["library", "library-full", "uploads", "gallery"] },
  { key: "creative", th: "งาน Creative", en: "Creative work", icon: "i:sparkles#db2777",
    folders: ["creative-tasks", "creative-content", "content-albums", "content-calendar", "content-refs", "content-brief", "studio-review", "task-canvas", "photo-shots", "photo-shot-refs", "team-plan", "characters-3d"] },
  { key: "ai-made", th: "AI สร้าง", en: "AI-made", icon: "i:sparkles#7c3aed", folders: ["promo-ai"] },
  { key: "promo", th: "ปกโปรโมชัน", en: "Promo covers", icon: "i:speakerphone#ea580c", folders: ["promo-covers", "banner"] },
  { key: "canvas", th: "กระดานวาด", en: "Sketch boards", icon: "i:pencil#0d9488", folders: ["canvassketch", "canvas-sketch", "canvas-line", "flowchart-page-previews"] },
  { key: "web-decor", th: "รูปตกแต่งเว็บ", en: "Website decor", icon: "i:layout-dashboard#0ea5e9",
    folders: ["storefront-brand", "storefront-hero", "storefront-videos", "storefront-images", "storefront-drops", "storefront", "website-pages", "gift-cards"] },
  { key: "design", th: "งานออกแบบ", en: "Design work", icon: "i:brush#9333ea",
    folders: ["design_sheet", "design-sheets", "design-library", "design-inbox", "fabric-lay", "print-blocks", "vector-exports", "pattern-icons", "pattern-reverse", "belt-parts", "configurator-parts", "box-studio", "box-studio-art"] },
  { key: "theme", th: "ธีมและพื้นหลัง", en: "Themes & backgrounds", icon: "i:palette#a855f7",
    folders: ["overview-theme", "themes", "brand-theme", "subcard-bg", "stat-card-bg", "launcher-bg", "login-bg", "tv-themes"] },
  { key: "icons", th: "ไอคอนและโลโก้", en: "Icons & logos", icon: "i:apps#0891b2",
    folders: ["app-icons", "app-icon", "app-headers", "platform-icons", "menu-icons", "misc-app-icons", "app-logos", "erp-icons", "anim-icons", "section-icons", "company-logos", "partner-logos", "brands"] },
  { key: "product-aids", th: "สีและตัวช่วยหน้าสินค้า", en: "Swatches & product aids", icon: "i:color-swatch#f59e0b",
    folders: ["color-swatches", "swatches", "fit-items", "image-slots"] },
  { key: "documents", th: "เอกสารและบิล", en: "Documents & bills", icon: "i:receipt#16a34a",
    folders: ["goods-receipts", "china-bills", "seller-bills", "delivery-bills", "ctw-bills", "china-transfers", "loan-schedules", "loan-payments", "debt-restructures", "doc-stamps", "material-requests"] },
  { key: "ops", th: "งานคลังและหลังการขาย", en: "Warehouse & after-sales", icon: "i:truck#b45309",
    folders: ["packing-defects", "after-sales", "issue-reports", "stock-count"] },
  { key: "people", th: "รูปคนและพนักงาน", en: "People & staff", icon: "i:users#475569", folders: ["avatars", "employees", "partners", "pets"] },
  { key: "general", th: "ทั่วไป", en: "General", icon: "i:folder#94a3b8", folders: ["learn", "help-guides", "tv-urgent", "cats", "announcements", "misc-stuff"] },
];

/** กลุ่ม "หน้าที่ใช้" — จาก asset_usages.module */
export const USAGE_GROUPS: UsageGroupDef[] = [
  { key: "store_listing", th: "ลงขายในร้าน", en: "Shop listings", icon: "i:building-store#0284c7", modules: ["store_listing"], subTh: "ร้าน", subEn: "Shop" },
  { key: "description", th: "รายละเอียดสินค้า", en: "Product descriptions", icon: "i:file-text#7c3aed", modules: ["parent_sku_description"] },
  { key: "product", th: "รูปสินค้า (SKU/Parent)", en: "Product images (SKU/Parent)", icon: "i:package#4f46e5", modules: ["product_sku", "parent_sku", "parent_material", "erp_playground_product"], subTh: "สินค้า", subEn: "Product" },
  { key: "design", th: "งานออกแบบ", en: "Design work", icon: "i:brush#9333ea", modules: ["design_sheet", "design_line_inbox"], modulePrefixes: ["canvas:design"], subTh: "งาน", subEn: "Job" },
  { key: "creative", th: "งาน Creative", en: "Creative work", icon: "i:sparkles#db2777", modules: ["creative_content"], modulePrefixes: ["canvas:creative"], subTh: "งาน", subEn: "Job" },
  { key: "website", th: "หน้าแรกเว็บ", en: "Website home", icon: "i:home#0ea5e9", modules: ["website_home"] },
  { key: "menu", th: "ไอคอนเมนู", en: "Menu icons", icon: "i:apps#0891b2", modules: ["app_group"] },
];

export const OTHER_GROUP: AutoGroupDef = { key: "other", th: "อื่น ๆ", en: "Other", icon: "i:question-mark#94a3b8" };
export const UNUSED_GROUP: AutoGroupDef = { key: "unused", th: "ยังไม่ถูกใช้", en: "Not used yet", icon: "i:archive#94a3b8" };

const folderIndex = new Map<string, FolderGroupDef>();
for (const g of FOLDER_GROUPS) for (const f of g.folders) folderIndex.set(f, g);

/** โฟลเดอร์นี้อยู่กลุ่มไหน (null = ยังไม่มีในทะเบียน → "อื่น ๆ") */
export function folderGroupOf(folder: string): FolderGroupDef | null {
  return folderIndex.get(folder) ?? null;
}
/** โมดูลการใช้งานนี้อยู่กลุ่มไหน */
export function usageGroupOf(module: string): UsageGroupDef | null {
  return USAGE_GROUPS.find((g) => g.modules.includes(module) || (g.modulePrefixes ?? []).some((p) => module.startsWith(p))) ?? null;
}
/** โฟลเดอร์ทั้งหมดที่มีชื่อในทะเบียน (ใช้ในเทสต์) */
export function knownFolders(): Set<string> {
  return new Set([...folderIndex.keys(), ...Object.keys(LIBRARY_FOLDER_LABEL)]);
}

// ── รวมค่าดิบจากฐานข้อมูลเป็นกลุ่ม ──
export type RawAutoCount = { kind: "folder" | "usage" | "unused"; key: string; n: number };
export type AutoKind = "folder" | "usage" | "unused";
/** กลุ่มที่โชว์ในแถบซ้าย · id = "folder:sku" / "usage:store_listing" / "unused" */
export type AutoGroup = AutoGroupDef & {
  id: string;
  kind: AutoKind;
  n: number;
  /** ค่าดิบที่ส่งให้ตัวกรอง (โฟลเดอร์จริง / โมดูลจริง) */
  folders?: string[];
  modules?: string[];
  subTh?: string;
  subEn?: string;
};

export function buildAutoGroups(raw: RawAutoCount[]): { folder: AutoGroup[]; usage: AutoGroup[]; unknownFolders: { folder: string; n: number }[] } {
  const folderMap = new Map<string, AutoGroup>();
  const unknownFolders: { folder: string; n: number }[] = [];
  const usageMap = new Map<string, AutoGroup>();
  let unused = 0;
  for (const r of raw) {
    const n = Number(r.n) || 0;
    if (!n) continue;
    if (r.kind === "unused") { unused += n; continue; }
    if (r.kind === "folder") {
      const def = folderGroupOf(r.key);
      if (!def) unknownFolders.push({ folder: r.key, n });
      const base = def ?? OTHER_GROUP;
      const id = `folder:${base.key}`;
      const g = folderMap.get(id) ?? { ...base, id, kind: "folder" as const, n: 0, folders: [] };
      g.n += n; g.folders!.push(r.key);
      folderMap.set(id, g);
      continue;
    }
    const def = usageGroupOf(r.key);
    const base: AutoGroupDef & { subTh?: string; subEn?: string } = def ?? OTHER_GROUP;
    const id = `usage:${base.key}`;
    // ไฟล์เดียวใช้หลายโมดูลในกลุ่มเดียวกัน = นับซ้ำได้เล็กน้อย (โชว์เป็นตัวเลขประมาณ)
    const g = usageMap.get(id) ?? { ...base, id, kind: "usage" as const, n: 0, modules: [] };
    g.n += n; g.modules!.push(r.key);
    usageMap.set(id, g);
  }
  const byN = (a: AutoGroup, b: AutoGroup) => (a.key === "other" ? 1 : b.key === "other" ? -1 : b.n - a.n);
  const usage = [...usageMap.values()].sort(byN);
  if (unused) usage.push({ ...UNUSED_GROUP, id: "unused", kind: "unused", n: unused });
  return { folder: [...folderMap.values()].sort(byN), usage, unknownFolders: unknownFolders.sort((a, b) => b.n - a.n) };
}

// ── ค่าตั้งต่อคน (ซ่อน/ปักหมุด/เรียง/พับ) — เก็บผ่าน useUserPref key ASSET_GROUP_PREF_KEY ──
export const ASSET_GROUP_PREF_KEY = "assets_auto_groups";
export type AssetGroupPref = {
  hidden: string[];
  pinned: string[];
  order: string[];
  collapsed: { folder?: boolean; usage?: boolean; mine?: boolean };
};
export const DEFAULT_GROUP_PREF: AssetGroupPref = { hidden: [], pinned: [], order: [], collapsed: {} };
export function parseGroupPref(v: unknown): AssetGroupPref | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const arr = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string").slice(0, 200) : []);
  const c = (o.collapsed && typeof o.collapsed === "object" ? o.collapsed : {}) as Record<string, unknown>;
  return { hidden: arr(o.hidden), pinned: arr(o.pinned), order: arr(o.order), collapsed: { folder: !!c.folder, usage: !!c.usage, mine: !!c.mine } };
}
/** เรียงตามค่าตั้ง: ปักหมุดก่อน → ลำดับที่ผู้ใช้จัด → ลำดับเดิม (จำนวนมากก่อน) · ซ่อน = ตัดออก (เว้น showHidden) */
export function arrangeGroups(groups: AutoGroup[], pref: AssetGroupPref, showHidden = false): AutoGroup[] {
  const pos = (id: string) => { const i = pref.order.indexOf(id); return i < 0 ? Number.MAX_SAFE_INTEGER : i; };
  const base = groups.map((g, i) => ({ g, i }));
  base.sort((a, b) => {
    const pa = pref.pinned.includes(a.g.id) ? 0 : 1, pb = pref.pinned.includes(b.g.id) ? 0 : 1;
    if (pa !== pb) return pa - pb;
    const oa = pos(a.g.id), ob = pos(b.g.id);
    if (oa !== ob) return oa - ob;
    return a.i - b.i;
  });
  return base.map((x) => x.g).filter((g) => showHidden || !pref.hidden.includes(g.id));
}
