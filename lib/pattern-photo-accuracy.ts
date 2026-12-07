/**
 * 🎯 ทดสอบความแม่นของการวัดแพตเทิร์นจากรูป (สเปก BOM §5 · เจ้าของเลือก 2026-12-07 ข้อเสนอ 5) — สูตรบริสุทธิ์
 *   วัดชิ้นที่รู้ขนาดจริง (วัดด้วยไม้บรรทัด) → เทียบกับที่ระบบวัดได้ → เก็บผลแยกตามชนิด reference
 *   → สรุปค่าคลาด + เกณฑ์ที่แนะนำ ให้ตั้ง "คลาดได้ไม่เกิน" จากของจริง (ไม่เดาเอง)
 *   เก็บที่ ui_config key `pattern_photo_accuracy` ({ tests, tol }) ผ่าน /api/ui-config (แก้ได้ = products.edit · มี audit)
 *
 * ใช้ที่: components/pattern-studio/marker-panel · เทสต์ lib/__tests__/pattern-photo-accuracy.test.ts
 */
import type { Shape } from "@/lib/pattern-shape";
import type { RefKind } from "@/lib/pattern-markers";

export const ACC_KEY = "pattern_photo_accuracy";
export type AccKind = RefKind | "manual";
export const ACC_KIND_LABEL: Record<AccKind, string> = { a4: "แผ่น A4", a3: "แผ่น A3", card: "การ์ด 10×10", manual: "คลิก 4 มุมเอง" };
export type AccTest = { id: string; at: string; by: string | null; kind: AccKind; realL: number; realS: number; gotL: number; gotS: number; errMm: number; pxPerMm: number; lens: boolean; note?: string };
export type AccStore = { tests: AccTest[]; tol: Partial<Record<AccKind, number>> };

const KINDS: AccKind[] = ["a4", "a3", "card", "manual"];
const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
export function cleanAcc(raw: unknown): AccStore {
  const o = (raw && typeof raw === "object" ? raw : {}) as { tests?: unknown; tol?: unknown };
  const tests = (Array.isArray(o.tests) ? o.tests : []).flatMap((t): AccTest[] => {
    const r = t as Record<string, unknown>;
    if (!r || typeof r.id !== "string" || !KINDS.includes(r.kind as AccKind)) return [];
    return [{ id: r.id, at: String(r.at ?? ""), by: r.by ? String(r.by) : null, kind: r.kind as AccKind, realL: n(r.realL), realS: n(r.realS), gotL: n(r.gotL), gotS: n(r.gotS), errMm: n(r.errMm), pxPerMm: n(r.pxPerMm), lens: !!r.lens, ...(r.note ? { note: String(r.note).slice(0, 200) } : {}) }];
  }).slice(-300);
  const tol: AccStore["tol"] = {};
  if (o.tol && typeof o.tol === "object") for (const k of KINDS) { const v = n((o.tol as Record<string, unknown>)[k]); if (v > 0 && v < 50) tol[k] = v; }
  return { tests, tol };
}

/** ด้านยาว/ด้านสั้นของชิ้น (กรอบสี่เหลี่ยมเล็กสุดที่หมุนได้ · ซม.) — ไม่ขึ้นกับว่าชิ้นวางเอียงในรูปเท่าไร */
export function pieceSides(sh: Shape | null): [number, number] {
  const N = sh && sh.k === "path" ? sh.nodes : [];
  if (N.length < 3) return [0, 0];
  let best: [number, number] = [0, 0], bestA = Infinity;
  for (let d = 0; d < 180; d += 0.25) {
    const c = Math.cos((d * Math.PI) / 180), s = Math.sin((d * Math.PI) / 180);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const p of N) { const u = p.x * c + p.y * s, v = -p.x * s + p.y * c; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
    const a = u1 - u0, b = v1 - v0;
    if (a * b < bestA) { bestA = a * b; best = a >= b ? [a, b] : [b, a]; }
  }
  return best;
}
/** คลาดมากสุด (มม.) ระหว่างขนาดจริงกับที่วัดได้ */
export const sideErrMm = (realL: number, realS: number, gotL: number, gotS: number): number => {
  const [L, S] = realL >= realS ? [realL, realS] : [realS, realL];
  return Math.round(Math.max(Math.abs(gotL - L), Math.abs(gotS - S)) * 100) / 10;
};

/** สรุปต่อชนิด reference: จำนวน · เฉลี่ย · มากสุด · ค่าที่ 90% ไม่เกิน · เกณฑ์ที่แนะนำ (= 90% × 1.5 ปัดขึ้น 0.1 มม. · อย่างน้อย 0.5) */
export function accSummary(tests: AccTest[]): { kind: AccKind; n: number; mean: number; max: number; p90: number; suggest: number | null }[] {
  return KINDS.map((kind) => {
    const e = tests.filter((t) => t.kind === kind).map((t) => t.errMm).sort((a, b) => a - b);
    if (!e.length) return { kind, n: 0, mean: 0, max: 0, p90: 0, suggest: null };
    const p90 = e[Math.min(e.length - 1, Math.ceil(e.length * 0.9) - 1)];
    return { kind, n: e.length, mean: Math.round((e.reduce((a, v) => a + v, 0) / e.length) * 100) / 100, max: e[e.length - 1], p90,
      suggest: e.length >= 3 ? Math.max(0.5, Math.ceil(p90 * 1.5 * 10) / 10) : null };
  }).filter((r) => r.n > 0);
}
