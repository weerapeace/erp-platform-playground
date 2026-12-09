/**
 * ส่วนนับ (เปิดรอบนับจากผังคลัง 3D · pure — ใช้ทั้งป๊อปเลือกขอบเขต, API และเทสต์)
 *   เจ้าของเลือก 2026-12-09 แบบ A + ข้อเสนอ 1-3:
 *   - รอบนับ = 1 รอบต่อโซนสต็อก (เหมือนเดิม · ปรับยอดเมื่อนับครบทุกช่องของโซน = lib/stock-count-round)
 *   - ขอบเขตที่เลือกจากผัง (ตึก / ชั้น / โซน / ชั้นวางหลายตัว) = "ส่วนนับ" ในรอบของโซนนั้น + คนนับ
 *   - เลือกคละโซน → แยกเข้ารอบของแต่ละโซนอัตโนมัติ · ที่เก็บที่ยังไม่ตั้งโซน = เตือน ไม่เข้ารอบ
 *   - ขอบเขตซ้อนกับส่วนที่มีคนนับอยู่ = เตือน (เลือกนับร่วมได้)
 *   scopePreset  ชิปลัด ทั้งตึก/ทั้งชั้น/ทั้งโซน → id ที่เก็บ
 *   scopeLabel   ชื่อขอบเขต เช่น "ตึก NCM 2F · R-01–R-05"
 *   splitByZone  แยกที่เก็บตามโซนสต็อก
 *   partOverlaps ที่เก็บที่อยู่ในส่วนนับอื่นที่ยังเปิดอยู่
 *   myPartHolders ที่เก็บของส่วนที่ฉันนับ (ปุ่ม "ส่วนของฉัน" / ช่องถัดไปของฉัน)
 */
import { holdersOfFloor, type WhHolder, type WhLayoutTree } from "./warehouse-layout";

export type CountPart = {
  id: string; label: string; holders: string[];
  /** คนนับ (อีเมล) · null = ใครก็ได้ */
  by: string | null; by_name?: string | null;
  created_by?: string | null; created_at?: string;
  cancelled_at?: string | null; cancelled_by?: string | null;
};
export type ScopePreset = { kind: "building"; id: string } | { kind: "floor"; id: string } | { kind: "zone"; id: string };
type TreeLite = Pick<WhLayoutTree, "buildings" | "floors" | "racks" | "items">;

const isParked = (tree: TreeLite, id: string) => !!(tree.racks.find((r) => r.id === id)?.parked || (tree.items.find((x) => x.id === id) as { parked?: boolean } | undefined)?.parked);

/** ที่เก็บทั้งหมด (ชั้นวาง + ตู้/ชั้นเลื่อน) ที่วางอยู่บนผัง (ไม่นับตัวที่จอดไว้ที่พัก) พร้อมตึก/ชั้น · เรียงตามผัง */
export function allHolders(tree: TreeLite): (WhHolder & { buildingId: string })[] {
  const out: (WhHolder & { buildingId: string })[] = [];
  const floors = [...tree.floors].sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
  for (const b of [...tree.buildings].sort((x, y) => x.sort - y.sort || x.code.localeCompare(y.code)))
    for (const f of floors.filter((x) => x.building_id === b.id))
      for (const h of holdersOfFloor(tree, f.id)) if (!isParked(tree, h.id)) out.push({ ...h, buildingId: b.id });
  return out;
}

export function scopePreset(tree: TreeLite, p: ScopePreset): string[] {
  return allHolders(tree).filter((h) => (p.kind === "building" ? h.buildingId === p.id : p.kind === "floor" ? h.floor_id === p.id : h.warehouse_id === p.id)).map((h) => h.id);
}

/** รายชื่อรหัสสั้น ๆ: เลขติดกันยุบเป็นช่วง "R-01, R-03–R-15" (ไม่ให้ช่วงกินตัวที่ไม่ได้เลือก) · ช่วงเยอะเกิน 4 = "R-01 … R-20 (12 ตัว)" */
export function codeRange(codes: string[]): string {
  const c = [...new Set(codes)].sort((a, b) => a.localeCompare(b, "th", { numeric: true }));
  if (!c.length) return "";
  const split = (s: string) => { const m = /^(.*?)(\d+)$/.exec(s); return m ? { pre: m[1], n: Number(m[2]) } : null; };
  const runs: string[][] = [];
  for (const code of c) {
    const last = runs[runs.length - 1]; const prev = last?.[last.length - 1];
    const a = prev ? split(prev) : null, b = split(code);
    if (last && a && b && a.pre === b.pre && b.n === a.n + 1) last.push(code); else runs.push([code]);
  }
  const txt = runs.map((r) => (r.length >= 3 ? `${r[0]}–${r[r.length - 1]}` : r.join(", ")));
  return txt.length <= 4 ? txt.join(", ") : `${c[0]} … ${c[c.length - 1]} (${c.length} ตัว)`;
}

/** ชื่อขอบเขต: ครบทั้งตึก = "ตึก NCM" · ครบทั้งชั้น = "ตึก NCM ชั้น 2F" · บางส่วน = "ตึก NCM 2F · R-01–R-05" · หลายชั้นต่อด้วย " + " */
export function scopeLabel(tree: TreeLite, ids: string[]): string {
  const want = new Set(ids);
  const all = allHolders(tree);
  const parts: string[] = [];
  for (const b of tree.buildings) {
    const inB = all.filter((h) => h.buildingId === b.id);
    const pick = inB.filter((h) => want.has(h.id));
    if (!pick.length) continue;
    const bName = b.name?.trim() || `ตึก ${b.code}`;
    if (pick.length === inB.length && new Set(inB.map((h) => h.floor_id)).size > 1) { parts.push(bName); continue; }
    for (const f of tree.floors.filter((x) => x.building_id === b.id).sort((x, y) => x.sort - y.sort)) {
      const inF = inB.filter((h) => h.floor_id === f.id);
      const pf = inF.filter((h) => want.has(h.id));
      if (!pf.length) continue;
      parts.push(pf.length === inF.length ? `${bName} ชั้น ${f.name}` : `${bName} ${f.name} · ${codeRange(pf.map((h) => h.code))}`);
    }
  }
  return parts.join(" + ");
}

/** แยกตามโซนสต็อก · noZone = ที่เก็บที่ยังไม่ตั้งโซน (ต้องไปตั้งในผังคลังก่อน) */
export function splitByZone(tree: TreeLite, ids: string[]): { zones: Map<string, string[]>; noZone: string[] } {
  const want = new Set(ids);
  const zones = new Map<string, string[]>(); const noZone: string[] = [];
  for (const h of allHolders(tree)) {
    if (!want.has(h.id)) continue;
    if (!h.warehouse_id) { noZone.push(h.id); continue; }
    zones.set(h.warehouse_id, [...(zones.get(h.warehouse_id) ?? []), h.id]);
  }
  return { zones, noZone };
}

export const activeParts = (parts: CountPart[] | null | undefined) => (parts ?? []).filter((p) => !p.cancelled_at);

/** ที่เก็บ → ส่วนนับที่เปิดอยู่ (รอบที่กำลังนับเท่านั้น) */
export function busyHolders(rounds: { id: string; count_no: string | null; status: string; parts?: CountPart[] | null }[]): Map<string, { count_id: string; count_no: string | null; part: CountPart }> {
  const m = new Map<string, { count_id: string; count_no: string | null; part: CountPart }>();
  for (const r of rounds) if (r.status === "counting") for (const p of activeParts(r.parts)) for (const h of p.holders) if (!m.has(h)) m.set(h, { count_id: r.id, count_no: r.count_no, part: p });
  return m;
}

export function partOverlaps(rounds: Parameters<typeof busyHolders>[0], ids: string[]) {
  const busy = busyHolders(rounds);
  return ids.filter((id) => busy.has(id)).map((id) => ({ holder: id, ...busy.get(id)! }));
}

/** ที่เก็บในส่วนที่ฉันเป็นคนนับ (ในรอบนี้) · ว่าง = ไม่มีส่วนของฉัน */
export function myPartHolders(parts: CountPart[] | null | undefined, me: string | null | undefined): string[] {
  const e = (me ?? "").trim().toLowerCase();
  if (!e) return [];
  return [...new Set(activeParts(parts).filter((p) => (p.by ?? "").toLowerCase() === e).flatMap((p) => p.holders))];
}

/** ตรวจ/ทำความสะอาดส่วนนับที่รับจากหน้าเว็บ (ฝั่ง API) */
export function cleanPartInput(v: { holders?: unknown; label?: unknown; by?: unknown; by_name?: unknown }): { holders: string[]; label: string; by: string | null; by_name: string | null } | null {
  const holders = Array.isArray(v.holders) ? [...new Set(v.holders.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length < 64))].slice(0, 500) : [];
  if (!holders.length) return null;
  const str = (x: unknown, n: number) => (typeof x === "string" ? x.trim().slice(0, n) : "");
  return { holders, label: str(v.label, 160), by: str(v.by, 200) || null, by_name: str(v.by_name, 120) || null };
}
