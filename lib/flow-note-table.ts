/**
 * ตารางในกล่อง "โน้ต" ของกระดาน flowchart (pure · เจ้าของเลือกแบบ A ตารางต่อท้ายข้อความ 2026-12-31)
 *   เก็บใน data.table ของกล่องโน้ต · ข้อความล้วนต่อช่อง (ไม่มี HTML) · head = แถวแรกเป็นหัวตาราง · w = สัดส่วนความกว้างคอลัมน์ (รวม 100)
 *   ทุกคำสั่งคืนตารางใหม่ ไม่แก้ตัวเดิม (Ctrl+Z ของกระดานย้อนได้) · ใช้ที่ components/flowchart-board/note-table.tsx + ตอนพิมพ์/บันทึกรูป
 */
import { parseTableText } from "./paste-table";

export type NoteTable = { rows: string[][]; head?: true; w?: number[] };
export const NOTE_TABLE_MAX = { rows: 60, cols: 10, cell: 300 } as const;
const MIN_W = 8;   // คอลัมน์แคบสุด (%)

const cell = (v: unknown) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").slice(0, NOTE_TABLE_MAX.cell) : "");
export const tableCols = (t: NoteTable) => t.rows[0]?.length ?? 0;

/** ข้อมูลดิบ → ตารางที่ปลอดภัย (ทุกแถวยาวเท่ากัน) · ไม่ใช่ตาราง = null */
export function cleanNoteTable(raw: unknown): NoteTable | null {
  const o = (raw ?? {}) as Record<string, unknown>;
  const src = (Array.isArray(o.rows) ? o.rows : []).filter(Array.isArray).slice(0, NOTE_TABLE_MAX.rows) as unknown[][];
  const cols = Math.min(NOTE_TABLE_MAX.cols, Math.max(0, ...src.map((r) => r.length)));
  if (!src.length || !cols) return null;
  const rows = src.map((r) => Array.from({ length: cols }, (_, i) => cell(r[i])));
  const w = Array.isArray(o.w) && o.w.length === cols && o.w.every((x) => typeof x === "number" && Number.isFinite(x) && x > 0) ? normalize(o.w as number[]) : null;
  return { rows, ...(o.head === true ? { head: true as const } : {}), ...(w ? { w } : {}) };
}
function normalize(w: number[]): number[] {
  const sum = w.reduce((a, b) => a + b, 0);
  return w.map((x) => Math.round((x / sum) * 1000) / 10);
}

export const newNoteTable = (t: (th: string, en: string) => string): NoteTable =>
  ({ head: true, rows: [[t("หัวข้อ", "Topic"), t("รายละเอียด", "Details")], ["", ""], ["", ""]] });

/** ความกว้างแต่ละคอลัมน์เป็น % */
export const tableWidths = (t: NoteTable): number[] => t.w ?? Array.from({ length: tableCols(t) }, () => 100 / tableCols(t));

export const setCell = (t: NoteTable, r: number, c: number, v: string): NoteTable =>
  ({ ...t, rows: t.rows.map((row, y) => (y === r ? row.map((x, i) => (i === c ? cell(v) : x)) : row)) });

/** แถวใหม่หลังแถว at · เต็มแล้ว = ตารางเดิม */
export function addRow(t: NoteTable, at: number): NoteTable {
  if (t.rows.length >= NOTE_TABLE_MAX.rows) return t;
  const rows = [...t.rows]; rows.splice(at + 1, 0, Array(tableCols(t)).fill(""));
  return { ...t, rows };
}
export function addCol(t: NoteTable, at: number): NoteTable {
  if (tableCols(t) >= NOTE_TABLE_MAX.cols) return t;
  const rows = t.rows.map((r) => { const x = [...r]; x.splice(at + 1, 0, ""); return x; });
  if (!t.w) return { ...t, rows };
  const w = [...t.w]; w.splice(at + 1, 0, 100 / tableCols(t));
  return { ...t, rows, w: normalize(w) };
}
/** ลบแถว/คอลัมน์ — ตัวสุดท้ายลบไม่ได้ (ลบทั้งตารางแทน) */
export const delRow = (t: NoteTable, at: number): NoteTable => (t.rows.length <= 1 ? t : { ...t, rows: t.rows.filter((_, i) => i !== at) });
export function delCol(t: NoteTable, at: number): NoteTable {
  if (tableCols(t) <= 1) return t;
  return { ...t, rows: t.rows.map((r) => r.filter((_, i) => i !== at)), ...(t.w ? { w: normalize(t.w.filter((_, i) => i !== at)) } : {}) };
}
export const toggleHead = (t: NoteTable): NoteTable => { const { head, ...rest } = t; return head ? rest : { ...rest, head: true }; };

/** ลากเส้นหลังคอลัมน์ c ไป delta % (คอลัมน์ถัดไปรับส่วนต่าง · คอลัมน์สุดท้ายลากไม่ได้) */
export function resizeCol(t: NoteTable, c: number, delta: number): NoteTable {
  const w = [...tableWidths(t)];
  if (c < 0 || c >= w.length - 1) return t;
  const pair = w[c] + w[c + 1], min = Math.min(MIN_W, pair / 2);
  w[c] = Math.min(pair - min, Math.max(min, w[c] + delta)); w[c + 1] = pair - w[c];
  return { ...t, w: normalize(w) };
}

/** วางตารางลงจากช่อง (r,c) — ขยายแถว/คอลัมน์ให้พอ (ไม่เกินเพดาน) · cut = มีส่วนที่ใส่ไม่ได้ */
export function pasteGrid(t: NoteTable, r: number, c: number, grid: string[][]): { table: NoteTable; cut: boolean } {
  const wide = Math.max(...grid.map((g) => g.length));
  const needR = r + grid.length, needC = c + wide;
  const H = Math.max(t.rows.length, Math.min(NOTE_TABLE_MAX.rows, needR)), W = Math.max(tableCols(t), Math.min(NOTE_TABLE_MAX.cols, needC));
  const rows = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => cell(grid[y - r]?.[x - c] ?? t.rows[y]?.[x] ?? "")));
  const { w, ...rest } = t;
  return { table: { ...rest, rows, ...(w && W === w.length ? { w } : {}) }, cut: needR > NOTE_TABLE_MAX.rows || needC > NOTE_TABLE_MAX.cols };
}

/** ข้อความที่คัดลอกมาเป็นตารางไหม (Excel/Google Sheets = มี TAB · ตาราง Markdown) — จุลภาคไม่นับ เพราะประโยคทั่วไปก็มี */
export function gridFromText(text: string): string[][] | null {
  const s = String(text ?? "");
  const md = s.trim().split("\n").filter((l) => l.trim());
  if (!s.includes("\t") && !(md.length >= 2 && md.every((l) => l.trim().startsWith("|")))) return null;
  const grid = parseTableText(s);
  return grid.length && Math.max(...grid.map((g) => g.length)) >= 2 ? grid : null;
}
export function tableFromText(text: string): { table: NoteTable; cut: boolean } | null {
  const grid = gridFromText(text);
  const table = grid && cleanNoteTable({ rows: grid, head: grid.length > 1 });
  return table ? { table, cut: grid.length > NOTE_TABLE_MAX.rows || Math.max(...grid.map((g) => g.length)) > NOTE_TABLE_MAX.cols } : null;
}

/** ขนาดโดยประมาณของกล่องตอนวาง (กล่องยืดตามจริงเองหลังขึ้นจอ) */
export function noteTableSize(t: NoteTable): { w: number; h: number } {
  const w = Math.min(640, Math.max(280, tableCols(t) * 110)), ws = tableWidths(t);
  const lines = t.rows.reduce((sum, r) => sum + Math.max(1, ...r.map((c, i) => c.split("\n").reduce((n, l) => n + Math.max(1, Math.ceil((l.length * 7) / Math.max(20, (ws[i] / 100) * (w - 28) - 12))), 0))), 0);
  return { w, h: lines * 16 + t.rows.length * 9 + 2 };
}
/** ตาราง → ข้อความ (คัดลอกไปวางใน Excel ได้) / Markdown (ส่งออก .md) */
export const tableToText = (t: NoteTable): string => t.rows.map((r) => r.map((c) => c.replace(/\s+/g, " ")).join("\t")).join("\n");
export function tableToMarkdown(t: NoteTable): string {
  const row = (r: string[]) => `| ${r.map((c) => c.replace(/\|/g, "\\|").replace(/\n/g, "<br>")).join(" | ")} |`;
  const line = `|${" --- |".repeat(tableCols(t))}`;
  return t.head ? [row(t.rows[0]), line, ...t.rows.slice(1).map(row)].join("\n") : [row(Array(tableCols(t)).fill("")), line, ...t.rows.map(row)].join("\n");
}
