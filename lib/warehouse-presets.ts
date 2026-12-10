/**
 * คลัง 3D — ชุดสำเร็จรูป (รอบ 5 · ข้อเสนอ 7 · 2026-12-10)
 *   เช่น "โต๊ะคอม + เก้าอี้ + คอม" · "ห้องประชุม 8 ที่" — กดแล้วถือทั้งชุดไปวาง (กลุ่มวัตถุเดียวกับแผนร้านทั้งชุด · รอบ 2b)
 *   วางแล้ว = กลุ่ม (grp) ลาก/หมุนพร้อมกัน · กด "แยกกลุ่ม" แตกเป็นชิ้นได้ · ทุกชิ้นมาจากคลังเฟอร์นิเจอร์ (lib/warehouse-catalog) / ชนิดเดิม
 *   เพิ่มชุดใหม่ = เพิ่มรายการใน WH_PRESETS ที่นี่ที่เดียว · คู่มือ docs/warehouse-layout-3d.md
 * หมุนชิ้น: r 0 = หน้าชิ้นหัน +y (ลงล่างในผัง 2D) · 1 = หันซ้าย · 2 = หันขึ้น · 3 = หันขวา (ตาม rotatePieces)
 */
import { WH_CAT_BY_KEY, MOUNT_KIND } from "@/lib/warehouse-catalog";
import { ITEM_DEF, groupBBox, type GroupPiece, type GroupSpec, type WhItemKind } from "@/lib/warehouse-layout";

/** ชิ้นในชุด: k = รหัสคลังเฟอร์นิเจอร์ หรือชนิดวัตถุเดิม · cx/cy = จุดกลางชิ้น (ม.) · on = วางบนโต๊ะสูงเท่านี้ (ม.) */
type PresetPiece = { k: string; cx: number; cy: number; r?: number; on?: number };
export type WhPreset = { key: string; th: string; en: string; kw?: string; icon: string; color: string; pieces: PresetPiece[] };

const D75 = 0.75;
export const WH_PRESETS: WhPreset[] = [
  { key: "pc-set", th: "ชุดโต๊ะคอม (โต๊ะ + เก้าอี้ + คอม)", en: "Computer desk set (desk + chair + PC)", kw: "office workstation โต๊ะทำงาน", icon: "device-desktop", color: "#888780", pieces: [
    { k: "pc_desk", cx: 0.6, cy: 0.3 }, { k: "it-desktop", cx: 0.6, cy: 0.12, on: D75 }, { k: "dt-phone", cx: 0.18, cy: 0.18, on: D75 },
    { k: "it-tower", cx: 1.05, cy: 0.3 }, { k: "chair", cx: 0.6, cy: 0.85, r: 2 },
  ] },
  { key: "pc-pod4", th: "โต๊ะคอม 4 ที่ (หันหน้าชนกัน)", en: "4-seat desk pod (face to face)", kw: "office workstation ออฟฟิศ", icon: "layout-grid", color: "#888780", pieces: [
    ...[0.6, 1.8].flatMap((x) => [
      { k: "chair", cx: x, cy: 0.25 }, { k: "pc_desk", cx: x, cy: 0.9 }, { k: "it-desktop", cx: x, cy: 1.08, r: 2, on: D75 },
      { k: "pc_desk", cx: x, cy: 1.5 }, { k: "it-desktop", cx: x, cy: 1.32, on: D75 }, { k: "chair", cx: x, cy: 2.15, r: 2 },
    ]),
  ] },
  { key: "meet8", th: "ห้องประชุม 8 ที่", en: "Meeting set, 8 seats", kw: "conference ประชุม", icon: "users", color: "#B9905F", pieces: [
    { k: "desk-meeting", cx: 1.7, cy: 1.15 },
    ...[0.9, 1.7, 2.5].map((x) => ({ k: "chair-meeting", cx: x, cy: 0.26 })),
    ...[0.9, 1.7, 2.5].map((x) => ({ k: "chair-meeting", cx: x, cy: 2.04, r: 2 })),
    { k: "chair-meeting", cx: 0.26, cy: 1.15, r: 3 }, { k: "chair-meeting", cx: 3.14, cy: 1.15, r: 1 },
  ] },
  { key: "meet4", th: "โต๊ะประชุมกลม 4 ที่", en: "Round meeting table, 4 seats", kw: "conference ประชุม", icon: "circle", color: "#B9905F", pieces: [
    { k: "desk-meeting-round", cx: 1.0, cy: 1.0 },
    { k: "chair-meeting", cx: 1.0, cy: 0.26 }, { k: "chair-meeting", cx: 1.0, cy: 1.74, r: 2 }, { k: "chair-meeting", cx: 0.26, cy: 1.0, r: 3 }, { k: "chair-meeting", cx: 1.74, cy: 1.0, r: 1 },
  ] },
  { key: "manager", th: "ชุดโต๊ะผู้จัดการ + เก้าอี้แขก 2", en: "Manager desk + 2 guest chairs", kw: "boss ผู้บริหาร", icon: "briefcase", color: "#6B4F3A", pieces: [
    { k: "chair-exec", cx: 1.0, cy: 0.33 }, { k: "desk-manager", cx: 1.0, cy: 1.05 }, { k: "it-laptop", cx: 1.0, cy: 0.9, r: 2, on: D75 }, { k: "dt-lamp", cx: 1.6, cy: 0.85, on: D75 },
    { k: "chair-meeting", cx: 0.7, cy: 1.75, r: 2 }, { k: "chair-meeting", cx: 1.3, cy: 1.75, r: 2 },
  ] },
  { key: "pack", th: "จุดแพ็กของ (โต๊ะ + พิมพ์ใบปะหน้า + สแกน)", en: "Packing station (table + label printer + scanner)", kw: "packing ส่งของ", icon: "package", color: "#C8B8A2", pieces: [
    { k: "desk-pack", cx: 0.9, cy: 0.4 }, { k: "print-waybill", cx: 0.25, cy: 0.2, on: 0.85 }, { k: "it-scanner", cx: 0.55, cy: 0.15, on: 0.85 },
    { k: "dt-basket", cx: 1.5, cy: 0.2, on: 0.85 }, { k: "chair-stool", cx: 0.9, cy: 1.05 },
  ] },
  { key: "qc", th: "จุดตรวจ QC (โต๊ะมีไฟ + เก้าอี้)", en: "QC station (lit table + stool)", kw: "inspection ตรวจของ", icon: "clipboard-check", color: "#E7E5E4", pieces: [
    { k: "desk-qc", cx: 0.75, cy: 0.38 }, { k: "chair-stool", cx: 0.75, cy: 1.0 }, { k: "it-tablet", cx: 1.8, cy: 0.3 },
  ] },
  { key: "break", th: "มุมพักพนักงาน (โซฟา + ตู้เย็น + ตู้น้ำ)", en: "Staff break corner (sofa + fridge + water)", kw: "pantry ห้องพัก", icon: "coffee", color: "#A7C4A0", pieces: [
    { k: "chair-sofa", cx: 1.2, cy: 0.43 }, { k: "chair-lounge", cx: 0.4, cy: 1.5, r: 3 }, { k: "br-fridge", cx: 2.7, cy: 0.33 }, { k: "br-water", cx: 2.7, cy: 1.0 },
  ] },
];
export const WH_PRESET_BY_KEY: Record<string, WhPreset> = Object.fromEntries(WH_PRESETS.map((p) => [p.key, p]));

const r3 = (v: number) => Math.round(v * 1000) / 1000;
/** 1 ชิ้นในชุด → ชิ้นในกลุ่ม (ขนาดตามคลัง · กรอบหมุนแล้ว) · ไม่รู้จักรหัส = ข้าม */
function piece(p: PresetPiece): GroupPiece | null {
  const rot = ((p.r ?? 0) % 4 + 4) % 4, odd = rot % 2 === 1;
  const c = WH_CAT_BY_KEY[p.k];
  if (c) {
    const fw = odd ? c.d : c.w, fd = odd ? c.w : c.d;
    const elev = p.on ?? (c.mount === "wall" ? c.elev ?? 1.2 : 0);
    return { kind: MOUNT_KIND[c.mount], label: "", pos_x: r3(p.cx - fw / 2), pos_y: r3(p.cy - fd / 2), width: fw, depth: fd, height: c.h, elev, rot,
      color: c.color.toUpperCase(), levels: c.lv ? c.lv[2] : 1, bins: 1, ref: c.key };
  }
  const d = ITEM_DEF[p.k as WhItemKind];
  if (!d) return null;
  const fw = odd ? d.d : d.w, fd = odd ? d.w : d.d;
  return { kind: p.k as WhItemKind, label: "", pos_x: r3(p.cx - fw / 2), pos_y: r3(p.cy - fd / 2), width: fw, depth: fd, height: d.h, elev: p.on ?? 0, rot,
    color: null, levels: 1, bins: 1, ref: null };
}

/** ชุดสำเร็จรูป → กลุ่มที่ถือไปวางได้ (มุมซ้ายบนของกรอบรวม = 0,0) · label ตามภาษาที่ใช้ตอนกด */
export function presetToGroup(key: string, t: (th: string, en: string) => string): GroupSpec | null {
  const p = WH_PRESET_BY_KEY[key];
  if (!p) return null;
  const raw = p.pieces.map(piece).filter((x): x is GroupPiece => !!x);
  if (!raw.length) return null;
  const bb = groupBBox(raw);
  const pieces = raw.map((x) => ({ ...x, pos_x: r3(x.pos_x - bb.x), pos_y: r3(x.pos_y - bb.y) }));
  return { label: t(p.th, p.en).slice(0, 60), src: `preset:${p.key}`, pieces, w: bb.w, d: bb.d, h: Math.max(...pieces.map((x) => x.elev + x.height)) };
}
