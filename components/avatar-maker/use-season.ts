"use client";
/**
 * โหลดชุดตามเทศกาล (/api/avatar-parts/seasons · lib/avatar-seasons) — จำไว้ทั้งหน้า ไม่โหลดซ้ำ
 *   active = เทศกาลที่ใช้อยู่ + รอบ (null = ชุดปกติ) · picks = การสุ่มใหม่/เลือกเองรายคนของรอบนี้ (key = รหัสพนักงาน)
 *   useSeasonLook(cfg, …) = ตัวละครที่ใส่ชุดเทศกาลทับแล้ว (ไม่มีเทศกาล = ตัวเดิม)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import type { AvatarConfig, AvatarExtraPart } from "@/lib/avatar-parts";
import { applySeason, normalizeSeasonRow, type ActiveSeason, type AvatarSeason, type AvatarTag, type SeasonPick } from "@/lib/avatar-seasons";

export type SeasonPerson = { id: string; name: string; department_id: string | null; gender: string | null; avatar_config: unknown };
export type SeasonData = {
  tags: AvatarTag[]; seasons: AvatarSeason[]; active: ActiveSeason | null; picks: Record<string, SeasonPick>;
  me: { person_key: string; pick: SeasonPick | null }; canManage: boolean; people?: SeasonPerson[];
};
const EMPTY: SeasonData = { tags: [], seasons: [], active: null, picks: {}, me: { person_key: "", pick: null }, canManage: false };

const cache = new Map<string, Promise<SeasonData>>();
function fetchSeasons(scope: "use" | "manage"): Promise<SeasonData> {
  let p = cache.get(scope);
  if (!p) {
    p = apiFetch(`/api/avatar-parts/seasons${scope === "manage" ? "?scope=manage" : ""}`).then(async (r) => {
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || "load failed");
      const d = j.data ?? {};
      const act = d.active as ActiveSeason | null;
      return {
        tags: (d.tags ?? []) as AvatarTag[], seasons: ((d.seasons ?? []) as Record<string, unknown>[]).map(normalizeSeasonRow),
        active: act ? { season: normalizeSeasonRow(act.season as unknown as Record<string, unknown>), window: act.window } : null,
        picks: (d.picks ?? {}) as Record<string, SeasonPick>, me: d.me ?? EMPTY.me, canManage: !!d.can_manage,
        ...(d.people ? { people: d.people as SeasonPerson[] } : {}),
      };
    });
    p.catch(() => cache.delete(scope));
    cache.set(scope, p);
  }
  return p;
}
const listeners = new Set<() => void>();
/** ทุกจุดในหน้าโหลดเทศกาลใหม่พร้อมกัน (หลังบันทึก/สุ่มใหม่) */
export function clearAvatarSeasonCache() { cache.clear(); listeners.forEach((f) => f()); }

export function useAvatarSeason(scope: "use" | "manage" = "use", enabled = true) {
  const [state, setState] = useState<SeasonData & { loading: boolean; error: string | null }>({ ...EMPTY, loading: true, error: null });
  const load = useCallback((fresh = false) => {
    if (!enabled) return;
    if (fresh) { clearAvatarSeasonCache(); return; }
    setState((s) => ({ ...s, loading: true }));
    fetchSeasons(scope).then((r) => setState({ ...r, loading: false, error: null }))
      .catch((e) => setState((s) => ({ ...s, loading: false, error: e instanceof Error ? e.message : String(e) })));
  }, [scope, enabled]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { const f = () => load(); listeners.add(f); return () => { listeners.delete(f); }; }, [load]);
  return { ...state, reload: () => load(true) };
}

/** ตัวละครของคนหนึ่งคน ใส่ชุดเทศกาลทับ (ไม่มีเทศกาล = ตัวเดิม) */
export function useSeasonLook(cfg: AvatarConfig, extra: AvatarExtraPart[], personKey?: string | null) {
  const s = useAvatarSeason();
  const key = personKey || s.me.person_key;
  const pick = key === s.me.person_key ? s.me.pick : s.picks[key] ?? null;
  const look = useMemo(() => (key ? applySeason(cfg, s.active, { personKey: key, extra, pick }) : cfg), [cfg, s.active, key, extra, pick]);
  return { look, season: s };
}

/** เรียก API เทศกาล · ผิดพลาด = Error ข้อความตามภาษาที่ใช้อยู่ */
export async function callSeasons<T = Record<string, unknown>>(body: Record<string, unknown>): Promise<T> {
  const res = await apiFetch("/api/avatar-parts/seasons", { method: "PATCH", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error(j.error ? tr(j.error, j.error_en || j.error) : tr("บันทึกไม่สำเร็จ", "Couldn't save"));
  return j.data as T;
}
