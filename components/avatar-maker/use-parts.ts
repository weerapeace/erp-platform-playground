"use client";
/**
 * โหลดคลังชิ้นส่วน (ตาราง avatar_parts ผ่าน /api/avatar-parts) — จำไว้ทั้งหน้า ไม่โหลดซ้ำ
 *   extra = ชิ้นที่อนุมัติแล้ว (ส่งให้ AvatarMaker / AvatarView / normalizeAvatar)
 *   rows  = แถวที่เห็นได้ (อนุมัติแล้ว + ที่ฉันส่ง · scope manage = ทุกสถานะ)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { cleanHiddenBuiltins, rowToExtra, setAvatarHiddenBuiltins, type AvatarExtraPart, type AvatarPartRow } from "@/lib/avatar-parts";

type Res = { rows: AvatarPartRow[]; canManage: boolean; hidden: string[] };
const cache = new Map<string, Promise<Res>>();
function fetchParts(scope: "use" | "manage"): Promise<Res> {
  let p = cache.get(scope);
  if (!p) {
    p = apiFetch(`/api/avatar-parts${scope === "manage" ? "?scope=manage" : ""}`).then(async (r) => {
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || "load failed");
      // ชิ้นตั้งต้นที่ซ่อน → ทุกตัวเลือกในหน้า (avatarOptions ติด hid) · คนที่ใส่อยู่ยังวาดได้
      const hidden = cleanHiddenBuiltins(j.hidden_builtin); setAvatarHiddenBuiltins(hidden);
      return { rows: (j.data ?? []) as AvatarPartRow[], canManage: !!j.can_manage, hidden };
    });
    p.catch(() => cache.delete(scope));
    cache.set(scope, p);
  }
  return p;
}
/** ทุกจุดในหน้าที่ใช้คลังชิ้นส่วน โหลดใหม่พร้อมกัน (เช่น อนุมัติชิ้นใหม่แล้ว แท็บชุดตามแผนก/ตัวแต่งตัวละครเห็นทันที) */
const listeners = new Set<() => void>();
export function clearAvatarPartsCache() { cache.clear(); listeners.forEach((f) => f()); }

export function useAvatarParts(scope: "use" | "manage" = "use") {
  const [state, setState] = useState<{ rows: AvatarPartRow[]; canManage: boolean; hidden: string[]; loading: boolean; error: string | null }>({ rows: [], canManage: false, hidden: [], loading: true, error: null });
  const load = useCallback((fresh = false) => {
    if (fresh) { clearAvatarPartsCache(); return; }   // clear แจ้งทุกจุด (รวมจุดนี้) ให้โหลดใหม่
    setState((s) => ({ ...s, loading: true }));
    fetchParts(scope).then((r) => setState({ ...r, loading: false, error: null }))
      .catch((e) => setState((s) => ({ ...s, loading: false, error: e instanceof Error ? e.message : String(e) })));
  }, [scope]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { const f = () => load(); listeners.add(f); return () => { listeners.delete(f); }; }, [load]);
  const extra: AvatarExtraPart[] = useMemo(() => state.rows.filter((r) => r.status === "approved").map(rowToExtra), [state.rows]);
  return { ...state, extra, reload: () => load(true) };
}
