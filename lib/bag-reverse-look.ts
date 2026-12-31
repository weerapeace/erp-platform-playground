/**
 * 🎨 หน้าตาของกระเป๋าในงานแกะแบบ (สูตรบริสุทธิ์): ผิวแยกชิ้น · แสง · ชนิดซิป · ของข้างใน — เจ้าของเลือก 2026-12-30
 *   เก็บใน template.reverse (skin / light / hw / hz) ไม่มีตารางใหม่ · ผิวมาจากของกลาง lib/surface-skins · บรรยากาศแสงมาจาก lib/bag-look
 */
import { FINISH_HEX, MOODS, type Finish as MetalFinish, type LookLight } from "@/lib/bag-look";
import { toothOf } from "@/lib/bag-reverse-library";
import { GRAIN, SKINS, skinOf } from "@/lib/surface-skins";
import type { BagModel, L2, PartId, ReverseState } from "@/lib/bag-reverse";

/* ───────── ผิวแยกชิ้น ───────── */
/** ส่วนที่ตั้งผิวแยกได้ · body = ทั้งใบ (ส่วนที่ไม่ได้ตั้งเองใช้ตามนี้) */
export type SkinSlot = "body" | "F" | "B" | "G" | "FO" | "ZS" | "HD" | "PK";
/** tex ว่าง = ตามเนื้อผ้าเดิม · photo = รูปผ้าของเรา (รหัสไฟล์ + กว้างจริง ซม.) · col ไม่มี = สีผ้านอก */
export type PieceSkin = { tex: string; gloss: number; grain: number; col?: string; photo?: { key: string; cm: number; /** แผ่นลายที่ทำขอบให้ต่อกันแล้ว */ tile?: true } };
export const SLOT_NAME: Record<SkinSlot, L2> = { body: ["ทั้งใบ", "Whole bag"], F: ["ชิ้นหน้า", "Front"], B: ["ชิ้นหลัง", "Back"], G: ["ข้าง+ก้น", "Gusset"], FO: ["ฝา", "Flap"], ZS: ["แถบซิป", "Zip strips"], HD: ["หูและสายผ้า", "Handles, straps"], PK: ["ช่องที่เพิ่ม", "Added pockets"] };
const SLOT_OF: Partial<Record<PartId, SkinSlot>> = { F: "F", B: "B", G: "G", FO: "FO", FI: "FO", ZF: "ZS", ZB: "ZS", HD: "HD", SP: "HD", LP: "HD" };
export const slotOf = (id: PartId): SkinSlot | null => (/^[QW]\d$/.test(id) ? "PK" : SLOT_OF[id] ?? null);
export const PLAIN_SKIN: PieceSkin = { tex: "", gloss: 30, grain: 100 };
export const PHOTO_CM = { min: 1, max: 60 } as const;
/** ผิวของชิ้นนี้ (ตั้งเอง → ทั้งใบ → ผ้าเดิม) */
export const skinFor = (S: ReverseState, id: PartId): PieceSkin => { const k = slotOf(id); return (k && S.skin[k]) || S.skin.body || PLAIN_SKIN; };
export const colourFor = (S: ReverseState, id: PartId) => skinFor(S, id).col ?? S.col.body;
/** ส่วนที่มีจริงในใบนี้ */
export function skinSlots(m: BagModel): SkinSlot[] {
  const o = new Set<SkinSlot>(["body"]); for (const id of m.ids()) if (!m.isLin(id)) { const k = slotOf(id); if (k && !(k === "PK" && m.get().pk.find((p) => `Q${p.k}` === id)?.kind === "zip")) o.add(k); }
  return (Object.keys(SLOT_NAME) as SkinSlot[]).filter((k) => o.has(k));
}
/** ผิวที่เลือกได้ในหน้านี้: ผ้าเดิม · ภาพผิวจริง 18 แบบ · PU เงา */
export const TEX_PU = "pu-smooth";
export const SKIN_CHOICES: { key: string; name: L2; group: "leather" | "fabric" }[] = [
  ...SKINS.filter((s) => s.group === "leather").map((s) => ({ key: s.key as string, name: [s.th, s.en] as L2, group: s.group })), { key: TEX_PU, name: ["PU เงา", "Glossy PU"], group: "leather" },
  { key: "", name: ["ตามเนื้อผ้า", "Plain cloth"], group: "fabric" }, ...SKINS.filter((s) => s.group === "fabric").map((s) => ({ key: s.key as string, name: [s.th, s.en] as L2, group: s.group })),
];
export const glossOf = (tex: string) => skinOf(tex)?.gloss ?? (tex === TEX_PU ? 92 : PLAIN_SKIN.gloss);

/* ───────── ซิป ───────── */
export type ZipKind = "metal" | "plastic" | "coil" | "water" | "zi" | "rev";
export const ZIP_KIND: Record<string, L2> = { metal: ["ฟันโลหะ", "Metal teeth"], plastic: ["ฟันวิสลอน", "Moulded plastic"], coil: ["ฟันไนลอน", "Nylon coil"], rev: ["ไนลอนกลับหลัง", "Reverse coil"], water: ["ซิปกันน้ำ", "Waterproof"], zi: ["ซิปซ่อน", "Invisible"] };
export const ZIP_HOW: Record<string, L2> = {
  rev: ["ฟันอยู่ด้านหลัง หน้าเรียบ ต้องใช้หัวกลับ", "Teeth at the back, smooth face; needs a reverse slider"],
  metal: ["แข็งแรง ดูแพง หนักกว่าแบบอื่น", "Strong and premium, heavier"], plastic: ["ฟันใหญ่ เบา ไม่ขึ้นสนิม", "Chunky, light, never rusts"], coil: ["โค้งตามมุมได้ดี ใช้กับกระเป๋าทั่วไป", "Bends round corners, the everyday choice"],
  water: ["ผ้าซิปเคลือบ ฟันหันเข้าใน กันละอองน้ำ ไม่ใช่กันจม", "Coated tape with hidden teeth, splash-proof only"], zi: ["ปิดแล้วไม่เห็นฟัน เหมาะกับงานเรียบ ไม่เหมาะกับของหนัก", "No teeth when shut; not for heavy loads"],
};
export const ZIP_SIZES = [3, 5, 8, 10] as const;
/** ขนาดที่ใช้กันจริงของแต่ละชนิด */
export const ZIP_SIZES_OF: Record<string, readonly number[]> = { metal: ZIP_SIZES, plastic: ZIP_SIZES, coil: ZIP_SIZES, rev: ZIP_SIZES, water: [3, 5, 8], zi: [3] };
export const zipSize = (kind: string, n: number) => { const a = ZIP_SIZES_OF[kind] ?? ZIP_SIZES; return a.reduce((p, q) => (Math.abs(q - n) < Math.abs(p - n) ? q : p), a[0]); };
/** ข้อมูลที่บันทึกไว้ก่อนมีหลายชนิด */
export const OLD_ZIP: Record<string, [ZipKind, number]> = { z3: ["coil", 3], z5: ["coil", 5] };
export const zipName = (S: ReverseState): L2 => { const n = toothOf(S.hw)?.name ?? ZIP_KIND[S.hw.zip] ?? ZIP_KIND.coil, z = zipSize(S.hw.zip, S.hz.zipS); return [`${n[0]} #${z}`, `${n[1]} #${z}`]; };
export const ZIP_METAL: Record<MetalFinish, L2> = { silver: ["เงิน", "Silver"], gold: ["ทอง", "Gold"], rose: ["โรสโกลด์", "Rose gold"], black: ["รมดำ", "Gunmetal"], match: ["สีซิป", "Zip colour"] };
export const metalHex = (S: ReverseState) => (S.hw.zf === "match" ? S.col.zip : FINISH_HEX[S.hw.zf as Exclude<MetalFinish, "match">] ?? FINISH_HEX.silver);

/* ───────── ชุดสำเร็จ: กดครั้งเดียวได้ผิว สี และซิปเข้ากัน (ขนาดไม่เปลี่ยน) ───────── */
export type LookSet = { key: string; name: L2; tex: string; body: string; lining: string; zipCol: string; strap: string; zip: ZipKind; size: number; zf: MetalFinish; pull: string };
export const LOOK_SETS: LookSet[] = [
  { key: "classic", name: ["หนังลิ้นจี่ ซิปทอง", "Pebbled, gold zip"], tex: "ph-litchi", body: "#7a2230", lining: "#d9c3b0", zipCol: "#4a141d", strap: "#5c1a25", zip: "metal", size: 5, zf: "gold", pull: "bar" },
  { key: "smart", name: ["ซาฟเฟียโน่ดำ", "Black Saffiano"], tex: "ph-saffiano", body: "#26262a", lining: "#8f8a86", zipCol: "#1b1b1e", strap: "#26262a", zip: "metal", size: 5, zf: "silver", pull: "bar" },
  { key: "sport", name: ["คอร์ดูร่า วิสลอน", "Cordura, plastic zip"], tex: "ph-cordura", body: "#3b4a3f", lining: "#c9b48a", zipCol: "#26302a", strap: "#26302a", zip: "plastic", size: 8, zf: "black", pull: "cord" },
  { key: "rain", name: ["ริปสตอป กันน้ำ", "Ripstop, waterproof"], tex: "ph-ripstop", body: "#2c5f8a", lining: "#c8d3dc", zipCol: "#1d2b38", strap: "#1d2b38", zip: "water", size: 5, zf: "black", pull: "cord" },
  { key: "soft", name: ["แคนวาส ซิปไนลอน", "Canvas, coil zip"], tex: "ph-duck", body: "#cdb78f", lining: "#f0e6d4", zipCol: "#a88d61", strap: "#8a5a34", zip: "coil", size: 5, zf: "gold", pull: "tab" },
  { key: "puffy", name: ["บุนวม ซิปวิสลอน", "Padded, plastic zip"], tex: "ph-puffer", body: "#b9a3c9", lining: "#efe7f3", zipCol: "#e9dff0", strap: "#9883aa", zip: "plastic", size: 5, zf: "match", pull: "ball" },
];
export function applyLookSet(S: ReverseState, k: LookSet) {
  S.skin = { body: { tex: k.tex, gloss: glossOf(k.tex), grain: 100 } };
  Object.assign(S.col, { body: k.body, lining: k.lining, zip: k.zipCol, strap: k.strap }); Object.assign(S.hw, { zip: k.zip, zf: k.zf, pull: k.pull }); S.hz.zipS = zipSize(k.zip, k.size);
}

/* ───────── แสง ───────── */
export const LIGHT_DEFAULT: LookLight = { mood: "studio", dir: -35, power: 100 };

/* ───────── ตรวจข้อมูลก่อนเก็บ ───────── */
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v * 10) / 10)) : d);
const cleanSkin = (raw: unknown, fileKey: (v: unknown) => string): PieceSkin | null => {
  if (!raw || typeof raw !== "object") return null; const o = obj(raw), tex = SKIN_CHOICES.find((c) => c.key === o.tex)?.key ?? "", ph = obj(o.photo), key = fileKey(ph.key);
  return { tex, gloss: Math.round(num(o.gloss, 0, 100, glossOf(tex))), grain: Math.round(num(o.grain, GRAIN.min, GRAIN.max, 100)), ...(typeof o.col === "string" && /^#[0-9a-f]{6}$/i.test(o.col) ? { col: o.col.toLowerCase() } : {}), ...(key ? { photo: { key, cm: num(ph.cm, PHOTO_CM.min, PHOTO_CM.max, 10), ...(ph.tile === true ? { tile: true as const } : {}) } } : {}) };
};
export function cleanSkins(raw: unknown, fileKey: (v: unknown) => string): ReverseState["skin"] {
  const o = obj(raw), out: ReverseState["skin"] = {}; for (const k of Object.keys(SLOT_NAME) as SkinSlot[]) { const s = cleanSkin(o[k], fileKey); if (s) out[k] = s; } return out;
}
export const cleanLight = (raw: unknown): LookLight => { const o = obj(raw), d = LIGHT_DEFAULT; return { mood: MOODS.find((m) => m.key === o.mood)?.key ?? d.mood, dir: num(o.dir, -90, 90, d.dir), power: num(o.power, 40, 160, d.power) }; };

/** ข้อความในประวัติการแก้ไข */
export const skinSummary = (S: ReverseState): string[] => (Object.keys(S.skin) as SkinSlot[]).map((k) => { const s = S.skin[k]!; return `ผิว${SLOT_NAME[k][0]} ${s.photo ? `รูปผ้ากว้าง ${s.photo.cm} ซม.` : `${SKIN_CHOICES.find((c) => c.key === s.tex)?.name[0]} ลาย ${s.grain}%`}`; });

/* ───────── ของข้างใน (ขนาดจริง ซม.) ───────── */
export type StuffKey = "phone" | "wallet" | "note" | "tablet" | "bottle";
export type Stuff = { key: StuffKey; name: L2; w: number; h: number; d: number; round?: true; col: string; /** ภาพบนปุ่ม 24×24 */ art: string };
export const STUFF: Stuff[] = [
  { key: "phone", name: ["มือถือ", "Phone"], w: 7.2, h: 15, d: 0.9, col: "#16181c", art: "M8 3h8v18H8zM11 18.5h2" },
  { key: "wallet", name: ["กระเป๋าสตางค์", "Wallet"], w: 11, h: 9, d: 2, col: "#8a5a34", art: "M4 7h16v11H4zM15 11h5v3h-5" },
  { key: "note", name: ["สมุด A6", "A6 notebook"], w: 10.5, h: 14.8, d: 1.5, col: "#2f6f9f", art: "M6 3h12v18H6zM9 3v18" },
  { key: "tablet", name: ["แท็บเล็ต 11 นิ้ว", "11-inch tablet"], w: 17.9, h: 24.8, d: 0.7, col: "#5b6068", art: "M5 2h14v20H5zM7 5h10v13H7" },
  { key: "bottle", name: ["ขวดน้ำ 500 มล.", "500 ml bottle"], w: 6.6, h: 21, d: 6.6, round: true, col: "#4aa3b5", art: "M10 2h4v4l2 3v13H8V9l2-3z" },
];
export type Placed = Stuff & { ok: boolean; /** จุดกลางก้นของชิ้น */ x: number; y: number; z: number; side: boolean };
/** ที่ว่างในกระเป๋าโดยประมาณ [กว้าง, สูง, ลึก] */
export function roomOf(S: ReverseState, m: BagModel): [number, number, number] | null {
  if (m.shape === "wallet") return null; const f = m.plate("F");
  if (m.shape === "pouch" || !!S.off.gus && m.shape === "tote") return [Math.min(f.wb, f.wt) - 2.4, f.h - 2.6, S.P.D * 0.6];   // ซองเย็บแบน ป่องแค่กลางใบ ขอบกับก้นบาง
  if (m.shape === "barrel") { const d = S.P.H * 0.72; return [Math.min(f.wb, f.wt) - 0.8, d, d]; }   // กล่องที่ใหญ่สุดในวงกลม
  if (m.shape === "bucket") { const w = ((f.wb + f.wt) / Math.PI) * 0.72; return [w, f.h - 0.5, w]; }
  return [Math.min(f.wb, f.wt) - 0.8, f.h - (m.shape === "tote" || m.shape === "flap" ? 0.5 : 1.2), Math.max(0, S.P.D - 0.3)];
}
/** วางของเรียงเป็นชั้นจากหลังมาหน้า ตั้งก่อน ไม่พอค่อยวางนอน · ok = false คือใส่พร้อมของที่เลือกไว้ไม่ได้ */
export function fitStuff(S: ReverseState, m: BagModel, keys: readonly StuffKey[]): Placed[] {
  const room = roomOf(S, m), list = STUFF.filter((s) => keys.includes(s.key)), rows: { z: number; d: number; x: number; in: Placed[] }[] = [], out = new Map<StuffKey, Placed>(); let used = 0;
  for (const s of [...list].sort((a, b) => b.d - a.d)) {
    const p: Placed = { ...s, ok: false, x: 0, y: m.shape === "pouch" ? 1.4 : 0.2, z: 0, side: false }; out.set(s.key, p); if (!room) continue; const [W, H, D] = room;
    for (const side of [false, true]) {
      const w = side ? s.h : s.w, h = side ? s.w : s.h; if (p.ok || w > W || h > H) continue;
      let r = rows.find((q) => q.d >= s.d && q.x + w <= W); if (!r) { if (used + s.d > D + 0.01) continue; r = { z: used, d: s.d, x: 0, in: [] }; rows.push(r); used += s.d + 0.15; }
      Object.assign(p, { ok: true, side, w, h, x: r.x + w / 2, z: r.z + r.d / 2 }); r.x += w + 0.3; r.in.push(p);
    }
  }
  for (const r of rows) for (const p of r.in) { p.x -= (r.x - 0.3) / 2; p.z = used / 2 - 0.075 - p.z; }
  return list.map((s) => out.get(s.key)!);
}
