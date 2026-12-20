/**
 * 📦 Box Studio — ตัวทำงานเบื้องหลังของ "จัดลงแผ่น" (หน้าจอไม่ค้าง · ยกเลิก = terminate())
 *   ตัววางจริงเป็นของกลาง (lib/pattern-nest · lib/fabric-nest) เรียกผ่าน lib/box-nesting (planDie / planMixed) — ไฟล์นี้แค่รับ-ส่งข้อความ
 *   รับ { kind: "plan", parts, opts, mode }                → { type: "done", result: BoxNestSummary }
 *   รับ { kind: "compare", parts, opts, sizes: [{id,w,h}] } → { type: "row", id, result } ทีละขนาด แล้ว { type: "done" }  (เทียบใช้ "บล็อกเดียว" เสมอ)
 *   ระหว่างทาง { type: "progress", n }
 */
import { planDie, planMixed, type BoxNestOpts, type NestMode } from "@/lib/box-nesting";
import type { Part } from "@/lib/box-studio";

type Msg =
  | { kind: "plan"; parts: Part[]; opts: BoxNestOpts; mode: NestMode }
  | { kind: "compare"; parts: Part[]; opts: BoxNestOpts; sizes: { id: string; w: number; h: number }[] };
type Ctx = { postMessage: (m: unknown) => void; onmessage: ((e: MessageEvent<Msg>) => void) | null };
const ctx = self as unknown as Ctx;

ctx.onmessage = (e) => {
  const m = e.data;
  try {
    const g = { parts: m.parts };
    if (m.kind === "plan") {
      const result = m.mode === "die" ? planDie(g, m.opts, (n) => ctx.postMessage({ type: "progress", n })) : planMixed(g, m.opts);
      ctx.postMessage({ type: "done", result });
      return;
    }
    for (const s of m.sizes) {
      const o = { ...m.opts, sheetW: s.w, sheetH: s.h };
      ctx.postMessage({ type: "row", id: s.id, result: planDie(g, o, undefined, undefined, false) });
    }
    ctx.postMessage({ type: "done" });
  } catch (err) {
    ctx.postMessage({ type: "error", message: err instanceof Error ? err.message : String(err) });
  }
};
