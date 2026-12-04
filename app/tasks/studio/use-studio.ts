"use client";

/** 🎨 Creative Studio — โหลด/เขียนข้อมูลผ่าน /api/studio (หน้าไม่ query ฐานข้อมูลเอง) */
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import type { StudioListRow, StudioSize } from "@/lib/creative-studio";

export type StudioData = {
  rows: StudioListRow[];
  sizes: StudioSize[];
  brands: { id: string; name: string }[];
  can: { edit: boolean; approve: boolean; manage: boolean };
};

const EMPTY: StudioData = { rows: [], sizes: [], brands: [], can: { edit: false, approve: false, manage: false } };

export function useStudioData(trash: boolean) {
  const [data, setData] = useState<StudioData>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetch(`/api/studio${trash ? "?trash=1" : ""}`);
      const json = await res.json();
      if (!res.ok || json.error) throw new Error(json.error || "โหลดไม่สำเร็จ");
      setData({ rows: json.data ?? [], sizes: json.sizes ?? [], brands: json.brands ?? [], can: json.can ?? EMPTY.can });
    } catch (e) {
      setError((e as Error).message || "เกิดข้อผิดพลาดในการโหลดข้อมูล กรุณาลองใหม่");
    } finally {
      setLoading(false);
    }
  }, [trash]);

  useEffect(() => { setLoading(true); void reload(); }, [reload]);
  return { data, setData, loading, error, reload };
}

/** เรียก API เขียน → คืน { data } หรือโยน error ภาษาคน */
export async function studioWrite<T = unknown>(path: string, method: "POST" | "PATCH" | "DELETE" | "PUT", body?: unknown): Promise<T> {
  const res = await apiFetch(path, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) throw new Error(json.error || "บันทึกไม่สำเร็จ กรุณาลองใหม่");
  return json as T;
}
