/**
 * 🗃️ ประเภทงานของไฟล์ บนกระดาน flowchart (pure · เจ้าของเลือก 2026-12-29)
 *   ปุ่ม "ไฟล์" → เลือกว่าเป็นไฟล์งานอะไร (แบนเนอร์ · สินค้าใหม่ · โลโก้ ...) — คนละเรื่องกับนามสกุลไฟล์ (lib/file-types)
 *   ชุดเดียวใช้ร่วมทุกกระดาน · เก็บใน ui_config key = FILE_KINDS_KEY · อ่าน/บันทึกผ่าน /api/flowchart/file-kinds
 *   ยังไม่เคยตั้งค่า = ใช้ DEFAULT_FILE_KINDS
 *
 *   กล่องบนผังเก็บ data.fileKind = key + สำเนาชื่อ/ไอคอน/นามสกุลตอนวาง (ไว้ใช้ตอนโหลดชุดไม่ได้)
 *   ตอนแสดง = ค่าล่าสุดจากชุดกลางเสมอ (fileKindView) → แก้ชื่อ/ไอคอนที่เดียว กล่องบนทุกผังเปลี่ยนตาม
 *   ชื่อ: label ยังตรงกับ kindLabel (ชื่อตอนวาง) = ตามชุดกลาง · คนตั้งชื่อกล่องเอง = ใช้ชื่อที่ตั้ง
 *   ประเภทย่อย (subs) เช่น สินค้าใหม่ = รูป SKU · RAW · Description — กล่องเก็บเฉพาะตัวที่ติ๊ก (data.subs) แต่ละแถวมีที่เก็บ+จุดลากเส้นของตัวเอง
 *   ลบประเภท = hidden (ถังขยะ) กล่องเดิมยังโชว์ได้ กู้คืนได้
 */
import { cleanExtList } from "./file-types";
import { FILE_SUBS_MAX, isIconValue, type FlowFileSub, type FlowNodeData, type FlowScene, type FlowSceneNode } from "./flowchart";
import { splitIconColor } from "./icon-registry";
import { guessPlace, isPlaceKey } from "./storage-places";

export const FILE_KINDS_KEY = "flow_file_kinds";
export const FILE_KINDS_MAX = 80;
export const FILE_KIND_NAME_MAX = 60;
export const FILE_KIND_EXTS_MAX = 12;

/** ประเภทย่อย · place "" = ใช้ที่เก็บของประเภทหลัก */
export type FileSub = { key: string; name: string; name_en: string; exts: string[]; place: string; hidden?: boolean };
export type FileKind = {
  key: string;
  name: string;
  /** ว่าง = ใช้ชื่อไทย */
  name_en: string;
  /** ค่าไอคอนกลาง (i: / a: / c: · สีอยู่ท้าย #hex) */
  icon: string;
  exts: string[];
  /** ที่เก็บประจำ (lib/storage-places) · "" = ยังไม่ตั้ง */
  place: string;
  subs: FileSub[];
  /** ลบแล้ว (อยู่ถังขยะ) — ไม่โชว์ในป๊อปเลือก */
  hidden?: boolean;
};
export type FileKindSet = { rev: number; kinds: FileKind[] };

const def = (key: string, name: string, name_en: string, icon: string, exts: string[], subs: [string, string, string, string[]][]): FileKind =>
  ({ key, name, name_en, icon, exts, place: "", subs: subs.map(([k, n, e, x]) => ({ key: k, name: n, name_en: e, exts: x, place: "" })) });
/** ชุดเริ่มต้น — ที่เก็บเว้นว่างไว้ให้เจ้าของตั้งเอง */
export const DEFAULT_FILE_KINDS: FileKind[] = [
  def("banner", "แบนเนอร์", "Banner", "a:lt-image#7c3aed", ["psd", "jpg"], [
    ["work", "ไฟล์งาน", "Working file", ["psd"]], ["final", "รูปพร้อมลงเว็บ", "Ready to post", ["jpg", "png"]], ["source", "รูปที่ใช้ประกอบ", "Source images", ["jpg", "png"]]]),
  def("new_product", "สินค้าใหม่", "New product", "a:lt-package#059669", ["jpg", "psd"], [
    ["sku_image", "รูป SKU", "SKU images", ["psd", "jpg"]], ["parent_image", "รูป Parent SKU", "Parent SKU images", ["psd", "jpg"]], ["raw", "ไฟล์ RAW", "RAW files", ["cr2"]], ["pdf", "ไฟล์ PDF", "PDF files", ["pdf"]], ["description", "Description", "Description", ["docx"]]]),
  def("add_color", "สินค้าเพิ่มสี", "New colour", "a:lt-droplet#db2777", ["jpg", "psd"], [
    ["sku_image", "รูป SKU สีใหม่", "New colour images", ["psd", "jpg"]], ["parent_image", "รูปรวมสี", "All-colour image", ["psd", "jpg"]], ["raw", "ไฟล์ RAW", "RAW files", ["cr2"]]]),
  def("edit", "แก้ไข", "Revision", "a:lt-edit#d97706", ["psd"], [
    ["before", "ไฟล์ก่อนแก้", "Before", ["psd"]], ["after", "ไฟล์หลังแก้", "After", ["psd", "jpg"]]]),
  def("logo", "โลโก้", "Logo", "a:lt-award#2563eb", ["ai", "svg", "png"], [
    ["master", "ไฟล์ต้นฉบับ", "Master file", ["ai", "svg"]], ["transparent", "พื้นหลังใส", "Transparent", ["png"]], ["print", "สำหรับงานพิมพ์", "For print", ["pdf"]]]),
  def("photo", "รูปถ่ายสินค้า", "Product photos", "a:lt-camera#0891b2", ["cr2", "jpg"], [
    ["raw", "ไฟล์ RAW", "RAW files", ["cr2"]], ["retouch", "ไฟล์รีทัช", "Retouch files", ["psd"]], ["final", "รูปที่เลือกแล้ว", "Selected photos", ["jpg"]]]),
  def("video", "วิดีโอ", "Video", "a:lt-video#dc2626", ["mp4"], [
    ["footage", "ฟุตเทจ", "Footage", ["mp4", "mov"]], ["project", "ไฟล์ตัดต่อ", "Edit project", ["prproj"]], ["final", "คลิปพร้อมลง", "Final clip", ["mp4"]], ["cover", "รูปปก", "Cover image", ["jpg"]]]),
  def("print", "งานพิมพ์", "Print work", "a:lt-printer#4f46e5", ["pdf", "ai"], [
    ["work", "ไฟล์งาน", "Working file", ["ai"]], ["final", "ไฟล์ส่งโรงพิมพ์", "Print-ready file", ["pdf"]]]),
  def("document", "เอกสาร", "Document", "a:lt-file-text#475569", ["pdf", "docx"], [
    ["draft", "ไฟล์แก้ไขได้", "Editable file", ["docx", "xlsx"]], ["final", "ฉบับสมบูรณ์", "Final copy", ["pdf"]]]),
];
export const FALLBACK_KIND_ICON = "i:file-text";

export const isFileKindKey = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9_-]{1,40}$/.test(v);
export const newFileKindKey = (prefix = "k") => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const text = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, FILE_KIND_NAME_MAX) : "");

function cleanFileSubs(raw: unknown): FileSub[] {
  const out: FileSub[] = [];
  for (const x of Array.isArray(raw) ? raw : []) {
    const o = (x ?? {}) as Record<string, unknown>;
    const name = text(o.name);
    if (!isFileKindKey(o.key) || !name || out.length >= FILE_SUBS_MAX || out.some((s) => s.key === o.key)) continue;
    out.push({ key: o.key, name, name_en: text(o.name_en), exts: cleanExtList(o.exts, FILE_KIND_EXTS_MAX), place: isPlaceKey(o.place) ? o.place : "", ...(o.hidden === true ? { hidden: true } : {}) });
  }
  return out;
}
/** ค่าดิบ → รายการที่ใช้ได้ (ตัดตัวซ้ำ / ไม่มีชื่อ / เกินจำนวน) */
export function cleanFileKinds(raw: unknown, defaults: FileKind[] = DEFAULT_FILE_KINDS): FileKind[] {
  const out: FileKind[] = [];
  const seen = new Set<string>();
  for (const x of Array.isArray(raw) ? raw : []) {
    const o = (x ?? {}) as Record<string, unknown>;
    const name = text(o.name);
    if (!isFileKindKey(o.key) || seen.has(o.key) || !name || out.length >= FILE_KINDS_MAX) continue;
    seen.add(o.key);
    out.push({
      key: o.key, name, name_en: text(o.name_en),
      icon: isIconValue(o.icon) ? o.icon : FALLBACK_KIND_ICON,
      exts: cleanExtList(o.exts, FILE_KIND_EXTS_MAX),
      place: isPlaceKey(o.place) ? o.place : "",
      subs: cleanFileSubs(o.subs ?? defaults.find((k) => k.key === o.key)?.subs),   // ไม่เคยตั้งประเภทย่อย = ชุดเริ่มต้น · [] = ตั้งใจให้ไม่มี
      ...(o.hidden === true ? { hidden: true } : {}),
    });
  }
  return out;
}

/** ค่าใน ui_config → ชุดประเภท (ไม่เคยตั้ง / ข้อมูลเสียจนไม่เหลือ = ชุดเริ่มต้น) */
export function readFileKindSet(value: unknown, defaults: FileKind[] = DEFAULT_FILE_KINDS): FileKindSet {
  const o = (value ?? {}) as Record<string, unknown>;
  const kinds = cleanFileKinds(o.kinds, defaults);
  const rev = typeof o.rev === "number" && Number.isInteger(o.rev) && o.rev > 0 ? o.rev : 0;
  return kinds.length ? { rev, kinds } : { rev, kinds: structuredClone(defaults) };
}

/** ปัญหาก่อนบันทึก: ไม่มีชื่อ / ชื่อซ้ำ (เฉพาะตัวที่ยังใช้อยู่) → key ที่ผิด · ประเภทย่อย = "ประเภท/ย่อย" (ห้ามซ้ำในประเภทเดียวกัน) */
export function fileKindProblems(kinds: FileKind[]): Record<string, "empty" | "duplicate"> {
  const out: Record<string, "empty" | "duplicate"> = {};
  const check = (list: { key: string; name: string; hidden?: boolean }[], prefix: string) => {
    const seen = new Set<string>();
    for (const k of list) {
      if (k.hidden) continue;
      const n = k.name.replace(/\s+/g, " ").trim().toLowerCase();
      if (!n) out[prefix + k.key] = "empty";
      else if (seen.has(n)) out[prefix + k.key] = "duplicate";
      seen.add(n);
    }
  };
  check(kinds, "");
  for (const k of kinds) if (!k.hidden) check(k.subs, `${k.key}/`);
  return out;
}

type T = (th: string, en: string) => string;
export const fileKindName = (k: Pick<FileKind, "name" | "name_en">, t: T) => t(k.name, k.name_en || k.name);

/** ข้อมูลกล่องตอนเลือกประเภท — ownLabel = ชื่อที่คนตั้งเอง ("" = ใช้ชื่อประเภท) */
export function fileKindData(k: FileKind, ownLabel = "", showExts = false, subKeys: string[] = []): Pick<FlowNodeData, "label" | "fileKind" | "kindLabel" | "icon" | "exts" | "showExts" | "subs"> {
  const subs = k.subs.filter((s) => subKeys.includes(s.key)).map((s) => { const place = s.place || k.place; return { key: s.key, name: s.name, ...(s.exts.length ? { exts: [...s.exts] } : {}), ...(place ? { place } : {}) }; });
  return { fileKind: k.key, kindLabel: k.name, label: ownLabel.trim() || k.name, icon: k.icon, ...(k.exts.length ? { exts: [...k.exts] } : {}), ...(showExts ? { showExts: true as const } : {}), ...(subs.length ? { subs } : {}) };
}
/** ชื่อกล่องยังตามชุดกลางอยู่ไหม */
export const followsKindName = (d: Pick<FlowNodeData, "label" | "kindLabel">) => !!d.kindLabel && d.label === d.kindLabel;

/** ชื่อที่คนตั้งเอง ("" = ไม่ได้ตั้ง) */
export const fileKindOwnName = (d: Pick<FlowNodeData, "label" | "kindLabel">) => (d.kindLabel && !followsKindName(d) ? d.label.replace(/\s+/g, " ").trim() : "");

/** แถวประเภทย่อยที่กล่องควรแสดงตอนนี้ — ชื่อ/นามสกุล/ที่เก็บ/ลำดับจากชุดกลาง · หาไม่เจอ = สำเนาในกล่อง (ต่อท้าย) */
export function fileSubRows(d: FlowNodeData, kinds: FileKind[] | null, t: T): (FlowFileSub & { exts: string[] })[] {
  const k = kinds?.find((x) => x.key === d.fileKind), saved = d.subs ?? [];
  const pos = (key: string) => { const i = k ? k.subs.findIndex((s) => s.key === key) : -1; return i < 0 ? FILE_SUBS_MAX : i; };
  return [...saved].sort((a, b) => pos(a.key) - pos(b.key)).map((s) => {
    const c = k?.subs.find((x) => x.key === s.key), place = c && k ? c.place || k.place : s.place;
    return { key: s.key, name: c ? t(c.name, c.name_en || c.name) : s.name, exts: c ? c.exts : s.exts ?? [], ...(place ? { place } : {}) };
  });
}

/** สิ่งที่กล่องไฟล์ควรแสดงตอนนี้ — label = ชื่อประเภท แล้วต่อบรรทัดล่างด้วยชื่อที่ตั้งเอง (null = ไม่ใช่กล่องแบบประเภทงาน) */
export function fileKindView(d: FlowNodeData, kinds: FileKind[] | null, t: T): { label: string; icon: string; exts: string[]; subs?: (FlowFileSub & { exts: string[] })[] } | null {
  if (!d.fileKind) return null;
  const k = kinds?.find((x) => x.key === d.fileKind);
  const own = fileKindOwnName(d), under = own ? `\n${own}` : "";
  const subs = d.subs?.length ? { subs: fileSubRows(d, kinds, t).map((r) => (d.showExts ? r : { ...r, exts: [] })) } : {};
  if (!k) return { label: (d.kindLabel || d.label) + under, icon: d.icon ?? FALLBACK_KIND_ICON, exts: d.showExts ? d.exts ?? [] : [], ...subs };
  return { label: fileKindName(k, t) + under, icon: k.icon, exts: d.showExts ? k.exts : [], ...subs };
}

/** หาประเภทย่อยบนกระดาน (ชื่อไทย/อังกฤษ/นามสกุล) → ชื่อ + กล่องที่มี · ชื่อเดียวกันต่างประเภท = รวมเป็นก้อนเดียว */
export function searchFileSubs(nodes: Pick<FlowSceneNode, "id" | "data">[], kinds: FileKind[] | null, q: string, t: T): { name: string; ids: string[] }[] {
  const s = q.trim().toLowerCase();
  if (!s) return [];
  const out = new Map<string, { name: string; ids: string[] }>();
  for (const n of nodes) {
    if (!n.data.fileKind || !n.data.subs?.length) continue;
    const th = fileSubRows(n.data, kinds, (a) => a), en = fileSubRows(n.data, kinds, (_, b) => b), shown = fileSubRows(n.data, kinds, t);
    shown.forEach((r, i) => {
      if (![th[i].name.toLowerCase(), en[i].name.toLowerCase()].some((x) => x.includes(s)) && !r.exts.includes(s)) return;
      const hit = out.get(r.name) ?? { name: r.name, ids: [] };
      if (!hit.ids.includes(n.id)) hit.ids.push(n.id);
      out.set(r.name, hit);
    });
  }
  return [...out.values()];
}

/** ใส่ค่าล่าสุดลงทั้งกระดาน — ใช้ตอนบันทึกเป็นรูป / พิมพ์ (ไม่บันทึกกลับ) */
export function applyFileKinds(s: FlowScene, kinds: FileKind[] | null, t: T): FlowScene {
  if (!s.nodes.some((n) => n.data.fileKind)) return s;
  return { ...s, nodes: s.nodes.map((n) => { const v = fileKindView(n.data, kinds, t); return v ? { ...n, data: { ...n.data, ...v, rich: undefined } } : n; }) };
}

/** ชุด Lottie ใช้ชื่อไม่ตรงกับไอคอนเส้นบางตัว — รูปนิ่ง (บันทึกรูป/พิมพ์) เล่นแอนิเมชันไม่ได้ ต้องหาเส้นแทน */
const LT_LINE: Record<string, string> = { image: "photo", video: "movie", film: "movie", "video-v2": "movie", "edit-2": "pencil", "edit-3": "pencil", "pen-tool": "pencil", "file-plus": "file-text", zap: "bolt", layout: "palette", type: "typography", "check-circle": "circle-check" };
/** ไอคอนขยับ → ไอคอนเส้นนิ่งที่ใกล้เคียง (สีเดิม) · has = มีไอคอนเส้นชื่อนี้ไหม */
export function stillIconValue(icon: string | undefined, has: (key: string) => boolean): string {
  const { value, color } = splitIconColor(icon ?? "");
  const raw = value.replace(/^[ia]:/, "").split("~")[0];
  const base = raw.replace(/^lt-/, "");
  const key = !/^[ia]:/.test(value) ? "file-text" : raw.startsWith("lt-") ? [LT_LINE[base], base].find((k) => k && has(k)) ?? "file-text" : has(raw) ? raw : "file-text";
  return `i:${key}${color ?? ""}`;
}

/** กล่องที่เก็บบนผังที่ตรงกับที่เก็บประจำ — เลือกตัวที่ใกล้จุดวางที่สุด (กล่องทรงกระบอกที่พิมพ์ชื่อเอง ดูจากชื่อ) */
export function findPlaceNode(nodes: Pick<FlowSceneNode, "id" | "type" | "position" | "width" | "height" | "data">[], place: string, at: { x: number; y: number }): string | null {
  let best: { id: string; d: number } | null = null;
  for (const n of nodes) {
    if (n.type !== "storage" || (n.data.place || guessPlace(n.data.label)) !== place) continue;
    const d = Math.hypot(n.position.x + n.width / 2 - at.x, n.position.y + n.height / 2 - at.y);
    if (!best || d < best.d) best = { id: n.id, d };
  }
  return best?.id ?? null;
}

/** ด้านที่เส้นควรออก/เข้า ตามตำแหน่งจริงของสองกล่อง (l/r/t/b) */
export function sidesBetween(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): { from: "l" | "r" | "t" | "b"; to: "l" | "r" | "t" | "b" } {
  const dx = b.x + b.w / 2 - (a.x + a.w / 2), dy = b.y + b.h / 2 - (a.y + a.h / 2);
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? { from: "r", to: "l" } : { from: "l", to: "r" };
  return dy >= 0 ? { from: "b", to: "t" } : { from: "t", to: "b" };
}
