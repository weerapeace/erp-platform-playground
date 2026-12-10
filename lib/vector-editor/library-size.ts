/**
 * Vector Editor — ขนาดชิ้นงานที่ส่งออก → การ์ดลายในคลัง (assets.sizes) · 2026-12-10
 *   หน้าจัดเรียงงานพิมพ์/งานเรียงพิมพ์ใช้ขนาดจากการ์ด — ส่งออกแล้วต้องมีขนาดเลย ไม่ต้องพิมพ์เองทีละลาย
 *   หน่วย cm (การ์ดในคลังใช้ cm ทั้งหมด · เช็กฐานข้อมูล 2026-12-10: 362/362) · ทศนิยม 2 ตำแหน่ง (0.1 มม.)
 *   ขนาดเดิมเก็บไว้ทุกตัว · ขนาดนี้มีแล้ว (ปัดแล้วตรงกัน ไม่สนหน่วยที่เก็บ) = ไม่เพิ่มซ้ำ · ป้าย "ขนาด #N" ตามแบบเดิม
 */
import type { AssetSize } from "@/app/api/assets/shared";

const TO_CM: Record<AssetSize["unit"], number | null> = { cm: 1, mm: 0.1, in: 2.54, px: null };
const r2 = (n: number) => Math.round(n * 100) / 100;

/** มม. → ขนาดการ์ด (cm) · ขนาดใช้ไม่ได้ = null */
export function sizeFromMm(wMm: number, hMm: number): { w: number; h: number } | null {
  if (!(wMm > 0) || !(hMm > 0) || !Number.isFinite(wMm) || !Number.isFinite(hMm)) return null;
  return { w: r2(wMm / 10), h: r2(hMm / 10) };
}

/** ใส่ขนาด (cm) ต่อท้าย ถ้ายังไม่มีขนาดนี้ → { sizes, added } (มีแล้ว = added null · sizes เดิม) */
export function addExportSize(existing: AssetSize[], cm: { w: number; h: number }): { sizes: AssetSize[]; added: AssetSize | null } {
  const same = existing.some((s) => {
    const k = TO_CM[s.unit];
    return k != null && s.w != null && s.h != null && r2(s.w * k) === cm.w && r2(s.h * k) === cm.h;
  });
  if (same) return { sizes: existing, added: null };
  const added: AssetSize = { label: `ขนาด #${existing.length + 1}`, w: cm.w, h: cm.h, unit: "cm" };
  return { sizes: [...existing, added], added };
}
