/**
 * Vector Editor — แกน Undo/Redo (เซสชัน 2 · สเปก 19.2) — ทุกการแก้ไขในตัวแก้ไขต้องผ่านที่นี่ที่เดียว
 *   คำสั่ง (Command) = { label, do, undo } · run() = ทำ + จด · undo()/redo() ย้อน/ทำซ้ำ · เก็บได้ 300 ก้าว
 *   คำสั่งติดกันที่ mergeKey เดียวกันภายใน 1 วินาที (เช่น กดลูกศรขยับทีละนิด) = รวมเป็นก้าวเดียว
 *   batch(label, fn) = หลายคำสั่งย่อยรวมเป็น 1 ก้าว (เช่น "แสดงทั้งหมด" ที่แก้หลายชิ้น)
 *   subscribe() = ให้หน้าจอวาดปุ่ม ย้อน/ทำซ้ำ ใหม่ · แผงประวัติ (เซสชัน 5) อ่าน entries() ได้
 *
 * ทำไมไม่ต่อยอด lib/use-step-history (ตามที่แผนเขียนไว้): ตัวนั้นคือ "ปุ่ม Back ของเบราว์เซอร์ย้อนทีละก้าวการเดินในหน้า"
 *   (จดลง history ของเบราว์เซอร์) — ถ้าเอา Undo ไปใส่ กด Back แล้วงานที่แก้จะหาย/ย้อนผิด จึงแยกเป็นแกนคำสั่งของตัวแก้ไขเอง
 *   (ค้นทะเบียนของกลางแล้ว ไม่มีตัวจัดการ Undo กลาง — แต่ละกระดานเขียนเอง · ตัวนี้เขียนแบบไม่ผูก React ให้ยกเป็นของกลางได้ทีหลัง)
 * ใช้ที่: app/design/vector/[id]/editor-view.tsx · เทสต์ lib/__tests__/vector-editor-core.test.ts
 */

export type Command = {
  /** ชื่อก้าวเป็นภาษาคน เช่น "ย้ายชิ้น" "ซ่อน 3 ชิ้น" (โชว์ในปุ่ม/แผงประวัติ) */
  label: string;
  do: () => void;
  undo: () => void;
  /** คำสั่งชนิดเดียวกันติดกันรวมเป็นก้าวเดียว (เช่น "nudge:v1-2,v1-3") */
  mergeKey?: string;
};
type Entry = Command & { at: number; id: number };
let entrySeq = 0;

export const HISTORY_LIMIT = 300;
const MERGE_MS = 1000;

export class CommandHistory {
  private done: Entry[] = [];
  private undone: Entry[] = [];
  private subs = new Set<() => void>();
  private batching: Command[] | null = null;
  /** เพิ่มทุกครั้งที่ประวัติเปลี่ยน (ใช้เป็นตัวบอกให้วาดใหม่) */
  version = 0;
  constructor(private limit = HISTORY_LIMIT, private now: () => number = () => Date.now()) {}

  /** ทำคำสั่ง + จดเป็นก้าวใหม่ (ล้างรายการ "ทำซ้ำ") */
  run(cmd: Command): void {
    cmd.do();
    this.record(cmd);
  }
  /** จดคำสั่งที่ทำไปแล้ว (เช่น ลากเสร็จแล้วค่อยจด) */
  record(cmd: Command): void {
    if (this.batching) { this.batching.push(cmd); return; }
    const t = this.now();
    const last = this.done[this.done.length - 1];
    if (cmd.mergeKey && last && last.mergeKey === cmd.mergeKey && t - last.at < MERGE_MS) {
      const firstUndo = last.undo;
      this.done[this.done.length - 1] = { ...cmd, undo: firstUndo, at: t, id: ++entrySeq };
    } else {
      this.done.push({ ...cmd, at: t, id: ++entrySeq });
      if (this.done.length > this.limit) this.done.splice(0, this.done.length - this.limit);
    }
    this.undone = [];
    this.emit();
  }
  /** หลายคำสั่งใน fn รวมเป็นก้าวเดียว (ย้อนกลับเรียงจากหลังไปหน้า) */
  batch(label: string, fn: () => void, mergeKey?: string): void {
    if (this.batching) { fn(); return; }
    const list: Command[] = [];
    this.batching = list;
    try { fn(); } finally { this.batching = null; }
    if (!list.length) return;
    if (list.length === 1) { this.record({ ...list[0], label, mergeKey: mergeKey ?? list[0].mergeKey }); return; }
    this.record({ label, mergeKey, do: () => list.forEach((c) => c.do()), undo: () => [...list].reverse().forEach((c) => c.undo()) });
  }
  undo(): Command | null {
    const e = this.done.pop();
    if (!e) return null;
    e.undo();
    this.undone.push(e);
    this.emit();
    return e;
  }
  redo(): Command | null {
    const e = this.undone.pop();
    if (!e) return null;
    e.do();
    this.done.push({ ...e, at: this.now() });
    this.emit();
    return e;
  }
  get canUndo() { return this.done.length > 0; }
  get canRedo() { return this.undone.length > 0; }
  get undoLabel() { return this.done[this.done.length - 1]?.label ?? null; }
  get redoLabel() { return this.undone[this.undone.length - 1]?.label ?? null; }
  /** จำนวนก้าวที่ทำไปแล้ว (0 = ยังไม่แก้อะไร/ย้อนจนสุด) */
  get depth() { return this.done.length; }
  entries(): { label: string; at: number; id: number }[] { return this.done.map((e) => ({ label: e.label, at: e.at, id: e.id })); }
  /** รหัสก้าวล่าสุด (null = ยังไม่ได้แก้) — จำตอนบันทึกไว้เทียบว่ามีงานค้างไหม */
  get topId(): number | null { return this.done[this.done.length - 1]?.id ?? null; }
  /** ก้าวที่ย้อนไปแล้ว (ทำซ้ำได้) — ตัวแรก = ก้าวถัดไปที่ทำซ้ำ (แผงประวัติ เซสชัน 5) */
  undoneEntries(): { label: string; at: number; id: number }[] { return [...this.undone].reverse().map((e) => ({ label: e.label, at: e.at, id: e.id })); }
  /** กระโดดไปที่ก้าวที่ depth (0 = ก่อนแก้อะไร) — ย้อน/ทำซ้ำทีละก้าวจนถึง */
  jumpTo(depth: number): void {
    const target = Math.max(0, Math.min(depth, this.done.length + this.undone.length));
    while (this.done.length > target) if (!this.undo()) break;
    while (this.done.length < target) if (!this.redo()) break;
  }
  clear(): void { this.done = []; this.undone = []; this.emit(); }
  subscribe(fn: () => void): () => void { this.subs.add(fn); return () => { this.subs.delete(fn); }; }
  private emit() { this.version++; for (const fn of this.subs) fn(); }
}
