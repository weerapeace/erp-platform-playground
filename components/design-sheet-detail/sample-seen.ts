"use client";
/**
 * จำว่าใครเปิดดูใบงานไหน "ล่าสุดเมื่อไหร่" — ไว้ทำป้าย "SAMPLE +n" บนการ์ดบอร์ด (รูปที่ซิงค์เข้าหลังจากนั้น = ใหม่)
 * เก็บรายคนใน user-prefs `design_sample_seen` = { <sheet_id>: ISO เวลา } — ไม่มีตารางใหม่
 * ใช้โดย: ป๊อปใบงาน (sample-sync-box: เปิดแล้วจำ) · บอร์ด Design Dashboard (อ่านมานับป้าย)
 */
import { apiFetch } from "@/lib/api";

export const SAMPLE_SEEN_PREF = "design_sample_seen";
const MAX_KEYS = 400;   // กันก้อนโตเรื่อย ๆ — เก็บใบที่เปิดล่าสุด 400 ใบ

let cache: Record<string, string> | null = null;
const listeners = new Set<(m: Record<string, string>) => void>();

export async function loadSampleSeen(): Promise<Record<string, string>> {
  if (cache) return cache;
  try {
    const j = await (await apiFetch(`/api/user-prefs?key=${SAMPLE_SEEN_PREF}`)).json() as { value?: unknown };
    const v = j?.value;
    cache = v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, x]) => typeof x === "string")) as Record<string, string> : {};
  } catch { cache = {}; }
  return cache;
}

/** ฟังค่าที่เปลี่ยน (บอร์ดเอาป้ายออกทันทีหลังเปิดใบงาน) */
export function onSampleSeen(fn: (m: Record<string, string>) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export async function markSampleSeen(sheetId: string): Promise<void> {
  const cur = await loadSampleSeen();
  const next = { ...cur, [sheetId]: new Date().toISOString() };
  const keys = Object.keys(next);
  if (keys.length > MAX_KEYS) keys.sort((a, b) => next[a].localeCompare(next[b])).slice(0, keys.length - MAX_KEYS).forEach((k) => delete next[k]);
  cache = next;
  listeners.forEach((fn) => fn(next));
  void apiFetch("/api/user-prefs", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: SAMPLE_SEEN_PREF, value: next }) }).catch(() => {});
}
