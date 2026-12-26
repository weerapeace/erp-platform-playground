/**
 * วาดตัวละครจิบิลง canvas (ของกลาง avatar-maker) — ใช้ในเบราว์เซอร์เท่านั้น
 * ลำดับชั้น (lib/avatar-parts.avatarDrawOrder): ตัวเปล่า(สีผิว+เสื้อใน) → ตา → คิ้ว → ปาก → ของบนหน้า → ชุด → ผม → ของในมือ → ของบนหัว
 *   ชิ้นจากคลังตั้งลำดับเองได้ (meta.layer: ทับผม / บนสุด / ใต้ชุด / ถัดจากชั้นใด) · จุดชั้นหลัง (บิตในแผนที่โซน) วาดล่างสุด
 *   ชุดแทนทั้งตัว (fb): ชุดอยู่ล่างสุด → ตัวเปล่าเฉพาะเหนือคอ (AVATAR_NECK_Y) ทับ → หน้า/ผม/หมวกตามปกติ
 */
import {
  AVATAR_H, AVATAR_NECK_Y, AVATAR_W, avatarBrowColor, avatarFullBody, avatarHatClips, avatarDrawOrder, avatarHatColor, avatarLayerSrc, type AvatarConfig, type AvatarDrawKey, type AvatarExtraPart, type AvatarLayerCat,
} from "@/lib/avatar-parts";
import { clipBelow, clipHairUnderHat, tintCloth, tintFlat, tintHair, tintSkin } from "@/lib/avatar-tint";
import { ZONE_BACK, decodeZones, tintZones, zoneHasBack } from "@/lib/avatar-zones";

const cache = new Map<string, Promise<HTMLImageElement>>();
export function loadAvatarImage(src: string): Promise<HTMLImageElement> {
  let p = cache.get(src);
  if (!p) {
    p = new Promise((res, rej) => {
      const im = new Image();
      im.crossOrigin = "anonymous";   // ชิ้นจากคลังอยู่ R2 (ส่งต่อไปโดเมนรูป) — ต้องอ่านกลับจาก canvas ได้
      im.onload = () => res(im);
      im.onerror = () => { cache.delete(src); rej(new Error(`load ${src}`)); };
      im.src = src;
    });
    cache.set(src, p);
  }
  return p;
}

/** แผนที่โซนสีของชิ้นจากคลัง (จำไว้เหมือนรูป) */
const zoneCache = new Map<string, Promise<Uint8Array>>();
export function loadZoneMap(src: string): Promise<Uint8Array> {
  let p = zoneCache.get(src);
  if (!p) {
    p = loadAvatarImage(src).then((im) => { const { x } = scratch(); x.drawImage(im, 0, 0); return decodeZones(x.getImageData(0, 0, AVATAR_W, AVATAR_H).data); });
    p.catch(() => zoneCache.delete(src));
    zoneCache.set(src, p);
  }
  return p;
}
/** ตัวเลือกระบายตามโซน (ไม่มี zones = ระบายอัตโนมัติแบบเดิม) */
export type ZoneTint = { zones: string; dark?: number; c2?: string; c3?: string; skin?: string; /** ชิ้นแบบสีคีย์/สีสำเร็จ */ keyed?: boolean };

function scratch() {
  const c = document.createElement("canvas"); c.width = AVATAR_W; c.height = AVATAR_H;
  return { c, x: c.getContext("2d", { willReadFrequently: true })! };
}

/** ระบายสีรูปชิ้นเดียวแล้วคืน ImageData · จำชั้นล่าสุดไว้ (หน้าปกติ/หลับตา/ยิ้ม/โกรธ ของตัวเดียวกันระบายสีครั้งเดียว) */
const layers = new Map<string, ImageData>();
function tinted(im: HTMLImageElement, look: string, fn: ((d: Uint8ClampedArray) => void) | null) {
  const key = `${im.src}|${look}`, hit = layers.get(key);
  if (hit) { layers.delete(key); layers.set(key, hit); return hit; }
  const { x } = scratch();
  x.drawImage(im, 0, 0);
  const d = x.getImageData(0, 0, AVATAR_W, AVATAR_H);
  if (fn) fn(d.data);
  layers.set(key, d); if (layers.size > 14) layers.delete(layers.keys().next().value as string);
  return d;
}

const copyOf = (d: ImageData) => new ImageData(new Uint8ClampedArray(d.data), d.width, d.height);
/** ชื่อเฉพาะของหน้าตา (ท่า/สีพื้นหลังไม่เกี่ยวกับรูป) */
export const avatarDrawId = (config: AvatarConfig, extra?: AvatarExtraPart[]) => JSON.stringify({ ...config, pose: undefined, bg: undefined })
  + (extra ? extra.map((e) => e.id + e.src + (e.zones ?? "") + (e.dark ?? "") + (e.fb ? "F" : "") + (e.cm ?? "") + (e.z3 ? "3" : "") + (e.ly ? JSON.stringify(e.ly) : "")).join() : "");
/** ตัวละครที่วาดแล้ว (จำไว้ ~200 ตัว · ผังพนักงานที่มีหลายสิบการ์ดไม่ต้องวาดซ้ำตอนลาก/เปิด drawer · ตัวขยับใช้ภาพเดียวกัน) */
const drawn = new Map<string, Promise<HTMLCanvasElement>>();
export function drawCached(key: string, config: AvatarConfig, extra?: AvatarExtraPart[]) {
  let p = drawn.get(key);
  if (!p) {
    const off = document.createElement("canvas");
    p = drawAvatar(off, config, extra).then(() => off);
    p.catch(() => drawn.delete(key));
    drawn.set(key, p);
    if (drawn.size > 200) drawn.delete(drawn.keys().next().value as string);
  }
  return p;
}

/** วาดตัวละครลง canvas ขนาด 362×620 (พื้นหลังโปร่งใส) · ลำดับชั้นตาม avatarDrawOrder (ชิ้นตั้งลำดับเองได้ · จุดชั้นหลังวาดล่างสุด) */
export async function drawAvatar(target: HTMLCanvasElement, c: AvatarConfig, extra: AvatarExtraPart[] = []): Promise<void> {
  const s = avatarLayerSrc(c, extra);
  const ld = (v: string | null) => (v ? loadAvatarImage(v) : Promise.resolve(null));
  const [b, ey, bw, mo, fa, ou, ha, ht, hi] = await Promise.all([
    ld(s.base), ld(s.eyes), ld(s.brows), ld(s.mouth), ld(s.facc), ld(s.outfit), ld(s.hair), ld(s.hat), ld(s.held),
  ]);
  // ชิ้นจากคลังที่มีแผนที่โซนสี → ระบายตามโซน · บิตชั้นหลังในแผนที่ = ส่วนที่วาดหลังตัว
  const zp = (cat: AvatarExtraPart["cat"], id: string) => (id.startsWith("u-") ? extra.find((e) => e.cat === cat && e.id === id && e.zones) : undefined);
  const zpEy = zp("eyes", c.eyes), zpOu = zp("outfit", c.outfit), zpHa = zp("hair", c.hair), zpHt = zp("hat", c.hat), zpHi = zp("held", c.held), zpFa = zp("facc", c.facc);
  const [zEy, zOu, zHa, zHt, zHi, zFa] = await Promise.all([zpEy, zpOu, zpHa, zpHt, zpHi, zpFa].map((e) => (e?.zones ? loadZoneMap(e.zones).catch(() => null) : Promise.resolve(null))));
  const zt = (z: Uint8Array | null, e: AvatarExtraPart | undefined, main: string, c2: string | undefined, c3: string | undefined, fallback: (d: Uint8ClampedArray) => void) =>
    (d: Uint8ClampedArray) => (z ? tintZones(d, z, { main, dark: e?.dark, skin: c.skin, c2, c3, keyed: !!e?.cm }) : fallback(d));
  const tk = (e: AvatarExtraPart | undefined, ...col: (string | undefined | null)[]) => [e?.zones, e?.dark, e?.cm, e ? c.skin : "", ...col].join("|");
  const out = scratch();
  const put = (d: ImageData) => { const t = scratch(); t.x.putImageData(d, 0, 0); out.x.drawImage(t.c, 0, 0); };
  const fb = !!ou && avatarFullBody(c, extra);
  const L: Partial<Record<AvatarDrawKey, ImageData>> = {};
  if (ou) L.outfit = tinted(ou, tk(zpOu, c.oc, c.oc2, c.oc3), zt(zOu, zpOu, c.oc, c.oc2, c.oc3, (d) => tintCloth(d, c.oc)));
  if (b) { let bd = tinted(b, c.skin, (d) => { tintSkin(d, c.skin); tintCloth(d, "#f3efe9"); }); if (fb) { bd = copyOf(bd); clipBelow(bd.data, AVATAR_NECK_Y, AVATAR_W); } L.base = bd; }
  if (ey) L.eyes = tinted(ey, tk(zpEy, c.ec), zt(zEy, zpEy, c.ec, undefined, undefined, (d) => tintCloth(d, c.ec)));
  if (bw) L.brows = tinted(bw, avatarBrowColor(c), (d) => tintFlat(d, avatarBrowColor(c)));
  if (mo) L.mouth = tinted(mo, "", null);
  if (fa) L.facc = tinted(fa, "", null);
  let hd: ImageData | null = ha ? tinted(ha, tk(zpHa, c.hc, c.hc2, c.hc3), zt(zHa, zpHa, c.hc, c.hc2, c.hc3, (d) => tintHair(d, c.hc))) : null;
  const hatColor = avatarHatColor(c);
  const td = ht ? tinted(ht, tk(zpHt, hatColor, c.tc2, c.tc3), zHt ? zt(zHt, zpHt, hatColor, c.tc2, c.tc3, () => {}) : hatColor ? (d) => tintCloth(d, hatColor) : null) : null;
  if (hd && td && avatarHatClips(c, extra)) { hd = copyOf(hd); clipHairUnderHat(hd.data, td.data); }
  if (hd) L.hair = hd;
  if (hi) L.held = tinted(hi, tk(zpHi, c.hic, c.hic2, c.hic3), zHi ? zt(zHi, zpHi, c.hic, c.hic2, c.hic3, () => {}) : c.hic ? (d) => tintCloth(d, c.hic) : null);
  if (td) L.hat = td;
  const zOf: Partial<Record<AvatarLayerCat, Uint8Array | null>> = { facc: zFa, outfit: zOu, hair: zHa, held: zHi, hat: zHt };
  const back: Partial<Record<AvatarLayerCat, boolean>> = {};
  for (const k of ["facc", "outfit", "hair", "held", "hat"] as const) if (L[k] && zoneHasBack(zOf[k])) back[k] = true;
  for (const st of avatarDrawOrder(c, extra, back)) {
    const d = L[st.k]; if (!d) continue;
    if (!st.part) { put(d); continue; }
    put(splitBack(d, zOf[st.k as AvatarLayerCat]!, st.part === "back"));
  }
  const tx = target.getContext("2d")!;
  target.width = AVATAR_W; target.height = AVATAR_H;
  tx.clearRect(0, 0, AVATAR_W, AVATAR_H);
  tx.drawImage(out.c, 0, 0);
}
/** แยกชิ้นเป็นส่วนชั้นหลัง (back) / ส่วนหน้า ตามบิต ZONE_BACK */
function splitBack(d: ImageData, z: Uint8Array, wantBack: boolean): ImageData {
  const o = new ImageData(new Uint8ClampedArray(d.data), d.width, d.height), a = o.data;
  for (let p = 0; p < z.length; p++) if (!!(z[p] & ZONE_BACK) !== wantBack) a[p * 4 + 3] = 0;
  return o;
}

/** ปุ่มตัวเลือก: รูปชิ้นเดียวระบายสี → data URL (จำไว้ไม่ทำซ้ำ) */
const thumbCache = new Map<string, string>();
export async function tintedPartUrl(src: string, mode: "cloth" | "flat" | "hair" | "none", color: string, zt?: ZoneTint | null): Promise<string> {
  const key = `${src}|${mode}|${color}${zt ? `|${zt.zones}|${zt.dark ?? ""}|${zt.c2 ?? ""}|${zt.c3 ?? ""}|${zt.keyed ? "k" : ""}|${zt.skin ?? ""}` : ""}`;
  const hit = thumbCache.get(key); if (hit) return hit;
  const [im, z] = await Promise.all([loadAvatarImage(src), zt ? loadZoneMap(zt.zones).catch(() => null) : Promise.resolve(null)]);
  const fn = z ? (d: Uint8ClampedArray) => tintZones(d, z, { main: color, dark: zt?.dark, skin: zt?.skin ?? "#fbe0cf", c2: zt?.c2, c3: zt?.c3, keyed: zt?.keyed, flat: mode === "flat" })
    : mode === "cloth" ? (d: Uint8ClampedArray) => tintCloth(d, color)
    : mode === "flat" ? (d: Uint8ClampedArray) => tintFlat(d, color)
    : mode === "hair" ? (d: Uint8ClampedArray) => tintHair(d, color) : null;
  const d = tinted(im, key, fn);
  const t = scratch(); t.x.putImageData(d, 0, 0);
  const url = t.c.toDataURL();
  thumbCache.set(key, url);
  return url;
}

/** รูปโปรไฟล์: ครอปครึ่งตัวสี่เหลี่ยมจัตุรัส พื้นสีพื้นหลัง → PNG Blob */
export async function avatarProfileBlob(c: AvatarConfig, size = 512, extra: AvatarExtraPart[] = []): Promise<Blob> {
  const full = document.createElement("canvas");
  await drawAvatar(full, c, extra);
  const sq = document.createElement("canvas"); sq.width = size; sq.height = size;
  const x = sq.getContext("2d")!;
  x.fillStyle = c.bg; x.fillRect(0, 0, size, size);
  // ส่วนหัว+ไหล่ (ช่อง 300×300 กลางภาพ เริ่มเหนือหมวกเล็กน้อย)
  x.drawImage(full, 31, 60, 300, 300, 0, 0, size, size);
  return await new Promise<Blob>((res, rej) => sq.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), "image/png"));
}
