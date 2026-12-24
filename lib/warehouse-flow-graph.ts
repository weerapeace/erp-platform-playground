/**
 * 🔀 ลำดับงานแบบแยก/รวม (Workflow รอบ 3 · 2026-12-24) — ตัวคำนวณล้วน
 *   - next = null ทั้งชุด → ทำต่อกันตามลำดับในรายการ (ข้อมูลรอบ 1-2) · มีค่า = ขั้นที่งานไปต่อ (หลายขั้น = แยกทำพร้อมกัน)
 *   - ห้ามวนกลับ (ขั้นที่ทำไปแล้ว) · แก้เสร็จจัดรายการใหม่ให้ขั้นก่อนอยู่ก่อนเสมอ → เลขขั้นบนจอ/ใบพิมพ์ตรงกัน
 *   - สลับ 2 ขั้น = สลับ "ลำดับงาน" ที่ตั้งบนพื้นอยู่ที่เดิม
 */

export type FlowLink = { from: string; to: string };
type N = { id: string; next: string[] | null };

export function linksOf<T extends N>(steps: T[]): FlowLink[] {
  const has = new Set(steps.map((s) => s.id));
  return steps.flatMap((s, i) => (s.next ?? (steps[i + 1] ? [steps[i + 1].id] : [])).filter((to) => to !== s.id && has.has(to)).map((to) => ({ from: s.id, to })));
}
export const prevOf = (steps: N[], id: string): string[] => linksOf(steps).filter((l) => l.to === id).map((l) => l.from);
export const nextOf = (steps: N[], id: string): string[] => linksOf(steps).filter((l) => l.from === id).map((l) => l.to);
/** เดินจาก a ไปถึง b ได้ไหม */
function reaches(out: Map<string, string[]>, a: string, b: string): boolean {
  const seen = new Set<string>(), q = [a];
  while (q.length) { const x = q.pop()!; if (x === b) return true; if (seen.has(x)) continue; seen.add(x); q.push(...(out.get(x) ?? [])); }
  return false;
}
/** ตัดเส้นที่ใช้ไม่ได้ (ไม่มีปลายทาง/ซ้ำ/วนกลับ) + เรียงขั้นก่อนไว้ก่อน · เส้นเดียวตรง ๆ = next null ทั้งชุด */
export function tidySteps<T extends N>(steps: T[]): T[] {
  const out = new Map<string, string[]>(steps.map((s) => [s.id, []]));
  for (const l of linksOf(steps)) { const o = out.get(l.from)!; if (!o.includes(l.to) && !reaches(out, l.to, l.from)) o.push(l.to); }
  const left = [...steps], list: T[] = [], wait = new Map(steps.map((s) => [s.id, 0]));
  for (const o of out.values()) for (const to of o) wait.set(to, wait.get(to)! + 1);
  while (left.length) { const i = left.findIndex((s) => !wait.get(s.id)), [s] = left.splice(Math.max(0, i), 1); list.push(s); for (const to of out.get(s.id)!) wait.set(to, wait.get(to)! - 1); }
  const line = list.every((s, i) => { const o = out.get(s.id)!; return i === list.length - 1 ? !o.length : o.length === 1 && o[0] === list[i + 1].id; });
  return list.map((s) => { const next = line ? null : out.get(s.id)!; return JSON.stringify(next) === JSON.stringify(s.next) ? s : { ...s, next }; });
}
const open = <T extends N>(steps: T[]): T[] => { const l = linksOf(steps); return steps.map((s) => ({ ...s, next: l.filter((x) => x.from === s.id).map((x) => x.to) })); };

/** ต่อเส้น a → b · null = ต่อไม่ได้ (มีอยู่แล้ว หรือจะวนกลับ) */
export function connect<T extends N>(steps: T[], a: string, b: string): T[] | null {
  const l = open(steps); if (a === b || nextOf(l, a).includes(b) || reaches(new Map(l.map((s) => [s.id, s.next!])), b, a)) return null;
  return tidySteps(l.map((s) => (s.id === a ? { ...s, next: [...s.next!, b] } : s)));
}
export const disconnect = <T extends N>(steps: T[], a: string, b: string): T[] => tidySteps(open(steps).map((s) => (s.id === a ? { ...s, next: s.next!.filter((x) => x !== b) } : s)));
/** ใส่ขั้นใหม่: ต่อจาก after · แทรกบนเส้น between · ทำพร้อมกับ beside */
export function insertStep<T extends N>(steps: T[], s: T, at: { after: string } | { between: FlowLink } | { beside: string } | null): T[] {
  const l = open(steps), idx = (id: string) => l.findIndex((x) => x.id === id);
  if (!l.length || !at) return [...l, { ...s, next: [] }];
  if ("after" in at) { const i = idx(at.after); return tidySteps([...l.slice(0, i), { ...l[i], next: [s.id] }, { ...s, next: l[i].next }, ...l.slice(i + 1)]); }
  if ("between" in at) { const { from, to } = at.between, i = idx(from); return tidySteps([...l.slice(0, i), { ...l[i], next: l[i].next!.map((x) => (x === to ? s.id : x)) }, { ...s, next: [to] }, ...l.slice(i + 1)]); }
  const i = idx(at.beside), m = l.map((x) => (x.next!.includes(at.beside) ? { ...x, next: [...x.next!, s.id] } : x));
  return tidySteps([...m.slice(0, i + 1), { ...s, next: [...m[i].next!] }, ...m.slice(i + 1)]);
}
/** ลบขั้น = ขั้นก่อนหน้าต่อไปขั้นถัดไปแทน */
export function dropStep<T extends N>(steps: T[], id: string): T[] {
  const l = open(steps), gone = l.find((s) => s.id === id); if (!gone) return steps;
  const rest = l.filter((s) => s.id !== id).map((s) => ({ ...s, next: s.next!.filter((x) => x !== id) })), out = new Map(rest.map((s) => [s.id, s.next]));
  // มีทางอื่นไปถึงขั้นถัดไปอยู่แล้ว (ลบขั้นที่ทำคู่กัน) = ไม่ต้องเพิ่มเส้นลัด
  return tidySteps(rest.map((s) => (nextOf(l, s.id).includes(id) ? { ...s, next: [...s.next, ...gone.next!.filter((x) => !reaches(out, s.id, x))] } : s)) as T[]);
}
/** สลับลำดับงานของ 2 ขั้น */
export function swapSteps<T extends N>(steps: T[], a: string, b: string): T[] {
  const l = open(steps), A = l.find((s) => s.id === a), B = l.find((s) => s.id === b); if (!A || !B || a === b) return steps;
  const m = (x: string) => (x === a ? b : x === b ? a : x);
  return tidySteps(l.map((s) => { const who = s.id === a ? B : s.id === b ? A : s; return { ...who, next: s.next!.map(m) }; }));
}

export type FlowBoxPos = { col: number; row: number };
export type FlowBoard = { pos: Map<string, FlowBoxPos>; /** จุดที่เส้นยาวต้องผ่าน (ช่องว่างระหว่างกล่อง) */ lanes: Map<string, FlowBoxPos[]>; cols: number; rows: number };
export const linkKey = (l: FlowLink) => `${l.from}>${l.to}`;
/** วางกล่องบนกระดาน: คอลัมน์ = ลำดับก่อนหลัง · เส้นที่ข้ามคอลัมน์มีช่องของตัวเอง ไม่ลอดใต้กล่อง */
export function boardLayout(steps0: N[]): FlowBoard {
  const steps = tidySteps(steps0), links = linksOf(steps), col = new Map<string, number>();
  for (const s of steps) col.set(s.id, Math.max(0, ...links.filter((l) => l.to === s.id).map((l) => (col.get(l.from) ?? 0) + 1)));
  const cols = Math.max(0, ...col.values()) + 1, pos = new Map<string, FlowBoxPos>(), lanes = new Map<string, FlowBoxPos[]>(links.map((l) => [linkKey(l), []]));
  let rows = 1;
  for (let c = 0; c < cols; c++) {
    const used = new Set<number>(), cells = [
      ...steps.filter((s) => col.get(s.id) === c).map((s) => ({ want: Math.min(...links.filter((l) => l.to === s.id).map((l) => lanes.get(linkKey(l))!.slice(-1)[0]?.row ?? pos.get(l.from)!.row), Infinity), put: (row: number) => pos.set(s.id, { col: c, row }) })),
      ...links.filter((l) => col.get(l.from)! < c && col.get(l.to)! > c).map((l) => { const lane = lanes.get(linkKey(l))!; return { want: lane[lane.length - 1]?.row ?? pos.get(l.from)!.row + 0.5, put: (row: number) => lane.push({ col: c, row }) }; }),
    ].map((x) => ({ ...x, want: Number.isFinite(x.want) ? x.want : 0 })).sort((a, b) => a.want - b.want);
    for (const x of cells) { let r = Math.ceil(x.want); while (used.has(r)) r++; used.add(r); x.put(r); rows = Math.max(rows, r + 1); }
  }
  return { pos, lanes, cols, rows };
}
