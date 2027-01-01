/**
 * 🏢 ฉากออฟฟิศพิกเซลของ "ออฟฟิศทีม AI" — ค่าตกแต่ง (ตัวละคร · โต๊ะ · ธีม) + กติกา "สถานะ → อยู่ห้องไหน"
 *
 * - pure (ไม่มี DB/React/canvas) · ตัววาดอยู่ components/ai-office/pixel · ทะเบียนผู้ช่วยอยู่ lib/ai-office.ts
 * - บันทึกผ่าน /api/ai-office/scene → ui_config key `ai_office_scene` (แถวเดียว ไม่ต้องมีตารางใหม่)
 * - ค่าที่เก็บไม่ผูกกับสไตล์การวาด (ชนิด/สีขน/สีเสื้อ/ชื่อเล่น) → วันหลังเพิ่มสไตล์ใหม่ได้โดยไม่ต้องแต่งตัวละครใหม่
 * - ค่าที่เสีย/ไม่ครบ → cleanScene เติมค่าเริ่มต้นให้เสมอ (ผู้ช่วยใหม่ในทะเบียนได้โต๊ะว่างอัตโนมัติ)
 */
import { OFFICE_WORKERS, OFFICE_ZONES, CRON_SECRET_FIX, WORKER_BY_ID, type OfficeWorker, type OfficeZoneId, type WorkerLive } from "@/lib/ai-office";

export const SCENE_CONFIG_KEY = "ai_office_scene";
/** 1 แผนก = 1 ห้อง (เจ้าของเลือก 2027-01-01) · โต๊ะแถวละ 4 ตัว */
export const DESK_COLS = 4;
export const ZONE_WORKERS = Object.fromEntries(OFFICE_ZONES.map((z) => [z.id, OFFICE_WORKERS.filter((w) => w.zone === z.id)])) as Record<OfficeZoneId, OfficeWorker[]>;
/** จำนวนโต๊ะตามคนในห้อง — เพิ่มแถวเองเมื่อผู้ช่วยมากขึ้น เหลือโต๊ะว่างอย่างน้อย 1 ตัวเสมอ (ไว้ย้าย) */
export const desksFor = (workers: number) => Math.max(2, Math.ceil((workers + 1) / DESK_COLS)) * DESK_COLS;
export const NICK_MAX = 16;

export type Species = "cat" | "dog" | "human";
export const SPECIES: { id: Species; th: string; en: string }[] = [
  { id: "cat", th: "แมว", en: "Cat" },
  { id: "dog", th: "หมา", en: "Dog" },
  { id: "human", th: "คน", en: "Human" },
];

export type SceneTheme = "day" | "night" | "minimal";
export const SCENE_THEMES: { id: SceneTheme; th: string; en: string }[] = [
  { id: "day", th: "กลางวัน", en: "Day" },
  { id: "night", th: "กะดึก", en: "Night" },
  { id: "minimal", th: "มินิมอล", en: "Minimal" },
];

/** สีขน (แมว/หมา) หรือสีผม (คน) */
export const FUR_COLORS = ["#F2A65A", "#F4ECDC", "#9A9890", "#4A3B30", "#C68A5E", "#E8D27A"];
export const SHIRT_COLORS = ["#534AB7", "#378ADD", "#D85A30", "#1D9E75", "#D4537E", "#5F5E5A", "#EFB627"];
/** เสื้อเริ่มต้นตามแผนก = เห็นแล้วรู้ว่าอยู่ฝ่ายไหน */
export const ZONE_SHIRT: Record<OfficeZoneId, string> = {
  control: "#534AB7", sales: "#378ADD", purchase: "#D85A30", production: "#1D9E75", marketing: "#D4537E", finance: "#5F5E5A",
};

export type CharacterLook = { species: Species; fur: string; shirt: string; nick: string };
/** desks = ผังโต๊ะแยกตามห้องแผนก (ช่องว่าง = "") */
export type SceneConfig = { v: 2; theme: SceneTheme; desks: Record<OfficeZoneId, string[]>; looks: Record<string, CharacterLook> };

const HEX = /^#[0-9a-f]{6}$/i;
const isSpecies = (v: unknown): v is Species => SPECIES.some((s) => s.id === v);
const isTheme = (v: unknown): v is SceneTheme => SCENE_THEMES.some((s) => s.id === v);

export function defaultLook(w: OfficeWorker, i: number): CharacterLook {
  const species: Species = w.kind === "ai" ? "cat" : i % 2 ? "dog" : "human";
  return { species, fur: FUR_COLORS[i % FUR_COLORS.length], shirt: ZONE_SHIRT[w.zone], nick: "" };
}

export function defaultScene(): SceneConfig {
  const desks = Object.fromEntries(OFFICE_ZONES.map((z) => {
    const list = ZONE_WORKERS[z.id];
    return [z.id, Array.from({ length: desksFor(list.length) }, (_, i) => list[i]?.id ?? "")];
  })) as Record<OfficeZoneId, string[]>;
  const looks: Record<string, CharacterLook> = {};
  OFFICE_WORKERS.forEach((w, i) => { looks[w.id] = defaultLook(w, i); });
  return { v: 2, theme: "day", desks, looks };
}

/** ทำให้ค่าที่ได้มา (จาก DB หรือจากหน้าจอ) ใช้ได้เสมอ — ตัดของแปลก เติมค่าเริ่มต้น ผู้ช่วยทุกตัวมีโต๊ะ 1 ตัวพอดีในห้องแผนกตัวเอง */
export function cleanScene(raw: unknown): SceneConfig {
  const base = defaultScene();
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<SceneConfig> & Record<string, unknown>;
  const theme = isTheme(r.theme) ? r.theme : base.theme;

  const rawDesks = (r.desks && typeof r.desks === "object" && !Array.isArray(r.desks) ? r.desks : {}) as Record<string, unknown>;
  const desks = Object.fromEntries(OFFICE_ZONES.map((z) => {
    const saved = rawDesks[z.id];
    const src: unknown[] = Array.isArray(saved) ? saved : base.desks[z.id];
    const seen = new Set<string>();
    const row = Array.from({ length: base.desks[z.id].length }, (_, i) => {
      const id = typeof src[i] === "string" ? String(src[i]) : "";
      if (!id || WORKER_BY_ID[id]?.zone !== z.id || seen.has(id)) return "";
      seen.add(id);
      return id;
    });
    for (const w of ZONE_WORKERS[z.id]) if (!seen.has(w.id)) row[row.indexOf("")] = w.id;
    return [z.id, row];
  })) as Record<OfficeZoneId, string[]>;

  const rawLooks = (r.looks && typeof r.looks === "object" ? r.looks : {}) as Record<string, Partial<CharacterLook>>;
  const looks: Record<string, CharacterLook> = {};
  for (const w of OFFICE_WORKERS) {
    const d = base.looks[w.id], x = rawLooks[w.id] ?? {};
    looks[w.id] = {
      species: isSpecies(x.species) ? x.species : d.species,
      fur: typeof x.fur === "string" && HEX.test(x.fur) ? x.fur.toUpperCase() : d.fur,
      shirt: typeof x.shirt === "string" && HEX.test(x.shirt) ? x.shirt.toUpperCase() : d.shirt,
      nick: typeof x.nick === "string" ? x.nick.replace(/\s+/g, " ").trim().slice(0, NICK_MAX) : "",
    };
  }
  return { v: 2, theme, desks, looks };
}

/** สลับโต๊ะ 2 ตัวในห้องเดียวกัน (โต๊ะว่างก็สลับได้ = ย้ายไปนั่งโต๊ะว่าง) */
export function swapDesks(cfg: SceneConfig, zone: OfficeZoneId, a: number, b: number): SceneConfig {
  const row = cfg.desks[zone].slice();
  if (a === b || a < 0 || b < 0 || a >= row.length || b >= row.length) return cfg;
  [row[a], row[b]] = [row[b], row[a]];
  return { ...cfg, desks: { ...cfg.desks, [zone]: row } };
}

/** ชื่อที่โชว์บนป้าย — ชื่อเล่น ถ้าไม่มีใช้ชื่อตำแหน่ง */
export const displayName = (cfg: SceneConfig, w: OfficeWorker) => cfg.looks[w.id]?.nick || w.title;

/**
 * ท่าทาง = อยู่ห้องไหน ทำอะไร
 * work นั่งโต๊ะพิมพ์งาน · sleep หลับที่โต๊ะ + นาฬิกาปลุกแดง (งานตั้งเวลาที่ติดแค่รหัสลับ) · lounge มุมพัก (ว่าง)
 * counter เคาน์เตอร์ (รอคน) · repair ห้องซ่อม (ติดปัญหา) · away นั่งโต๊ะจอดับ (ยังไม่มีบันทึก)
 */
export type Pose = "work" | "sleep" | "lounge" | "counter" | "repair" | "away";
export function workerPose(w: OfficeWorker, live: WorkerLive | undefined): Pose {
  const s = live?.status;
  if (!s || s === "unknown") return "away";
  if (s === "error") return w.cron && live?.fix === CRON_SECRET_FIX ? "sleep" : "repair";
  if (s === "warn") return "counter";
  if (s === "idle") return "lounge";
  return "work";
}

/** ติดปัญหา (ป้ายแดงบนห้อง/แท็บ) */
export const isTrouble = (p: Pose) => p === "repair" || p === "sleep";

export const POSE_LABEL: Record<Pose, { th: string; en: string }> = {
  work: { th: "นั่งโต๊ะ · ทำงานปกติ", en: "At desk · working" },
  sleep: { th: "หลับ · นาฬิกาปลุกเสีย", en: "Asleep · alarm broken" },
  lounge: { th: "มุมพัก · ว่าง", en: "Lounge · idle" },
  counter: { th: "เคาน์เตอร์ · รอคน", en: "Counter · waiting" },
  repair: { th: "ห้องซ่อม · ติดปัญหา", en: "Repair room · problem" },
  away: { th: "จอดับ · ยังไม่มีบันทึก", en: "Screen off · no record" },
};

/** สรุปสิ่งที่เปลี่ยน (ใช้เขียนประวัติ audit) */
export function sceneChanges(before: SceneConfig, after: SceneConfig): string[] {
  const out: string[] = [];
  if (before.theme !== after.theme) out.push(`theme:${before.theme}→${after.theme}`);
  const moved = OFFICE_WORKERS.filter((w) => before.desks[w.zone].indexOf(w.id) !== after.desks[w.zone].indexOf(w.id)).map((w) => w.id);
  if (moved.length) out.push(`desks:${moved.join(",")}`);
  for (const w of OFFICE_WORKERS) {
    const a = before.looks[w.id], b = after.looks[w.id];
    if (!a || !b) continue;
    const f = (["species", "fur", "shirt", "nick"] as const).filter((k) => a[k] !== b[k]);
    if (f.length) out.push(`look:${w.id}(${f.join("/")})`);
  }
  return out;
}
