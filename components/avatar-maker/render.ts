/**
 * วาดตัวละครจิบิลง canvas (ของกลาง avatar-maker) — ใช้ในเบราว์เซอร์เท่านั้น
 * ลำดับชั้น: ตัวเปล่า(สีผิว+เสื้อใน) → ตา → คิ้ว → ปาก → ของบนหน้า → ชุด → ผม → ของในมือ → ของบนหัว
 *   ชุดแทนทั้งตัว (fb): ชุดอยู่ล่างสุด → ตัวเปล่าเฉพาะเหนือคอ (AVATAR_NECK_Y) ทับ → หน้า/ผม/หมวกตามปกติ
 */
import {
  AVATAR_H, AVATAR_NECK_Y, AVATAR_W, avatarBrowColor, avatarFullBody, avatarHatClips, avatarHatColor, avatarLayerSrc, type AvatarConfig, type AvatarExtraPart,
} from "@/lib/avatar-parts";
import { clipBelow, clipHairUnderHat, tintCloth, tintFlat, tintHair, tintSkin } from "@/lib/avatar-tint";
import { decodeZones, tintZones } from "@/lib/avatar-zones";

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

/** ระบายสีรูปชิ้นเดียวแล้วคืน ImageData */
function tinted(im: HTMLImageElement, fn: ((d: Uint8ClampedArray) => void) | null) {
  const { x } = scratch();
  x.drawImage(im, 0, 0);
  const d = x.getImageData(0, 0, AVATAR_W, AVATAR_H);
  if (fn) fn(d.data);
  return d;
}

/** วาดตัวละครลง canvas ขนาด 362×620 (พื้นหลังโปร่งใส) */
export async function drawAvatar(target: HTMLCanvasElement, c: AvatarConfig, extra: AvatarExtraPart[] = []): Promise<void> {
  const s = avatarLayerSrc(c, extra);
  const ld = (v: string | null) => (v ? loadAvatarImage(v) : Promise.resolve(null));
  const [b, ey, bw, mo, fa, ou, ha, ht, hi] = await Promise.all([
    ld(s.base), ld(s.eyes), ld(s.brows), ld(s.mouth), ld(s.facc), ld(s.outfit), ld(s.hair), ld(s.hat), ld(s.held),
  ]);
  // ชิ้นจากคลังที่มีแผนที่โซนสี → ระบายตามโซน
  const zp = (cat: AvatarExtraPart["cat"], id: string) => (id.startsWith("u-") ? extra.find((e) => e.cat === cat && e.id === id && e.zones) : undefined);
  const zpEy = zp("eyes", c.eyes), zpOu = zp("outfit", c.outfit), zpHa = zp("hair", c.hair), zpHt = zp("hat", c.hat), zpHi = zp("held", c.held);
  const [zEy, zOu, zHa, zHt, zHi] = await Promise.all([zpEy, zpOu, zpHa, zpHt, zpHi].map((e) => (e?.zones ? loadZoneMap(e.zones).catch(() => null) : Promise.resolve(null))));
  const zt = (z: Uint8Array | null, e: AvatarExtraPart | undefined, main: string, c2: string | undefined, c3: string | undefined, fallback: (d: Uint8ClampedArray) => void) =>
    (d: Uint8ClampedArray) => (z ? tintZones(d, z, { main, dark: e?.dark, skin: c.skin, c2, c3, keyed: !!e?.cm }) : fallback(d));
  const out = scratch();
  const put = (d: ImageData) => { const t = scratch(); t.x.putImageData(d, 0, 0); out.x.drawImage(t.c, 0, 0); };
  const fb = !!ou && avatarFullBody(c, extra);
  const ouD = ou ? tinted(ou, zt(zOu, zpOu, c.oc, c.oc2, c.oc3, (d) => tintCloth(d, c.oc))) : null;
  if (fb && ouD) put(ouD);
  if (b) { const bd = tinted(b, (d) => { tintSkin(d, c.skin); tintCloth(d, "#f3efe9"); }); if (fb) clipBelow(bd.data, AVATAR_NECK_Y, AVATAR_W); put(bd); }
  if (ey) put(tinted(ey, zt(zEy, zpEy, c.ec, undefined, undefined, (d) => tintCloth(d, c.ec))));
  if (bw) put(tinted(bw, (d) => tintFlat(d, avatarBrowColor(c))));
  if (mo) out.x.drawImage(mo, 0, 0);
  if (fa) out.x.drawImage(fa, 0, 0);
  if (ouD && !fb) put(ouD);
  let hd: ImageData | null = ha ? tinted(ha, zt(zHa, zpHa, c.hc, c.hc2, c.hc3, (d) => tintHair(d, c.hc))) : null;
  const hatColor = avatarHatColor(c);
  const td = ht ? tinted(ht, zHt ? zt(zHt, zpHt, hatColor, c.tc2, c.tc3, () => {}) : hatColor ? (d) => tintCloth(d, hatColor) : null) : null;
  if (hd && td && avatarHatClips(c, extra)) clipHairUnderHat(hd.data, td.data);
  if (hd) put(hd);
  if (hi) put(tinted(hi, zHi ? zt(zHi, zpHi, c.hic, c.hic2, c.hic3, () => {}) : c.hic ? (d) => tintCloth(d, c.hic) : null));
  if (td) put(td);
  hd = null;
  const tx = target.getContext("2d")!;
  target.width = AVATAR_W; target.height = AVATAR_H;
  tx.clearRect(0, 0, AVATAR_W, AVATAR_H);
  tx.drawImage(out.c, 0, 0);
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
  const d = tinted(im, fn);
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
