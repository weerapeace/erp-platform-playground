"use client";

/** 🧍 ตัวละคร 3D — ที่เก็บลุค (ผ่าน /api/characters-3d) · ผิดพลาด = throw LookError(ข้อความภาษาคน) */
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { CHAR3D_KIT, CHAR3D_PART, CHAR3D_PET, cleanLook, type Look } from "@/lib/characters-3d";

export type SavedLook = { id: string; character: string; name: string; look: Look; thumb: string | null; version: number; updatedAt: string; updatedBy: string | null; deletedAt: string | null };
type Row = { id: string; character_key: string; name: string; look: unknown; thumb: string | null; version: number; updated_at: string; updated_by: string | null; is_active: boolean; deleted_at: string | null };

const API = "/api/characters-3d", EVT = "characters-3d:changed";
export class LookError extends Error { constructor(msg: string, public status: number) { super(msg); } }

async function call<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  let res: Response;
  try { res = await apiFetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined }); }
  catch { throw new LookError("เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง", 0); }
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new LookError(j.error || "ทำรายการไม่ได้ ลองใหม่อีกครั้ง", res.status);
  return j.data as T;
}
const fromRow = (r: Row): SavedLook => ({
  id: r.id, character: r.character_key, name: r.name, look: cleanLook(r.look) ?? {}, thumb: r.thumb, version: r.version, updatedAt: r.updated_at, updatedBy: r.updated_by,
  deletedAt: r.is_active ? null : (r.deleted_at ?? r.updated_at),
});
const write = async (url: string, method: string, body?: unknown) => { const r = await call<Row>(url, method, body); window.dispatchEvent(new Event(EVT)); return r; };

export const createLook = async (p: { character: string; name: string; look: Look; thumb: string | null }) => fromRow(await write(API, "POST", { character_key: p.character, name: p.name, look: p.look, thumb: p.thumb }));
export const copyLook = async (id: string, name: string) => fromRow(await write(API, "POST", { copy_of: id, name }));
export const saveLook = async (id: string, look: Look, thumb: string | null, baseVersion: number) => fromRow(await write(`${API}/${id}`, "PATCH", { look, thumb, base_version: baseVersion }));
export const renameLook = async (id: string, name: string) => fromRow(await write(`${API}/${id}`, "PATCH", { name }));
export const trashLook = async (id: string, on: boolean) => { await write(`${API}/${id}`, "PATCH", { is_active: !on }); };
export const destroyLook = async (id: string) => { await write(`${API}/${id}?hard=1`, "DELETE"); };

/** ไฟล์โมเดลก้อนที่ i */
export async function characterPart(i: number): Promise<ArrayBuffer> {
  const res = await apiFetch(`${API}/file?v=${CHAR3D_KIT.version}&part=${i}`);
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
  const b = await res.arrayBuffer();
  if (b.byteLength !== Math.min(CHAR3D_PART, CHAR3D_KIT.bytes - i * CHAR3D_PART)) throw new Error("incomplete");
  return b;
}

/** ไฟล์แมว (สัตว์เลี้ยง) — ก้อนเดียว */
export async function petFile(): Promise<ArrayBuffer> {
  const res = await apiFetch(`${API}/file?kit=${CHAR3D_PET.key}&v=${CHAR3D_PET.version}&part=0`);
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
  const b = await res.arrayBuffer();
  if (b.byteLength !== CHAR3D_PET.bytes) throw new Error("incomplete");
  return b;
}

export function useLooks(enabled: boolean) {
  const [rows, setRows] = useState<SavedLook[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try { setRows((await call<Row[]>(API)).map(fromRow)); setError(null); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setReady(true); }
  }, []);
  useEffect(() => {
    if (!enabled) return;
    void reload();
    const on = () => void reload();
    window.addEventListener(EVT, on);
    return () => window.removeEventListener(EVT, on);
  }, [enabled, reload]);
  return {
    ready, error, reload,
    active: rows.filter((r) => !r.deletedAt),
    trash: rows.filter((r) => r.deletedAt).sort((a, b) => (b.deletedAt ?? "").localeCompare(a.deletedAt ?? "")),
  };
}
