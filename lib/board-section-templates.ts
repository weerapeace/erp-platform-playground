/**
 * เทมเพลตโซนกระดาน (bento) — ชุดกรอบ Section ที่วางลงกระดานทีเดียว (เจ้าของเลือก 2026-11-22)
 *   • ตั้งได้ที่ /tasks/settings แท็บ "เทมเพลตโซนกระดาน" (ชื่อโซน · ขนาด/ตำแหน่งบนตาราง 4 ช่อง · ชนิดโซน)
 *   • เก็บที่ ui_config key BOARD_SECTION_TEMPLATES_KEY = { templates: BoardSectionTemplate[] }
 *   • กระดานที่ใช้: กระดานบรีฟของงาน (brief) · กระดานแคมเปญ (campaign) — ผ่านชุดการ์ดกลาง components/canvas-cards/use-card-kit
 *   • โซนชนิด task / content มีปุ่ม ＋ งาน / ＋ คอนเทนต์ ตอนกดเลือกกรอบบนกระดาน (การ์ดใหม่วางในกรอบนั้น)
 *   • (2026-11-29 · pre-production วิดีโอแฟชั่น) pick = เลือกรายการ (ชิป / พิมพ์ข้อความ / โทนสี) · product = ＋ สินค้า (SKU / Parent)
 *     · shots = Shot list ดึงจากคลัง Video Shot (lib/video-shot) หรือวางลิงก์ใหม่แล้วตัดช่วง → ค่าที่เลือกบนกระดานเก็บใน customData.zoneValue ของกรอบ
 * pure (ไม่ยิง DB) · เทสต์ lib/__tests__/board-section-templates.test.ts
 */
export const BOARD_SECTION_TEMPLATES_KEY = "board_section_templates";
export const BENTO_COLS = 4;
export const BENTO_MAX_ROWS = 8;

export type BoardKind = "brief" | "campaign";
export type SectionKind = "none" | "task" | "content" | "pick" | "product" | "shots";
export type PickMode = "chips" | "text" | "tone";
export type ProductAccept = "sku" | "parent";
/** pick = โซนเลือกรายการ: แบบ + ตัวเลือกตั้งต้น (ชิป = คำ · โทนสี = #rrggbb) · accept = โซนสินค้ารับ SKU / Parent */
export type SectionPick = { mode: PickMode; options: string[] };
export type SectionBlock = { id: string; name: string; x: number; y: number; w: number; h: number; kind: SectionKind; pick?: SectionPick; accept?: ProductAccept[] };
export type BoardSectionTemplate = { id: string; name: string; boards: BoardKind[]; blocks: SectionBlock[] };
/** presets = ชื่อโซนเดี่ยวสำเร็จรูปในป๊อป Section ต่อชนิดกระดาน (เพิ่ม/แก้/ลบได้ในป๊อป) */
export type BoardSectionConfig = { templates: BoardSectionTemplate[]; presets: Record<BoardKind, string[]> };

const DEFAULT_PRESETS: Record<BoardKind, string[]> = {
  campaign: ["ไอเดีย (Brainstorming)", "Reference", "ข้อมูล (Information)", "สินค้าใน Campaign", "งาน (Tasks)"],
  brief: ["ไอเดีย (Brainstorming)", "Reference", "ข้อมูล (Information)", "สินค้า", "คอนเทนต์ (Content)"],
};
const cleanNames = (v: unknown): string[] => [...new Set((Array.isArray(v) ? v : []).filter((x): x is string => typeof x === "string").map((x) => x.trim().slice(0, 60)).filter(Boolean))];
function cleanPresets(raw: unknown): Record<BoardKind, string[]> {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    brief: Array.isArray(o.brief) ? cleanNames(o.brief) : [...DEFAULT_PRESETS.brief],
    campaign: Array.isArray(o.campaign) ? cleanNames(o.campaign) : [...DEFAULT_PRESETS.campaign],
  };
}

export const SECTION_KIND_OPTIONS: { value: SectionKind; th: string; en: string }[] = [
  { value: "none", th: "โซนทั่วไป", en: "Plain zone" },
  { value: "task", th: "โซนงาน (มีปุ่ม ＋ งาน)", en: "Tasks zone (＋ Task button)" },
  { value: "content", th: "โซนคอนเทนต์ (มีปุ่ม ＋ คอนเทนต์)", en: "Content zone (＋ Content button)" },
  { value: "pick", th: "โซนเลือกรายการ (ชิป / ข้อความ / โทนสี)", en: "Pick zone (chips / text / colour tones)" },
  { value: "product", th: "โซนสินค้า (มีปุ่ม ＋ สินค้า)", en: "Products zone (＋ Product button)" },
  { value: "shots", th: "โซน Shot list (คลัง Video Shot + ตัดคลิป)", en: "Shot list zone (Video Shot library + trimmed clips)" },
];
export const PICK_MODE_OPTIONS: { value: PickMode; th: string; en: string }[] = [
  { value: "chips", th: "ชิปให้กดเลือก", en: "Chips to tap" },
  { value: "text", th: "พิมพ์ข้อความ", en: "Free text" },
  { value: "tone", th: "เลือกโทนสี", en: "Colour tones" },
];
/** โทนสีตั้งต้น (โหมดโทนสี) — โทนดิน/ธรรมชาติที่ใช้บ่อยกับงานแฟชั่น */
export const DEFAULT_TONES = ["#2b2420", "#5a4335", "#8a6a4f", "#b99b7b", "#e3d5c1", "#f4efe7", "#4f6355", "#7d8f74", "#2f4858", "#6b8a9a", "#a3472f", "#d08c60"];
export const MAX_TONES = 8;
const HEX_RE = /^#[0-9a-f]{6}$/i;
/** ตัวเลือกของโซนเลือกรายการ: ชิป = คำไม่ซ้ำ ≤40 ตัว (≤40 ข้อ) · โทนสี = #rrggbb ตัวเล็ก */
export function cleanPickOptions(mode: PickMode, v: unknown): string[] {
  const arr = (Array.isArray(v) ? v : []).filter((x): x is string => typeof x === "string").map((x) => x.trim());
  if (mode === "tone") return [...new Set(arr.filter((x) => HEX_RE.test(x)).map((x) => x.toLowerCase()))].slice(0, 40);
  return [...new Set(arr.map((x) => x.slice(0, 40)).filter(Boolean))].slice(0, 40);
}
function cleanPick(v: unknown): SectionPick {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const mode: PickMode = o.mode === "text" || o.mode === "tone" ? o.mode : "chips";
  const options = cleanPickOptions(mode, o.options);
  return { mode, options: mode === "tone" && !Array.isArray(o.options) ? [...DEFAULT_TONES] : options };
}
const cleanAccept = (v: unknown): ProductAccept[] => {
  const a = [...new Set((Array.isArray(v) ? v : []).filter((x): x is ProductAccept => x === "sku" || x === "parent"))];
  return a.length ? a : ["sku", "parent"];
};
export const BOARD_KIND_OPTIONS: { value: BoardKind; th: string; en: string }[] = [
  { value: "brief", th: "กระดานบรีฟของงาน", en: "Task brief board" },
  { value: "campaign", th: "กระดานแคมเปญ", en: "Campaign board" },
];

export const newId = () => `s${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`;
const clampInt = (v: unknown, min: number, max: number, dflt: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
};

export function cleanBlock(raw: unknown): SectionBlock | null {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const name = typeof o.name === "string" ? o.name.trim().slice(0, 60) : "";
  if (!name) return null;
  const w = clampInt(o.w, 1, BENTO_COLS, 1);
  const h = clampInt(o.h, 1, 4, 1);
  const x = clampInt(o.x, 0, BENTO_COLS - w, 0);
  const y = clampInt(o.y, 0, BENTO_MAX_ROWS - h, 0);
  const kind: SectionKind = o.kind === "task" || o.kind === "content" || o.kind === "pick" || o.kind === "product" || o.kind === "shots" ? o.kind : "none";
  const out: SectionBlock = { id: typeof o.id === "string" && o.id ? o.id : newId(), name, x, y, w, h, kind };
  if (kind === "pick") out.pick = cleanPick(o.pick);
  if (kind === "product") out.accept = cleanAccept(o.accept);
  return out;
}

export function cleanSectionConfig(raw: unknown): BoardSectionConfig {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (!Array.isArray(o.templates)) return { ...defaultSectionConfig(), presets: cleanPresets(o.presets) };
  const templates: BoardSectionTemplate[] = [];
  for (const t of o.templates) {
    const r = (t && typeof t === "object" ? t : {}) as Record<string, unknown>;
    const name = typeof r.name === "string" ? r.name.trim().slice(0, 60) : "";
    if (!name) continue;
    const boards = (Array.isArray(r.boards) ? r.boards : []).filter((b): b is BoardKind => b === "brief" || b === "campaign");
    const blocks = (Array.isArray(r.blocks) ? r.blocks : []).map(cleanBlock).filter((b): b is SectionBlock => !!b);
    templates.push({ id: typeof r.id === "string" && r.id ? r.id : newId(), name, boards: boards.length ? [...new Set(boards)] : ["brief", "campaign"], blocks });
  }
  return { templates, presets: cleanPresets(o.presets) };
}

/** ชุดตั้งต้น (ยังไม่เคยตั้ง) — แคมเปญ = ชื่อโซนสำเร็จรูปเดิมของกระดานแคมเปญ */
export function defaultSectionConfig(): BoardSectionConfig {
  return {
    presets: { brief: [...DEFAULT_PRESETS.brief], campaign: [...DEFAULT_PRESETS.campaign] },
    templates: [
      { id: "tpl_brief", name: "บรีฟงาน", boards: ["brief"], blocks: [
        { id: "b1", name: "ไอเดีย (Brainstorming)", x: 0, y: 0, w: 2, h: 2, kind: "none" },
        { id: "b2", name: "Reference", x: 2, y: 0, w: 2, h: 1, kind: "none" },
        { id: "b3", name: "ข้อมูล (Information)", x: 2, y: 1, w: 1, h: 1, kind: "none" },
        { id: "b4", name: "สินค้า", x: 3, y: 1, w: 1, h: 1, kind: "none" },
        { id: "b5", name: "คอนเทนต์ (Content)", x: 0, y: 2, w: 4, h: 1, kind: "content" },
      ] },
      { id: "tpl_campaign", name: "แคมเปญ", boards: ["campaign"], blocks: [
        { id: "c1", name: "ไอเดีย (Brainstorming)", x: 0, y: 0, w: 2, h: 2, kind: "none" },
        { id: "c2", name: "Reference", x: 2, y: 0, w: 2, h: 1, kind: "none" },
        { id: "c3", name: "ข้อมูล (Information)", x: 2, y: 1, w: 1, h: 1, kind: "none" },
        { id: "c4", name: "สินค้าใน Campaign", x: 3, y: 1, w: 1, h: 1, kind: "none" },
        { id: "c5", name: "งาน (Tasks)", x: 0, y: 2, w: 2, h: 1, kind: "task" },
        { id: "c6", name: "คอนเทนต์ (Content)", x: 2, y: 2, w: 2, h: 1, kind: "content" },
      ] },
    ],
  };
}

/** เทมเพลตสำเร็จรูป "Fashion Video Pre-Production" 10 โซน (เจ้าของเลือก 2026-11-29) — ปุ่มในตัวแก้เทมเพลตใส่ให้ (id ใหม่ทุกครั้ง) */
export function fashionPreProductionTemplate(id = newId()): BoardSectionTemplate {
  const b = (name: string, x: number, y: number, w: number, h: number, kind: SectionKind, extra: Partial<SectionBlock> = {}): SectionBlock => ({ id: newId(), name, x, y, w, h, kind, ...extra });
  return { id, name: "Fashion Video Pre-Production", boards: ["campaign", "brief"], blocks: [
    b("Concept / Story", 0, 0, 2, 1, "pick", { pick: { mode: "text", options: [] } }),
    b("Mood & Tone", 2, 0, 1, 1, "pick", { pick: { mode: "chips", options: ["Minimal", "Luxury", "Raw / Natural", "Dreamy", "Street", "Editorial", "Romantic", "Bold"] } }),
    b("Color tone", 3, 0, 1, 1, "pick", { pick: { mode: "tone", options: [...DEFAULT_TONES] } }),
    b("Look / Styling", 0, 1, 2, 1, "product", { accept: ["sku", "parent"] }),
    b("Model / Casting", 2, 1, 1, 1, "none"),
    b("Location", 3, 1, 1, 1, "none"),
    b("Shot list", 0, 2, 2, 2, "shots"),
    b("กล้อง & แสง", 2, 2, 1, 1, "pick", { pick: { mode: "chips", options: ["24mm", "35mm", "50mm", "85mm", "Handheld", "Gimbal", "Dolly", "Drone", "Slow-motion", "Golden hour", "Overcast", "Studio light"] } }),
    b("เพลง / เสียง", 3, 2, 1, 1, "pick", { pick: { mode: "text", options: [] } }),
    b("Reference", 2, 3, 2, 1, "none"),
  ] };
}

export const templatesFor = (cfg: BoardSectionConfig, board: BoardKind) => cfg.templates.filter((t) => t.boards.includes(board) && t.blocks.length > 0);

/** กล่องสองกล่องทับกันไหม */
export const blocksOverlap = (a: Pick<SectionBlock, "x" | "y" | "w" | "h">, b: Pick<SectionBlock, "x" | "y" | "w" | "h">) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** ย้าย/ปรับขนาดกล่องได้ไหม (ไม่ล้นตาราง + ไม่ทับกล่องอื่น) */
export function canPlace(blocks: SectionBlock[], id: string, next: Pick<SectionBlock, "x" | "y" | "w" | "h">): boolean {
  if (next.w < 1 || next.h < 1 || next.x < 0 || next.y < 0 || next.x + next.w > BENTO_COLS || next.y + next.h > BENTO_MAX_ROWS) return false;
  return !blocks.some((b) => b.id !== id && blocksOverlap(b, next));
}

/** ช่องว่างแรกที่วางกล่องขนาด w×h ได้ (อ่านซ้าย→ขวา บน→ล่าง) · ไม่มี = null */
export function firstFreeSpot(blocks: SectionBlock[], w: number, h: number): { x: number; y: number } | null {
  for (let y = 0; y + h <= BENTO_MAX_ROWS; y++) for (let x = 0; x + w <= BENTO_COLS; x++) {
    if (canPlace(blocks, "__new__", { x, y, w, h })) return { x, y };
  }
  return null;
}

/** จำนวนแถวที่ใช้จริง (ไว้กำหนดความสูงตารางแก้ไข) */
export const usedRows = (blocks: SectionBlock[]) => blocks.reduce((m, b) => Math.max(m, b.y + b.h), 0);

/** ขนาดกรอบบนกระดานต่อ 1 ช่อง */
export const BENTO_CELL = { w: 320, h: 260, gap: 32 };

/** เทมเพลต → โครง frame ของ Excalidraw (x,y เริ่มจาก 0,0 — ตัวแทรกของกระดานเลื่อนไปกลางจอให้) */
export function templateFrames(tpl: BoardSectionTemplate): Record<string, unknown>[] {
  const { w: cw, h: ch, gap } = BENTO_CELL;
  return tpl.blocks.map((b) => ({
    type: "frame", children: [], name: b.name,
    x: b.x * (cw + gap), y: b.y * (ch + gap),
    width: b.w * cw + (b.w - 1) * gap, height: b.h * ch + (b.h - 1) * gap,
    customData: { sectionKind: b.kind, sectionTemplate: tpl.id, ...(b.pick ? { sectionPick: b.pick } : {}), ...(b.accept ? { sectionAccept: b.accept } : {}) },
  }));
}

/** ชนิดโซนของกรอบบนกระดาน — ดู customData ก่อน · ไม่มี (กรอบเก่า/วางเอง) = เดาจากชื่อที่ตรงกับเทมเพลต */
export function frameSectionKind(frame: { name?: unknown; customData?: unknown }, cfg: BoardSectionConfig | null): SectionKind {
  const d = (frame.customData ?? {}) as Record<string, unknown>;
  if (d.sectionKind === "task" || d.sectionKind === "content" || d.sectionKind === "pick" || d.sectionKind === "product" || d.sectionKind === "shots") return d.sectionKind;
  if (d.sectionKind === "none") return "none";
  const name = typeof frame.name === "string" ? frame.name.trim() : "";
  if (!name || !cfg) return "none";
  for (const t of cfg.templates) for (const b of t.blocks) if (b.name === name && b.kind !== "none") return b.kind;
  return "none";
}

/** ตำแหน่งการ์ดใบที่ n ในกรอบ (เรียงซ้าย→ขวา แล้วขึ้นแถวใหม่) */
export function slotInFrame(frame: { x: number; y: number; width: number }, n: number, card = { w: 260, h: 200, gap: 16, pad: 24, top: 48 }): { x: number; y: number } {
  const perRow = Math.max(1, Math.floor((frame.width - card.pad * 2 + card.gap) / (card.w + card.gap)));
  const col = n % perRow, row = Math.floor(n / perRow);
  return { x: frame.x + card.pad + col * (card.w + card.gap), y: frame.y + card.top + row * (card.h + card.gap) };
}

// ─────────────────────────────────────────────────────────────
// ค่าในโซนบนกระดาน (2026-11-29) — เก็บที่ customData.zoneValue ของกรอบ · วาดสรุปเป็นข้อความ/แถบสีในกรอบ
// ─────────────────────────────────────────────────────────────

/** ช็อตในโซน Shot list — คัดลอกค่าจากคลัง (แก้ในคลังทีหลัง โซนไม่เปลี่ยนตาม) · shotId = ช็อตในคลัง (ถ้ามี) */
export type ZoneShot = { id: string; url: string; title: string; start: number | null; end: number | null; size?: string | null; move?: string | null; done?: boolean; shotId?: string | null };
/** chosen = ชิปที่เลือก · extra = ตัวเลือกที่เพิ่มบนกระดานนี้ · hidden = ตัวเลือกตั้งต้นที่ลบออกในกระดานนี้ · text = ข้อความ · tones = โทนที่เลือก */
export type ZoneValue = { chosen?: string[]; extra?: string[]; hidden?: string[]; text?: string; tones?: string[]; shots?: ZoneShot[] };
export const ZONE_SHOTS_MAX = 60;

const strList = (v: unknown, max = 40, len = 40) => [...new Set((Array.isArray(v) ? v : []).filter((x): x is string => typeof x === "string").map((x) => x.trim().slice(0, len)).filter(Boolean))].slice(0, max);
const secOrNull = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v * 10) / 10 : null);

export function cleanZoneValue(raw: unknown): ZoneValue {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: ZoneValue = {};
  const chosen = strList(o.chosen); if (chosen.length) out.chosen = chosen;
  const extra = strList(o.extra); if (extra.length) out.extra = extra;
  const hidden = strList(o.hidden); if (hidden.length) out.hidden = hidden;
  if (typeof o.text === "string" && o.text.trim()) out.text = o.text.slice(0, 2000);
  const tones = strList(o.tones, MAX_TONES, 7).filter((x) => HEX_RE.test(x)).map((x) => x.toLowerCase()); if (tones.length) out.tones = tones;
  const shots: ZoneShot[] = [];
  const seen = new Set<string>();
  for (const s of Array.isArray(o.shots) ? o.shots : []) {
    const r = (s && typeof s === "object" ? s : {}) as Record<string, unknown>;
    const id = typeof r.id === "string" ? r.id.slice(0, 40) : "";
    const url = typeof r.url === "string" ? r.url.trim().slice(0, 500) : "";
    if (!id || seen.has(id) || !/^https?:\/\//i.test(url)) continue;
    seen.add(id);
    let start = secOrNull(r.start), end = secOrNull(r.end);
    if (start !== null && end !== null && end <= start) end = null;
    shots.push({ id, url, title: typeof r.title === "string" && r.title.trim() ? r.title.trim().slice(0, 120) : "ช็อต", start, end,
      ...(typeof r.size === "string" && r.size ? { size: r.size.slice(0, 20) } : {}), ...(typeof r.move === "string" && r.move ? { move: r.move.slice(0, 20) } : {}),
      ...(r.done === true ? { done: true } : {}), ...(typeof r.shotId === "string" && r.shotId ? { shotId: r.shotId.slice(0, 40) } : {}) });
    if (shots.length >= ZONE_SHOTS_MAX) break;
  }
  if (shots.length) out.shots = shots;
  return out;
}

/** ตัวเลือกที่โชว์ในโซนเลือกรายการ = ตัวตั้งต้น (เว้นที่ลบในกระดานนี้) + ที่เพิ่มบนกระดาน */
export function zonePickOptions(pick: SectionPick, v: ZoneValue): string[] {
  const hidden = new Set(v.hidden ?? []);
  return [...new Set([...pick.options.filter((o) => !hidden.has(o)), ...(v.extra ?? [])])];
}

/** ตั้งค่าของกรอบบนกระดาน: customData ก่อน · กรอบเก่า/วางเอง = เดาจากชื่อที่ตรงกับเทมเพลต */
export function frameZoneConfig(frame: { name?: unknown; customData?: unknown }, cfg: BoardSectionConfig | null): { kind: SectionKind; pick: SectionPick | null; accept: ProductAccept[] } {
  const kind = frameSectionKind(frame, cfg);
  const d = (frame.customData ?? {}) as Record<string, unknown>;
  const name = typeof frame.name === "string" ? frame.name.trim() : "";
  const fromTpl = cfg && name ? cfg.templates.flatMap((t) => t.blocks).find((b) => b.name === name && b.kind === kind) : undefined;
  const pick = kind === "pick" ? (d.sectionPick ? cleanPick(d.sectionPick) : fromTpl?.pick ?? { mode: "chips" as const, options: [] }) : null;
  const accept = kind === "product" ? (d.sectionAccept ? cleanAccept(d.sectionAccept) : fromTpl?.accept ?? ["sku", "parent"]) : [];
  return { kind, pick, accept };
}

/** เวลา วินาที → m:ss */
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
export const zoneShotRange = (s: Pick<ZoneShot, "start" | "end">) => (s.start === null && s.end === null ? "" : `${mmss(s.start ?? 0)}–${s.end !== null ? mmss(s.end) : "จบ"}`);

/** ข้อความสรุปที่วาดในกรอบ (พิมพ์/บันทึกรูปออกด้วย) · ว่าง = ไม่วาด */
export function zoneValueText(kind: SectionKind, pick: SectionPick | null, v: ZoneValue): string {
  if (kind === "pick" && pick?.mode === "chips") return [...(v.chosen ?? []).map((c) => `● ${c}`), ...(v.text ? [v.text] : [])].join("\n");
  if (kind === "pick" && pick?.mode === "text") return v.text ?? "";
  if (kind === "pick" && pick?.mode === "tone") return (v.tones ?? []).join("  ");
  if (kind === "shots") return (v.shots ?? []).map((s, i) => `${s.done ? "☑" : "☐"} ${i + 1}. ${s.title}${zoneShotRange(s) ? ` (${zoneShotRange(s)})` : ""}`).join("\n");
  return "";
}
