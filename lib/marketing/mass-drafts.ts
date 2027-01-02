/**
 * ดราฟต์ของแผน Mass — แผนที่ทำค้าง เซฟอัตโนมัติ ทำต่อกันได้ทั้งทีม (เจ้าของเลือก 2026-12-28 ข้อเสนอ 1) · docs/marketing-content-plan.md
 *   ที่เก็บ = ตาราง content_mass_drafts ผ่าน /api/marketing/content-plan/mass-drafts · โหมดทดลอง = จำลองในเครื่อง (applyDraftAction)
 *   rev = เลขกันเซฟทับกัน: เซฟด้วยเลขเก่า = 409 (มีคนอื่นแก้ไปแล้ว)
 */
import type { MassFreq, MassIssue, MassPhoto, MassPost, MassSkipMode } from "@/lib/marketing/mass-plan";
import { cleanLinks } from "@/lib/marketing/mass-pieces";
import { cleanIdeas, type MassIdeas } from "@/lib/marketing/mass-ideas";
import type { PromoRole } from "@/lib/marketing/promo-picks";

export type MassDraftData = {
  v: 1;
  step: "setup" | "draft" | "review";
  start: string; end: string;
  pieces: Record<string, MassFreq>;
  share: boolean;
  /** ประเภทที่เชื่อมเป็นโพสต์เดียวกัน */
  links: string[][];
  /** รายละเอียดของวัน: ไอเดีย คลังไอเดีย รูปอ้างอิง สินค้าของวัน */
  ideas: MassIdeas;
  skip: string[]; skipMode: MassSkipMode;
  recurOff: string[];
  pillars: string[]; campaign: string; extra: string;
  products: { id: string; code: string; name: string; label?: string | null; role?: PromoRole | null }[];
  trendSlots: number;
  /** ช่องเว้นไว้ให้สินค้าใหม่ (ทั้งช่วง) */
  newSlots: number;
  paste: string;
  sheetPhotos: (MassPhoto & { desc?: string | null })[];
  posts: MassPost[];
  rowErrors: MassIssue[];
};
export type MassDraftStatus = "open" | "done";
export type MassDraftRow = {
  id: string; name: string; brand_id: string | null; rev: number; post_count: number; ready_count: number; status: MassDraftStatus;
  created_by_name: string | null; updated_by_name: string | null; created_at: string; updated_at: string; deleted_at: string | null;
};
export type MassDraftFull = MassDraftRow & { data: MassDraftData };
export type MassDraftSave = { id?: string | null; rev?: number; name: string; brand_id: string | null; data: MassDraftData; post_count: number; ready_count: number; status?: MassDraftStatus };

export const DRAFT_MAX_BYTES = 2_000_000;
/** ข้อมูลจากฐานข้อมูล/เครื่อง → รูปที่หน้าจอใช้ได้ (ขาดช่องไหน = ค่าว่าง ไม่ล้ม) · ไม่ใช่ดราฟต์ = null */
export function readDraftData(raw: unknown): MassDraftData | null {
  const d = raw as Partial<MassDraftData> | null;
  if (!d || typeof d !== "object" || d.v !== 1 || typeof d.start !== "string" || typeof d.end !== "string") return null;
  const list = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
  return {
    v: 1, step: d.step === "review" || d.step === "draft" ? d.step : "setup", start: d.start, end: d.end,
    pieces: d.pieces && typeof d.pieces === "object" ? d.pieces : {}, share: d.share !== false, links: cleanLinks(d.links), ideas: cleanIdeas(d.ideas),
    skip: list(d.skip), skipMode: d.skipMode === "drop" ? "drop" : "move", recurOff: list(d.recurOff),
    pillars: list(d.pillars), campaign: d.campaign ?? "", extra: d.extra ?? "", products: list(d.products), trendSlots: Number(d.trendSlots ?? 1) || 0, newSlots: Number(d.newSlots ?? 0) || 0,
    paste: d.paste ?? "", sheetPhotos: list(d.sheetPhotos), posts: list<MassPost>(d.posts).filter((p) => p && typeof p.key === "string" && Array.isArray(p.captions)), rowErrors: list(d.rowErrors),
  };
}
/** ตรวจก่อนเซฟ · ผ่าน = null */
export function draftSaveError(b: Partial<MassDraftSave>, maxBytes = DRAFT_MAX_BYTES): string | null {
  if (!String(b.name ?? "").trim()) return "ใส่ชื่อดราฟต์ก่อน";
  if (!readDraftData(b.data)) return "ข้อมูลดราฟต์ไม่ถูกต้อง";
  if (JSON.stringify(b.data).length > maxBytes) return "ดราฟต์ใหญ่เกินไป — ลดจำนวนโพสต์หรือช่วงวัน";
  return null;
}
export const draftName = (s: unknown) => String(s ?? "").trim().slice(0, 120);
export const draftCount = (n: unknown) => Math.min(9999, Math.max(0, Math.round(Number(n)) || 0));
export const DRAFT_CONFLICT = "มีคนอื่นแก้ดราฟต์นี้ไปแล้ว";

export type DraftAnswer = { status: number; body: { data?: unknown; error: string | null; code?: string; updated_by_name?: string | null } };
const row = ({ data, ...r }: MassDraftFull): MassDraftRow => { void data; return r; };
export const listDrafts = (all: MassDraftFull[]): MassDraftRow[] => all.map(row).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
/** กติกาเดียวกับเซิร์ฟเวอร์ แต่ทำกับรายการในหน่วยความจำ (โหมดทดลอง · เทสต์) — แก้ all ตรง ๆ */
export function applyDraftAction(all: MassDraftFull[], b: Record<string, unknown>, o: { now: string; who: string; newId: () => string }): DraftAnswer {
  const cur = all.find((x) => x.id === b.id);
  const ok = (x: MassDraftFull): DraftAnswer => ({ status: 200, body: { data: row(x), error: null } });
  const touch = (x: MassDraftFull) => { x.updated_at = o.now; x.updated_by_name = o.who; x.rev++; return ok(x); };
  const add = (x: Omit<MassDraftFull, "id" | "rev" | "created_at" | "updated_at" | "created_by_name" | "updated_by_name" | "deleted_at">) => {
    const n: MassDraftFull = { ...x, id: o.newId(), rev: 1, created_at: o.now, updated_at: o.now, created_by_name: o.who, updated_by_name: o.who, deleted_at: null };
    all.push(n); return ok(n);
  };
  if (b.action === "save") {
    const err = draftSaveError(b as Partial<MassDraftSave>, Infinity);   // รูปโหมดทดลองฝังในข้อมูล — เพดานจริงคือที่เก็บของเบราว์เซอร์
    if (err) return { status: 400, body: { error: err } };
    const v = { name: draftName(b.name), brand_id: (b.brand_id as string) || null, data: JSON.parse(JSON.stringify(b.data)) as MassDraftData, post_count: draftCount(b.post_count), ready_count: draftCount(b.ready_count), status: b.status === "done" ? "done" as const : "open" as const };
    if (!b.id) return add(v);
    if (!cur) return { status: 404, body: { error: "ไม่พบดราฟต์นี้แล้ว" } };
    if (cur.deleted_at || Number(b.rev) !== cur.rev) return { status: 409, body: { error: cur.deleted_at ? "ดราฟต์นี้ถูกลบไปแล้ว" : DRAFT_CONFLICT, code: "conflict", updated_by_name: cur.updated_by_name } };
    Object.assign(cur, v); return touch(cur);
  }
  if (!cur) return { status: 404, body: { error: "ไม่พบดราฟต์นี้แล้ว" } };
  if (b.action === "rename") { if (!draftName(b.name)) return { status: 400, body: { error: "ใส่ชื่อดราฟต์ก่อน" } }; cur.name = draftName(b.name); return touch(cur); }
  if (b.action === "copy") return add({ name: draftName(b.name) || `${cur.name} (สำเนา)`, brand_id: cur.brand_id, data: JSON.parse(JSON.stringify(cur.data)) as MassDraftData, post_count: cur.post_count, ready_count: cur.ready_count, status: "open" });
  if (b.action === "remove") { cur.deleted_at = o.now; return touch(cur); }
  if (b.action === "restore") { cur.deleted_at = null; return touch(cur); }
  return { status: 400, body: { error: "คำสั่งไม่ถูกต้อง" } };
}
