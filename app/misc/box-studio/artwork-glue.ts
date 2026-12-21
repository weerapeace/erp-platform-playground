/**
 * 🎨 Box Studio — จุดต่อระหว่าง "ลาย" กับ "แบบกล่อง" (ที่เดียวที่รู้ว่าแบบไหนพับยังไง)
 *   artSheets(doc, g) → แผ่นสำหรับใส่ลายของทุกชิ้นที่พิมพ์ได้ (มุมมองด้านพิมพ์ · ทิศตั้งตรงจากผลพับ 3D)
 *   แบบกล่องใหม่: ส่งฟังก์ชันพับจุด (ตำแหน่ง 3D ตอนพับเสร็จ) ใน foldFor — ไม่มี = ใช้ทิศจากเส้นพับแทน
 *   ชิ้นเสริมที่ปิดทับผนังด้านนอก → coverNotes (เตือนว่าลายบนผนังนั้นจะมองไม่เห็น)
 */
import { apply4, bMatrices, foldPoint, isKit, kitScene, placeMatrices, templateOf, type BoxDoc, type Generated, type Mat4, type Part } from "@/lib/box-studio";
import { artKey, buildArtSheet, DEFAULT_BLEED, DEFAULT_SAFE, printableParts, type ArtSheet, type FoldFn, type Vec3 } from "@/lib/box-artwork";

/** ชิ้นที่ใส่ลายได้ของแต่ละแบบ (ทรงลาด: ตัวกล่อง + A ใต้ก้น + B ครอบขอบหน้า · C ซ้าย/ขวาเป็นชิ้นกลับด้านกัน ยังไม่รองรับ)
 *   แบบชุดใหม่: ชิ้นที่มีรอยพับ (ตัวกล่อง/ปลอก · ฝา · ลิ้นชัก) — แผ่นใสและแผ่นกั้นไม่พิมพ์ */
export function printablePartsFor(doc: BoxDoc, g: Generated): Part[] {
  const own = templateOf(doc.templateId).printable;
  if (own) return own(doc, g);
  if (doc.templateId === "sloped-bin") return g.parts.filter((p) => p.code === "body" || p.code === "A" || p.code === "B");
  return printableParts(g.parts);
}

/** ตำแหน่ง 3D ตอนพับเสร็จของจุดบนชิ้น (null = ไม่รู้) */
export function foldFor(doc: BoxDoc, g: Generated, partCode: string): FoldFn | null {
  const safe = (fn: FoldFn): FoldFn => (id, pt) => { try { return fn(id, pt); } catch { return null; } };
  if (isKit(doc.templateId)) {
    // แบบชุดใหม่: ทุกแผงมีเมทริกซ์ (x, หนา, y) → โลก จาก kitScene ตอนพับเสร็จ
    const m = new Map(kitScene(doc, g, 100).filter((x) => x.code === partCode).map((x) => [x.panel, x.m]));
    if (!m.size) return null;
    return safe((id, pt) => { const mm = m.get(id); return mm ? apply4(mm, [pt[0], 0, pt[1]]) : null; });
  }
  if (partCode === "body") return safe((id, pt) => foldPoint(doc, id, pt, 100));
  if (partCode === "B") {
    const b = bMatrices(doc, 100);
    const m: Record<string, Mat4> = { "B-out": b.out, "B-ridge": b.ridge, "B-in": b.inner };
    return safe((id, pt) => (m[id] ? apply4(m[id], [pt[0], 0, pt[1]]) : null));
  }
  const pl = placeMatrices(doc, g, 100).find((x) => x.code === partCode && x.index === 0);
  if (pl) return safe((_id, pt) => apply4(pl.m, [pt[0], 0, pt[1]]));
  return null;
}

/** ชิ้นที่พับครอบขอบ: ให้แผงที่อยู่ด้านนอกตัดสินว่าพิมพ์ผิวไหน */
const FACE_VOTERS: Record<string, string[]> = { B: ["B-out"] };

/** กึ่งกลางกล่องตอนพับเสร็จ (ไว้ตัดสินว่าผิวไหนอยู่ด้านนอก) */
export const boxCenter = (doc: BoxDoc): Vec3 => [0, (isKit(doc.templateId) ? doc.parameters.H : Math.max(doc.parameters.F, doc.parameters.H)) / 2, 0];

export function artSheets(doc: BoxDoc, g: Generated): ArtSheet[] {
  const a = { bleed: doc.artwork?.bleed ?? DEFAULT_BLEED, safe: doc.artwork?.safe ?? DEFAULT_SAFE };
  return printablePartsFor(doc, g).map((part) => buildArtSheet(part, foldFor(doc, g, part.code), a, boxCenter(doc), FACE_VOTERS[part.code]));
}

/** ด้านที่มีชิ้นเสริมปิดทับด้านนอก → ข้อความเตือน */
export function coverNotes(doc: BoxDoc): Record<string, { th: string; en: string }> {
  const own = templateOf(doc.templateId).coverNotes;
  if (own) return own(doc);
  const id = doc.templateId;
  if (id === "lid-box" || (id === "grid-tray" && doc.options.lid)) {
    const h = doc.parameters.lidH;
    const n = { th: `ฝาครอบทับขอบบนผนังลงมา ${h} มม. — วางลายสำคัญต่ำกว่านั้น`, en: `The lid covers the top ${h} mm of the walls — keep key artwork below that` };
    return Object.fromEntries(["front", "back", "left", "right"].map((w) => [artKey("body", w), n]));
  }
  if (id === "drawer-box") {
    const n = { th: "ด้านนี้อยู่ในปลอก มองไม่เห็นเมื่อปิดลิ้นชัก — ใส่ลายที่ผนังหน้าลิ้นชักหรือปลอกแทน", en: "This side is inside the sleeve and hidden when closed — put artwork on the drawer front or the sleeve" };
    return Object.fromEntries(["back", "left", "right"].map((w) => [artKey("drawer", w), n]));
  }
  if (id !== "sloped-bin") return {};
  const r = doc.options.reinforcements;
  const out: Record<string, { th: string; en: string }> = {};
  if (r.includes("B")) out[artKey("body", "front")] = { th: "ผนังหน้ามีชิ้นเสริม B ครอบด้านนอก — ลายตรงนี้จะถูกบัง ใส่ลายบนชิ้น B แทน", en: "Piece B covers the front wall outside — put the artwork on piece B instead" };
  if (r.includes("C")) {
    const n = { th: "ผนังข้างมีชิ้นเสริม C ประกบด้านนอก — ลายตรงนี้จะถูกบัง (ปิดชิ้น C ถ้าต้องการพิมพ์ข้างกล่อง)", en: "Piece C covers the side walls outside — artwork here is hidden (turn off C to print the sides)" };
    out[artKey("body", "left")] = n; out[artKey("body", "right")] = n;
  }
  if (r.includes("A")) out[artKey("body", "base")] = { th: "ก้นกล่องมีชิ้นเสริม A ติดด้านนอก — ใส่ลายบนชิ้น A แทน", en: "Piece A covers the base outside — put the artwork on piece A instead" };
  return out;
}
