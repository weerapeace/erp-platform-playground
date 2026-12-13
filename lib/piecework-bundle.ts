/**
 * ชุดงานพร้อมเบิก (QR ชุดงาน) + บัตรพนักงาน — ตรรกะล้วน (ไม่มี React / ไม่ยิง API) แยกไว้ให้เทสต์ได้
 *   เจ้าของเลือก 2026-12-13: แบบ A (สแกนชุด → แตะบัตร → ส่งเลย) + ข้อเสนอ 1 แบ่งชุดอัตโนมัติ · 2 เบิกต่อคนเดิม · 3 เสียง+สี · 4 ป้าย QR ตัวใหญ่ · 6 หัวหน้าเบิกแทนทีม
 *   ชุด = ใบสั่งผลิต + งาน (1 งานหรือหลายขั้น) + จำนวน · รหัส PWB-0001 (ตาราง piecework_bundles)
 *   เบิก = สร้างแถว mo_piecework "รอหัวหน้ายืนยัน" (batch_id = claim_batch_id ของชุด)
 *   สถานะชุดดูจากแถวที่ยังใช้อยู่ของ claim_batch_id → หัวหน้าปัดตก = ชุดกลับมาเบิกได้เอง ไม่ต้องตามแก้
 */

export const PW_BUNDLE_CODE_RE = /^PWB-\d+$/i;
export const PW_BUNDLE_MAX_COUNT = 60;      // แบ่งได้สูงสุดกี่ชุดต่อครั้ง (กันพิมพ์ผิดแล้วได้ 500 ป้าย)

export type PwBundleJob = { job_id: string | null; job_name: string };
/** สถานะชุด: open = รอเบิก · awaiting = เบิกแล้วรอหัวหน้ายืนยัน · working = ยืนยันแล้วกำลังทำ · done = รับคืนแล้ว */
export type PwBundleState = "open" | "awaiting" | "working" | "done";

export type PwBundle = {
  id: string; code: string; group_id: string; mo_no: string; jobs: PwBundleJob[]; qty: number; seq: number; total: number; note: string | null;
  state: PwBundleState; claimed_name: string | null; claimed_at: string | null; claimed_leader_name: string | null;
  deleted_at: string | null; created_at: string;
  product_name?: string | null; product_sku?: string | null; image_url?: string | null;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * แบ่งจำนวนรวมเป็นชุด (ข้อเสนอ 1) — 200 ชุดละ 50 → [50,50,50,50] · 210 ชุดละ 50 → [50,50,50,50,10]
 * ชุดละ ≤ 0 หรือ ≥ รวม = ชุดเดียว · เกินเพดานจำนวนชุด = คืน [] (ให้ผู้เรียกบอกผู้ใช้)
 */
export function pwSplitBundles(total: number, perBundle: number): number[] {
  const t = r2(Number(total) || 0);
  if (!(t > 0)) return [];
  const per = r2(Number(perBundle) || 0);
  if (!(per > 0) || per >= t) return [t];
  const full = Math.floor(t / per + 1e-9);
  const rest = r2(t - full * per);
  const count = full + (rest > 0 ? 1 : 0);
  if (count > PW_BUNDLE_MAX_COUNT) return [];
  const out = Array.from({ length: full }, () => per);
  if (rest > 0) out.push(rest);
  return out;
}

/** รหัสชุดถัดไป n ตัว — ["PWB-0007"] , 3 → ["PWB-0008","PWB-0009","PWB-0010"] */
export function pwNextBundleCodes(existing: (string | null | undefined)[], n: number): string[] {
  const max = existing.reduce<number>((m, c) => (c && PW_BUNDLE_CODE_RE.test(c.trim()) ? Math.max(m, Number(c.trim().split("-")[1]) || 0) : m), 0);
  return Array.from({ length: Math.max(0, n) }, (_, i) => `PWB-${String(max + 1 + i).padStart(4, "0")}`);
}

/** สถานะชุดจากแถว mo_piecework ของการเบิกล่าสุด (เฉพาะแถวที่ยังใช้อยู่) — ไม่มีแถว / ถูกปัดตกหมด = รอเบิก */
export function pwBundleState(rows: { status?: string | null; is_active?: boolean | null }[]): PwBundleState {
  const live = rows.filter((r) => r.is_active !== false && r.status !== "rejected");
  if (!live.length) return "open";
  if (live.some((r) => r.status === "awaiting_confirm")) return "awaiting";
  if (live.every((r) => r.status === "done")) return "done";
  return "working";
}

/** ชื่องานของชุด (ต่อกันด้วย +) */
export const pwBundleJobsLabel = (jobs: PwBundleJob[]): string => jobs.map((j) => j.job_name).filter(Boolean).join(" + ");

/**
 * เลขบัตร RFID ที่เครื่องอ่านพิมพ์มา → รูปเดียวกันเสมอ (ตัดช่องว่าง/ขีด · ตัวใหญ่)
 * ไม่ใช่รูปแบบบัตร = null (เช่น รหัสพนักงาน ISG-019 / ใบสั่งผลิต / ชุดงาน — มีตัวอักษร+ขีด)
 * เครื่องอ่านทั่วไปพิมพ์เลข 8–10 หลัก หรือ hex 8–20 ตัว
 */
export function pwNormalizeCardUid(raw: string): string | null {
  const s = String(raw ?? "").trim().toUpperCase().replace(/[\s:]/g, "");
  if (!/^[0-9A-F]{6,24}$/.test(s)) return null;
  return s;
}

/** โชว์เลขบัตรแบบปิดบัง ••••4821 */
export const pwMaskCard = (uid: string | null | undefined): string => (uid ? `••••${String(uid).slice(-4)}` : "");

export const PW_BUNDLE_STATE_LABEL: Record<PwBundleState, { th: string; en: string; tone: "info" | "warning" | "success" | "neutral" }> = {
  open:     { th: "รอเบิก",        en: "Ready",         tone: "info" },
  awaiting: { th: "รอยืนยัน",      en: "To confirm",    tone: "warning" },
  working:  { th: "กำลังทำ",       en: "In progress",   tone: "neutral" },
  done:     { th: "รับคืนแล้ว",    en: "Returned",      tone: "success" },
};
