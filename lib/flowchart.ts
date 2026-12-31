// ============================================================
// flowchart — ตรรกะล้วนของ "กระดาน flowchart กลาง" (components/flowchart-board)
//
// เก็บรูปแบบข้อมูลกระดาน + ชนิดกล่อง + สี + การรวมงานเวลามีคนแก้พร้อมกัน (3-way merge)
// ไม่มี React / ไม่มี @xyflow — เทสต์ได้ (lib/__tests__/flowchart.test.ts)
// บันทึกผ่าน /api/canvas-sketch (ตารางกลาง erp_canvas_sketches) โดย scene = FlowScene (kind: "flowchart")
// ============================================================

import { cleanNoteTable, noteTableSize, tableToText, type NoteTable } from "./flow-note-table";
import { cleanExtList } from "./file-types";
import { isPlaceKey, storagePlaceOf } from "./storage-places";
import { isAppKey, isErpPageHref } from "./menu-pages";
import { isFlowAlign, isHexColor, sanitizeRich, type FlowAlign } from "./flowchart-rich";
import { cleanAuto, type FlowAuto } from "./flow-automation";
import { DEFAULT_SHAPE, flowShapeOf, isShapeKey } from "./flowchart-shapes";
import { isFlowStyle, type FlowStyleKey } from "./flowchart-styles";

/** ลำดับ = ลำดับปุ่มบนแถบเครื่องมือ (กล่อง · ข้อความ ขึ้นก่อน — เจ้าของสั่ง 2026-11-19) */
export const FLOW_KINDS = ["step", "text", "start", "question", "storage", "file", "action", "program", "folder", "page", "note", "todo", "bullet", "icon", "appicon", "auto", "shape", "zone", "person"] as const;
export type FlowKind = (typeof FLOW_KINDS)[number];

export const FLOW_COLORS = ["slate", "violet", "emerald", "blue", "amber", "rose", "cyan"] as const;
export type FlowColor = (typeof FLOW_COLORS)[number];

/** สีของกล่อง (hex — ใช้ทั้งบนจอและตอนบันทึกเป็นรูป ให้หน้าตาเหมือนกัน) */
export const FLOW_PALETTE: Record<FlowColor, { stroke: string; fill: string; text: string; sub: string; th: string; en: string }> = {
  slate:   { stroke: "#64748b", fill: "#ffffff", text: "#1e293b", sub: "#64748b", th: "เทา",   en: "Gray" },
  violet:  { stroke: "#7c3aed", fill: "#f5f3ff", text: "#4c1d95", sub: "#6d28d9", th: "ม่วง",  en: "Violet" },
  emerald: { stroke: "#059669", fill: "#ecfdf5", text: "#064e3b", sub: "#047857", th: "เขียว", en: "Green" },
  blue:    { stroke: "#2563eb", fill: "#eff6ff", text: "#1e3a8a", sub: "#1d4ed8", th: "ฟ้า",   en: "Blue" },
  amber:   { stroke: "#d97706", fill: "#fffbeb", text: "#78350f", sub: "#b45309", th: "เหลือง", en: "Amber" },
  rose:    { stroke: "#e11d48", fill: "#fff1f2", text: "#881337", sub: "#be123c", th: "แดง",   en: "Red" },
  cyan:    { stroke: "#0891b2", fill: "#ecfeff", text: "#164e63", sub: "#0e7490", th: "ฟ้าอมเขียว", en: "Cyan" },
};

/** ค่าเริ่มต้นของกล่องแต่ละชนิด (ขนาด/สี/ข้อความ/ไอคอนปุ่ม) */
export const FLOW_KIND_META: Record<FlowKind, { w: number; h: number; color: FlowColor; th: string; en: string; hintTh: string; hintEn: string; icon: string }> = {
  start:    { w: 160, h: 56,  color: "slate",   th: "เริ่ม / จบ",   en: "Start / end", hintTh: "จุดเริ่มหรือจุดจบของขั้นตอน", hintEn: "Where the flow starts or ends", icon: "i:player-play" },
  step:     { w: 170, h: 64,  color: "slate",   th: "กล่อง",        en: "Box",         hintTh: "กล่องข้อความ / ขั้นตอน 1 อย่าง", hintEn: "A box — one step or idea", icon: "i:square" },
  text:     { w: 180, h: 40,  color: "slate",   th: "ข้อความ",      en: "Text",        hintTh: "ตัวหนังสืออิสระ ไม่มีกรอบ — ดับเบิลคลิกพิมพ์", hintEn: "Free text without a box — double-click to type", icon: "i:typography" },
  question: { w: 190, h: 104, color: "amber",   th: "คำถาม ใช่/ไม่ใช่", en: "Yes/no question", hintTh: "แยกทาง — ลากเส้นออก 2 เส้น ระบบใส่ ใช่ / ไม่ใช่ ให้", hintEn: "Branch — draw 2 lines out, labelled yes / no", icon: "i:help-circle" },
  storage:  { w: 180, h: 96,  color: "violet",  th: "ที่เก็บ",      en: "Storage",     hintTh: "ที่เก็บไฟล์/ข้อมูล เช่น R2 · Supabase · Drive", hintEn: "Where files/data live, e.g. R2 · Supabase · Drive", icon: "i:database" },
  file:     { w: 200, h: 120, color: "slate",   th: "ไฟล์",         en: "File",        hintTh: "ประเภทไฟล์ เช่น JPG · CR2 · PSD · AI · PDF (เลือกได้หลายชนิด)", hintEn: "File types, e.g. JPG · CR2 · PSD · AI · PDF (pick several)", icon: "i:files" },
  action:   { w: 180, h: 60,  color: "slate",   th: "งาน",          en: "Action",      hintTh: "สิ่งที่ต้องทำในขั้นนี้ เช่น แต่งรูป · ถ่ายรูป · ตรวจงาน (ตั้งรายการเองได้)", hintEn: "What happens at this step, e.g. retouch · photo shoot · review (editable list)", icon: "i:tool" },
  program:  { w: 220, h: 60,  color: "blue",    th: "โปรแกรม",     en: "Program",     hintTh: "โปรแกรมที่ช่วยในขั้นนี้ เลือกจากโปรแกรมของเรา หรือพิมพ์ชื่อเอง", hintEn: "The program that helps here — pick one of ours or type a name", icon: "i:device-desktop" },
  folder:   { w: 220, h: 64,  color: "cyan",    th: "โฟลเดอร์",     en: "Folder",      hintTh: "ทางลัด ดับเบิลคลิก = คัดลอกที่อยู่ + เปิดโฟลเดอร์ในเครื่อง", hintEn: "Shortcut — double-click opens a local folder", icon: "i:folder" },
  page:     { w: 220, h: 80,  color: "emerald", th: "หน้าใน ERP",   en: "ERP page",    hintTh: "บอกว่าดูไฟล์ได้ที่หน้าไหนในระบบ — เลือกจากเมนูจริง · กด เปิด ↗ บนกล่อง = ไปหน้านั้น", hintEn: "Shows which ERP page has these files — picked from the real menu · click Open ↗ to go there", icon: "i:apps" },
  todo:     { w: 260, h: 150, color: "amber",   th: "รายการงาน",    en: "To-do list",  hintTh: "สิ่งที่ต้องทำหลายข้อ ติ๊กเมื่อเสร็จ — ครบทุกข้อกล่องเป็นสีเขียว", hintEn: "Several tasks with check boxes — turns green when all are done", icon: "i:list-check" },
  bullet:   { w: 260, h: 140, color: "slate",   th: "บุลเล็ต",      en: "Bullet list", hintTh: "รายการหัวข้อ (ไม่มีช่องติ๊ก) — Tab = ข้อย่อย · เลือกแบบเลข 1 2 3 ได้", hintEn: "A list of points (no check boxes) — Tab for sub-points · numbered option", icon: "i:list" },
  icon:     { w: 96,  h: 96,  color: "violet",  th: "ไอคอน",        en: "Icon",        hintTh: "ไอคอนเส้นชุดกลาง เช่น แจ้งเตือน · ไมค์ · รถส่งของ — เปลี่ยนสี/ขนาด/ชื่อใต้ไอคอนได้", hintEn: "A line icon, e.g. bell · mic · truck — change colour, size and caption", icon: "i:star" },
  appicon:  { w: 96,  h: 104, color: "slate",   th: "ไอคอนแอป",     en: "App icon",    hintTh: "โลโก้แอป/เว็บ เช่น Shopee · LINE — เลือกจากไอคอนในระบบ ดึงโลโก้จากชื่อเว็บ วางลิงก์รูป หรืออัปโหลด", hintEn: "An app/website logo — from system icons, a website name, an image link or an upload", icon: "i:apps" },
  auto:     { w: 290, h: 160, color: "violet",  th: "อัตโนมัติ",     en: "Automation",  hintTh: "กฎ เมื่อ… ถ้า… ให้… (จดแผน + สถานะ — ระบบยังไม่ทำงานเอง)", hintEn: "When… if… then… rule (a plan with status — the system doesn't run it yet)", icon: "i:bolt" },
  shape:    { w: 180, h: 72,  color: "slate",   th: "รูปทรง",       en: "Shape",       hintTh: "รูปทรง flowchart มาตรฐาน (เอกสาร · ข้อมูลเข้า/ออก · รอ · ...)", hintEn: "Standard flowchart shapes (document · input/output · delay · ...)", icon: "i:category" },
  note:     { w: 220, h: 110, color: "amber",   th: "โน้ต",         en: "Note",        hintTh: "จดอธิบายเพิ่ม", hintEn: "Extra notes", icon: "i:notes" },
  person:   { w: 80,  h: 112, color: "slate",   th: "คน",           en: "Person",      hintTh: "ตัวละครพนักงาน — ลากเส้นไปกล่องที่เขาดูแล (หลัก / สำรอง) · หน้าแม่ต้องเปิดใช้ (prop people)", hintEn: "An employee character — draw lines to the boxes they handle (main / backup) · the host page must enable it (people prop)", icon: "i:user" },
  zone:     { w: 480, h: 320, color: "blue",    th: "กรอบโซน",      en: "Zone",        hintTh: "กรอบใหญ่ครอบหลายกล่อง เช่น ในออฟฟิศ / บนคลาวด์ — ลากหัวกรอบ = ย้ายทั้งกลุ่ม", hintEn: "Big frame around boxes, e.g. Office / Cloud — drag its title to move everything inside", icon: "i:circle-dashed" },
};

/** exts = นามสกุลไฟล์ของกล่อง "ไฟล์" (เช่น ["cr2","jpg"]) — ไอคอน/สีจาก lib/file-types */
/** place = ที่เก็บของกล่อง "ที่เก็บ" (drive · r2 · supabase · nas ...) — ไอคอน/ชื่อจาก lib/storage-places · ไม่มี = ทรงกระบอกเดิม */
/** href/app/appName/icon = กล่อง "หน้าใน ERP": ลิงก์หน้าในระบบ (ขึ้นต้น "/") · รหัสแอป · ชื่อแอปตอนเลือก · ไอคอนเมนู — เลือกจากเมนูจริง (lib/menu-pages) */
/** rule = กล่อง "ที่เก็บ" ผูกกับกฎที่เก็บจริง (erp_storage_rules.rule_key · หน้า /master/storage-rules) → กระดานเตือนเมื่อแผนไม่ตรงกฎ */
/** rich = ข้อความจัดรูปแบบ (HTML ชุดเล็ก ผ่าน sanitizeRich เสมอ · label = ข้อความล้วนคู่กัน) · align = จัดชิดทั้งกล่อง · fill/stroke = สีพื้น/เส้นขอบกำหนดเอง #rrggbb (ทับสีชุด) — lib/flowchart-rich */
/** ข้อในกล่อง "รายการงาน" · by/at = ใครติ๊กเสร็จ เมื่อไหร่ (ISO) — เอาติ๊กออก = ลบ by/at */
/** rich = ข้อความจัดรูปแบบของข้อ (ตัวหนา/สี/ลิงก์ · ผ่าน sanitizeRich) — text = ข้อความล้วนคู่กันเสมอ */
/** tag = ป้ายความด่วนของข้อ (key ในรายการป้ายของกระดาน FlowScene.todoTags · ไม่มี = ไม่ติดป้าย) */
/** lv = ระดับข้อย่อย (ไม่มี = ข้อหลัก · 1-2 = ย่อหน้าเข้า) · desc = ข้อคำอธิบาย (ไม่มีช่องติ๊ก ตัวเอียงสีอ่อน ไม่นับในความคืบหน้า) · fold = พับข้อย่อยของข้อนี้ไว้ (เจ้าของสั่ง 2026-12-04) */
export type FlowTodo = { id: string; text: string; rich?: string; tag?: string; done?: boolean; by?: string; at?: string; lv?: 1 | 2; desc?: true; fold?: true };
export const TODO_MAX_LV = 2;
/** ป้ายของข้อในรายการงาน (ตั้งชื่อ/สีเองได้ระดับกระดาน · ลำดับในรายการ = ลำดับความด่วน ใช้ตอนเรียง) */
export type FlowTodoTag = { key: string; label: string; color: FlowColor };
export const DEFAULT_TODO_TAGS: FlowTodoTag[] = [
  { key: "urgent", label: "ด่วน", color: "rose" },
  { key: "normal", label: "ไม่ด่วน", color: "blue" },
  { key: "later", label: "ว่างค่อยทำ", color: "slate" },
];
const TAG_KEY_RE = /^[a-z0-9_-]{1,24}$/;
/** รายการป้ายจากข้อมูลดิบ → ค่าที่ปลอดภัย (≤ 12 ป้าย · ชื่อ ≤ 20 ตัว · key ซ้ำทิ้ง) · ว่าง/ผิดรูป = null (ใช้ค่าตั้งต้น) */
export function cleanTodoTags(raw: unknown): FlowTodoTag[] | null {
  if (!Array.isArray(raw)) return null;
  const out: FlowTodoTag[] = []; const seen = new Set<string>();
  for (const v of raw) {
    const o = (v ?? {}) as Record<string, unknown>;
    const key = typeof o.key === "string" ? o.key : ""; const label = typeof o.label === "string" ? o.label.trim().slice(0, 20) : "";
    if (!TAG_KEY_RE.test(key) || !label || seen.has(key)) continue;
    out.push({ key, label, color: isColor(o.color) ? o.color : "slate" }); seen.add(key);
    if (out.length >= 12) break;
  }
  return out.length ? out : null;
}
/** เรียงข้อ: ป้ายตามลำดับความด่วน → ไม่ติดป้าย → ข้อที่เสร็จแล้วล่างสุด (ลำดับเดิมคงไว้ในกลุ่มเดียวกัน) */
export function sortTodosByTag(items: FlowTodo[], tags: FlowTodoTag[]): FlowTodo[] {
  const rank = (i: FlowTodo) => (i.done ? 1000 : 0) + (i.tag ? (tags.findIndex((t) => t.key === i.tag) + 1 || tags.length + 1) : tags.length + 1);
  return items.map((it, idx) => ({ it, idx })).sort((a, b) => rank(a.it) - rank(b.it) || a.idx - b.idx).map((x) => x.it);
}
/** items = ข้อของกล่อง "รายการงาน" */
/** shape = รูปทรงของกล่องชนิด "shape" (lib/flowchart-shapes) · font = ฟอนต์ทั้งกล่อง (ชื่อ Google Font) */
/** style = สไตล์ของกล่อง (lib/flowchart-styles · ไม่มี = ตามกระดาน) */
/** line/opacity = กรอบโซน: แบบเส้น (ประ · ทึบ · ไม่มี) + ความเข้มพื้น 10-100 */
/** peek = การ์ด "หน้าใน ERP" แบบมีภาพ: on = โชว์ภาพในการ์ด · img = r2 key ภาพหน้าจอที่ถ่ายไว้ · at = เวลาถ่าย */
export type FlowPagePeek = { on?: boolean; img?: string; at?: string };
/** status = สถานะงานของกล่อง (เจ้าของสั่ง 2026-11-24): doing = กำลังทำ (กรอบประวิ่ง) · done = เสร็จ (กรอบเขียว) · ไม่มี = ยังไม่เริ่ม */
export type FlowWorkStatus = "doing" | "done";
export const isWorkStatus = (v: unknown): v is FlowWorkStatus => v === "doing" || v === "done";
/** num = บุลเล็ตแบบเลขลำดับ · face = หน้าตากล่อง "ไอคอน" (plain เปล่า · circle วงกลม · tile กรอบแอป) · img = รูปโลโก้ของ "ไอคอนแอป" (/api/r2-image?key=board-icons/...) */
export type IconFace = "plain" | "circle" | "tile";
export const isIconFace = (v: unknown): v is IconFace => v === "plain" || v === "circle" || v === "tile";
/** รูปโลโก้ของไอคอนแอป — ต้องเป็นรูปในคลังของเราเท่านั้น (เก็บผ่าน /api/board-icon หรืออัปโหลด) */
export const isBoardIconImg = (v: unknown): v is string => typeof v === "string" && v.length <= 300 && /^\/api\/r2-image\?key=[A-Za-z0-9%._\-/]+$/.test(v);
/** ค่าไอคอนชุดกลาง ("i:key" หรือ "i:key#rrggbb") / ไอคอนขยับ ("a:key~ท่า#rrggbb" — lib/icon-anim) / ไอคอนที่อัปโหลด ("c:...") */
export const isIconValue = (v: unknown): v is string => typeof v === "string" && v.length <= 120 && /^[ica]:[\w\-.:/#%~]+$/.test(v);
/** play = กล่องไอคอนที่เป็นไอคอนขยับ (a:) — "loop" ขยับตลอด · ไม่มี = ชี้แล้วขยับ */
/** uid/eid = กล่อง "คน": user_profiles.id / employees.id (อย่างน้อย 1 ตัว · label = ชื่อที่โชว์) — ไม่เก็บข้อมูลพนักงานอื่นในกระดาน */
/** fileKind = กล่อง "ไฟล์" แบบประเภทงาน (key ใน lib/file-kinds) · kindLabel = ชื่อประเภทตอนวาง (label ยังเท่ากัน = ชื่อตามชุดกลาง) · icon/exts = สำเนาตอนวาง */
/** ประเภทย่อย 1 แถวในกล่อง "ไฟล์" (สำเนาตอนติ๊ก · ชื่อล่าสุดดูจาก lib/file-kinds) — key ใช้เป็นจุดต่อเส้นรายแถวแบบเดียวกับข้อในรายการงาน */
export type FlowFileSub = { key: string; name: string; exts?: string[]; place?: string };
export type FlowNodeData = { /** กล่อง "โปรแกรม": id ใน erp_programs / key ชื่อที่จำไว้ / "typed" (lib/flow-programs) */ prog?: string; /** ตารางในกล่อง "โน้ต" (lib/flow-note-table) */ table?: NoteTable; /** กล่อง "งาน": key ในชุดกลาง lib/action-kinds (ชื่อ/ไอคอนตอนวางอยู่ที่ kindLabel/icon) */ act?: string; fileKind?: string; kindLabel?: string; /** ประเภทย่อยที่ติ๊กไว้ในกล่อง */ subs?: FlowFileSub[]; /** พับรายการประเภทย่อย */ subsFold?: true; /** กล่องประเภทงาน: โชว์แถวนามสกุล (ไม่มี = ซ่อน) */ showExts?: true; uid?: string; eid?: string; play?: "loop"; num?: boolean; face?: IconFace; img?: string; status?: FlowWorkStatus; peek?: FlowPagePeek; line?: "dash" | "solid" | "none"; opacity?: number; style?: FlowStyleKey; shape?: string; font?: string; items?: FlowTodo[]; auto?: FlowAuto; label: string; color?: FlowColor; path?: string; exts?: string[]; place?: string; href?: string; app?: string; appName?: string; icon?: string; rule?: string; rich?: string; align?: FlowAlign; fill?: string; stroke?: string; detail?: string; tr?: FlowLabelTr };
/** กล่องนี้ชี้ไปโปรแกรมในระบบ (id เป็น uuid) ไม่ใช่ชื่อที่พิมพ์เอง */
export const isSysProgram = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
/** ช่องของกล่อง "โปรแกรม" */
const cleanProgramData = (d: Partial<Record<keyof FlowNodeData, unknown>>): Partial<FlowNodeData> =>
  typeof d.prog === "string" && /^[a-z0-9_-]{1,40}$/.test(d.prog)
    ? { prog: d.prog, ...(typeof d.kindLabel === "string" && d.kindLabel ? { kindLabel: d.kindLabel.slice(0, 120) } : {}), ...(isIconValue(d.icon) ? { icon: d.icon } : {}) } : {};
/** ช่องของกล่อง "งาน" */
const cleanActionData = (d: Partial<Record<keyof FlowNodeData, unknown>>): Partial<FlowNodeData> =>
  typeof d.act === "string" && /^[a-z0-9_-]{1,40}$/.test(d.act)
    ? { act: d.act, ...(typeof d.kindLabel === "string" && d.kindLabel ? { kindLabel: d.kindLabel.slice(0, 60) } : {}), ...(isIconValue(d.icon) ? { icon: d.icon } : {}) } : {};
/** tr = คำแปลชื่อกล่องที่ระบบตั้งให้ (เช่น ผังเริ่มต้น) — เก็บชื่อไทยใน label เสมอ · คนเปิดภาษาอังกฤษเห็น en ตราบที่ label ยังเป็นคำเดิม (th) · แก้ชื่อแล้ว = เห็นที่พิมพ์ (2026-12-20) */
export const FILE_SUBS_MAX = 20;
const fileSubsData = (d: { subs?: unknown; subsFold?: unknown }): Pick<FlowNodeData, "subs" | "subsFold"> => {
  const out: FlowFileSub[] = [];
  for (const x of Array.isArray(d.subs) ? d.subs : []) {
    const o = (x ?? {}) as Record<string, unknown>;
    if (typeof o.key !== "string" || !/^[a-z0-9_-]{1,40}$/.test(o.key) || typeof o.name !== "string" || !o.name.trim() || out.length >= FILE_SUBS_MAX || out.some((s) => s.key === o.key)) continue;
    const exts = cleanExtList(o.exts);
    out.push({ key: o.key, name: o.name.trim().slice(0, 60), ...(exts.length ? { exts } : {}), ...(isPlaceKey(o.place) ? { place: o.place } : {}) });
  }
  return out.length ? { subs: out, ...(d.subsFold === true ? { subsFold: true as const } : {}) } : {};
};
/** ช่องของกล่องไฟล์แบบประเภทงาน (ไม่ใช่/ไม่ถูกต้อง = {}) */
const cleanFileKindData = (d: Partial<Record<keyof FlowNodeData, unknown>>): Partial<FlowNodeData> =>
  typeof d.fileKind === "string" && /^[a-z0-9_-]{1,40}$/.test(d.fileKind)
    ? { fileKind: d.fileKind, ...(typeof d.kindLabel === "string" && d.kindLabel ? { kindLabel: d.kindLabel.slice(0, 60) } : {}), ...(isIconValue(d.icon) ? { icon: d.icon } : {}), ...(d.showExts === true ? { showExts: true as const } : {}), ...fileSubsData(d) } : {};
export type FlowLabelTr = { th: string; en: string };
/** ชื่อกล่องที่จะแสดง (ภาษาตามคนดู) — t = useT() / tr() */
export const shownFlowLabel = (d: Pick<FlowNodeData, "label" | "tr">, t: (th: string, en: string) => string): string => (d.tr && d.tr.th === d.label && d.tr.en ? t(d.label, d.tr.en) : d.label);
export type FlowSceneNode = { id: string; type: FlowKind; position: { x: number; y: number }; width: number; height: number; data: FlowNodeData };
/** shape = แบบลูกศร: ไม่มี = หักมุม (แบบเดิม) · "straight" = ตรง · "curve" = โค้ง — เก็บเฉพาะตอนไม่ใช่หักมุม (กระดานเดิมไม่เปลี่ยน) */
/** color = สีเส้นที่ตั้งเอง #rrggbb (ไม่มี = ตามสไตล์กระดาน · เจ้าของสั่ง 2026-11-22) */
/** anim = เส้นวิ่ง: on บังคับวิ่ง · off ไม่วิ่ง · ไม่มี = อัตโนมัติ (วิ่งเมื่อปลายทาง "กำลังทำ")
 *  bend = จุดดัดเส้น เก็บเป็นระยะห่างจากกึ่งกลางระหว่างปลายเส้น 2 ข้าง (ย้ายกล่องแล้วทางดัดตามไปด้วย) · ไม่มี = ทางเดิม (2026-11-24) */
export type FlowEdgeAnim = "on" | "off";
export type FlowEdgeBend = { x: number; y: number };
/** detail = "ทำงานยังไง" (การ์ดรายละเอียดเมื่อกดเส้น · 2026-12-20) · state = เส้นนี้มีจริงหรือยัง (planned = วาดเส้นประ) */
export type FlowEdgeState = "have" | "planned";
export const isEdgeState = (v: unknown): v is FlowEdgeState => v === "have" || v === "planned";
export const FLOW_DETAIL_MAX = 1500;
export const cleanDetail = (v: unknown): string => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").trim().slice(0, FLOW_DETAIL_MAX) : "");
export type FlowSceneEdge = { id: string; source: string; target: string; sourceHandle: string | null; targetHandle: string | null; label: string; shape?: Exclude<FlowEdgeShape, "step">; color?: string; anim?: FlowEdgeAnim; bend?: FlowEdgeBend; detail?: string; state?: FlowEdgeState; role?: FlowPersonRole };
/** เส้นจากกล่อง "คน" ไปกล่องงาน = คนนี้ดูแล (หลัก / สำรอง) — แบบเดียวกับแคนวาส Workflow lay.links */
export type FlowPersonRole = "main" | "backup";
export const isPersonRole = (v: unknown): v is FlowPersonRole => v === "main" || v === "backup";
export const PERSON_ROLE_META: Record<FlowPersonRole, { th: string; en: string; short: string; color: string }> = {
  main: { th: "รับผิดชอบหลัก", en: "Main", short: "หลัก", color: "#f97316" },
  backup: { th: "สำรอง", en: "Backup", short: "สำรอง", color: "#fb923c" },
};
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isPersonId = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);
/** กล่องที่ควรมีคนดูแล (ป้าย "ยังไม่มีคนดูแล") — ไม่นับกรอบโซน/ข้อความ/โน้ต */
export const OWNED_KINDS: readonly string[] = ["page", "step", "todo", "action"];

/** แบบลูกศร (หักมุม = แบบเดิม) · svg = ไอคอนเล็ก 16×16 บนปุ่ม */
export const FLOW_EDGE_SHAPES = ["step", "straight", "curve"] as const;
export type FlowEdgeShape = (typeof FLOW_EDGE_SHAPES)[number];
export const FLOW_EDGE_SHAPE_META: Record<FlowEdgeShape, { th: string; en: string; svg: string; head: string }> = {
  step:     { th: "หักมุม", en: "Elbow",    svg: "M2 13 H8 V3 H14",      head: "M11.5 0.8 L14 3 L11.5 5.2" },
  straight: { th: "ตรง",    en: "Straight", svg: "M2 13 L14 3",          head: "M10.6 3.6 L14 3 L12.8 6.3" },
  curve:    { th: "โค้ง",    en: "Curved",   svg: "M2 13 C9 13 7 3 14 3", head: "M11.5 0.8 L14 3 L11.5 5.2" },
};
export const isEdgeShape = (v: unknown): v is FlowEdgeShape => typeof v === "string" && (FLOW_EDGE_SHAPES as readonly string[]).includes(v);
/** แบบลูกศรของเส้น (ไม่ได้ตั้ง = หักมุม) */
export const edgeShapeOf = (e: { shape?: unknown } | null | undefined): FlowEdgeShape => (isEdgeShape(e?.shape) ? e!.shape as FlowEdgeShape : "step");
/**
 * pins = ตำแหน่งที่ย้ายของ "กล่องของระบบ" (ชั้นล็อก — หน้าแม่ส่ง locked มา เช่น แผนผังการทำงาน) · key = id กล่อง (ขึ้นต้น "sys:")
 * ไม่มี = ทุกกล่องของระบบอยู่ที่เดิม · เก็บเฉพาะตอนมีค่า (กระดานเดิมลายเซ็นไม่เปลี่ยน)
 */
export type FlowPins = Record<string, { x: number; y: number }>;
/** style = สไตล์ทั้งกระดาน (ไม่มี = ปกติ · เก็บเฉพาะตอนตั้ง) */
/** theme = ชุดสีของกระดาน (lib/flowchart-themes · ไม่มี = มาตรฐาน) */
export type FlowScene = { kind: "flowchart"; v: 1; nodes: FlowSceneNode[]; edges: FlowSceneEdge[]; pins?: FlowPins; style?: FlowStyleKey; theme?: string; todoTags?: FlowTodoTag[] };

/** กล่อง/เส้นของ "ชั้นล็อก" (ระบบสร้าง ไม่ได้เก็บในกระดาน) ขึ้นต้นด้วยคำนี้ — เส้นที่วาดเองต่อเข้ากล่องพวกนี้ได้ */
export const SYS_PREFIX = "sys:";
export const isSysId = (id: unknown): id is string => typeof id === "string" && id.startsWith(SYS_PREFIX) && id.length > SYS_PREFIX.length && id.length <= 80;
export const sysId = (id: string): string => `${SYS_PREFIX}${id}`;
export const unSysId = (id: string): string => (id.startsWith(SYS_PREFIX) ? id.slice(SYS_PREFIX.length) : id);

/** ตำแหน่งที่ย้ายของกล่องระบบ → ค่าที่ปลอดภัย (key ต้องขึ้นต้น sys: · ตัวเลขจริง · ปัดเป็นจำนวนเต็ม) */
export function cleanPins(raw: unknown): FlowPins {
  const out: FlowPins = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const o = (v ?? {}) as Record<string, unknown>;
    if (!isSysId(k) || typeof o.x !== "number" || typeof o.y !== "number" || !Number.isFinite(o.x) || !Number.isFinite(o.y)) continue;
    out[k] = { x: Math.round(o.x), y: Math.round(o.y) };
  }
  return out;
}
const withPins = (s: FlowScene, pins: FlowPins): FlowScene => (Object.keys(pins).length ? { ...s, pins } : s);

/** รหัสกฎที่เก็บ (erp_storage_rules.rule_key) — ตัวเล็ก/ตัวเลข/ขีดล่าง */
export const isRuleKey = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9_]{1,40}$/.test(v);

export const EMPTY_FLOW_SCENE: FlowScene = { kind: "flowchart", v: 1, nodes: [], edges: [] };

/** จุดต่อเส้น 4 ด้านของกล่อง (id ของ handle) */
export const FLOW_HANDLES = ["t", "r", "b", "l"] as const;
export type FlowHandle = (typeof FLOW_HANDLES)[number];

export const GRID = 20;
export const snap = (v: number): number => Math.round(v / GRID) * GRID;

/** ด้านของกล่อง (= id จุดต่อเส้น t/r/b/l) */
export type FlowSide = "t" | "r" | "b" | "l";
export const OPPOSITE_SIDE: Record<FlowSide, FlowSide> = { t: "b", b: "t", l: "r", r: "l" };
export const isFlowSide = (v: unknown): v is FlowSide => v === "t" || v === "r" || v === "b" || v === "l";
type Rect = { x: number; y: number; w: number; h: number };
/** "ขั้นตอนต่อไป" (กดจุดข้างกล่อง · เจ้าของสั่ง 2026-11-19): มุมซ้ายบนของกล่องใหม่ — ห่างจากกล่องต้นทางตามด้านที่กด
 *  ทับกล่องอื่น = เลื่อนตั้งฉากไปเรื่อย ๆ (ขวา/ซ้าย → เลื่อนลง · บน/ล่าง → เลื่อนขวา) */
export function nextNodePos(src: Rect, side: FlowSide, size: { w: number; h: number }, others: Rect[], gap = 80): { x: number; y: number } {
  let x: number, y: number;
  if (side === "r") { x = src.x + src.w + gap; y = src.y + src.h / 2 - size.h / 2; }
  else if (side === "l") { x = src.x - gap - size.w; y = src.y + src.h / 2 - size.h / 2; }
  else if (side === "b") { x = src.x + src.w / 2 - size.w / 2; y = src.y + src.h + gap * 0.75; }
  else { x = src.x + src.w / 2 - size.w / 2; y = src.y - gap * 0.75 - size.h; }
  const M = 12;
  const hit = (px: number, py: number) => others.some((o) => px < o.x + o.w + M && px + size.w + M > o.x && py < o.y + o.h + M && py + size.h + M > o.y);
  for (let i = 0; i < 40 && hit(x, y); i++) { if (side === "r" || side === "l") y += size.h + 30; else x += size.w + 40; }
  return { x: snap(x), y: snap(y) };
}

/** ที่ว่างใกล้จุดกลางที่สุดสำหรับกล่องใหม่ (ไม่ทับกล่องอื่น) — คืนจุดกลาง · หาไม่ได้ = จุดเดิม */
export function freeSpotNear(center: { x: number; y: number }, size: { w: number; h: number }, others: Rect[]): { x: number; y: number } {
  const M = 16, dx = Math.max(GRID, snap(size.w / 2)), dy = Math.max(GRID, snap(size.h / 2));
  const spots: { x: number; y: number; d: number }[] = [];
  for (let i = -12; i <= 12; i++) for (let j = -12; j <= 12; j++) spots.push({ x: center.x + i * dx, y: center.y + j * dy, d: Math.hypot(i * dx, j * dy) });
  spots.sort((a, b) => a.d - b.d);
  const free = spots.find((s) => !others.some((o) => s.x - size.w / 2 < o.x + o.w + M && s.x + size.w / 2 + M > o.x && s.y - size.h / 2 < o.y + o.h + M && s.y + size.h / 2 + M > o.y));
  return free ? { x: free.x, y: free.y } : { ...center };
}

const isKind = (v: unknown): v is FlowKind => typeof v === "string" && (FLOW_KINDS as readonly string[]).includes(v);
const isColor = (v: unknown): v is FlowColor => typeof v === "string" && (FLOW_COLORS as readonly string[]).includes(v);
const num = (v: unknown, d: number): number => (typeof v === "number" && Number.isFinite(v) ? v : d);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const handleOrNull = (v: unknown): string | null => (typeof v === "string" && ((FLOW_HANDLES as readonly string[]).includes(v) || isItemHandle(v)) ? v : null);
/** จุดต่อเส้นของข้อในรายการงาน (ริมขวาของข้อ · เจ้าของสั่ง 2026-11-22 "ลากเส้นจากรายการได้") = "i:<id ข้อ>" — ผูกกับข้อ ไม่ใช่ลำดับ */
//   ด้านซ้ายของข้อ = "il:<id ข้อ>" (เจ้าของสั่ง 2026-11-23 "เชื่อมจากด้านซ้ายได้ด้วย")
export const itemHandleId = (itemId: string, side: "r" | "l" = "r"): string => (side === "l" ? `il:${itemId}` : `i:${itemId}`);
export const isItemHandle = (v: unknown): v is string => typeof v === "string" && /^il?:[A-Za-z0-9_-]{1,40}$/.test(v);
export const itemOfHandle = (v: unknown): string | null => (isItemHandle(v) ? v.slice(v.indexOf(":") + 1) : null);
const itemSideOf = (v: unknown): "l" | "r" => (typeof v === "string" && v.startsWith("il:") ? "l" : "r");
/** เส้นที่ต่อกับข้อนี้ของกล่องนี้ (ไว้ลบตามตอนลบข้อ / หาปลายเส้น) */
export const edgesOfItem = <E extends { source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null }>(edges: E[], nodeId: string, itemId: string): E[] =>
  edges.filter((e) => (e.source === nodeId && itemOfHandle(e.sourceHandle) === itemId) || (e.target === nodeId && itemOfHandle(e.targetHandle) === itemId));

/** สีที่ใช้จริงของกล่อง (ไม่ได้เลือก = สีตั้งต้นของชนิด) */
export const nodeColor = (kind: FlowKind, data: Partial<FlowNodeData> | undefined): FlowColor =>
  kind === "todo" && todoProgress(data?.items).allDone ? "emerald"   // รายการงานเสร็จครบ = เขียว (ทั้งบนจอและตอนบันทึกเป็นรูป)
  : isColor(data?.color) ? data!.color! : FLOW_KIND_META[kind].color;

/** รับข้อมูลดิบจากฐานข้อมูล → FlowScene ที่ปลอดภัย · ไม่ใช่กระดาน flowchart (เช่น กระดาน Excalidraw) = null */
export function parseFlowScene(raw: unknown): FlowScene | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (r.kind !== "flowchart") return null;
  const nodes: FlowSceneNode[] = [];
  const ids = new Set<string>();
  for (const n of Array.isArray(r.nodes) ? r.nodes : []) {
    const o = (n ?? {}) as Record<string, unknown>;
    const id = str(o.id); if (!id || ids.has(id) || !isKind(o.type)) continue;
    const meta = FLOW_KIND_META[o.type];
    const pos = (o.position ?? {}) as Record<string, unknown>;
    const d = (o.data ?? {}) as Record<string, unknown>;
    const data: FlowNodeData = { label: str(d.label) };
    if (isColor(d.color)) data.color = d.color;
    if (typeof d.path === "string" && d.path) data.path = d.path;
    const exts = cleanExtList(d.exts);
    if (exts.length) data.exts = exts;
    if (isPlaceKey(d.place)) data.place = d.place;
    if (o.type === "page") Object.assign(data, cleanPageData(d));
    if (o.type === "file") Object.assign(data, cleanFileKindData(d));
    if (o.type === "action") Object.assign(data, cleanActionData(d));
    if (o.type === "program") Object.assign(data, cleanProgramData(d));
    if (o.type === "note") { const table = cleanNoteTable(d.table); if (table) data.table = table; }
    if (o.type === "storage" && isRuleKey(d.rule)) data.rule = d.rule;
    if (o.type === "todo" || o.type === "bullet") { const items = cleanTodos(d.items); if (items.length) data.items = items; }
    if (o.type === "bullet" && d.num === true) data.num = true;
    if (o.type === "icon" || o.type === "appicon") {
      if (isIconValue(d.icon)) data.icon = d.icon;
      if (o.type === "icon" && isIconFace(d.face)) data.face = d.face;
      if (d.play === "loop" && isIconValue(d.icon) && d.icon.startsWith("a:")) data.play = "loop";
      if (o.type === "appicon" && isBoardIconImg(d.img)) data.img = d.img;
    }
    if (o.type === "auto") data.auto = cleanAuto(d.auto);
    if (o.type === "person") {
      if (isPersonId(d.uid)) data.uid = d.uid.toLowerCase();
      if (isPersonId(d.eid)) data.eid = d.eid.toLowerCase();
      if (!data.uid && !data.eid) continue;   // คนที่ไม่รู้ว่าใคร = ทิ้ง
    }
    if (o.type === "shape") data.shape = isShapeKey(d.shape) ? d.shape : DEFAULT_SHAPE;
    if (isFontName(d.font)) data.font = d.font;
    if (o.type === "zone") {
      if (d.line === "dash" || d.line === "solid" || d.line === "none") data.line = d.line;
      if (typeof d.opacity === "number" && Number.isFinite(d.opacity)) data.opacity = Math.min(100, Math.max(10, Math.round(d.opacity)));
    }
    if (o.type !== "zone" && isWorkStatus(d.status)) data.status = d.status;
    if (isFlowStyle(d.style)) data.style = d.style;   // "normal" เก็บได้ (กล่องที่ตั้งปกติเองบนกระดานสไตล์อื่น)
    const rich = sanitizeRich(d.rich);
    if (rich) data.rich = rich;
    if (isFlowAlign(d.align)) data.align = d.align;
    if (isHexColor(d.fill)) data.fill = d.fill;
    if (isHexColor(d.stroke)) data.stroke = d.stroke;
    if (cleanDetail(d.detail)) data.detail = cleanDetail(d.detail);
    const trv = (d.tr ?? null) as Record<string, unknown> | null;
    if (trv && typeof trv.th === "string" && typeof trv.en === "string" && trv.th && trv.en) data.tr = { th: trv.th.slice(0, 300), en: trv.en.slice(0, 300) };
    const node: FlowSceneNode = { id, type: o.type, position: { x: num(pos.x, 0), y: num(pos.y, 0) }, width: Math.max(40, num(o.width, meta.w)), height: Math.max(30, num(o.height, meta.h)), data };
    nodes.push(o.type === "icon" || o.type === "appicon" ? hugIconNode(node) : node);
    ids.add(id);
  }
  const edges: FlowSceneEdge[] = [];
  const eids = new Set<string>();
  for (const e of Array.isArray(r.edges) ? r.edges : []) {
    const o = (e ?? {}) as Record<string, unknown>;
    const id = str(o.id); const source = str(o.source); const target = str(o.target);
    if (!id || eids.has(id) || !(ids.has(source) || isSysId(source)) || !(ids.has(target) || isSysId(target))) continue;   // ปลายเส้น = กล่องในกระดาน หรือกล่องของระบบ (sys:)
    const shape = edgeShapeOf(o);
    edges.push({ id, source, target, sourceHandle: handleOrNull(o.sourceHandle), targetHandle: handleOrNull(o.targetHandle), label: str(o.label), ...(shape !== "step" ? { shape } : {}), ...(isHexColor(o.color) ? { color: o.color } : {}), ...(o.anim === "on" || o.anim === "off" ? { anim: o.anim } : {}), ...(cleanBend(o.bend) ? { bend: cleanBend(o.bend)! } : {}), ...(cleanDetail(o.detail) ? { detail: cleanDetail(o.detail) } : {}), ...(isEdgeState(o.state) ? { state: o.state } : {}), ...(isPersonRole(o.role) ? { role: o.role } : {}) });
    eids.add(id);
  }
  const out = withPins({ kind: "flowchart", v: 1, nodes, edges }, cleanPins(r.pins));
  const withStyle = isFlowStyle(r.style) && r.style !== "normal" ? { ...out, style: r.style } : out;
  const withTheme = isThemeName(r.theme) && r.theme !== "std" ? { ...withStyle, theme: r.theme } : withStyle;
  const tags = cleanTodoTags(r.todoTags);
  return tags ? { ...withTheme, todoTags: tags } : withTheme;
}
/** จุดดัดเส้น: ตัวเลขจริง ปัดเป็นจำนวนเต็ม · ไกลเกิน 5000 = ตัด · (0,0) = ไม่ดัด */
export function cleanBend(v: unknown): FlowEdgeBend | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.x !== "number" || typeof o.y !== "number" || !Number.isFinite(o.x) || !Number.isFinite(o.y)) return null;
  const c = (n: number) => Math.max(-5000, Math.min(5000, Math.round(n)));
  const x = c(o.x), y = c(o.y);
  return x === 0 && y === 0 ? null : { x, y };
}

/** เส้นนี้ควรวิ่งไหม: ตั้งเองตามนั้น · อัตโนมัติ = ปลายทางกำลังทำ หรือต้นทางกำลังทำและปลายทางยังไม่เสร็จ */
export function edgeRuns(anim: FlowEdgeAnim | undefined, from?: FlowWorkStatus, to?: FlowWorkStatus): boolean {
  if (anim) return anim === "on";
  return to === "doing" || (from === "doing" && to !== "done");
}

/** เส้นที่ดัดแล้ว: ผ่านจุด P = กึ่งกลาง + bend · ตรง = หักที่ P · หักมุม/โค้ง = โค้งนุ่มผ่าน P · → [d, x, y ของจุด P] */
export function bentEdgePath(sx: number, sy: number, tx: number, ty: number, bend: FlowEdgeBend, straight: boolean): [string, number, number] {
  const mx = (sx + tx) / 2, my = (sy + ty) / 2;
  const px = mx + bend.x, py = my + bend.y;
  const r = (n: number) => Math.round(n * 10) / 10;
  if (straight) return [`M${r(sx)},${r(sy)} L${r(px)},${r(py)} L${r(tx)},${r(ty)}`, px, py];
  return [`M${r(sx)},${r(sy)} Q${r(2 * px - mx)},${r(2 * py - my)} ${r(tx)},${r(ty)}`, px, py];   // จุดคุม = 2P − กึ่งกลาง → เส้นผ่าน P พอดีที่ครึ่งทาง
}

/** ชื่อชุดสี (ตรวจค่าจริงที่ lib/flowchart-themes · ไม่รู้จัก = มาตรฐาน) */
const isThemeName = (v: unknown): v is string => typeof v === "string" && /^[a-z]{2,12}$/.test(v);

// ── กล่อง "รายการงาน" (เจ้าของสั่ง 2026-11-20 แบบ A + แถบคืบหน้า · ใครติ๊ก · งานค้างทั้งผัง) ──
export const TODO_MAX = 100;
/** ข้อในกล่องรายการงาน → ค่าที่ปลอดภัย (ข้อความ ≤ 300 ตัว · สูงสุด 100 ข้อ · id ซ้ำตัดทิ้ง) */
export function cleanTodos(raw: unknown): FlowTodo[] {
  const out: FlowTodo[] = [];
  const ids = new Set<string>();
  for (const v of Array.isArray(raw) ? raw : []) {
    const o = (v ?? {}) as Record<string, unknown>;
    const id = str(o.id).slice(0, 40);
    if (!id || ids.has(id)) continue;
    const it: FlowTodo = { id, text: str(o.text).slice(0, 300) };
    const rich = sanitizeRich(o.rich); if (rich && rich.length <= 2000) it.rich = rich;
    if (typeof o.tag === "string" && TAG_KEY_RE.test(o.tag)) it.tag = o.tag;
    if (o.lv === 1 || o.lv === 2) it.lv = o.lv;
    if (o.desc === true) it.desc = true;
    if (o.fold === true) it.fold = true;
    if (o.done === true) {
      it.done = true;
      if (typeof o.by === "string" && o.by.trim()) it.by = o.by.trim().slice(0, 80);
      if (typeof o.at === "string" && !Number.isNaN(Date.parse(o.at))) it.at = o.at;
    }
    out.push(it); ids.add(id);
    if (out.length >= TODO_MAX) break;
  }
  return out;
}
/** เสร็จกี่ข้อจากทั้งหมด (ข้อว่างไม่นับ) · allDone = มีอย่างน้อย 1 ข้อและเสร็จครบ */
export function todoProgress(items: FlowTodo[] | undefined): { done: number; total: number; allDone: boolean } {
  const list = (items ?? []).filter((i) => i.text.trim() && !i.desc);   // ข้อคำอธิบายไม่นับ
  const done = list.filter((i) => i.done).length;
  return { done, total: list.length, allDone: list.length > 0 && done === list.length };
}
/** ติ๊ก / เอาติ๊กออก 1 ข้อ — ติ๊ก = จำชื่อคน + เวลา · เอาออก = ลบทิ้ง */
export function toggleTodo(items: FlowTodo[], id: string, done: boolean, by: string, at = new Date().toISOString()): FlowTodo[] {
  if (items.some((i) => i.lv)) return checkTodoTree(items, id, done, by, at);   // มีข้อย่อย = ติ๊กแบบต้นไม้ (ไม่ย้ายตำแหน่ง)
  const keep = (i: FlowTodo) => ({ id: i.id, text: i.text, ...(i.rich ? { rich: i.rich } : {}), ...(i.tag ? { tag: i.tag } : {}), ...(i.desc ? { desc: true as const } : {}), ...(i.fold ? { fold: true as const } : {}) });
  const cur = items.find((i) => i.id === id); if (!cur) return items;
  const next: FlowTodo = done ? { ...keep(cur), done: true, ...(by ? { by } : {}), at } : keep(cur);
  const rest = items.filter((i) => i.id !== id);
  // เจ้าของสั่ง 2026-11-22: ติ๊กเสร็จ = ย้ายลงล่างสุด · เอาติ๊กออก = กลับไปอยู่ก่อนข้อที่เสร็จแล้ว
  if (done) return [...rest, next];
  const firstDone = rest.findIndex((i) => i.done);
  return firstDone < 0 ? [...rest, next] : [...rest.slice(0, firstDone), next, ...rest.slice(firstDone)];
}
export type OpenTodo = { nodeId: string; box: string; item: FlowTodo; tag?: FlowTodoTag };
/** "งานค้างทั้งผัง": ทุกข้อที่ยังไม่ติ๊ก · เรียงป้ายด่วนก่อน (ตามลำดับป้าย) แล้วตามกล่องบน→ล่าง ซ้าย→ขวา */
export function openTodos(nodes: Pick<FlowSceneNode, "id" | "type" | "position" | "data">[], tags: FlowTodoTag[] = DEFAULT_TODO_TAGS): OpenTodo[] {
  const list = nodes.filter((n) => n.type === "todo")
    .sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x)
    .flatMap((n) => (n.data.items ?? []).filter((i) => !i.done && !i.desc && i.text.trim())
      .map((item) => ({ nodeId: n.id, box: splitFlowLabel(n.data.label).title, item, tag: tags.find((t) => t.key === item.tag) })));
  const rank = (x: OpenTodo) => (x.tag ? tags.indexOf(x.tag) : tags.length);
  return list.map((x, i) => ({ x, i })).sort((a, b) => rank(a.x) - rank(b.x) || a.i - b.i).map((v) => v.x);
}

/** ชื่อฟอนต์ที่เก็บได้ (Google Font: ตัวอักษร/ตัวเลข/เว้นวรรค) — กันค่าแปลกเข้า CSS */
export const isFontName = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9 ]{2,40}$/.test(v);

/** กล่องที่เปลี่ยนรูปทรงได้ (ข้อ 1): กล่อง · เริ่ม/จบ · คำถาม · รูปทรง */
export const RESHAPE_KINDS: FlowKind[] = ["step", "start", "question", "shape"];
/** เปลี่ยนรูปทรง: target = "step" | "start" | "question" | key รูปทรง → ชนิด + ข้อมูลใหม่ (ข้อความ สี เส้นที่ต่อ ขนาด เหมือนเดิม) · เปลี่ยนไม่ได้ = null */
export function reshapeNode(kind: FlowKind, data: FlowNodeData, target: string): { type: FlowKind; data: FlowNodeData } | null {
  if (!RESHAPE_KINDS.includes(kind)) return null;
  const d: FlowNodeData = { ...data };
  if (target === "step" || target === "start" || target === "question") { delete d.shape; return { type: target, data: d }; }
  if (!isShapeKey(target)) return null;
  return { type: "shape", data: { ...d, shape: target } };
}

/** ช่องของกล่อง "หน้าใน ERP" ที่ผ่านการตรวจ (ลิงก์ต้องเป็นหน้าในระบบเท่านั้น — กันลิงก์แปลก/javascript:) */
function cleanPageData(d: Record<string, unknown>): Pick<FlowNodeData, "href" | "app" | "appName" | "icon" | "peek"> {
  const out: Pick<FlowNodeData, "href" | "app" | "appName" | "icon" | "peek"> = {};
  const pk = (d.peek ?? null) as Record<string, unknown> | null;
  if (pk && typeof pk === "object") {
    const peek: FlowPagePeek = {};
    if (pk.on === true) peek.on = true;
    if (typeof pk.img === "string" && /^[\w\-./]{3,200}$/.test(pk.img)) peek.img = pk.img;
    if (typeof pk.at === "string" && !Number.isNaN(Date.parse(pk.at))) peek.at = pk.at;
    if (Object.keys(peek).length) out.peek = peek;
  }
  if (isErpPageHref(d.href)) out.href = d.href;
  if (isAppKey(d.app)) out.app = d.app;
  if (typeof d.appName === "string" && d.appName.trim()) out.appName = d.appName.trim().slice(0, 80);
  if (typeof d.icon === "string" && d.icon.trim() && d.icon.length <= 120) out.icon = d.icon.trim();
  return out;
}

/** โหนด/เส้นของ React Flow (มีค่าระหว่างใช้งาน เช่น selected/dragging/measured) → FlowScene สำหรับบันทึก */
type NodeLike = { id: string; type?: string; position: { x: number; y: number }; width?: number | null; height?: number | null; measured?: { width?: number; height?: number }; data?: unknown };
/** แบบลูกศรของเส้นบนกระดานเก็บใน data.shape (React Flow) */
type EdgeLike = { id: string; source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null; label?: unknown; data?: unknown };
export function toFlowScene(nodes: NodeLike[], edges: EdgeLike[], pins?: FlowPins, style?: FlowStyleKey, theme?: string, todoTags?: FlowTodoTag[] | null): FlowScene {
  return parseFlowScene({
    kind: "flowchart", pins, style, theme, todoTags: todoTags ?? undefined,
    nodes: nodes.map((n) => ({
      id: n.id, type: n.type, position: { x: Math.round(n.position.x), y: Math.round(n.position.y) },
      width: Math.round(n.width ?? n.measured?.width ?? 0) || undefined,
      height: Math.round(n.height ?? n.measured?.height ?? 0) || undefined,
      data: n.data,
    })),
    edges: edges.map((e) => ({ id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle ?? null, targetHandle: e.targetHandle ?? null, label: typeof e.label === "string" ? e.label : "", shape: (e.data as { shape?: unknown } | undefined)?.shape, color: (e.data as { color?: unknown } | undefined)?.color, anim: (e.data as { anim?: unknown } | undefined)?.anim, bend: (e.data as { bend?: unknown } | undefined)?.bend, detail: (e.data as { detail?: unknown } | undefined)?.detail, state: (e.data as { state?: unknown } | undefined)?.state, role: (e.data as { role?: unknown } | undefined)?.role })),
  }) ?? EMPTY_FLOW_SCENE;
}

/** ลายเซ็นของกระดาน — เทียบว่า "เนื้อหาเปลี่ยนจริง" ไหม (ไม่นับการเลือก/ซูม) */
export const flowSceneSig = (s: FlowScene): string => JSON.stringify(s);

/** ป้ายเส้นอัตโนมัติ: ลากเส้นออกจากกล่องคำถาม เส้นแรก = ใช่ · เส้นที่สอง = ไม่ใช่ · กล่องอื่นไม่ใส่ */
export function autoEdgeLabel(sourceKind: FlowKind | undefined, existingLabels: string[], t: (th: string, en: string) => string): string {
  if (sourceKind !== "question") return "";
  const yes = t("ใช่", "Yes"), no = t("ไม่ใช่", "No");
  if (!existingLabels.includes(yes)) return yes;
  if (!existingLabels.includes(no)) return no;
  return "";
}

export const newFlowId = (prefix: "n" | "e"): string => `${prefix}-${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-3)}`;

/** ขนาดกล่อง "ที่เก็บ" แบบมีไอคอน (ไอคอน + ชื่อ ไม่มีกรอบ) */
export const STORAGE_ICON_SIZE = { w: 180, h: 120 } as const;

/** ขนาดขั้นต่ำของกล่อง "ที่เก็บ" ตามว่ามีไอคอนไหม + มีไอคอนไฟล์กี่ตัว (แถวละ 6) */
export function storageNodeSize(hasPlace: boolean, extCount: number): { w: number; h: number } {
  const base = hasPlace ? STORAGE_ICON_SIZE : { w: FLOW_KIND_META.storage.w, h: FLOW_KIND_META.storage.h };
  if (!extCount) return { ...base };
  const rows = Math.ceil(extCount / 6);
  return { w: Math.max(base.w, snap(Math.min(6, extCount) * 23 + 40)), h: snap(base.h + rows * 26 + (hasPlace ? 0 : 20)) };
}

/** ขนาดกล่องไฟล์แบบประเภทงาน — แคบกว่ากล่องที่เก็บ เส้นจะได้เริ่มชิดไอคอน */
export function fileKindNodeSize(extCount: number): { w: number; h: number } {
  return { w: Math.max(120, snap(Math.min(6, extCount) * 23 + 20)), h: storageNodeSize(true, extCount).h };
}

/** กล่องไฟล์ที่มีประเภทย่อย: หัวกล่อง + แถวสูงคงที่ (บนจอ · เส้น · รูปที่บันทึก ใช้ชุดเดียวกัน) */
export const FILE_SUB_BOX = { w: 270, head: 52, row: 28, pad: 6 } as const;
export const hasFileSubs = (d: Partial<FlowNodeData> | undefined): boolean => !!d?.fileKind && !!d.subs?.length;
export function fileSubsSize(d: Pick<FlowNodeData, "subs" | "subsFold">): { w: number; h: number } {
  const B = FILE_SUB_BOX;
  return { w: B.w, h: d.subsFold ? B.head : B.head + (d.subs?.length ?? 0) * B.row + B.pad };
}
/** พับ/กางประเภทย่อย — กล่องหด/ยืดตาม · กล่องอื่น = null */
export function setFileSubsFold(n: Pick<FlowSceneNode, "type" | "data" | "width" | "height">, fold: boolean): { data: FlowNodeData; width: number; height: number } | null {
  if (n.type !== "file" || !hasFileSubs(n.data)) return null;
  const data: FlowNodeData = { ...n.data, subsFold: true };
  if (!fold) delete data.subsFold;
  return { data, width: n.width, height: fileSubsSize(data).h };
}

/** กล่องที่อยู่ในกรอบโซนทั้งกล่อง (ไว้ย้ายตามตอนลากกรอบ) — ไม่นับตัวกรอบเอง */
export function nodesInsideZone(zone: Pick<FlowSceneNode, "id" | "position" | "width" | "height">, nodes: Pick<FlowSceneNode, "id" | "position" | "width" | "height">[]): string[] {
  const x0 = zone.position.x, y0 = zone.position.y, x1 = x0 + zone.width, y1 = y0 + zone.height;
  return nodes.filter((n) => n.id !== zone.id
    && n.position.x >= x0 && n.position.y >= y0 && n.position.x + n.width <= x1 && n.position.y + n.height <= y1).map((n) => n.id);
}

/** ขนาดกล่อง "ไฟล์" ที่พอดีกับจำนวนไอคอน (แถวละ 4 ไอคอน) */
export function fileNodeSize(count: number): { w: number; h: number } {
  const n = Math.max(1, count);
  const perRow = Math.min(4, n);
  const rows = Math.ceil(n / 4);
  return { w: Math.max(FLOW_KIND_META.file.w, snap(perRow * 44 + 40)), h: Math.max(FLOW_KIND_META.file.h, snap(64 + rows * 46)) };
}

// ── ขนาดไอคอนในกล่อง: โตตามกล่อง (ลากมุมกล่อง หรือปุ่ม − / + บนแถบเครื่องมือ) ──
//   กล่องที่มีไอคอน = "ไฟล์" + "ที่เก็บ" ที่มีไอคอนที่เก็บหรือไอคอนไฟล์ · ขนาดตั้งต้นของกล่อง = 100% (หน้าตาเหมือนเดิม)
//   ไม่เก็บค่าเพิ่ม — คิดจากความกว้าง/สูงของกล่องเอง (บนกระดานกับตอนบันทึกเป็นรูปใช้สูตรเดียวกัน)
export const ICON_SCALE_MIN = 0.5;
export const ICON_SCALE_MAX = 4;
export const ICON_SCALE_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4] as const;
type IconBoxLike = Pick<FlowSceneNode, "type" | "data">;
type IconBoxSized = IconBoxLike & Pick<FlowSceneNode, "width" | "height">;
const clampIconScale = (s: number) => Math.min(ICON_SCALE_MAX, Math.max(ICON_SCALE_MIN, s));

/** ขนาดกล่องตอนไอคอน 100% · null = กล่องนี้ไม่มีไอคอนให้ปรับ */
export function iconBoxBaseSize(n: IconBoxLike): { w: number; h: number } | null {
  const exts = n.data.exts?.length ?? 0;
  if (n.type === "file" && hasFileSubs(n.data)) return null;   // มีรายการย่อย = แถวสูงคงที่ ไม่มีไอคอนให้ปรับขนาด
  if (n.type === "file") return n.data.fileKind ? fileKindNodeSize(n.data.showExts ? exts : 0) : fileNodeSize(exts);   // ประเภทงาน = ไอคอนใหญ่ 1 ตัว + แถวนามสกุล
  if (n.type === "storage") {
    const place = isPlaceKey(n.data.place);
    return place || exts ? storageNodeSize(place, exts) : null;
  }
  return null;
}

/** ไอคอนตอนนี้กี่เท่าของขนาดตั้งต้น (ดูด้านที่แคบกว่า ไอคอนจะไม่ล้นกล่อง) · 0.5–4 */
export function flowIconScale(n: IconBoxSized): number {
  const base = iconBoxBaseSize(n);
  if (!base || !(n.width > 0) || !(n.height > 0)) return 1;
  return Math.round(clampIconScale(Math.min(n.width / base.w, n.height / base.h)) * 100) / 100;
}

/** ขนาดไอคอนจริง (px): file = ไอคอนกล่องไฟล์ · place = ไอคอนที่เก็บ · ext = แถวไอคอนไฟล์ใต้ชื่อที่เก็บ */
export function flowIconSizes(n: IconBoxSized): { file: number; place: number; ext: number } {
  const s = flowIconScale(n);
  const exts = n.data.exts?.length ?? 0;
  return { file: Math.round((exts > 4 ? 30 : 36) * s), place: Math.round(46 * s), ext: Math.round((isPlaceKey(n.data.place) ? 20 : 18) * s) };
}

// ── กล่อง "ไอคอน" / "ไอคอนแอป": กรอบพอดีไอคอนเสมอ (เจ้าของเลือก 2026-12-10 แบบ B) ──
//   ไอคอนเป็นสี่เหลี่ยมจัตุรัส = ด้านที่แคบกว่าของกล่อง · ชื่อใต้ไอคอนกินสูง 26px · ขอบรอบไอคอน 4px
const ICON_EDGE = 8, ICON_LABEL_H = 26;
/** ขนาดไอคอน (px) ในกล่องไอคอน — ใช้ทั้งตอนวาดบนกระดานและตอนจัดกรอบให้พอดี */
export function iconRoomOf(width: number, height: number, hasLabel: boolean): number {
  return Math.max(24, Math.min(width - ICON_EDGE, height - (hasLabel ? ICON_LABEL_H : ICON_EDGE)));
}
/** ขนาดกล่องที่พอดีไอคอน (ไม่มีที่ว่างเกินซ้ายขวา/บนล่าง) */
export function iconHugSize(width: number, height: number, hasLabel: boolean): { w: number; h: number } {
  const room = iconRoomOf(width, height, hasLabel);
  return { w: room + ICON_EDGE, h: room + (hasLabel ? ICON_LABEL_H : ICON_EDGE) };
}
/** กล่องไอคอนเก่าที่กว้าง/สูงเกินไอคอน → หดให้พอดี โดยจุดกลางไอคอนอยู่ที่เดิม · พอดีอยู่แล้ว = คืนตัวเดิม */
export function hugIconNode<T extends Pick<FlowSceneNode, "position" | "width" | "height" | "data">>(n: T): T {
  const fit = iconHugSize(n.width, n.height, !!splitFlowLabel(n.data.label).title);
  if (n.width - fit.w <= 1 && n.height - fit.h <= 1) return n;
  return { ...n, width: fit.w, height: fit.h,
    position: { x: Math.round(n.position.x + (n.width - fit.w) / 2), y: Math.round(n.position.y + (n.height - fit.h) / 2) } };
}

/** ขั้นถัดไปของปุ่ม − / + (50% · 75% · 100% · 125% · 150% · 200% ... 400%) */
export function nextIconScale(cur: number, dir: 1 | -1): number {
  if (dir > 0) return ICON_SCALE_STEPS.find((v) => v > cur + 0.01) ?? ICON_SCALE_MAX;
  return [...ICON_SCALE_STEPS].reverse().find((v) => v < cur - 0.01) ?? ICON_SCALE_MIN;
}

/** ตั้งไอคอนเป็น scale เท่า: กล่อง = ขนาดตั้งต้น × scale · จุดกลางกล่องอยู่ที่เดิม · null = กล่องไม่มีไอคอน */
export function resizeIconBox(n: IconBoxSized & Pick<FlowSceneNode, "position">, scale: number): { position: { x: number; y: number }; width: number; height: number } | null {
  const base = iconBoxBaseSize(n);
  if (!base) return null;
  const s = clampIconScale(scale);
  const width = Math.round(base.w * s), height = Math.round(base.h * s);
  const cx = n.position.x + n.width / 2, cy = n.position.y + n.height / 2;
  return { position: { x: Math.round(cx - width / 2), y: Math.round(cy - height / 2) }, width, height };
}

/** เปลี่ยนไอคอน/ประเภทไฟล์ของกล่องเดิม → ขยายกล่องให้พอดี โดยไอคอนคงขนาดเดิม (ไม่ย่อกล่อง) */
export function refitIconBox(prev: IconBoxSized, nextData: FlowNodeData): { width: number; height: number } {
  const s = iconBoxBaseSize(prev) ? flowIconScale(prev) : 1;
  const had = hasFileSubs(prev.data);
  if (hasFileSubs(nextData)) { const z = fileSubsSize(nextData); return { width: had ? Math.max(prev.width, z.w) : z.w, height: z.h }; }
  const base = iconBoxBaseSize({ type: prev.type, data: nextData });
  if (base && had) return { width: base.w, height: base.h };
  if (!base) return { width: prev.width, height: prev.height };
  return { width: Math.max(prev.width, Math.round(base.w * s)), height: Math.max(prev.height, Math.round(base.h * s)) };
}

/** เปิด/ปิดแถวนามสกุลของกล่องไฟล์แบบประเภทงาน — กล่องยืด/หดตาม ไอคอนขนาดเดิม · กล่องอื่น = null */
export function setFileExtsShown(n: IconBoxSized, on: boolean): { data: FlowNodeData; width: number; height: number } | null {
  if (n.type !== "file" || !n.data.fileKind) return null;
  const data: FlowNodeData = { ...n.data, showExts: true };
  if (!on) delete data.showExts;
  if (!!n.data.showExts === on || hasFileSubs(data)) return { data, width: n.width, height: n.height };
  const s = flowIconScale(n), b = iconBoxBaseSize({ type: n.type, data })!;
  return { data, width: Math.round(b.w * s), height: Math.round(b.h * s) };
}

/** ขนาดกล่องงาน: กว้างตามข้อความ (180-320) · ชื่อยาวกว่านั้นตัดท้าย (ลากขยายเองได้) */
export function actionNodeSize(label: string, kindLabel = ""): { w: number; h: number } {
  const len = (s: string) => s.replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g, "").length;   // ไม่นับสระบน/ล่าง วรรณยุกต์
  return { w: Math.min(320, Math.max(FLOW_KIND_META.action.w, Math.ceil((78 + Math.max(len(label), len(kindLabel)) * 8) / GRID) * GRID)), h: FLOW_KIND_META.action.h };
}

/** ขนาดกล่องโปรแกรม: ชื่อ + รุ่น · มีโน้ต = เพิ่ม 1 บรรทัด · โปรแกรมในระบบ = เพิ่มแถวปุ่ม */
export function programNodeSize(d: Pick<FlowNodeData, "label" | "kindLabel" | "prog">): { w: number; h: number } {
  const own = !!d.kindLabel && d.label !== d.kindLabel, sys = isSysProgram(d.prog);
  return { w: Math.max(FLOW_KIND_META.program.w, actionNodeSize(own ? d.label : "", d.kindLabel ?? d.label).w), h: FLOW_KIND_META.program.h + (own ? 16 : 0) + (sys ? 34 : 0) };
}

/** สร้างกล่องใหม่ตามชนิด (ตำแหน่งชิดตาราง) */
export function makeFlowNode(kind: FlowKind, at: { x: number; y: number }, t: (th: string, en: string) => string, data?: Partial<FlowNodeData>): FlowSceneNode {
  const meta = FLOW_KIND_META[kind];
  const exts = kind === "file" || kind === "storage" ? cleanExtList(data?.exts) : [];
  const place = kind === "storage" && isPlaceKey(data?.place) ? data!.place! : "";
  const shp = kind === "shape" ? flowShapeOf(data?.shape) : null;
  const table = kind === "note" ? cleanNoteTable(data?.table) : null;
  const { w, h } = kind === "action" ? actionNodeSize(data?.label ?? "", data?.kindLabel) : kind === "program" && data?.prog ? programNodeSize({ label: data.label ?? "", kindLabel: data.kindLabel, prog: data.prog }) : table ? { w: noteTableSize(table).w, h: noteTableSize(table).h + (data?.label ? 60 : 44) } : kind === "file" ? (data && hasFileSubs(data) ? fileSubsSize(data) : data?.fileKind ? fileKindNodeSize(data.showExts ? exts.length : 0) : fileNodeSize(exts.length)) : place ? STORAGE_ICON_SIZE : shp ? { w: shp.w, h: shp.h } : { w: meta.w, h: meta.h };
  const defLabel = shp ? t(shp.th, shp.en) : place ? t(storagePlaceOf(place)!.th, storagePlaceOf(place)!.en) : t(meta.th, meta.en);
  return {
    id: newFlowId("n"), type: kind,
    position: { x: snap(at.x - w / 2), y: snap(at.y - h / 2) },
    width: w, height: h,
    data: {
      label: data?.label ?? defLabel, ...(data?.color ? { color: data.color } : {}), ...(data?.path ? { path: data.path } : {}), ...(exts.length ? { exts } : {}), ...(place ? { place } : {}),
      ...(kind === "file" && data ? cleanFileKindData(data) : {}),
      ...(kind === "action" && data ? cleanActionData(data) : {}),
      ...(kind === "program" && data ? cleanProgramData(data) : {}),
      ...(table ? { table } : {}),
      ...(kind === "page" && data ? cleanPageData(data as Record<string, unknown>) : {}),
      ...(kind === "todo" ? { label: data?.label ?? t("สิ่งที่ต้องทำ", "To do"), items: cleanTodos(data?.items) } : {}),
      ...(kind === "bullet" ? { label: data?.label ?? t("หัวข้อ", "Points"), items: cleanTodos(data?.items), ...(data?.num ? { num: true } : {}) } : {}),
      ...(kind === "icon" ? { label: data?.label ?? "", icon: isIconValue(data?.icon) ? data!.icon : "a:bell", ...(isIconFace(data?.face) && data!.face !== "plain" ? { face: data!.face } : {}) } : {}),
      ...(kind === "appicon" ? { label: data?.label ?? t("แอป", "App"), ...(isIconValue(data?.icon) ? { icon: data!.icon } : {}), ...(isBoardIconImg(data?.img) ? { img: data!.img } : {}), ...(data?.fill ? { fill: data.fill } : {}) } : {}),
      ...(shp ? { shape: shp.key } : {}),
      ...(data?.font && isFontName(data.font) ? { font: data.font } : {}),
      ...(kind === "auto" ? { label: data?.label ?? t("กฎอัตโนมัติ", "Automation rule"), auto: cleanAuto(data?.auto) } : {}),
    },
  };
}

/** ย้ายแม่แบบไปวางเพิ่มบนกระดาน: ตั้ง id ใหม่ทั้งหมด (กันชนของเดิม) + เลื่อนไปทางขวาของของเดิม */
export function cloneFlowSceneAt(tpl: FlowScene, existing: FlowScene): FlowScene {
  const idMap = new Map<string, string>();
  for (const n of tpl.nodes) idMap.set(n.id, newFlowId("n"));
  const maxX = existing.nodes.reduce((m, n) => Math.max(m, n.position.x + n.width), Number.NEGATIVE_INFINITY);
  const minX = tpl.nodes.reduce((m, n) => Math.min(m, n.position.x), Number.POSITIVE_INFINITY);
  const dx = Number.isFinite(maxX) && Number.isFinite(minX) ? snap(maxX + 120 - minX) : 0;
  return {
    kind: "flowchart", v: 1,
    nodes: tpl.nodes.map((n) => ({ ...n, id: idMap.get(n.id)!, position: { x: n.position.x + dx, y: n.position.y } })),
    edges: tpl.edges.filter((e) => idMap.has(e.source) && idMap.has(e.target))
      .map((e) => ({ ...e, id: newFlowId("e"), source: idMap.get(e.source)!, target: idMap.get(e.target)! })),
  };
}

/**
 * รวมงานเมื่อมีคนบันทึกแทรก (3 ทาง): base = ที่เราโหลดมา · mine = ของเราตอนนี้ · theirs = ล่าสุดในฐานข้อมูล
 *   - ทั้งสองฝั่งมี: เรายังไม่แตะ (mine == base) → เอาของเขา · เราแก้ → เอาของเรา
 *   - มีแต่ฝั่งเรา: เคยมีใน base แต่เขาลบ และเราไม่ได้แก้ → ลบตาม · นอกนั้น (เราเพิ่มใหม่ / เราแก้หลังเขาลบ) → เก็บของเรา
 *   - มีแต่ฝั่งเขา: เคยมีใน base = เราลบ → ลบ · ไม่เคยมี = เขาเพิ่มใหม่ → เก็บ
 *   - เส้นที่ปลายหายไป → ตัดทิ้ง
 */
export function mergeFlowScenes(base: FlowScene, mine: FlowScene, theirs: FlowScene): FlowScene {
  const mergeList = <T extends { id: string }>(b: T[], m: T[], th: T[]): T[] => {
    const bm = new Map(b.map((x) => [x.id, JSON.stringify(x)]));
    const tm = new Map(th.map((x) => [x.id, x]));
    const out: T[] = [];
    const seen = new Set<string>();
    for (const x of m) {
      seen.add(x.id);
      const baseSig = bm.get(x.id);
      const untouched = baseSig !== undefined && baseSig === JSON.stringify(x);
      const other = tm.get(x.id);
      if (other) out.push(untouched ? other : x);
      else if (!(baseSig !== undefined && untouched)) out.push(x);
    }
    for (const x of th) if (!seen.has(x.id) && !bm.has(x.id)) out.push(x);
    return out;
  };
  const nodes = mergeList(base.nodes, mine.nodes, theirs.nodes);
  const ids = new Set(nodes.map((n) => n.id));
  const ok = (id: string) => ids.has(id) || isSysId(id);
  const edges = mergeList(base.edges, mine.edges, theirs.edges).filter((e) => ok(e.source) && ok(e.target));
  // ตำแหน่งกล่องระบบ: รวมทีละกล่อง (เราไม่ได้แตะกล่องไหน = เอาของอีกฝั่ง)
  const bp = base.pins ?? {}, mp = mine.pins ?? {}, tp = theirs.pins ?? {};
  const pins: FlowPins = {};
  for (const k of new Set([...Object.keys(bp), ...Object.keys(mp), ...Object.keys(tp)])) {
    const v = JSON.stringify(mp[k]) !== JSON.stringify(bp[k]) ? mp[k] : tp[k];
    if (v) pins[k] = v;
  }
  const style = mine.style !== base.style ? mine.style : theirs.style;   // สไตล์กระดาน: เราเปลี่ยน = ของเรา · ไม่ได้แตะ = ของอีกฝั่ง
  const theme = mine.theme !== base.theme ? mine.theme : theirs.theme;
  const todoTags = JSON.stringify(mine.todoTags) !== JSON.stringify(base.todoTags) ? mine.todoTags : theirs.todoTags;
  const merged = withPins({ kind: "flowchart", v: 1, nodes, edges }, pins);
  return { ...merged, ...(style ? { style } : {}), ...(theme ? { theme } : {}), ...(todoTags ? { todoTags } : {}) };
}

/** จุดต่อเส้นของกล่อง (พิกัดบนกระดาน) — ใช้ตอนวาดเส้นในรูปที่บันทึก */
export function handlePoint(n: Pick<FlowSceneNode, "position" | "width" | "height"> & { data?: Partial<FlowNodeData> }, h: string | null | undefined): { x: number; y: number; side: FlowHandle } {
  const { x, y } = n.position; const w = n.width; const hh = n.height;
  const item = itemOfHandle(h);
  if (item) {   // ข้อในรายการงาน: ริมขวา ตามแถวของข้อ (ประมาณ — หัวการ์ด ~38px · แถวละ ~22px)
    const subs = n.data?.fileKind ? n.data.subs ?? [] : [];
    if (subs.length) {   // ประเภทย่อยของกล่องไฟล์: แถวสูงคงที่ · พับอยู่ = กลางหัวกล่อง
      const l = itemSideOf(h) === "l", at = subs.findIndex((r) => r.key === item), B = FILE_SUB_BOX;
      return { x: l ? x : x + w, y: n.data?.subsFold || at < 0 ? y + B.head / 2 : y + B.head + at * B.row + B.row / 2, side: l ? "l" : "r" };
    }
    const idx = Math.max(0, (n.data?.items ?? []).findIndex((i) => i.id === item));
    const left = itemSideOf(h) === "l";
    return { x: left ? x : x + w, y: Math.min(y + hh - 8, y + 38 + idx * 22 + 11), side: left ? "l" : "r" };
  }
  switch (h) {
    case "t": return { x: x + w / 2, y, side: "t" };
    case "b": return { x: x + w / 2, y: y + hh, side: "b" };
    case "l": return { x, y: y + hh / 2, side: "l" };
    default:  return { x: x + w, y: y + hh / 2, side: "r" };
  }
}

/** กรอบที่ครอบทุกกล่อง (ใช้ตอนบันทึกเป็นรูป) */
export function flowSceneBounds(s: FlowScene, pad = 40): { x: number; y: number; w: number; h: number } {
  if (!s.nodes.length) return { x: 0, y: 0, w: 2 * pad, h: 2 * pad };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const n of s.nodes) {
    x0 = Math.min(x0, n.position.x); y0 = Math.min(y0, n.position.y);
    x1 = Math.max(x1, n.position.x + n.width); y1 = Math.max(y1, n.position.y + n.height);
  }
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };
}

/** แยกข้อความในกล่อง: บรรทัดแรก = หัว (ตัวหนา) · ที่เหลือ = คำอธิบาย (ตัวเล็ก) */
export function splitFlowLabel(label: string): { title: string; sub: string } {
  const [title = "", ...rest] = (label ?? "").split("\n");
  return { title, sub: rest.join("\n") };
}

// ── คัดลอก / วาง ──────────────────────────────────────────────
// ก้อนคัดลอก = กล่องที่เลือก + เส้นที่ต่อ "ระหว่างกล่องที่เลือก" เท่านั้น (เส้นที่ปลายอีกข้างไม่ได้เลือก ไม่เอาไปด้วย)
// เก็บลงคลิปบอร์ด 2 แบบ: แบบกระดาน (JSON ชนิดพิเศษ — วางในกระดาน flowchart ได้ทุกหน้า/ทุกแท็บ) + ข้อความอ่านง่าย (วางใน LINE/Word ได้)

export const FLOW_CLIP_MIME = "application/x-erp-flowchart+json";
export type FlowClip = { kind: "flowchart-clip"; v: 1; nodes: FlowSceneNode[]; edges: FlowSceneEdge[] };

/** กล่องที่เลือก → ก้อนคัดลอก · ไม่ได้เลือกกล่องเลย = null */
export function copyFlowSelection(scene: FlowScene, nodeIds: Iterable<string>): FlowClip | null {
  const want = new Set(nodeIds);
  const nodes = scene.nodes.filter((n) => want.has(n.id));
  if (!nodes.length) return null;
  const ids = new Set(nodes.map((n) => n.id));
  const edges = scene.edges.filter((e) => ids.has(e.source) && ids.has(e.target));
  return { kind: "flowchart-clip", v: 1, nodes, edges };
}

/** ก้อนคัดลอก → ข้อความอ่านง่าย (เรียงบนลงล่าง ซ้ายไปขวา · 1 กล่อง 1 บรรทัด) */
export function flowClipText(clip: FlowClip): string {
  return [...clip.nodes]
    .sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x)
    .map((n) => [
      n.data.label.split("\n").map((s) => s.trim()).filter(Boolean).join(" · ") + (n.data.exts?.length ? ` (${n.data.exts.map((e) => e.toUpperCase()).join(", ")})` : "") + (n.data.appName ? ` (${n.data.appName})` : ""),
      n.data.path, n.data.href,
    ].filter(Boolean).join(" — ") + (n.data.table ? `\n${tableToText(n.data.table)}` : ""))
    .map((s) => s.replace(/^\n/, ""))
    .filter(Boolean)
    .join("\n");
}

export const serializeFlowClip = (clip: FlowClip): string => JSON.stringify(clip);

/** อ่านก้อนคัดลอกจากคลิปบอร์ด (ตรวจ/ทำความสะอาดเหมือนตอนโหลดกระดาน) · ไม่ใช่ของกระดาน = null */
export function parseFlowClip(raw: unknown): FlowClip | null {
  let o: unknown = raw;
  if (typeof raw === "string") { try { o = JSON.parse(raw); } catch { return null; } }
  if (!o || typeof o !== "object" || (o as Record<string, unknown>).kind !== "flowchart-clip") return null;
  const r = o as Record<string, unknown>;
  const s = parseFlowScene({ kind: "flowchart", nodes: r.nodes, edges: r.edges });
  if (!s || !s.nodes.length) return null;
  return { kind: "flowchart-clip", v: 1, nodes: s.nodes, edges: s.edges };
}

/**
 * วางก้อนคัดลอกลงกระดาน: ตั้ง id ใหม่ทั้งหมด (วางซ้ำกี่ครั้งก็ไม่ชนกัน)
 *   center = จุดที่จะวาง (กลางก้อนไปอยู่ตรงนั้น เช่น ตำแหน่งเมาส์) · ไม่ส่ง = ที่เดิม
 *   nudge  = เลื่อนเพิ่มเฉียงลงขวา (ทำซ้ำ/วางซ้ำที่เดิม จะได้ไม่ทับกันสนิท)
 */
export function placeFlowClip(clip: FlowClip, center?: { x: number; y: number } | null, nudge = 0): FlowScene {
  const b = flowSceneBounds({ ...EMPTY_FLOW_SCENE, nodes: clip.nodes }, 0);
  const dx = (center ? snap(center.x - (b.x + b.w / 2)) : 0) + nudge;
  const dy = (center ? snap(center.y - (b.y + b.h / 2)) : 0) + nudge;
  const idMap = new Map<string, string>();
  for (const n of clip.nodes) idMap.set(n.id, newFlowId("n"));
  return {
    kind: "flowchart", v: 1,
    nodes: clip.nodes.map((n) => ({ ...n, id: idMap.get(n.id)!, position: { x: n.position.x + dx, y: n.position.y + dy }, data: { ...n.data } })),
    edges: clip.edges.filter((e) => idMap.has(e.source) && idMap.has(e.target))
      .map((e) => ({ ...e, id: newFlowId("e"), source: idMap.get(e.source)!, target: idMap.get(e.target)! })),
  };
}

/** ข้อความธรรมดาที่วางมาจากที่อื่น (LINE/Word/เว็บ) → กล่องใหม่ 1 กล่อง: สั้น = กล่องขั้นตอน · ยาว/หลายบรรทัด = โน้ต */
export function textToFlowNode(text: string, at: { x: number; y: number }, t: (th: string, en: string) => string): FlowSceneNode | null {
  const s = (text ?? "").replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 2000);
  if (!s) return null;
  const lines = s.split("\n");
  const short = lines.length <= 2 && s.length <= 60;
  const node = makeFlowNode(short ? "step" : "note", at, t, { label: s });
  if (!short) {
    const rows = lines.reduce((sum, l) => sum + Math.max(1, Math.ceil(l.length / 30)), 0);   // ~30 ตัวอักษรต่อบรรทัดที่กว้าง 220
    node.height = Math.min(480, Math.max(FLOW_KIND_META.note.h, snap(30 + rows * 17)));
  }
  return node;
}

// ── ข้อย่อย / ข้อคำอธิบาย / บุลเล็ต (เจ้าของสั่ง 2026-12-04) ──
const lvOf = (i: FlowTodo) => i.lv ?? 0;
/** ช่วงข้อย่อยทั้งหมดใต้ข้อที่ idx (ข้อถัดไปที่ระดับลึกกว่า) → [idx+1, end) */
export function todoSubtreeEnd(items: FlowTodo[], idx: number): number {
  const lv = lvOf(items[idx]); let j = idx + 1;
  while (j < items.length && lvOf(items[j]) > lv) j++;
  return j;
}
/** ติ๊กแบบต้นไม้: ติ๊กข้อแม่ = ข้อย่อยที่ติ๊กได้ทั้งหมดตาม · ข้อแม่ติ๊กเองเมื่อข้อย่อย (ที่มีช่องติ๊ก) ครบ / หลุดเมื่อมีข้อไม่ครบ · ไม่ย้ายตำแหน่ง */
export function checkTodoTree(items: FlowTodo[], id: string, done: boolean, by: string, at = new Date().toISOString()): FlowTodo[] {
  const idx = items.findIndex((i) => i.id === id); if (idx < 0) return items;
  const set = (i: FlowTodo, d: boolean): FlowTodo => {
    if (i.desc || !!i.done === d) return i;
    const { by: _b, at: _a, done: _d, ...rest } = i; void _b; void _a; void _d;
    return d ? { ...rest, done: true, ...(by ? { by } : {}), at } : rest;
  };
  const out = items.slice();
  const end = todoSubtreeEnd(out, idx);
  for (let j = idx; j < end; j++) out[j] = set(out[j], done);
  // ไล่ข้อแม่จากล่างขึ้นบน: ข้อแม่ที่มีข้อย่อยติ๊กได้ = ตามข้อย่อยโดยตรง
  for (let j = out.length - 1; j >= 0; j--) {
    if (out[j].desc) continue;
    const e = todoSubtreeEnd(out, j); if (e === j + 1) continue;
    const kids = out.slice(j + 1, e).filter((k) => lvOf(k) === lvOf(out[j]) + 1 && !k.desc);
    if (kids.length) out[j] = set(out[j], kids.every((k) => k.done));
  }
  return out;
}
/** ย่อหน้าเข้า (+1) / ออก (-1) ข้อ id พร้อมข้อย่อยของมัน · เข้าได้ไม่เกินข้อบน+1 และไม่เกิน 2 ชั้น */
export function indentTodo(items: FlowTodo[], id: string, dir: 1 | -1): FlowTodo[] {
  const idx = items.findIndex((i) => i.id === id); if (idx < 0) return items;
  const cur = lvOf(items[idx]);
  const max = idx === 0 ? 0 : Math.min(TODO_MAX_LV, lvOf(items[idx - 1]) + 1);
  const next = Math.max(0, Math.min(max, cur + dir));
  if (next === cur) return items;
  const d = next - cur, end = todoSubtreeEnd(items, idx);
  return items.map((it, j) => {
    if (j < idx || j >= end) return it;
    const lv = Math.max(0, Math.min(TODO_MAX_LV, lvOf(it) + d));
    const { lv: _old, ...rest } = it; void _old;
    return lv ? { ...rest, lv: lv as 1 | 2 } : rest;
  });
}
/** ข้อที่โชว์ (ข้อใต้ข้อที่พับไว้ซ่อน) */
export function visibleTodos(items: FlowTodo[]): FlowTodo[] {
  const out: FlowTodo[] = [];
  for (let j = 0; j < items.length; j++) {
    out.push(items[j]);
    if (items[j].fold) j = todoSubtreeEnd(items, j) - 1;
  }
  return out;
}
/** มีข้อย่อยไหม (ไว้โชว์ลูกศรพับ) */
export const todoHasKids = (items: FlowTodo[], idx: number): boolean => todoSubtreeEnd(items, idx) > idx + 1;
/** ป้ายหน้าข้อของบุลเล็ต: ไม่มีเลข = • ◦ ▪ ตามชั้น · มีเลข = 1. / a. / i. (นับใหม่ทุกครั้งที่ขึ้นข้อแม่ใหม่) · ข้อคำอธิบาย = "" */
export function bulletMarks(items: FlowTodo[], numbered: boolean): string[] {
  const roman = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii"];
  const counters = [0, 0, 0];
  return items.map((it) => {
    const lv = lvOf(it);
    if (it.desc) return "";
    counters[lv]++; for (let k = lv + 1; k < counters.length; k++) counters[k] = 0;
    if (!numbered) return ["•", "◦", "▪"][lv];
    const n = counters[lv];
    return lv === 0 ? `${n}.` : lv === 1 ? `${String.fromCharCode(96 + ((n - 1) % 26) + 1)}.` : `${roman[(n - 1) % roman.length]}.`;
  });
}

/** ไอคอนของกล่อง → โหมดขยับ: นิ่ง (i:) · ชี้แล้วขยับ (a:) · ขยับตลอด (a: + play loop) */
export type IconMotion = "still" | "hover" | "loop";
export function iconMotionOf(data: Pick<FlowNodeData, "icon" | "play">): IconMotion {
  return !data.icon?.startsWith("a:") ? "still" : data.play === "loop" ? "loop" : "hover";
}
/** เปลี่ยนโหมดขยับ — คงไอคอน/ท่า/สีเดิม (นิ่ง → a: ใช้ท่าอัตโนมัติ · ขยับ → นิ่ง ตัดท่าทิ้ง) */
export function setIconMotion(data: Pick<FlowNodeData, "icon" | "play">, m: IconMotion): Pick<FlowNodeData, "icon" | "play"> {
  const v = data.icon ?? "";
  const mm = v.match(/^([ia]):([a-z0-9-]{1,43})(?:~[a-z]{2,10})?(#[0-9a-f]{6})?$/i);
  if (!mm) return { icon: data.icon, play: undefined };
  const key = mm[2], color = mm[3] ?? "";
  if (m === "still") return { icon: `i:${key}${color}`, play: undefined };
  const icon = v.startsWith("a:") ? v : `a:${key}${color}`;
  return { icon, play: m === "loop" ? "loop" : undefined };
}
