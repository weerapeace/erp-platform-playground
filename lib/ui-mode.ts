"use client";
/**
 * 🌙 โหมดสว่าง / มืด (ของกลาง · ui-mode) — เจ้าของเลือก 2026-12-16 (แบบ B น้ำเงินกลางคืน + ข้อเสนอ 1-6)
 *
 *   useUiMode(area)        = ค่าที่ผู้ใช้เลือกของพื้นที่นั้น (สว่าง / มืด / ตามเครื่อง) · จำรายคนใน user_ui_prefs key "ui_mode"
 *                            (เก็บเป็น { [area]: mode } แถวเดียวต่อคน → ตามไปทุกเครื่อง · localStorage กันกระพริบตอนเปิด)
 *   useUiDarkScope(dark)   = ขณะหน้านี้เปิดอยู่ ตั้ง <html data-ui-mode="dark"> (ป๊อปอัป/เมนูข้าง/แถบบนมืดตาม · ปิดหน้า = คืนค่าเดิม)
 *   สี: ตัวแปร --ui-* ใน app/ui-mode.css · คู่มือ docs/ui-mode.md
 *   ทำโหมดมืดทั้ง ERP ภายหลัง = ใช้ area "erp" + เรียก useUiDarkScope ที่เชลล์ (ไม่ต้องทำระบบใหม่)
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/components/auth";
import { apiFetch } from "@/lib/api";

export type UiModePref = "light" | "dark" | "system";
const PREF_KEY = "ui_mode";
const LS_KEY = "erp-ui-mode";
const EVT = "erp:ui-mode";
const isPref = (v: unknown): v is UiModePref => v === "light" || v === "dark" || v === "system";

let cache: Record<string, UiModePref> | undefined;
let loading: Promise<void> | null = null;

function readLocal(): Record<string, UiModePref> {
  try { const v = JSON.parse(localStorage.getItem(LS_KEY) || "{}"); return v && typeof v === "object" ? v : {}; } catch { return {}; }
}
function writeLocal(v: Record<string, UiModePref>) { try { localStorage.setItem(LS_KEY, JSON.stringify(v)); } catch { /* ไม่เป็นไร */ } }

/** เครื่องตั้งโหมดมืดไว้ไหม (ติดตามตอนเปลี่ยน) */
function useSystemDark(): boolean {
  return useSyncExternalStore(
    (cb) => { const m = window.matchMedia("(prefers-color-scheme: dark)"); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); },
    () => window.matchMedia("(prefers-color-scheme: dark)").matches,
    () => false,
  );
}

/** ค่าโหมดของพื้นที่ (area) · fallback = ค่าเริ่มต้นเมื่อยังไม่เคยเลือก */
export function useUiMode(area: string, fallback: UiModePref = "light"): { pref: UiModePref; dark: boolean; setPref: (p: UiModePref) => void } {
  const { user } = useAuth();
  const [all, setAll] = useState<Record<string, UiModePref>>(() => cache ?? (typeof window === "undefined" ? {} : readLocal()));
  const sysDark = useSystemDark();

  useEffect(() => {
    const on = () => setAll({ ...(cache ?? readLocal()) });
    window.addEventListener(EVT, on);
    if (cache === undefined && user) {
      loading ??= apiFetch(`/api/user-prefs?key=${PREF_KEY}`).then((r) => (r.ok ? r.json() : null))
        .then((j: { value?: unknown } | null) => {
          const v = j?.value && typeof j.value === "object" ? (j.value as Record<string, unknown>) : {};
          cache = Object.fromEntries(Object.entries(v).filter(([, m]) => isPref(m))) as Record<string, UiModePref>;
          writeLocal(cache);
        })
        .catch(() => { cache = cache ?? readLocal(); })
        .finally(() => { window.dispatchEvent(new Event(EVT)); });
    } else if (cache !== undefined) on();
    return () => window.removeEventListener(EVT, on);
  }, [user]);

  const setPref = useCallback((p: UiModePref) => {
    cache = { ...(cache ?? readLocal()), [area]: p };
    writeLocal(cache);
    window.dispatchEvent(new Event(EVT));
    void apiFetch("/api/user-prefs", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: PREF_KEY, value: cache }) }).catch(() => {});
  }, [area]);

  const pref = all[area] ?? fallback;
  return { pref, dark: pref === "dark" || (pref === "system" && sysDark), setPref };
}

/** ขณะหน้านี้เปิดอยู่และ dark=true → <html data-ui-mode="dark"> (ปิดหน้า/สลับกลับ = เอาออก) */
export function useUiDarkScope(dark: boolean) {
  useEffect(() => {
    if (!dark) return;
    const html = document.documentElement;
    const before = html.dataset.uiMode;
    html.dataset.uiMode = "dark";
    return () => { if (before) html.dataset.uiMode = before; else delete html.dataset.uiMode; };
  }, [dark]);
}
