/**
 * 👁 "ดูของจริง" งานสลักชื่อ — กติกากลาง (ใช้ได้ทั้งหน้าเว็บและ API · ไม่แตะฐานข้อมูล)
 *
 * เจ้าของสั่ง 2026-12-12 (widget แบบ A + ข้อเสนอ 1-6): งานพิเศษสลักชื่อต้องกดดูรูปจริงได้ เหมือนปั๊มชื่อบนเว็บร้าน
 *   - ค่าตำแหน่ง/เอฟเฟกต์ = ชุดเดียวกับเว็บร้าน (store_listings.web_personalize · lib/website-personalize) — แก้ที่ไหนก็เปลี่ยนทั้งคู่
 *   - "ดูในงานพิเศษ" ไม่ขึ้นกับสวิตช์ปั๊มชื่อบนเว็บ (config.enabled) — ตั้งตำแหน่งไว้ดูภายในได้โดยไม่เปิดให้ลูกค้าปั๊มบนเว็บ (ข้อเสนอ 2)
 *   - รูปแบบ/ตำแหน่งของงานสลัก (พิมพ์จม/ฟอยเงิน/ฟอยทอง · มุมขวา/ตรงกลาง) แปลงเป็นแบบของเว็บ (emboss/silver/gold · right/center)
 * ข้อมูลรุ่น/สี/รูป = lib/engrave-look-server (API /api/order-ops?t=engrave_look) · หน้าจอ = components/engrave-look
 */
import { ENGRAVE_POSITIONS, type EngravePosition, type EngraveType } from "@/lib/order-ops";
import {
  personalizeSnapshot,
  type PersonalizeConfig,
  type PersonalizePositionKey,
  type PersonalizePreviewSnap,
  type PersonalizeStyle,
} from "@/lib/website-personalize";

export const ENGRAVE_STYLE_OF: Record<EngraveType, PersonalizeStyle> = { "พิมพ์จม": "emboss", "ฟอยเงิน": "silver", "ฟอยทอง": "gold" };
export const ENGRAVE_POS_OF: Record<EngravePosition, PersonalizePositionKey> = { "มุมขวา": "right", "ตรงกลาง": "center", "แนวตั้ง": "vertical", "แนวนอน": "horizontal" };

/** รูปแบบสลัก → แบบของเว็บ (ไม่รู้จัก = พิมพ์จม) */
export const engraveStyleOf = (type: string | null | undefined): PersonalizeStyle => ENGRAVE_STYLE_OF[type as EngraveType] ?? "emboss";
/** ตำแหน่งสลัก → ตำแหน่งของเว็บ (ไม่รู้จัก = มุมขวา) */
export const engravePosOf = (pos: string | null | undefined): PersonalizePositionKey => ENGRAVE_POS_OF[pos as EngravePosition] ?? "right";

/**
 * ตำแหน่งที่ให้เลือกของรุ่นนี้ (เจ้าของเลือก 2026-12-13 ข้อเสนอ 1: โชว์เฉพาะตำแหน่งที่รุ่นเปิดไว้ เช่น WK46 = แนวตั้ง/แนวนอน)
 * ยังไม่ได้ตั้งตำแหน่ง/ไม่ได้เปิดสักจุด = ทุกตำแหน่ง · current = ค่าที่เลือกอยู่แต่รุ่นปิดไว้ → ต่อท้ายให้เห็น (ไม่หายเงียบ ๆ)
 */
export function engravePositionsFor(config: Pick<PersonalizeConfig, "positions"> | null | undefined, current?: string | null): EngravePosition[] {
  const on = config ? ENGRAVE_POSITIONS.filter((x) => config.positions.some((p) => p.enabled && p.key === ENGRAVE_POS_OF[x])) : [];
  const list: EngravePosition[] = on.length ? on : [...ENGRAVE_POSITIONS];
  if (current && (ENGRAVE_POSITIONS as readonly string[]).includes(current) && !list.includes(current as EngravePosition)) list.push(current as EngravePosition);
  return list;
}
/** ตำแหน่งนี้รุ่นปิดไว้ไหม (รุ่นที่ยังไม่ได้ตั้ง = ไม่ปิด) */
export function engravePositionOff(config: Pick<PersonalizeConfig, "positions"> | null | undefined, pos: string | null | undefined): boolean {
  return !engravePositionsFor(config).includes(pos as EngravePosition);
}

/** ตัดรหัสท้ายของ SKU สลักออก (TTM131-01D/1 → TTM131-01) · ไม่มีรหัสท้าย = คืนตัวเดิม */
export function engraveBaseCode(sku: string | null | undefined): string {
  const s = (sku || "").trim().toUpperCase();
  const m = /[A-Z]\/\d+\s*$/.exec(s);
  return (m ? s.slice(0, m.index) : s).replace(/[-_\s]+$/, "");
}

/** ข้อมูลรุ่นที่ใช้วาดรูปจริง + ตั้งค่าตำแหน่ง (API ส่งมา) */
export type EngraveLookColor = { id: string; code: string; label: string; images: string[] };
export type EngraveLook = {
  /** ค่าที่ขอมา (SKU ในคำสั่ง หรือรหัสรุ่น) */
  ref: string;
  /** brandId = แบรนด์ของรุ่น (หัวแผ่นตัวอย่างให้ลูกค้า /order-ops/customer-preview) */
  parent: { id: string; code: string; name: string | null; brandId?: string | null };
  /** SKU ลูก (สี) ที่ตรงกับ ref — null = ref เป็นรหัสรุ่น/หาไม่เจอ (ใช้สีแรก) */
  childId: string | null;
  colors: EngraveLookColor[];
  /** ร้านที่เก็บค่าตำแหน่งสลักของรุ่นนี้ (ร้านที่ตั้งไว้แล้วก่อน) — null = รุ่นยังไม่อยู่ในร้านไหนเลย (ตั้งไม่ได้) */
  shop: { id: string; name: string } | null;
  /** ค่าปั๊มชื่อของรุ่นในร้านนั้น — null = ยังไม่ได้ตั้ง */
  config: PersonalizeConfig | null;
  /** รูปที่ใช้เมื่อไม่ได้ตั้งรูปฉาก (รูปเว็บแรก/ปกรุ่น) */
  fallbackImageKey: string | null;
  /** รูปให้เลือกเป็นฉาก (แผงตั้งค่า) */
  imageOptions: { key: string; label: string }[];
};

/** ตั้งตำแหน่งไว้แล้ว = มีค่าและเปิดอย่างน้อย 1 ตำแหน่ง */
export const engraveLookReady = (look: EngraveLook | null | undefined): boolean => !!look?.config && look.config.positions.some((p) => p.enabled);

/** สีที่ใช้วาด: ที่ขอ → สีของ SKU ในคำสั่ง → สีแรก */
export function engraveLookColor(look: EngraveLook, colorId?: string | null): EngraveLookColor | null {
  return look.colors.find((c) => c.id === colorId) ?? look.colors.find((c) => c.id === look.childId) ?? look.colors[0] ?? null;
}

/**
 * ภาพรูปจริง (รูปฉาก + ตำแหน่ง/มุมมอง + เอฟเฟกต์) ของงานสลักนี้ — สูตรเดียวกับภาพในออเดอร์เว็บ (personalizeSnapshot)
 * null = ยังไม่ได้ตั้ง / ตำแหน่งที่เลือกปิดอยู่ / ไม่มีรูป
 */
export function engraveLookSnap(look: EngraveLook, o: { type: string | null | undefined; position: string | null | undefined; colorId?: string | null }): PersonalizePreviewSnap | null {
  if (!look.config) return null;
  const color = engraveLookColor(look, o.colorId);
  return personalizeSnapshot(
    look.config,
    { text: "x", style: engraveStyleOf(o.type), position: engravePosOf(o.position) },
    {
      colorImages: color?.images ?? [],
      allColorImages: look.colors.flatMap((c) => c.images),
      overrideKey: color && look.config.colorOverrides[color.id] ? color.id : null,
      fallbackImageKey: look.fallbackImageKey,
      colorKey: color?.id ?? null,
    },
  );
}

/** รุ่นในหัวข้อ "สลักชื่อรายรุ่น" (หน้าตั้งค่า) */
export type EngraveModelRow = {
  parent_id: string; code: string; name: string | null; image_key: string | null;
  /** จำนวนคำสั่งสลัก (ไม่นับถังขยะ) + ล่าสุด */
  jobs: number; last_at: string | null;
  /** รุ่นตั้ง "สินค้าสลักชื่อ" ไว้ (parent_skus_v2.engrave_mode) */
  mode: string | null;
  shop_id: string | null; shop_name: string | null;
  /** ตั้งตำแหน่งบนรูปแล้ว */
  ready: boolean;
  /** เปิดให้ลูกค้าปั๊มบนเว็บ */
  web_on: boolean;
  /** 📷 สีที่อัปโหลดรูปสลักเอง (web_personalize.colorImages) / จำนวนสีของรุ่น — ป้าย "รูปสลักเอง x/y สี" */
  own_photos: number;
  colors: number;
};
