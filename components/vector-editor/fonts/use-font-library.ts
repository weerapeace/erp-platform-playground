"use client";

/**
 * คลังฟอนต์แบบใหม่ — โหลดฟอนต์ทั้งหมด + ฟอนต์โปรดของฉัน + ใช้ในกี่ไฟล์ (GET /api/studio/fonts?meta=1)
 *   คืนตระกูล (groupFontFamilies) + ตัวช่วย ฟอนต์โปรด / ลบทั้งตระกูล (ย้อนได้) / แก้ทั้งตระกูล
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import type { BrandFont } from "@/lib/creative-studio-type";
import { familyKey, groupFontFamilies } from "@/lib/font-family";

async function send<T>(path: string, method: "POST" | "PATCH" | "DELETE", body: unknown): Promise<T> {
  const res = await apiFetch(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error(j.error || "บันทึกไม่สำเร็จ กรุณาลองใหม่");
  return j.data as T;
}

export type FamilyPatch = { rename?: string; font_type?: string | null; uses?: string[]; license?: string; license_note?: string | null; weights?: { id: string; weight: number; italic: boolean }[] };

export function useFontLibrary() {
  const [fonts, setFonts] = useState<BrandFont[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [usage, setUsage] = useState<Record<string, number>>({});
  const [can, setCan] = useState({ edit: false, manage: false });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetch("/api/studio/fonts?meta=1");
      const j = await res.json();
      if (!res.ok || j.error) throw new Error(j.error || "โหลดคลังฟอนต์ไม่สำเร็จ");
      setFonts(j.data ?? []); setFavorites(j.favorites ?? []); setUsage(j.usage ?? {}); setCan(j.can ?? { edit: false, manage: false });
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  const families = useMemo(() => groupFontFamilies(fonts), [fonts]);
  const usedIn = useCallback((ids: string[]) => ids.reduce((s, id) => s + (usage[id.toLowerCase()] ?? 0), 0), [usage]);

  const toggleFavorite = useCallback(async (family: string) => {
    const k = familyKey(family), on = !favorites.includes(k);
    setFavorites((l) => (on ? [...l, k] : l.filter((x) => x !== k)));   // กดแล้วเห็นทันที
    try { setFavorites(await send<string[]>("/api/studio/fonts/favorites", "POST", { family, on })); }
    catch (e) { setFavorites((l) => (on ? l.filter((x) => x !== k) : [...l, k])); throw e; }
  }, [favorites]);

  const trashFamily = useCallback(async (family: string) => {
    const r = await send<{ ids: string[] }>("/api/studio/fonts/family", "DELETE", { family });
    setFonts((l) => l.filter((f) => !r.ids.includes(f.id)));
    return r.ids;
  }, []);
  const restore = useCallback(async (ids: string[]) => {
    const back = await send<BrandFont[]>("/api/studio/fonts/family", "PATCH", { restore_ids: ids });
    setFonts((l) => [...l.filter((f) => !back.some((b) => b.id === f.id)), ...back]);
  }, []);
  const patchFamily = useCallback(async (family: string, patch: FamilyPatch) => {
    const after = await send<BrandFont[]>("/api/studio/fonts/family", "PATCH", { family, ...patch });
    setFonts((l) => l.map((f) => after.find((a) => a.id === f.id) ?? f));
    return after;
  }, []);
  /** ย้ายไฟล์เดียวลงถังขยะ (ปุ่มย้อนกลับหลังอัป) */
  const trashIds = useCallback(async (ids: string[]) => {
    for (const id of ids) await send(`/api/studio/fonts/${id}`, "DELETE", {});
    setFonts((l) => l.filter((f) => !ids.includes(f.id)));
  }, []);
  const addFonts = useCallback((list: BrandFont[]) => setFonts((l) => [...l.filter((f) => !list.some((n) => n.id === f.id)), ...list]), []);

  return { fonts, families, favorites, usedIn, can, loading, error, reload, toggleFavorite, trashFamily, restore, patchFamily, trashIds, addFonts };
}
export type FontLibraryApi = ReturnType<typeof useFontLibrary>;
