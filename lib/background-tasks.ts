/**
 * background-tasks — งานที่วิ่งเบื้องหลัง + กล่องสถานะมุมจอ (ของกลาง)
 *   เรียก runBackgroundTask({ label, total, run }) → งานวิ่งต่อแม้ปิดโมดัล/เปลี่ยนหน้า
 *   <BackgroundTasksHost/> (mount ครั้งเดียวใน layout) จะโชว์ความคืบหน้าเป็นกล่องเล็กมุมขวาล่าง
 *   store แบบ module-level (ไม่ผูก React) → โค้ดที่ไหนก็ import ไปเรียกได้
 */
import { tr } from "@/lib/lang";

export type BgTaskStatus = "running" | "success" | "error";
/** ปุ่มบนกล่องตอนงานจบ (เช่น "เปิดอัลบั้ม") */
export type BgAction = { label: string; run: () => void };
export type BgTask = { id: string; label: string; done: number; total: number; status: BgTaskStatus; message?: string; unit?: string; action?: BgAction;
  /** ขั้นที่กำลังทำ (ข้อความสั้น เช่น "ส่งขึ้น Facebook") — แทน "กำลังทำ x/y" */
  step?: string;
  /** ไอคอนหัวกล่อง (ค่า Icon เช่น "i:brand-facebook") */
  icon?: string;
  startedAt: number;
  showElapsed?: boolean };

let _tasks: BgTask[] = [];
const _listeners = new Set<() => void>();
let _seq = 0;

const emit = () => { _listeners.forEach((l) => l()); };

export function subscribeBgTasks(listener: () => void): () => void {
  _listeners.add(listener);
  return () => { _listeners.delete(listener); };
}
export function getBgTasks(): BgTask[] { return _tasks; }
export function dismissBgTask(id: string): void { _tasks = _tasks.filter((t) => t.id !== id); emit(); }
/** มีงานที่ยังวิ่งอยู่ไหม (ใช้เตือนก่อนปิดแท็บ) */
export function hasRunningBgTasks(): boolean { return _tasks.some((t) => t.status === "running"); }

// เริ่มงานเบื้องหลัง — run รับ report(done,total?) ไว้อัปเดตความคืบหน้า · คืน {ok,fail,message} ตอนจบ
export function runBackgroundTask(opts: {
  label: string;
  total?: number;
  /** หน่วยต่อท้ายตัวเลขความคืบหน้า เช่น "MB" (ไม่ใส่ = นับเป็นรายการ) */
  unit?: string;
  /** จบแล้วค้างกล่องไว้จนผู้ใช้กดปิด (ค่าเริ่ม = หายเองใน 6 วิ / ผิดพลาด 15 วิ) — งานยาวที่คนมักสลับไปทำอย่างอื่น */
  keepOnDone?: boolean;
  /** ปุ่มบนกล่องตอนงานจบ */
  action?: BgAction;
  /** ผิดพลาดแล้วค้างกล่องไว้จนผู้ใช้กดปิด (เช่น มีปุ่ม "ลองใหม่") */
  keepOnError?: boolean;
  /** ปุ่มตอนผิดพลาด (เช่น "ลองใหม่") — ไม่ใส่ = ใช้ action */
  errorAction?: BgAction;
  /** ไอคอนหัวกล่อง (ค่า Icon) */
  icon?: string;
  /** โชว์เวลาที่ผ่านไประหว่างทำ (งานที่รู้แค่เป็นขั้น ไม่รู้ % จริง) */
  showElapsed?: boolean;
  /** report(done, total?, step?) — step = ข้อความขั้นที่กำลังทำ · ผลลัพธ์ใส่ action ได้ (เช่น "เปิดโพสต์" ที่รู้ลิงก์ตอนจบ) */
  run: (report: (done: number, total?: number, step?: string) => void) => Promise<{ ok?: number; fail?: number; message?: string; action?: BgAction } | void>;
}): void {
  const id = `bg-${++_seq}-${Date.now()}`;
  _tasks = [..._tasks, { id, label: opts.label, done: 0, total: opts.total ?? 0, status: "running", unit: opts.unit, icon: opts.icon, startedAt: Date.now(), showElapsed: opts.showElapsed }];
  emit();

  const patch = (p: Partial<BgTask>) => { _tasks = _tasks.map((t) => (t.id === id ? { ...t, ...p } : t)); emit(); };
  const report = (done: number, total?: number, step?: string) => patch({ done, ...(total != null ? { total } : {}), ...(step != null ? { step } : {}) });
  const autoDismiss = (ms: number, isError = false) => { if (isError ? (opts.keepOnError || opts.keepOnDone) : opts.keepOnDone) return; setTimeout(() => dismissBgTask(id), ms); };

  Promise.resolve()
    .then(() => opts.run(report))
    .then((res) => {
      const r = res || {};
      const fail = r.fail ?? 0;
      const doneCount = r.ok ?? _tasks.find((t) => t.id === id)?.total ?? 0;
      patch({
        status: fail ? "error" : "success",
        done: doneCount, total: doneCount + fail || doneCount,
        message: r.message ?? (fail ? tr(`สำเร็จ ${r.ok ?? 0} · ล้มเหลว ${fail}`, `${r.ok ?? 0} done · ${fail} failed`) : tr(`เสร็จแล้ว${r.ok != null ? ` ${r.ok} รายการ` : ""}`, `Done${r.ok != null ? `: ${r.ok} items` : ""}`)),
        action: r.action ?? (fail ? opts.errorAction ?? opts.action : opts.action),
      });
      autoDismiss(fail ? 15000 : 6000, !!fail);
    })
    .catch((e) => {
      patch({ status: "error", message: e instanceof Error ? e.message : tr("เกิดข้อผิดพลาด", "Something went wrong"), action: opts.errorAction ?? opts.action });
      autoDismiss(15000, true);
    });
}
