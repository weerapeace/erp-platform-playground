"use client";

/**
 * useFabricCalcDefaults — โหลด "ค่าตั้งผ้า" ชุดเดียวกับแอปคำนวณผ้า (ของกลาง · เจ้าของสั่ง 2026-12-21)
 *   ระบบ ← บริษัท (ui_config fabric_calc_defaults · แก้ได้ถ้ามีสิทธิ์ products.edit) ← ของฉัน (user pref)
 *   ใช้ที่: /fabric-calc · ป๊อป "คำนวณจำนวนผ้า" ในใบออกแบบ · คิดเร็ว · ใบพิมพ์แพทเทิร์น
 *   สูตร/ชั้นค่า = lib/fabric-calc-defaults.ts
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useUserPref } from "@/lib/use-user-pref";
import {
  FABRIC_CALC_COMPANY_KEY, FABRIC_CALC_MINE_KEY, FABRIC_PANEL_LEGACY_KEY,
  cleanFabricDefaults, fabricDefaultsSource, mergeFabricDefaults,
  type FabricCalcDefaults, type PanelLegacy,
} from "@/lib/fabric-calc-defaults";

const parseLegacy = (v: unknown): PanelLegacy | null => {
  const o = v as Partial<PanelLegacy> | null;
  return o && typeof o.max === "number" ? { on: !!o.on, max: o.max, edge: Number(o.edge) || 0 } : null;
};

// ค่าบริษัทโหลดครั้งเดียวต่อหน้า (หลายจุดในหน้าเดียวใช้พร้อมกันได้)
let companyCache: Promise<Partial<FabricCalcDefaults>> | null = null;
function loadCompany(): Promise<Partial<FabricCalcDefaults>> {
  if (!companyCache) {
    companyCache = apiFetch(`/api/ui-config?key=${FABRIC_CALC_COMPANY_KEY}`, { cache: "no-store" })
      .then((r) => r.json()).then((j) => cleanFabricDefaults(j.value) ?? {})
      .catch(() => { companyCache = null; return {}; });
  }
  return companyCache;
}

export type FabricDefaultsState = {
  /** ค่าที่ใช้จริง (รวมชั้นแล้ว) */
  effective: FabricCalcDefaults;
  company: Partial<FabricCalcDefaults> | null;   // null = ยังโหลดไม่เสร็จ
  mine: Partial<FabricCalcDefaults>;
  loaded: boolean;
  source: "mine" | "company" | "system";
  saveMine: (v: Partial<FabricCalcDefaults>) => void;
  /** ตั้งค่าของบริษัท · คืนข้อความผิดพลาด (null = สำเร็จ) */
  putCompany: (v: Partial<FabricCalcDefaults>) => Promise<string | null>;
};

export function useFabricCalcDefaults(): FabricDefaultsState {
  const [mine, saveMine] = useUserPref<Partial<FabricCalcDefaults>>(FABRIC_CALC_MINE_KEY, {}, cleanFabricDefaults);
  const [legacy] = useUserPref<PanelLegacy>(FABRIC_PANEL_LEGACY_KEY, { on: false, max: 100, edge: 1.5 }, parseLegacy);
  const [company, setCompany] = useState<Partial<FabricCalcDefaults> | null>(null);
  useEffect(() => {
    let alive = true;
    void loadCompany().then((v) => { if (alive) setCompany(v); });
    return () => { alive = false; };
  }, []);
  const putCompany = useCallback(async (v: Partial<FabricCalcDefaults>) => {
    const r = await apiFetch("/api/ui-config", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: FABRIC_CALC_COMPANY_KEY, value: v }) })
      .then((x) => x.json()).catch(() => ({ error: "save_failed" }));
    if (r.error) return String(r.error);
    companyCache = Promise.resolve(v);
    setCompany(v);
    return null;
  }, []);
  const effective = useMemo(() => mergeFabricDefaults(company, mine, legacy), [company, mine, legacy]);
  return { effective, company, mine, loaded: company !== null, source: fabricDefaultsSource(company, mine), saveMine, putCompany };
}
