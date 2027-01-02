"use client";

/** 🎨 Creative Studio รอบ 3 — โหลด/เขียนแบบร่างและแม่แบบ (ผ่าน API เท่านั้น) */
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import type { StudioDraft } from "@/lib/creative-studio-drafts";
import type { TemplateMeta } from "@/lib/creative-studio-presets";
import { tr } from "@/lib/lang";

export function useDrafts(projectId: string) {
  const [drafts, setDrafts] = useState<StudioDraft[]>([]);
  const [can, setCan] = useState({ edit: false, approve: false, manage: false });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetch(`/api/studio/${projectId}/drafts`);
      const json = await res.json();
      if (!res.ok || json.error) throw new Error(json.error || tr("โหลดแบบร่างไม่สำเร็จ", "Could not load drafts"));
      setDrafts(json.data ?? []);
      setCan(json.can ?? { edit: false, approve: false, manage: false });
    } catch (e) {
      setError((e as Error).message || tr("เกิดข้อผิดพลาดในการโหลดข้อมูล กรุณาลองใหม่", "Could not load the data. Please try again"));
    } finally { setLoading(false); }
  }, [projectId]);
  useEffect(() => { setLoading(true); void reload(); }, [reload]);

  const upsert = useCallback((d: StudioDraft) => setDrafts((list) => {
    const next = list.some((x) => x.id === d.id) ? list.map((x) => (x.id === d.id ? d : x)) : [...list, d];
    return next.sort((a, b) => a.version_no - b.version_no);
  }), []);
  const drop = useCallback((id: string) => setDrafts((list) => list.filter((x) => x.id !== id)), []);
  return { drafts, can, loading, error, reload, upsert, drop };
}

export function useTemplates(brandId: string | null, open: boolean) {
  const [list, setList] = useState<StudioDraft[]>([]);
  /** รอบ 7: ป้ายแม่แบบ (ใช้กี่ครั้ง · มาจากงานไหน · ของต้นทางไว้เติม) */
  const [meta, setMeta] = useState<Record<string, TemplateMeta>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const reload = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const q = !all && brandId ? `?brand_id=${brandId}` : "";
      const res = await apiFetch(`/api/studio/templates${q}`);
      const json = await res.json();
      if (!res.ok || json.error) throw new Error(json.error || tr("โหลดแม่แบบไม่สำเร็จ", "Could not load templates"));
      setList(json.data ?? []); setMeta(json.meta ?? {});
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, [brandId, all]);
  useEffect(() => { if (open) void reload(); }, [open, reload]);
  return { list, setList, meta, loading, error, reload, all, setAll };
}
