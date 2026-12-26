/**
 * ตัวทำงานเบื้องหลังของ "นำเข้าโมเดล 3D" — อ่าน .glb + แกะชิ้นใน Web Worker หน้าจอไม่ค้าง (ไฟล์ 100MB ก็ได้)
 *   ส่ง { buf, opts } = อ่านไฟล์ใหม่ · ส่ง { opts } = แกะซ้ำจากไฟล์เดิม (เปลี่ยนขนาด/แนวเย็บ) · ตอบ { model } หรือ { error }
 *   สูตร: lib/model-to-pattern · ใช้ที่: model-import.tsx
 */
import { ModelReadError, modelToPattern, readGlb, type ModelOpts } from "@/lib/model-to-pattern";

type In = { id: number; buf?: ArrayBuffer; opts: ModelOpts };
const ctx = self as unknown as { postMessage: (m: unknown) => void; onmessage: ((e: MessageEvent<In>) => void) | null };
let raw: ReturnType<typeof readGlb> | null = null;
ctx.onmessage = (e) => {
  try {
    if (e.data.buf) raw = readGlb(e.data.buf);
    if (!raw) throw new ModelReadError("empty");
    ctx.postMessage({ id: e.data.id, model: modelToPattern(raw.meshes, raw.clo, e.data.opts) });
  } catch (err) { if (!(err instanceof ModelReadError)) console.error("[model.worker]", err); ctx.postMessage({ id: e.data.id, error: err instanceof ModelReadError ? err.code : "format" }); }
};
