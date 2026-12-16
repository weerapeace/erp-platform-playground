/**
 * 🎨 แคนวาส Workflow (ของกลาง · เจ้าของเลือก 2026-12-14 แบบ A + ข้อ 1,2,3,4,5,7) — ค่าที่ทีมจัดไว้บนแคนวาส
 *   ตำแหน่งกล่อง · ไอคอนต่อสถานะ · โน้ต/สติกเกอร์ → เก็บ ui_config key `workflow_canvas_<flow>` (API /api/creative-tasks/workflow-canvas)
 *   ล้วน ๆ (ไม่มี DB) — ทดสอบได้ · หน้าจอ = components/workflow-canvas
 *   การ์ด "หน้าใน ERP" + เส้นเชื่อม (pages · plinks · poff) — เจ้าของเลือก 2026-12-14 ข้อ 5-7
 */
import { isErpPageHref } from "@/lib/menu-pages";
import type { FlowScene } from "@/lib/flowchart";
import { cleanWfFlow, cleanWfInk, type WfInk } from "@/lib/workflow-canvas-draw";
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
/** 📋 การ์ดแผนงานบนแคนวาส (เจ้าของเลือก 2026-12-14 รอบ 3 แบบ A ข้อ 2) — id = id แผนงานทีม (erp_record_tasks) · เก็บแค่ตำแหน่ง ข้อมูลการ์ดสดจากแผนงานเสมอ */
export type WfCard = { id: string; x: number; y: number };
/** การ์ดกฎบนแคนวาส (แจ้งเตือน "a:<id>" / อัตโนมัติ "c:<id>") — เก็บแค่ตำแหน่ง · edge = วางบนลูกศรของกฎ (ตำแหน่งคิดจากเส้นเอง) */
export type WfPin = { id: string; x: number; y: number; edge?: true };
/** 🔲 กรอบจัดกลุ่ม (ข้อ 5) — ลากหัวกรอบ = ของข้างในย้ายตาม */
export const WF_FRAME_COLORS = ["slate", "violet", "sky", "emerald", "amber", "rose"] as const;
export type WfFrameColor = (typeof WF_FRAME_COLORS)[number];
export type WfFrame = { id: string; x: number; y: number; w: number; h: number; title: string; color: WfFrameColor };
/** การ์ด "หน้าใน ERP" บนแคนวาส (เจ้าของเลือก 2026-12-14 ข้อ 5) — href = ลิงก์ในระบบ · label = ชื่อที่โชว์ (แก้ได้) */
export type WfPage = { id: string; href: string; label: string; icon?: string; x: number; y: number };
/** เส้นที่ลากเอง: a/b = "page:<id>" หรือ key ของกล่อง · label = ป้ายบนเส้น (ไม่บังคับ) */
export type WfPageLink = { a: string; b: string; label?: string };
export type WfLayout = { pos: Record<string, WfPoint>; icons: Record<string, string>; notes: WfNote[]; crew: WfCrew[]; links: WfLink[]; cards: WfCard[]; frames: WfFrame[]; pins: WfPin[];
  pages: WfPage[]; plinks: WfPageLink[];
  /** เส้นอัตโนมัติ (หน้า↔ขั้น) ที่ผู้ใช้ซ่อน — "<pageId>><key>" */
  poff: string[];
  /** ✏️ ชั้นวาด (แถบบน 2026-12-15): กล่อง/ข้อความ/คำถาม/รายการ/รูปทรง… + ลูกศร = FlowScene ของกระดานกลาง · ink = เส้นปากกา — lib/workflow-canvas-draw */
  flow: FlowScene; ink: WfInk[];
  /** แอนิเมชันรายชิ้น (เมนูคลิกขวา) — คีย์ b:<ขั้น> · f:<ชิ้นวาด> · n:<โน้ต> · p:<การ์ดหน้า> */
  fx: Record<string, WfFx>;
  /** 🎞 หน้าตาเส้นสถานะ (เส้นกติกาจริง) รายเส้น — คีย์ "<จาก>><ไป>" (เจ้าของเลือก 2026-12-16) */
  est?: Record<string, WfEdgeStyle>;
  /** ค่าเริ่มต้นตามชนิดเส้น (ข้อเสนอ 5): sys = เส้นสถานะ · draw = ลูกศรที่วาดเอง (on/off · ไม่ตั้ง = อัตโนมัติ) */
  edef?: { sys?: WfEdgeStyle; draw?: "on" | "off" } };
/** หน้าตาเส้นสถานะ: an = แอนิเมชัน (จุดวิ่ง · เส้นประวิ่ง · นิ่ง) · sp = ความเร็ว · c = สีเส้น */
export const WF_EDGE_ANIMS = ["dots", "dash", "none"] as const;
export type WfEdgeAnim = (typeof WF_EDGE_ANIMS)[number];
export const WF_EDGE_SPEEDS = [0.5, 1, 2] as const;
export const WF_EDGE_COLORS = ["#94a3b8", "#7c3aed", "#2563eb", "#059669", "#d97706", "#e11d48"] as const;
export type WfEdgeStyle = { an?: WfEdgeAnim; sp?: number; c?: string };
/** ล้างค่าหน้าตาเส้น 1 ชุด (ค่าไม่รู้จัก = ทิ้ง) */
export function cleanWfEdgeStyle(v: unknown): WfEdgeStyle | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const r = v as Record<string, unknown>, out: WfEdgeStyle = {};
  if ((WF_EDGE_ANIMS as readonly unknown[]).includes(r.an)) out.an = r.an as WfEdgeAnim;
  if ((WF_EDGE_SPEEDS as readonly unknown[]).includes(r.sp)) out.sp = r.sp as number;
  if ((WF_EDGE_COLORS as readonly unknown[]).includes(r.c)) out.c = r.c as string;
  return Object.keys(out).length ? out : null;
}
/** ล้างหน้าตาเส้นสถานะทั้งชุด — คีย์ "<จาก>><ไป>" สูงสุด 300 */
export function cleanWfEst(v: unknown): Record<string, WfEdgeStyle> {
  const out: Record<string, WfEdgeStyle> = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    if (Object.keys(out).length >= 300) break;
    const st = /^[a-z0-9_-]{1,60}>[a-z0-9_-]{1,60}$/.test(k) ? cleanWfEdgeStyle(x) : null;
    if (st) out[k] = st;
  }
  return out;
}
export function cleanWfEdef(v: unknown): NonNullable<WfLayout["edef"]> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const r = v as Record<string, unknown>, sys = cleanWfEdgeStyle(r.sys);
  return { ...(sys ? { sys } : {}), ...(r.draw === "on" || r.draw === "off" ? { draw: r.draw } : {}) };
}
/** หน้าตาจริงของเส้นสถานะ 1 เส้น (รายเส้น > ค่าเริ่มต้นของชนิด > ค่าระบบ: จุดวิ่ง ความเร็วปกติ) */
export function wfEdgeStyleOf(lay: Pick<WfLayout, "est" | "edef">, a: string, b: string): Required<Pick<WfEdgeStyle, "an" | "sp">> & { c?: string } {
  const own = lay.est?.[`${a}>${b}`], def = lay.edef?.sys;
  return { an: own?.an ?? def?.an ?? "dots", sp: own?.sp ?? def?.sp ?? 1, c: own?.c ?? def?.c };
}
export const EMPTY_WF_LAYOUT: WfLayout = { pos: {}, icons: {}, notes: [], crew: [], links: [], cards: [], frames: [], pins: [], pages: [], plinks: [], poff: [], flow: { kind: "flowchart", v: 1, nodes: [], edges: [] }, ink: [], fx: {} };

/** ขนาดโลก (พิกัดแคนวาส) — แคนวาสไม่มีขอบ (เจ้าของสั่ง 2026-12-14): พิกัดติดลบได้ · ไกลสุด ±WF_LIMIT */
export const WF_BOX = { w: 136, h: 82 };
export const WF_LIMIT = 10000;
export const WF_FX = ["pulse", "bounce", "glow", "shake"] as const;
export type WfFx = (typeof WF_FX)[number];
export const WF_FX_META: Record<WfFx, { th: string; en: string }> = {
  pulse: { th: "เต้นตุบ ๆ", en: "Pulse" }, bounce: { th: "เด้ง", en: "Bounce" }, glow: { th: "เรืองแสง", en: "Glow" }, shake: { th: "สั่น", en: "Shake" },
};
/** ล้างค่าแอนิเมชันรายชิ้น — คีย์รูปแบบ b:/f:/n:/p: เท่านั้น สูงสุด 400 */
export function cleanWfFx(v: unknown): Record<string, WfFx> {
  const out: Record<string, WfFx> = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    if (Object.keys(out).length >= 400) break;
    if (/^[bfnp]:[\w:.-]{1,80}$/.test(k) && (WF_FX as readonly unknown[]).includes(x)) out[k] = x as WfFx;
  }
  return out;
}
export const WF_WORLD = { w: WF_LIMIT, h: WF_LIMIT };
export const WF_CARD = { w: 168, h: 54 };
export const WF_CARD_MAX = 300;
export const WF_PIN = { w: 156, h: 26 };
export const WF_PIN_MAX = 200;
const PIN_RE = /^[ac]:[A-Za-z0-9_-]{1,80}$/;
export const WF_FRAME_MAX = 40;
export const WF_NOTE_MAX = 60;
export const WF_CREW_MAX = 60;
export const WF_LINK_MAX = 300;
export const WF_PAGE = { w: 176, h: 50 };
export const WF_PAGE_MAX = 60;
export const WF_PLINK_MAX = 200;
/** หน้าเดียวตรงกับเกินกี่กล่อง = ลากเส้นไปกล่องแรกกล่องเดียว + ป้าย "+N ขั้น" (กันเส้นรก) */
export const WF_PAGE_FAN = 3;
export const wfPageRef = (id: string) => `page:${id}`;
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
    const x = num((p as WfPoint).x, -WF_LIMIT, WF_LIMIT), y = num((p as WfPoint).y, -WF_LIMIT, WF_LIMIT);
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
    const x = num(r.x, -WF_LIMIT, WF_LIMIT), y = num(r.y, -WF_LIMIT, WF_LIMIT);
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
    const x = num(r.x, -WF_LIMIT, WF_LIMIT), y = num(r.y, -WF_LIMIT, WF_LIMIT);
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
  const cards: WfCard[] = [], seenCard = new Set<string>();
  for (const c of Array.isArray(o.cards) ? o.cards : []) {
    if (!c || typeof c !== "object" || cards.length >= WF_CARD_MAX) continue;
    const r = c as Record<string, unknown>;
    const id = typeof r.id === "string" && UUID_RE.test(r.id) ? r.id.toLowerCase() : null;
    const x = num(r.x, -WF_LIMIT, WF_LIMIT), y = num(r.y, -WF_LIMIT, WF_LIMIT);
    if (!id || seenCard.has(id) || x === null || y === null) continue;
    seenCard.add(id); cards.push({ id, x, y });
  }
  const frames: WfFrame[] = [];
  for (const f of Array.isArray(o.frames) ? o.frames : []) {
    if (!f || typeof f !== "object" || frames.length >= WF_FRAME_MAX) continue;
    const r = f as Record<string, unknown>;
    const id = typeof r.id === "string" && KEY_RE.test(r.id) ? r.id : null;
    const x = num(r.x, -WF_LIMIT, WF_LIMIT), y = num(r.y, -WF_LIMIT, WF_LIMIT), w = num(r.w, 160, 6000), h = num(r.h, 100, 6000);
    if (!id || x === null || y === null || w === null || h === null || frames.some((z) => z.id === id)) continue;
    const color = (WF_FRAME_COLORS as readonly string[]).includes(String(r.color)) ? (r.color as WfFrameColor) : "slate";
    frames.push({ id, x, y, w, h, title: String(r.title ?? "").replace(/\s+/g, " ").trim().slice(0, 60), color });
  }
  const pins: WfPin[] = [];
  for (const p of Array.isArray(o.pins) ? o.pins : []) {
    if (!p || typeof p !== "object" || pins.length >= WF_PIN_MAX) continue;
    const r = p as Record<string, unknown>;
    const id = typeof r.id === "string" && PIN_RE.test(r.id) ? r.id : null;
    const x = num(r.x, -WF_LIMIT, WF_LIMIT), y = num(r.y, -WF_LIMIT, WF_LIMIT);
    if (!id || x === null || y === null || pins.some((z) => z.id === id)) continue;
    pins.push(r.edge === true ? { id, x, y, edge: true } : { id, x, y });
  }
  const pages: WfPage[] = [];
  for (const g of Array.isArray(o.pages) ? o.pages : []) {
    if (!g || typeof g !== "object" || pages.length >= WF_PAGE_MAX) continue;
    const r = g as Record<string, unknown>;
    const id = typeof r.id === "string" && KEY_RE.test(r.id) ? r.id : null;
    const x = num(r.x, -WF_LIMIT, WF_LIMIT), y = num(r.y, -WF_LIMIT, WF_LIMIT);
    if (!id || x === null || y === null || !isErpPageHref(r.href) || pages.some((z) => z.id === id)) continue;
    const icon = typeof r.icon === "string" && ICON_RE.test(r.icon) ? r.icon : undefined;
    pages.push({ id, href: r.href, label: String(r.label ?? "").replace(/\s+/g, " ").trim().slice(0, 60) || r.href, ...(icon ? { icon } : {}), x, y });
  }
  const pageIds = new Set(pages.map((g) => wfPageRef(g.id)));
  const endOk = (v: unknown): v is string => typeof v === "string" && (pageIds.has(v) || (KEY_RE.test(v) && !v.startsWith("page:")));
  const plinks: WfPageLink[] = [], seenPl = new Set<string>();
  for (const l of Array.isArray(o.plinks) ? o.plinks : []) {
    if (!l || typeof l !== "object" || plinks.length >= WF_PLINK_MAX) continue;
    const r = l as Record<string, unknown>;
    if (!endOk(r.a) || !endOk(r.b) || r.a === r.b || !(pageIds.has(r.a) || pageIds.has(r.b))) continue;
    const k = [r.a, r.b].sort().join("~");
    if (seenPl.has(k)) continue;
    seenPl.add(k);
    const label = String(r.label ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
    plinks.push({ a: r.a, b: r.b, ...(label ? { label } : {}) });
  }
  const poff = [...new Set((Array.isArray(o.poff) ? o.poff : []).filter((v): v is string => typeof v === "string" && /^[a-z0-9_\-:.]{1,60}>[a-z0-9_\-:.]{1,60}$/.test(v) && pages.some((g) => v.startsWith(`${g.id}>`))))].slice(0, 300);
  return { pos, icons, notes, crew, links, cards, frames, pins, pages, plinks, poff, flow: cleanWfFlow(o.flow), ink: cleanWfInk(o.ink), fx: cleanWfFx(o.fx), est: cleanWfEst(o.est), edef: cleanWfEdef(o.edef) };
}

/** ลิงก์ → path ล้วน (ตัด ?query #hash และ / ท้าย) ใช้เทียบหน้า */
export const wfPagePath = (href: string) => (href.split(/[?#]/)[0].replace(/\/+$/, "") || "/");
/**
 * เส้นอัตโนมัติ "หน้านี้ใช้ในขั้นไหน" (ข้อ 6) — กล่องที่ส่ง pages มา (ลิงก์หน้าที่ใช้ทำขั้นนั้น) เทียบกับการ์ดหน้า
 * หน้าเดียวตรงกับหลายกล่อง (เช่น ทุกสถานะของงานอยู่หน้า /tasks) → ลากไปกล่องแรกกล่องเดียว + more = จำนวนที่เหลือ
 * off = เส้นที่ผู้ใช้ซ่อน ("<pageId>><key>")
 */
export function wfPageAutoLinks(pages: Pick<WfPage, "id" | "href">[], nodes: { key: string; pages?: string[] }[], off: string[] = []): { page: string; key: string; more: number; all: string[] }[] {
  const hide = new Set(off), out: { page: string; key: string; more: number; all: string[] }[] = [];
  for (const g of pages) {
    const path = wfPagePath(g.href);
    const hits = nodes.filter((n) => (n.pages ?? []).some((h) => wfPagePath(h) === path)).map((n) => n.key);
    const shown = hits.filter((k) => !hide.has(`${g.id}>${k}`));
    if (!shown.length) continue;
    if (hits.length > WF_PAGE_FAN) { out.push({ page: g.id, key: shown[0], more: hits.length - 1, all: hits }); continue; }
    for (const k of shown) out.push({ page: g.id, key: k, more: 0, all: hits });
  }
  return out;
}

/** ของที่อยู่ในกรอบ (จุดกลางอยู่ในกรอบ) — ใช้ตอนลากกรอบให้ของข้างในย้ายตาม */
export function wfInFrame(f: Pick<WfFrame, "x" | "y" | "w" | "h">, x: number, y: number, w: number, h: number): boolean {
  const cx = x + w / 2, cy = y + h / 2;
  return cx >= f.x && cx <= f.x + f.w && cy >= f.y && cy <= f.y + f.h;
}
/** ย้ายกรอบ + ของข้างใน (กล่อง · โน้ต · คน · การ์ด) ไป dx,dy — posOf = ตำแหน่งกล่องปัจจุบัน (รวมค่าเริ่มต้น) */
export function wfMoveFrame(lay: WfLayout, id: string, dx: number, dy: number, keys: string[], posOf: (k: string) => WfPoint): WfLayout {
  const f = lay.frames.find((z) => z.id === id); if (!f || (!dx && !dy)) return lay;
  const pos = { ...lay.pos };
  for (const k of keys) { const p = posOf(k); if (wfInFrame(f, p.x, p.y, WF_BOX.w, WF_BOX.h)) pos[k] = { x: p.x + dx, y: p.y + dy }; }
  const mv = <T extends WfPoint>(list: T[], w: number, h: number, wOf?: (t: T) => number) => list.map((t) => (wfInFrame(f, t.x, t.y, wOf ? wOf(t) : w, h) ? { ...t, x: t.x + dx, y: t.y + dy } : t));
  return {
    ...lay, pos,
    notes: mv(lay.notes, 180, 60, (n) => n.w ?? 180), crew: mv(lay.crew, WF_CREW.w, WF_CREW.h), cards: mv(lay.cards, WF_CARD.w, WF_CARD.h), pages: mv(lay.pages, WF_PAGE.w, WF_PAGE.h),
    pins: lay.pins.map((p) => (!p.edge && wfInFrame(f, p.x, p.y, WF_PIN.w, WF_PIN.h) ? { ...p, x: p.x + dx, y: p.y + dy } : p)),
    frames: lay.frames.map((z) => (z.id === id ? { ...z, x: z.x + dx, y: z.y + dy } : z)),
  };
}
/** กล่องที่การ์ดวางใกล้สุด (ระยะจากขอบกล่อง ≤ near) — วางการ์ดใกล้กล่อง = ผูกกับขั้นนั้น · ไม่มี = null */
export function wfNearestBox(card: WfPoint, pos: Record<string, WfPoint>, near = 70): string | null {
  const cx = card.x + WF_CARD.w / 2, cy = card.y + WF_CARD.h / 2;
  let best: string | null = null, bd = Infinity;
  for (const [k, p] of Object.entries(pos)) {
    const dx = Math.max(p.x - cx, 0, cx - (p.x + WF_BOX.w)), dy = Math.max(p.y - cy, 0, cy - (p.y + WF_BOX.h));
    const d = Math.hypot(dx, dy);
    if (d <= near && d < bd) { bd = d; best = k; }
  }
  return best;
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
      crew.push({ id, name: x.name.slice(0, 60) || "—", x: Math.max(-WF_LIMIT, Math.min(WF_LIMIT, p.x + i * (WF_CREW.w + 4))), y: Math.min(WF_LIMIT, p.y + WF_BOX.h + 40) });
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
export function wfBounds(pos: Record<string, WfPoint>, notes: WfNote[], crew: WfCrew[] = [], extra: { x: number; y: number; w: number; h: number }[] = [], cards: WfCard[] = [], frames: WfFrame[] = [], pins: WfPin[] = []): { x: number; y: number; w: number; h: number } {
  const xs: number[] = [], ys: number[] = [], xe: number[] = [], ye: number[] = [];
  for (const p of pins) if (!p.edge) { xs.push(p.x); ys.push(p.y); xe.push(p.x + WF_PIN.w); ye.push(p.y + WF_PIN.h); }
  for (const c of cards) { xs.push(c.x); ys.push(c.y); xe.push(c.x + WF_CARD.w); ye.push(c.y + WF_CARD.h); }
  for (const f of frames) { xs.push(f.x); ys.push(f.y - 24); xe.push(f.x + f.w); ye.push(f.y + f.h); }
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
