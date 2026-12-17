/**
 * วาด "ของเต็มชั้น" ในช่องชั้นวาง (2026-12-17 · ข้อมูล lib/warehouse-fill)
 *   ม้วน = ทรงกระบอกแบบ instancing (StageRoll) · ของแบน/กระสอบ/พาเลท/ราว = กล่อง (StageBox)
 *   slot = กรอบช่องในผัง (x,y,w,d) · z0 = พื้นช่อง (บนกล่องจริงถ้ามี) · top = ใต้แผ่นชั้นถัดไป · along = ชั้นยาวตามแกน x
 */
import type { StageBox, StageRoll } from "./engine";
import { fillColor, rollScale, type WhFillSpec } from "@/lib/warehouse-fill";

type Slot = { x: number; y: number; w: number; d: number; z0: number; top: number; along: boolean };
type Meta = { pick?: string; dragId?: string; op: number; stockM?: number | null };

export function drawFillSlot(s: WhFillSpec, slot: Slot, boxes: StageBox[], rolls: StageRoll[], m: Meta) {
  const room = slot.top - slot.z0;
  if (room < 0.04) return;
  const L = slot.along ? slot.w : slot.d, D = slot.along ? slot.d : slot.w;   // ยาวตามชั้น / ลึก
  const at = (u: number, v: number) => (slot.along ? { x: slot.x + u, y: slot.y + v } : { x: slot.x + v, y: slot.y + u });
  const base = { pick: m.pick, dragId: m.dragId, opacity: m.op };
  const max = s.n ?? Infinity;
  let i = 0;
  const box = (u: number, v: number, z: number, lu: number, dv: number, h: number, color: string, edges = true) => {
    const p = at(u, v);
    boxes.push({ ...p, z, w: slot.along ? lu : dv, d: slot.along ? dv : lu, h, color, edges, ...base });
  };

  if (s.kind === "fabric" || s.kind === "leather") {
    // ม้วนนอนขวางชั้น (แกนตามความลึก) เรียงตามความยาว · ซ้อนได้ถ้าสูงพอ
    const { k, low } = rollScale(s, m.stockM);
    const r0 = Math.min(s.kind === "leather" ? 0.15 : 0.12, room / 2 * 0.95, L / 2);
    const r = r0 * k, len = D * 0.92;
    const per = Math.max(1, Math.floor(L / (r0 * 2))), layers = Math.max(1, Math.min(3, Math.floor(room / (r0 * 2))));
    for (let ly = 0; ly < layers && i < max; ly++) for (let c = 0; c < per && i < max; c++, i++) {
      const p = at((c + 0.5) * (L / per), D / 2);
      rolls.push({ ...p, z: slot.z0 + r0 * (ly * 2 + 1) - (r0 - r), r, len, axis: slot.along ? "y" : "x", color: fillColor(s, i), warn: low, ...base });
    }
    return;
  }
  if (s.kind === "webbing") {
    // ม้วนแบน (แกนตั้ง) ซ้อนเป็นตั้ง เรียงตามยาว × ลึก
    const { k, low } = rollScale(s, m.stockM);
    const r0 = Math.min(0.09, L / 2, D / 2), t = 0.05, r = r0 * k;
    const cu = Math.max(1, Math.floor(L / (r0 * 2.1))), cv = Math.max(1, Math.floor(D / (r0 * 2.1))), st = Math.max(1, Math.floor((room * 0.85) / t));
    for (let h = 0; h < st && i < max; h++) for (let a = 0; a < cu && i < max; a++) for (let b = 0; b < cv && i < max; b++, i++) {
      const p = at((a + 0.5) * (L / cu), (b + 0.5) * (D / cv));
      rolls.push({ ...p, z: slot.z0 + t * (h + 0.5), r, len: t * 0.92, axis: "z", color: fillColor(s, i), warn: low, ...base });
    }
    return;
  }
  if (s.kind === "zip") {
    // แกนม้วนซิปเล็ก ตั้งเรียงเป็นตาราง
    const r = Math.min(0.045, L / 2, D / 2), h = Math.min(0.1, room * 0.8);
    const cu = Math.max(1, Math.floor(L / (r * 2.4))), cv = Math.max(1, Math.floor(D / (r * 2.4)));
    for (let a = 0; a < cu && i < max; a++) for (let b = 0; b < cv && i < max; b++, i++) {
      const p = at((a + 0.5) * (L / cu), (b + 0.5) * (D / cv));
      rolls.push({ ...p, z: slot.z0 + h / 2, r, len: h, axis: "z", color: fillColor(s, i), ...base });
    }
    return;
  }
  if (s.kind === "foam") {
    const t = 0.04, n = Math.max(1, Math.floor((room * 0.85) / t));
    for (let h = 0; h < n && i < max; h++, i++) box(L * 0.04, D * 0.04, slot.z0 + h * t, L * 0.92, D * 0.92, t * 0.96, fillColor(s, i), h === n - 1);
    return;
  }
  if (s.kind === "sack") {
    const lu = Math.min(0.5, L), dv = Math.min(0.4, D), h = Math.min(0.28, room * 0.9);
    const cu = Math.max(1, Math.floor(L / lu)), cv = Math.max(1, Math.floor(D / dv)), st = Math.max(1, Math.min(3, Math.floor((room * 0.95) / h)));
    for (let z = 0; z < st && i < max; z++) for (let a = 0; a < cu && i < max; a++) for (let b = 0; b < cv && i < max; b++, i++)
      box(a * (L / cu) + 0.02, b * (D / cv) + 0.02, slot.z0 + z * h, L / cu - 0.04, D / cv - 0.04, h * 0.94, fillColor(s, i));
    return;
  }
  if (s.kind === "pallet") {
    const ph = Math.min(0.14, room * 0.3);
    box(L * 0.03, D * 0.03, slot.z0, L * 0.94, D * 0.94, ph, "#B98B57");
    const n = s.n ?? 1;
    for (let a = 0; a < n; a++) box(L * 0.06 + a * (L * 0.88 / n), D * 0.08, slot.z0 + ph, L * 0.88 / n - 0.02, D * 0.84, Math.max(0.05, (room - ph) * 0.8), fillColor(s, a));
    return;
  }
  if (s.kind === "hanger") {
    // ราวแขวนใต้แผ่นชั้นบน + เสื้อเป็นแผ่นบาง ๆ เรียงตามราว
    const barZ = slot.top - 0.06;
    box(0.02, D / 2 - 0.015, barZ, L - 0.04, 0.03, 0.03, "#9AA3AD", false);
    const gap = 0.07, n = Math.max(1, Math.floor((L - 0.1) / gap)), h = Math.max(0.1, Math.min(0.9, room * 0.75));
    for (let a = 0; a < n && i < max; a++, i++) box(0.05 + a * gap, D * 0.12, barZ - h, 0.018, D * 0.76, h, fillColor(s, i), false);
  }
}
