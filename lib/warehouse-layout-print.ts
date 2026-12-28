/**
 * 🖨 ใบพิมพ์ผังชั้นคลัง (pure · เทสต์ได้) — หน้า /inventory/layout/print?f=<ชั้น>
 *   เจ้าของเลือกแบบ A (2026-12-02): หน้าแรก = ผังชั้น (A4 แนวนอน) พร้อมรหัสชั้นวาง · หน้าถัดไป = ตารางรหัสช่องของทุกชั้นวาง
 *   ผังวาดเป็น SVG (คมทุกขนาด) จากข้อมูลเดียวกับภาพ 3D: ชั้นวาง · โซนพื้น · โครงอาคาร (ผนังรอบตึก/ผนังภายใน/เสา/ประตู/หน้าต่าง/บันได)
 * คู่มือ: docs/warehouse-layout-3d.md
 */
import {
  binCode, rackColor, wallSegments, openingSeg, isOpening, openingLen, WALL_T, ZONE_KIND_LABEL, stockZoneColor, NO_ZONE_TONE,
  ITEM_DEF, itemColor, itemBaseSize, isStorageItem, itemStorage, hookSlotsPerLevel, mobileUnits, mobileUnitCode, boxSizeText, boxColor, rackLines, holderBinLabel, type WhBox, type WhBinItem, type WhHolder,
  type WhBuilding, type WhFloor, type WhRack, type WhFloorZone, type WhFloorPart, type WhStockZone, type WallSeg, type WhFloorItem,
} from "@/lib/warehouse-layout";
import { WH_CAT_BY_KEY } from "@/lib/warehouse-catalog";

export type FloorPlanPrintOpts = {
  siteName: string;
  building: WhBuilding;
  floor: WhFloor;
  racks: WhRack[];
  zones: WhFloorZone[];
  parts: WhFloorPart[];
  /** วัตถุ (รอบ 2.5) — ไม่ส่ง = ไม่มี */
  items?: WhFloorItem[];
  /** พิมพ์ร่างโหมดทดลอง (ข้อเสนอ 5) → หัวกระดาษบอกว่าเป็นร่าง ไม่ใช่ผังจริง */
  draftLabel?: string | null;
  /** กล่อง (นับใบต่อกองบนผัง) */
  boxes?: WhBox[];
  stockZones: WhStockZone[];
  zoneColors: Record<string, string>;
  /** ใส่ตารางรหัสช่อง (หน้าถัดไป) */
  binTable: boolean;
  /** สีตามโซน (ปิด = ขาวดำ ประหยัดหมึก) */
  color: boolean;
  /** โชว์ขนาดชั้นวาง (กว้าง×ลึก) ใต้รหัส */
  sizes: boolean;
  printedAt: string;
};

export const escapeHtml = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const n2 = (v: number) => Math.round(v * 1000) / 1000;
const fmt = (v: number) => (Math.round(v * 100) / 100).toLocaleString("th-TH");
const ZONE_FILL: Record<string, string> = { lift: "#E7E5F8", door: "#DCEAF8", pack: "#DDF2E9", aisle: "#FCEFC7", nogo: "url(#nogo)", other: "#FBEFD8", void: "#EAF3FB" };

/** ผนัง 1 แนวเป็น SVG (เว้นช่องประตู · หน้าต่าง = เส้นคู่บาง) */
function wallSvg(seg: WallSeg, openings: WhFloorPart[]): string {
  const along = seg.horiz ? seg.x : seg.y, len = seg.horiz ? seg.w : seg.d;
  const mine = openings.filter((o) => openingSeg(o, [seg]) === seg)
    .map((o) => ({ o, a: seg.horiz ? o.pos_x : o.pos_y, b: seg.horiz ? o.pos_x + o.width : o.pos_y + o.depth })).sort((p, q) => p.a - q.a);
  const out: string[] = [];
  const rect = (a: number, b: number, fill: string, extra = "") => {
    if (b - a < 0.005) return;
    out.push(seg.horiz ? `<rect x="${n2(a)}" y="${n2(seg.y)}" width="${n2(b - a)}" height="${n2(seg.d)}" fill="${fill}" ${extra}/>` : `<rect x="${n2(seg.x)}" y="${n2(a)}" width="${n2(seg.w)}" height="${n2(b - a)}" fill="${fill}" ${extra}/>`);
  };
  let cur = along;
  for (const m of mine) {
    rect(cur, m.a, "#5F5E5A");
    if (m.o.kind === "gap") {
      // ช่องโล่ง = ไม่มีผนังช่วงนี้
    } else if (m.o.kind === "window") {
      rect(m.a, m.b, "#FFFFFF", `stroke="#378ADD" stroke-width="0.03"`);
      out.push(seg.horiz ? `<line x1="${n2(m.a)}" y1="${n2(seg.y + seg.d / 2)}" x2="${n2(m.b)}" y2="${n2(seg.y + seg.d / 2)}" stroke="#378ADD" stroke-width="0.03"/>`
        : `<line x1="${n2(seg.x + seg.w / 2)}" y1="${n2(m.a)}" x2="${n2(seg.x + seg.w / 2)}" y2="${n2(m.b)}" stroke="#378ADD" stroke-width="0.03"/>`);
    } else {
      // บานประตู + เส้นโค้งเปิด (ฝั่งในตึก)
      const L = m.b - m.a, inward = seg.side === "s" || seg.side === "e" ? -1 : 1;
      if (seg.horiz) {
        const y0 = inward > 0 ? seg.y + seg.d : seg.y, y1 = y0 + inward * L;
        out.push(`<line x1="${n2(m.a)}" y1="${n2(y0)}" x2="${n2(m.a)}" y2="${n2(y1)}" stroke="#BA7517" stroke-width="0.05"/>`);
        out.push(`<path d="M ${n2(m.a)} ${n2(y1)} A ${n2(L)} ${n2(L)} 0 0 ${inward > 0 ? 0 : 1} ${n2(m.b)} ${n2(y0)}" fill="none" stroke="#BA7517" stroke-width="0.025" stroke-dasharray="0.08 0.06"/>`);
      } else {
        const x0 = inward > 0 ? seg.x + seg.w : seg.x, x1 = x0 + inward * L;
        out.push(`<line x1="${n2(x0)}" y1="${n2(m.a)}" x2="${n2(x1)}" y2="${n2(m.a)}" stroke="#BA7517" stroke-width="0.05"/>`);
        out.push(`<path d="M ${n2(x1)} ${n2(m.a)} A ${n2(L)} ${n2(L)} 0 0 ${inward > 0 ? 1 : 0} ${n2(x0)} ${n2(m.b)}" fill="none" stroke="#BA7517" stroke-width="0.025" stroke-dasharray="0.08 0.06"/>`);
      }
    }
    cur = m.b;
  }
  rect(cur, along + len, "#5F5E5A");
  return out.join("");
}

/** ผังชั้นเป็น SVG (หน่วย = เมตร) */
/** สัญลักษณ์วัตถุบนแปลน (ข้อเสนอ 1): กรอบสีอ่อน + ลายตามชนิด + ชื่อ/รหัส */
function itemSvg(it: WhFloorItem, color: boolean, nBoxes = 0): string {
  const def = ITEM_DEF[it.kind];
  const x = it.pos_x, y = it.pos_y, w = it.width, d = it.depth, cx = x + w / 2, cy = y + d / 2;
  const c = color ? itemColor(it) : "#FFFFFF";
  const out: string[] = [`<rect x="${n2(x)}" y="${n2(y)}" width="${n2(w)}" height="${n2(d)}" fill="${c}" fill-opacity="${color ? 0.35 : 1}" stroke="#2C2C2A" stroke-width="0.025"/>`];
  const line = (x1: number, y1: number, x2: number, y2: number, sw = 0.015) => out.push(`<line x1="${n2(x1)}" y1="${n2(y1)}" x2="${n2(x2)}" y2="${n2(y2)}" stroke="#2C2C2A" stroke-width="${sw}" stroke-opacity="0.6"/>`);
  const r = Math.min(w, d) * 0.38;
  if (it.kind === "railing" || it.kind === "stanchion" || it.kind === "railing_glass" || it.kind === "railing_wood") {
    // ตัวกั้น: เส้นหนาตามแนวยาว (ราว = ส้มทึบ · เสากั้น = แดงประ + จุดเสา)
    const horiz = w >= d, a = horiz ? { x1: x, y1: cy, x2: x + w, y2: cy } : { x1: cx, y1: y, x2: cx, y2: y + d };
    const col = it.kind === "railing" ? "#BA7517" : it.kind === "railing_glass" ? "#378ADD" : it.kind === "railing_wood" ? "#8B5E34" : "#E24B4A";
    return `<line x1="${n2(a.x1)}" y1="${n2(a.y1)}" x2="${n2(a.x2)}" y2="${n2(a.y2)}" stroke="${col}" stroke-width="0.07"${it.kind === "stanchion" ? ' stroke-dasharray="0.12 0.08"' : ""}/>`
      + (it.kind === "stanchion" ? `<circle cx="${n2(a.x1)}" cy="${n2(a.y1)}" r="0.07" fill="#2C2C2A"/><circle cx="${n2(a.x2)}" cy="${n2(a.y2)}" r="0.07" fill="#2C2C2A"/>` : "");
  }
  if (it.kind === "nogo_sign") return `<circle cx="${n2(cx)}" cy="${n2(cy)}" r="${n2(Math.max(0.12, r))}" fill="#E24B4A"/><rect x="${n2(cx - Math.max(0.12, r) * 0.6)}" y="${n2(cy - 0.025)}" width="${n2(Math.max(0.12, r) * 1.2)}" height="0.05" fill="#FFFFFF"/>`;
  if (def.wall) out.push(`<rect x="${n2(x)}" y="${n2(y)}" width="${n2(w)}" height="${n2(d)}" fill="none" stroke="#2C2C2A" stroke-width="0.02" stroke-dasharray="0.05 0.04"/>`);
  switch (it.kind) {
    case "box_stack": if (!(nBoxes > 0)) { line(x, y, x + w, y + d); line(x + w, y, x, y + d); } break;
    case "pallet": { const vertical = d > w; for (let i = 1; i < 5; i++) vertical ? line(x, y + (d / 5) * i, x + w, y + (d / 5) * i) : line(x + (w / 5) * i, y, x + (w / 5) * i, y + d); break; }
    case "mobile_shelf": {
      const base = itemBaseSize(it), n = mobileUnits(it), vertical = it.rot % 2 === 0;   // ตู้เรียงตามความลึกเดิม
      const len = base.d;
      for (let i = 1; i <= n; i++) { const t = (len / (n + 1.8)) * i; vertical ? line(x, y + t, x + w, y + t, 0.02) : line(x + t, y, x + t, y + d, 0.02); }
      break;
    }
    case "trash_bin": case "chair": case "extinguisher":
      out.push(`<circle cx="${n2(cx)}" cy="${n2(cy)}" r="${n2(r)}" fill="none" stroke="${it.kind === "extinguisher" ? "#E24B4A" : "#2C2C2A"}" stroke-width="0.025"/>`); break;
    case "locker": case "cabinet": case "pegboard": { const along = w >= d; for (let i = 1; i < it.bins; i++) along ? line(x + (w / it.bins) * i, y, x + (w / it.bins) * i, y + d) : line(x, y + (d / it.bins) * i, x + w, y + (d / it.bins) * i); break; }
    default: break;
  }
  const txt = it.kind === "box_stack" && nBoxes > 0 ? `${it.label || "กอง"} · ${nBoxes} กล่อง` : it.label ? it.label : def.label;
  const fs = n2(Math.max(0.1, Math.min(0.26, Math.min(w, d) * 0.45, (Math.max(w, d) / Math.max(4, txt.length)) * 1.6)));
  const rot = d > w * 1.6 ? ` transform="rotate(-90 ${n2(cx)} ${n2(cy)})"` : "";
  out.push(`<text x="${n2(cx)}" y="${n2(cy)}" font-size="${fs}" text-anchor="middle" dominant-baseline="middle" fill="#1A1A18" paint-order="stroke" stroke="#FFFFFF" stroke-width="${n2(fs * 0.2)}"${rot}>${escapeHtml(txt)}</text>`);
  return out.join("");
}

export function floorPlanSvg(o: Pick<FloorPlanPrintOpts, "building" | "racks" | "zones" | "parts" | "items" | "boxes" | "stockZones" | "zoneColors" | "color" | "sizes">): string {
  const W = o.building.width, D = o.building.depth, m = 0.9;
  const zm = new Map(o.stockZones.map((z) => [z.id, z]));
  const out: string[] = [];
  // ลายโซนห้ามเข้า (เส้นแดงเฉียง)
  out.push(`<defs><pattern id="nogo" width="0.3" height="0.3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="0.3" height="0.3" fill="#FCEBEB"/><line x1="0" y1="0" x2="0" y2="0.3" stroke="#E24B4A" stroke-width="0.1"/></pattern></defs>`);
  out.push(`<rect x="0" y="0" width="${W}" height="${D}" fill="#FFFFFF"/>`);
  for (let x = 1; x < W; x++) out.push(`<line x1="${x}" y1="0" x2="${x}" y2="${D}" stroke="#EEEDE8" stroke-width="0.015"/>`);
  for (let y = 1; y < D; y++) out.push(`<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="#EEEDE8" stroke-width="0.015"/>`);
  for (const z of o.zones) {
    if (z.kind === "paint") continue;   // โซนสีปูพื้น = ดูในภาพ 3D (ยังไม่พิมพ์ · ข้อเสนอ 6 ไม่ได้เลือก)
    out.push(`<rect x="${n2(z.pos_x)}" y="${n2(z.pos_y)}" width="${n2(z.width)}" height="${n2(z.depth)}" fill="${o.color ? ZONE_FILL[z.kind] ?? ZONE_FILL.other : "#F4F4F2"}" stroke="#B4B2A9" stroke-width="0.02" stroke-dasharray="0.1 0.08"/>`);
    // แบบย่อยของโซน: บันไดขึ้น/ลง · ลิฟต์ · ทางเดินทิศ (รอบ 2.5)
    const along = z.width >= z.depth;
    const extra = z.kind === "lift" ? (z.style === "elevator" ? " (ลิฟต์)" : z.style === "down" ? " ↓ลง" : " ↑ขึ้น")
      : z.kind === "aisle" ? ` ${along ? (z.style === "fwd" ? "→" : z.style === "back" ? "←" : "↔") : (z.style === "fwd" ? "↓" : z.style === "back" ? "↑" : "↕")}` : "";
    const zt = (z.label || ZONE_KIND_LABEL[z.kind]) + extra;
    out.push(`<text x="${n2(z.pos_x + z.width / 2)}" y="${n2(z.pos_y + z.depth / 2)}" font-size="${n2(Math.min(0.32, z.depth * 0.4, z.width / Math.max(4, zt.length) * 1.6))}" text-anchor="middle" dominant-baseline="middle" fill="#5F5E5A">${escapeHtml(zt)}</text>`);
  }
  const segs = wallSegments(o.parts, W, D);
  const openings = o.parts.filter((p) => isOpening(p.kind));
  for (const s of segs) out.push(wallSvg(s, openings));
  for (const [x, y] of [[-WALL_T, -WALL_T], [W, -WALL_T], [-WALL_T, D], [W, D]]) out.push(`<rect x="${n2(x)}" y="${n2(y)}" width="${WALL_T}" height="${WALL_T}" fill="#5F5E5A"/>`);
  for (const p of o.parts) {
    if (p.kind === "column") out.push(`<rect x="${n2(p.pos_x)}" y="${n2(p.pos_y)}" width="${n2(p.width)}" height="${n2(p.depth)}" fill="#444441"/>`);
    if (p.kind === "stairs") {
      out.push(`<rect x="${n2(p.pos_x)}" y="${n2(p.pos_y)}" width="${n2(p.width)}" height="${n2(p.depth)}" fill="#FFFFFF" stroke="#5F5E5A" stroke-width="0.03"/>`);
      const vertical = p.depth >= p.width, len = vertical ? p.depth : p.width, nStep = Math.max(3, Math.min(16, Math.round(len / 0.28)));
      for (let i = 1; i < nStep; i++) {
        const t = (len / nStep) * i;
        out.push(vertical ? `<line x1="${n2(p.pos_x)}" y1="${n2(p.pos_y + t)}" x2="${n2(p.pos_x + p.width)}" y2="${n2(p.pos_y + t)}" stroke="#888780" stroke-width="0.02"/>`
          : `<line x1="${n2(p.pos_x + t)}" y1="${n2(p.pos_y)}" x2="${n2(p.pos_x + t)}" y2="${n2(p.pos_y + p.depth)}" stroke="#888780" stroke-width="0.02"/>`);
      }
      out.push(`<text x="${n2(p.pos_x + p.width / 2)}" y="${n2(p.pos_y + p.depth / 2)}" font-size="0.26" text-anchor="middle" dominant-baseline="middle" fill="#2C2C2A" paint-order="stroke" stroke="#FFFFFF" stroke-width="0.06">${escapeHtml(p.label || "บันได")}</text>`);
    }
    if (p.label && (p.kind === "door" || p.kind === "window" || p.kind === "column" || p.kind === "wall")) {
      const len = openingLen(p);
      out.push(`<text x="${n2(p.pos_x + p.width / 2)}" y="${n2(p.pos_y + p.depth / 2 + (p.width >= p.depth ? -0.25 : 0))}" font-size="${n2(Math.min(0.24, len / 4))}" text-anchor="middle" dominant-baseline="middle" fill="#2C2C2A">${escapeHtml(p.label)}</text>`);
    }
  }
  for (const it of [...(o.items ?? [])].sort((a, b) => a.elev - b.elev)) out.push(itemSvg(it, o.color, (o.boxes ?? []).filter((b) => b.stack_id === it.id).length));
  for (const r of o.racks) {
    const z = r.warehouse_id ? zm.get(r.warehouse_id) : null;
    const c = o.color ? rackColor(r, z, o.zoneColors) : "#FFFFFF";
    out.push(`<rect x="${n2(r.pos_x)}" y="${n2(r.pos_y)}" width="${n2(r.width)}" height="${n2(r.depth)}" fill="${c}" fill-opacity="${o.color ? 0.55 : 1}" stroke="#2C2C2A" stroke-width="0.03"/>`);
    // แบ่งช่องตามแนวยาว (เส้นบาง)
    const along = r.width >= r.depth, seg = (along ? r.width : r.depth) / r.bins;
    for (let i = 1; i < r.bins; i++) out.push(along ? `<line x1="${n2(r.pos_x + seg * i)}" y1="${n2(r.pos_y)}" x2="${n2(r.pos_x + seg * i)}" y2="${n2(r.pos_y + r.depth)}" stroke="#2C2C2A" stroke-width="0.012" stroke-opacity="0.5"/>`
      : `<line x1="${n2(r.pos_x)}" y1="${n2(r.pos_y + seg * i)}" x2="${n2(r.pos_x + r.width)}" y2="${n2(r.pos_y + seg * i)}" stroke="#2C2C2A" stroke-width="0.012" stroke-opacity="0.5"/>`);
    const short = Math.min(r.width, r.depth), long = Math.max(r.width, r.depth);
    const fs = n2(Math.max(0.16, Math.min(0.42, short * 0.55, (long / Math.max(3, r.code.length)) * 1.5)));
    const cx = r.pos_x + r.width / 2, cy = r.pos_y + r.depth / 2;
    const rot = !along && r.depth > r.width * 1.6 ? ` transform="rotate(-90 ${n2(cx)} ${n2(cy)})"` : "";
    out.push(`<text x="${n2(cx)}" y="${n2(cy - (o.sizes ? fs * 0.35 : 0))}" font-size="${fs}" font-weight="600" text-anchor="middle" dominant-baseline="middle" fill="#1A1A18"${rot}>${escapeHtml(r.code)}</text>`);
    if (o.sizes) out.push(`<text x="${n2(cx)}" y="${n2(cy + fs * 0.65)}" font-size="${n2(fs * 0.55)}" text-anchor="middle" dominant-baseline="middle" fill="#444441"${rot}>${fmt(r.width)}×${fmt(r.depth)} · ${r.levels}×${r.bins}</text>`);
  }
  // บอกขนาดพื้น + มาตราส่วน 1 ม.
  out.push(`<text x="${n2(W / 2)}" y="${n2(-WALL_T - 0.25)}" font-size="0.3" text-anchor="middle" fill="#5F5E5A">${fmt(W)} ม.</text>`);
  out.push(`<text x="${n2(-WALL_T - 0.25)}" y="${n2(D / 2)}" font-size="0.3" text-anchor="middle" fill="#5F5E5A" transform="rotate(-90 ${n2(-WALL_T - 0.25)} ${n2(D / 2)})">${fmt(D)} ม.</text>`);
  out.push(`<g transform="translate(${n2(W - 1)} ${n2(D + WALL_T + 0.35)})"><line x1="0" y1="0" x2="1" y2="0" stroke="#2C2C2A" stroke-width="0.04"/><line x1="0" y1="-0.08" x2="0" y2="0.08" stroke="#2C2C2A" stroke-width="0.03"/><line x1="1" y1="-0.08" x2="1" y2="0.08" stroke="#2C2C2A" stroke-width="0.03"/><text x="0.5" y="0.32" font-size="0.22" text-anchor="middle" fill="#2C2C2A">1 ม.</text></g>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n2(-m)} ${n2(-m)} ${n2(W + m * 2)} ${n2(D + m * 2)}" preserveAspectRatio="xMidYMid meet" font-family="Sarabun, 'Noto Sans Thai', sans-serif">${out.join("")}</svg>`;
}

/** ตารางรหัสช่องของชั้นวาง 1 ตัว (แถว = ระดับ บนลงล่าง · คอลัมน์ = ช่อง) */
function rackTable(o: FloorPlanPrintOpts, r: WhRack): string {
  const z = r.warehouse_id ? o.stockZones.find((s) => s.id === r.warehouse_id) : null;
  const sw = o.color ? `<span class="sw" style="background:${rackColor(r, z, o.zoneColors)}"></span>` : "";
  const rows: string[] = [];
  for (let lv = r.levels; lv >= 1; lv--) {
    const cells = Array.from({ length: r.bins }, (_, i) => `<td>${escapeHtml(binCode(o.building, o.floor, r, lv, i + 1))}</td>`).join("");
    rows.push(`<tr><th>ระดับ ${lv}</th>${cells}</tr>`);
  }
  return `<div class="rack"><div class="rh">${sw}<b>${escapeHtml(r.code)}</b><span>${z ? escapeHtml(`${z.code.replace(/^WH-/, "")} · ${z.name}`) : "ยังไม่ตั้งโซน"} · ${r.levels} ระดับ × ${r.bins} ช่อง</span></div>
<table><thead><tr><th></th>${Array.from({ length: r.bins }, (_, i) => `<th>ช่อง ${i + 1}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
}

/** ตารางรหัสช่องของวัตถุมีช่อง (ตู้/ล็อกเกอร์/pegboard · ชั้นเลื่อน = ทีละตู้ย่อย) */
function itemTables(o: FloorPlanPrintOpts, it: WhFloorItem): string[] {
  const def = ITEM_DEF[it.kind];
  const codes = it.kind === "mobile_shelf" ? Array.from({ length: mobileUnits(it) }, (_, i) => mobileUnitCode(it.label || "M", i)) : [it.label || itemStorage(it)?.prefix || "?"];
  const sw = o.color ? `<span class="sw" style="background:${itemColor(it)}"></span>` : "";
  return codes.map((code) => {
    const rows: string[] = [];
    // ราวตะขอ: แต่ละชั้นมีตะขอไม่เท่ากัน → แถวสั้นเติมช่องว่าง
    const per = it.kind === "hook_rack" ? hookSlotsPerLevel(it) : null, cols = per ? Math.max(1, ...per) : it.bins;
    for (let lv = it.levels; lv >= 1; lv--) rows.push(`<tr><th>ระดับ ${lv}</th>${Array.from({ length: cols }, (_, i) => (per && i >= (per[lv - 1] ?? 0) ? "<td></td>" : `<td>${escapeHtml(binCode(o.building, o.floor, { code }, lv, i + 1))}</td>`)).join("")}</tr>`);
    const dims = per ? `${it.levels} ชั้น · ตะขอรวม ${per.reduce((a, b) => a + b, 0)} ตัว` : `${it.levels} ระดับ × ${it.bins} ช่อง`;
    return `<div class="rack"><div class="rh">${sw}<b>${escapeHtml(code)}</b><span>${escapeHtml((it.ref && WH_CAT_BY_KEY[it.ref]?.th) || def.label)} · ${dims}</span></div>
<table><thead><tr><th></th>${Array.from({ length: cols }, (_, i) => `<th>${per ? "ตะขอ" : "ช่อง"} ${i + 1}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
  });
}

/** ใบพิมพ์ทั้งชุด (HTML เต็มหน้า) — ส่งให้ PrintFrame / printReportHtmlInNewWindow / SaveImageButton */
export function buildFloorPlanPrint(o0: FloorPlanPrintOpts): string {
  // ชิ้นที่อยู่ที่พักข้างตึก ไม่อยู่บนผัง/ตารางช่อง (ยังไม่ได้ตั้งจริง)
  const o: FloorPlanPrintOpts = { ...o0, racks: o0.racks.filter((r) => !r.parked), items: (o0.items ?? []).filter((x) => !x.parked) };
  const title = `ผังคลัง ${o.building.name} ชั้น ${o.floor.name}${o.draftLabel ? ` · ร่าง (ยังไม่ใช้จริง): ${o.draftLabel}` : ""}`;
  const racks = [...o.racks].sort((a, b) => a.code.localeCompare(b.code, "th", { numeric: true }));
  const storeItems = (o.items ?? []).filter(isStorageItem).sort((a, b) => a.label.localeCompare(b.label, "th", { numeric: true }));
  const bins = racks.reduce((s, r) => s + r.levels * r.bins, 0) + storeItems.reduce((s, it) => s + it.levels * it.bins * (it.kind === "mobile_shelf" ? mobileUnits(it) : 1), 0);
  const used = [...new Set(racks.map((r) => r.warehouse_id))];
  const legend = o.color ? used.map((id) => {
    const z = id ? o.stockZones.find((s) => s.id === id) : null;
    return `<span class="lg"><span class="sw" style="background:${stockZoneColor(z, o.zoneColors) || NO_ZONE_TONE[1]}"></span>${escapeHtml(z ? `${z.code.replace(/^WH-/, "")} ${z.name}` : "ยังไม่ตั้งโซน")}</span>`;
  }).join("") : "";
  const head = (sub: string) => `<div class="hd"><div><div class="t">${escapeHtml(title)}</div><div class="s">${escapeHtml(o.siteName)} · ${escapeHtml(sub)}</div></div><div class="s r">พิมพ์ ${escapeHtml(o.printedAt)}</div></div>`;
  const plan = `<section class="page">${head(`${racks.length} ชั้นวาง · ${bins.toLocaleString("th-TH")} ช่อง · ${fmt(o.building.width)}×${fmt(o.building.depth)} ม.`)}
<div class="plan">${floorPlanSvg(o)}</div>
<div class="ft">${legend}<span class="lg">รหัสช่อง = ตึก-ชั้น-ชั้นวาง-ระดับ-ช่อง เช่น ${escapeHtml(racks[0] ? binCode(o.building, o.floor, racks[0], 1, 1) : `${o.building.code}-${o.floor.name}-R-01-1-1`)} (ระดับ 1 = ล่างสุด)</span></div></section>`;
  const table = o.binTable && (racks.length || storeItems.length)
    ? `<section class="page tables">${head("ตารางรหัสช่อง")}<div class="grid">${racks.map((r) => rackTable(o, r)).join("")}${storeItems.flatMap((it) => itemTables(o, it)).join("")}</div></section>` : "";
  const css = `@page { size: A4 landscape; margin: 8mm; }
* { box-sizing: border-box; }
body { margin: 0; font-family: Sarabun, "Noto Sans Thai", system-ui, sans-serif; color: #1A1A18; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.doc { width: 281mm; margin: 0 auto; background: #fff; }
.page { padding: 4mm 2mm; }
.page + .page { break-before: page; }
.hd { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 1.5px solid #2C2C2A; padding-bottom: 2mm; margin-bottom: 3mm; }
.t { font-size: 17px; font-weight: 700; } .s { font-size: 11px; color: #5F5E5A; } .r { text-align: right; }
.plan { height: 160mm; display: flex; align-items: center; justify-content: center; } .plan svg { width: 100%; height: 100%; }
.ft { display: flex; flex-wrap: wrap; gap: 3mm 6mm; margin-top: 2mm; font-size: 10.5px; color: #444441; }
.lg { display: inline-flex; align-items: center; gap: 1.5mm; }
.sw { display: inline-block; width: 3.2mm; height: 3.2mm; border-radius: 0.6mm; border: 0.3px solid #0003; }
.grid { columns: 2; column-gap: 6mm; }
.rack { break-inside: avoid; margin-bottom: 4mm; }
.rh { display: flex; align-items: center; gap: 2mm; font-size: 12px; margin-bottom: 1mm; } .rh span { color: #5F5E5A; font-size: 10.5px; }
table { width: 100%; border-collapse: collapse; font-size: 9.5px; }
th, td { border: 0.4px solid #B4B2A9; padding: 1mm 1.2mm; text-align: center; }
th { background: #F1EFE8; font-weight: 600; white-space: nowrap; } td { font-family: ui-monospace, Menlo, Consolas, monospace; }`;
  return `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${css}</style></head><body><div class="doc">${plan}${table}</div></body></html>`;
}

// ── ป้ายกล่อง (กองกล่อง · ข้อเสนอ 2) ────────────────────────────────────────────────
export type BoxLabelOpts = {
  boxes: WhBox[];
  /** ที่อยู่กล่องเป็นภาษาคน */
  where: (b: WhBox) => string;
  /** QR (data-url) ต่อกล่อง — สแกนแล้วเปิดตำแหน่งกล่องในคลัง 3D */
  qr: Record<string, string>;
  /** a4 = 8 ป้ายต่อแผ่น · sticker = ป้าย 100×75 มม. 1 ใบต่อหน้า */
  layout: "a4" | "sticker";
  printedAt: string;
};
/** ใบพิมพ์ป้ายกล่อง: รหัสกล่องตัวใหญ่ + QR + ของข้างใน (ไม่เกิน 6 บรรทัด) + ขนาด + ที่อยู่ */
export function buildBoxLabels(o: BoxLabelOpts): string {
  const label = (b: WhBox) => {
    const lines = b.contents.slice(0, 6).map((l) => `<tr><td class="c">${escapeHtml(l.code)}</td><td>${escapeHtml(l.name)}</td><td class="q">×${(Math.round(l.qty * 100) / 100).toLocaleString("th-TH")}${l.unit ? " " + escapeHtml(l.unit) : ""}</td></tr>`).join("");
    const more = b.contents.length > 6 ? `<div class="more">และอีก ${b.contents.length - 6} รายการ</div>` : "";
    return `<div class="lb"><div class="top"><div><div class="code"><span class="sw" style="background:${boxColor(b)}"></span>${escapeHtml(b.code)}</div><div class="sub">${escapeHtml(boxSizeText(b))}</div><div class="sub">${escapeHtml(o.where(b))}</div></div>${o.qr[b.id] ? `<img class="qr" src="${o.qr[b.id]}" alt="QR ${escapeHtml(b.code)}"/>` : ""}</div>
<table>${lines || '<tr><td colspan="3" class="empty">กล่องว่าง</td></tr>'}</table>${more}${b.note ? `<div class="note">${escapeHtml(b.note)}</div>` : ""}</div>`;
  };
  const a4 = o.layout === "a4";
  const css = `@page { size: ${a4 ? "A4" : "100mm 75mm"}; margin: ${a4 ? "8mm" : "3mm"}; }
* { box-sizing: border-box; } body { margin: 0; font-family: Sarabun, "Noto Sans Thai", system-ui, sans-serif; color: #1A1A18; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.doc { width: ${a4 ? "194mm" : "94mm"}; margin: 0 auto; background: #fff; }
.grid { display: grid; grid-template-columns: ${a4 ? "1fr 1fr" : "1fr"}; gap: ${a4 ? "4mm" : "0"}; }
.lb { border: ${a4 ? "0.6px dashed #888780" : "none"}; padding: 3mm; height: ${a4 ? "68mm" : "69mm"}; overflow: hidden; break-inside: avoid; ${a4 ? "" : "break-after: page;"} }
.top { display: flex; justify-content: space-between; gap: 2mm; } .code { font-size: 22px; font-weight: 700; display: flex; align-items: center; gap: 2mm; }
.sw { display: inline-block; width: 4mm; height: 4mm; border-radius: 1mm; border: 0.3px solid #0003; }
.sub { font-size: 10px; color: #5F5E5A; } .qr { width: 24mm; height: 24mm; }
table { width: 100%; border-collapse: collapse; margin-top: 2mm; font-size: 10.5px; } td { border-top: 0.4px solid #D3D1C7; padding: 0.8mm 1mm; vertical-align: top; }
td.c { font-family: ui-monospace, Menlo, Consolas, monospace; white-space: nowrap; font-size: 9.5px; } td.q { text-align: right; white-space: nowrap; font-weight: 600; } td.empty { color: #888780; }
.more, .note { font-size: 9.5px; color: #5F5E5A; margin-top: 1mm; }`;
  return `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>ป้ายกล่อง ${o.boxes.length} ใบ</title><style>${css}</style></head><body><div class="doc"><div class="grid">${o.boxes.map(label).join("")}</div></div></body></html>`;
}

// ── ป้ายติดชั้นวาง (ของในชั้นวาง · ข้อเสนอ 4) ──────────────────────────────────────────
export type RackLabelOpts = {
  /** ชั้นวาง หรือ ตู้/ชั้นเลื่อน (ที่เก็บ) */
  racks: { rack: Pick<WhHolder, "id" | "code" | "levels" | "bins" | "units" | "title">; where: string }[];
  items: WhBinItem[];
  boxes: WhBox[];
  /** QR (data-url) ต่อชั้นวาง — สแกนแล้วเปิดคลัง 3D ที่ชั้นวางนั้น */
  qr: Record<string, string>;
  printedAt: string;
  /** ใบนับ (คลัง 3D ป๊อปชั้นวาง · 2026-12-16 ข้อเสนอ 7): ทุกช่องมีแถว · ไม่โชว์ยอดในระบบ (นับแบบไม่เห็นยอด) · ช่องเขียน "นับได้" · QR เปิดหน้านับ */
  countSheet?: boolean;
};
/** ใบนับรายชั้นวาง: ช่องละแถว (มีของ = ชื่อของ + ช่องเขียนจำนวน · ว่าง = ช่องเขียนของที่เจอ) */
function countSheetLevels(rack: RackLabelOpts["racks"][number]["rack"], lines: ReturnType<typeof rackLines>): string {
  const binsPer = rack.bins * rack.units.length;
  return Array.from({ length: rack.levels }, (_, i) => rack.levels - i).map((lv) => {
    const rows = Array.from({ length: binsPer }, (_, k) => k + 1).map((b) => {
      const ls = lines.filter((x) => x.level === lv && x.bin === b);
      const bin = escapeHtml(holderBinLabel(rack, b).replace("ช.", "ช่อง "));
      if (!ls.length) return `<tr><td class="b">${bin}</td><td class="c"></td><td class="empty">ว่าง — เจอของให้เขียนรหัส/ชื่อ</td><td class="w"></td></tr>`;
      return ls.map((x, n) => `<tr><td class="b">${n ? "" : bin}</td><td class="c">${escapeHtml(x.line.code)}</td><td>${escapeHtml(x.line.name)}${x.kind === "box" ? ` <span class="bx">กล่อง ${escapeHtml(x.box.code)}</span>` : ""}</td><td class="w">${x.line.unit ? `<span class="u">${escapeHtml(x.line.unit)}</span>` : ""}</td></tr>`).join("");
    }).join("");
    return `<div class="lv"><div class="lvh">ระดับ ${lv}${lv === rack.levels ? " (บนสุด)" : lv === 1 ? " (ล่าง)" : ""}</div><table><tr class="hd"><td class="b">ช่อง</td><td class="c">รหัส</td><td>สินค้า</td><td class="w">นับได้</td></tr>${rows}</table></div>`;
  }).join("");
}
/** ใบพิมพ์ป้ายติดชั้นวาง: 1 ชั้นวาง = 1 หน้า A4 · รหัสตัวใหญ่ + QR + ของแยกตามระดับ (บน→ล่าง) · ของในกล่องบอกรหัสกล่อง */
export function buildRackLabels(o: RackLabelOpts): string {
  const page = ({ rack, where }: RackLabelOpts["racks"][number]) => {
    const lines = rackLines(rack.id, o.items, o.boxes);
    if (o.countSheet) {
      return `<section class="pg"><div class="top"><div><div class="sub">ใบนับสต๊อก</div><div class="code">${escapeHtml(rack.code)}</div><div class="sub">${escapeHtml(rack.title)} · ${escapeHtml(where)} · ${rack.levels} ระดับ × ${rack.bins * rack.units.length} ช่อง</div></div>${o.qr[rack.id] ? `<img class="qr" src="${o.qr[rack.id]}" alt="QR ${escapeHtml(rack.code)}"/>` : ""}</div>${countSheetLevels(rack, lines)}<div class="sign"><span>นับโดย ____________________</span><span>วันที่ ____ / ____ / ______</span><span>เวลา ______</span></div><div class="foot">พิมพ์ ${escapeHtml(o.printedAt)} · สแกน QR เพื่อเปิดหน้านับที่ชั้นวางนี้ แล้วกรอกผลตามใบนี้ · ใบนี้ไม่โชว์ยอดในระบบ (นับตามของจริง)</div></section>`;
    }
    const levels = Array.from({ length: rack.levels }, (_, i) => rack.levels - i).map((lv) => {
      const ls = lines.filter((x) => x.level === lv);
      const rows = ls.map((x) => `<tr><td class="b">${escapeHtml(holderBinLabel(rack, x.bin).replace("ช.", "ช่อง "))}</td><td class="c">${escapeHtml(x.line.code)}</td><td>${escapeHtml(x.line.name)}${x.kind === "box" ? ` <span class="bx">กล่อง ${escapeHtml(x.box.code)}</span>` : ""}</td><td class="q">${(Math.round(x.line.qty * 1000) / 1000).toLocaleString("th-TH")}${x.line.unit ? " " + escapeHtml(x.line.unit) : ""}</td></tr>`).join("");
      return `<div class="lv"><div class="lvh">ระดับ ${lv}${lv === rack.levels ? " (บนสุด)" : lv === 1 ? " (ล่าง)" : ""}</div>${rows ? `<table>${rows}</table>` : '<div class="empty">ว่าง</div>'}</div>`;
    }).join("");
    return `<section class="pg"><div class="top"><div><div class="code">${escapeHtml(rack.code)}</div><div class="sub">${escapeHtml(rack.title)} · ${escapeHtml(where)} · ${rack.levels} ระดับ × ${rack.bins} ช่อง${rack.units.length > 1 ? ` × ${rack.units.length} ตู้` : ""}</div></div>${o.qr[rack.id] ? `<img class="qr" src="${o.qr[rack.id]}" alt="QR ${escapeHtml(rack.code)}"/>` : ""}</div>${levels}<div class="foot">พิมพ์ ${escapeHtml(o.printedAt)} · สแกน QR เพื่อดูของล่าสุดในคลัง 3D</div></section>`;
  };
  const css = `@page { size: A4; margin: 10mm; }
* { box-sizing: border-box; } body { margin: 0; font-family: Sarabun, "Noto Sans Thai", system-ui, sans-serif; color: #1A1A18; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.pg { width: 190mm; margin: 0 auto; background: #fff; padding: 2mm; break-after: page; }
.top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1.2px solid #1A1A18; padding-bottom: 3mm; margin-bottom: 3mm; }
.code { font-size: 44px; font-weight: 700; line-height: 1; } .sub { font-size: 12px; color: #5F5E5A; margin-top: 2mm; } .qr { width: 32mm; height: 32mm; }
.lv { margin-bottom: 2.5mm; break-inside: avoid; } .lvh { font-size: 13px; font-weight: 700; background: #F1EFE8; padding: 1mm 2mm; border-radius: 1mm; }
table { width: 100%; border-collapse: collapse; font-size: 11.5px; } td { border-bottom: 0.4px solid #D3D1C7; padding: 1mm 1.5mm; vertical-align: top; }
td.b { width: 22mm; white-space: nowrap; color: #5F5E5A; } td.c { width: 30mm; font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 10.5px; white-space: nowrap; } td.q { width: 24mm; text-align: right; font-weight: 600; white-space: nowrap; }
.bx { font-size: 9.5px; color: #854F0B; background: #FAEEDA; border-radius: 1mm; padding: 0 1mm; } .empty { font-size: 11px; color: #888780; padding: 1mm 2mm; }
.foot { font-size: 9.5px; color: #888780; margin-top: 3mm; }
td.w { width: 26mm; border-left: 0.4px solid #D3D1C7; text-align: right; } td.empty { color: #888780; font-size: 10.5px; } .u { font-size: 9.5px; color: #888780; }
tr.hd td { font-size: 10px; color: #5F5E5A; border-bottom: 0.8px solid #888780; } .sign { display: flex; gap: 8mm; font-size: 12px; margin-top: 5mm; }`;
  return `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>${o.countSheet ? "ใบนับ" : "ป้ายชั้นวาง"} ${o.racks.length} ตัว<style>${css}</style></head><body>${o.racks.map(page).join("")}</body></html>`;
}
