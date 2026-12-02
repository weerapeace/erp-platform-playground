/**
 * คิดผ้าก่อนซื้อ × วางตามทรงจริง (true-shape nesting · เจ้าของขอ 2026-12-02 "ทรงแปลก ๆ ให้เลือก Nesting แบบคุ้มที่สุด")
 *   ใช้ตัววางทรงจริงตัวเดิม lib/pattern-nest (nestShapes) — ไม่สร้างตัววางใหม่
 *   • ตัดต่อเนื่อง (ม้วน): วางทั้งงานบนผ้ากว้าง = หน้าใช้ได้ ความยาวเปิด
 *   • ตัดเป็นแผ่น: วางทีละแผ่น (ยาววางได้ = ยาวแผ่น − ขอบ) · แผ่นที่วางเหมือนกันนับซ้ำ (ไม่วางซ้ำทุกแผ่น → เร็ว)
 *   • แปลงผลเป็นรูปแบบผังเดิม (FabricResult) + ทรงจริงต่อชิ้น (pts) → ผังบนจอ/ใบพิมพ์ใช้ต่อได้เลย
 * ใช้ที่: components/pattern-sheet/nest.worker.ts (panel) · app/fabric-calc/buy-calc · เทสต์ lib/__tests__/fabric-nest.test.ts
 */
import { nestShapes, type NestItem, type NestPlace, type NestResult, type NPt } from "./pattern-nest";
import type { BuyPiece } from "./fabric-buy";
import type { FabricItem, FabricResult } from "./fabric-calc";

export type NestPanelsResult = {
  ok: boolean;
  sheets: { places: NestPlace[]; count: number }[];   // แบบแผ่น + จำนวนแผ่นที่วางแบบนี้
  total_sheets: number;
  approx: boolean;                                    // คำนวณครบทุกแผ่นไม่ทัน → แผ่นท้ายประมาณจากพื้นที่
  failed: string[];                                   // ชิ้นที่ใหญ่เกินแผ่น
};

const area = (P: NPt[]) => { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) / 2; };

/** ชิ้นตัด → ชิ้นของตัววางทรงจริง (เผื่อหด · ทางผ้า · ชิ้นห้ามหมุน = ทางเดียว) · ชิ้นไม่มีทรง = สี่เหลี่ยมตามกว้าง×ยาว */
export function nestItemsFromPieces(pieces: BuyPiece[], qty: number, o: { shrinkPct?: number; rotate?: boolean }): NestItem[] {
  const k = 1 + Math.max(0, Number(o.shrinkPct) || 0) / 100;
  return pieces.filter((p) => p.width_cm > 0 && p.length_cm > 0 && (p.per_unit > 0 || (p.total ?? 0) > 0)).map((p) => ({
    key: p.key, label: p.label || `${p.width_cm}×${p.length_cm}`,
    outline: (p.outline && p.outline.length >= 3 ? p.outline : [[0, 0], [p.width_cm, 0], [p.width_cm, p.length_cm], [0, p.length_cm]] as NPt[]).map(([x, y]) => [x * k, y * k] as NPt),
    qty: Math.round((p.total ?? 0) > 0 ? p.total! : p.per_unit * Math.max(0, qty)),
    rot: p.no_rotate ? "none" : o.rotate === false ? "grain" : "free",
  }));
}

/**
 * วางทรงจริงทีละแผ่น — แผ่นแรกวางเต็มแล้วนับว่าวางแบบเดียวกันซ้ำได้กี่แผ่น · ส่งชิ้นเข้าตัววางแค่พอเต็มแผ่น (กันวางเกินแล้วช้า)
 */
export function nestPanels(items: NestItem[], width: number, sheetLen: number, gap: number, o: { maxCalls?: number; onSheet?: (n: number) => void } = {}): NestPanelsResult {
  const rem = new Map(items.map((i) => [i.key, Math.max(0, Math.round(i.qty))]));
  const areaOf = new Map(items.map((i) => [i.key, area(i.outline)]));
  const sheets: NestPanelsResult["sheets"] = [];
  const failed = new Set<string>();
  const left = () => [...rem.values()].reduce((s, n) => s + n, 0);
  let calls = 0;
  const maxCalls = o.maxCalls ?? 14;
  while (left() > 0 && calls < maxCalls) {
    const remArea = items.reduce((s, i) => s + (rem.get(i.key) ?? 0) * (areaOf.get(i.key) ?? 0), 0);
    const ratio = Math.min(1, (width * sheetLen * 1.35) / Math.max(1, remArea));
    const batch = items.map((i) => ({ ...i, qty: Math.min(rem.get(i.key) ?? 0, Math.ceil((rem.get(i.key) ?? 0) * ratio) + 1) })).filter((i) => i.qty > 0);
    const r: NestResult = nestShapes(batch, { width, gap, maxLength: sheetLen });
    calls++;
    const comp = new Map<string, number>();
    for (const p of r.places) comp.set(p.key, (comp.get(p.key) ?? 0) + 1);
    if (!comp.size) { for (const i of batch) failed.add(i.label); break; }
    let rep = Infinity;
    for (const [k2, c] of comp) rep = Math.min(rep, Math.floor((rem.get(k2) ?? 0) / c));
    rep = Math.max(1, rep === Infinity ? 1 : rep);
    for (const [k2, c] of comp) rem.set(k2, Math.max(0, (rem.get(k2) ?? 0) - c * rep));
    sheets.push({ places: r.places, count: rep });
    o.onSheet?.(sheets.reduce((s, x) => s + x.count, 0));
    // ชิ้นที่ไม่เคยลงแผ่นได้เลย (ใหญ่เกินแผ่น) → ตัดทิ้ง ไม่วนหา
    for (const i of batch) if (!comp.has(i.key) && r.failed.includes(i.label) && (areaOf.get(i.key) ?? 0) > 0 && sheets.length === 1) { failed.add(i.label); rem.set(i.key, 0); }
  }
  let approx = false;
  if (left() > 0 && sheets.length) {
    // คำนวณไม่ทัน → ประมาณแผ่นที่เหลือจากพื้นที่ต่อแผ่นของแบบที่วางได้
    const last = sheets[sheets.length - 1];
    const perSheet = last.places.reduce((s, p) => s + (areaOf.get(p.key) ?? 0), 0) || 1;
    const remArea = items.reduce((s, i) => s + (rem.get(i.key) ?? 0) * (areaOf.get(i.key) ?? 0), 0);
    last.count += Math.ceil(remArea / perSheet);
    approx = true;
  }
  return { ok: sheets.length > 0 && failed.size === 0, sheets, total_sheets: sheets.reduce((s, x) => s + x.count, 0), approx, failed: [...failed] };
}

const toItem = (p: NestPlace): FabricItem & { pts: NPt[] } => {
  const xs = p.pts.map((q) => q[0]), ys = p.pts.map((q) => q[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { key: p.key, label: p.label, x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y, rotated: p.rot === 90 || p.rot === 270, pts: p.pts };
};
const base = (pieceArea: number, usedLen: number, width: number): Omit<FabricResult, "rows"> => ({
  ok: true, totalPieces: 0, usedLengthCm: usedLen, lengthWithWasteCm: usedLen, yards: usedLen / 91.44, meters: usedLen / 100,
  pieceAreaCm2: pieceArea, fabricAreaCm2: usedLen * width, utilizationPercent: usedLen > 0 ? (pieceArea / (usedLen * width)) * 100 : 0,
  packEfficiencyPercent: usedLen > 0 ? (pieceArea / (usedLen * width)) * 100 : 0, naiveYards: 0, strategy: "true-shape",
});

/** ผลวางทรงจริง (ม้วน) → ผังรูปแบบเดิม */
export function rollNestToFabric(r: NestResult, width: number): FabricResult {
  const items = r.places.map(toItem);
  const pa = r.places.reduce((s, p) => s + area(p.pts), 0);
  return { ...base(pa, r.length, width), totalPieces: items.length, rows: [{ y: 0, height: r.length, used: width, items }] };
}

/** ผลวางทรงจริง (แผ่น) → ผังแบบผืน (วาดแผ่นซ้ำตามจำนวนได้ไม่เกิน maxDraw แผ่น · ใบพิมพ์รวมแบบที่เหมือนกันให้เอง) */
export function panelNestToFabric(r: NestPanelsResult, width: number, usableLen: number, panelLen: number, maxDraw = 40): FabricResult {
  const rows: FabricResult["rows"] = [];
  let s = 0;
  for (const sh of r.sheets) for (let c = 0; c < sh.count && s < maxDraw; c++, s++) rows.push({ y: 0, height: usableLen, used: width, items: sh.places.map(toItem), sheetIndex: s, yInSheet: 0 });
  const pa = r.sheets.reduce((t, sh) => t + sh.count * sh.places.reduce((u, p) => u + area(p.pts), 0), 0);
  const used = r.total_sheets * panelLen;
  return { ...base(pa, used, width), totalPieces: r.sheets.reduce((t, sh) => t + sh.count * sh.places.length, 0), rows, sheetsUsed: r.total_sheets, sheetsDrawn: s, sheets: r.total_sheets };
}
