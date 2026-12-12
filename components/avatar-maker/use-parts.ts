"use client";
/**
 * โหลดคลังชิ้นส่วน (ตาราง avatar_parts ผ่าน /api/avatar-parts) — จำไว้ทั้งหน้า ไม่โหลดซ้ำ
 *   extra = ชิ้นที่อนุมัติแล้ว (ส่งให้ AvatarMaker / AvatarView / normalizeAvatar)
 *   rows  = แถวที่เห็นได้ (อนุมัติแล้ว + ที่ฉันส่ง · scope manage = ทุกสถานะ)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { rowToExtra, type AvatarExtraPart, type AvatarPartRow } from "@/lib/avatar-parts";

type Res = { rows: AvatarPartRow[]; canManage: boolean };
const cache = new Map<string, Promise<Res>>();
function fetchParts(scope: "use" | "manage"): Promise<Res> {
  let p = cache.get(scope);
  if (!p) {
    p = apiFetch(`/api/avatar-parts${scope === "manage" ? "?scope=manage" : ""}`).then(async (r) => {
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || "load failed");
      return { rows: (j.data ?? []) as AvatarPartRow[], canManage: !!j.can_manage };
    });
    p.catch(() => cache.delete(scope));
    cache.set(scope, p);
  }
  return p;
}
export function clearAvatarPartsCache() { cache.clear(); }

export function useAvatarParts(scope: "use" | "manage" = "use") {
  const [state, setState] = useState<{ rows: AvatarPartRow[]; canManage: boolean; loading: boolean; error: string | null }>({ rows: [], canManage: false, loading: true, error: null });
  const load = useCallback((fresh = false) => {
    if (fresh) clearAvatarPartsCache();
    setState((s) => ({ ...s, loading: true }));
    fetchParts(scope).then((r) => setState({ ...r, loading: false, error: null }))
      .catch((e) => setState((s) => ({ ...s, loading: false, error: e instanceof Error ? e.message : String(e) })));
  }, [scope]);
  useEffect(() => { load(); }, [load]);
  const extra: AvatarExtraPart[] = useMemo(() => state.rows.filter((r) => r.status === "approved").map(rowToExtra), [state.rows]);
  return { ...state, extra, reload: () => load(true) };
}
