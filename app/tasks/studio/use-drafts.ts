"use client";

/** 🎨 Creative Studio รอบ 3 — โหลด/เขียนแบบร่างและแม่แบบ (ผ่าน API เท่านั้น) */
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import type { StudioDraft } from "@/lib/creative-studio-drafts";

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
      if (!res.ok || json.error) throw new Error(json.error || "โหลดแบบร่างไม่สำเร็จ");
      setDrafts(json.data ?? []);
      setCan(json.can ?? { edit: false, approve: false, manage: false });
    } catch (e) {
      setError((e as Error).message || "เกิดข้อผิดพลาดในการโหลดข้อมูล กรุณาลองใหม่");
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
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const reload = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const q = !all && brandId ? `?brand_id=${brandId}` : "";
      const res = await apiFetch(`/api/studio/templates${q}`);
      const json = await res.json();
      if (!res.ok || json.error) throw new Error(json.error || "โหลดแม่แบบไม่สำเร็จ");
      setList(json.data ?? []);
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, [brandId, all]);
  useEffect(() => { if (open) void reload(); }, [open, reload]);
  return { list, setList, loading, error, reload, all, setAll };
}
