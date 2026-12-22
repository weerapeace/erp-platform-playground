"use client";

/**
 * 🪑 Furniture Studio — ที่เก็บแบบ (ฐานข้อมูล ผ่าน /api/furniture-studio · ตาราง furniture_designs + furniture_design_versions)
 *   แบบ = ชื่อ + โน้ต + FurnDoc + เลขเวอร์ชัน (บันทึกทุกครั้ง = เวอร์ชันใหม่) · ลบ = ย้ายถังขยะ กู้คืนได้ · ลบถาวรได้เฉพาะของในถังขยะ
 *   หน้าจอเรียกผ่านฟังก์ชันชุดนี้เท่านั้น · ผิดพลาด = throw Error(ข้อความภาษาคนจาก server)
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { cleanDoc, type FurnDoc } from "@/lib/furniture-studio";

export type DesignVersion = { id: string; n: number; at: string; label: string | null; by: string | null; doc: FurnDoc };
export type Design = { id: string; name: string; note: string; doc: FurnDoc; version: number; createdAt: string; updatedAt: string; updatedBy: string | null; deletedAt: string | null };

const API = "/api/furniture-studio";
const EVT = "furniture-studio:changed";
const changed = () => window.dispatchEvent(new Event(EVT));

async function call<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await apiFetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  } catch { throw new Error("เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง"); }
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) throw new Error(json.error || "ทำรายการไม่ได้ ลองใหม่อีกครั้ง");
  return json.data as T;
}

type Row = { id: string; name: string; note: string | null; doc: unknown; version: number; created_at: string; updated_at: string; updated_by: string | null; is_active: boolean; deleted_at: string | null };
const fromRow = (r: Row): Design => ({
  id: r.id, name: r.name, note: r.note ?? "", doc: cleanDoc(r.doc), version: r.version ?? 1,
  createdAt: r.created_at, updatedAt: r.updated_at, updatedBy: r.updated_by, deletedAt: r.is_active ? null : (r.deleted_at ?? r.updated_at),
});

export async function createDesign(name: string, doc: FurnDoc, note = ""): Promise<Design> {
  const d = fromRow(await call<Row>(API, "POST", { name, note, doc }));
  changed();
  return d;
}

/** บันทึกแบบ (เวอร์ชันใหม่) — baseVersion ไม่ตรงของล่าสุด = มีคนบันทึกแทรก → error ไม่ทับ · คืนเลขเวอร์ชันใหม่ */
export async function saveDesignDoc(id: string, doc: FurnDoc, baseVersion: number, label: string | null = null): Promise<number> {
  const r = await call<Row>(`${API}/${id}`, "PATCH", { doc, base_version: baseVersion, label });
  changed();
  return r.version;
}

export async function patchDesign(id: string, p: { name?: string; note?: string; trashed?: boolean }) {
  await call(`${API}/${id}`, "PATCH", { name: p.name, note: p.note, is_active: p.trashed === undefined ? undefined : !p.trashed });
  changed();
}

export async function duplicateDesign(id: string, name: string): Promise<Design> {
  const d = fromRow(await call<Row>(API, "POST", { name, copy_of: id }));
  changed();
  return d;
}

/** ลบถาวร (เฉพาะของในถังขยะ · server เก็บสำเนาไว้ใน audit log) */
export async function destroyDesign(id: string) {
  await call(`${API}/${id}?hard=1`, "DELETE");
  changed();
}

export async function getVersions(id: string): Promise<DesignVersion[]> {
  const r = await call<{ versions: { id: string; version: number; label: string | null; doc: unknown; created_by: string | null; created_at: string }[] }>(`${API}/${id}`);
  return r.versions.map((v) => ({ id: v.id, n: v.version, at: v.created_at, label: v.label, by: v.created_by, doc: cleanDoc(v.doc) }));
}

/** รายการแบบ (โหลดใหม่เองเมื่อหน้านี้เปลี่ยนข้อมูล) */
export function useDesigns(enabled = true) {
  const [rows, setRows] = useState<Design[]>([]);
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
  }, [reload, enabled]);
  return {
    ready, error, reload,
    active: rows.filter((d) => !d.deletedAt).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    trash: rows.filter((d) => d.deletedAt).sort((a, b) => (b.deletedAt ?? "").localeCompare(a.deletedAt ?? "")),
  };
}

export const fmtWhen = (iso: string | null | undefined, lang: "th" | "en" = "th") =>
  iso ? new Date(iso).toLocaleString(lang === "en" ? "en-GB" : "th-TH", { day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
