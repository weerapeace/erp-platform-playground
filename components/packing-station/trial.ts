"use client";

/**
 * 🧪 โหมดทดลองของสถานีแพ็ค — "ด่านเดียว" ฝั่งเบราว์เซอร์ (กติกา lib/packing-trial · docs/packing-station.md §14)
 *
 * packFetch(url, init) = ใช้แทน apiFetch ทุกจุดในสถานีแพ็ค
 *   โหมดปกติ → apiFetch ตรง ๆ (เหมือนเดิมทุกอย่าง)
 *   โหมดทดลอง → trialHandle() ตอบจากหน่วยความจำ · GET ที่ส่งต่อได้ไปอ่านของจริงแล้วปรับผล · การเขียนไม่มีทางหลุดไประบบ
 * คลิปซ้อม = trialClipStore (หน่วยความจำ · 10 คลิปล่าสุด · ออกจากโหมด = ลบทิ้ง) — ไม่แตะ IndexedDB/โฟลเดอร์
 * ป๊อปงานด่วนในกรอบนอก (urgent-api) อ่านธง sessionStorage TRIAL_FLAG_KEY แล้วรับทราบแค่ในเครื่อง
 * ออกจากโหมด / รีเฟรช / ปิดหน้า = ทิ้งทุกอย่าง (state อยู่แค่ในตัวแปรของหน้านี้)
 */
import { useSyncExternalStore } from "react";
import { apiFetch } from "@/lib/api";
import { getLang } from "@/lib/lang";
import {
  createTrialState, resetTrialState, trialHandle, TRIAL_CLIP_LIMIT, TRIAL_FLAG_KEY, TRIAL_LABELS_KEY,
  type TrialState, type TrialLookup,
} from "@/lib/packing-trial";
import type { ClipStore, LocalClip, LocalClipInfo } from "./clip-store";

let state: TrialState | null = null;
let version = 0;
const listeners = new Set<() => void>();
const emit = () => { version++; for (const l of listeners) l(); };

export const isPackTrial = (): boolean => state !== null;
export const packTrialState = (): TrialState | null => state;

const setFlag = (on: boolean) => {
  try { if (on) sessionStorage.setItem(TRIAL_FLAG_KEY, "1"); else sessionStorage.removeItem(TRIAL_FLAG_KEY); } catch { /* เบราว์เซอร์ปิดที่เก็บ — ไม่เป็นไร */ }
};

export function enterPackTrial(me: { id: string | null; name: string }, samples: TrialLookup[]) {
  state = createTrialState(me, samples);
  clips.clear();
  setFlag(true);
  emit();
}
/** ปุ่ม "เริ่มใหม่" — ล้างผลการซ้อม + คลิปซ้อม เก็บออเดอร์ตัวอย่างไว้ */
export function restartPackTrial() {
  if (!state) return;
  state = resetTrialState(state);
  clips.clear();
  emit();
}
/** ออกจากโหมด — ทิ้งทุกอย่าง (คลิปซ้อม · ใบปะหน้าตัวอย่าง · ธง) */
export function exitPackTrial() {
  state = null;
  clips.clear();
  setFlag(false);
  try { localStorage.removeItem(TRIAL_LABELS_KEY); } catch { /* ไม่เป็นไร */ }
  emit();
}
/** เปิดหน้าสถานีใหม่ (รีเฟรช) — หน่วยความจำว่างแล้ว ล้างธงที่อาจค้างจากรอบก่อน */
export function clearStaleTrialFlag() { if (!state) { setFlag(false); try { localStorage.removeItem(TRIAL_LABELS_KEY); } catch { /* ไม่เป็นไร */ } } }

/** ให้หน้าจอวาดใหม่ทุกครั้งที่ผลการซ้อมเปลี่ยน */
export function usePackTrial(): { on: boolean; state: TrialState | null; version: number } {
  const v = useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => version, () => 0);
  return { on: state !== null, state, version: v };
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** ใช้แทน apiFetch ทุกจุดในสถานีแพ็ค (ด่านเดียว) */
export async function packFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const s = state;
  if (!s) return apiFetch(input, init);
  const url = new URL(input, "http://x");
  const method = (init.method ?? "GET").toUpperCase();
  let body: Record<string, unknown> | null = null;
  if (typeof init.body === "string") { try { body = JSON.parse(init.body) as Record<string, unknown>; } catch { body = null; } }
  const r = trialHandle(s, { method, path: url.pathname, params: url.searchParams, body }, Date.now(), getLang());
  if (r.kind === "reply") {
    if (method !== "GET" && method !== "HEAD") emit();
    return json(r.status, r.json);
  }
  // ส่งต่อได้เฉพาะคำขออ่าน (กันซ้ำอีกชั้น — trialHandle ไม่เคยคืน pass ให้คำขอเขียน)
  if (method !== "GET" && method !== "HEAD") return json(409, { error: "trial", trial: true });
  const res = await apiFetch(input, init);
  if (!r.after) return res;
  const j = await res.json().catch(() => ({})) as Record<string, unknown>;
  return json(res.status, r.after(j, res.status));
}

// ── คลิปซ้อม (ข้อเสนอ 2): หน่วยความจำ · ย้อนดูได้ในแท็บคลิป · ออกจากโหมด = หาย ──
const clips = new Map<string, LocalClip>();
export const trialClipStore: ClipStore & { saveClip: (c: LocalClip) => Promise<string>; count: () => number } = {
  saveClip: async (c) => {
    clips.set(c.id, c);
    const extra = [...clips.values()].sort((a, b) => a.created_at.localeCompare(b.created_at)).slice(0, Math.max(0, clips.size - TRIAL_CLIP_LIMIT));
    for (const x of extra) clips.delete(x.id);
    return c.id;
  },
  getClip: async (id) => clips.get(id),
  deleteClip: async (id) => { clips.delete(id); return undefined; },
  listClips: async (): Promise<LocalClipInfo[]> => [...clips.values()]
    .map(({ video: _v, snapshot, ...rest }) => ({ ...rest, has_snapshot: !!snapshot }))
    .sort((a, b) => b.created_at.localeCompare(a.created_at)),
  count: () => clips.size,
};
