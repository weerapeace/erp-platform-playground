/**
 * 📱↔💻 มือถือเป็นเครื่องยิงของคอม (แบบ A · เจ้าของเลือก 2026-12-16) + แบบการใช้มือถือ 3 แบบ
 *   A "pair"   = มือถือยิง (กล้อง/เครื่องยิงบลูทูธ) ส่งรหัสไปคอมที่จับคู่ · คอมอัดคลิปด้วยกล้องคอม
 *   B "camera" = มือถือแพ็คเอง ใช้กล้องอ่านบาร์โค้ดอย่างเดียว ไม่อัดคลิป
 *   C "gun"    = มือถือแพ็คเอง + เครื่องยิงบลูทูธ · กล้องมือถืออัดคลิป
 * ท่อส่ง: Supabase Realtime Broadcast ห้องสาธารณะชื่อลับ (สุ่ม 128 บิต แบบเดียวกับจอทีวี) — ไม่มีชื่อห้อง = ส่งไม่ได้
 *   มือถือส่งแค่ "รหัสที่ยิง" กับ "คำสั่งปุ่ม" → คอมเป็นคนเรียก API ด้วยสิทธิ์ของคอมเอง (ไม่มีการบันทึกจากมือถือตรง ๆ)
 * จำการจับคู่ทั้งวัน (วันไทย) · ข้ามวัน = ต้องจับคู่ใหม่
 */

export type PhoneMode = "" | "gun" | "pair" | "camera";
export const PHONE_MODES: Exclude<PhoneMode, "">[] = ["gun", "pair", "camera"];
export const isPhoneMode = (v: unknown): v is PhoneMode => v === "" || PHONE_MODES.includes(v as Exclude<PhoneMode, "">);

/** ค่ากล้องตามแบบ: อัดคลิปไหม · อ่านบาร์โค้ดจากกล้องไหม */
export function modeCamera(m: PhoneMode): { record: boolean; camScan: boolean } | null {
  if (m === "gun") return { record: true, camScan: false };
  if (m === "camera") return { record: false, camScan: true };
  if (m === "pair") return { record: false, camScan: false };   // จอมือถือแบบ A ใช้ตัวอ่านกล้องของ ScanInput เอง
  return null;
}

// ── ห้อง ──
export const REMOTE_TOPIC_PREFIX = "pack-remote:";
const CH_RE = /^[a-f0-9]{32}$/;
export const isChannelId = (v: unknown): v is string => typeof v === "string" && CH_RE.test(v);
export function newChannelId(rand: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  return [...rand(16)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export const remoteTopic = (ch: string) => `${REMOTE_TOPIC_PREFIX}${ch}`;
/** ลิงก์ใน QR — เปิดด้วยกล้องมือถือ หรือสแกนในหน้าแพ็คก็ได้ */
export const pairUrl = (origin: string, ch: string) => `${origin.replace(/\/$/, "")}/packing?pair=${ch}`;
/** อ่านรหัสห้องจากสิ่งที่สแกน/วางมา (ลิงก์เต็ม หรือรหัสห้องเปล่า ๆ) */
export function parsePairCode(text: string): string | null {
  const s = text.trim();
  if (isChannelId(s.toLowerCase())) return s.toLowerCase();
  const m = s.match(/[?&]pair=([a-fA-F0-9]{32})\b/);
  return m ? m[1].toLowerCase() : null;
}

// ── จำทั้งวัน ──
export type SavedPair = { ch: string; day: string };
/** วันไทย YYYY-MM-DD */
export const bkkToday = (now: number = Date.now()) => new Date(now + 7 * 3600_000).toISOString().slice(0, 10);
export function readPair(raw: string | null, now: number = Date.now()): string | null {
  try {
    const v = raw ? (JSON.parse(raw) as Partial<SavedPair>) : null;
    return v && isChannelId(v.ch) && v.day === bkkToday(now) ? v.ch : null;
  } catch { return null; }
}
export const writePair = (ch: string, now: number = Date.now()) => JSON.stringify({ ch, day: bkkToday(now) } satisfies SavedPair);

// ── ข้อความในห้อง ──
export type RemoteCmd = "done" | "defect" | "problem" | "undo";
export const REMOTE_CMDS: RemoteCmd[] = ["done", "defect", "problem", "undo"];
export type RemoteLine = { code: string; name: string; n: number; qty: number };
/** คอม → มือถือ: สถานะออเดอร์ที่กำลังแพ็ค (ส่งทุกครั้งที่เปลี่ยน + ทุก 5 วิ เป็นสัญญาณว่าคอมยังอยู่) */
export type RemoteState = {
  station: string; order_no: string | null; box: string | null;
  lines: RemoteLine[]; done: number; total: number;
  flash: { tone: "ok" | "error" | "warn" | "info"; text: string } | null;
  at: number;
};
export const PC_STALE_MS = 15_000;     // คอมเงียบเกินนี้ = หลุด
export const PHONE_STALE_MS = 25_000;  // มือถือเงียบเกินนี้ = ไม่ได้เชื่อม
export const isStale = (at: number | null | undefined, now: number, ms: number) => !at || now - at > ms;

/** กรองข้อความที่มาจากห้อง (ข้อมูลจากภายนอก — ตรวจก่อนใช้) */
export function cleanScan(p: unknown): string | null {
  const c = (p as { code?: unknown } | null)?.code;
  return typeof c === "string" && c.trim().length > 0 && c.length <= 200 ? c.trim() : null;
}
export function cleanCmd(p: unknown): RemoteCmd | null {
  const c = (p as { cmd?: unknown } | null)?.cmd;
  return REMOTE_CMDS.includes(c as RemoteCmd) ? (c as RemoteCmd) : null;
}

// ── แบบ C: ป้ายเครื่องยิง + ทดสอบรายวัน ──
export const GUN_FRESH_MS = 120_000;
export type GunBadge = { tone: "ok" | "idle"; sec: number | null };
export function gunBadge(lastScanAt: number | null, now: number): GunBadge {
  if (!lastScanAt) return { tone: "idle", sec: null };
  const sec = Math.max(0, Math.round((now - lastScanAt) / 1000));
  return { tone: now - lastScanAt <= GUN_FRESH_MS ? "ok" : "idle", sec };
}
export const needsGunTest = (savedDay: string | null, now: number = Date.now()) => savedDay !== bkkToday(now);
