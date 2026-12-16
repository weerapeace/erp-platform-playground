/**
 * ตัวแนะนำการเก็บตามความเร็วขาย บนผังคลัง 3D (เจ้าของเลือก 2026-12-16 · ข้อ 3.1-3.4) — กติกาล้วน ๆ (เทสต์ lib/__tests__/warehouse-slotting.test.ts)
 *
 * 3.1 ความเร็วต่อสินค้า = "หยิบกี่ครั้งใน 90 วัน" (บรรทัดขายบนร้าน + ครั้งที่เบิกออกจากคลัง) — นับครั้งไม่นับจำนวน
 *     เพราะวัตถุดิบนับเป็นเมตร สินค้านับเป็นชิ้น และที่เก็บดีคือที่ที่ต้องเดินไปบ่อย · เกณฑ์ปรับได้ (ui_config wh_speed_settings)
 *     ตัวอ่านยอด: lib/warehouse-slotting-server (ใช้ loadPlatformOrders / loadOrderItems / countsAsSale ตัวเดียวกับรายงานสินค้าจมทุน)
 * 3.2 สีตามความเร็ว: ช่องที่มีของ = สีของตัวที่เร็วที่สุดในช่อง · โซนสี (paint) ตั้ง speed_role = โซนขายดี / โซนของช้า
 * 3.3 ควรย้าย: ของขายดีที่อยู่ที่ไม่ดี → ช่องว่างที่ดีกว่า · ของไม่ขยับที่กินที่ดี → ช่องว่างที่แย่กว่า
 * 3.4 ที่ดี = ระดับเอว-อก (0.7-1.5 ม.) + ใกล้ทางเข้า/บันได + ชั้นล่างของตึก + อยู่ในโซนขายดี
 */
import {
  holderBinCode, holderBinsAt, holderIdOf, holdersOfFloor, rackLevelHeights, ITEM_DEF,
  type WhBinItem, type WhBox, type WhBuilding, type WhFloor, type WhFloorItem, type WhFloorPart, type WhFloorZone, type WhHolder, type WhLayoutTree, type WhRack,
} from "@/lib/warehouse-layout";

export const SPEED_DAYS = 90;
export { WH_MOVE_CHECK } from "@/lib/warehouse-move-check";
export const SPEED_SETTINGS_KEY = "wh_speed_settings";
export type SpeedTier = "fast" | "mid" | "slow" | "idle";
export const SPEED_TIERS: SpeedTier[] = ["fast", "mid", "slow", "idle"];
/** เกณฑ์: หยิบ ≥ fast ครั้ง/90 วัน = ขายดี · ≥ mid = ปานกลาง · ≥ 1 = ช้า · 0 = ไม่ขยับ */
export type SpeedSettings = { fast: number; mid: number };
export const DEFAULT_SPEED_SETTINGS: SpeedSettings = { fast: 20, mid: 5 };
export function cleanSpeedSettings(v: unknown): SpeedSettings {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const n = (x: unknown, d: number) => { const k = Math.round(Number(x)); return Number.isFinite(k) && k >= 1 && k <= 100000 ? k : d; };
  const mid = n(o.mid, DEFAULT_SPEED_SETTINGS.mid);
  const fast = Math.max(mid + 1, n(o.fast, DEFAULT_SPEED_SETTINGS.fast));
  return { fast, mid };
}

/** ยอดของ 1 SKU ในช่วง 90 วัน (ไม่มีเงิน — โชว์ได้ทุกคนที่ดูผังได้) */
export type SkuPicks = { sale_lines: number; sale_qty: number; use_moves: number; use_qty: number };
export const picksOf = (p: SkuPicks | null | undefined) => (p ? p.sale_lines + p.use_moves : 0);
export function speedTier(p: SkuPicks | null | undefined, s: SpeedSettings): SpeedTier {
  const n = picksOf(p);
  return n >= s.fast ? "fast" : n >= s.mid ? "mid" : n >= 1 ? "slow" : "idle";
}
const RANK: Record<SpeedTier, number> = { fast: 3, mid: 2, slow: 1, idle: 0 };
export const fasterTier = (a: SpeedTier | null, b: SpeedTier | null): SpeedTier | null => (!a ? b : !b ? a : RANK[a] >= RANK[b] ? a : b);

type T = (th: string, en: string) => string;
export const SPEED_COLOR: Record<SpeedTier, string> = { fast: "#1D9E75", mid: "#378ADD", slow: "#EF9F27", idle: "#A8A6A0" };
export function speedLabel(t: T, tier: SpeedTier): string {
  return { fast: t("ขายดี", "Fast"), mid: t("ปานกลาง", "Medium"), slow: t("ช้า", "Slow"), idle: t("ไม่ขยับ", "Not moving") }[tier];
}

// ── 3.4 ที่ดี/ไม่ดีของช่อง ──
export type SpeedRole = "fast" | "slow";
export const isSpeedRole = (v: unknown): v is SpeedRole => v === "fast" || v === "slow";
export type PlaceReason = "high" | "low" | "far" | "upper" | "slow_zone" | "fast_zone";
export type PlaceScore = { score: number; z: number; reasons: PlaceReason[] };
export function placeReasonLabel(t: T, r: PlaceReason): string {
  return {
    high: t("สูงเกินเอื้อม", "Above reach"), low: t("ต่ำต้องก้ม", "Too low"), far: t("ไกลทางเข้า", "Far from entrance"),
    upper: t("อยู่ชั้นบน", "Upper floor"), slow_zone: t("อยู่ในโซนของช้า", "In slow zone"), fast_zone: t("อยู่ในโซนขายดี", "In fast zone"),
  }[r];
}
/** ระดับมือ: เอว-อก = ดีสุด · เข่า/เหนือหัวนิดหน่อย = พอใช้ · พื้น/สูงเกิน = แย่ */
export function levelScore(z: number): number {
  return z >= 0.7 && z <= 1.5 ? 1 : z >= 0.4 && z <= 1.8 ? 0.6 : 0.25;
}
/** ความสูงกลางช่อง (เมตรจากพื้น) — ระดับ 1 = ล่างสุด */
export function binMidZ(tree: Pick<WhLayoutTree, "racks" | "items">, h: Pick<WhHolder, "id" | "kind">, level: number): number {
  if (h.kind === "rack") {
    const r = tree.racks.find((x) => x.id === h.id); if (!r) return 1;
    const hs = rackLevelHeights(r); let z = 0.1;
    for (let i = 0; i < level - 1; i++) z += hs[i] ?? 0;
    return z + (hs[level - 1] ?? 0.4) / 2;
  }
  const it = tree.items.find((x) => x.id === h.id); if (!it) return 1;
  return it.elev + (level - 0.5) * (it.height / Math.max(1, it.levels));
}
type Pt = { x: number; y: number };
const center = (p: { pos_x: number; pos_y: number; width: number; depth: number }): Pt => ({ x: p.pos_x + p.width / 2, y: p.pos_y + p.depth / 2 });
/** จุดที่คนเดินเข้าชั้น: ประตู (โซน/โครง) · ชั้นบน = บันได/ลิฟต์ด้วย · ไม่มีเลย = กลางขอบหน้า */
export function entrancePoints(o: { zones: WhFloorZone[]; parts: WhFloorPart[]; upper: boolean; W: number; D: number }): Pt[] {
  const pts = [
    ...o.zones.filter((z) => z.kind === "door" || (o.upper && z.kind === "lift")).map(center),
    ...o.parts.filter((p) => p.kind === "door" || (o.upper && p.kind === "stairs")).map(center),
  ];
  return pts.length ? pts : [{ x: o.W / 2, y: o.D }];
}
const inside = (p: Pt, z: WhFloorZone) => p.x >= z.pos_x && p.x <= z.pos_x + z.width && p.y >= z.pos_y && p.y <= z.pos_y + z.depth;
export function placeScore(o: { z: number; at: Pt; entrances: Pt[]; diag: number; floorIdx: number; zones: WhFloorZone[] }): PlaceScore {
  const reasons: PlaceReason[] = [];
  const ls = levelScore(o.z);
  if (ls < 1) reasons.push(o.z > 1.5 ? "high" : "low");
  const d = Math.min(...o.entrances.map((e) => Math.hypot(e.x - o.at.x, e.y - o.at.y)));
  const ds = 1 - Math.min(1, d / Math.max(1, o.diag));
  if (ds < 0.5) reasons.push("far");
  if (o.floorIdx > 0) reasons.push("upper");
  const role = o.zones.find((z) => z.kind === "paint" && z.speed_role && inside(o.at, z))?.speed_role ?? null;
  if (role === "slow") reasons.push("slow_zone");
  if (role === "fast") reasons.push("fast_zone");
  const adj = role === "fast" ? 0.2 : role === "slow" ? -0.2 : 0;
  const score = Math.max(0, Math.min(1, ((ls + ds) / 2) / (1 + 0.35 * o.floorIdx) + adj));
  return { score: Math.round(score * 100) / 100, z: Math.round(o.z * 100) / 100, reasons };
}

// ── ช่องทั้งตึก + ของในช่อง ──
export type SlotSku = { sku_id: string | null; code: string; name: string };
export type SlotBin = { key: string; holderId: string; floorId: string; floorName: string; level: number; bin: number; code: string; place: PlaceScore; skus: SlotSku[]; tier: SpeedTier | null };
export const binKey = (holderId: string, level: number, bin: number) => `${holderId}:${level}:${bin}`;

/** ของในแต่ละช่อง (ของวางตรง + กล่องในช่องชั้นวาง) */
export function binContents(binItems: Pick<WhBinItem, "rack_id" | "item_id" | "level" | "bin" | "sku_id" | "code" | "name">[], boxes: Pick<WhBox, "rack_id" | "level" | "bin" | "contents">[]): Map<string, SlotSku[]> {
  const out = new Map<string, SlotSku[]>();
  const add = (k: string, s: SlotSku) => { const a = out.get(k) ?? []; if (!a.some((x) => (s.sku_id ? x.sku_id === s.sku_id : x.code === s.code))) a.push(s); out.set(k, a); };
  for (const it of binItems) { const h = holderIdOf(it); if (h) add(binKey(h, it.level, it.bin), { sku_id: it.sku_id, code: it.code, name: it.name }); }
  for (const b of boxes) {
    if (!b.rack_id || b.level == null || b.bin == null) continue;
    for (const l of b.contents ?? []) add(binKey(b.rack_id, b.level, b.bin), { sku_id: l.sku_id, code: l.code, name: l.name });
  }
  return out;
}

/** ทุกช่องของทุกชั้นในตึก พร้อมคะแนนที่ + ของ + ความเร็ว */
export function slotBins(
  tree: Pick<WhLayoutTree, "floors" | "racks" | "items" | "zones" | "parts">, building: Pick<WhBuilding, "id" | "code" | "width" | "depth">,
  contents: Map<string, SlotSku[]>, tierOf: (skuId: string) => SpeedTier | null,
): SlotBin[] {
  const floors = tree.floors.filter((f) => f.building_id === building.id).sort((a, b) => a.sort - b.sort);
  const diag = Math.hypot(building.width, building.depth);
  const out: SlotBin[] = [];
  floors.forEach((f: WhFloor, idx) => {
    const zones = tree.zones.filter((z) => z.floor_id === f.id), parts = tree.parts.filter((p) => p.floor_id === f.id);
    const entrances = entrancePoints({ zones, parts, upper: idx > 0, W: building.width, D: building.depth });
    const prefix = `${building.code}-${f.name}-`;
    for (const h of holdersOfFloor(tree, f.id)) {
      const src: WhRack | WhFloorItem | undefined = h.kind === "rack" ? tree.racks.find((r) => r.id === h.id) : tree.items.find((x) => x.id === h.id);
      if (!src || src.parked || (h.kind === "item" && !ITEM_DEF[(src as WhFloorItem).kind]?.storage)) continue;
      const at = center(src);
      for (let level = 1; level <= h.levels; level++) {
        const place = placeScore({ z: binMidZ(tree, h, level), at, entrances, diag, floorIdx: idx, zones });
        for (let bin = 1; bin <= holderBinsAt(h, level); bin++) {
          const key = binKey(h.id, level, bin), skus = contents.get(key) ?? [];
          const tier = skus.reduce<SpeedTier | null>((a, s) => fasterTier(a, s.sku_id ? tierOf(s.sku_id) : null), null);
          out.push({ key, holderId: h.id, floorId: f.id, floorName: f.name, level, bin, code: holderBinCode(prefix, h, level, bin), place, skus, tier });
        }
      }
    }
  });
  return out;
}

// ── 3.3 ควรย้าย ──
export type MoveSuggestion = { id: string; kind: "closer" | "farther"; from: SlotBin; to: SlotBin | null; tier: SpeedTier; gain: number };
export const BAD_PLACE = 0.55;
export const GOOD_PLACE = 0.7;
/** ขายดีที่อยู่ที่แย่ → ช่องว่างดีสุด · ไม่ขยับที่อยู่ที่ดี → ช่องว่างแย่สุด (ช่องปลายทางใช้ครั้งเดียว) */
export function suggestMoves(bins: SlotBin[], max = 30): MoveSuggestion[] {
  const empty = bins.filter((b) => !b.skus.length);
  const used = new Set<string>();
  const out: MoveSuggestion[] = [];
  const fast = bins.filter((b) => b.tier === "fast" && b.place.score < BAD_PLACE).sort((a, b) => a.place.score - b.place.score);
  for (const b of fast) {
    const to = empty.filter((e) => !used.has(e.key) && e.place.score >= b.place.score + 0.15).sort((x, y) => y.place.score - x.place.score)[0] ?? null;
    if (to) used.add(to.key);
    out.push({ id: `c:${b.key}`, kind: "closer", from: b, to, tier: "fast", gain: to ? Math.round((to.place.score - b.place.score) * 100) / 100 : 0 });
  }
  const idle = bins.filter((b) => b.tier === "idle" && b.place.score >= GOOD_PLACE).sort((a, b) => b.place.score - a.place.score);
  for (const b of idle) {
    const to = empty.filter((e) => !used.has(e.key) && e.place.score <= b.place.score - 0.25).sort((x, y) => x.place.score - y.place.score)[0] ?? null;
    if (to) used.add(to.key);
    out.push({ id: `f:${b.key}`, kind: "farther", from: b, to, tier: "idle", gain: to ? Math.round((b.place.score - to.place.score) * 100) / 100 : 0 });
  }
  return out.sort((a, b) => (a.kind === b.kind ? b.gain - a.gain : a.kind === "closer" ? -1 : 1)).slice(0, max);
}

/** ชื่องานย้าย (ลงเช็กลิสต์กลาง) */
export function moveTaskTitle(t: T, s: MoveSuggestion): string {
  const what = s.from.skus.map((x) => x.code).slice(0, 3).join(", ") + (s.from.skus.length > 3 ? ` +${s.from.skus.length - 3}` : "");
  const to = s.to ? s.to.code : s.kind === "closer" ? t("ช่องที่ใกล้/ระดับมือ", "a closer, hand-height bin") : t("ช่องที่ไกล/ชั้นบน", "a far or upper bin");
  return `${t("ย้าย", "Move")} ${what}: ${s.from.code} → ${to}`;
}
/** สรุปของในตึก: จำนวนช่องที่มีของ / จับคู่ความเร็วได้ / แยกตามความเร็ว */
export function speedSummary(bins: SlotBin[]): { bins: number; filled: number; known: number; by: Record<SpeedTier, number> } {
  const by: Record<SpeedTier, number> = { fast: 0, mid: 0, slow: 0, idle: 0 };
  let filled = 0, known = 0;
  for (const b of bins) { if (!b.skus.length) continue; filled++; if (b.tier) { known++; by[b.tier]++; } }
  return { bins: bins.length, filled, known, by };
}
