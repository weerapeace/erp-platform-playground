/**
 * ฝั่งเซิร์ฟเวอร์ของตัวละคร 3D ในบัญชี (ตาราง avatar3d_items + user_profiles.avatar_3d) — ใช้ใน /api/avatar-3d เท่านั้น
 *   ทุกคำสั่งกรอง user_id = คนที่ล็อกอินเสมอ (ตารางปิดไม่ให้เบราว์เซอร์อ่านตรง)
 *   แก้พร้อมกันสองเครื่อง: บันทึกได้เฉพาะเมื่อรุ่น (rev) ตรงกับที่เห็นล่าสุด ไม่ตรง = 409 พร้อมค่าปัจจุบัน
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { auditDiff, writeAuditMany, type AuditEntry } from "@/lib/audit";
import { r2HeadSize, r2MoveToTrash } from "@/lib/r2";
import {
  A3D_CHUNK, A3D_DATA_MAX, A3D_ID, A3D_LOOK_ID, A3D_MAX, A3D_PIECE_MAX, A3D_TOTAL_MAX, A3D_TRASH_DAYS, isA3dKind,
  type A3dFile, type A3dPut, type A3dRow,
} from "@/lib/avatar3d";

import { REAL3D_PERM } from "@/lib/avatar3d-real";

export type Who = { id: string; name: string | null };
type DbErr = { code?: string; message?: string } | null | undefined;
/** ยังไม่ได้เพิ่มตาราง/ช่องในฐานข้อมูล → หน้า 3D ใช้แบบเก็บในเครื่องต่อไป */
export const isMissingDb = (e: DbErr): boolean => !!e && (["42P01", "42703", "PGRST204", "PGRST205"].includes(e.code ?? "") || /avatar3d_items|avatar_3d/.test(e.message ?? "") && /does not exist|not find/.test(e.message ?? ""));

const COLS = "id,kind,name,data,rev,bytes,file_up,file_parts,deleted_at,updated_at";
type Db = { id: string; kind: string; name: string | null; data: unknown; rev: number; bytes: number | null; file_up: string | null; file_parts: number | null; deleted_at: string | null; updated_at: string };
const DAY = 86_400_000;

export const chunkKey = (userId: string, up: string, n: number) => `avatar3d/${userId}/${up}/${n}.bin`;
export const isUp = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9]{12,40}$/.test(v);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const PIC = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

export function rowOut(r: Db): A3dRow {
  const d = obj(r.data);
  return {
    id: r.id, kind: isA3dKind(r.kind) ? r.kind : "slot", name: r.name, rev: r.rev, bytes: r.bytes ?? 0,
    file: r.file_up && r.file_parts ? { up: r.file_up, parts: r.file_parts } : null,
    deleted: !!r.deleted_at, deleted_at: r.deleted_at, updated_at: r.updated_at,
    // ของในถังขยะส่งแค่รูปเล็กกับชื่อ (ไว้ให้เลือกเอาคืน)
    data: r.deleted_at ? { ...(d.img ? { img: d.img } : {}), ...(d.th ? { th: d.th } : {}) } : d,
  };
}

/** ตรวจค่าที่ส่งมา: เป็นข้อมูลธรรมดาล้วน · รูปต้องเป็นรูปฝังจริง · ไม่ใหญ่เกิน — คืนข้อความถ้าไม่ผ่าน */
export function cleanItemData(kind: A3dRow["kind"], raw: unknown): Record<string, unknown> | string {
  const src = obj(raw);
  let text: string;
  try { text = JSON.stringify(src).replace(/\\u0000/g, ""); } catch { return "ข้อมูลตัวละครไม่ถูกต้อง"; }
  if (text.length > A3D_DATA_MAX) return "ชิ้นนี้ใหญ่เกินไป";
  const d = JSON.parse(text) as Record<string, unknown>;
  for (const k of ["img", "th"]) if (k in d && !(typeof d[k] === "string" && (d[k] === "" || PIC.test(d[k] as string)))) delete d[k];
  if (kind === "logo" && !d.img) return "โลโก้ไม่มีรูป";
  if (!Object.keys(d).length) return "ข้อมูลตัวละครว่างเปล่า";
  return d;
}

const cut = (v: unknown, n = 60) => (typeof v === "string" ? v.replace(/\u0000/g, "").trim().slice(0, n) || null : null);

/** ใช้พื้นที่ไปเท่าไร (ไม่นับของในถังขยะ) */
export async function usedBytes(admin: SupabaseClient, userId: string): Promise<number> {
  const { data } = await admin.from("avatar3d_items").select("bytes").eq("user_id", userId).is("deleted_at", null).gt("bytes", 0);
  return ((data ?? []) as { bytes: number }[]).reduce((s, r) => s + (r.bytes || 0), 0);
}

async function trashFile(userId: string, up: string | null, parts: number | null) {
  if (!up || !parts) return;
  for (let i = 0; i < parts; i++) await r2MoveToTrash(chunkKey(userId, up, i)).catch(() => null);
}

/** เปิดโหมด "3D สมจริง" ให้คนนี้ไหม: ดูแถว grant รายคนตรง ๆ (ไม่ผ่าน erp_can เพราะแอดมินทุกคนจะเห็นหมด) · อ่านไม่ได้ = ไม่เปิด */
export async function canReal3d(admin: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await admin.from("erp_user_permissions").select("mode").eq("user_id", userId).eq("permission_key", REAL3D_PERM).maybeSingle();
  return !error && (data as { mode?: string } | null)?.mode === "grant";
}

/** real = ของโหมด "3D สมจริง" ล้วน ๆ · ไม่ใส่ = ของตุ๊กตา 3D เดิม (ไม่ปนกัน) */
export async function listItems(admin: SupabaseClient, userId: string, real = false): Promise<{ off: true } | { off?: false; items: A3dRow[]; used: number } | { error: string }> {
  const { data, error } = await admin.from("avatar3d_items").select(COLS).eq("user_id", userId).order("created_at");
  if (error) return isMissingDb(error) ? { off: true } : { error: "โหลดตัวละครจากบัญชีไม่สำเร็จ" };
  const rows = ((data ?? []) as Db[]).filter((r) => isA3dKind(r.kind) && (r.kind === "real") === real), old = Date.now() - A3D_TRASH_DAYS * DAY;
  // ถังขยะเกิน 30 วัน → ลบจริง (ทีละน้อย ไม่ให้หน้ารอนาน)
  const dead = rows.filter((r) => r.deleted_at && Date.parse(r.deleted_at) < old).slice(0, 10);
  for (const r of dead) {
    const { error: de } = await admin.from("avatar3d_items").delete().eq("user_id", userId).eq("id", r.id).not("deleted_at", "is", null);
    if (!de) await trashFile(userId, r.file_up, r.file_parts);
  }
  const items = rows.filter((r) => !dead.includes(r)).map(rowOut);
  return { items, used: items.reduce((s, r) => s + (r.deleted ? 0 : r.bytes), 0) };
}

export type PutResult = { id: string; rev: number } | { id: string; conflict: A3dRow } | { id: string; error: string; code: "bad" | "full" | "big" | "quota" | "file" | "db" | "off" };

/** บันทึกทีละหลายชิ้น (ทำตามลำดับ · ชิ้นหนึ่งพลาดไม่ล้มชิ้นอื่น) + ลงประวัติ */
export async function putItems(admin: SupabaseClient, me: Who, list: unknown[]): Promise<PutResult[]> {
  const out: PutResult[] = [], audit: AuditEntry[] = [];
  for (const raw of list) out.push(await putOne(admin, me, raw as Partial<A3dPut>, audit).catch((): PutResult => ({ id: String((raw as { id?: unknown })?.id ?? ""), error: "บันทึกไม่สำเร็จ", code: "db" })));
  await writeAuditMany(admin, audit).catch(() => 0);
  return out;
}

async function putOne(admin: SupabaseClient, me: Who, p: Partial<A3dPut>, audit: AuditEntry[]): Promise<PutResult> {
  const id = typeof p?.id === "string" ? p.id : "";
  const bad = (error: string, code: Extract<PutResult, { error: string }>["code"] = "bad"): PutResult => ({ id, error, code });
  if (!A3D_ID.test(id) || !isA3dKind(p.kind) || (p.kind === "look") !== (id === A3D_LOOK_ID)) return bad("รายการไม่ถูกต้อง");
  const kind = p.kind, rev = Number.isInteger(p.rev) && (p.rev as number) >= 0 ? (p.rev as number) : 0;
  const { data: cur, error: ce } = await admin.from("avatar3d_items").select(COLS).eq("user_id", me.id).eq("id", id).maybeSingle();
  if (ce) return isMissingDb(ce) ? bad("ยังไม่ได้เปิดที่เก็บในฐานข้อมูล", "off") : bad("บันทึกไม่สำเร็จ", "db");
  const row = cur as Db | null;
  if (row && (row.rev !== rev || row.kind !== kind)) return { id, conflict: rowOut(row) };
  if (!row && p.deleted) return { id, rev: 0 };
  if (row && kind === "look" && p.deleted) return bad("ลบตัวที่แต่งอยู่ไม่ได้");

  const next: Record<string, unknown> = { rev: rev + 1, updated_at: new Date().toISOString() };
  let data: Record<string, unknown> | null = null;
  if (p.data !== undefined) { const d = cleanItemData(kind, p.data); if (typeof d === "string") return bad(d); next.data = data = d; }
  else if (!row) return bad("ไม่มีข้อมูลตัวละคร");
  if (p.name !== undefined) next.name = cut(p.name);
  next.deleted_at = p.deleted ? new Date().toISOString() : null;

  // ไฟล์ของชิ้นที่นำเข้า: ต้องส่งครบทุกก้อนแล้ว (ถามขนาดจริงจากที่เก็บ ไม่เชื่อตัวเลขจากหน้าเว็บ)
  let file: A3dFile | null = null;
  if (p.file) {
    const parts = p.file.parts;
    if (kind !== "piece" || !isUp(p.file.up) || !Number.isInteger(parts) || parts < 1 || parts > Math.ceil(A3D_PIECE_MAX / A3D_CHUNK)) return bad("ไฟล์ไม่ถูกต้อง", "file");
    let size = 0;
    for (let i = 0; i < parts; i++) { const n = await r2HeadSize(chunkKey(me.id, p.file.up, i)); if (n == null) return bad("ไฟล์ส่งมาไม่ครบ ลองใหม่อีกครั้ง", "file"); size += n; }
    if (size > A3D_PIECE_MAX) { await trashFile(me.id, p.file.up, parts); return bad("ชิ้นนี้ใหญ่เกิน 10 MB", "big"); }
    if ((await usedBytes(admin, me.id)) - (row && !row.deleted_at ? row.bytes ?? 0 : 0) + size > A3D_TOTAL_MAX) { await trashFile(me.id, p.file.up, parts); return bad("ที่เก็บของคุณเต็มแล้ว (100 MB)", "quota"); }
    file = { up: p.file.up, parts };
    Object.assign(next, { file_up: file.up, file_parts: parts, bytes: size });
  } else if (row?.deleted_at && !p.deleted && (row.bytes ?? 0) > 0 && (await usedBytes(admin, me.id)) + (row.bytes ?? 0) > A3D_TOTAL_MAX) return bad("ที่เก็บของคุณเต็มแล้ว (100 MB)", "quota");

  if (!row) {
    const { count } = await admin.from("avatar3d_items").select("id", { count: "exact", head: true }).eq("user_id", me.id).eq("kind", kind).is("deleted_at", null);
    if ((count ?? 0) >= A3D_MAX[kind]) return bad(`เก็บได้ไม่เกิน ${A3D_MAX[kind]} รายการ`, "full");
    const { error } = await admin.from("avatar3d_items").insert({ user_id: me.id, id, kind, ...next, rev: 1 });
    if (error) {
      // อีกเครื่องสร้างตัดหน้าไปแล้ว
      if (error.code === "23505") { const { data: r2 } = await admin.from("avatar3d_items").select(COLS).eq("user_id", me.id).eq("id", id).maybeSingle(); if (r2) return { id, conflict: rowOut(r2 as Db) }; }
      // ฐานข้อมูลยังไม่รู้จักชนิดนี้ (ยังไม่รันไฟล์เพิ่มชนิด) → ชิ้นนี้อยู่ในเครื่องไปก่อน ชิ้นอื่นขึ้นบัญชีต่อได้
      if (error.code === "23514") return bad("ยังเก็บของชนิดนี้กับบัญชีไม่ได้");
      return bad("บันทึกไม่สำเร็จ", "db");
    }
    audit.push({ action: "create", entityType: "avatar3d_items", actorId: me.id, actorName: me.name, metadata: { item: id, kind, name: next.name ?? null, what: "avatar_3d" } });
    return { id, rev: 1 };
  }
  // บันทึกได้เฉพาะเมื่อรุ่นยังไม่ขยับ (กันสองเครื่องกดพร้อมกันพอดี)
  const { data: done, error } = await admin.from("avatar3d_items").update(next).eq("user_id", me.id).eq("id", id).eq("rev", rev).select("rev");
  if (error) return bad("บันทึกไม่สำเร็จ", "db");
  if (!(done as unknown[] | null)?.length) {
    const { data: r2 } = await admin.from("avatar3d_items").select(COLS).eq("user_id", me.id).eq("id", id).maybeSingle();
    return r2 ? { id, conflict: rowOut(r2 as Db) } : bad("บันทึกไม่สำเร็จ", "db");
  }
  if (file && row.file_up && row.file_up !== file.up) await trashFile(me.id, row.file_up, row.file_parts);
  // ประวัติ: ตัวที่แต่งอยู่บันทึกเองตลอด → จดไม่ถี่กว่า 10 นาที · อย่างอื่นจดทุกครั้ง
  const quiet = kind === "look" && Date.now() - Date.parse(row.updated_at) < 10 * 60_000;
  if (!quiet) {
    const flat = (v: unknown) => { const d = obj(v), { img: _i, th: _t, s, m, h, ...rest } = d; void _i; void _t; return { ...rest, ...obj(s), ...obj(m), ...obj(h) }; };
    const changes = data ? auditDiff(flat(row.data), flat(data)).filter((c) => c.field !== "tab").slice(0, 40) : [];
    if (p.name !== undefined && (next.name ?? null) !== (row.name ?? null)) changes.unshift({ field: "name", old: row.name, new: next.name });
    if (!!row.deleted_at !== !!p.deleted) changes.unshift({ field: "deleted", old: !!row.deleted_at, new: !!p.deleted });
    if (file) changes.push({ field: "file_bytes", old: row.bytes ?? 0, new: next.bytes });
    if (changes.length) audit.push({ action: p.deleted ? "delete" : row.deleted_at ? "restore" : "update", entityType: "avatar3d_items", actorId: me.id, actorName: me.name, metadata: { item: id, kind, name: next.name ?? row.name, what: "avatar_3d", changes } });
  }
  return { id, rev: rev + 1 };
}
