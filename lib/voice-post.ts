/**
 * 🎙 สั่งโพสต์ Facebook / Instagram (ของกลาง · ไม่มีโค้ดฝั่งเซิร์ฟเวอร์ — ใช้ได้ทั้งหน้าเว็บ/เซิร์ฟเวอร์/เทสต์)
 * ผู้ช่วยเสียง (ปุ่มไมค์) · แชต LINE บอทบริษัท · Claude (MCP) ใช้กติกาชุดนี้ชุดเดียว
 *  - ไม่มีช่องทางไหนโพสต์เอง: ทุกทางจบที่ "ลิงก์เปิดป๊อปยืนยันโพสต์ของเดิม" ในปฏิทินคอนเทนต์ (ติ๊กแพลตฟอร์ม + เวลาไว้ให้) แล้วคนกดโพสต์/ตั้งคิวเอง
 *    เหตุ: ข้อความโพสต์จริงประกอบจากแม่แบบ + ราคา/สี/ลิงก์ร้าน/ลิงก์สั้นในหน้าเว็บ — กดจากหน้าเว็บ = ได้ข้อความตรงกับที่เห็นเป๊ะ
 *  - ลิงก์: /tasks/content-calendar?content=<id>&post=facebook,instagram&at=YYYY-MM-DDTHH:mm (เวลาไทย)
 * คู่มือ docs/voice-post.md
 */

export const POST_PLATFORMS = ["facebook", "instagram"] as const;
export type PostPlatform = (typeof POST_PLATFORMS)[number];
export type PostIntent = { platforms: PostPlatform[]; at: string | null };

const PLAT_ALIASES: Record<string, PostPlatform> = {
  facebook: "facebook", fb: "facebook", เฟซ: "facebook", เฟส: "facebook", เฟซบุ๊ก: "facebook", เฟสบุ๊ค: "facebook", เพจ: "facebook",
  instagram: "instagram", ig: "instagram", ไอจี: "instagram", อินสตา: "instagram", อินสตาแกรม: "instagram",
};
export const POST_PLATFORM_TH: Record<PostPlatform, string> = { facebook: "Facebook", instagram: "Instagram" };

/** รายชื่อแพลตฟอร์ม (คำที่พูด/ส่งมา) → facebook/instagram ที่รู้จัก · ไม่ระบุ/ไม่รู้จักเลย = ทั้งสอง */
export function normalizePostPlatforms(raw: unknown): PostPlatform[] {
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(/[,\s]+/) : [];
  const out = new Set<PostPlatform>();
  for (const x of list) {
    const k = String(x ?? "").trim().toLowerCase();
    const hit = PLAT_ALIASES[k] ?? (POST_PLATFORMS as readonly string[]).find((p) => k.includes(p));
    if (hit) out.add(hit as PostPlatform);
  }
  return out.size ? POST_PLATFORMS.filter((p) => out.has(p)) : [...POST_PLATFORMS];
}

/** เวลาที่ AI/คนส่งมา → "YYYY-MM-DDTHH:mm" (เวลาไทย) · รูปแบบผิด/ผ่านไปแล้ว/ไกลเกิน 180 วัน = null (= ไม่ตั้งเวลา ให้คนเลือกเอง) */
export function normalizePostWhen(raw: unknown, nowMs = Date.now()): string | null {
  const m = typeof raw === "string" ? raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/) : null;
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number) as unknown as number[];
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const utc = Date.UTC(y, mo - 1, d, h - 7, mi);   // เวลาไทย = UTC+7
  if (new Date(utc + 7 * 3600_000).getUTCDate() !== d) return null;   // วันที่ไม่มีจริง เช่น 31 พ.ย.
  if (utc < nowMs + 60_000 || utc > nowMs + 180 * 86400_000) return null;
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}`;
}

/** เวลาไทยตอนนี้ "YYYY-MM-DDTHH:mm (วัน)" — ส่งให้ AI ใช้แปลง "พรุ่งนี้สองทุ่ม" เป็นเวลาจริง */
export function thaiNowForAi(nowMs = Date.now()): string {
  const d = new Date(nowMs + 7 * 3600_000);
  const day = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"][d.getUTCDay()];
  return `${d.toISOString().slice(0, 16)} (วัน${day})`;
}

/** "2026-12-07T20:00" → "7 ธ.ค. 20:00" (พูด/แสดงให้คนฟัง) */
export function postWhenLabel(at: string | null | undefined): string {
  const m = (at ?? "").match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return "";
  const mon = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."][Number(m[2]) - 1];
  return `${Number(m[3])} ${mon} ${m[4]}:${m[5]}`;
}

/** ลิงก์เปิดป๊อปยืนยันโพสต์ (path ในระบบ — ผู้เรียกต่อโดเมนเองด้วย lib/app-url ถ้าต้องส่งออกนอกเว็บ) */
export function postConfirmPath(contentId: string, intent: PostIntent): string {
  const q = new URLSearchParams({ content: contentId, post: intent.platforms.join(",") });
  if (intent.at) q.set("at", intent.at);
  return `/tasks/content-calendar?${q.toString()}`;
}

/** อ่านค่าจากลิงก์ (?post=&at=) → intent · เวลาเก่า/ผิด = ไม่ตั้งเวลา */
export function parsePostIntent(post: string | null, at: string | null, nowMs = Date.now()): PostIntent {
  return { platforms: normalizePostPlatforms(post ?? ""), at: normalizePostWhen(at, nowMs) };
}

/** ประโยคยืนยันสั้น ๆ: "Facebook + Instagram · ตั้งคิว 7 ธ.ค. 20:00" */
export function postIntentLabel(intent: PostIntent): string {
  const plats = intent.platforms.map((p) => POST_PLATFORM_TH[p]).join(" + ");
  return intent.at ? `${plats} · ตั้งคิว ${postWhenLabel(intent.at)}` : plats;
}

/* ─────────── สรุป "วันนี้ลงอะไรไปแล้ว" (posted_today) ─────────── */
export type PostedTodayCounts = { posted: number; queued: number; failed: number; nextAt: string | null; failedTitles: string[] };

/** ตัวเลข → ประโยคพูด ≤2 ประโยค */
export function postedTodaySay(c: PostedTodayCounts): string {
  if (!c.posted && !c.queued && !c.failed) return "วันนี้ยังไม่มีโพสต์ที่ลงผ่านระบบ และไม่มีคิวรออยู่ครับ";
  const parts = [`วันนี้ลงแล้ว ${c.posted} โพสต์`];
  if (c.queued) parts.push(`รอคิว ${c.queued}${c.nextAt ? ` (ถัดไป ${postWhenLabel(c.nextAt)})` : ""}`);
  if (c.failed) parts.push(`ล้ม ${c.failed}`);
  const tail = c.failed && c.failedTitles.length ? ` ที่ล้มคือ ${c.failedTitles.slice(0, 2).join(", ")} กดดูในคิวโพสต์ได้ครับ` : "ครับ";
  return `${parts.join(" · ")}${tail}`;
}

/* ─────────── อยู่หน้าปฏิทินอยู่แล้ว (URL เปลี่ยนแค่ query = หน้าไม่โหลดใหม่) → บอกหน้าด้วย event ─────────── */
export const POST_INTENT_EVENT = "erp:post-intent";
export type PostIntentEventDetail = { contentId: string; intent: PostIntent };
/** เรียกคู่กับ router.push(href) — ถ้า href เป็นลิงก์สั่งโพสต์ ปฏิทินที่เปิดอยู่จะเปิดป๊อปยืนยันให้ทันที */
export function announcePostIntent(href: string): void {
  if (typeof window === "undefined") return;
  try {
    const u = new URL(href, window.location.origin);
    const id = u.searchParams.get("content"); const post = u.searchParams.get("post");
    if (!id || !post) return;
    const detail: PostIntentEventDetail = { contentId: id, intent: parsePostIntent(post, u.searchParams.get("at")) };
    setTimeout(() => window.dispatchEvent(new CustomEvent<PostIntentEventDetail>(POST_INTENT_EVENT, { detail })), 60);
  } catch { /* href เพี้ยน */ }
}
