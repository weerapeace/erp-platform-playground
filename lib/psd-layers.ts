/**
 * 🖼 อ่านเลเยอร์ไฟล์ Photoshop (.psd) — ตรรกะล้วน (ไม่มีหน้าจอ · มีเทสต์ lib/__tests__/psd-layers.test.ts)
 *   ตัวอ่านไฟล์จริง = ag-psd (public/vendor/ag-psd-34.2.0.js · MIT) โหลดตอนใช้ใน components/psd-splitter/read.ts
 *   ไฟล์นี้: แปลงต้นไม้เลเยอร์ → รายการให้ติ๊ก · ชิ้นที่จะบันทึก (กลุ่ม = รวมรูปเดียว / แยกทีละเลเยอร์)
 *            · หาเลเยอร์พื้น · คิดตำแหน่งบนการ์ด (มม.) ตามตำแหน่งเดิมใน PSD
 * ใช้ที่: ตัวแยกชิ้นจากไฟล์ออกแบบ (components/vector-splitter → psd-splitter) · ตัวออกแบบการ์ด (วางตามตำแหน่งเดิม)
 */

export const PSD_ACCEPT = ".psd,image/vnd.adobe.photoshop";
export function isPsdFile(f: { name: string; type?: string }): boolean {
  return /\.psd$/i.test(f.name) || f.type === "image/vnd.adobe.photoshop";
}

/** เลเยอร์ 1 ชั้น (ข้อมูลจาก ag-psd เฉพาะที่ใช้ — ไม่มีรูป) */
export type PsdNode = {
  id: string;
  name: string;
  /** group = โฟลเดอร์ · pixel = มีรูป · empty = ไม่มีรูป (เลเยอร์ปรับสี/ว่าง) */
  kind: "group" | "pixel" | "empty";
  text: boolean;
  hidden: boolean;
  left: number; top: number; w: number; h: number;
  children: PsdNode[];
};

/** โครงจาก ag-psd ที่ต้องใช้ (children เรียงล่าง → บน) */
export type AgLayerLike = {
  name?: string; hidden?: boolean; left?: number; top?: number; right?: number; bottom?: number;
  children?: AgLayerLike[]; canvas?: unknown; text?: unknown;
};

/** ต้นไม้จาก ag-psd → PsdNode (คงลำดับ ล่าง → บน · id = ตำแหน่งในต้นไม้ เช่น "2.0") */
export function toNodes(layers: AgLayerLike[] | undefined, prefix = ""): PsdNode[] {
  return (layers ?? []).map((l, i) => {
    const id = prefix ? `${prefix}.${i}` : String(i);
    const isGroup = Array.isArray(l.children);
    const left = l.left ?? 0, top = l.top ?? 0;
    const w = Math.max(0, (l.right ?? left) - left), h = Math.max(0, (l.bottom ?? top) - top);
    return {
      id, name: (l.name ?? "").trim() || `เลเยอร์ ${i + 1}`,
      kind: isGroup ? "group" : l.canvas && w > 0 && h > 0 ? "pixel" : "empty",
      text: !!l.text, hidden: !!l.hidden, left, top, w, h,
      children: isGroup ? toNodes(l.children, id) : [],
    };
  });
}

/** กลุ่มนี้มีรูปให้วาดไหม (มีลูกที่เป็นรูปและไม่ซ่อน) */
export function hasPixels(n: PsdNode): boolean {
  if (n.hidden) return false;
  if (n.kind === "pixel") return true;
  return n.kind === "group" && n.children.some(hasPixels);
}

/** กรอบรวมของกลุ่ม (เฉพาะลูกที่มองเห็น) · ไม่มี = null */
export function nodeBounds(n: PsdNode): { left: number; top: number; w: number; h: number } | null {
  if (n.hidden) return null;
  if (n.kind === "pixel") return { left: n.left, top: n.top, w: n.w, h: n.h };
  if (n.kind !== "group") return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of n.children) {
    const b = nodeBounds(c); if (!b) continue;
    x0 = Math.min(x0, b.left); y0 = Math.min(y0, b.top); x1 = Math.max(x1, b.left + b.w); y1 = Math.max(y1, b.top + b.h);
  }
  return x0 === Infinity ? null : { left: x0, top: y0, w: x1 - x0, h: y1 - y0 };
}

/** ชิ้นที่จะบันทึก 1 ชิ้น = เลเยอร์เดียว หรือ ทั้งกลุ่มรวมเป็นรูปเดียว */
export type PsdUnit = { id: string; name: string; node: PsdNode; merged: boolean };

/**
 * รายการชิ้นให้ติ๊ก (เรียงบน → ล่าง เหมือน Photoshop)
 * splitGroups = id กลุ่มที่เลือก "แยกทีละเลเยอร์" (ที่เหลือ = รวมเป็นรูปเดียว)
 * เลเยอร์ไม่มีรูป (ปรับสี/ว่าง) ไม่ขึ้น
 */
export function psdUnits(nodes: PsdNode[], splitGroups: ReadonlySet<string>): (PsdUnit & { depth: number; group?: boolean })[] {
  const out: (PsdUnit & { depth: number; group?: boolean })[] = [];
  const walk = (list: PsdNode[], depth: number) => {
    for (const n of [...list].reverse()) {
      if (n.kind === "empty") continue;
      if (n.kind === "group") {
        if (!n.children.some((c) => c.kind !== "empty")) continue;
        if (splitGroups.has(n.id)) { out.push({ id: n.id, name: n.name, node: n, merged: false, depth, group: true }); walk(n.children, depth + 1); }
        else out.push({ id: n.id, name: n.name, node: n, merged: true, depth, group: true });
        continue;
      }
      out.push({ id: n.id, name: n.name, node: n, merged: false, depth });
    }
  };
  walk(nodes, 0);
  return out;
}

/** ติ๊กเริ่มต้น = ชิ้นที่มองเห็นใน PSD (ซ่อนอยู่ = ไม่ติ๊ก) · หัวกลุ่มที่แยกแล้วไม่นับเป็นชิ้น */
export function defaultTicks(units: ReturnType<typeof psdUnits>, hiddenAncestors: (id: string) => boolean): Set<string> {
  return new Set(units.filter((u) => !(u.group && !u.merged) && hasPixels(u.node) && !hiddenAncestors(u.id)).map((u) => u.id));
}

/** มีบรรพบุรุษที่ซ่อนอยู่ไหม (เช่น เลเยอร์ในกลุ่มที่ปิดตา) */
export function hiddenByParent(nodes: PsdNode[], id: string): boolean {
  const parts = id.split(".");
  let list = nodes;
  for (let i = 0; i < parts.length - 1; i++) {
    const n = list[Number(parts[i])]; if (!n) return false;
    if (n.hidden) return true;
    list = n.children;
  }
  return false;
}

/** เลเยอร์ล่างสุดที่เห็น (ระดับบนสุด) คลุมเกือบเต็มแผ่น (≥ 90% ทั้งกว้างและสูง) = น่าจะเป็นพื้น → คืน id */
export function guessBackground(nodes: PsdNode[], docW: number, docH: number): string | null {
  for (const n of nodes) {
    const b = nodeBounds(n); if (!b) continue;
    return b.w >= docW * 0.9 && b.h >= docH * 0.9 ? n.id : null;
  }
  return null;
}

/** ผังวางลงการ์ด — หน่วยพิกเซลของ PSD · items เรียงล่าง → บน (วางตามนี้ ชิ้นบนทับชิ้นล่าง) */
export type PsdLayout = {
  w: number; h: number;
  items: { assetId: string; left: number; top: number; w: number; h: number }[];
  /** ชิ้นที่ใช้เป็นพื้นการ์ด (ไม่วางเป็นชิ้น) */
  bgAssetId?: string | null;
};

/** ผัง PSD (px) → ตำแหน่งบนการ์ด (มม.) — ย่อทั้งแผ่นให้พอดีการ์ด (คงสัดส่วน) วางกลาง */
export function layoutToCard(layout: Pick<PsdLayout, "w" | "h" | "items">, cardW: number, cardH: number): { assetId: string; x: number; y: number; w: number; h: number }[] {
  const k = Math.min(cardW / Math.max(1, layout.w), cardH / Math.max(1, layout.h));
  const ox = (cardW - layout.w * k) / 2, oy = (cardH - layout.h * k) / 2;
  const r = (n: number) => Math.round(n * 100) / 100;
  return layout.items.map((it) => ({ assetId: it.assetId, x: r(ox + it.left * k), y: r(oy + it.top * k), w: r(Math.max(0.5, it.w * k)), h: r(Math.max(0.5, it.h * k)) }));
}

/** โหมดผสมสีของ Photoshop → ของ canvas (ที่ไม่มีคู่ = ปกติ) */
const BLEND: Record<string, GlobalCompositeOperation> = {
  multiply: "multiply", screen: "screen", overlay: "overlay", darken: "darken", lighten: "lighten",
  "color dodge": "color-dodge", "color burn": "color-burn", "hard light": "hard-light", "soft light": "soft-light",
  difference: "difference", exclusion: "exclusion", hue: "hue", saturation: "saturation", color: "color", luminosity: "luminosity",
  "linear dodge": "lighter",
};
export function canvasBlend(mode: string | undefined): GlobalCompositeOperation {
  return (mode && BLEND[mode]) || "source-over";
}

/** ค่าความทึบจาก ag-psd (0-1 · ไฟล์เก่าบางตัว 0-255) → 0-1 */
export function opacity01(v: number | undefined): number {
  if (v == null || !Number.isFinite(v)) return 1;
  return Math.max(0, Math.min(1, v > 1 ? v / 255 : v));
}

/** กรอบที่มีพิกเซลจริง (alpha > 0) ในรูป RGBA — ตัดขอบใส · ใสทั้งรูป = null */
export function alphaBounds(data: ArrayLike<number>, w: number, h: number): { x: number; y: number; w: number; h: number } | null {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    for (let x = 0; x < w; x++) {
      if (data[row + x * 4 + 3] > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; }
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** ย่อให้ด้านยาวไม่เกิน max (ไม่ขยาย) */
export function fitLong(w: number, h: number, max: number): { w: number; h: number; k: number } {
  const k = Math.min(1, max / Math.max(1, w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)), k };
}
