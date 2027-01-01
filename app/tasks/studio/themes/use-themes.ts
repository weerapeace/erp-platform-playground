"use client";

/** 🎨 ธีมประจำ — โหลดผ่าน /api/studio/themes (หน้าไม่ query ฐานข้อมูลเอง) */
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import type { StudioTheme } from "@/lib/studio-themes";

export function useThemes(trash = false) {
  const [rows, setRows] = useState<StudioTheme[]>([]);
  const [can, setCan] = useState({ edit: false, manage: false });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetch(`/api/studio/themes${trash ? "?trash=1" : ""}`), j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) throw new Error(j.error || tr("โหลดธีมไม่สำเร็จ กรุณาลองใหม่", "Couldn't load the themes, please try again"));
      setRows(j.data); setCan(j.can);
    } catch (e) { setError((e as Error).message); } finally { setLoading(false); }
  }, [trash]);
  useEffect(() => { setLoading(true); void reload(); }, [reload]);
  return { rows, can, loading, error, reload };
}
