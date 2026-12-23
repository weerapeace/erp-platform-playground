/**
 * ✂️ วางแบบบนผ้าลาย — โหมดลูกค้า: กติกาล้วน (ไม่มี import ฝั่งเซิร์ฟเวอร์ · เทสต์ lib/__tests__/fabric-lay-customer.test.ts)
 * เจ้าของเลือก 2026-12-10 (รอบ 2): ลิงก์ผูกร้านเดียว · รหัสใช้ครั้งเดียว (สุ่ม 6 หลัก หรือพนักงานตั้งเอง 4–12 ตัว)
 *   · อายุรหัส 1 ชม.–30 วัน หรือเลือกวันเวลาเอง · ผิด 5 ครั้งล็อก 15 นาที · หมดอายุ = ขอรหัสใหม่ (แจ้งพนักงาน)
 *   · ลูกค้าเห็นแค่ 2 หน้า: อัลบั้มผ้า + แผนวาง · โควตารูป AI ต่อลิงก์ + เพดานรวมต่อวัน
 * หลังบ้าน lib/fabric-lay-customer-server.ts · หน้า app/lay/[slug] · API /api/lay/[slug]/* · พนักงาน /api/fabric-lay/customer-links
 */

export const CODE_LEN = 6;
export const MAX_FAILED = 5;
export const LOCK_MINUTES = 15;
export const MAX_AI_QUOTA = 200;
/** เพดานรูป AI รวมทุกลิงก์ต่อวัน (กันเงินบานถ้าหลายร้านใช้พร้อมกัน · ข้อ 14) */
export const AI_DAILY_CAP_DEFAULT = 60;
/** บริการในศูนย์ AI (เปิด/ปิด · งบ) + ค่าใช้จ่ายประมาณต่อรูป · รูปต้นแบบสูงสุดต่อครั้ง */
export const LAY_AI_KEY = "ai.fabric_lay_customer" as const;
export const LAY_AI_THB = 3;
export const LAY_AI_MAX_REFS = 6;
/** เวลาเริ่มวันนี้ (เวลาไทย) เป็น ISO — นับเพดานรายวัน */
export function bangkokDayStartIso(now = Date.now()): string {
  const th = new Date(now + 7 * 3600_000);
  return new Date(Date.UTC(th.getUTCFullYear(), th.getUTCMonth(), th.getUTCDate()) - 7 * 3600_000).toISOString();
}
export const LAY_COOKIE = "lay_cs";
export const LAY_PATH = "/lay";
export const MAX_EXPIRE_DAYS = 90;

export type ExpirePreset = "1h" | "1d" | "3d" | "7d" | "30d";
export const EXPIRE_PRESETS: { key: ExpirePreset; ms: number; th: string; en: string }[] = [
  { key: "1h", ms: 3600e3, th: "1 ชม.", en: "1 hour" },
  { key: "1d", ms: 86400e3, th: "1 วัน", en: "1 day" },
  { key: "3d", ms: 3 * 86400e3, th: "3 วัน", en: "3 days" },
  { key: "7d", ms: 7 * 86400e3, th: "7 วัน", en: "7 days" },
  { key: "30d", ms: 30 * 86400e3, th: "30 วัน", en: "30 days" },
];

/** วันหมดอายุจากปุ่มลัด หรือวันเวลาที่เลือกเอง (ISO) → ISO หรือ null ถ้าไม่ถูก (อดีต / เกิน 90 วัน) */
export function resolveExpiry(input: unknown, now = Date.now()): string | null {
  const p = EXPIRE_PRESETS.find((x) => x.key === input);
  if (p) return new Date(now + p.ms).toISOString();
  if (typeof input !== "string" || !input.trim()) return null;
  const t = Date.parse(input);
  if (!Number.isFinite(t) || t <= now + 60e3 || t > now + MAX_EXPIRE_DAYS * 86400e3) return null;
  return new Date(t).toISOString();
}

export const isExpired = (expiresAt: string | null | undefined, now = Date.now()) => !expiresAt || Date.parse(expiresAt) <= now;
export const isLocked = (lockedUntil: string | null | undefined, now = Date.now()) => !!lockedUntil && Date.parse(lockedUntil) > now;

export function afterFailed(failed: number, now = Date.now()): { failed_count: number; locked_until: string | null } {
  const n = failed + 1;
  return n >= MAX_FAILED ? { failed_count: 0, locked_until: new Date(now + LOCK_MINUTES * 60e3).toISOString() } : { failed_count: n, locked_until: null };
}

/** รหัสที่พนักงานตั้งเอง: 4–12 ตัว อักษรอังกฤษ/ตัวเลข (ไม่สนตัวเล็กใหญ่) */
export const normalizeCode = (raw: unknown) => String(raw ?? "").toUpperCase().replace(/[\s-]/g, "");
export const isCustomCodeShape = (c: string) => /^[A-Z0-9]{4,12}$/.test(c);
export const isCodeShape = (c: string) => isCustomCodeShape(c);

/** ความยาวรหัสต่อท้าย salt ("<hex>:8") — หน้าใส่รหัสใช้รู้ว่าพิมพ์ครบแล้ว · null = รหัสตั้งเองที่ออกก่อน 2026-12-23 (ไม่ได้จดไว้) */
export const saltWithLen = (salt: string, code: string) => `${salt}:${code.length}`;
export function codeLenOf(r: { code_salt: string | null; code_custom: boolean }): number | null {
  const n = Number(r.code_salt?.split(":")[1]);
  return n >= 4 && n <= 12 ? n : r.code_custom ? null : CODE_LEN;
}

/** slug ของลิงก์ (ส่วนท้าย URL) — 10 ตัว a-z0-9 */
export const SLUG_RE = /^[a-z0-9]{10}$/;

/** สถานะลิงก์ที่พนักงานเห็น */
export type LinkStatus = "off" | "expired" | "waiting" | "active" | "renew";
export function linkStatus(r: { is_active: boolean; expires_at: string; code_used_at: string | null; renew_requested_at: string | null; code_issued_at: string | null }, now = Date.now()): LinkStatus {
  if (!r.is_active) return "off";
  if (r.renew_requested_at && (!r.code_issued_at || r.renew_requested_at > r.code_issued_at)) return "renew";
  if (isExpired(r.expires_at, now)) return "expired";
  return r.code_used_at ? "active" : "waiting";
}
export const LINK_STATUS_LABEL: Record<LinkStatus, { th: string; en: string; tone: "muted" | "danger" | "info" | "success" | "warning" }> = {
  off: { th: "ปิดลิงก์แล้ว", en: "Closed", tone: "muted" },
  expired: { th: "รหัสหมดอายุ", en: "Expired", tone: "danger" },
  waiting: { th: "รอลูกค้าใส่รหัส", en: "Waiting for code", tone: "info" },
  active: { th: "ใช้งานอยู่", en: "In use", tone: "success" },
  renew: { th: "ลูกค้าขอรหัสใหม่", en: "New code requested", tone: "warning" },
};

/** ข้อความส่ง LINE (พนักงานกดคัดลอก) */
export function shareText(o: { url: string; code: string; expires: string; label: string; en?: boolean }): string {
  const d = new Date(o.expires);
  const when = d.toLocaleString(o.en ? "en-GB" : "th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return o.en
    ? `Fabric layout for ${o.label}\nOpen: ${o.url}\nCode: ${o.code} (one-time use)\nValid until ${when}`
    : `วางแบบกระเป๋าบนผ้า — ${o.label}\nเปิดลิงก์: ${o.url}\nรหัส: ${o.code} (ใช้ได้ครั้งเดียว)\nใช้ได้ถึง ${when}`;
}

/** โควตารูป AI: เหลือกี่รูป (ต่อลิงก์ + เพดานรวมวันนี้) */
export function aiLeft(o: { quota: number; used: number; todayAll: number; dailyCap: number }): { left: number; reason: "ok" | "link" | "daily" | "off" } {
  if (o.quota <= 0) return { left: 0, reason: "off" };
  const link = Math.max(0, o.quota - o.used);
  const daily = Math.max(0, o.dailyCap - o.todayAll);
  if (link === 0) return { left: 0, reason: "link" };
  if (daily === 0) return { left: 0, reason: "daily" };
  return { left: Math.min(link, daily), reason: "ok" };
}

// ── หน้า "วิธีใช้" ของลูกค้า (แก้ข้อความ + รูปได้ที่แท็บลิงก์ลูกค้า → รูปวิธีใช้ · ใช้ทุกลิงก์) ──
export const TOUR_KEY = "customer_tour";
export const MAX_TOUR_PAGES = 10;
export type TourPage = { id: string; th: string; en: string; bth: string; ben: string; need: string; image?: string | null };
export const DEFAULT_TOUR: TourPage[] = [
  { id: "t1", th: "1. เพิ่มผ้าของคุณ", en: "1. Add your fabric", bth: "ถ่ายรูปผ้าจากด้านบนให้เห็นครบ 4 มุม · วัดกว้าง×ยาวจริง · ลากจุด 4 มุมให้ตรงขอบผ้า ระบบดัดรูปให้ตรงและขนาดเท่าของจริง", ben: "Photograph the fabric from above with all 4 corners · measure width × length · drag the 4 points onto the corners — the photo is straightened to real size", need: "ถ่ายผ้าจากด้านบน เห็นครบ 4 มุม" },
  { id: "t2", th: "2. สร้างแผน เลือกกระเป๋า", en: "2. Create a plan, pick bags", bth: "แท็บ “แผนวาง” → สร้างแผนใหม่ → เลือกผ้า → เลือกแบบกระเป๋าและจำนวนใบ", ben: "“Layout plans” tab → New plan → choose a fabric → choose bag styles and how many", need: "จอขั้นเลือกกระเป๋า + จำนวนใบ" },
  { id: "t3", th: "3. ระบบจัดวางชิ้นให้", en: "3. Pieces are placed for you", bth: "ชิ้นกระเป๋าถูกวางบนผ้าให้อัตโนมัติ · ลากปรับตำแหน่ง หมุน พลิกได้ · เส้นแดง = ล้นขอบหรือทับกัน", ben: "Bag pieces are placed on the fabric automatically · drag, rotate or flip them · red outline = past the edge or overlapping", need: "กระดานวางที่มีชิ้นบนผ้า + ลูกศรลาก" },
  { id: "t4", th: "4. ดูภาพจำลอง", en: "4. See the mockup", bth: "ปุ่ม “ภาพจำลอง” ที่แถบล่าง = เห็นผ้าของคุณบนรูปกระเป๋าทันที (ฟรี)", ben: "The “Mockup” button below shows your fabric on the bag photo instantly (free)", need: "ภาพจำลองกระเป๋าที่แปะผ้าแล้ว" },
  { id: "t5", th: "5. ทำรูปกระเป๋าด้วย AI", en: "5. Make the bag image with AI", bth: "กด “ให้ AI” → “สร้างรูป” ได้ในเว็บเลย (มีโควตา) · หรือทำตามเช็กลิสต์ไป ChatGPT ของคุณเอง แล้วอัปรูปกลับ · กดดาวที่รูปที่ชอบ", ben: "Press “AI helper” → “Create image” right here (limited quota) · or follow the checklist with your own ChatGPT and upload the result · star the one you like", need: "ป๊อปให้ AI + รูปกระเป๋าที่ได้" },
];
const tx = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
/** ตรวจหน้าวิธีใช้ที่ส่งมา (ว่าง/เสีย = ใช้ค่าเริ่ม) */
export function cleanTour(raw: unknown): TourPage[] {
  if (!Array.isArray(raw)) return DEFAULT_TOUR;
  const out: TourPage[] = [], ids = new Set<string>();
  for (const r of raw.slice(0, MAX_TOUR_PAGES)) {
    const o = (r ?? {}) as Record<string, unknown>;
    let id = tx(o.id, 40).replace(/[^A-Za-z0-9_-]/g, "");
    if (!id || ids.has(id)) id = `t${out.length + 1}_${ids.size}`;
    ids.add(id);
    const th = tx(o.th, 80);
    if (!th) continue;
    const image = tx(o.image, 600);
    out.push({ id, th, en: tx(o.en, 80), bth: tx(o.bth, 600), ben: tx(o.ben, 600), need: tx(o.need, 200), image: /^[A-Za-z0-9._/:%?=&-]{1,600}$/.test(image) ? image : null });
  }
  return out.length ? out : DEFAULT_TOUR;
}
export const MAX_SHARED_FABRICS = 100;

// ── หน้าใส่รหัส: ผ้าพลิ้ว 2 แบบ สุ่มแบบ + สุ่มผ้าทุกครั้งที่เปิด (เจ้าของเลือก 2026-12-22) ──
export const GATE_KEY = "customer_gate";
/** ผ้าที่ส่งไปโชว์ต่อครั้ง */
export const GATE_SHOW = 8;
export type GateLook = "row" | "curtain";
export const GATE_LOOKS: GateLook[] = ["row", "curtain"];
/** ผ้าที่หน้าใส่รหัสเห็น — ก่อนใส่รหัส จึงมีแค่รูปกับขนาด (ไม่มีชื่อ/รหัสผ้า) */
export type GateFabric = { image_key: string; width_cm: number | null; height_cm: number | null };
/** ค่าตั้งหน้าใส่รหัส: look = mix สลับทุกครั้ง หรือล็อกแบบเดียว · hidden_ids = ผ้าที่ไม่โชว์ (จำเฉพาะผืนที่ซ่อน ผ้าใหม่โชว์เอง) */
export type GateSettings = { look: "mix" | GateLook; hidden_ids: string[] };
export function cleanGate(raw: unknown): GateSettings {
  const g = (raw ?? {}) as { look?: unknown; hidden_ids?: unknown };
  return {
    look: GATE_LOOKS.find((x) => x === g.look) ?? "mix",
    hidden_ids: Array.isArray(g.hidden_ids) ? [...new Set(g.hidden_ids.map(String).filter((x) => /^[0-9a-f-]{36}$/i.test(x)))].slice(0, 1000) : [],
  };
}
/** สุ่มหยิบ n ชิ้นไม่ซ้ำ */
export function pickRandom<T>(list: readonly T[], n: number, rnd: () => number = Math.random): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a.slice(0, n);
}
/** แบบหน้าใส่รหัสครั้งนี้ — สุ่มไม่ซ้ำกับครั้งก่อน (last) · ?look=row|curtain = เจาะแบบไว้ดูตัวอย่าง */
export const pickLook = (want?: string | null, last?: string | null, rnd: () => number = Math.random): GateLook =>
  GATE_LOOKS.find((x) => x === want) ?? pickRandom(GATE_LOOKS.filter((x) => x !== last), 1, rnd)[0];

// ── ความปลอดภัยของข้อมูลที่ลูกค้าส่ง/ได้รับ (2026-12-23) ──
/** ที่เก็บรูปของลิงก์นี้ใน R2 */
export const customerPrefix = (linkId: string) => `fabric-lay/customer/${linkId}/`;
const eachImage = (v: unknown, on: (key: string) => void): void => {
  if (Array.isArray(v)) { v.forEach((x) => eachImage(x, on)); return; }
  if (!v || typeof v !== "object") return;
  for (const [k, x] of Object.entries(v)) {
    if ((k === "image" || k === "snap3d") && typeof x === "string") on(x);
    else if (k === "shots" && Array.isArray(x)) x.forEach((y) => typeof y === "string" && on(y));
    else eachImage(x, on);
  }
};
/** กระเป๋าในแผนที่ลูกค้าส่งมา: เก็บเฉพาะรูปที่อัปผ่านลิงก์นี้ หรือที่อยู่ในแผนอยู่แล้ว — ลิงก์นอก/รูปของคนอื่นตัดออก (แผนยังบันทึกได้) */
export function keepOwnImages<T>(bags: T, linkId: string, before?: unknown): T {
  const had = new Set<string>(); eachImage(before, (k) => had.add(k));
  const pre = customerPrefix(linkId);
  const ok = (k: unknown) => typeof k === "string" && (had.has(k) || (k.startsWith(pre) && !k.includes("..")));
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (!v || typeof v !== "object") return v;
    return Object.fromEntries(Object.entries(v).flatMap(([k, x]): [string, unknown][] =>
      k === "image" || k === "snap3d" ? (ok(x) ? [[k, x]] : []) : k === "shots" && Array.isArray(x) ? [[k, x.filter(ok)]] : [[k, walk(x)]]));
  };
  return walk(bags) as T;
}
/** แผนอื่นบนผ้าผืนเดียวกันที่ตัดไปแล้ว: ส่งแค่ที่ใช้วาดช่องที่ถูกตัด (ไม่มีชื่อ/สี/รูป/โน้ตของแผนคนอื่น) */
export function cutPlanView(o: { id?: unknown; bags?: unknown; items?: unknown; settings?: unknown }) {
  const pick = (v: unknown, keys: string[]) => (Array.isArray(v) ? v : []).map((x: Record<string, unknown>) => Object.fromEntries(keys.filter((k) => x?.[k] !== undefined).map((k) => [k, x[k]])));
  return {
    id: o.id, code: "", name: "", settings: o.settings ?? {},
    bags: pick(o.bags, ["key", "pattern_id", "size", "splits", "color"]).map((b) => ({ ...b, label: "" })),
    items: pick(o.items, ["id", "bag", "piece", "copy", "x", "y", "rot", "flip"]),
  };
}
/** แบบกระเป๋าที่ส่งให้ลูกค้า: ตัดโน้ต/รหัสภายใน + ค่าที่จำจากไฟล์นำเข้า · shapeOnly = ใช้เฉพาะในแผนที่ตัดแล้ว → เหลือแค่รูปทรงชิ้น */
export function customerPattern(p: Record<string, unknown>, shapeOnly = false): Record<string, unknown> {
  const base = { ...p, note: null, parent_code: null, design_sheet_code: null };
  if (shapeOnly) return { ...base, code: "", name: "", bag_image: null, bag_views: null, defaults: {} };
  if (!p.defaults || typeof p.defaults !== "object") return base;
  const defaults = { ...(p.defaults as Record<string, unknown>) };
  delete defaults.imports;
  return { ...base, defaults };
}
/** ไบต์ต้นไฟล์ตรงกับชนิดรูปที่บอกไหม (กันไฟล์อื่นแปลงชื่อเป็นรูป) */
export function isImageBytes(b: Uint8Array, type: string): boolean {
  const at = (i: number, s: string) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0));
  if (type === "image/jpeg") return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (type === "image/png") return b[0] === 0x89 && at(1, "PNG");
  return type === "image/webp" && at(0, "RIFF") && at(8, "WEBP");
}
/** เพดานต่อลิงก์ (รวมถังขยะ) — เท่ากับที่รายการหน้าลูกค้าโหลดได้ ของใหม่จะได้ไม่หายจากรายการ */
export const MAX_CUSTOMER_FABRICS = 500;
export const MAX_CUSTOMER_PLANS = 300;
