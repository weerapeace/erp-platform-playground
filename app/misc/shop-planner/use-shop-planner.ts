"use client";

/**
 * 🛋️ แอปจัดร้าน — โหลด/สั่งเขียนผ่าน API กลาง /api/shop-planner/* (หน้าไม่แตะฐานข้อมูลตรง)
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import type { PlanData } from "@/lib/shop-planner";

export type PlanListRow = {
  id: string; name: string; branch: string | null; note: string | null; version: number;
  created_by: string | null; updated_by: string | null; is_active: boolean;
  created_at: string; updated_at: string; deleted_at: string | null;
  room: PlanData["room"]; item_count: number; total_price: number; area: number;
};
export type PlanVersion = { id: string; version: number; label: string | null; item_count: number; created_by: string | null; created_at: string };
export type PlanFull = Omit<PlanListRow, "room" | "item_count" | "total_price" | "area"> & { data: PlanData | null; versions: PlanVersion[] };

export async function spCall<T = unknown>(url: string, method = "GET", body?: unknown): Promise<{ data?: T; error?: string | null; status: number }> {
  try {
    const res = await apiFetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
    const json = await res.json().catch(() => ({ error: "เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง" }));
    if (!res.ok && !json.error) json.error = "ทำรายการไม่ได้ ลองใหม่อีกครั้ง";
    return { ...json, status: res.status };
  } catch {
    return { error: "เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง", status: 0 };
  }
}

export function usePlanList(trash: boolean, stamp = 0) {
  const [rows, setRows] = useState<PlanListRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    const r = await spCall<PlanListRow[]>(`/api/shop-planner${trash ? "?trash=1" : ""}`);
    if (r.error) setError(r.error); else { setRows(r.data ?? []); setError(null); }
    setLoading(false);
  }, [trash]);
  useEffect(() => { void reload(); }, [reload, stamp]);
  return { rows, loading, error, reload };
}

export const fmtBaht = (n: number) => `${Math.round(n).toLocaleString("th-TH")} บาท`;
export const fmtWhen = (iso: string | null | undefined) => {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleString("th-TH", { day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" });
};
