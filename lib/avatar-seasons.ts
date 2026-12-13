/**
 * ชุดตัวละครตามเทศกาล — ตรรกะล้วน (ใช้ได้ทั้งหน้าเว็บและ API) · ข้อมูลอยู่ตาราง avatar_tags / avatar_seasons / avatar_season_picks
 *   ชิ้นส่วนติดแท็ก (avatar_parts.meta.tags) → ช่วงเทศกาลของแท็กนั้น ทุกคนใส่ชิ้นในแท็กแทน ชุด/ของบนหัว/ของในมือ/ของบนหน้า
 *   ใส่ทับตอนแสดงผลเท่านั้น (applySeason) — ตัวละครที่บันทึกไว้ไม่ถูกแก้ → หมดเวลาแล้วกลับชุดเดิมเอง ไม่ต้องมีตัวตั้งเวลา
 *   สุ่มคงที่ต่อคนตลอดรอบ (คน + เทศกาล + รอบ + seed ของเทศกาล + จำนวนครั้งที่คนนั้นกดสุ่มใหม่) · เลือกเองในแท็กได้ (picks)
 *   วนทุกปี = เลื่อนวันเริ่ม–จบทีละปีตามปฏิทินเวลาไทย · "เริ่มตอนนี้" / "จบก่อนเวลา" มีผลกับรอบนั้นรอบเดียว (early_start_at / early_end_at)
 *   ห้ามตั้งซ้อนกัน (seasonsOverlap — เจ้าของเลือก "เตือนไม่ให้ซ้อน")
 */
import { applyZoneDefaults, partFitsGender, seededRandom, type AvatarConfig, type AvatarExtraPart } from "@/lib/avatar-parts";

export type SeasonCat = "outfit" | "hat" | "held" | "facc";
export const SEASON_CATS: SeasonCat[] = ["outfit", "hat", "held", "facc"];
export const isSeasonCat = (v: unknown): v is SeasonCat => typeof v === "string" && (SEASON_CATS as string[]).includes(v);

export type AvatarTag = { id: string; name_th: string; name_en: string | null; color: string | null; sort_order: number; status: "active" | "trash" };
export type AvatarSeason = {
  id: string; name_th: string; name_en: string | null; tag_id: string;
  starts_at: string; ends_at: string; repeat_yearly: boolean; cats: SeasonCat[]; seed: number;
  early_start_at: string | null; early_end_at: string | null; status: "active" | "trash";
  updated_by_name?: string | null; updated_at?: string;
};
export const AVATAR_TAG_COLS = "id,name_th,name_en,color,sort_order,status";
export const AVATAR_SEASON_COLS = "id,name_th,name_en,tag_id,starts_at,ends_at,repeat_yearly,cats,seed,early_start_at,early_end_at,status,updated_by_name,updated_at";

/** รอบเทศกาล (ms) · occ = วันเริ่มของรอบตามตาราง (YYYY-MM-DD เวลาไทย) ใช้เป็นกุญแจของการเลือกรายคน */
export type SeasonWindow = { start: number; end: number; occ: string };
export type ActiveSeason = { season: AvatarSeason; window: SeasonWindow };
/** การเลือกของคนหนึ่งคนในรอบนี้ */
export type SeasonPick = { picks: Partial<Record<SeasonCat, string>>; reroll: number };
/** รูปโปรไฟล์ชุดเทศกาลที่ใส่แทนชั่วคราว (user_profiles.avatar_season_photo) */
export type SeasonPhoto = { sid: string; occ: string; key: string; normal: string | null; sig: string };

const TZ = 7 * 3600_000;
const ms = (v: string | null | undefined) => (v ? new Date(v).getTime() : NaN);
const bkkYear = (t: number) => new Date(t + TZ).getUTCFullYear();
/** วันที่เวลาไทย YYYY-MM-DD */
export const bkkDate = (t: number) => new Date(t + TZ).toISOString().slice(0, 10);
/** เลื่อนเวลาไป k ปีตามปฏิทินเวลาไทย (29 ก.พ. ปีที่ไม่มี = 1 มี.ค.) */
export function shiftYears(t: number, k: number): number {
  if (!k) return t;
  const d = new Date(t + TZ);
  return Date.UTC(d.getUTCFullYear() + k, d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()) - TZ;
}
/** ค่าในช่อง datetime-local (เวลาไทย "YYYY-MM-DDTHH:mm") ↔ ISO */
export const bkkInputValue = (iso: string | null | undefined) => { const t = ms(iso); return Number.isFinite(t) ? new Date(t + TZ).toISOString().slice(0, 16) : ""; };
export function isoFromBkkInput(v: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(v.trim());
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) - TZ;
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

/** รอบตามตาราง (ยังไม่รวมเริ่มก่อน/จบก่อน) ของปีที่ k นับจากปีที่ตั้ง */
function baseWindow(s: AvatarSeason, k: number) {
  const a = ms(s.starts_at), b = ms(s.ends_at);
  const start = shiftYears(a, k), end = shiftYears(b, k);
  return { start, end, occ: bkkDate(start) };
}

/**
 * รอบที่กำลังใช้ หรือรอบถัดไป (ณ เวลา now) · null = จบไปแล้ว (ไม่วนซ้ำ) หรือข้อมูลเสีย
 *   เริ่มตอนนี้ (early_start_at) = รอบที่ยังไม่เริ่มรอบนั้นเริ่มเร็วขึ้น · จบก่อนเวลา (early_end_at) = รอบที่ใช้อยู่จบตรงนั้น → วนทุกปีไปรอบปีหน้า
 */
export function seasonWindow(s: AvatarSeason, now = Date.now()): SeasonWindow | null {
  const a = ms(s.starts_at), b = ms(s.ends_at);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return null;
  const es = ms(s.early_start_at), ee = ms(s.early_end_at);
  const k0 = s.repeat_yearly ? Math.max(0, bkkYear(now) - bkkYear(a) - 1) : 0;
  const kMax = s.repeat_yearly ? k0 + 3 : 0;
  for (let k = k0; k <= kMax; k++) {
    const w = baseWindow(s, k);
    const prevEnd = s.repeat_yearly && k > 0 ? baseWindow(s, k - 1).end : -Infinity;
    let { start, end } = w;
    if (Number.isFinite(es) && es < start && es > prevEnd) start = es;
    if (Number.isFinite(ee) && ee >= start && ee < end) end = ee;
    if (end > now) return { start, end, occ: w.occ };
  }
  return null;
}

export type SeasonStatus = "active" | "upcoming" | "ended";
export function seasonStatus(s: AvatarSeason, now = Date.now()): SeasonStatus {
  const w = seasonWindow(s, now);
  if (!w) return "ended";
  return w.start <= now ? "active" : "upcoming";
}

/** เทศกาลที่ใช้อยู่ตอนนี้ (ไม่นับถังขยะ) — ถ้าซ้อน (ข้อมูลเก่า) เอาอันที่เริ่มทีหลัง */
export function activeSeason(seasons: AvatarSeason[], now = Date.now()): ActiveSeason | null {
  let best: ActiveSeason | null = null;
  for (const s of seasons) {
    if (s.status !== "active") continue;
    const w = seasonWindow(s, now);
    if (!w || w.start > now) continue;
    if (!best || w.start > best.window.start) best = { season: s, window: w };
  }
  return best;
}

/** รอบตามตารางที่ยังไม่จบ ในช่วงปีที่กำหนด */
function futureWindows(s: AvatarSeason, fromYear: number, toYear: number, now: number) {
  const a = ms(s.starts_at);
  if (!s.repeat_yearly) return [baseWindow(s, 0)].filter((w) => w.end > now);
  const y0 = bkkYear(a), out: { start: number; end: number }[] = [];
  for (let y = Math.max(fromYear, y0); y <= toYear; y++) out.push(baseWindow(s, y - y0));
  return out.filter((w) => w.end > now);
}
/** 2 เทศกาลมีรอบที่ยังไม่จบทับกันไหม (วนทุกปีเช็กหลายปี) */
export function seasonsOverlap(x: AvatarSeason, y: AvatarSeason, now = Date.now()): boolean {
  if (x.id && x.id === y.id) return false;
  const ys = [ms(x.starts_at), ms(y.starts_at), now].filter(Number.isFinite).map(bkkYear);
  const from = Math.min(...ys) - 1, to = Math.max(...ys) + 2;
  const wx = futureWindows(x, from, to, now), wy = futureWindows(y, from, to, now);
  // รอบที่กำลังใช้จริง (รวมเริ่มก่อน/จบก่อน) ด้วย
  const cx = seasonWindow(x, now), cy = seasonWindow(y, now);
  if (cx) wx.push(cx); if (cy) wy.push(cy);
  return wx.some((a) => wy.some((b) => a.start < b.end && b.start < a.end));
}
/** เทศกาลแรกที่ทับกับอันนี้ (null = ไม่ทับ) */
export const overlapWith = (s: AvatarSeason, all: AvatarSeason[], now = Date.now()) =>
  all.find((o) => o.status === "active" && o.id !== s.id && seasonsOverlap(s, o, now)) ?? null;

/** ตรวจค่าช่วงเวลา · คืนข้อความผิด (ไทย|อังกฤษ) หรือ null */
export function seasonRangeError(s: Pick<AvatarSeason, "starts_at" | "ends_at" | "repeat_yearly">): { th: string; en: string } | null {
  const a = ms(s.starts_at), b = ms(s.ends_at);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return { th: "กรุณาใส่วันเริ่มและวันจบ", en: "Enter a start and an end" };
  if (b <= a) return { th: "วันจบต้องหลังวันเริ่ม", en: "The end must be after the start" };
  if (s.repeat_yearly && b - a >= 365 * 86400_000) return { th: "เทศกาลที่วนทุกปีต้องยาวไม่ถึง 1 ปี", en: "A yearly season must be shorter than a year" };
  return null;
}

// ── ชิ้นส่วนในแท็ก + ใส่ชุดเทศกาลให้ตัวละคร ─────────────────────────────────
/** ชิ้นในแท็กนี้ของหมวดนี้ ที่ตัวละครเพศนี้ใส่ได้ */
export function seasonPartsFor(extra: AvatarExtraPart[], tagId: string, cat: SeasonCat, g: AvatarConfig["g"]): AvatarExtraPart[] {
  return extra.filter((e) => e.cat === cat && !!e.tags?.includes(tagId) && partFitsGender(e, g));
}
/** จำนวนชิ้นในแท็กต่อหมวด (ไม่แยกเพศ) — โชว์ในหน้าตั้งเทศกาล */
export function seasonPartCounts(extra: AvatarExtraPart[], tagId: string): Record<SeasonCat, number> {
  const n: Record<SeasonCat, number> = { outfit: 0, hat: 0, held: 0, facc: 0 };
  for (const e of extra) if (isSeasonCat(e.cat) && e.tags?.includes(tagId)) n[e.cat]++;
  return n;
}

/**
 * ใส่ชุดเทศกาลทับตัวละคร (ไม่มีเทศกาล = คืนค่าเดิม)
 *   หมวดที่ไม่ได้ติ๊ก หรือไม่มีชิ้นในแท็กที่เพศนี้ใส่ได้ = ใส่ของเดิม
 *   สุ่มทุกหมวดตามลำดับคงที่ (ปิด/เปิดหมวดหนึ่ง ไม่ทำให้หมวดอื่นเปลี่ยน)
 *   สีของชิ้น = สีตั้งต้นที่คนอัปโหลดตั้งไว้ (ไม่มี = หมวก/ของในมือสีเดิมของรูป · ชุดใช้สีชุดเดิมของคนนั้น)
 */
export function applySeason(c: AvatarConfig, a: ActiveSeason | null | undefined, o: { personKey: string; extra: AvatarExtraPart[]; pick?: SeasonPick | null }): AvatarConfig {
  if (!a) return c;
  const { season, window } = a;
  const rand = seededRandom(`${o.personKey}|${season.id}|${window.occ}|${season.seed}|${o.pick?.reroll ?? 0}`);
  let n: AvatarConfig = { ...c };
  for (const cat of SEASON_CATS) {
    const r = rand();
    if (!season.cats.includes(cat)) continue;
    const list = seasonPartsFor(o.extra, season.tag_id, cat, c.g);
    if (!list.length) continue;
    const chosen = o.pick?.picks?.[cat];
    const p = (chosen && list.find((e) => e.id === chosen)) || list[Math.floor(r * list.length)];
    n = { ...n, [cat]: p.id } as AvatarConfig;
    if (cat === "hat") n.tc = "";
    if (cat === "held") n.hic = "";
    n = applyZoneDefaults(n, cat, p.id, o.extra);
  }
  return n;
}

/** ลายนิ้วมือของชุดเทศกาล (รูปโปรไฟล์ทำใหม่เมื่อค่านี้เปลี่ยน) */
export function seasonSig(c: AvatarConfig): string {
  return [c.g, c.hair, c.hc, c.eyes, c.ec, c.brows, c.mouth, c.skin, c.bg, c.outfit, c.oc, c.oc2, c.oc3, c.hat, c.tc, c.tc2, c.held, c.hic, c.facc].join("|");
}

/** ค่าที่ส่งมา → การเลือกที่ปลอดภัย */
export function normalizePick(raw: unknown): SeasonPick {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const p = (r.picks && typeof r.picks === "object" ? r.picks : {}) as Record<string, unknown>;
  const picks: SeasonPick["picks"] = {};
  for (const k of SEASON_CATS) if (typeof p[k] === "string" && (p[k] as string).startsWith("u-")) picks[k] = p[k] as string;
  return { picks, reroll: Number.isFinite(Number(r.reroll)) ? Math.max(0, Math.floor(Number(r.reroll))) : 0 };
}
/** ค่าที่อ่านจาก DB → เทศกาล (cats ผิด = ทุกหมวด) */
export function normalizeSeasonRow(r: Record<string, unknown>): AvatarSeason {
  const cats = Array.isArray(r.cats) ? (r.cats as unknown[]).filter(isSeasonCat) : [];
  return {
    id: String(r.id ?? ""), name_th: String(r.name_th ?? ""), name_en: (r.name_en as string | null) ?? null, tag_id: String(r.tag_id ?? ""),
    starts_at: String(r.starts_at ?? ""), ends_at: String(r.ends_at ?? ""), repeat_yearly: r.repeat_yearly === true,
    cats: cats.length ? cats : [...SEASON_CATS], seed: Number(r.seed) || 0,
    early_start_at: (r.early_start_at as string | null) ?? null, early_end_at: (r.early_end_at as string | null) ?? null,
    status: r.status === "trash" ? "trash" : "active",
    ...(r.updated_by_name !== undefined ? { updated_by_name: (r.updated_by_name as string | null) ?? null } : {}),
    ...(r.updated_at !== undefined ? { updated_at: String(r.updated_at) } : {}),
  };
}
