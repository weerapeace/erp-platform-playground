"use client";
/**
 * ด่านกั้นของโหมดทดลองปฏิทินคอนเทนต์ — ฝั่งเบราว์เซอร์ · docs/content-trial.md (กติกา/ผลจำลอง = lib/content-trial)
 *
 *   เปิด = ตั้งธงในเครื่อง + โหลดหน้าใหม่ → ทุก apiFetch ของหน้าผ่าน intercept() ก่อน
 *   ออก  = เอาธงออก + โหลดหน้าใหม่ — ไม่มีการ "ปิดด่าน" กลางหน้า: หน้าที่เคยทดลองจะเขียนของจริงไม่ได้เลยจนกว่าจะโหลดใหม่
 *          (คำขอที่ค้างเบื้องหลังตอนกดออกจึงหลุดไปบันทึกจริงไม่ได้)
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { setApiInterceptor, type ApiSend } from "@/lib/api";
import { getLang, tr } from "@/lib/lang";
import { markDirty, triggerRefresh } from "@/lib/refresh-bus";
import { TRIAL_ON_KEY, TRIAL_STATE_KEY, emptyTrial, parseTrial, type TrialState } from "@/lib/content-trial-core";

// ตัวจำลอง (หนัก) โหลดเฉพาะตอนอยู่ในโหมดทดลอง · โหลดไม่สำเร็จ = คำขอล้ม ไม่มีทางหลุดไปของจริง
const engine = () => import("@/lib/content-trial");

// ── งานที่ลอง (ก้อนเดียว ตัวเดิมตลอด — ผู้จัดการคำขออ้างถึงตัวนี้) ──
const work: TrialState = emptyTrial();
let active = false;      // ด่านเปิดในหน้านี้แล้ว (เปิดแล้วไม่ปิดจนกว่าจะโหลดหน้าใหม่)
let storageFull = false;
let version = 0;
const subs = new Set<() => void>();
const bump = () => { version++; subs.forEach((f) => f()); };

function load() {
  let raw: string | null = null;
  try { raw = localStorage.getItem(TRIAL_STATE_KEY); } catch { /* เบราว์เซอร์ปิดที่เก็บ = อยู่ในหน่วยความจำอย่างเดียว */ }
  Object.assign(work, parseTrial(raw, Date.now()));
}
function save() {
  work.savedAt = Date.now();
  try { localStorage.setItem(TRIAL_STATE_KEY, JSON.stringify(work)); storageFull = false; } catch { storageFull = true; }
  bump();
}
const flagOn = () => { try { return localStorage.getItem(TRIAL_ON_KEY) === "1"; } catch { return false; } };

// ── รูปที่ใส่ตอนทดลอง → ย่อเก็บในเครื่อง ไม่อัปขึ้นคลัง ──
const IMG_MAX = 40;
async function shrink(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 560 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c.toDataURL("image/jpeg", 0.7);
}
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
async function trialUpload(fd: FormData): Promise<Response> {
  const f = fd.get("file");
  if (!(f instanceof File) || !f.type.startsWith("image/")) return reply({ error: tr("โหมดทดลองใส่ได้เฉพาะรูป (วิดีโอยังลองไม่ได้)", "Trial mode takes images only (no video yet)") }, 409);
  // นับรูปไม่ซ้ำ ทั้งในโพสต์และในดราฟต์แผน Mass (ทำสำเนาดราฟต์ = รูปเดิม)
  const keys = new Set([
    ...work.items.filter((x) => !x.deleted).flatMap((x) => x.attachments.map((a) => a.r2_key ?? "")),
    ...work.drafts.filter((d) => !d.deleted_at).flatMap((d) => [...(d.data.posts ?? []).flatMap((p) => p.photos ?? []), ...(d.data.sheetPhotos ?? [])].map((p) => p.key)),
  ].filter((k) => k.startsWith("data:")));
  if (keys.size >= IMG_MAX) return reply({ error: tr(`โหมดทดลองเก็บรูปได้ ${IMG_MAX} รูป — กด "ล้างที่ลอง" แล้วเริ่มใหม่`, `Trial mode keeps up to ${IMG_MAX} images — clear the trial first`) }, 409);
  try {
    const key = await shrink(f);
    return reply({ r2_key: key, url: key, file_name: f.name, content_type: "image/jpeg", size: Math.round(key.length * 0.75), size_bytes: Math.round(key.length * 0.75), error: null });
  } catch { return reply({ error: tr("เปิดรูปนี้ไม่ได้ ลองรูปอื่น", "Couldn't open this image — try another") }, 400); }
}

// ── ด่าน ── (งานทีละคำขอ เรียงคิว กันเขียนทับกัน)
let chain: Promise<unknown> = Promise.resolve();
async function intercept(input: string, init: RequestInit, send: ApiSend): Promise<Response> {
  const method = (init.method ?? "GET").toUpperCase();
  const u = new URL(input, window.location.origin);
  if (u.origin !== window.location.origin) return reply({ error: tr("โหมดทดลองไม่ส่งข้อมูลออกนอกระบบ", "Trial mode doesn't send data outside") }, 409);
  if (method === "POST" && u.pathname === "/api/admin/upload" && init.body instanceof FormData) return trialUpload(init.body);
  let body: Record<string, unknown> = {};
  if (typeof init.body === "string") { try { const j = JSON.parse(init.body) as unknown; if (j && typeof j === "object" && !Array.isArray(j)) body = j as Record<string, unknown>; } catch { /* ไม่ใช่ JSON = ตัวจำลองตัดสินจาก path */ } }
  const get = async (url: string) => { try { const r = await send(url); return r.ok ? (await r.json()) as Record<string, unknown> : null; } catch { return null; } };
  const jobsBefore = JSON.stringify(work.jobs.map((j) => j.status));
  const run = chain.then(async () => (await engine()).handleTrialRequest({ method, path: u.pathname.replace(/\/+$/, ""), query: u.searchParams, body }, work, { now: Date.now(), en: getLang() === "en", get }));
  chain = run.catch(() => undefined);
  const a = await run;
  if (a.pass) {
    if (jobsBefore !== JSON.stringify(work.jobs.map((j) => j.status))) save();
    const res = await send(a.url ?? input, init);
    if (!a.merge || !res.ok) return res;
    const j = await res.json().catch(() => null) as Record<string, unknown> | null;
    return j ? reply(a.merge(j), res.status) : reply({ error: tr("โหลดข้อมูลไม่สำเร็จ", "Couldn't load") }, 502);
  }
  if (a.wrote || jobsBefore !== JSON.stringify(work.jobs.map((j) => j.status))) save();
  if (a.wrote && method !== "GET") markDirty();
  return reply(a.body, a.status);
}

// หน้าโพสต์ของแอปจริง (Facebook/X ฯลฯ) ห้ามเปิดจากโหมดทดลอง — พนักงานอาจเผลอโพสต์จริงในนั้น
let blockedOpen: ((url: string) => void) | null = null;
function guardWindowOpen() {
  const real = window.open.bind(window);
  window.open = ((url?: string | URL, target?: string, features?: string) => {
    if (url) { try { if (new URL(String(url), window.location.href).origin !== window.location.origin) { blockedOpen?.(String(url)); return null; } } catch { return null; } }
    return real(url, target, features);
  }) as typeof window.open;
}

/** เปิดด่านถ้าธงเปิดอยู่ · คืน true = อยู่ในโหมดทดลอง · เรียกซ้ำได้ */
function resume(): boolean {
  if (typeof window === "undefined") return false;
  if (active) return true;
  if (!flagOn()) return false;
  active = true;
  load();
  setApiInterceptor(intercept);
  engine().catch(() => undefined);   // เตรียมไว้ก่อน
  guardWindowOpen();
  window.addEventListener("storage", (e) => { if (e.key === TRIAL_STATE_KEY) { load(); bump(); } });   // อีกแท็บแก้
  return true;
}
/** อยู่ในโหมดทดลองไหม (เรียกได้ทุกที่ในหน้า) */
export const isContentTrialOn = () => active;

export function enterTrial(): boolean {
  try { localStorage.setItem(TRIAL_ON_KEY, "1"); } catch { return false; }
  window.location.reload();
  return true;
}
export function exitTrial(): void {
  try { localStorage.removeItem(TRIAL_ON_KEY); } catch { return; }
  window.location.href = window.location.pathname;   // ตัด ?content=trial-… ทิ้ง · ปลายทางเดิม = โหลดหน้าใหม่
}

const refresh = () => { save(); triggerRefresh(); };
export const trialActions = {
  async sample(brand: { id: string; name: string; color?: string | null } | null) { const { addTrialSamples, removeTrialItems } = await engine(); const ids = addTrialSamples(work, Date.now(), brand); refresh(); return () => { removeTrialItems(work, ids); refresh(); }; },
  async runQueue() { const r = (await engine()).runTrialQueue(work, Date.now(), true); refresh(); return r; },
  setFail(on: boolean) { work.failMode = on; save(); },
  clear() { const old = JSON.stringify(work); Object.assign(work, emptyTrial()); refresh(); return () => { Object.assign(work, JSON.parse(old) as TrialState); refresh(); }; },
};

/** ใช้ที่หัวหน้าปฏิทิน (ก่อน hook โหลดข้อมูลตัวอื่น) — on = false ในรอบแรกเสมอให้ตรงกับที่เซิร์ฟเวอร์วาด */
export function useContentTrial(onBlockedOpen: (url: string) => void) {
  useState(resume);   // ต้องเปิดด่านก่อนคำขอแรกของหน้า
  const [on, setOn] = useState(false);
  useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => version, () => 0);
  useEffect(() => { blockedOpen = onBlockedOpen; });
  useEffect(() => {
    if (!active) return;
    leaving = null;
    setOn(true);
    const t = setTimeout(triggerRefresh, 0);   // มาจากหน้าอื่นในแอป = แคชเป็นข้อมูลจริงล้วน → โหลดใหม่ผ่านด่าน
    return () => {
      clearTimeout(t);
      // ออกจากปฏิทินไปหน้าอื่นโดยไม่ได้โหลดใหม่ → โหลดหน้านั้นใหม่ ให้กลับเป็นของจริงแบบสะอาด (ระหว่างรอด่านยังกั้นอยู่)
      const me = (leaving = {});
      setTimeout(() => { if (leaving === me) window.location.reload(); }, 60);
    };
  }, []);
  return { on, work, storageFull };
}
let leaving: object | null = null;
