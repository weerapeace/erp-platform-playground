/**
 * 💸 ราคาผิดปกติบนร้าน — pure (มีเทสต์) · มิติ "ราคาผิดปกติ" ในเช็กข้ามร้าน + สรุปทุกเช้า (cron platform-cross-daily)
 * เจ้าของเลือก 2026-12-01 (ข้อ 1-4): ต่ำกว่าขั้นต่ำ · ต่ำกว่าราคาระบบเกิน % · ราคาแต่ละร้านต่างกันเกิน % · ต่ำกว่าทุน (เฉพาะคนมีสิทธิ์ดูต้นทุน)
 * ราคาที่ใช้ = ราคาที่ลูกค้าจ่ายบนร้าน (ราคาโปรถ้ามี ไม่งั้นราคาปกติ) · ระบบแค่เตือน ไม่แก้ราคาบนร้านเอง
 * เกณฑ์เก็บใน ui_config `platform_price_alert_rules` (หน้าเช็กข้ามร้าน › ตั้งเกณฑ์)
 */

export type PriceRules = { min_price: number; below_sys_pct: number; spread_pct: number };
export const PRICE_RULES_KEY = "platform_price_alert_rules";
export const DEFAULT_PRICE_RULES: PriceRules = { min_price: 50, below_sys_pct: 30, spread_pct: 20 };

const clampNum = (v: unknown, lo: number, hi: number, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
/** อ่านเกณฑ์จากฐานข้อมูล (ค่าพัง/ไม่มี = ค่าเริ่มต้น) · 0 = ปิดเกณฑ์นั้น */
export function normalizePriceRules(v: unknown): PriceRules {
  const r = (v ?? {}) as Record<string, unknown>;
  return {
    min_price: clampNum(r.min_price, 0, 100000, DEFAULT_PRICE_RULES.min_price),
    below_sys_pct: clampNum(r.below_sys_pct, 0, 95, DEFAULT_PRICE_RULES.below_sys_pct),
    spread_pct: clampNum(r.spread_pct, 0, 500, DEFAULT_PRICE_RULES.spread_pct),
  };
}

export type PriceAlertKind = "min" | "sys" | "cost" | "spread";
export type PriceAlert = { k: PriceAlertKind; tone: "danger" | "warning"; text: string };
/** ตัวเลือก 1 ตัวบนร้าน: ราคาที่ลูกค้าจ่าย · ราคาขายในระบบของ SKU นั้น · ทุน (null = ไม่รู้/ไม่มีสิทธิ์) */
export type PricedVariant = { pay: number | null; sys: number | null; cost: number | null };

const baht = (n: number) => `฿${Math.round(n).toLocaleString()}`;

/** เตือนรายช่อง (ร้าน 1 ร้าน) จากตัวเลือกบนร้าน · ไม่มีรายการตัวเลือก = ใช้ราคาช่อง (vars ตัวเดียว) */
export function cellPriceAlerts(vars: readonly PricedVariant[], rules: PriceRules): PriceAlert[] {
  const priced = vars.filter((v): v is PricedVariant & { pay: number } => v.pay != null && v.pay > 0);
  if (!priced.length) return [];
  const out: PriceAlert[] = [];
  const nMin = rules.min_price > 0 ? priced.filter((v) => v.pay < rules.min_price).length : 0;
  if (nMin) out.push({ k: "min", tone: "danger", text: `ต่ำกว่าขั้นต่ำ ${baht(rules.min_price)}${priced.length > 1 ? ` (${nMin} ตัวเลือก)` : ""}` });
  if (rules.below_sys_pct > 0) {
    const low = priced.filter((v) => v.sys != null && v.sys > 0 && v.pay < v.sys * (1 - rules.below_sys_pct / 100));
    if (low.length) {
      const worst = Math.max(...low.map((v) => Math.round((1 - v.pay / (v.sys as number)) * 100)));
      out.push({ k: "sys", tone: "warning", text: `ต่ำกว่าระบบ ${worst}%${priced.length > 1 ? ` (${low.length} ตัวเลือก)` : ""}` });
    }
  }
  const nCost = priced.filter((v) => v.cost != null && v.cost > 0 && v.pay < v.cost).length;
  if (nCost) out.push({ k: "cost", tone: "danger", text: `ต่ำกว่าทุน${priced.length > 1 ? ` (${nCost} ตัวเลือก)` : ""}` });
  return out;
}

/** ราคาต่ำสุดที่ลูกค้าจ่ายของช่อง (ไว้เทียบข้ามร้าน) */
export const lowestPay = (vars: readonly PricedVariant[]): number | null => {
  const ps = vars.map((v) => v.pay).filter((p): p is number => p != null && p > 0);
  return ps.length ? Math.min(...ps) : null;
};

/** ร้านที่ราคาต่ำกว่าร้านที่แพงสุดเกิน spread_pct% (เทียบราคาต่ำสุดของแต่ละร้าน) → ร้าน → ป้าย */
export function spreadAlerts(lowestByShop: Readonly<Record<string, number | null>>, rules: PriceRules): Record<string, PriceAlert> {
  if (rules.spread_pct <= 0) return {};
  const entries = Object.entries(lowestByShop).filter((e): e is [string, number] => e[1] != null && e[1] > 0);
  if (entries.length < 2) return {};
  const max = Math.max(...entries.map(([, p]) => p));
  const out: Record<string, PriceAlert> = {};
  for (const [code, p] of entries) {
    const pct = Math.round((1 - p / max) * 100);
    if (pct > rules.spread_pct) out[code] = { k: "spread", tone: "warning", text: `ถูกกว่าร้านอื่น ${pct}%` };
  }
  return out;
}
