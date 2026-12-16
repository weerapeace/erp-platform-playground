/**
 * โหมดทดลองนับ — ตัวจดเหตุการณ์ฝั่งหน้าจอ (lib/stock-count-trial)
 *   trialLog(countId, isTrial, kind, { code, loc }) — รอบจริง = ไม่ทำอะไร
 *   รวมส่งเป็นชุดทุก ~3 วินาที (หรือครบ 30 รายการ / ปิดหน้า) → POST /api/inventory/count/trial { action: "log" }
 *   ส่งไม่สำเร็จ = ทิ้ง (เป็นตัวเลขสถิติ ไม่ใช่ข้อมูลนับ — การนับจริงไม่กระทบ)
 */
import { apiFetch } from "@/lib/api";
import type { TrialEvent, TrialEventKind } from "@/lib/stock-count-trial";

const buf = new Map<string, TrialEvent[]>();
let timer: ReturnType<typeof setTimeout> | null = null;

function flush(useBeacon = false) {
  timer = null;
  for (const [countId, events] of buf) {
    buf.delete(countId);
    if (!events.length) continue;
    const body = JSON.stringify({ action: "log", count_id: countId, events });
    if (useBeacon) { void apiFetch("/api/inventory/count/trial", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => null); continue; }
    void apiFetch("/api/inventory/count/trial", { method: "POST", headers: { "Content-Type": "application/json" }, body }).catch(() => null);
  }
}

if (typeof window !== "undefined") window.addEventListener("pagehide", () => flush(true));

export function trialLog(countId: string, isTrial: boolean | null | undefined, k: TrialEventKind, extra: { code?: string | null; loc?: string | null } = {}) {
  if (!isTrial || !countId) return;
  const list = buf.get(countId) ?? [];
  list.push({ k, code: extra.code ?? null, loc: extra.loc ?? null, at: new Date().toISOString() });
  buf.set(countId, list);
  if (list.length >= 30) { if (timer) clearTimeout(timer); flush(); return; }
  if (!timer) timer = setTimeout(() => flush(), 3000);
}

/** รอบไหนเป็นรอบทดลอง (หน้านับตั้งค่าตอนโหลดรอบ) — ให้ส่วนที่เขียนข้อมูลสินค้าจริง (อัปเดต SKU หลัก) เช็กได้โดยไม่ต้องส่งต่อกันหลายชั้น */
const trialRounds = new Set<string>();
export function markTrialRound(countId: string, isTrial: boolean | null | undefined) { if (isTrial) trialRounds.add(countId); else trialRounds.delete(countId); }
export function isTrialRound(countId: string | null | undefined): boolean { return !!countId && trialRounds.has(countId); }
