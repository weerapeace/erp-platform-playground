/**
 * 📐 ไฟล์แพทเทิร์น .dxf → แถวขนาดชิ้นของตีราคา (ไม่มีหน้าจอ) — เจ้าของขอ 2026-12-23
 *   ตัวอ่านไฟล์ = ของกลาง lib/pattern-dxf-import (ตัวเดียวกับสตูดิโอแพทเทิร์น) · รวมชิ้นเหมือนกัน/ตั้งชื่อ = lib/pattern-import-assist
 *   ขนาด = กรอบสี่เหลี่ยมที่ครอบชิ้น (บรรทัดตีราคาคิดจากกว้าง × ยาว) → ชิ้นโค้ง/เฉียงได้พื้นที่มากกว่าชิ้นจริง
 *   เผื่อเย็บ: ชิ้นที่มีทั้งเส้นตัดและเส้นเย็บเลือกได้ว่ารวมหรือไม่ · ชิ้นที่มีเส้นเดียว ไม่รู้ระยะเผื่อ → ใช้ขนาดตามเส้นในไฟล์เสมอ
 * ใช้ที่: components/design-sheet-detail/note-dims-modal.tsx · เทสต์ lib/__tests__/cost-dxf.test.ts · คู่มือ docs/cost-dxf-import.md
 */
import type { DxfPiece } from "@/lib/pattern-dxf-import";
import { autoNames, groupIdentical, guessPieceTypes } from "@/lib/pattern-import-assist";
import type { NoteDimRow } from "@/lib/note-dims";

export const COST_DXF_MAX_BYTES = 8 * 1024 * 1024;

/** pieces = ลำดับชิ้นในไฟล์ที่รวมอยู่ในแถวนี้ (ตรงกับเลขบนภาพตัวอย่าง − 1) */
export type DxfCostRow = NoteDimRow & { pieces: number[] };

const r1 = (v: number) => Math.round(v * 10) / 10;

/** กว้าง × ยาว (ซม.) ของชิ้น · withAllow = บวกเผื่อเย็บ 2 ข้าง */
export function dxfPieceSize(p: Pick<DxfPiece, "w" | "h" | "allow">, withAllow: boolean): { w: number; h: number } {
  const a = withAllow ? p.allow * 2 : 0;
  return { w: r1(p.w + a), h: r1(p.h + a) };
}

/** ชื่อที่โปรแกรมตั้งให้เอง ("Pattern_31621", "P12", เลขล้วน) ไม่ช่วยให้รู้ว่าชิ้นไหน → ใช้ชื่อตามชนิดชิ้นแทน */
const isAutoName = (s: string) => !s.trim() || /^(pattern|piece|block|p)?[\s_-]*\d+([\s_-]*[a-z0-9]{1,3})?$/i.test(s.trim());

function joinNames(names: string[], lang: "th" | "en"): string {
  const uniq = [...new Set(names)];
  if (uniq.length <= 2) return uniq.join(" / ");
  return `${uniq[0]} ${lang === "th" ? `และอีก ${uniq.length - 1}` : `+${uniq.length - 1} more`}`;
}

/** ชิ้นจากไฟล์ → แถวให้ตรวจ · merge = รวมชิ้นที่เส้นรอบเหมือนกัน (รวมกลับซ้าย-ขวา) วัสดุและเผื่อเย็บเดียวกัน เป็นแถวเดียว */
export function dxfCostRows(pieces: DxfPiece[], opts: { withAllow: boolean; merge: boolean; lang?: "th" | "en" }): DxfCostRow[] {
  const lang = opts.lang ?? "th";
  const auto = autoNames(guessPieceTypes(pieces), lang);
  const nameOf = (i: number) => (isAutoName(pieces[i].name) ? auto[i] : pieces[i].name.trim());
  const rowOf = new Map<number, number[]>();   // ชิ้นแรกของแถว → ชิ้นทั้งหมดในแถว
  const placed = new Set<number>();
  if (opts.merge) {
    for (const g of groupIdentical(pieces)) {
      const sub = new Map<string, number[]>();
      for (const m of g.members) { const k = `${pieces[m].material ?? ""}|${pieces[m].allow}`; sub.set(k, [...(sub.get(k) ?? []), m]); }
      for (const ms of sub.values()) { ms.sort((a, b) => a - b); rowOf.set(ms[0], ms); ms.forEach((m) => placed.add(m)); }
    }
  }
  pieces.forEach((_, i) => { if (!placed.has(i)) rowOf.set(i, [i]); });
  return [...rowOf.entries()].sort((a, b) => a[0] - b[0]).map(([first, ms]) => ({
    group: pieces[first].material ?? "", name: joinNames(ms.map(nameOf), lang).slice(0, 60),
    ...dxfPieceSize(pieces[first], opts.withAllow),
    qty: Math.min(999, ms.reduce((s, m) => s + pieces[m].count, 0)), unsure: false, pieces: ms,
  }));
}

/** ขนาดดูผิดปกติสำหรับกระเป๋า (ชิ้นใหญ่สุดเกิน 3 เมตร หรือไม่ถึง 3 ซม.) = หน่วยในไฟล์น่าจะไม่ตรง */
export function dxfUnitLooksOff(pieces: Pick<DxfPiece, "w" | "h">[]): boolean {
  const m = pieces.reduce((x, p) => Math.max(x, p.w, p.h), 0);
  return m > 300 || m < 3;
}

/** มีชิ้นที่รู้ระยะเผื่อเย็บไหม (ไม่มี = ปุ่มรวม/ไม่รวมไม่มีผล) */
export const dxfHasAllow = (pieces: Pick<DxfPiece, "allow">[]) => pieces.some((p) => p.allow > 0);
