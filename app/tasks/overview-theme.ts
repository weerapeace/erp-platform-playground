// ============================================================
// ธีมหน้าภาพรวมงาน (ค่าเริ่มต้น · ชนิดข้อมูล · ตัวช่วยแปลงค่า) — แยกจาก overview-customizer.tsx (ตรวจความเร็ว 2026-12-07)
// ไฟล์นี้เบา (ไม่มีหน้าจอ) → หน้า /tasks import ค่าจากที่นี่ได้โดยไม่ต้องโหลดป๊อปแต่งหน้า (~60KB) มาด้วย
// ป๊อปแต่งหน้า = ./overview-customizer (โหลดตอนกดเปิด) · overview-customizer re-export ทุกอย่างจากไฟล์นี้ (import เดิมยังใช้ได้)
// ============================================================
import type React from "react";
import { tr } from "@/lib/lang";
import type { HoverField } from "./task-hover-card";
import type { OtherCardCfg } from "@/lib/wip-board";

export type CardKey = "all" | "mine" | "review" | "overdue";
export const CARD_KEYS: CardKey[] = ["all", "mine", "review", "overdue"];

export type HeroTheme = { mode: "gradient" | "solid" | "image"; color1: string; color2: string; imageUrl: string | null; title: string | null; subtitle: string | null; textColor: string; titleSize?: "sm" | "md" | "lg" | "xl"; align?: "left" | "center"; imagePos?: string; petUrl?: string | null; petLottieUrl?: string | null; petLottieData?: unknown | null; petFrames?: string[] | null };
export type CardTheme = { icon: string; iconUrl: string | null; color: string; bgUrl: string | null; label: string | null };
export type PageTheme = { mode: "none" | "color" | "image"; color: string; imageUrl: string | null };
// hiddenCards = การ์ดสรุป 4 ใบที่คนนี้ซ่อน (ไม่ตั้ง = ซ่อนครบ 4 ใบ — ใช้ hiddenCardsOf) · filtersOpen = แผงตัวกรองกางอยู่ไหม (ไม่ตั้ง = พับ) — เจ้าของขอ 2026-10-26
export type ShortcutAnim = "hover" | "loop" | "once" | "off";
export type SectionsTheme = { shortcuts: boolean; campaigns: boolean; filters: boolean; hiddenCards?: CardKey[]; filtersOpen?: boolean; hiddenShortcuts?: ShortcutKey[];
  /** สีปุ่มทางลัดรายปุ่ม (ไม่ตั้ง = ตามสีหัว) · ไอคอนรายปุ่ม (ไม่ตั้ง = ค่าเดิม) · แบบขยับไอคอน (ไม่ตั้ง = ชี้แล้วขยับ) — เจ้าของเลือก 2026-12-06 */
  shortcutColors?: Partial<Record<ShortcutKey, string>>; shortcutIcons?: Partial<Record<ShortcutKey, string>>; shortcutAnim?: ShortcutAnim };
// ปุ่มลัดในแถบทักทาย — ซ่อนทีละปุ่มได้ (เจ้าของขอ 2026-11-22: คิวรอตรวจ/คลังความรู้ไม่ได้ใช้ · เทมเพลตย้ายเข้าตั้งค่า) · ไม่เคยตั้ง = ซ่อนชุดเริ่มต้น
export type ShortcutKey = "campaigns" | "content" | "templates" | "review" | "knowledge" | "trends" | "samples" | "workflow" | "settings";
export const SHORTCUT_KEYS: ShortcutKey[] = ["campaigns", "content", "templates", "review", "knowledge", "trends", "samples", "workflow", "settings"];
export const DEFAULT_HIDDEN_SHORTCUTS: ShortcutKey[] = ["templates", "review", "knowledge"];
export const hiddenShortcutsOf = (show: SectionsTheme): ShortcutKey[] => show.hiddenShortcuts ?? DEFAULT_HIDDEN_SHORTCUTS;
export const SHORTCUT_LABELS: Record<ShortcutKey, [string, string]> = {
  campaigns: ["แคมเปญ", "Campaigns"], content: ["ปฏิทินคอนเทนต์", "Content calendar"], templates: ["เทมเพลต", "Templates"], review: ["คิวรอตรวจ", "Review queue"],
  knowledge: ["คลังความรู้", "Knowledge"], trends: ["เทรนด์", "Trends"], samples: ["SAMPLE Images", "SAMPLE Images"], workflow: ["ตั้งค่า Workflow", "Workflow settings"], settings: ["ตั้งค่า", "Settings"],
};
/** ไอคอนเริ่มต้นของปุ่มลัด (ผู้ใช้เปลี่ยนรายปุ่มได้ = show.shortcutIcons) */
export const SHORTCUT_DEFAULT_ICONS: Record<ShortcutKey, string> = {
  campaigns: "i:ad", content: "i:calendar", templates: "i:repeat", review: "i:hourglass", knowledge: "i:books", trends: "i:flame", samples: "i:camera", workflow: "i:route", settings: "i:settings",
};
/** ไอคอนเส้น "i:key" → ไอคอนขยับกลาง "a:key" (ชุดเดียวกัน · ไอคอนขยับ/รูปที่ผู้ใช้เลือกเองใช้ตามนั้น) */
export const animIconOf = (v: string): string => (v.startsWith("i:") ? `a:${v.slice(2)}` : v);
/** การ์ดสรุปที่ซ่อนของคนนี้ — ยังไม่เคยปรับ = ซ่อนทั้ง 4 ใบ (ค่าเริ่มต้นของทุกคน ตามเจ้าของสั่ง 2026-10-26) */
export const hiddenCardsOf = (show: SectionsTheme): CardKey[] => show.hiddenCards ?? CARD_KEYS;
// มุมมองงานหลัก: Kanban การ์ด (ลากเปลี่ยนสถานะ) หรือ ตาราง · ปรับการจัดกลุ่ม + ข้อมูลบนการ์ดได้
export type KanbanGroupBy = "status" | "brand" | "priority" | "task_type";
// wip = บอร์ดงานค้าง: ช่องใหญ่ (รอคิว+พร้อมทำ+กำลังทำ) + ช่องเล็ก รอตรวจ / ต้องแก้
export type KanbanView = "kanban" | "table" | "calendar" | "wip";
export type WipCols = 1 | 2 | 3 | 4 | 5 | 6;
// รูปปกบนการ์ด: ขนาด (auto = ตามมุมมอง) · fit cover=ครอปเต็มกรอบ / contain=เห็นทั้งรูป · pos top=บนการ์ด / side=รูปเล็กข้างซ้าย
export type CoverSize = "auto" | "sm" | "md" | "lg" | "square";
export type CardGap = "tight" | "normal" | "loose" | "xloose";
export type CardScale = "sm" | "md" | "lg";   // ขนาดการ์ดทั้งใบ (ย่อ/ปกติ/ขยาย)
// หน้าตาการ์ดสำเร็จรูป (เจ้าของขอ 2026-10-26): std = มาตรฐาน (ใช้ข้อมูลที่ติ๊กเอง) · gallery = รูปเด่น · list = แถวรายการ · text = กะทัดรัดไม่มีรูป
export type CardLook = "std" | "gallery" | "list" | "text";
// WIP จัดกลุ่มในช่อง "กำลังดำเนินการ": status = แบบเดิม (ชิปสถานะ) · due = ตามกำหนดส่ง · assignee = ตามคนรับผิดชอบหลัก · brand = ตามแบรนด์
export type WipGroup = "status" | "due" | "assignee" | "brand";
// WIP: wipSort due = เรียงตามกำหนดส่ง / manual = ลำดับที่ฉันลากจัดเอง (wipOrder = task id เรียงตามที่จัด)
export type KanbanTheme = { view: KanbanView; groupBy: KanbanGroupBy; cover: boolean; brand: boolean; assignee: boolean; due: boolean; priority: boolean; progress: boolean; brandBorder: boolean; sku?: boolean; taskNo?: boolean; taskType?: boolean; compact?: boolean; wipCols?: WipCols;
  coverSize?: CoverSize; coverFit?: "cover" | "contain"; coverPos?: "top" | "side"; cardGap?: CardGap; cardScale?: CardScale; wipSort?: "due" | "manual"; wipOrder?: string[];
  /** 🪟 ชี้ที่การ์ด = กล่องรูปใหญ่ + รายละเอียด (ไม่ตั้ง = เปิด) · hoverFields = สิ่งที่โชว์ (ไม่ตั้ง = DEFAULT_HOVER_FIELDS) — app/tasks/task-hover-card */
  hoverCard?: boolean; hoverFields?: HoverField[];
  /** หน้าตาการ์ด (ไม่ตั้ง = std) · wipGroup = จัดกลุ่มในช่องใหญ่ของ WIP (ไม่ตั้ง = status) */
  cardLook?: CardLook; wipGroup?: WipGroup;
  /** บนการ์ดสำเร็จรูป (แกลเลอรี/ตัวหนังสือ): ป้ายประเภท · สถานะ · แถบความคืบหน้า (ไม่ตั้ง = เปิด · เจ้าของเลือก 2026-11-22) */
  lookType?: boolean; lookStatus?: boolean; lookProgress?: boolean;
  /** WIP (เจ้าของเลือก 2026-12-04 · lib/wip-board): wipShowClosed = โชว์ช่อง "ปิดแล้ว" · wipOtherTypes = ประเภทที่นับเป็นงานอื่นๆ (ไม่ตั้ง = ค่าเริ่มต้น)
   *  wipExpand = ช่องข้างที่ขยายอยู่ (รอตรวจ / งานอื่นๆ / ปิดแล้ว · จำต่อคน) */
  wipShowClosed?: boolean; wipOtherTypes?: string[]; wipExpand?: "need_review" | "other" | "closed" | null;
  /** ปฏิทินกำหนดส่งบนกระดาน WIP (2026-12-06 · app/tasks/wip-calendar): ปักหมุดค้างจอ / พับเก็บ — จำต่อคน */
  wipCalPinned?: boolean; wipCalCollapsed?: boolean;
  /** กระดาน WIP: โชว์ช่องตัวเลข 4 ช่อง + แถวการ์ดสรุป (ไม่ตั้ง = ซ่อน · เจ้าของสั่ง 2026-12-06) */
  wipTilesShown?: boolean;
  /** กล่อง "แคมเปญที่กำลังทำ" หน้าภาพรวม พับอยู่ (PC = แถบแนวตั้งแคบ · จอแคบ = เหลือหัว · เจ้าของเลือก 2026-12-10) */
  campaignsFolded?: boolean;
  /** แท็บที่เปิดล่าสุดในกล่องเดียวกัน: แคมเปญที่กำลังทำ | แต่งหน้าร้าน (ไม่ตั้ง = แคมเปญ · 2026-12-15) */
  campaignsTab?: "campaigns" | "storefront";
  /** การ์ดในช่องงานอื่นๆ: แบบ · ขนาด · ข้อมูลที่โชว์ (ไม่ตั้ง = แบบ B · lib/wip-board otherCardOf) */
  wipOtherCard?: OtherCardCfg };
export type CardAlign = "left" | "center" | "right";
export type AnimTheme = { hover?: boolean; entrance?: boolean; heroGradient?: boolean };
// สีสถานะ "ของฉัน" (per-user): key=status key → c1 (สีหลัก) + c2 (ไล่สี, เว้น=สีเดียว)
export type StatusColorMap = Record<string, { c1: string; c2?: string | null }>;
// PET แจ้งเตือน: เปิด/ปิด + เลือกว่าจะเด้งเตือนเมื่อมีงานแบบไหน + แต่งหน้าตา/ตำแหน่ง
export type PetCorner = "br" | "bl" | "tr" | "tl";
export type PetConfig = { notify: boolean; overdue: boolean; review: boolean; dueToday: boolean; newTasks: boolean; corner?: PetCorner; posX?: number; posY?: number; size?: number; greeting?: string | null; emojiHappy?: string; emojiAlert?: string; frameMs?: number; messages?: string[]; chatEveryMin?: number };
export type FontScale = "sm" | "md" | "lg" | "xl";
export type Density = "compact" | "normal" | "spacious";
export type OverviewTheme = { hero: HeroTheme; cards: Record<CardKey, CardTheme>; page: PageTheme; show: SectionsTheme; accent: string; kanban: KanbanTheme; cardIconSize?: number; cardLabelSize?: number; cardValueSize?: number; cardAlign?: CardAlign; anim?: AnimTheme; statusColors?: StatusColorMap; fontFamily?: string; fontScale?: FontScale; density?: Density; cardValueColor?: string | null; cardLabelColor?: string | null; pet?: PetConfig };

// ===== ฟอนต์ทั้งหน้า (โหลด Google Fonts เฉพาะตอนเลือก) =====
export const OV_FONTS: { key: string; label: () => string; stack: string; google?: string }[] = [
  { key: "default", label: () => tr("ค่าเริ่มต้น", "Default"), stack: "" },
  { key: "sarabun", label: () => "Sarabun", stack: "'Sarabun', sans-serif", google: "Sarabun:wght@400;600;700" },
  { key: "prompt", label: () => "Prompt", stack: "'Prompt', sans-serif", google: "Prompt:wght@400;600;700" },
  { key: "kanit", label: () => "Kanit", stack: "'Kanit', sans-serif", google: "Kanit:wght@400;600;700" },
  { key: "mitr", label: () => "Mitr", stack: "'Mitr', sans-serif", google: "Mitr:wght@400;500;700" },
  { key: "ibmthai", label: () => "IBM Plex Thai", stack: "'IBM Plex Sans Thai', sans-serif", google: "IBM+Plex+Sans+Thai:wght@400;500;600" },
  { key: "serif", label: () => tr("ตัวมีหัว (Serif)", "Serif"), stack: "Georgia, 'Times New Roman', serif" },
  { key: "mono", label: () => tr("ตัวพิมพ์ดีด (Mono)", "Mono"), stack: "ui-monospace, 'Courier New', monospace" },
];
export function fontStack(key?: string): string { return OV_FONTS.find((f) => f.key === key)?.stack ?? ""; }
export function fontGoogleHref(key?: string): string | null {
  const g = OV_FONTS.find((f) => f.key === key)?.google;
  return g ? `https://fonts.googleapis.com/css2?family=${g}&display=swap` : null;
}
// ขนาดตัวอักษรทั้งหน้า (ใช้ zoom เพื่อให้ขยายทุกข้อความพร้อมกัน)
export const OV_ZOOM: Record<FontScale, number> = { sm: 0.92, md: 1, lg: 1.1, xl: 1.2 };
// ความหนาแน่น: ระยะห่างแนวตั้ง + ช่องไฟการ์ด + padding ในการ์ดสรุป
export const OV_DENSITY: Record<Density, { space: string; gap: string; cardPad: string }> = {
  compact: { space: "space-y-4", gap: "gap-2", cardPad: "p-3" },
  normal: { space: "space-y-6", gap: "gap-3", cardPad: "p-4" },
  spacious: { space: "space-y-8", gap: "gap-5", cardPad: "p-5" },
};

// สไตล์สีสถานะตามที่ผู้ใช้ตั้งเอง (ไล่สีถ้ามี c2) — คืน null ถ้าไม่ได้ตั้ง (ใช้สีเริ่มต้น)
export function ovStatusBg(theme: OverviewTheme, key: string): string | null {
  const c = theme.statusColors?.[key]; if (!c?.c1) return null;
  return c.c2 ? `linear-gradient(135deg, ${c.c1}, ${c.c2})` : c.c1;
}

export const DEFAULT_THEME: OverviewTheme = {
  hero: { mode: "gradient", color1: "#7c3aed", color2: "#4f46e5", imageUrl: null, title: null, subtitle: null, textColor: "#ffffff", titleSize: "lg", align: "left", imagePos: "center", petUrl: null, petLottieUrl: null, petLottieData: null, petFrames: null },
  cards: {
    all: { icon: "📋", iconUrl: null, color: "slate", bgUrl: null, label: null },
    mine: { icon: "🙋", iconUrl: null, color: "violet", bgUrl: null, label: null },
    review: { icon: "🟡", iconUrl: null, color: "amber", bgUrl: null, label: null },
    overdue: { icon: "⚠️", iconUrl: null, color: "red", bgUrl: null, label: null },
  },
  page: { mode: "none", color: "#f8fafc", imageUrl: null },
  show: { shortcuts: true, campaigns: true, filters: true },
  accent: "#7c3aed",   // สีหลัก (ปุ่ม/ไฮไลต์) ของหน้า
  kanban: { view: "kanban", groupBy: "status", cover: true, brand: true, assignee: true, due: true, priority: true, progress: true, brandBorder: false, sku: true, taskNo: true, taskType: true, compact: false },
  cardIconSize: 18,    // ขนาดไอคอนการ์ดสรุป (px)
  cardLabelSize: 14,   // ขนาดตัวอักษร "หัวข้อ" บนการ์ด (px)
  cardValueSize: 24,   // ขนาดตัวเลข "จำนวนงาน" บนการ์ด (px)
  cardAlign: "left",   // ตำแหน่งตัวอักษรบนการ์ด (ซ้าย/กลาง/ขวา)
  anim: { hover: false, entrance: false, heroGradient: false },
  statusColors: {},
  fontFamily: "default",
  fontScale: "md",
  density: "normal",
  cardValueColor: null,   // เว้น = สีตามชุดสีการ์ด
  cardLabelColor: null,
  pet: { notify: false, overdue: true, review: true, dueToday: true, newTasks: true, corner: "br", size: 64, greeting: null, emojiHappy: "🐥", emojiAlert: "🙀", frameMs: 400, messages: [], chatEveryMin: 10 },
};

// สีกล่องการ์ด (คลาส static — ไม่โดน purge) box=พื้น/ขอบ/ตัวอักษร · ring=กรอบเลือก · swatch=ปุ่มเลือกสี
export const CARD_COLORS: Record<string, { box: string; ring: string; swatch: string }> = {
  slate: { box: "bg-slate-50 border-slate-200 text-slate-700", ring: "ring-slate-400", swatch: "bg-slate-400" },
  violet: { box: "bg-violet-50 border-violet-200 text-violet-700", ring: "ring-violet-400", swatch: "bg-violet-500" },
  blue: { box: "bg-blue-50 border-blue-200 text-blue-700", ring: "ring-blue-400", swatch: "bg-blue-500" },
  indigo: { box: "bg-indigo-50 border-indigo-200 text-indigo-700", ring: "ring-indigo-400", swatch: "bg-indigo-500" },
  emerald: { box: "bg-emerald-50 border-emerald-200 text-emerald-700", ring: "ring-emerald-400", swatch: "bg-emerald-500" },
  amber: { box: "bg-amber-50 border-amber-200 text-amber-700", ring: "ring-amber-400", swatch: "bg-amber-500" },
  rose: { box: "bg-rose-50 border-rose-200 text-rose-700", ring: "ring-rose-400", swatch: "bg-rose-500" },
  red: { box: "bg-red-50 border-red-200 text-red-700", ring: "ring-red-400", swatch: "bg-red-500" },
  pink: { box: "bg-pink-50 border-pink-200 text-pink-700", ring: "ring-pink-400", swatch: "bg-pink-500" },
  teal: { box: "bg-teal-50 border-teal-200 text-teal-700", ring: "ring-teal-400", swatch: "bg-teal-500" },
};
export const COLOR_NAMES = Object.keys(CARD_COLORS);

// รวมค่าที่เก็บไว้กับค่าเริ่มต้น (กันฟิลด์ขาด)
export function mergeTheme(v: unknown): OverviewTheme {
  const o = (v ?? {}) as Partial<OverviewTheme>;
  const cards = {} as Record<CardKey, CardTheme>;
  for (const k of CARD_KEYS) cards[k] = { ...DEFAULT_THEME.cards[k], ...(o.cards?.[k] ?? {}) };
  return { hero: { ...DEFAULT_THEME.hero, ...(o.hero ?? {}) }, cards, page: { ...DEFAULT_THEME.page, ...(o.page ?? {}) }, show: { ...DEFAULT_THEME.show, ...(o.show ?? {}) }, accent: (o.accent as string) ?? DEFAULT_THEME.accent, kanban: { ...DEFAULT_THEME.kanban, ...(o.kanban ?? {}) }, cardIconSize: (o.cardIconSize as number) ?? DEFAULT_THEME.cardIconSize, cardLabelSize: (o.cardLabelSize as number) ?? DEFAULT_THEME.cardLabelSize, cardValueSize: (o.cardValueSize as number) ?? DEFAULT_THEME.cardValueSize, cardAlign: (o.cardAlign as CardAlign) ?? DEFAULT_THEME.cardAlign, anim: { ...DEFAULT_THEME.anim, ...(o.anim ?? {}) }, statusColors: (o.statusColors as StatusColorMap) ?? {}, fontFamily: (o.fontFamily as string) ?? DEFAULT_THEME.fontFamily, fontScale: (o.fontScale as FontScale) ?? DEFAULT_THEME.fontScale, density: (o.density as Density) ?? DEFAULT_THEME.density, cardValueColor: (o.cardValueColor as string | null) ?? null, cardLabelColor: (o.cardLabelColor as string | null) ?? null, pet: { ...DEFAULT_THEME.pet!, ...(o.pet ?? {}) } };
}

// ตำแหน่งโชว์รูปพื้นหลัง Hero (9 จุด) — ค่า = CSS background-position
export const HERO_POS9: string[] = ["left top", "center top", "right top", "left center", "center", "right center", "left bottom", "center bottom", "right bottom"];

// สไตล์พื้นหลัง Hero ตามธีม
export function heroStyle(h: HeroTheme): React.CSSProperties {
  if (h.mode === "image" && h.imageUrl) return { backgroundImage: `url(/api/r2-image?key=${encodeURIComponent(h.imageUrl)})`, backgroundSize: "cover", backgroundPosition: h.imagePos ?? "center" };
  if (h.mode === "solid") return { background: h.color1 };
  return { background: `linear-gradient(135deg, ${h.color1}, ${h.color2})` };
}

// สไตล์พื้นหลังทั้งหน้า (page background)
export function pageStyle(p: PageTheme): React.CSSProperties {
  if (p.mode === "image" && p.imageUrl) return { backgroundImage: `url(/api/r2-image?key=${encodeURIComponent(p.imageUrl)})`, backgroundSize: "cover", backgroundPosition: "center", backgroundAttachment: "fixed" };
  if (p.mode === "color") return { background: p.color };
  return {};
}

export const CARD_LABEL: Record<CardKey, () => string> = {
  all: () => tr("งานทั้งหมด", "All tasks"),
  mine: () => tr("งานของฉัน", "My tasks"),
  review: () => tr("รอตรวจ/อนุมัติ", "In review"),
  overdue: () => tr("เกินกำหนด", "Overdue"),
};

// ===== ธีมสำเร็จรูป (preset) — กดปุ่มเดียวเปลี่ยนทั้งหน้า =====
function makePreset(c1: string, c2: string, pageColor: string | null, cardColors: [string, string, string, string]): OverviewTheme {
  return {
    hero: { ...DEFAULT_THEME.hero, mode: "gradient", color1: c1, color2: c2, textColor: "#ffffff" },
    cards: {
      all:     { ...DEFAULT_THEME.cards.all,     color: cardColors[0] },
      mine:    { ...DEFAULT_THEME.cards.mine,    color: cardColors[1] },
      review:  { ...DEFAULT_THEME.cards.review,  color: cardColors[2] },
      overdue: { ...DEFAULT_THEME.cards.overdue, color: cardColors[3] },
    },
    page: pageColor ? { mode: "color", color: pageColor, imageUrl: null } : { mode: "none", color: "#f8fafc", imageUrl: null },
    show: { ...DEFAULT_THEME.show },
    accent: c1,   // สีหลักตามธีม
    kanban: { ...DEFAULT_THEME.kanban },
  };
}

export type ThemePreset = { key: string; name: () => string; c1: string; c2: string; theme: OverviewTheme };
export const PRESETS: ThemePreset[] = [
  { key: "violet",   name: () => tr("ม่วงมินิมอล", "Minimal Violet"), c1: "#7c3aed", c2: "#4f46e5", theme: makePreset("#7c3aed", "#4f46e5", null,      ["slate", "violet", "amber", "red"]) },
  { key: "pastel",   name: () => tr("พาสเทล", "Pastel"),       c1: "#f9a8d4", c2: "#a5b4fc", theme: makePreset("#f9a8d4", "#a5b4fc", "#fdf4ff", ["pink", "indigo", "amber", "rose"]) },
  { key: "ocean",    name: () => tr("โอเชียน", "Ocean"),      c1: "#0ea5e9", c2: "#14b8a6", theme: makePreset("#0ea5e9", "#14b8a6", "#f0f9ff", ["blue", "teal", "amber", "rose"]) },
  { key: "sunset",   name: () => tr("ซันเซ็ต", "Sunset"),      c1: "#fb7185", c2: "#f59e0b", theme: makePreset("#fb7185", "#f59e0b", "#fff7ed", ["rose", "amber", "violet", "red"]) },
  { key: "forest",   name: () => tr("ฟอเรสต์", "Forest"),      c1: "#10b981", c2: "#0d9488", theme: makePreset("#10b981", "#0d9488", "#f0fdf4", ["emerald", "teal", "amber", "rose"]) },
  { key: "graphite", name: () => tr("กราไฟต์", "Graphite"),      c1: "#334155", c2: "#0f172a", theme: makePreset("#334155", "#0f172a", "#f1f5f9", ["slate", "blue", "amber", "red"]) },
];
