/**
 * ชื่อประกอบจากหลายชิ้น (ของกลาง) — เช่น "Name Platform" ของ Parent SKU = ชื่อสินค้า + รหัส
 * (ไฟล์ pure ห้ามใส่ "use client" — API route / เทสต์ import ได้)
 *
 * ตั้งได้ (เจ้าของขอ 2026-10-18 "เลือกได้ว่าจะมีค่าอะไรบ้าง และสลับตำแหน่งได้"):
 *   - ใช้ชิ้นไหนบ้าง: แบรนด์ / คอลเลกชัน / ชื่อสินค้า / รหัส / หมวดสินค้า / ข้อความพิมพ์เอง
 *   - เรียงลำดับ · ตัวคั่นระหว่างชิ้น (ตัวหลัก + ตั้งรายชิ้นได้) · ครอบชิ้นด้วยวงเล็บแบบต่าง ๆ เช่น (คอลเลกชัน) [รหัส]
 *   - ไม่ใส่ซ้ำ: ถ้า "ชื่อสินค้า" มีแบรนด์/รหัส/… อยู่แล้ว → ดึงออกจากชื่อ แล้ววางตามลำดับที่ตั้ง
 *     (ข้อมูลจริง 2026-10-18: 1,088/1,502 รุ่นมีรหัสในชื่อไทยอยู่แล้ว · สูตรเดิมต่อรหัสซ้ำ "… ONX05 ONX05")
 * เก็บที่ทะเบียนฟิลด์ relation_config.name_parts ของฟิลด์ computed (ไม่ต้องเพิ่มตาราง)
 * ใช้คู่กับ lib/computed-text (name_platform_code / name_platform_code_en) · ตัวตั้งค่า = components/name-parts-editor
 */

export type NamePartKey = "brand" | "collection" | "name" | "code" | "category" | "text";
export type NameWrap = "paren" | "square" | "lenticular" | "quote";
/** wrap = ครอบชิ้นนี้ (ไม่มี = ธรรมดา) · before = ตัวคั่น "ก่อนชิ้นนี้" (ไม่มี = ใช้ตัวคั่นหลัก · ชิ้นแรกไม่ใช้) */
export type NamePart = { key: NamePartKey; text?: string; text_en?: string; wrap?: NameWrap; before?: string };
export type NamePartsConfig = { parts: NamePart[]; sep: string; dedupe: boolean };
export type NameLang = "th" | "en" | "ja";

import { tr } from "@/lib/lang";

/** ชื่อชิ้นแบบอังกฤษ (ใช้ตอนอธิบายสูตรชื่อ) */
const NAME_PART_EN: Record<string, string> = { brand: "Brand", collection: "Collection", name: "Product name", code: "Code", category: "Category", text: "Custom text" };

export const NAME_PART_DEFS: { key: NamePartKey; label: string; hint: string }[] = [
  { key: "brand", label: "แบรนด์", hint: "เช่น Louis Montini" },
  { key: "collection", label: "คอลเลกชัน", hint: "ตามที่ตั้งในช่อง Collection · ไม่มี Collection = ใช้ชื่อรุ่นสินค้าแทน" },
  { key: "name", label: "ชื่อสินค้า", hint: "ไทย = Name Th · อังกฤษ = Name En" },
  { key: "code", label: "รหัส (Code)", hint: "เช่น BSD14" },
  { key: "category", label: "หมวดสินค้า", hint: "ตามที่ตั้งในช่อง Category" },
  { key: "text", label: "ข้อความพิมพ์เอง", hint: "เช่น ของแท้ / Official" },
];

export const NAME_SEPARATORS: { value: string; label: string }[] = [
  { value: " ", label: "เว้นวรรค" },
  { value: " - ", label: "ขีด ( - )" },
  { value: " | ", label: "ขีดตั้ง ( | )" },
  { value: " / ", label: "ทับ ( / )" },
  { value: " · ", label: "จุดกลาง ( · )" },
  { value: ", ", label: "จุลภาค ( , )" },
  { value: " : ", label: "ทวิภาค ( : )" },
  { value: "", label: "ติดกัน (ไม่เว้น)" },
];

/** ครอบชิ้นด้วยวงเล็บ/เครื่องหมาย */
export const NAME_WRAPS: { value: NameWrap; label: string; open: string; close: string }[] = [
  { value: "paren", label: "( วงเล็บ )", open: "(", close: ")" },
  { value: "square", label: "[ วงเล็บเหลี่ยม ]", open: "[", close: "]" },
  { value: "lenticular", label: "【 วงเล็บหนา 】", open: "【", close: "】" },
  { value: "quote", label: "“ อัญประกาศ ”", open: "“", close: "”" },
];

/** ครอบข้อความ — ถ้าครอบด้วยแบบเดียวกันอยู่แล้วไม่ครอบซ้ำ */
export function wrapText(text: string, wrap?: NameWrap): string {
  const w = wrap ? NAME_WRAPS.find((x) => x.value === wrap) : undefined;
  if (!w || !text) return text;
  return text.startsWith(w.open) && text.endsWith(w.close) ? text : `${w.open}${text}${w.close}`;
}

/** ค่าตั้งต้น = แบบเดิม (ชื่อสินค้า + รหัส) แต่ไม่ใส่รหัสซ้ำ */
export const DEFAULT_NAME_PARTS: NamePartsConfig = { parts: [{ key: "name" }, { key: "code" }], sep: " ", dedupe: true };

const PART_KEYS = new Set<NamePartKey>(NAME_PART_DEFS.map((d) => d.key));
const MAX_TEXT = 60;
const str = (v: unknown): string => (v == null ? "" : String(v)).trim();

/** ล้างค่าที่เก็บไว้/ส่งมา → config ที่ใช้ได้เสมอ (ชิ้นละไม่เกิน 1 ครั้ง · ว่าง/เสีย = ค่าตั้งต้น) */
export function cleanNameParts(raw: unknown): NamePartsConfig {
  const r = (raw && typeof raw === "object" ? raw : {}) as { parts?: unknown; sep?: unknown; dedupe?: unknown };
  const seen = new Set<string>();
  const parts: NamePart[] = [];
  for (const p of Array.isArray(r.parts) ? r.parts : []) {
    const key = (p as { key?: unknown })?.key as NamePartKey;
    if (!PART_KEYS.has(key) || seen.has(key)) continue;
    seen.add(key);
    const wrapRaw = (p as { wrap?: unknown }).wrap;
    const beforeRaw = (p as { before?: unknown }).before;
    const fmt: Pick<NamePart, "wrap" | "before"> = {
      ...(NAME_WRAPS.some((w) => w.value === wrapRaw) ? { wrap: wrapRaw as NameWrap } : {}),
      ...(typeof beforeRaw === "string" && NAME_SEPARATORS.some((s) => s.value === beforeRaw) ? { before: beforeRaw } : {}),
    };
    if (key === "text") {
      const text = str((p as { text?: unknown }).text).slice(0, MAX_TEXT);
      const text_en = str((p as { text_en?: unknown }).text_en).slice(0, MAX_TEXT);
      if (!text && !text_en) continue;   // ข้อความว่าง = ไม่มีชิ้นนี้
      parts.push({ key, text, ...(text_en ? { text_en } : {}), ...fmt });
    } else parts.push({ key, ...fmt });
  }
  if (!parts.length) return { ...DEFAULT_NAME_PARTS, parts: [...DEFAULT_NAME_PARTS.parts] };
  const sep = typeof r.sep === "string" && NAME_SEPARATORS.some((s) => s.value === r.sep) ? r.sep : DEFAULT_NAME_PARTS.sep;
  return { parts, sep, dedupe: r.dedupe !== false };
}

/** ข้อความของแต่ละชิ้นจากข้อมูลสินค้า 1 แถว (แถวจากทะเบียนกลางมี brand_label/collection_label/category_label) */
export function namePartText(part: NamePart, row: Record<string, unknown>, lang: NameLang): string {
  switch (part.key) {
    case "brand": return str(row.brand_label) || str(row.brand_name);
    case "collection":
      // ไม่มี Collection → ใช้ "ชื่อรุ่นสินค้า" (model_name) แทนตรงตำแหน่งนี้ (เจ้าของสั่ง 2026-12-11)
      // อังกฤษ/ญี่ปุ่น: ชื่อรุ่นอังกฤษ > ชื่อรุ่นไทย
      return str(row.collection_label) || str(row.collection_name)
        || (lang === "th" ? str(row.model_name) : str(row.model_name_en) || str(row.model_name));
    case "category": return str(row.category_label) || str(row.category_name);
    case "code": return str(row.code);
    case "text": return lang === "th" ? str(part.text) : str(part.text_en) || str(part.text);   // ญี่ปุ่นใช้ข้อความอังกฤษ (ไม่มีช่องญี่ปุ่นของชิ้นนี้)
    case "name":
      // ไทย: ชื่อลงขายที่พิมพ์ไว้ (ถ้ามี) > Name Th · อังกฤษ: Name En > ฝั่งไทย (เหมือนสูตรเดิม)
      // ญี่ปุ่น: ชื่อญี่ปุ่น (คำแปลในคอลัมน์ translations → ช่องเสมือน i18n_ja_name_th) เท่านั้น ไม่มี = ว่าง
      if (lang === "ja") return str(row.i18n_ja_name_th);
      return lang === "en"
        ? str(row.name_en) || str(row.name_platform) || str(row.name_th)
        : str(row.name_platform) || str(row.name_th);
  }
}

const isWordChar = (c: string | undefined) => !!c && /[A-Za-z0-9]/.test(c);

/** ลบคำ/วลีออกจากข้อความ (ไม่สนตัวพิมพ์เล็กใหญ่) — ต้องไม่ติดตัวอักษร/ตัวเลขข้าง ๆ (กัน "IG-CHAIN" ไปกิน "IG-CHAIN01") */
export function removeToken(source: string, token: string): string {
  const t = token.trim();
  if (!t) return source;
  const lower = source.toLowerCase();
  const tl = t.toLowerCase();
  let out = "";
  let i = 0;
  for (;;) {
    const at = lower.indexOf(tl, i);
    if (at < 0) { out += source.slice(i); break; }
    const before = source[at - 1];
    const after = source[at + t.length];
    const edgeOk = !(isWordChar(before) && isWordChar(t[0])) && !(isWordChar(after) && isWordChar(t[t.length - 1]));
    out += source.slice(i, edgeOk ? at : at + t.length);
    i = at + t.length;
  }
  return out;
}

/** เก็บกวาดหลังดึงชิ้นออก: วงเล็บว่าง · ช่องว่างซ้อน · ตัวคั่นค้างหัว/ท้าย */
export function tidyName(s: string): string {
  return s
    .replace(/\(\s*\)|\[\s*\]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s\-|·,]+|[\s\-|·,]+$/g, "")
    .trim();
}

/** ประกอบชื่อตาม config (ไทย/อังกฤษ) */
export function buildNameFromParts(row: Record<string, unknown>, cfg: unknown, lang: NameLang = "th"): string {
  const c = cleanNameParts(cfg);
  const vals = c.parts.map((p) => ({ key: p.key, text: namePartText(p, row, lang), part: p }));
  if (c.dedupe) {
    const name = vals.find((v) => v.key === "name");
    if (name && name.text) {
      let n = name.text;
      // ชิ้นยาวก่อน (เช่น คอลเลกชัน "Patchwork Collection" ก่อน "Patchwork") กันตัดเหลือเศษ
      for (const v of [...vals].filter((x) => x.key !== "name" && x.text).sort((a, b) => b.text.length - a.text.length)) n = removeToken(n, v.text);
      name.text = tidyName(n);
    }
  }
  // ต่อชิ้น: ชิ้นว่างข้าม · ครอบตามที่ตั้ง · ตัวคั่นก่อนชิ้น = ของชิ้นนั้น (ถ้าตั้ง) ไม่งั้นตัวหลัก
  let out = "";
  for (const v of vals) {
    if (!v.text) continue;
    const piece = wrapText(v.text, v.part.wrap);
    out = out ? out + (v.part.before ?? c.sep) + piece : piece;
  }
  return out;
}

/** สรุปเป็นภาษาคน เช่น "ชื่อสินค้า + รหัส (Code)" */
export function describeNameParts(cfg: unknown): string {
  const c = cleanNameParts(cfg);
  const label = (p: NamePart) => wrapText(p.key === "text" ? `“${p.text || p.text_en}”` : tr(NAME_PART_DEFS.find((d) => d.key === p.key)?.label ?? p.key, NAME_PART_EN[p.key] ?? p.key), p.wrap);
  return `${c.parts.map(label).join(" + ")}${c.dedupe ? ` · ${tr("ไม่ใส่ซ้ำ (ชื่อมีแบรนด์/รหัสอยู่แล้วจะดึงมาวางตามลำดับ)", "no repeats (if the name already has the brand/code, it is moved into order)")}` : ""}`;
}
