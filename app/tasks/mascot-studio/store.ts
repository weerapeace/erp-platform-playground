"use client";

/**
 * 🎀 ตัวละครขยับได้ — ที่เก็บ (ผ่าน /api/mascot-studio · ตาราง mascot_characters + mascot_character_versions)
 *   บันทึกทุกครั้ง = เวอร์ชันใหม่ · ลบ = ถังขยะ กู้คืนได้ · ลบถาวรได้เฉพาะของในถังขยะ · ผิดพลาด = throw Error(ข้อความภาษาคน)
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import { placeMascot, type Placement } from "@/lib/mascot/place";
import { cleanDoc, type MascotDoc, type MascotPub } from "@/lib/mascot/rig";

export type Character = { id: string; name: string; nameEn: string; note: string; doc: MascotDoc; version: number; updatedAt: string; updatedBy: string | null; deletedAt: string | null };
export type CharacterVersion = { id: string; n: number; at: string; by: string | null; doc: MascotDoc };
export type Shop = { id: string; name: string; slug: string };

const API = "/api/mascot-studio", EVT = "mascot-studio:changed";
const changed = () => window.dispatchEvent(new Event(EVT));

async function send(url: string, method = "GET", body?: unknown): Promise<Record<string, unknown>> {
  let res: Response;
  const form = body instanceof FormData;
  try { res = await apiFetch(url, { method, headers: body && !form ? { "Content-Type": "application/json" } : undefined, body: body ? (form ? body : JSON.stringify(body)) : undefined }); }
  catch { throw new Error(tr("เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง", "Can't connect. Please try again")); }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || json.error) throw new Error(typeof json.error === "string" ? json.error : tr("ทำรายการไม่ได้ ลองใหม่อีกครั้ง", "Something went wrong. Please try again"));
  return json;
}
const call = async <T,>(url: string, method?: string, body?: unknown) => (await send(url, method, body)).data as T;

type Row = { id: string; name: string; name_en: string | null; note: string | null; doc: unknown; version: number; updated_at: string; updated_by: string | null; is_active: boolean; deleted_at: string | null };
const fromRow = (r: Row): Character | null => {
  const doc = cleanDoc(r.doc);
  return doc && { id: r.id, name: r.name, nameEn: r.name_en ?? "", note: r.note ?? "", doc, version: r.version ?? 1, updatedAt: r.updated_at, updatedBy: r.updated_by, deletedAt: r.is_active ? null : (r.deleted_at ?? r.updated_at) };
};
const one = (r: Row) => { const c = fromRow(r); changed(); if (!c) throw new Error(tr("ข้อมูลตัวละครไม่ครบ", "Character data is incomplete")); return c; };

export type Meta = { name: string; nameEn?: string; note?: string };
export const createCharacter = async (id: string, m: Meta, doc: MascotDoc) => one(await call<Row>(API, "POST", { id, name: m.name, name_en: m.nameEn, note: m.note, doc }));
export const duplicateCharacter = async (id: string, name: string) => one(await call<Row>(API, "POST", { name, copy_of: id }));
export const saveCharacter = async (id: string, doc: MascotDoc, baseVersion: number) => one(await call<Row>(`${API}/${id}`, "PATCH", { doc, base_version: baseVersion }));
export const patchCharacter = async (id: string, p: Partial<Meta> & { trashed?: boolean }) =>
  one(await call<Row>(`${API}/${id}`, "PATCH", { name: p.name, name_en: p.nameEn, note: p.note, is_active: p.trashed === undefined ? undefined : !p.trashed }));
export async function destroyCharacter(id: string) { await send(`${API}/${id}?hard=1`, "DELETE"); changed(); }

export async function getVersions(id: string): Promise<CharacterVersion[]> {
  const r = await call<{ versions: { id: string; version: number; doc: unknown; created_by: string | null; created_at: string }[] }>(`${API}/${id}`);
  return r.versions.flatMap((v) => { const doc = cleanDoc(v.doc); return doc ? [{ id: v.id, n: v.version, at: v.created_at, by: v.created_by, doc }] : []; });
}
export async function uploadPicture(id: string, blob: Blob): Promise<string> {
  const f = new FormData(); f.set("file", blob, "picture");
  return (await call<{ key: string }>(`${API}/${id}/files`, "POST", f)).key;
}
export async function publishPack(id: string, form: FormData): Promise<{ pub: MascotPub; version: number }> {
  const r = await call<{ pub: MascotPub; version: number }>(`${API}/${id}/publish`, "POST", form); changed(); return r;
}

/* ─────────── ส่งเข้าหน้าร้าน (ร่างเท่านั้น — ลูกค้ายังไม่เห็นจนกว่าจะกดเผยแพร่ในหน้าจัดการเว็บ) ─────────── */
export const listShops = async () => ((await send("/api/website/shops")).shops as Shop[]) ?? [];
type Block = Record<string, unknown> & { type: string };
/** ใส่ตัวละครใน Section "ตัวละครขยับได้" ของหน้าแรก (ไม่มี = เพิ่มใหม่ท้ายหน้า) · คืนโครงเดิมไว้ย้อนกลับ */
export async function placeInShop(shop: Shop, ref: string, lines: MascotDoc["lines"], at: Placement): Promise<{ undo: () => Promise<void> }> {
  const [{ newBlock }, cur] = await Promise.all([import("@/lib/website-blocks"), send(`/api/website/layout?shop=${encodeURIComponent(shop.slug)}`)]);
  const before = (cur.draft ?? cur.published) as Block[], hadDraft = cur.hasDraft === true;
  const next = placeMascot(before, ref, lines, at, () => newBlock("mascot", before.length + 1, { uniqueId: true }) as unknown as Block);
  await send("/api/website/layout", "PUT", { shopId: shop.id, blocks: next, mode: "draft" });
  return { undo: async () => { await (hadDraft ? send("/api/website/layout", "PUT", { shopId: shop.id, blocks: before, mode: "draft" }) : send(`/api/website/layout?shopId=${encodeURIComponent(shop.id)}`, "DELETE")); } };
}
export function useCharacters(enabled: boolean) {
  const [rows, setRows] = useState<Character[]>([]), [ready, setReady] = useState(false), [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try { setRows((await call<Row[]>(API)).flatMap((r) => fromRow(r) ?? [])); setError(null); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setReady(true); }
  }, []);
  useEffect(() => {
    if (!enabled) return;
    void reload(); const on = () => void reload();
    window.addEventListener(EVT, on); return () => window.removeEventListener(EVT, on);
  }, [enabled, reload]);
  return { ready, error, reload, active: rows.filter((r) => !r.deletedAt), trash: rows.filter((r) => r.deletedAt) };
}
export const fmtWhen = (iso: string | null | undefined, lang: string) => (iso ? new Date(iso).toLocaleString(lang === "en" ? "en-GB" : "th-TH", { day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");
