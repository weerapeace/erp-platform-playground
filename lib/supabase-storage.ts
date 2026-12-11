/**
 * คลังไฟล์กลาง › ที่มา "Supabase" — ส่วนที่ไม่แตะฐานข้อมูล (ใช้ได้ทั้ง server และหน้าเว็บ · มีเทสต์ lib/supabase-storage.test.ts)
 *   - ป้ายชื่อพื้นที่เก็บ (bucket) + โฟลเดอร์ย่อย เป็นภาษาคน
 *   - แยกชนิดไฟล์ (รูป/วิดีโอ/เอกสาร/ไฟล์ออกแบบ/อื่น ๆ) — ใช้ detectAssetType กลางของคลัง
 *   - ถังขยะในพื้นที่เดิม: ย้ายไฟล์ไป `trash/<เวลา>/<path เดิม>` (กู้คืน = ย้ายกลับ)
 *   - "รู้ไหมว่าไฟล์นี้ใช้ที่ไหน" — โฟลเดอร์ที่ระบบรู้ว่าเอกสารไหนชี้ถึง (ถึงจะบอกว่า "ไม่มีใครใช้" / ให้ย้ายลงถังได้)
 * ฝั่ง server (อ่านรายชื่อไฟล์สด + หาเอกสารที่ชี้ถึง) อยู่ lib/supabase-storage-server.ts · doc: docs/supabase-storage-source.md
 */
import { detectAssetType, type AssetType } from "@/lib/assets";

export type SbAreaInfo = { th: string; en: string; useTh: string; useEn: string; icon: string };

/** พื้นที่ที่รู้จัก — bucket ใหม่ที่ไม่อยู่ในนี้ยังโชว์ได้ (ใช้ชื่อ bucket ตรง ๆ) */
export const SB_AREAS: Record<string, SbAreaInfo> = {
  "erp-files": { th: "เอกสารงาน (ตัวอัปกลาง)", en: "Work documents (central uploader)", useTh: "บิลซัพพลายเออร์ · ใบรับของ · สลิป/บิลโอนเงินจีน · โมเดล 3D จัดร้าน · รูปหลักฐานรับคืน", useEn: "Supplier bills · receipts · China-pay slips · shop 3D models · return evidence", icon: "receipt" },
  "record-files": { th: "ไฟล์แนบสินค้า (ชุดเก่า)", en: "Product attachments (old)", useTh: "ไฟล์แนบ Parent/SKU ก่อนย้ายไป Google Drive", useEn: "Parent/SKU attachments before the move to Google Drive", icon: "paperclip" },
  invoices: { th: "ใบแจ้งหนี้ค่าบริการ", en: "Subscription invoices", useTh: "PDF ใบแจ้งหนี้ของแอปค่าบริการรายเดือน", useEn: "Invoice PDFs of the subscriptions app", icon: "file-text" },
  "print-uploads": { th: "รูปลูกค้าส่งพิมพ์ (เว็บ)", en: "Customer print uploads (web)", useTh: "ลูกค้าอัปรูปออกแบบงานพิมพ์บนหน้าร้าน", useEn: "Customers' print designs from the storefront", icon: "printer" },
  "payment-slips": { th: "สลิปลูกค้าเว็บ", en: "Web payment slips", useTh: "สลิปโอนเงินจากหน้าชำระเงินเว็บไซต์", useEn: "Transfer slips from the website checkout", icon: "wallet" },
};

export const sbAreaInfo = (bucket: string): SbAreaInfo =>
  SB_AREAS[bucket] ?? { th: bucket, en: bucket, useTh: "ยังไม่ได้ตั้งชื่อ — เขียนโน้ตไว้ได้", useEn: "Not described yet — add a note", icon: "database" };

/** ชื่อโฟลเดอร์ย่อยชั้นแรก (หมวดของตัวอัปกลาง / ตารางของไฟล์แนบ) */
export const SB_SUB_LABEL: Record<string, [string, string]> = {
  supplier_bills: ["บิลซัพพลายเออร์/ใบรับของ", "Supplier bills / receipts"],
  china_pay: ["แอปโอนเงินจีน", "China pay"],
  shop_models: ["โมเดล 3D จัดร้าน", "Shop 3D models"],
  models3d: ["คลังโมเดล 3D", "3D model library"],
  shop_textures: ["ลายพื้น/ผนังจัดร้าน", "Shop textures"],
  work_logs: ["ใบจดผลงาน", "Work log sheets"],
  return_evidence: ["หลักฐานรับของคืน", "Return evidence"],
  parent_skus_v2: ["Parent SKU", "Parent SKU"],
  skus_v2: ["SKU", "SKU"],
};

/** โฟลเดอร์ (bucket/โฟลเดอร์ชั้นแรก) ที่ระบบรู้ครบว่าเอกสารไหนชี้ถึง → บอก "ไม่มีใครใช้" ได้ + ให้ย้ายลงถังได้
 *  bucket ทั้งก้อน = ใส่ "*" · โฟลเดอร์ใหม่ที่ไม่อยู่ในนี้ = "ไม่ทราบ" (ไม่ให้ลบ กันลบไฟล์ที่ยังใช้อยู่) */
export const SB_KNOWN_REFS: Record<string, string[]> = {
  "erp-files": ["supplier_bills", "china_pay", "shop_models", "models3d", "shop_textures", "work_logs", "return_evidence"],
  "record-files": ["*"],
  invoices: ["*"],
  "payment-slips": ["*"],
};

export const TRASH_PREFIX = "trash/";
export const TRASH_KEEP_DAYS = 30;

export const isTrashPath = (path: string) => path.startsWith(TRASH_PREFIX);

/** path ในถังขยะ: trash/<ms>/<path เดิม> */
export function toTrashPath(path: string, now = Date.now()): string { return `${TRASH_PREFIX}${now}/${path}`; }

/** แกะ path ถังขยะ → path เดิม + เวลาที่ย้ายลงถัง (null = ไม่ใช่ path ถังขยะ) */
export function fromTrashPath(trashPath: string): { original: string; trashedAt: number } | null {
  const m = /^trash\/(\d{10,})\/(.+)$/.exec(trashPath);
  return m ? { original: m[2], trashedAt: Number(m[1]) } : null;
}

export const topFolder = (path: string) => { const i = path.indexOf("/"); return i > 0 ? path.slice(0, i) : ""; };

export function refsKnown(bucket: string, path: string): boolean {
  const known = SB_KNOWN_REFS[bucket];
  if (!known) return false;
  return known.includes("*") || known.includes(topFolder(path));
}

export const fileNameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);

export function sbFileKind(path: string, mime: string | null | undefined): AssetType {
  const name = fileNameOf(path).toLowerCase();
  if (/\.(glb|gltf|obj|fbx|stl|dst|pes)$/.test(name)) return "design";   // โมเดล 3D/ไฟล์ปัก = งานออกแบบ
  return detectAssetType(mime ?? null, name);
}

/** กลุ่มตามเดือน (UTC) สำหรับกราฟเติบโต — คืนเรียงเก่า→ใหม่ */
export function monthlyGrowth(files: { created_at: string | null; size: number }[]): { month: string; files: number; bytes: number }[] {
  const m = new Map<string, { files: number; bytes: number }>();
  for (const f of files) {
    if (!f.created_at) continue;
    const key = f.created_at.slice(0, 7);
    const cur = m.get(key) ?? { files: 0, bytes: 0 };
    cur.files += 1; cur.bytes += f.size;
    m.set(key, cur);
  }
  return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([month, v]) => ({ month, ...v }));
}

/** ดึง ref แบบ `sb:<bucket>/<path>` ทุกตัวในข้อความ/ก้อน JSON */
export function extractSbRefs(value: unknown): { bucket: string; path: string }[] {
  if (value == null) return [];
  const s = typeof value === "string" ? value : JSON.stringify(value);
  const out: { bucket: string; path: string }[] = [];
  const re = /sb:([a-z0-9][a-z0-9_-]*)\/([^"'\s\\,\]}]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) out.push({ bucket: m[1], path: m[2] });
  return out;
}

export type SbUsage = { label: string; href: string | null };

export type SbFile = {
  path: string;
  name: string;
  size: number;
  mime: string | null;
  created_at: string | null;
  kind: AssetType;
  sub: string;                 // โฟลเดอร์ชั้นแรก ("" = ไม่มีโฟลเดอร์)
  usages: SbUsage[] | null;    // null = ระบบไม่รู้ว่าใช้ที่ไหน (ไม่ให้ลบ)
  trashed_at?: string | null;  // เฉพาะไฟล์ในถังขยะ
  original_path?: string;      // เฉพาะไฟล์ในถังขยะ
};

export type SbArea = {
  bucket: string;
  public: boolean;
  files: number;
  bytes: number;
  last_upload: string | null;
  unused: number;
  unused_bytes: number;
  trash: number;
  subs: { sub: string; files: number; bytes: number }[];
  note: SbNote | null;
};

export type SbNote = { text: string; by: string | null; at: string };
export const SB_NOTES_KEY = "supabase_storage_notes";
export const SB_NOTE_MAX = 500;
