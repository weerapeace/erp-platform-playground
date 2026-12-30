/**
 * 👜 หน้าตาพรีเมียมของกระเป๋ากล่องซิปรอบ (สูตรบริสุทธิ์ ไม่มีหน้าจอ) — เจ้าของสั่ง 2026-12-23
 *   ผิววัสดุแยกชิ้น (ตัว / ข้าง / หู / กุ๊นขอบ) · ด้าย · ซิป (ฟัน ผ้า หัว) · อะไหล่ (ตัวดึง หู สีโลหะ ป้าย) · ซับใน · แสง
 *   เก็บใน pattern_projects.template.look (ไม่มีตารางใหม่) · รูปลายซับ/โลโก้เก็บเป็นรหัสไฟล์ (r2 key) ไม่ใช่ตัวรูป
 *   lookHardware = รายการอะไหล่ต่อกระเป๋า 1 ใบ → เลือกวัสดุตีราคาแล้วไปเป็นแถวใน template.trims (รหัส look_*)
 *
 * ใช้ที่: components/bag-look-3d · app/pattern-studio/[id]/editor · เทสต์ lib/__tests__/bag-look.test.ts · คู่มือ docs/bag-look-3d.md
 */
import type { ProjectTrim, TrimMat } from "@/lib/pattern-trims";
import { GRAIN, SKINS, type SkinKey } from "@/lib/surface-skins";

type Opt<K extends string> = { key: K; th: string; en: string };
const opts = <K extends string>(rows: [K, string, string][]): Opt<K>[] => rows.map(([key, th, en]) => ({ key, th, en }));

export type LookTex = "leather-smooth" | "leather-grain" | "pu-cross" | "croc" | "quilt" | "canvas-coarse" | "suede" | SkinKey;
export const LOOK_TEX = opts<LookTex>([["leather-smooth", "หนังเรียบ", "Smooth leather"], ["leather-grain", "ลายลิ้นจี่", "Pebble grain"], ["pu-cross", "ซาฟเฟียโน", "Saffiano"], ["croc", "ลายจระเข้", "Croc"], ["quilt", "เย็บข้าวหลามตัด", "Quilted"], ["canvas-coarse", "แคนวาส", "Canvas"], ["suede", "หนังกลับ", "Suede"], ...SKINS.map((s): [LookTex, string, string] => [s.key, s.th, s.en])]);
export type PartLook = { color: string; tex: LookTex; /** เงา 0–100 */ gloss: number; /** ขนาดลาย 25–400 % */ grain: number; /** ความนูน 0–150 % */ deep: number };
export type LookPart = "body" | "side" | "hand" | "pipe";
export const LOOK_PARTS = opts<LookPart>([["body", "ตัวกระเป๋า", "Body"], ["side", "แถบข้าง", "Side bands"], ["hand", "หูหิ้ว", "Handle"], ["pipe", "กุ๊นขอบ", "Piping"]]);

export type Finish = "match" | "gold" | "silver" | "rose" | "black";
export const FINISHES = opts<Finish>([["match", "สีเดียวกับซิป", "Match zip"], ["gold", "ทอง", "Gold"], ["silver", "เงิน", "Silver"], ["rose", "โรสโกลด์", "Rose gold"], ["black", "รมดำ", "Gunmetal"]]);
export const FINISH_HEX: Record<Exclude<Finish, "match">, string> = { gold: "#e0b768", silver: "#dfe2e6", rose: "#e0a591", black: "#4a494e" };
export type Teeth = "plastic" | "metal" | "coil";
export const TEETH = opts<Teeth>([["plastic", "พลาสติก", "Plastic"], ["metal", "โลหะ", "Metal"], ["coil", "ไนลอน", "Coil"]]);
export type Pull = "flower" | "heart" | "ring" | "bar" | "tassel";
export const PULLS = opts<Pull>([["flower", "ดอกไม้", "Flower"], ["heart", "หัวใจ", "Heart"], ["ring", "ห่วง", "Ring"], ["bar", "แท่ง", "Bar"], ["tassel", "พู่หนัง", "Tassel"]]);
export type Hand = "flat" | "roll" | "chain";
export const HANDS = opts<Hand>([["flat", "หูแบน", "Flat strap"], ["roll", "หูม้วน + ห่วง", "Rolled + rings"], ["chain", "โซ่", "Chain"]]);
export type TagKind = "cloth" | "metal" | "emb" | "none";
export const TAGS = opts<TagKind>([["cloth", "ป้ายผ้า", "Woven"], ["metal", "แผ่นโลหะ", "Metal"], ["emb", "ปั๊มจม", "Debossed"], ["none", "ไม่มี", "None"]]);
export type LiningKind = "apple" | "gingham" | "fur" | "satin" | "own";
export const LININGS = opts<LiningKind>([["apple", "แอปเปิล โบว์", "Apple & bow"], ["gingham", "ตาราง", "Gingham"], ["fur", "ขนขาว", "White fur"], ["satin", "ซาติน", "Satin"], ["own", "ลายของเรา", "Our print"]]);
/** ไฟของภาพ 3 มิติ (ใช้ร่วมกับงานแกะแบบจากใบจริง) */
export type LookLight = { mood: Mood; dir: number; power: number };
export type Mood = "studio" | "soft" | "sun" | "dark";
export const MOODS = opts<Mood>([["studio", "สตูดิโอ", "Studio"], ["soft", "นุ่ม", "Soft"], ["sun", "แดดบ่าย", "Afternoon sun"], ["dark", "มืดหรู", "Moody dark"]]);

export type BagLook = {
  parts: { body: PartLook } & Record<Exclude<LookPart, "body">, PartLook | null>;   // null = เหมือนตัวกระเป๋า
  front: "clear" | "solid"; thread: string;
  zip: { tape: string; teeth: Teeth; finish: Finish };
  pull: Pull; metal: Finish; hand: Hand;
  tag: { kind: TagKind; text: string; /** รูปโลโก้ (r2 key) */ key?: string };
  lining: { kind: LiningKind; /** รูปลาย (r2 key) เมื่อ kind = own */ key?: string; /** ลายกว้างจริงกี่ซม. */ cm: number };
  light: { mood: Mood; dir: number; power: number; shadow: number };
};
/** ค่าตั้งต้น = ชุดที่เจ้าของเลือกในตัวอย่างรอบ 2 (จระเข้ · ซิปไนลอน · หัวซิปดอกไม้ · หูแบน · สตูดิโอ) */
export const LOOK_DEFAULT: BagLook = {
  parts: { body: { color: "#b02c38", tex: "croc", gloss: 45, grain: 100, deep: 60 }, side: null, hand: null, pipe: null },
  front: "clear", thread: "#e79aa5", zip: { tape: "#d81f3c", teeth: "coil", finish: "gold" }, pull: "flower", metal: "match", hand: "flat",
  tag: { kind: "cloth", text: "Pixie Dustie" }, lining: { kind: "apple", cm: 24 }, light: { mood: "studio", dir: 35, power: 100, shadow: 50 },
};
export const partOf = (l: BagLook, p: LookPart): PartLook => l.parts[p] ?? l.parts.body;

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {});
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const hex = (v: unknown, d: string) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : d);
const one = <K extends string>(list: Opt<K>[], v: unknown, d: K): K => list.find((o) => o.key === v)?.key ?? d;
/** รหัสไฟล์ในคลัง — ไม่รับลิงก์เต็ม / data: */
const fileKey = (v: unknown) => (typeof v === "string" && v.length > 0 && v.length <= 400 && !/^(https?:|data:|blob:|\/)/i.test(v) ? v : undefined);
const cleanPart = (raw: unknown, d: PartLook): PartLook => { const o = obj(raw); return { color: hex(o.color, d.color), tex: one(LOOK_TEX, o.tex, d.tex), gloss: num(o.gloss, 0, 100, d.gloss), grain: num(o.grain, GRAIN.min, GRAIN.max, d.grain), deep: num(o.deep, 0, 150, d.deep) }; };
/** ตรวจค่าจากฐานข้อมูล — ช่องที่หาย/ผิด = ค่าตั้งต้น */
export function cleanLook(raw: unknown): BagLook {
  const d = LOOK_DEFAULT, o = obj(raw), ps = obj(o.parts), body = cleanPart(ps.body, d.parts.body), z = obj(o.zip), g = obj(o.tag), n = obj(o.lining), l = obj(o.light);
  const sub = (k: string) => (ps[k] && typeof ps[k] === "object" ? cleanPart(ps[k], body) : null);
  const gKey = fileKey(g.key), nKey = fileKey(n.key), kind = one(LININGS, n.kind, d.lining.kind);
  return {
    parts: { body, side: sub("side"), hand: sub("hand"), pipe: sub("pipe") }, front: o.front === "solid" ? "solid" : "clear", thread: hex(o.thread, d.thread),
    zip: { tape: hex(z.tape, d.zip.tape), teeth: one(TEETH, z.teeth, d.zip.teeth), finish: one(FINISHES, z.finish, d.zip.finish) },
    pull: one(PULLS, o.pull, d.pull), metal: one(FINISHES, o.metal, d.metal), hand: one(HANDS, o.hand, d.hand),
    tag: { kind: one(TAGS, g.kind, d.tag.kind), text: typeof g.text === "string" ? g.text.slice(0, 30) : d.tag.text, ...(gKey ? { key: gKey } : {}) },
    lining: { kind: kind === "own" && !nKey ? d.lining.kind : kind, cm: num(n.cm, 4, 60, d.lining.cm), ...(nKey ? { key: nKey } : {}) },
    light: { mood: one(MOODS, l.mood, d.light.mood), dir: num(l.dir, -90, 90, d.light.dir), power: num(l.power, 40, 160, d.light.power), shadow: num(l.shadow, 0, 100, d.light.shadow) },
  };
}

export type HwRow = { id: string; th: string; en: string; qty: number };
/** ห่วง/โซ่ไม่มีแบบ "สีเดียวกับซิป" → เลือก match แล้วใช้ทอง (ภาพ 3D วาดทองเหมือนกัน) */
/** อะไหล่นับชิ้นต่อกระเป๋า 1 ใบ (ซิปคิดจากขอบซิปบนแพทเทิร์นอยู่แล้ว จึงไม่อยู่ในนี้) */
export function lookHardware(l: BagLook): HwRow[] {
  const name = <K extends string>(list: Opt<K>[], k: K) => list.find((o) => o.key === k)!, f = name(FINISHES, l.metal), ring = l.metal === "match" ? name(FINISHES, "gold") : f, p = name(PULLS, l.pull), rows: HwRow[] = [];
  rows.push({ id: "look_pull", th: `ตัวดึงซิป ${p.th} (${f.th})`, en: `Zip pull ${p.en} (${f.en})`, qty: 2 });
  if (l.hand !== "flat") rows.push({ id: "look_ring", th: `ห่วงหูหิ้ว (${ring.th})`, en: `Handle ring (${ring.en})`, qty: 2 });
  if (l.hand === "chain") rows.push({ id: "look_chain", th: `โซ่หูหิ้ว (${ring.th})`, en: `Handle chain (${ring.en})`, qty: 1 });
  if (l.hand === "flat" && l.metal !== "match") rows.push({ id: "look_rivet", th: `หมุดโคนหู (${f.th})`, en: `Handle rivet (${f.en})`, qty: 2 });
  if (l.tag.kind === "cloth" || l.tag.kind === "metal") { const t = name(TAGS, l.tag.kind); rows.push({ id: "look_tag", th: `ป้ายแบรนด์ ${t.th}`, en: `Brand tag ${t.en}`, qty: 1 }); }
  return rows;
}
/** วัสดุที่เลือกให้อะไหล่ → แถวซิป/อะไหล่ของแพทเทิร์น · แถวที่ผู้ใช้ใส่เอง (ไม่ใช่ look_*) ไม่ถูกแตะ */
export function mergeLookTrims(trims: ProjectTrim[], look: BagLook, mats: Record<string, TrimMat | null | undefined>): ProjectTrim[] {
  const old = new Map(trims.map((t) => [t.id, t]));
  const rows = lookHardware(look).flatMap((h): ProjectTrim[] => { const m = mats[h.id]; return m ? [{ id: h.id, name: h.th, mat: m, qty: old.get(h.id)?.mat.id === m.id ? old.get(h.id)!.qty : h.qty, ...(m.mode === "length" ? { len: old.get(h.id)?.len ?? 1 } : {}) }] : []; });
  return [...trims.filter((t) => !t.id.startsWith("look_")), ...rows];
}

// ── รูปนางแบบจาก AI
export type LookScene = "studio" | "cafe" | "street";
export const LOOK_SCENES = opts<LookScene>([["studio", "สตูดิโอพื้นเรียบ", "Plain studio"], ["cafe", "คาเฟ่", "Café"], ["street", "เดินเมือง", "City street"]]);
const SCENE_EN: Record<LookScene, string> = {
  studio: "in a photo studio with a plain soft off-white backdrop and softbox light", cafe: "standing beside a bright café window, warm morning light, softly blurred background", street: "walking on a clean city street in soft daylight, softly blurred background",
};
export const lookPhotoPrompt = (scene: LookScene, w: number, h: number, d: number) =>
  `Photorealistic fashion catalogue photo. A fictional adult woman, about 30, about 162 cm tall, in a simple modest neutral outfit, holds this handbag by its top handle ${SCENE_EN[scene]}. ` +
  `The attached images are 3D renders of the exact same bag from different angles. Keep its shape, proportions, colours, material grain, stitching, piping, zip, zip pulls, handle, lining and front panel exactly as shown. Real size: ${w} cm wide, ${h} cm tall, ${d} cm deep, so it is a small bag next to her body. ` +
  "The front of the bag faces the camera and is fully visible and in sharp focus. Natural hands with five fingers. Do not add any text, logo or extra decoration.";
export const MAX_LOOK_PHOTOS = 12;
/** ราคาประมาณต่อรูป (gpt-image-1 คุณภาพกลาง แนวตั้ง + อ่านภาพ 3D 3 มุม) — ใช้ทั้งปุ่มและบันทึกค่าใช้จ่าย */
export const LOOK_PHOTO_THB = 3;
/** รูปที่สร้างไว้ (template.lookPhotos) — แยกจาก look เพื่อไม่ให้ปุ่มย้อนกลับ/ล้างการแต่งทำรูปที่เสียเงินหาย */
export const cleanLookPhotos = (raw: unknown): string[] => (Array.isArray(raw) ? [...new Set(raw.flatMap((k) => fileKey(k) ?? []))].slice(-MAX_LOOK_PHOTOS) : []);

/** ข้อความสั้นสำหรับประวัติการแก้ไข */
export function lookText(raw: unknown): string | null {
  if (!raw || typeof raw !== "object") return null;
  const l = cleanLook(raw), th = <K extends string>(list: Opt<K>[], k: K) => list.find((o) => o.key === k)?.th ?? k;
  const part = (p: LookPart) => { const v = l.parts[p]; return v ? [`${th(LOOK_PARTS, p)} ${th(LOOK_TEX, v.tex)} ${v.color} เงา ${v.gloss} ลาย ${v.grain} นูน ${v.deep}`] : []; };
  return [...LOOK_PARTS.flatMap((p) => part(p.key)), l.front === "clear" ? "หน้าใส" : "หน้าหนัง", `ด้าย ${l.thread}`, `ซิป ${th(TEETH, l.zip.teeth)} ${th(FINISHES, l.zip.finish)} ${l.zip.tape}`, `ตัวดึง ${th(PULLS, l.pull)}`, `อะไหล่ ${th(FINISHES, l.metal)}`, th(HANDS, l.hand), `ป้าย ${th(TAGS, l.tag.kind)} ${l.tag.text}${l.tag.key ? ` (${l.tag.key})` : ""}`, `ซับ ${th(LININGS, l.lining.kind)} ${l.lining.cm} ซม.${l.lining.key ? ` (${l.lining.key})` : ""}`, `แสง ${th(MOODS, l.light.mood)} ${l.light.dir}/${l.light.power}/${l.light.shadow}`].join(" · ");
}
