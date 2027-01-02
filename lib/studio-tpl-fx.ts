// ============================================================
// ✨ การแต่งรูปของชิ้นส่วน/รูปในช่อง บนเทมเพลต Photoshop (แผงกลาง PhotoFxPanel) — กติกาบริสุทธิ์ มีเทสต์
//   ร่างเก็บ "ค่าแต่ง" (look) ไว้กับรูปเดิม แก้ได้ตลอด · ตอนส่งอบเป็นรูปเดียว: key = รูปที่อบแล้ว · fx.src = รูปเดิม (เปิดงานมาแก้ใหม่ได้)
//   ขอบ/เงา/เรืองแสงล้นออกนอกรูป จึงเผื่อขอบรอบรูป pad (% ของความกว้างรูปเดิม) แล้วขยายกรอบตาม รูปข้างในจึงอยู่ที่เดิม
//   ทำไม่ได้: โหมดผสม (ต้องรู้สีที่อยู่ข้างใต้ อบใส่รูปไม่ได้) · มาสก์ · ยางลบในค่าแต่ง (ยางลบใช้ตัวแต่งรูปกลาง ได้ไฟล์ใหม่)
// ============================================================
import { cleanPhotoLook, isEmptyLook, renderPieces, resolveLook, type FxFields, type FxPiece, type PhotoLook } from "@/lib/photo-fx";

export type { PhotoLook };
/** รูปเดิมก่อนอบ + ขอบที่เผื่อ (มีเฉพาะงานที่ส่งแล้ว) */
export type BakedFrom = { src: string; pad: number };
export const PAD_MAX = 60;

const noBlend = (f: FxFields): FxFields => { const { blend: _b, ...rest } = f; return rest; };
/** ค่าแต่งที่เก็บได้ · ไม่มีอะไรให้เห็น = undefined */
export function cleanFxLook(raw: unknown): PhotoLook | undefined {
  const l = cleanPhotoLook(raw, () => null);
  if (!l) return undefined;
  const { adj, ...rest } = l, a = adj && noBlend(adj), out: PhotoLook = { ...rest, ...(a && Object.keys(a).length ? { adj: a } : {}) };
  return isEmptyLook(out) ? undefined : out;
}
/** ชั้นที่วาดจริง เรียงล่าง → บน */
const layers = (look: PhotoLook): FxPiece[] => [{ id: "main", kind: "hueSat", fx: noBlend(resolveLook(look)) }, ...(look.pieces ?? []).filter((p) => !p.hidden).map(({ mask: _m, ...p }) => ({ ...p, fx: noBlend(p.fx) }))];
/** ขอบที่ต้องเผื่อ (% ของความกว้างรูป) ไม่ให้ขอบ/เงา/แสงโดนตัด · หน่วย มม. ของค่าแต่ง = กว้าง ÷ 100 */
export function fxPad(look: PhotoLook | undefined): number {
  if (!look) return 0;
  let n = 0;
  for (const { fx: f } of layers(look)) {
    if (f.stroke && f.stroke.size > 0) n += f.stroke.pos === "in" ? 0 : f.stroke.pos === "center" ? f.stroke.size / 2 : f.stroke.size;
    if (f.shadow && f.shadow.amount > 0) n += Math.max(Math.abs(f.shadow.x), Math.abs(f.shadow.y)) + f.shadow.blur * 1.5;
    if (f.glow && f.glow.amount > 0) n += f.glow.size * 2.1;
    if (f.blur) n += f.blur * 3;
  }
  return Math.min(PAD_MAX, Math.ceil(n));
}
/** ฟิลเตอร์ SVG ของค่าแต่ง รวมเงาและเรืองแสง · widthPx = ความกว้างรูปก่อนเผื่อขอบ */
export function fxFilter(look: PhotoLook, uid: string, widthPx: number): { defs: string; filter: string } | null {
  const r = renderPieces(layers(look), uid, Math.max(0.01, widthPx / 100));
  return r.filter ? { defs: r.defs, filter: r.filter } : null;
}
export const fxFlipY = (look: PhotoLook): boolean => !!resolveLook(look).flipY;

type Box = { w: number; ratio: number };
/** กรอบของรูปที่เผื่อขอบแล้ว (จุดกลางเดิม) */
export const growBox = <T extends Box>(b: T, pad: number): T => { const g = 1 + pad / 50; return pad ? { ...b, w: b.w * g, ratio: g / (1 / b.ratio + pad / 50) } : b; };
export const shrinkBox = <T extends Box>(b: T, pad: number): T => { const g = 1 + pad / 50; return pad ? { ...b, w: b.w / g, ratio: 1 / Math.max(0.01, g / b.ratio - pad / 50) } : b; };

/** ส่วนการแต่งของรูป 1 รูปที่มากับงาน/ร่าง · รูปเดิมใช้ไม่ได้ = ทิ้งค่าแต่งด้วย (รูปที่อบแล้วยังอยู่) */
export function cleanFxPart(o: Record<string, unknown> | undefined, safe: (k: string) => boolean): { look?: PhotoLook; fx?: BakedFrom } {
  const look = cleanFxLook(o?.look);
  if (!look) return {};
  const f = o?.fx as Record<string, unknown> | undefined;
  if (!f || typeof f !== "object") return { look };
  const src = typeof f.src === "string" ? f.src.slice(0, 400) : "", pad = typeof f.pad === "number" && Number.isFinite(f.pad) ? Math.max(0, Math.min(PAD_MAX, f.pad)) : 0;
  return src && !src.startsWith("drive:") && safe(src) ? { look, fx: { src, pad } } : {};
}
/** งานที่ส่งแล้ว → ร่าง: กลับไปใช้รูปเดิม + ค่าแต่ง */
export const unbakePhoto = <T extends { key: string; fx?: BakedFrom }>(p: T): T => { const { fx, ...rest } = p; return (fx ? { ...rest, key: fx.src } : rest) as T; };
