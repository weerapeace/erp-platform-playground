/**
 * ข้อมูลจากตัวนำเข้า → เก็บกับแถวไฟล์ในคลัง (erp_vector_files.has_cut_line / missing_fonts / live_text_count)
 *   ใช้: ชิปกรองในคลัง "มีเส้นตัด" / "ฟอนต์ขาด" · กล่องใบสั่งขายเตือน "ข้อความยังไม่แปลงเป็นเส้น"
 *   คำนวณในเบราว์เซอร์ตอนเปิดไฟล์ (ตัวนำเข้าทำงานฝั่งเบราว์เซอร์) แล้วส่ง POST action "import-meta" — ส่งเฉพาะเมื่อค่าเปลี่ยน
 *   ⚠️ ชื่อคอลัมน์ห้ามเปลี่ยน (เซสชันคลังใช้กรอง)
 */
import type { VTreeNode } from "./import-svg";
import type { VectorImportDoc } from "./import";

export type VectorImportMeta = { has_cut_line: boolean; missing_fonts: string[]; live_text_count: number };

/** ชื่อสี spot / เลเยอร์ที่ถือว่าเป็นเส้นตัด (โรงพิมพ์/เครื่องตัดใช้กันทั่วไป) */
export const CUT_LINE_NAME_RE = /cut\s*-?\s*contour|thru\s*-?\s*cut|through\s*-?\s*cut|kiss\s*-?\s*cut|die\s*-?\s*(cut|line)|cut\s*-?\s*(line|path)|^cut(ting)?$|^ตัด$|เส้นตัด|ไดคัท|ไดคัต/i;

export const isCutLineName = (name: string) => CUT_LINE_NAME_RE.test(name.trim());

function countText(n: VTreeNode | undefined): number {
  if (!n) return 0;
  let c = n.type === "text" ? 1 : 0;
  for (const k of n.children ?? []) c += countText(k);
  return c;
}

/** missing = ชื่อฟอนต์ที่ไม่มีในคลังและยังไม่ได้เลือกแทน (editor-view: unresolved) */
export function importMetaOf(doc: Pick<VectorImportDoc, "kind" | "pages" | "spots" | "layers">, missing: Iterable<string>): VectorImportMeta {
  const has = doc.kind === "plt"
    || doc.spots.some((s) => isCutLineName(s.name))
    || doc.layers.some(isCutLineName);
  return {
    has_cut_line: has,
    missing_fonts: [...new Set([...missing].map((s) => s.trim()).filter(Boolean))].sort().slice(0, 100),
    live_text_count: doc.pages.reduce((s, p) => s + countText(p.tree), 0),
  };
}

/** ค่าเดิมในแถว (null = ยังไม่ตรวจ) เทียบกับค่าใหม่ → ต้องส่งไหม */
export function importMetaChanged(row: Partial<{ has_cut_line: boolean | null; missing_fonts: string[] | null; live_text_count: number | null }>, m: VectorImportMeta): boolean {
  if (row.has_cut_line == null || row.missing_fonts == null || row.live_text_count == null) return true;
  return row.has_cut_line !== m.has_cut_line || row.live_text_count !== m.live_text_count
    || [...row.missing_fonts].sort().join("\n") !== m.missing_fonts.join("\n");
}

/** ตรวจค่าที่รับจากเบราว์เซอร์ (API) — ไม่ถูกต้อง = null */
export function cleanImportMeta(v: unknown): VectorImportMeta | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.has_cut_line !== "boolean") return null;
  const n = Number(o.live_text_count);
  if (!Number.isFinite(n) || n < 0) return null;
  const fonts = Array.isArray(o.missing_fonts) ? o.missing_fonts : [];
  return {
    has_cut_line: o.has_cut_line,
    live_text_count: Math.min(Math.floor(n), 1_000_000),
    missing_fonts: [...new Set(fonts.filter((f): f is string => typeof f === "string").map((f) => f.trim().slice(0, 120)).filter(Boolean))].sort().slice(0, 100),
  };
}
