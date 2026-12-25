/** 🎀 ใส่ตัวละครลงโครงหน้าแรกของร้าน (ตรรกะล้วน · มีเทสต์) — หน้าทำตัวละครใช้ตอนส่งเข้าร่างของร้าน */
import { tr } from "@/lib/lang";
import type { MascotDoc } from "./rig";

export type Placement = { banner: boolean; corner: boolean };
type Block = Record<string, unknown> & { type: string };
/** ตรรกะล้วน: ตัวเดียวกันรุ่นเก่า = อัปเป็นรุ่นใหม่ในที่เดิม · แบนเนอร์เต็ม 3 ตัว = แจ้ง ไม่ทับของเดิม */
export function placeMascot(blocks: Block[], ref: string, lines: MascotDoc["lines"], at: Placement, make: () => Block): Block[] {
  const th = lines.map((l) => l.th).filter(Boolean), en = lines.map((l) => l.en || l.th).filter(Boolean), id = ref.split(":")[1];
  const same = (v: unknown) => typeof v === "string" && v.startsWith(`pack:${id}:`);
  const i = blocks.findIndex((b) => b.type === "mascot"), old = i >= 0 ? blocks[i] : null, b: Block = structuredClone(old ?? make());
  if (at.banner) {
    const cast = old && Array.isArray(b.cast) ? (b.cast as Record<string, unknown>[]) : [], k = cast.findIndex((c) => same(c.who));
    if (k < 0 && cast.length >= 3) throw new Error(tr("แบนเนอร์นี้มีตัวละครครบ 3 ตัวแล้ว ลบออกหนึ่งตัวในหน้าจัดการเว็บก่อน", "This banner already has 3 mascots. Remove one in the website manager first"));
    const me = { ...(k >= 0 ? cast[k] : { id: `m${Date.now().toString(36)}`, enabled: true }), who: ref, says: th, says_en: en };
    b.cast = k >= 0 ? cast.map((c, n) => (n === k ? me : c)) : [...cast, me];
  } else if (!old) throw new Error(tr("ร้านนี้ยังไม่มีแบนเนอร์ตัวละคร ติ๊กแบนเนอร์ด้วย", "This shop has no mascot banner yet. Tick the banner too"));
  if (at.corner) Object.assign(b, { corner: true, cornerWho: ref, cornerSays: th, cornerSays_en: en });
  else if (!old) b.corner = false;
  return old ? blocks.map((x, n) => (n === i ? b : x)) : [...blocks, b];
}
