/**
 * นำเข้า / ส่งออก Markdown ↔ กระดานผัง (กติกากลาง · pure) — เจ้าของเลือกแบบ B + ข้อ 1-6 (2026-12-04)
 *
 * ใช้ตอน: วางข้อความ/ไฟล์ .md ที่คุยกับ Claude หรือ ChatGPT แล้วอยากได้เป็นผังบนกระดาน — แปลงในเครื่อง ไม่เสียค่า AI
 * ทางเดิน: markdownToBoardOps → ได้ BoardVoiceOp ชุดเดียวกับสั่งด้วยเสียง → applyBoardOps + ภาพร่างเส้นประตัวเดิม → กดใส่ = 1 ขั้น Ctrl+Z
 * รูปแบบที่อ่าน:
 *   # หัวข้อใหญ่        = กรอบโซน (เมื่อมีหัวข้อ 2 ระดับขึ้นไป และเปิด "หัวข้อใหญ่เป็นกรอบโซน")
 *   ## หัวข้อ            = กล่อง (มี - [ ] = กล่องสิ่งที่ต้องทำ · มี - / 1. = กล่องบุลเล็ต · มีแต่ย่อหน้า = โน้ต · ว่าง = ขั้นตอน)
 *   - [ ] / - [x]        = ข้อติ๊ก (ย่อหน้าเข้าไป = ข้อย่อย สูงสุด 2 ชั้น) · ข้อธรรมดาปนในกล่องติ๊ก = บรรทัดคำอธิบาย
 *   A → B → C            = เส้นเชื่อม (ชื่อตรงหัวข้อ = กล่องนั้น · ตรงข้อ = ต่อจากข้อ · ตรงกล่องเดิมบนกระดาน = ต่อกล่องเดิม · ไม่ตรง = สร้างกล่องใหม่)
 *   ตาราง | a | b |      = กล่องบุลเล็ต 1 แถว = 1 ข้อ
 *   ย่อหน้าลอย ๆ          = โน้ต
 * ส่งออก: sceneToMarkdown (รูปแบบเดียวกัน · นำกลับเข้ามาได้)
 * ใช้ที่: components/flowchart-board/md-import-panel.tsx · doc: docs/flowchart-board.md
 */
import { tableToMarkdown } from "./flow-note-table";
import { FLOW_KIND_META, nodesInsideZone, type FlowColor, type FlowKind, type FlowScene, type FlowSceneNode } from "@/lib/flowchart";
import { BOARD_VOICE_LIMITS, type BoardSummary, type BoardVoiceOp, type VoiceItem } from "@/lib/flowchart-voice";

export const MD_IMPORT_LIMITS = { boxes: 80, chars: 30000, title: 200, note: 600, item: 300 } as const;
/** หัวข้อพิเศษ = รายการเส้นเชื่อม (ไม่ใช่กล่อง) */
const EDGE_HEADINGS = /^(เส้นเชื่อม|การเชื่อมต่อ|ลำดับ|ขั้นตอนการไหล|connections?|links?|flow|edges?)$/i;
const ARROW = /\s*(?:→|->|=>|⇒|➡️?|⟶)\s*/;
const ZONE_COLORS: FlowColor[] = ["blue", "emerald", "violet", "amber", "rose", "cyan"];

export type MdImportStats = { boxes: number; items: number; edges: number; zones: number };
export type MdImportResult = { ops: BoardVoiceOp[]; stats: MdImportStats; warnings: string[] };

type Line = { kind: "heading"; level: number; text: string }
  | { kind: "item"; indent: number; text: string; task: boolean; done: boolean; ordered: boolean }
  | { kind: "text"; text: string }
  | { kind: "table"; cells: string[] }
  | { kind: "blank" };

/** ตัดตัวหนา/เอียง/โค้ด/ลิงก์/แท็ก HTML ออก เหลือข้อความล้วน */
export function stripInline(s: string): string {
  return s
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/(^|[\s(])\*(?!\s)([^*]+?)\*(?=[\s).,!?:;]|$)/g, "$1$2")
    .replace(/(^|[\s(])_(?!\s)([^_]+?)_(?=[\s).,!?:;]|$)/g, "$1$2")
    .replace(/~~(.+?)~~/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function lexLines(md: string): Line[] {
  const out: Line[] = [];
  let fence = false;
  for (const raw of md.replace(/\r\n?/g, "\n").slice(0, MD_IMPORT_LIMITS.chars).split("\n")) {
    const line = raw.replace(/\t/g, "    ");
    if (/^\s*(```|~~~)/.test(line)) { fence = !fence; continue; }
    if (fence) continue;
    if (!line.trim()) { out.push({ kind: "blank" }); continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { out.push({ kind: "blank" }); continue; }   // เส้นคั่น ---
    let m = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (m) { out.push({ kind: "heading", level: m[1].length, text: stripInline(m[2]) }); continue; }
    if (/^\s*\|.*\|\s*$/.test(line)) {
      if (/^\s*\|[\s:|-]+\|\s*$/.test(line)) continue;                                           // แถวคั่นตาราง
      out.push({ kind: "table", cells: line.trim().replace(/^\||\|$/g, "").split("|").map((c) => stripInline(c)).filter(Boolean) });
      continue;
    }
    m = /^(\s*)(?:[-*+•]|(\d{1,3})[.)])\s+(?:\[([ xX✓])\]\s*)?(.*)$/.exec(line);
    if (m) {
      out.push({ kind: "item", indent: m[1].length, text: stripInline(m[4]), task: m[3] !== undefined, done: !!m[3] && m[3] !== " ", ordered: m[2] !== undefined });
      continue;
    }
    const q = /^\s*>\s?(.*)$/.exec(line);
    out.push({ kind: "text", text: stripInline((q ? q[1] : line).replace(/^\s*\\([-*+#>]|\d+[.)])/, "$1")) });
  }
  return out;
}

const norm = (s: string) => s.toLowerCase().replace(/[\s"'“”‘’`*_.,:;!?()[\]{}]/g, "");
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

/** "A → B → C : ป้าย" → ["A","B","C"], ป้าย (คืน null ถ้าไม่ใช่สายเส้น) */
export function parseArrowChain(text: string): { names: string[]; label?: string } | null {
  if (!ARROW.test(text)) return null;
  let body = text, label: string | undefined;
  const lm = /^(.*?)\s+:\s+(.+)$/.exec(text);
  if (lm && ARROW.test(lm[1])) { body = lm[1]; label = clip(lm[2].trim(), 40); }
  const names = body.split(ARROW).map((s) => s.trim()).filter(Boolean);
  if (names.length < 2 || names.some((n) => n.length > 60)) return null;
  return { names, ...(label ? { label } : {}) };
}

type Box = {
  ref: string; title: string; zone: number | null;
  items: (VoiceItem & { task: boolean; done: boolean; ordered: boolean })[];
  paras: string[]; table: boolean;
};

/**
 * Markdown → ชุดคำสั่งกระดาน (ตัวเดียวกับสั่งด้วยเสียง) · summary = สรุปกระดานเดิม (ใช้ต่อเส้นเข้ากล่องเดิม)
 * zones = หัวข้อระดับบนสุดเป็นกรอบโซน (ต้องมีหัวข้อ ≥ 2 ระดับ)
 */
export function markdownToBoardOps(md: string, summary: BoardSummary | null, opts: { zones?: boolean } = {}): MdImportResult {
  const lines = lexLines(md ?? "");
  const warnings: string[] = [];
  const levels = [...new Set(lines.flatMap((l) => (l.kind === "heading" && !EDGE_HEADINGS.test(l.text) ? [l.level] : [])))].sort((a, b) => a - b);
  const zoneLevel = opts.zones !== false && levels.length >= 2 ? levels[0] : null;

  const zones: { label: string; boxes: string[] }[] = [];
  const boxes: Box[] = [];
  const chains: { names: string[]; label?: string; zone: number | null }[] = [];
  let zone: number | null = null;
  let cur: Box | null = null;       // กล่องจากหัวข้อ
  let free: Box | null = null;      // กล่องรายการ/ตารางที่ไม่มีหัวข้อ
  let para: string[] = [];
  let edgeMode = false;
  let truncated = false;
  let n = 0;

  const newBox = (title: string): Box | null => {
    if (boxes.length >= MD_IMPORT_LIMITS.boxes) { truncated = true; return null; }
    const b: Box = { ref: `new${++n}`, title: clip(title, MD_IMPORT_LIMITS.title), zone, items: [], paras: [], table: false };
    boxes.push(b);
    if (zone != null) zones[zone].boxes.push(b.ref);
    return b;
  };
  const flushPara = () => {
    if (!para.length) return;
    const text = para.join("\n").trim(); para = [];
    if (!text) return;
    if (cur) {
      if (cur.items.length) cur.items.push({ text: clip(text.replace(/\n/g, " "), MD_IMPORT_LIMITS.item), desc: true, task: false, done: false, ordered: false });
      else cur.paras.push(text);
    } else { free = null; const b = newBox(""); if (b) b.paras.push(text); }
  };
  // ระดับย่อหน้า → lv 0-2 (นับจากความลึกที่ต่างกันในกล่อง)
  const indentStack = new WeakMap<Box, number[]>();
  const lvOf = (b: Box, indent: number): 0 | 1 | 2 => {
    const st = indentStack.get(b) ?? []; indentStack.set(b, st);
    while (st.length && st[st.length - 1] > indent) st.pop();
    if (!st.length || st[st.length - 1] < indent) st.push(indent);
    return Math.min(2, st.length - 1) as 0 | 1 | 2;
  };

  for (const l of lines) {
    if (l.kind === "heading") {
      flushPara(); free = null; cur = null;
      if (EDGE_HEADINGS.test(l.text)) { edgeMode = true; if (zoneLevel != null && l.level <= zoneLevel) zone = null; continue; }
      edgeMode = false;
      if (zoneLevel != null && l.level === zoneLevel) {
        zones.push({ label: clip(l.text, MD_IMPORT_LIMITS.title), boxes: [] }); zone = zones.length - 1;
        continue;
      }
      cur = newBox(l.text);
      continue;
    }
    if (l.kind === "blank") { flushPara(); continue; }
    if (l.kind === "table") {
      flushPara();
      const target = cur ?? (free?.table ? free : (free = newBox("")));
      if (!target) continue;
      if (!cur) target.table = true;
      if (target.items.length < BOARD_VOICE_LIMITS.newItems) target.items.push({ text: clip(l.cells.join(" · "), MD_IMPORT_LIMITS.item), task: false, done: false, ordered: false });
      continue;
    }
    if (l.kind === "item" || (l.kind === "text" && edgeMode)) {
      const chain = parseArrowChain(l.text);
      if (chain) { flushPara(); chains.push({ ...chain, zone }); continue; }
      if (edgeMode) continue;
    }
    if (l.kind === "text") {
      const chain = parseArrowChain(l.text);
      if (chain && !para.length) { chains.push({ ...chain, zone }); continue; }
      para.push(l.text);
      continue;
    }
    if (l.kind === "item") {
      flushPara();
      const target = cur ?? (free && !free.table ? free : (free = newBox("")));
      if (!target || !l.text) continue;
      if (target.items.length >= BOARD_VOICE_LIMITS.newItems) { truncated = true; continue; }
      // ย่อหน้าที่อยู่ก่อนรายการในกล่องเดียวกัน = บรรทัดคำอธิบายบนสุด
      if (target.paras.length && !target.items.length) {
        target.items.push(...target.paras.map((p) => ({ text: clip(p.replace(/\n/g, " "), MD_IMPORT_LIMITS.item), desc: true as const, task: false, done: false, ordered: false })));
        target.paras = [];
      }
      const lv = lvOf(target, l.indent);
      target.items.push({ text: clip(l.text, MD_IMPORT_LIMITS.item), ...(lv ? { lv } : {}), task: l.task, done: l.done, ordered: l.ordered });
    }
  }
  flushPara();

  // ── กล่อง → คำสั่ง ──
  const ops: BoardVoiceOp[] = [];
  const checks: BoardVoiceOp[] = [];
  let itemCount = 0;
  for (const b of boxes) {
    const tasks = b.items.filter((i) => !i.desc && i.task).length;
    const plain = b.items.filter((i) => !i.desc && !i.task);
    if (b.items.length) {
      const todo = tasks > 0;
      const items: VoiceItem[] = b.items.map((i) => ({ text: i.text, ...(i.lv ? { lv: i.lv } : {}), ...(i.desc || (todo && !i.task) ? { desc: true as const } : {}) }));
      const num = !todo && plain.length > 0 && plain.filter((i) => i.ordered).length * 2 > plain.length;
      // กล่องที่ไม่มีหัวข้อ: ใช้ย่อหน้าแรก (ถ้ามี) หรือชื่อตามชนิด
      const label = b.title || b.paras[0]?.split("\n")[0] || (todo ? "สิ่งที่ต้องทำ" : b.table ? "ตาราง" : "หัวข้อ");
      ops.push({ op: "add_node", ref: b.ref, kind: todo ? "todo" : "bullet", label: clip(label, MD_IMPORT_LIMITS.title), items, ...(num ? { num: true as const } : {}) });
      itemCount += items.length;
      b.items.forEach((i, k) => { if (todo && i.task && i.done) checks.push({ op: "check", item: `${b.ref}.${k + 1}`, done: true }); });
    } else if (b.paras.length) {
      const body = b.paras.join("\n\n");
      ops.push({ op: "add_node", ref: b.ref, kind: "note", label: clip(b.title ? `${b.title}\n${body}` : body, MD_IMPORT_LIMITS.note) });
    } else {
      ops.push({ op: "add_node", ref: b.ref, kind: "step", label: b.title || "ขั้นตอน" });
    }
  }

  // ── เส้น: ชื่อ → กล่องใหม่ / ข้อในกล่องใหม่ / กล่องเดิม / ข้อในกล่องเดิม / สร้างกล่องขั้นตอนใหม่ ──
  const byTitle = new Map<string, string>(), byItem = new Map<string, string>(), oldNode = new Map<string, string>(), oldItem = new Map<string, string>();
  const put = (m: Map<string, string>, k: string, v: string) => { const key = norm(k); if (key && !m.has(key)) m.set(key, v); };
  for (const b of boxes) {
    if (b.title) put(byTitle, b.title, b.ref);
    b.items.forEach((i, k) => put(byItem, i.text, `${b.ref}.${k + 1}`));
  }
  for (const sn of summary?.nodes ?? []) {
    if (sn.label) put(oldNode, sn.label, sn.ref);
    for (const it of sn.items ?? []) put(oldItem, it.text, it.ref);
  }
  const edgeOps: BoardVoiceOp[] = [];
  const seen = new Set<string>();
  const resolve = (name: string, z: number | null): string | null => {
    const k = norm(name);
    const hit = byTitle.get(k) ?? byItem.get(k) ?? oldNode.get(k) ?? oldItem.get(k);
    if (hit) return hit;
    if (boxes.length >= MD_IMPORT_LIMITS.boxes) { truncated = true; return null; }
    const prevZone = zone; zone = z;
    const b = newBox(name); zone = prevZone;
    if (!b) return null;
    byTitle.set(k, b.ref);
    ops.push({ op: "add_node", ref: b.ref, kind: "step", label: b.title });
    return b.ref;
  };
  for (const c of chains) {
    const refs = c.names.map((nm) => resolve(nm, c.zone));
    for (let i = 0; i + 1 < refs.length; i++) {
      const a = refs[i], b = refs[i + 1];
      if (!a || !b || a === b) continue;
      const key = `${a}>${b}`; if (seen.has(key)) continue; seen.add(key);
      edgeOps.push({ op: "connect", from: a, to: b, ...(c.label && i + 2 === refs.length ? { label: c.label } : {}) });
    }
  }

  const newRefs = boxes.map((b) => b.ref);
  const zoneOps = zones.filter((z) => z.boxes.length).map((z, i) => ({ label: z.label, color: ZONE_COLORS[i % ZONE_COLORS.length], nodes: z.boxes }));
  const all: BoardVoiceOp[] = [...ops, ...checks, ...edgeOps];
  if (newRefs.length) all.push({ op: "group", nodes: newRefs, ...(zoneOps.length ? { zones: zoneOps } : {}) });

  if (truncated) warnings.push(`ข้อความยาวมาก — ใส่ได้สูงสุด ${MD_IMPORT_LIMITS.boxes} กล่อง / กล่องละ ${BOARD_VOICE_LIMITS.newItems} ข้อ ส่วนเกินถูกตัด`);
  if (md && md.length > MD_IMPORT_LIMITS.chars) warnings.push(`อ่านแค่ ${MD_IMPORT_LIMITS.chars.toLocaleString()} ตัวอักษรแรก`);
  if (opts.zones !== false && levels.length === 1 && lines.some((l) => l.kind === "heading" && l.level === 1)) warnings.push("มีหัวข้อระดับเดียว — ทำเป็นกล่องทั้งหมด ไม่มีกรอบโซน");
  return { ops: all, stats: { boxes: boxes.length, items: itemCount, edges: edgeOps.length, zones: zoneOps.length }, warnings };
}

// ── ส่งออก กระดาน → Markdown (นำกลับเข้ามาได้) ──
const ITEMISH = new Set<FlowKind>(["todo", "bullet"]);
const titleOf = (n: FlowSceneNode) => (n.data.label ?? "").replace(/\s+/g, " ").trim() || FLOW_KIND_META[n.type]?.th || "กล่อง";

export function sceneToMarkdown(scene: FlowScene, opts: { title?: string } = {}): string {
  const zones = scene.nodes.filter((n) => n.type === "zone");
  const boxes = scene.nodes.filter((n) => n.type !== "zone");
  const zoneOf = new Map<string, string>();
  // กล่องในหลายกรอบ = กรอบเล็กสุด
  for (const z of [...zones].sort((a, b) => b.width * b.height - a.width * a.height)) for (const id of nodesInsideZone(z, boxes)) zoneOf.set(id, z.id);
  const byPos = (a: FlowSceneNode, b: FlowSceneNode) => a.position.y - b.position.y || a.position.x - b.position.x;
  const out: string[] = [];
  if (opts.title) out.push(`<!-- ${opts.title.replace(/--/g, "-")} -->`, "");
  const boxMd = (n: FlowSceneNode, h: string) => {
    if (n.type === "note") {
      const text = (n.data.label ?? "").trim();
      if (text) out.push(...text.split(/\n{2,}/).flatMap((p) => [p.replace(/^([-*+#>]|\d+[.)])\s/gm, "\\$1 "), ""]));
      if (n.data.table) out.push(tableToMarkdown(n.data.table), "");
      return;
    }
    out.push(`${h} ${titleOf(n)}`);
    if (ITEMISH.has(n.type) && n.data.items?.length) {
      for (const it of n.data.items) {
        const pad = "  ".repeat(it.lv ?? 0);
        const text = it.text.replace(/\s+/g, " ").trim();
        if (n.type === "todo") out.push(it.desc ? `${pad}- ${text}` : `${pad}- [${it.done ? "x" : " "}] ${text}`);
        else out.push(n.data.num && !it.desc ? `${pad}1. ${text}` : `${pad}- ${text}`);
      }
    }
    out.push("");
  };
  const section = (list: FlowSceneNode[], h: string) => {
    const sorted = [...list].sort(byPos);
    for (const n of sorted.filter((x) => x.type === "note")) boxMd(n, h);   // โน้ตก่อน (ย่อหน้าหลังหัวข้อจะถูกนับเป็นของกล่องนั้น)
    for (const n of sorted.filter((x) => x.type !== "note")) boxMd(n, h);
  };
  const useZones = zones.length > 0;
  section(boxes.filter((n) => !zoneOf.has(n.id)), "##");
  for (const z of [...zones].sort(byPos)) {
    out.push(`# ${titleOf(z)}`, "");
    section(boxes.filter((n) => zoneOf.get(n.id) === z.id), "##");
  }
  // เส้น
  const nameOf = (id: string, handle?: string | null) => {
    const n = scene.nodes.find((x) => x.id === id); if (!n) return null;
    const m = handle ? /^il?:(.+)$/.exec(handle) : null;
    const it = m ? n.data.items?.find((i) => i.id === m[1]) : null;
    return it ? it.text.replace(/\s+/g, " ").trim() : n.type === "note" ? null : titleOf(n);
  };
  const lines = scene.edges.flatMap((e) => {
    const a = nameOf(e.source, e.sourceHandle), b = nameOf(e.target, e.targetHandle);
    return a && b ? [`- ${a} → ${b}${e.label ? ` : ${String(e.label).replace(/\s+/g, " ").trim()}` : ""}`] : [];
  });
  if (lines.length) out.push(`${useZones ? "#" : "##"} เส้นเชื่อม`, ...lines, "");
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

/** คำสั่งให้ Claude / ChatGPT ตอบเป็นรูปแบบที่กระดานอ่านได้ (ปุ่ม "คัดลอกคำสั่งให้แชต") */
export const MD_CHAT_PROMPT = `ช่วยสรุปเรื่องที่เราคุยกันเป็นผังงาน ตอบเป็น Markdown ตามรูปแบบนี้เท่านั้น (ไม่ต้องมีคำอธิบายอื่น ใส่ในกล่องโค้ด \`\`\`markdown):

# ชื่อกลุ่มใหญ่ (ถ้ามีหลายกลุ่ม — จะกลายเป็นกรอบครอบ)
## ชื่อขั้นตอน / ชื่อกล่อง
- [ ] งานที่ต้องทำ (ติ๊กได้)
  - [ ] งานย่อย (ย่อหน้าเข้าไป 2 ช่องว่าง)
- ข้อความอธิบายสั้น ๆ
1. รายการแบบมีเลขลำดับ

## เส้นเชื่อม
- ชื่อกล่อง A → ชื่อกล่อง B
- ชื่อกล่อง B → ชื่อกล่อง C : ป้ายบนเส้น (ถ้ามี)

กติกา:
- ชื่อในส่วน "เส้นเชื่อม" ต้องสะกดตรงกับหัวข้อ ## หรือข้อในกล่อง
- ชื่อกล่องสั้น ไม่เกิน 40 ตัวอักษร · กล่องละไม่เกิน 15 ข้อ
- ย่อหน้าที่ไม่อยู่ใต้หัวข้อ = โน้ต`;

/** คำสั่ง AI "จัดข้อความเละให้เป็นรูปแบบนี้" (ฝั่งเซิร์ฟเวอร์ · ด่าน ai.voice_assistant) */
export function buildMdTidyPrompt(): string {
  return [
    "คุณช่วยแปลงข้อความ (บทสนทนา/โน้ต/อีเมล ภาษาไทยหรืออังกฤษ) ให้เป็น Markdown สำหรับวาดผังบนกระดาน",
    "ตอบเป็น JSON เท่านั้น: {\"markdown\": \"...\"}",
    "รูปแบบ Markdown ที่ต้องใช้:",
    "# กลุ่มใหญ่ (ใช้เมื่อเนื้อหาแบ่งเป็นหลายกลุ่มชัดเจน) · ## กล่อง (ขั้นตอน/หัวข้อ ชื่อสั้น ≤ 40 ตัวอักษร)",
    "ใต้ ## : '- [ ] ' = งานที่ต้องทำ ('- [x] ' = ทำแล้ว) · '- ' = ข้อความ · '1. ' = ลำดับ · ย่อหน้าเข้า 2 ช่อง = ข้อย่อย (สูงสุด 2 ชั้น)",
    "ท้ายสุดมี '## เส้นเชื่อม' แล้วแต่ละบรรทัด '- A → B' (A, B สะกดตรงกับชื่อ ## หรือข้อ) · ใส่ป้ายได้ '- A → B : ป้าย'",
    "กติกา: เก็บสาระครบแต่กระชับ · ไม่แต่งข้อมูลเพิ่ม · ไม่เกิน 40 กล่อง · กล่องละไม่เกิน 15 ข้อ · ใช้ภาษาเดียวกับต้นฉบับ",
    "ถ้าเป็นขั้นตอนต่อกัน ให้ใส่เส้นเชื่อมตามลำดับ · ถ้าเป็นรายการงาน ใช้ - [ ]",
  ].join("\n");
}
