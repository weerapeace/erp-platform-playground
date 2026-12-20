"use client";

/**
 * 📦 Box Studio — โหลด/สั่งเขียนผ่าน API กลาง /api/box-studio/* (หน้าไม่แตะฐานข้อมูลตรง)
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import type { BoxDoc, ProjectStatus, TrialRecord } from "@/lib/box-studio";

export type ProjectListRow = {
  id: string; name: string; owner_name: string | null; template_id: string; status: ProjectStatus; note: string | null; version: number;
  created_by: string | null; updated_by: string | null; is_active: boolean; created_at: string; updated_at: string; deleted_at: string | null;
  size: { W: number; D: number; F: number; H: number } | null; pieces: number; sheet: [number, number]; quantity: number; trial_count: number;
};
export type ProjectVersion = { id: string; version: number; label: string | null; generator_version: string | null; created_by: string | null; created_at: string };
export type ProjectFull = Omit<ProjectListRow, "size" | "pieces" | "sheet" | "quantity" | "trial_count"> & { doc: BoxDoc | null; trials: TrialRecord[]; versions: ProjectVersion[] };

export async function bsCall<T = unknown>(url: string, method = "GET", body?: unknown): Promise<{ data?: T; error?: string | null; status: number }> {
  try {
    const res = await apiFetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
    const json = await res.json().catch(() => ({ error: "เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง" }));
    if (!res.ok && !json.error) json.error = "ทำรายการไม่ได้ ลองใหม่อีกครั้ง";
    return { ...json, status: res.status };
  } catch {
    return { error: "เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง", status: 0 };
  }
}

export function useProjectList(trash: boolean, stamp = 0) {
  const [rows, setRows] = useState<ProjectListRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    const r = await bsCall<ProjectListRow[]>(`/api/box-studio${trash ? "?trash=1" : ""}`);
    if (r.error) setError(r.error); else { setRows(r.data ?? []); setError(null); }
    setLoading(false);
  }, [trash]);
  useEffect(() => { void reload(); }, [reload, stamp]);
  return { rows, loading, error, reload };
}

export const fmtWhen = (iso: string | null | undefined) => {
  if (!iso) return "";
  return new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" });
};

export function downloadText(text: string | Blob, filename: string, type = "image/svg+xml") {
  const blob = typeof text === "string" ? new Blob([text], { type }) : text;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
