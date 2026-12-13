"use client";
/**
 * 🧩 โหมดง่าย (Basic mode) ของหน้าดีไซน์แดชบอร์ด + ใบงานออกแบบ (เจ้าของเลือก 2026-12-11 · A + B)
 *   A = แต่ละคนกดสลับ "โหมดง่าย / โหมดเต็ม" เองได้ · จำรายคนที่ user_ui_prefs (key design_basic_mode)
 *   B = ยังไม่เคยเลือกเอง → ตำแหน่ง "พนักงาน" (staff) เริ่มที่โหมดง่าย · ตำแหน่งอื่นเริ่มที่โหมดเต็ม
 *   โหมดง่ายเป็นแค่ "มุมมอง" ของข้อมูลชุดเดิม (ไม่ใช่ระบบที่ 2) — ทุกปุ่มบันทึกผ่าน API เดิม · สิทธิ์เดิมทุกอย่าง
 *   บังคับ (2026-12-13) = มีสิทธิ์ design.basic_only (แอดมินติ๊กตำแหน่งในป๊อป "ตั้งค่าโหมดง่าย") → โหมดง่ายเสมอ ไม่มีปุ่มสลับ · แอดมินไม่ถูกบังคับ
 *   แดชบอร์ดกับป๊อปใบงานใช้ค่าร่วมกัน (cache ในหน่วยความจำ + event) — สลับที่ไหนก็เปลี่ยนตามทั้งคู่
 */
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/auth";
import { apiFetch } from "@/lib/api";
import { isBasicForced, resolveBasicMode } from "@/lib/design-basic-mode-rules";
export { defaultBasicForRole, isBasicForced, resolveBasicMode } from "@/lib/design-basic-mode-rules";

const PREF_KEY = "design_basic_mode";
const LS_KEY = "erp-design-basic-mode";
const EVT = "erp:design-basic-mode";

/** ค่าที่ผู้ใช้เลือกเอง: true/false · null = ยังไม่เคยเลือก (ใช้ค่าเริ่มต้นตามตำแหน่ง) · undefined = ยังไม่โหลด */
let cache: boolean | null | undefined;
let loading: Promise<void> | null = null;

function readLocal(): boolean | null | undefined {
  try { const v = localStorage.getItem(LS_KEY); return v === "1" ? true : v === "0" ? false : undefined; } catch { return undefined; }
}

export function useDesignBasicMode(): { basic: boolean; ready: boolean; forced: boolean; setBasic: (v: boolean) => void } {
  const { user, permsReady, can } = useAuth();
  const forced = isBasicForced(user?.role, permsReady, can("design.basic_only"));
  const [pref, setPref] = useState<boolean | null | undefined>(() => (cache !== undefined ? cache : typeof window === "undefined" ? undefined : readLocal()));
  const [loaded, setLoaded] = useState(cache !== undefined);

  useEffect(() => {
    const on = () => { setPref(cache); setLoaded(true); };
    window.addEventListener(EVT, on);
    if (cache === undefined && user) {
      loading ??= apiFetch(`/api/user-prefs?key=${PREF_KEY}`).then((r) => (r.ok ? r.json() : null))
        .then((j: { value?: unknown } | null) => {
          const v = j?.value;
          cache = typeof v === "boolean" ? v : null;
          try { if (cache === null) localStorage.removeItem(LS_KEY); else localStorage.setItem(LS_KEY, cache ? "1" : "0"); } catch { /* ไม่เป็นไร */ }
        })
        .catch(() => { cache = cache ?? null; })
        .finally(() => { window.dispatchEvent(new Event(EVT)); });
    } else if (cache !== undefined) on();
    return () => window.removeEventListener(EVT, on);
  }, [user]);

  const setBasic = useCallback((v: boolean) => {
    if (forced && !v) return;   // ถูกบังคับโหมดง่าย → สลับไปโหมดเต็มไม่ได้
    cache = v;
    try { localStorage.setItem(LS_KEY, v ? "1" : "0"); } catch { /* ไม่เป็นไร */ }
    window.dispatchEvent(new Event(EVT));
    void apiFetch("/api/user-prefs", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: PREF_KEY, value: v }) }).catch(() => {});
  }, [forced]);

  return { basic: forced || resolveBasicMode(pref, user?.role), ready: loaded || typeof pref === "boolean", forced, setBasic };
}
