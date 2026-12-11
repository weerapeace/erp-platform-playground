"use client";
/** คลังโมเดล 3D กลาง — ตัวช่วยฝั่งหน้าเว็บ (ลิงก์เปิดไฟล์ · เรียก API) */
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import type { Model3d } from "@/lib/models3d";

const cache = new Map<string, { url: string | null; at: number }>();
const TTL = 40 * 60_000;   // ลิงก์ Supabase หมดอายุ ~1 ชม.

/** ขอลิงก์เปิดไฟล์จาก ref หลายตัว (ตัวกลาง /api/files/sign · ทีละ 50) */
export async function signRefs(refs: string[]): Promise<Record<string, string | null>> {
  const out: Record<string, string | null> = {};
  const need = [...new Set(refs.filter(Boolean))].filter((r) => { const c = cache.get(r); if (c && Date.now() - c.at < TTL) { out[r] = c.url; return false; } return true; });
  for (let i = 0; i < need.length; i += 50) {
    const part = need.slice(i, i + 50);
    try {
      const j = await apiFetch("/api/files/sign", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refs: part }) }).then((r) => r.json());
      for (const r of part) { const u = (j?.data?.[r] as string | null) ?? null; out[r] = u; cache.set(r, { url: u, at: Date.now() }); }
    } catch { for (const r of part) out[r] = null; }
  }
  return out;
}
export function useSignedRefs(refs: string[]): Record<string, string | null> {
  const key = [...new Set(refs.filter(Boolean))].sort().join("|");
  const [map, setMap] = useState<Record<string, string | null>>({});
  useEffect(() => {
    if (!key) return;
    let alive = true;
    void signRefs(key.split("|")).then((m) => { if (alive) setMap((p) => ({ ...p, ...m })); });
    return () => { alive = false; };
  }, [key]);
  return map;
}

export type M3dList = { data: Model3d[]; canPrice: boolean };
export async function m3dCall<T>(url: string, method = "GET", body?: unknown): Promise<{ data: T | null; error: string | null; status: number }> {
  try {
    const r = await apiFetch(url, { method, ...(body !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
    const j = await r.json().catch(() => ({}));
    return { data: (j?.data ?? null) as T | null, error: r.ok ? null : (j?.error as string) || "ทำรายการไม่สำเร็จ", status: r.status };
  } catch { return { data: null, error: "เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง", status: 0 }; }
}

let memo: { at: number; rows: Model3d[] } | null = null;   // เปิดซ้ำภายใน 1 นาที ไม่โหลดใหม่
export async function loadModels3d(force = false): Promise<Model3d[] | null> {
  if (!force && memo && Date.now() - memo.at < 60_000) return memo.rows;
  const r = await m3dCall<Model3d[]>("/api/models3d");
  if (r.error || !r.data) return null;
  memo = { at: Date.now(), rows: r.data };
  return r.data;
}
/** หลังอัป/แก้/ลบ — ให้ตัวเลือกโมเดลโหลดใหม่ครั้งหน้า */
export function invalidateModels3d() { memo = null; }

