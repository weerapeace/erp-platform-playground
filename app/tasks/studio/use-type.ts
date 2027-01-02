"use client";

/** 🎨 Creative Studio รอบ 5 — โหลด/เขียน ตัวหนังสือศิลป์ + ทะเบียนฟอนต์แบรนด์ (ผ่าน API เท่านั้น) */
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import type { BrandFont, TypeItem } from "@/lib/creative-studio-type";
import { tr } from "@/lib/lang";

export function useBrandFonts(trash = false) {
  const [fonts, setFonts] = useState<BrandFont[]>([]);
  const [can, setCan] = useState({ edit: false, manage: false });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetch(`/api/studio/fonts${trash ? "?trash=1" : ""}`);
      const j = await res.json();
      if (!res.ok || j.error) throw new Error(j.error || tr("โหลดรายชื่อฟอนต์ไม่สำเร็จ", "Could not load the fonts"));
      setFonts(j.data ?? []); setCan(j.can ?? { edit: false, manage: false });
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, [trash]);
  useEffect(() => { setLoading(true); void reload(); }, [reload]);
  const upsert = (f: BrandFont) => setFonts((l) => (l.some((x) => x.id === f.id) ? l.map((x) => (x.id === f.id ? f : x)) : [...l, f]));
  const drop = (id: string) => setFonts((l) => l.filter((x) => x.id !== id));
  return { fonts, can, loading, error, reload, upsert, drop };
}

/** ฟอนต์อัปโหลดแบบ "upload:<id>" ที่ยังใช้ได้ — ส่งให้ CardDesigner / useCardFonts */
export const uploadedOf = (fonts: BrandFont[]) => fonts.filter((f) => !f.deleted_at).map((f) => ({ id: f.id, name: f.name }));

export type TypeUsage = { used: number; cap: number };
export type TypeAi = { available: boolean; reason: string | null; shapes: { key: "wide" | "square"; th: string; thb: number }[] };

/** kind="element" = ป้าย/สติกเกอร์ (รอบ 8) · ค่าเริ่มต้น = ตัวหนังสือศิลป์ */
export function useTypeItems(projectId: string, trash = false, kind: "type" | "element" = "type") {
  const [items, setItems] = useState<TypeItem[]>([]);
  const [usage, setUsage] = useState<TypeUsage>({ used: 0, cap: 40 });
  const [ai, setAi] = useState<TypeAi>({ available: false, reason: null, shapes: [] });
  const [can, setCan] = useState({ edit: false, approve: false, manage: false });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    setError(null);
    try {
      const qs = [trash ? "trash=1" : "", kind === "element" ? "kind=element" : ""].filter(Boolean).join("&");
      const res = await apiFetch(`/api/studio/${projectId}/type${qs ? `?${qs}` : ""}`);
      const j = await res.json();
      if (!res.ok || j.error) throw new Error(j.error || tr("โหลดตัวหนังสือไม่สำเร็จ", "Could not load the lettering"));
      setItems(j.data ?? []); setUsage(j.usage ?? { used: 0, cap: 40 }); setAi(j.ai ?? { available: false, reason: null, shapes: [] });
      setCan(j.can ?? { edit: false, approve: false, manage: false });
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, [projectId, trash, kind]);
  useEffect(() => { setLoading(true); void reload(); }, [reload]);
  const upsert = (it: TypeItem) => setItems((l) => (l.some((x) => x.id === it.id) ? l.map((x) => (x.id === it.id ? it : x)) : [it, ...l]));
  const addMany = (list: TypeItem[]) => setItems((l) => [...list, ...l.filter((x) => !list.some((n) => n.id === x.id))]);
  const drop = (id: string) => setItems((l) => l.filter((x) => x.id !== id));
  return { items, usage, setUsage, ai, can, loading, error, reload, upsert, addMany, drop };
}
