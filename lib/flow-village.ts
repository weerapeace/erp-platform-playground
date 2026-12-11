/**
 * 🏡 มุมมอง "หมู่บ้าน" ของแผนผังการทำงาน (/master/flow-map แท็บหมู่บ้าน · เจ้าของเลือก 2026-12-11 รอบ 4: ธีมหมู่บ้านแฟนตาซีโทนอุ่น · ภาพแบบ ข)
 *   บ้าน 1 หลัง = 1 ขั้นใน FLOW_JOURNEY (ทะเบียนเดิม lib/flow-map.ts) · ทางดิน = คู่ขั้นที่ต่อกันในเส้นทางออเดอร์ + เส้นตรงใน FLOW_EDGES
 *   ข้อมูลที่ผู้ใช้สร้าง (กฎแจ้งเตือน · บ้านในแผน · ภาพพื้นหลัง) เก็บก้อนเดียวในกระดานกลาง erp_canvas_sketches
 *   (entity flow_map_canvas / village — ที่เดียวกับที่วาดเสริมของผัง ไม่มีตารางใหม่) ผ่าน /api/flow-map/village
 *   กฎ = กล่องอัตโนมัติเดิม (lib/flow-automation · เมื่อ/ถ้า/ให้ + สถานะ) + คนรับ — ทำงานจริงเฉพาะ "แจ้ง" (LIVE_ACTIONS) กับเหตุการณ์ที่ต่อแล้ว (LIVE_TRIGGERS)
 * pure ไม่มี React · เทสต์: lib/__tests__/flow-village.test.ts · คู่มือ docs/flow-map.md หัวข้อ "หมู่บ้าน"
 */
import { FLOW_NODES, FLOW_EDGES, FLOW_JOURNEY, type FlowEdgeType, type FlowJourneyStep } from "./flow-map";
import { cleanAuto, type FlowAuto, type AutoStatus } from "./flow-automation";

/** ขนาดฉาก = ขนาดภาพพื้นหลัง AI (1536×1024 แนวนอน 3:2) — บ้าน/ทาง/นกวางด้วยพิกัดนี้ */
export const VILLAGE_W = 1536;
export const VILLAGE_H = 1024;
/** ที่เก็บในกระดานกลาง (erp_canvas_sketches) */
export const VILLAGE_ENTITY_TYPE = "flow_map_canvas";
export const VILLAGE_ENTITY_ID = "village";

export type HouseStyle = "shop" | "factory" | "cottage" | "barn" | "workshop" | "tower" | "office" | "shed" | "bank";
/** ตำแหน่งบ้าน (จุดกลางฐานบ้าน) + แบบบ้าน + สีหลังคา — บ้านใหม่ใน FLOW_JOURNEY ต้องเพิ่มที่นี่ (เทสต์บังคับ) */
export const VILLAGE_HOUSES: Record<string, { x: number; y: number; style: HouseStyle; roof: string }> = {
  ds:   { x: 120,  y: 450, style: "tower",    roof: "#6d4fa0" },   // ทางเข้าหมู่บ้าน (ใบงานออกแบบ · ป้าย "ทางเข้า")
  qt:   { x: 320,  y: 380, style: "office",   roof: "#a8553a" },
  so:   { x: 250,  y: 640, style: "shop",     roof: "#3f8f5a" },   // บ้านหน้าร้านสีเขียว (แมวชอบนั่ง)
  mo:   { x: 480,  y: 500, style: "factory",  roof: "#c4622d" },   // มีปล่องควัน
  pr:   { x: 730,  y: 455, style: "cottage",  roof: "#d0703a" },
  gr:   { x: 975,  y: 470, style: "barn",     roof: "#b5482f" },
  prep: { x: 1210, y: 530, style: "workshop", roof: "#c97b3a" },
  wo:   { x: 1380, y: 700, style: "workshop", roof: "#b9652f" },
  sub:  { x: 1150, y: 820, style: "cottage",  roof: "#d0703a" },
  qc:   { x: 890,  y: 770, style: "tower",    roof: "#8a5a9e" },
  bill: { x: 620,  y: 820, style: "office",   roof: "#c4622d" },
  dn:   { x: 390,  y: 900, style: "shed",     roof: "#b5482f" },
  bn:   { x: 140,  y: 830, style: "bank",     roof: "#a8553a" },
};
/** ทางเข้าหมู่บ้าน (เจ้าของเลือก 2026-12-11 แบบ A): ใบงานออกแบบ → ใบเสนอราคา แล้วต่อเส้นทางออเดอร์เดิม
 *  เฉพาะหมู่บ้าน — ไม่แตะ FLOW_JOURNEY (แท็บ "ออเดอร์ 1 ใบ" ยังเหมือนเดิม) */
export const VILLAGE_ENTRANCE_ID = "ds";
export const VILLAGE_ENTRANCE: FlowJourneyStep[] = [
  { node: "ds", title: "ใบงานออกแบบ (ทางเข้า)", edges: ["M12", "M3"] },
  { node: "qt", title: "ใบเสนอราคา", edges: ["S2"] },
];
/** เส้นทางของหมู่บ้าน = ทางเข้า + FLOW_JOURNEY */
export const VILLAGE_JOURNEY: FlowJourneyStep[] = [...VILLAGE_ENTRANCE, ...FLOW_JOURNEY];
/** บ้านทั้งหมดตามลำดับที่โผล่ใน VILLAGE_JOURNEY (ไม่ซ้ำ) */
export const VILLAGE_HOUSE_IDS: string[] = [...new Set(VILLAGE_JOURNEY.map((s) => s.node))];

const TYPE_RANK: Record<FlowEdgeType, number> = { auto: 0, live: 1, manual: 2, missing: 3 };
export type VillageRoad = { id: string; a: string; b: string; d: string; edges: string[]; type: FlowEdgeType; len: number };

/** จุดหน้าประตูบ้าน (ทางดินออกจากตรงนี้) */
export const doorOf = (id: string): [number, number] => { const h = VILLAGE_HOUSES[id]; return [h.x, h.y + 6]; };

/** ทางโค้งนุ่ม (cubic bezier) ระหว่างสองจุด — โค้งออกด้านข้างตามความยาว สลับฝั่งตาม seed ให้ดูเป็นธรรมชาติ */
export function softCurve(a: [number, number], b: [number, number], seed: number): { d: string; len: number } {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len, bend = len * 0.16 * (seed % 2 ? 1 : -1);
  const c1: [number, number] = [a[0] + dx * 0.3 + nx * bend, a[1] + dy * 0.3 + ny * bend];
  const c2: [number, number] = [a[0] + dx * 0.7 + nx * bend * 0.6, a[1] + dy * 0.7 + ny * bend * 0.6];
  const f = (n: number) => Math.round(n * 10) / 10;
  return { d: `M${f(a[0])} ${f(a[1])} C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(b[0])} ${f(b[1])}`, len: Math.round(len * 1.08) };
}

/** ทางดินทั้งหมด: คู่ขั้นที่ต่อกันใน FLOW_JOURNEY + เส้นตรงใน FLOW_EDGES ที่ทั้งต้น/ปลายเป็นบ้าน (คู่เดียวกันรวมเป็นทางเดียว) */
export function villageRoads(): VillageRoad[] {
  const houses = new Set(VILLAGE_HOUSE_IDS);
  const map = new Map<string, { a: string; b: string; edges: Set<string>; direct: Set<string> }>();
  const add = (a: string, b: string, edges: string[], direct: boolean) => {
    if (a === b || !houses.has(a) || !houses.has(b)) return;
    const key = [a, b].sort().join("~");
    const cur = map.get(key) ?? { a, b, edges: new Set<string>(), direct: new Set<string>() };
    for (const e of edges) { cur.edges.add(e); if (direct) cur.direct.add(e); }
    map.set(key, cur);
  };
  VILLAGE_JOURNEY.forEach((s, i) => { if (i > 0) add(VILLAGE_JOURNEY[i - 1].node, s.node, s.edges.filter((e) => FLOW_EDGES[e]), false); });
  for (const [id, e] of Object.entries(FLOW_EDGES)) add(e.from, e.to, [id], true);
  let seed = 0;
  return [...map.entries()].map(([key, r]) => {
    const pool = (r.direct.size ? [...r.direct] : [...r.edges]).map((e) => FLOW_EDGES[e].type);
    const type = pool.length ? pool.sort((x, y) => TYPE_RANK[x] - TYPE_RANK[y])[0] : "manual";
    const { d, len } = softCurve(doorOf(r.a), doorOf(r.b), seed++);
    return { id: key, a: r.a, b: r.b, d, edges: [...r.edges], type, len };
  });
}

// ── ช่วงเวลา (กลางวัน / แดดเย็น / กลางคืน) ──
export const VILLAGE_TIMES = ["day", "dusk", "night"] as const;
export type VillageTime = (typeof VILLAGE_TIMES)[number];
export const VILLAGE_TIME_META: Record<VillageTime, { th: string; en: string; icon: string }> = {
  day:   { th: "กลางวัน",  en: "Day",   icon: "i:sun" },
  dusk:  { th: "แดดเย็น",  en: "Dusk",  icon: "i:cloud" },
  night: { th: "กลางคืน", en: "Night", icon: "i:moon" },
};
/** ชั่วโมงไทย → ช่วงเวลา (06–15 กลางวัน · 16–18 แดดเย็น · ที่เหลือกลางคืน) */
export function villageTimeOf(hour: number): VillageTime {
  if (hour >= 6 && hour < 16) return "day";
  if (hour >= 16 && hour < 19) return "dusk";
  return "night";
}
/** ชั่วโมงตอนนี้ตามเวลาไทย (ไม่ขึ้นกับเขตเวลาเครื่อง) */
export const bangkokHour = (now = Date.now()): number => new Date(now + 7 * 3600_000).getUTCHours();

// ── นกส่งจดหมาย: ถี่ตามจำนวนงานจริงของบ้านปลายทาง ──
/** จำนวนงาน → จำนวนนกบนทาง (0 งาน = 0 · 1–5 = 1 · ไม่เกิน 3) และรอบบิน (วินาที) */
export function birdsFor(count: number | null | undefined, len: number): { n: number; dur: number } {
  const c = typeof count === "number" && count > 0 ? count : 0;
  if (!c) return { n: 0, dur: 0 };
  const n = Math.min(3, 1 + Math.floor(Math.log10(c + 1)));
  return { n, dur: Math.max(5, Math.min(16, len / 70)) };
}

// ── เล่นทีละขั้น: คำบรรยายจาก FLOW_JOURNEY + เส้นแรกของขั้น ──
export type VillageStep = { node: string; title: string; text: string };
export function villageSteps(): VillageStep[] {
  return VILLAGE_JOURNEY.map((s) => {
    const e = s.edges.map((id) => FLOW_EDGES[id]).find(Boolean);
    return { node: s.node, title: s.title, text: e ? `${e.title} → ${e.detail}` : FLOW_NODES[s.node]?.sub ?? "" };
  });
}

// ── กฎแจ้งเตือนที่ทำงานจริง ──
/** เหตุการณ์ที่ต่อเข้าโค้ดจริงแล้ว (key ใน AUTO_TRIGGERS) → ไฟล์ที่เรียก fireFlowRules · เพิ่มทีละตัว (เทสต์เช็กว่าไฟล์เรียกจริง) */
export const LIVE_TRIGGERS: Record<string, { files: string[]; house: string }> = {
  pr_submitted:   { files: ["app/api/purchasing/create-pr/route.ts"], house: "pr" },
  po_created:     { files: ["app/api/purchasing/create-po/route.ts"], house: "pr" },
  goods_received: { files: ["app/api/purchasing/receive/route.ts"],   house: "gr" },
};
export type LiveTrigger = keyof typeof LIVE_TRIGGERS;
export const isLiveTrigger = (k: unknown): k is LiveTrigger => typeof k === "string" && k in LIVE_TRIGGERS;
/** การกระทำที่ทำได้จริงรอบนี้ (แจ้งเท่านั้น) — สร้าง/เปลี่ยนเอกสาร = "รอบถัดไป" */
export const LIVE_ACTIONS = new Set(["notify_app", "notify_line", "send_email"]);

export type VillagePerson = { id: string; name: string; email?: string | null };
export type VillageRule = {
  id: string;
  house: string;              // บ้าน (id ใน FLOW_NODES หรือบ้านในแผน)
  title: string;
  title_en?: string;
  auto: FlowAuto;             // เมื่อ / ถ้า / ให้ / สถานะ — รูปแบบเดียวกับกล่องอัตโนมัติบนกระดานกลาง
  to: { users: VillagePerson[]; line?: string; emails: string[] };
  deleted_at?: string;        // ลบแบบเก็บไว้ก่อน (กู้คืนได้ 30 วัน)
  updated_at?: string;
};
export const PLAN_STATUSES = ["plan", "doing", "live"] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];
export const PLAN_STATUS_META: Record<PlanStatus, { th: string; en: string; cls: string }> = {
  plan:  { th: "แผน",      en: "Plan",     cls: "border-slate-200 bg-slate-50 text-slate-600" },
  doing: { th: "กำลังทำ",   en: "Building", cls: "border-amber-200 bg-amber-50 text-amber-700" },
  live:  { th: "ใช้งานอยู่", en: "Live",     cls: "border-emerald-200 bg-emerald-50 text-emerald-700" },
};
export type VillagePlan = {
  id: string;
  name: string; name_en?: string;
  note?: string;
  x: number; y: number;
  owner?: VillagePerson | null;
  due?: string;                // YYYY-MM-DD
  status: PlanStatus;
  links: string[];             // ต่อทางไปบ้านไหน (id บ้านจริง หรือบ้านในแผน)
  deleted_at?: string;
  updated_at?: string;
};
export const ART_STYLES = ["meadow", "stream", "flowers"] as const;
export type ArtStyle = (typeof ART_STYLES)[number];
/** hidden = ลบแบบเก็บไว้ก่อน (กู้คืนได้ · ไฟล์ใน R2 ยังอยู่) */
export type VillageArt = { id: string; style: ArtStyle; time: VillageTime; key: string; at: string; hidden?: boolean };
export type VillageScene = { kind: "village"; v: 1; rules: VillageRule[]; plans: VillagePlan[]; art: { chosen?: ArtStyle; items: VillageArt[] } };
export const emptyVillage = (): VillageScene => ({ kind: "village", v: 1, rules: [], plans: [], art: { items: [] } });

export const VILLAGE_LIMITS = { rules: 200, plans: 80, art: 30, users: 20, emails: 10, trashDays: 30 };
const ID = /^[A-Za-z0-9_-]{4,40}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
const iso = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : undefined);
const clampN = (v: unknown, lo: number, hi: number, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : d; };
const person = (v: unknown): VillagePerson | null => {
  const o = (v ?? {}) as Record<string, unknown>;
  const id = str(o.id, 60), name = str(o.name, 80);
  if (!id || !name) return null;
  const email = str(o.email, 120);
  return { id, name, ...(email ? { email } : {}) };
};
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const isHouseRef = (id: string, plans: { id: string }[]) => !!VILLAGE_HOUSES[id] || plans.some((p) => p.id === id);

/** ข้อมูลดิบ → ฉากที่ปลอดภัย (ทิ้ง id/ค่าที่ไม่ถูก · ตัดความยาว · ถังขยะเกิน 30 วันทิ้ง) */
export function cleanVillage(raw: unknown, now = Date.now()): VillageScene {
  const o = (raw ?? {}) as Record<string, unknown>;
  const fresh = (d?: string) => !d || now - Date.parse(d) < VILLAGE_LIMITS.trashDays * 86400_000;
  const plans: VillagePlan[] = (Array.isArray(o.plans) ? o.plans : []).map((p): VillagePlan | null => {
    const r = (p ?? {}) as Record<string, unknown>;
    const id = typeof r.id === "string" && ID.test(r.id) ? r.id : null, name = str(r.name, 80);
    if (!id || !name) return null;
    const st = (PLAN_STATUSES as readonly string[]).includes(r.status as string) ? (r.status as PlanStatus) : "plan";
    const name_en = str(r.name_en, 80), note = str(r.note, 600), due = typeof r.due === "string" && DATE.test(r.due) ? r.due : undefined;
    const deleted_at = iso(r.deleted_at), updated_at = iso(r.updated_at);
    return {
      id, name, ...(name_en ? { name_en } : {}), ...(note ? { note } : {}),
      x: clampN(r.x, 40, VILLAGE_W - 40, 760), y: clampN(r.y, 380, VILLAGE_H - 40, 620),
      owner: person(r.owner), ...(due ? { due } : {}), status: st,
      links: (Array.isArray(r.links) ? r.links : []).filter((x): x is string => typeof x === "string" && ID.test(x) || (typeof x === "string" && !!VILLAGE_HOUSES[x])).slice(0, 12),
      ...(deleted_at ? { deleted_at } : {}), ...(updated_at ? { updated_at } : {}),
    };
  }).filter((p): p is VillagePlan => !!p && fresh(p.deleted_at)).slice(0, VILLAGE_LIMITS.plans);
  // ลิงก์ชี้ได้แค่บ้านที่มีจริง
  for (const p of plans) p.links = [...new Set(p.links)].filter((l) => l !== p.id && isHouseRef(l, plans));

  const rules: VillageRule[] = (Array.isArray(o.rules) ? o.rules : []).map((x): VillageRule | null => {
    const r = (x ?? {}) as Record<string, unknown>;
    const id = typeof r.id === "string" && ID.test(r.id) ? r.id : null, house = str(r.house, 40);
    if (!id || !house || !isHouseRef(house, plans)) return null;
    const to = (r.to ?? {}) as Record<string, unknown>;
    const users = (Array.isArray(to.users) ? to.users : []).map(person).filter((u): u is VillagePerson => !!u).slice(0, VILLAGE_LIMITS.users);
    const emails = [...new Set((Array.isArray(to.emails) ? to.emails : []).filter((e): e is string => typeof e === "string" && EMAIL.test(e.trim())).map((e) => e.trim().toLowerCase()))].slice(0, VILLAGE_LIMITS.emails);
    const line = typeof to.line === "string" && /^[a-z_]{2,30}$/.test(to.line) ? to.line : undefined;
    const title_en = str(r.title_en, 120), deleted_at = iso(r.deleted_at), updated_at = iso(r.updated_at);
    return {
      id, house, title: str(r.title, 120) ?? "กฎใหม่", ...(title_en ? { title_en } : {}),
      auto: cleanAuto(r.auto), to: { users, emails, ...(line ? { line } : {}) },
      ...(deleted_at ? { deleted_at } : {}), ...(updated_at ? { updated_at } : {}),
    };
  }).filter((r): r is VillageRule => !!r && fresh(r.deleted_at)).slice(0, VILLAGE_LIMITS.rules);

  const art = (o.art ?? {}) as Record<string, unknown>;
  const items: VillageArt[] = (Array.isArray(art.items) ? art.items : []).map((x): VillageArt | null => {
    const r = (x ?? {}) as Record<string, unknown>;
    const id = typeof r.id === "string" && ID.test(r.id) ? r.id : null;
    const style = (ART_STYLES as readonly string[]).includes(r.style as string) ? (r.style as ArtStyle) : null;
    const time = (VILLAGE_TIMES as readonly string[]).includes(r.time as string) ? (r.time as VillageTime) : null;
    const key = typeof r.key === "string" && /^flow-map\/village\/[A-Za-z0-9_./-]+\.webp$/.test(r.key) ? r.key : null;
    const at = iso(r.at);
    return id && style && time && key && at ? { id, style, time, key, at, ...(r.hidden === true ? { hidden: true } : {}) } : null;
  }).filter((a): a is VillageArt => !!a).slice(-VILLAGE_LIMITS.art);
  const chosen = (ART_STYLES as readonly string[]).includes(art.chosen as string) ? (art.chosen as ArtStyle) : undefined;
  return { kind: "village", v: 1, rules, plans, art: { ...(chosen ? { chosen } : {}), items } };
}

/** ภาพล่าสุดของแบบ+ช่วงเวลา (ไม่มีแบบนั้น = null → หน้าจอวาดฉากสำรอง SVG) */
export function artFor(scene: VillageScene, style: ArtStyle | undefined, time: VillageTime): VillageArt | null {
  if (!style) return null;
  const list = scene.art.items.filter((a) => a.style === style && a.time === time && !a.hidden);
  return list.length ? list[list.length - 1] : null;
}

/** กฎใช้งานจริงได้ไหม — คืนเหตุผลที่ยังไม่ทำงาน (ภาษาคน) · [] = พร้อม */
export function ruleProblems(r: Pick<VillageRule, "auto" | "to">, t: (th: string, en: string) => string = (th) => th): string[] {
  const out: string[] = [];
  if (!r.auto.when?.key) out.push(t("ยังไม่ได้เลือก “เมื่อ”", "No trigger picked"));
  else if (!isLiveTrigger(r.auto.when.key)) out.push(t("เหตุการณ์นี้ยังไม่ต่อเข้าระบบ (รอบถัดไป)", "This trigger is not connected yet (next round)"));
  const live = r.auto.acts.filter((a) => a.key && LIVE_ACTIONS.has(a.key));
  if (!live.length) out.push(t("ยังไม่มี “ให้แจ้ง” (สร้าง/เปลี่ยนเอกสาร ยังไม่เปิด — รอบถัดไป)", "No notify action (create/change docs — next round)"));
  if (live.some((a) => a.key === "notify_app") && !r.to.users.length) out.push(t("แจ้งในระบบ: ยังไม่ได้เลือกคนรับ", "In-app: no recipients"));
  if (live.some((a) => a.key === "notify_line") && !r.to.line) out.push(t("แจ้ง LINE: ยังไม่ได้เลือกกลุ่ม", "LINE: no group picked"));
  if (live.some((a) => a.key === "send_email") && !r.to.emails.length && !r.to.users.some((u) => u.email)) out.push(t("ส่งอีเมล: ยังไม่มีอีเมลคนรับ", "Email: no address"));
  return out;
}

/** ข้อความแจ้งของกฎ (ใช้ทั้งส่งจริงและ "ลองกฎ") */
export function ruleMessage(r: Pick<VillageRule, "title">, ev: { title: string; body: string }): { title: string; body: string } {
  return { title: `⚡ ${ev.title}`, body: `${ev.body}\n— กฎอัตโนมัติ: ${r.title}` };
}

/** สรุปความต่างของฉาก (ลง audit changes) */
export function villageDiffSummary(before: VillageScene, after: VillageScene): Record<string, unknown> {
  const sig = (x: unknown) => JSON.stringify(x);
  const by = <T extends { id: string }>(list: T[]) => new Map(list.map((x) => [x.id, x]));
  const diff = <T extends { id: string; deleted_at?: string }>(a: T[], b: T[]) => {
    const A = by(a), B = by(b);
    return {
      added: [...B.keys()].filter((k) => !A.has(k)),
      removed: [...A.keys()].filter((k) => !B.has(k)),
      trashed: [...B.values()].filter((x) => x.deleted_at && !A.get(x.id)?.deleted_at).map((x) => x.id),
      restored: [...B.values()].filter((x) => !x.deleted_at && A.get(x.id)?.deleted_at).map((x) => x.id),
      changed: [...B.values()].filter((x) => A.has(x.id) && sig(A.get(x.id)) !== sig(x)).map((x) => x.id),
    };
  };
  return { rules: diff(before.rules, after.rules), plans: diff(before.plans, after.plans), art_chosen: before.art.chosen === after.art.chosen ? undefined : [before.art.chosen ?? null, after.art.chosen ?? null] };
}

/** สถานะกฎ (ใช้สีป้ายเดียวกับกระดานกลาง) */
export type { AutoStatus };
