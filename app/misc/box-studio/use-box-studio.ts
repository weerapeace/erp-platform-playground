"use client";

/**
 * 📦 Box Studio — โหลด/สั่งเขียนผ่าน API กลาง /api/box-studio/* (หน้าไม่แตะฐานข้อมูลตรง)
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import type { BoxDoc, ProjectStatus, TrialRecord } from "@/lib/box-studio";
import type { BoxMaterial, CompanyTemplate } from "@/lib/box-library";
import type { LaserProfile } from "@/lib/box-laser";

export type ProjectListRow = {
  id: string; name: string; owner_name: string | null; template_id: string; status: ProjectStatus; note: string | null; version: number;
  created_by: string | null; updated_by: string | null; is_active: boolean; created_at: string; updated_at: string; deleted_at: string | null;
  size: { W: number; D: number; F: number; H: number } | null; pieces: number; sheet: [number, number]; quantity: number; trial_count: number;
  /** แบบไม่รวมลาย ไว้วาดภาพย่อ 3D บนการ์ด */
  thumb?: BoxDoc | null;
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

// ─── ตารางวัสดุ + แบบของบริษัท (รอบ 1 คลังแบบ) ───

let materialsCache: Promise<BoxMaterial[]> | null = null;
/** วัสดุกล่องที่ใช้งานอยู่ (โหลดครั้งเดียวต่อหน้า · reload หลังแก้ตาราง) */
export function useBoxMaterials() {
  const [rows, setRows] = useState<BoxMaterial[]>([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async (force = false) => {
    if (force || !materialsCache) materialsCache = bsCall<BoxMaterial[]>("/api/box-studio/materials?limit=500").then((r) => r.data ?? []);
    const list = await materialsCache;
    setRows(list.filter((m) => m.is_active)); setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);
  return { rows, loading, reload: () => load(true) };
}

/** แบบของบริษัท ทั้งที่ใช้อยู่และในถังขยะ */
export function useCompanyTemplates(stamp = 0) {
  const [rows, setRows] = useState<CompanyTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    const r = await bsCall<CompanyTemplate[]>("/api/box-studio/company-templates?limit=500&include_inactive=true");
    if (r.error) setError(r.error); else { setRows(r.data ?? []); setError(null); }
    setLoading(false);
  }, []);
  useEffect(() => { void reload(); }, [reload, stamp]);
  return { active: rows.filter((r) => r.is_active), trash: rows.filter((r) => !r.is_active), loading, error, reload };
}

// ─── ค่าเครื่องตัดเลเซอร์ (box_laser_profiles) ───
/** ค่าเครื่องเลเซอร์ทั้งที่ใช้อยู่และในถังขยะ · reload หลังเพิ่ม/แก้/ลบ */
export function useLaserProfiles() {
  const [rows, setRows] = useState<(LaserProfile & { id: string })[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    const r = await bsCall<(LaserProfile & { id: string })[]>("/api/box-studio/laser-profiles?limit=200&include_inactive=true");
    if (r.error) setError(r.error); else { setRows((r.data ?? []).map((x) => ({ ...x, bed_w: Number(x.bed_w), bed_h: Number(x.bed_h), kerf: Number(x.kerf), perf_cut: Number(x.perf_cut), perf_gap: Number(x.perf_gap), margin: Number(x.margin), gap: Number(x.gap) }))); setError(null); }
    setLoading(false);
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  return { active: rows.filter((r) => r.is_active !== false), trash: rows.filter((r) => r.is_active === false), loading, error, reload };
}
