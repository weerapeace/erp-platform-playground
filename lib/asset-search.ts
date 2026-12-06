/**
 * asset-search — ทะเบียนกลุ่มผลค้นหาของคลังไฟล์กลาง (pure · ใช้ได้ทั้ง server/client)
 *
 * ดัชนีค้นหาตารางเดียว = asset_search_index (migration 202701070300) · ตัวค้น = lib/asset-search-server
 * แหล่งใหม่ (Supabase / ไฟล์ลูกค้า LINE / Drive ...) → เพิ่ม kind ที่นี่ 1 แถว + ตัวเติมใน SQL
 * วิธีเสียบเต็ม: docs/asset-search-index.md
 */

export type AssetSearchKindKey =
  | "product" | "artwork" | "content" | "sample" | "print" | "piece" | "upload" | "album"
  | "customer" | "supabase" | "drive";

export type AssetSearchKind = {
  key: AssetSearchKindKey;
  th: string;
  en: string;
  /** ชื่อไอคอนในทะเบียนไอคอนกลาง (components/icon) */
  icon: string;
  /** สีป้าย (tailwind) */
  tone: string;
  /** แหล่งที่ยังไม่เปิด = โชว์ป้าย "เร็ว ๆ นี้" แทนจำนวน (ไม่มีแถวในดัชนี) */
  soon?: boolean;
};

/** ลำดับ = ลำดับกลุ่มในหน้าผลค้นหา */
export const ASSET_SEARCH_KINDS: AssetSearchKind[] = [
  { key: "product",  th: "รูปสินค้า",      en: "Product images", icon: "bag", tone: "bg-sky-50 text-sky-700 border-sky-200" },
  { key: "artwork",  th: "Artwork",        en: "Artwork",        icon: "design",      tone: "bg-violet-50 text-violet-700 border-violet-200" },
  { key: "content",  th: "Contents",       en: "Contents",       icon: "campaign",      tone: "bg-pink-50 text-pink-700 border-pink-200" },
  { key: "sample",   th: "SAMPLE Images",  en: "SAMPLE Images",  icon: "image",        tone: "bg-teal-50 text-teal-700 border-teal-200" },
  { key: "print",    th: "งานพิมพ์",       en: "Print jobs",     icon: "print",        tone: "bg-orange-50 text-orange-700 border-orange-200" },
  { key: "piece",    th: "ชิ้นที่แยก",     en: "Split pieces",   icon: "puzzle",       tone: "bg-lime-50 text-lime-700 border-lime-200" },
  { key: "upload",   th: "รูปที่อัปเอง",   en: "My uploads",     icon: "upload",       tone: "bg-slate-50 text-slate-700 border-slate-200" },
  { key: "album",    th: "อัลบั้ม",        en: "Albums",         icon: "folder",       tone: "bg-amber-50 text-amber-700 border-amber-200" },
  { key: "customer", th: "ไฟล์ลูกค้า",     en: "Customer files", icon: "chat",         tone: "bg-yellow-50 text-yellow-800 border-yellow-200" },   // assets.source = customer_file (สิทธิ์ customer_files.view)
  { key: "supabase", th: "Supabase",       en: "Supabase",       icon: "cabinet",      tone: "bg-emerald-50 text-emerald-700 border-emerald-200", soon: true },
];

const KIND_BY_KEY = new Map(ASSET_SEARCH_KINDS.map((k) => [k.key, k]));
export const assetSearchKind = (key: string): AssetSearchKind =>
  KIND_BY_KEY.get(key as AssetSearchKindKey) ?? { key: key as AssetSearchKindKey, th: key, en: key, icon: "document", tone: "bg-slate-50 text-slate-700 border-slate-200" };

/** ref_type = กดแล้วเปิดอะไร */
export type AssetSearchRefType = "asset" | "album" | "content_album" | "post" | "link";

export type AssetSearchHit = {
  src: string;
  ref_id: string;
  kind: string;
  ref_type: AssetSearchRefType;
  title: string;
  subtitle: string | null;
  codes: string[];
  tags: string[];
  thumb_key: string | null;
  /** ลิงก์ในระบบ (/...) หรือภายนอก (https://...) */
  link: string;
  brand_id: string | null;
  file_type: string | null;
  size_bytes: number | null;
  created_at: string | null;
  snippet: string | null;
  score: number;
};

export type AssetSearchSort = "best" | "new" | "size";

export type AssetSearchFilters = {
  kind?: string | null;
  fileType?: string | null;
  brandId?: string | null;
  tag?: string | null;
  /** ช่วงวันที่: 7d / 30d / 365d */
  since?: "7d" | "30d" | "365d" | null;
  /** ขั้นต่ำ (MB) */
  minMb?: number | null;
  sort?: AssetSearchSort;
};

export type AssetSearchResult = {
  q: string;
  /** จำนวนต่อกลุ่ม (ทั้งหมดที่ตรง ไม่ขึ้นกับตัวกรองกลุ่ม) */
  counts: Record<string, number>;
  /** จำนวนในกลุ่มที่เลือก (หรือทั้งหมด) */
  total: number;
  hits: AssetSearchHit[];
};

/** ช่วงวันที่ → เวลาเริ่ม (ISO) */
export function sinceToIso(since: AssetSearchFilters["since"], now = Date.now()): string | null {
  const days = since === "7d" ? 7 : since === "30d" ? 30 : since === "365d" ? 365 : 0;
  return days ? new Date(now - days * 86_400_000).toISOString() : null;
}

/** เรียงกลุ่มตามทะเบียน (ที่ไม่รู้จักไว้ท้าย) */
export function orderKinds(keys: string[]): string[] {
  const idx = (k: string) => { const i = ASSET_SEARCH_KINDS.findIndex((x) => x.key === k); return i < 0 ? 999 : i; };
  return [...keys].sort((a, b) => idx(a) - idx(b));
}
