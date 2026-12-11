"use client";
/**
 * คลังโมเดล 3D กลาง — รูปตัวอย่างอัตโนมัติ (เจ้าของขอ 2026-12-11: "มันไม่โชว์พรีวิวอ่ะอยากให้มันโชว์ด้วย")
 *   - โมเดลที่ยังไม่มีรูป (เช่น ย้ายมาจากแอปจัดร้าน) → วาดในเบราว์เซอร์ "ทีละตัว" เฉพาะการ์ดที่โผล่ในจอ แล้วบันทึกเก็บ (ครั้งหน้าไม่วาดซ้ำ)
 *   - รูปเดิมโหลดไม่ขึ้น (ไฟล์หาย/ลิงก์เสีย) → วาดใหม่แทน
 *   - regenerateThumb() = ปุ่ม "สร้างรูปตัวอย่างใหม่" (ย้อนกลับได้ = ส่ง thumb_ref เดิมกลับ)
 *   - คนที่ไม่มีสิทธิ์อัป → เห็นรูปที่วาดในเครื่องตัวเอง แต่ไม่บันทึก
 * ใช้ที่: card.tsx (หน้าคลัง + ป๊อปอัปเลือกโมเดล) · หมวด "โมเดลของฉัน" ในคลัง 3D (library-panel) · detail-modal
 */
import { useEffect, useState, useSyncExternalStore, type RefObject } from "react";
import { M3D_STORAGE, type Model3d } from "@/lib/models3d";
import { loadGltfLoader, type Three } from "@/lib/three-loader";
import { tr } from "@/lib/lang";
import { invalidateModels3d, m3dCall, signRefs } from "./shared";

export type ThumbModel = Pick<Model3d, "id" | "model_ref" | "thumb_ref">;
export type ThumbState = { status: "queued" | "loading" | "done" | "error"; url?: string; reason?: string; saved?: string | null };

const states = new Map<string, ThumbState>();
const subs = new Set<() => void>();
let version = 0;
const emit = () => { version++; for (const f of subs) f(); };
const set = (id: string, s: ThumbState) => { states.set(id, s); emit(); };

type Job = { m: ThumbModel; save: boolean; force: boolean; done: (s: ThumbState) => void };
const queue: Job[] = [];
let running = false;
// ตัววาด + ตัวอัปโหลด โหลดตอนต้องวาดจริงเท่านั้น (หน้าคลัง 3D ไม่หนักขึ้น)
let shooter: { T: Three; s: { shot: (obj: Three) => Promise<Blob | null>; dispose: () => void } } | null = null;

function disposeObj(obj: Three) {
  obj.traverse?.((o: Three) => {
    o.geometry?.dispose?.();
    for (const mat of [o.material].flat().filter(Boolean)) {
      for (const k of Object.keys(mat)) { const v = mat[k]; if (v && typeof v === "object" && v.isTexture) v.dispose(); }
      mat.dispose?.();
    }
  });
}

async function render(m: ThumbModel): Promise<Blob> {
  const url = (await signRefs([m.model_ref]))[m.model_ref];
  if (!url) throw new Error(tr("เปิดไฟล์โมเดลไม่ได้ (ไฟล์หายหรือไม่มีสิทธิ์)", "Can't open the model file (missing or no access)"));
  let T: Three;
  try { T = await loadGltfLoader(); } catch { throw new Error(tr("โหลดตัววาด 3D ไม่ได้ ลองใหม่อีกครั้ง", "Couldn't load the 3D engine, try again")); }
  let obj: Three;
  try { obj = (await new Promise<Three>((res, rej) => new T.GLTFLoader().load(url, res, undefined, rej))).scene; }
  catch { throw new Error(tr("อ่านไฟล์โมเดลไม่ได้ (ไฟล์เสีย?)", "Can't read the model file (damaged?)")); }
  try {
    if (!shooter || shooter.T !== T) { const { makeThumbnailer } = await import("@/lib/model3d-split"); shooter?.s.dispose(); shooter = { T, s: makeThumbnailer(T) }; }
    const blob = await shooter.s.shot(obj);
    if (!blob) throw new Error("blank");
    return blob;
  } catch { throw new Error(tr("เครื่องนี้วาดภาพ 3D ไม่ได้", "This device can't draw 3D")); }
  finally { disposeObj(obj); }
}

async function pump() {
  if (running) return;
  running = true;
  try {
    while (queue.length) {
      const job = queue.shift()!;
      const { m } = job;
      set(m.id, { status: "loading" });
      let out: ThumbState;
      try {
        const blob = await render(m);
        const url = URL.createObjectURL(blob);
        out = { status: "done", url };
        if (job.save) {
          try {
            const ext = blob.type === "image/webp" ? "webp" : "png";
            const { uploadFileByRule } = await import("@/lib/file-upload");
            const ref = await uploadFileByRule({ category: M3D_STORAGE, r2Folder: M3D_STORAGE, file: new File([blob], `thumb-${m.id.slice(0, 8)}.${ext}`, { type: blob.type }) });
            const r = await m3dCall<Model3d>(`/api/models3d/${m.id}`, "PATCH", { thumb_ref: ref });
            if (r.error) out = { ...out, reason: r.error }; else { out = { ...out, saved: ref }; invalidateModels3d(); }
          } catch { out = { ...out, reason: tr("บันทึกรูปไม่ได้ (เห็นเฉพาะเครื่องนี้)", "Couldn't save the preview (this device only)") }; }
        }
      } catch (e) {
        out = { status: "error", reason: e instanceof Error ? e.message : tr("สร้างรูปไม่ได้", "Couldn't make a preview") };
      }
      set(m.id, out);
      job.done(out);
      await new Promise((r) => setTimeout(r, 30));   // เว้นจังหวะให้หน้าเลื่อนลื่น
    }
  } finally {
    running = false;
    shooter?.s.dispose(); shooter = null;
  }
}

/** ขอรูปตัวอย่าง (เข้าคิวทีละตัว) · force = วาดใหม่แม้เคยวาดแล้ว */
export function ensureThumb(m: ThumbModel, opts: { save: boolean; force?: boolean }): Promise<ThumbState> {
  const cur = states.get(m.id);
  if (!opts.force && cur && cur.status !== "error") return Promise.resolve(cur);
  if (opts.force) { const i = queue.findIndex((j) => j.m.id === m.id); if (i >= 0) queue.splice(i, 1); }
  return new Promise((done) => {
    set(m.id, { status: "queued" });
    queue.push({ m, save: opts.save, force: !!opts.force, done });
    void pump();
  });
}

/** ปุ่ม "สร้างรูปตัวอย่างใหม่" — คืน thumb_ref ใหม่ (null = ไม่สำเร็จ) + เหตุผล */
export async function regenerateThumb(m: ThumbModel): Promise<{ ref: string | null; reason?: string }> {
  const s = await ensureThumb(m, { save: true, force: true });
  return { ref: s.saved ?? null, reason: s.reason };
}
/** ย้อนกลับรูปตัวอย่าง (ใช้กับปุ่มย้อนกลับในแจ้งผล) */
export async function restoreThumb(m: ThumbModel, oldRef: string | null): Promise<boolean> {
  const r = await m3dCall<Model3d>(`/api/models3d/${m.id}`, "PATCH", { thumb_ref: oldRef ?? "" });
  states.delete(m.id); emit(); invalidateModels3d();
  return !r.error;
}

function useThumbStore(id: string): ThumbState | undefined {
  useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => version, () => 0);
  return states.get(id);
}

/** รูปตัวอย่างของการ์ด: มีรูปเก็บไว้ = ใช้ลิงก์นั้น · ไม่มี/โหลดไม่ขึ้น = วาดให้ตอนการ์ดโผล่ในจอ
 *  signed = ลิงก์รูปที่หน้าแม่ขอมาแล้ว (undefined = ยังขออยู่) · save = มีสิทธิ์บันทึกรูปไหม */
export function useModelThumb(m: ThumbModel, signed: string | null | undefined, el: RefObject<Element | null>, save: boolean): { url: string | null; state: ThumbState["status"] | "idle"; reason?: string; onImgError: () => void } {
  const st = useThumbStore(m.id);
  const [broken, setBroken] = useState(false);
  const [seen, setSeen] = useState(false);
  const need = !st && ((!m.thumb_ref) || broken || (m.thumb_ref && signed === null));
  useEffect(() => {
    if (!need || seen) return;
    const node = el.current; if (!node) return;
    if (typeof IntersectionObserver === "undefined") { setSeen(true); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setSeen(true); io.disconnect(); } }, { rootMargin: "120px" });
    io.observe(node);
    return () => io.disconnect();
  }, [need, seen, el]);
  useEffect(() => { if (need && seen) void ensureThumb(m, { save }); }, [need, seen, m, save]);
  if (st?.url) return { url: st.url, state: "done", reason: st.reason, onImgError: () => {} };
  if (st) return { url: null, state: st.status, reason: st.reason, onImgError: () => {} };
  return { url: !broken && m.thumb_ref ? signed ?? null : null, state: "idle", onImgError: () => setBroken(true) };
}
