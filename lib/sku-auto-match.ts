/**
 * จับคู่อัตโนมัติ (เจ้าของขอ 2026-12-01 "หาวิธีจับคู่ให้เร็ว · ไซส์ต้องเพิ่มให้ตรงกัน") — กติกาล้วน · เทสต์ lib/__tests__/sku-auto-match.test.ts
 *
 * แต่ละรหัสบนร้าน (ที่ระบบเดาสี/SKU ใกล้สุดได้แล้ว) → ทำอะไร:
 *   map         = รหัสตรงตัว (หลังตัดช่องว่าง/ตัวพิมพ์) หรือรหัสสี + "/ตัวเลข" ที่ไม่มีไซซ์ (ลงขายซ้ำ/หน้าโปร เช่น WL32-11/1 → WL32-11)
 *   create_size = รหัสสี + ไซซ์ และชื่อตัวเลือกบอกไซซ์เดียวกัน (MGN194-01L + "ไซส์: L") → สร้าง SKU ไซซ์ใหม่ใต้รุ่นเดิม แล้วจับคู่
 *                 (ไซซ์ต้องมี SKU ของตัวเอง — ห้ามรวมเข้าสีเดียวกัน)
 *   skip        = ไม่ชัด (ชื่อบอกไซซ์แต่รหัสไม่ตรง · เดาจากชื่อสีอย่างเดียว · รุ่นมี SKU เดียว) → ให้คนดูเอง
 * เพิ่ม (planAutoAll): รายการเดียวกันมีรหัสสีเดียวกันต่อท้ายด้วยไซซ์มาตรฐานหลายตัว (S/M/L…) = เป็นไซซ์ แม้ชื่อตัวเลือกไม่บอก
 *   กันพลาด: ชื่อตัวเลือกบอกรหัสสีอื่นของรุ่นเดียวกัน (ร้านกรอกขัดกัน เช่น MGW224-06L แต่ชื่อบอก MGW224-09) = skip
 */
import { normalizeShopCode } from "@/lib/online-stock-match";

export type AutoAction = "map" | "create_size" | "skip";
export type AutoPlan = { action: AutoAction; size: string | null; reason: string };

/** ไซซ์จากชื่อตัวเลือก: "ไซส์: L" / "ไซซ์: XL" / "size: 2XL" / "ring_size: 51" */
export function sizeFromLabel(label: string | null | undefined): string | null {
  const m = (label ?? "").match(/(?:ไซซ์|ไซส์|size)\s*[:：]\s*([A-Za-z0-9.]+)/i);
  return m ? m[1].toUpperCase() : null;
}

/** ส่วนท้ายของรหัสหลังรหัสสี (ไม่สนตัวพิมพ์) · ตัดตัวคั่น -_/ ข้างหน้า · null = รหัสไม่ได้ขึ้นต้นด้วยรหัสสี */
export function suffixAfter(code: string, baseCode: string): { rest: string; sep: string } | null {
  const c = normalizeShopCode(code); const b = baseCode.trim();
  if (!c.toUpperCase().startsWith(b.toUpperCase())) return null;
  const tail = c.slice(b.length);
  const m = tail.match(/^([-_/\s]*)(.*)$/);
  return { sep: m?.[1] ?? "", rest: (m?.[2] ?? "").trim() };
}

export function planAuto(code: string, label: string | null, guess: { code: string; why: string; confidence: string } | null): AutoPlan {
  if (!guess) return { action: "skip", size: null, reason: "ระบบเดาไม่ได้" };
  const sz = sizeFromLabel(label);
  const sf = suffixAfter(code, guess.code);
  if (sf && sf.rest === "") return { action: "map", size: null, reason: "รหัสตรงกัน" };
  if (sf) {
    const rest = sf.rest.toUpperCase();
    if (sz && rest === sz) return { action: "create_size", size: sz, reason: `ไซซ์ ${sz} ตรงทั้งรหัสและชื่อตัวเลือก` };
    if (!sz && sf.sep.includes("/") && /^\d+$/.test(rest)) return { action: "map", size: null, reason: `รหัสสี + /${rest} (ไม่มีไซซ์ในชื่อ = ลงขายซ้ำ)` };
    if (sz) return { action: "skip", size: sz, reason: `ชื่อบอกไซซ์ ${sz} แต่ท้ายรหัสเป็น ${sf.rest}` };
    return { action: "skip", size: null, reason: `ท้ายรหัส ${sf.rest} แต่ชื่อตัวเลือกไม่บอกไซซ์` };
  }
  return { action: "skip", size: sz, reason: `เดาจาก${guess.why.includes("สี") ? "ชื่อสี" : "อย่างอื่น"} (รหัสไม่ขึ้นต้นด้วย ${guess.code})` };
}

/** ไซซ์มาตรฐาน (ใช้ตัดสินกลุ่มไซซ์ในรายการเดียวกัน) */
export const SIZE_TOKEN_RE = /^(XXS|XS|S|M|L|XL|XXL|XXXL|[2-6]XL|F|FREE|\d{2})$/;

/** ชื่อตัวเลือกพูดถึงรหัสสีอื่นของรุ่นเดียวกันไหม (เช่น guess MGW224-06 แต่ชื่อมี "MGW224-09") */
export function labelNamesOtherColor(label: string | null | undefined, guessCode: string): boolean {
  const m = guessCode.match(/^(.*?)[-_](\w+)$/);
  if (!m || !label) return false;
  const prefix = m[1].toUpperCase();
  const re = new RegExp(prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[-_](\\w+)", "gi");
  for (const x of label.toUpperCase().matchAll(re)) if (x[0] !== guessCode.toUpperCase()) return true;
  return false;
}

export type AutoInput = { key: string; code: string; label: string | null; listing_id: string; suggestion: { code: string; why: string; confidence: string } | null };

/** แผนทั้งชุด (ดูรหัสพี่น้องในรายการเดียวกันด้วย) */
export function planAutoAll(items: AutoInput[]): Map<string, AutoPlan> {
  // กลุ่ม (รายการ + รหัสสีที่เดา) → ส่วนท้ายที่เป็นไซซ์มาตรฐาน
  const sizeGroup = new Map<string, Set<string>>();
  for (const it of items) {
    if (!it.suggestion) continue;
    const sf = suffixAfter(it.code, it.suggestion.code);
    const rest = sf?.rest.toUpperCase() ?? "";
    if (sf && rest && SIZE_TOKEN_RE.test(rest)) {
      const g = `${it.listing_id}|${it.suggestion.code.toUpperCase()}`;
      (sizeGroup.get(g) ?? sizeGroup.set(g, new Set()).get(g)!).add(rest);
    }
  }
  const out = new Map<string, AutoPlan>();
  for (const it of items) {
    let p = planAuto(it.code, it.label, it.suggestion);
    if (it.suggestion && labelNamesOtherColor(it.label, it.suggestion.code)) p = { action: "skip", size: p.size, reason: "ชื่อตัวเลือกบอกรหัสสีอื่น (ข้อมูลบนร้านขัดกัน)" };
    else if (p.action === "skip" && it.suggestion && !sizeFromLabel(it.label)) {
      const sf = suffixAfter(it.code, it.suggestion.code);
      const rest = sf?.rest.toUpperCase() ?? "";
      const g = sizeGroup.get(`${it.listing_id}|${it.suggestion.code.toUpperCase()}`);
      if (sf && rest && SIZE_TOKEN_RE.test(rest) && g && g.size >= 2) p = { action: "create_size", size: rest, reason: `ไซซ์ ${rest} (รายการเดียวกันมีไซซ์ ${[...g].join("/")})` };
    }
    out.set(it.key, p);
  }
  return out;
}

/** เหตุผลแบบรวมกลุ่ม (ตัดรหัส/ไซซ์เฉพาะตัวออก) ไว้นับในหน้าสรุป */
export function reasonGroup(reason: string): string {
  return reason
    .replace(/\(รายการเดียวกันมีไซซ์ [^)]+\)/, "(รายการเดียวกันมีหลายไซซ์)")
    .replace(/ไซซ์ (?!…)\S+/g, "ไซซ์ …")
    .replace(/ท้ายรหัส(เป็น)? .+?(?= แต่|$)/, "ท้ายรหัส …")
    .replace(/\/\d+/, "/…")
    .replace(/ขึ้นต้นด้วย \S+\)/, "ขึ้นต้นด้วยรหัสที่เดา)");
}
