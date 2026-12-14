/**
 * 🎨 แคนวาส Workflow (ของกลาง · เจ้าของเลือก 2026-12-14 แบบ A + ข้อ 1,2,3,4,5,7) — ค่าที่ทีมจัดไว้บนแคนวาส
 *   ตำแหน่งกล่อง · ไอคอนต่อสถานะ · โน้ต/สติกเกอร์ → เก็บ ui_config key `workflow_canvas_<flow>` (API /api/creative-tasks/workflow-canvas)
 *   ล้วน ๆ (ไม่มี DB) — ทดสอบได้ · หน้าจอ = components/workflow-canvas
 */
export type WfPoint = { x: number; y: number };
export type WfNote = { id: string; x: number; y: number; text: string; color: WfNoteColor; w?: number };
export const WF_NOTE_COLORS = ["amber", "sky", "rose", "emerald", "violet"] as const;
export type WfNoteColor = (typeof WF_NOTE_COLORS)[number];
/** 🧍 คนบนแคนวาส (วางเอง · ไม่ผูกกับงาน) — id = user id · ชื่อเก็บไว้ด้วย (โชว์ได้แม้โหลดตัวละครไม่ทัน) */
export type WfCrew = { id: string; name: string; x: number; y: number };
/** 🔗 เส้น "รับผิดชอบ" คน → กล่อง · main = คนหลัก · backup = คนรับแทน (เส้นประจาง) */
export const WF_LINK_ROLES = ["main", "backup"] as const;
export type WfLinkRole = (typeof WF_LINK_ROLES)[number];
export type WfLink = { p: string; k: string; role: WfLinkRole };
export type WfLayout = { pos: Record<string, WfPoint>; icons: Record<string, string>; notes: WfNote[]; crew: WfCrew[]; links: WfLink[] };
export const EMPTY_WF_LAYOUT: WfLayout = { pos: {}, icons: {}, notes: [], crew: [], links: [] };

/** ขนาดโลก (พิกัดแคนวาส) */
export const WF_BOX = { w: 136, h: 82 };
export const WF_WORLD = { w: 2400, h: 1400 };
export const WF_NOTE_MAX = 60;
export const WF_CREW_MAX = 60;
export const WF_LINK_MAX = 300;
/** ขนาดตัวละครบนแคนวาส (ตัวเต็ม + ป้ายชื่อ) */
export const WF_CREW = { w: 72, h: 104 };
const UUID_RE = /^[0-9a-f-]{36}$/i;
const KEY_RE = /^[a-z0-9_\-:.]{1,60}$/;
const ICON_RE = /^(i|a|c|img):[\w\-:./~#]{1,200}$/;

const num = (v: unknown, lo: number, hi: number): number | null => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(Math.min(hi, Math.max(lo, n))) : null;
};

/** ทำความสะอาดค่าที่รับมา (กันค่าแปลก/ใหญ่เกิน) */
export function cleanWfLayout(v: unknown): WfLayout {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const pos: Record<string, WfPoint> = {};
  for (const [k, p] of Object.entries((o.pos && typeof o.pos === "object" ? o.pos : {}) as Record<string, unknown>)) {
    if (!KEY_RE.test(k) || !p || typeof p !== "object") continue;
    const x = num((p as WfPoint).x, 0, WF_WORLD.w - WF_BOX.w), y = num((p as WfPoint).y, 0, WF_WORLD.h - WF_BOX.h);
    if (x !== null && y !== null) pos[k] = { x, y };
  }
  const icons: Record<string, string> = {};
  for (const [k, i] of Object.entries((o.icons && typeof o.icons === "object" ? o.icons : {}) as Record<string, unknown>)) {
    if (KEY_RE.test(k) && typeof i === "string" && ICON_RE.test(i)) icons[k] = i;
  }
  const notes: WfNote[] = [];
  for (const n of Array.isArray(o.notes) ? o.notes : []) {
    if (!n || typeof n !== "object" || notes.length >= WF_NOTE_MAX) continue;
    const r = n as Record<string, unknown>;
    const id = typeof r.id === "string" && KEY_RE.test(r.id) ? r.id : null;
    const x = num(r.x, 0, WF_WORLD.w - 80), y = num(r.y, 0, WF_WORLD.h - 40);
    if (!id || x === null || y === null) continue;
    const color = (WF_NOTE_COLORS as readonly string[]).includes(String(r.color)) ? (r.color as WfNoteColor) : "amber";
    const w = num(r.w, 100, 420);
    notes.push({ id, x, y, text: String(r.text ?? "").slice(0, 500), color, ...(w ? { w } : {}) });
  }
  const crew: WfCrew[] = [], seenCrew = new Set<string>();
  for (const c of Array.isArray(o.crew) ? o.crew : []) {
    if (!c || typeof c !== "object" || crew.length >= WF_CREW_MAX) continue;
    const r = c as Record<string, unknown>;
    const id = typeof r.id === "string" && UUID_RE.test(r.id) ? r.id.toLowerCase() : null;
    const x = num(r.x, 0, WF_WORLD.w - WF_CREW.w), y = num(r.y, 0, WF_WORLD.h - WF_CREW.h);
    if (!id || seenCrew.has(id) || x === null || y === null) continue;
    seenCrew.add(id); crew.push({ id, name: String(r.name ?? "").trim().slice(0, 60) || "—", x, y });
  }
  const links: WfLink[] = [], seenLink = new Set<string>();
  for (const l of Array.isArray(o.links) ? o.links : []) {
    if (!l || typeof l !== "object" || links.length >= WF_LINK_MAX) continue;
    const r = l as Record<string, unknown>;
    const p = typeof r.p === "string" ? r.p.toLowerCase() : "", k = typeof r.k === "string" ? r.k : "";
    if (!seenCrew.has(p) || !KEY_RE.test(k) || seenLink.has(`${p}>${k}`)) continue;
    seenLink.add(`${p}>${k}`); links.push({ p, k, role: r.role === "backup" ? "backup" : "main" });
  }
  return { pos, icons, notes, crew, links };
}

/** ผูก/เลิกผูกคนกับกล่อง (มีอยู่แล้ว = เอาออก) */
export function wfToggleLink(links: WfLink[], p: string, k: string, role: WfLinkRole = "main"): WfLink[] {
  return links.some((l) => l.p === p && l.k === k) ? links.filter((l) => !(l.p === p && l.k === k)) : [...links, { p, k, role }];
}
/** คนที่รับผิดชอบกล่องนี้ (หลักก่อน สำรองทีหลัง) */
export function wfOwnersOf(lay: Pick<WfLayout, "crew" | "links">, k: string): (WfCrew & { role: WfLinkRole })[] {
  const by = new Map(lay.crew.map((c) => [c.id, c]));
  return lay.links.filter((l) => l.k === k && by.has(l.p)).sort((a, b) => Number(a.role === "backup") - Number(b.role === "backup")).map((l) => ({ ...by.get(l.p)!, role: l.role }));
}
/** วางทีมให้อัตโนมัติ: คนที่ถืองานอยู่แต่ยังไม่อยู่บนแคนวาส → ยืนใต้กล่องที่ถืองานมากสุด + ผูกเป็นคนหลักของกล่องนั้น */
export function wfAutoCrew(lay: WfLayout, peopleAt: Record<string, { id: string; name: string }[]>, posOf: (k: string) => WfPoint): WfLayout {
  const have = new Set(lay.crew.map((c) => c.id));
  const crew = [...lay.crew], links = [...lay.links];
  for (const [k, list] of Object.entries(peopleAt)) {
    const p = posOf(k);
    list.filter((x) => UUID_RE.test(x.id) && !have.has(x.id.toLowerCase())).forEach((x, i) => {
      if (crew.length >= WF_CREW_MAX) return;
      const id = x.id.toLowerCase(); have.add(id);
      crew.push({ id, name: x.name.slice(0, 60) || "—", x: Math.max(0, Math.min(WF_WORLD.w - WF_CREW.w, p.x + i * (WF_CREW.w + 4))), y: Math.min(WF_WORLD.h - WF_CREW.h, p.y + WF_BOX.h + 40) });
      if (!links.some((l) => l.p === id && l.k === k)) links.push({ p: id, k, role: "main" });
    });
  }
  return { ...lay, crew, links };
}

// ── 📋 แผนงานผูกกับกล่อง (ใช้ตารางแผนงานเดิม · ไม่มีตารางใหม่) ──
/** ชนิดของที่ผูกในแผนงาน (lib/team-plan PLAN_LINK_KINDS.workflow_step) · id = "<flow>:<key>" */
export const WF_PLAN_KIND = "workflow_step";
/** เป้าหมายของ 1 กล่อง = "<flow>:<สถานะ>" · ทั้งเส้นทาง = "<flow>:" */
export const wfPlanTarget = (flow: string, key?: string | null) => `${flow}:${key ?? ""}`;

/** ตำแหน่งเริ่มต้นจากช่องตาราง (row/col) — กล่องที่ทีมยังไม่ได้ลาก */
export function wfDefaultPos(slots: { key: string; row: number; col: number }[]): Record<string, WfPoint> {
  const out: Record<string, WfPoint> = {};
  for (const s of slots) out[s.key] = { x: 60 + s.col * 200, y: 70 + s.row * 160 };
  return out;
}

/** กรอบที่ครอบทุกอย่าง (ใช้ "พอดีจอ" + แผนที่ย่อ) */
export function wfBounds(pos: Record<string, WfPoint>, notes: WfNote[], crew: WfCrew[] = [], extra: { x: number; y: number; w: number; h: number }[] = []): { x: number; y: number; w: number; h: number } {
  const xs: number[] = [], ys: number[] = [], xe: number[] = [], ye: number[] = [];
  for (const c of crew) { xs.push(c.x); ys.push(c.y); xe.push(c.x + WF_CREW.w); ye.push(c.y + WF_CREW.h); }
  for (const r of extra) { xs.push(r.x); ys.push(r.y); xe.push(r.x + r.w); ye.push(r.y + r.h); }
  for (const p of Object.values(pos)) { xs.push(p.x); ys.push(p.y - 30); xe.push(p.x + WF_BOX.w); ye.push(p.y + WF_BOX.h); }
  for (const n of notes) { xs.push(n.x); ys.push(n.y); xe.push(n.x + (n.w ?? 180)); ye.push(n.y + 70); }
  if (!xs.length) return { x: 0, y: 0, w: 800, h: 400 };
  const x = Math.min(...xs) - 40, y = Math.min(...ys) - 40;
  return { x, y, w: Math.max(...xe) + 40 - x, h: Math.max(...ye) + 40 - y };
}

/** จัดคนเข้ากล่อง: คนเดียวถือหลายสถานะ = ยืนที่กล่องที่ถืองานมากสุด (เท่ากัน = ขั้นแรกตามลำดับ) */
export function wfPeopleAt<T extends { id: string; n: number }>(byStatus: Record<string, T[]>, order: string[]): Record<string, T[]> {
  const best = new Map<string, { k: string; n: number; i: number }>();
  order.forEach((k, i) => {
    for (const p of byStatus[k] ?? []) {
      const b = best.get(p.id);
      if (!b || p.n > b.n) best.set(p.id, { k, n: p.n, i });
    }
  });
  const out: Record<string, T[]> = {};
  for (const k of order) out[k] = (byStatus[k] ?? []).filter((p) => best.get(p.id)?.k === k).sort((a, b) => b.n - a.n);
  return out;
}

/** ไอคอนตั้งต้นของสถานะ (ทีมเปลี่ยนเองได้บนแคนวาส) — เดาจากชื่อรหัส */
export function wfDefaultIcon(key: string, terminal: boolean): string {
  const k = key.toLowerCase();
  if (/cancel|reject|void/.test(k)) return "i:ban";
  if (/review|check|wait|pending|submitted/.test(k)) return "i:eye";
  if (/revise|fix|sent_back|return/.test(k)) return "i:tool";
  if (/approv/.test(k)) return "i:circle-check";
  if (/draft|new|todo|plan|idea/.test(k)) return "i:pencil";
  if (/progress|doing|work|making|sewing|active/.test(k)) return "i:hammer";
  if (/post|publish|sched/.test(k)) return "i:send";
  if (/block|hold|stuck/.test(k)) return "i:alert-triangle";
  if (terminal || /done|finish|complete|closed/.test(k)) return "i:confetti";
  return "i:circle-dot";
}

/** เส้นบนผัง: ทางตามตั้งค่า (ไม่นับ ยกเลิก/เปิดใหม่ที่ยังไม่เคยเกิด) + การย้ายจริงที่ข้ามขั้น */
export function wfEdges(d: { statuses: { key: string; is_terminal: boolean }[]; transitions: { from_key: string; to_key: string }[]; moves: { from: string; to: string; n: number }[] }): { a: string; b: string; n: number; allowed: boolean }[] {
  const keys = new Set(d.statuses.map((s) => s.key)), term = new Set(d.statuses.filter((s) => s.is_terminal).map((s) => s.key));
  const nOf = (a: string, b: string) => d.moves.find((m) => m.from === a && m.to === b)?.n ?? 0;
  const out: { a: string; b: string; n: number; allowed: boolean }[] = [], seen = new Set<string>();
  for (const tr of d.transitions) {
    const n = nOf(tr.from_key, tr.to_key);
    if ((tr.to_key === "cancelled" || term.has(tr.from_key)) && !n) continue;
    if (!keys.has(tr.from_key) || !keys.has(tr.to_key) || seen.has(`${tr.from_key}>${tr.to_key}`)) continue;
    seen.add(`${tr.from_key}>${tr.to_key}`); out.push({ a: tr.from_key, b: tr.to_key, n, allowed: true });
  }
  for (const m of d.moves) if (!seen.has(`${m.from}>${m.to}`) && keys.has(m.from) && keys.has(m.to)) { seen.add(`${m.from}>${m.to}`); out.push({ a: m.from, b: m.to, n: m.n, allowed: false }); }
  return out;
}

/** ตำแหน่งเริ่มต้นแบบทางคดเคี้ยว (ขั้นเรียงต่อกัน เช่น เส้นทางงานฝ่ายผลิต) — per กล่องต่อแถว สลับซ้าย↔ขวา */
export function wfSnakePos(ids: string[], per = 4): Record<string, WfPoint> {
  const out: Record<string, WfPoint> = {};
  ids.forEach((id, i) => { const r = Math.floor(i / per), c = i % per; out[id] = { x: 60 + (r % 2 ? per - 1 - c : c) * 200, y: 70 + r * 150 }; });
  return out;
}
