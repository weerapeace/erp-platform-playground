/**
 * 📦 กติกากลางระบบแพ็คสินค้า (Packing Station) — docs/packing-station.md
 *
 * ไฟล์นี้ไม่แตะฐานข้อมูล/เบราว์เซอร์ (ทดสอบได้ใน lib/__tests__/packing.test.ts) — ใช้ร่วมกันทั้ง API /api/packing และหน้า /packing
 *  - cleanScanCode   : รหัสที่ยิงมา → ปลอดภัยสำหรับค้นออเดอร์ (เลขออเดอร์ / เลขพัสดุ / เลขแพ็กเกจ)
 *  - parsePackCommand: การ์ดบาร์โค้ดคำสั่ง `*PK-...` (เสร็จ / มีปัญหา / อัดใหม่ / ยกเลิก / กล่อง / รับทราบ / ของเสีย / รหัส D / บันทึก)
 *  - packSpecialItems: งานพิเศษของออเดอร์ (สลักชื่อ/ห่อ/การ์ด) → รายการที่ต้องโชว์ตัวใหญ่ + รับทราบก่อนแพ็ค
 *  - packGate        : ออเดอร์นี้แพ็คได้ไหม (ยกเลิก/ยังไม่จ่าย = ห้าม · ส่งแล้ว/เคยแพ็ค = เตือน)
 *  - suggestBox      : กล่องที่แนะนำ = กล่องใหญ่สุดของสินค้าในออเดอร์
 *  - applyItemScan   : ยิงบาร์โค้ดสินค้า → ติ๊กรายการไหน (ถูก / ไม่อยู่ในออเดอร์ / เกินจำนวน)
 *
 * ⚠️ ไม่ตัดสต๊อก ไม่ส่งสถานะไปร้านค้า — ระบบแพ็คบันทึกแค่ packing_sessions + platform_orders.packed_at ของเราเอง
 *    (ช่อง status ถูก Shopee เขียนทับทุก 15 นาที ห้ามเขียน 'packed' ลงไป)
 */

// ── คำสั่งจากการ์ดบาร์โค้ด ─────────────────────────────────────────────
// ขึ้นต้น "*PK-" เพราะ "PK-" เฉย ๆ ชนรหัสสินค้าจริง 4 ตัว (เช็ก DB 2026-11-17) · พิมพ์เป็น Code128 (Code39 ใช้ * เป็นตัวคั่น ห้ามใช้)
export const PACK_CMD_PREFIX = "*PK-";
export type PackCommand =
  | { kind: "done" }
  | { kind: "problem" }
  | { kind: "redo" }
  | { kind: "skip" }
  | { kind: "undo" }
  | { kind: "ack" }
  | { kind: "special_done" }
  | { kind: "defect" }
  | { kind: "defect_code"; code: string }
  | { kind: "save" }
  | { kind: "manual" }
  | { kind: "box"; box: string };

/** label = บรรทัดหลัก (ไทย) · en = บรรทัดรอง (อังกฤษ) — การ์ดใบเดียวพิมพ์ทั้งสองภาษา บาร์โค้ดไม่เปลี่ยนตามภาษา (สเปก 6 ธ.ค. ข้อ 4) */
/** howto / howtoEn = วิธีใช้ตัวเล็กใต้บาร์โค้ด (ไม่บังคับ · เจ้าของขอ 2026-12-17 "คู่มือที่บาร์โค้ดเล็ก ๆ") */
export const PACK_COMMANDS: { code: string; label: string; en: string; hint: string; howto?: string; howtoEn?: string }[] = [
  { code: `${PACK_CMD_PREFIX}DONE`, label: "แพ็คเสร็จ", en: "Packing Done", hint: "จบออเดอร์นี้ เก็บคลิป" },
  { code: `${PACK_CMD_PREFIX}PROBLEM`, label: "มีปัญหา", en: "Problem", hint: "จบแบบมีปัญหา (ของขาด/ผิด/เสีย)" },
  { code: `${PACK_CMD_PREFIX}REDO`, label: "อัดใหม่", en: "Re-record", hint: "ทิ้งคลิปนี้ เริ่มอัดออเดอร์เดิมใหม่" },
  { code: `${PACK_CMD_PREFIX}SKIP`, label: "ยกเลิก", en: "Cancel", hint: "ปิดออเดอร์นี้โดยไม่บันทึกว่าแพ็คแล้ว" /* เดิม "ข้าม" — เจ้าของขอเปลี่ยน 2026-12-06 · รหัส *PK-SKIP เดิม การ์ดที่พิมพ์ไปแล้วยังยิงได้ */ },
  { code: `${PACK_CMD_PREFIX}UNDO`, label: "ย้อนการยิง", en: "Undo Scan", hint: "ยิงสินค้าผิดชิ้น — ลบการยิงครั้งล่าสุด" },
  { code: `${PACK_CMD_PREFIX}ACK`, label: "รับทราบ", en: "Acknowledged", hint: "รับทราบงานพิเศษ (สลักชื่อ/ห่อ/การ์ด) ก่อนยิงสินค้า" },
  // 🔒 งานพิเศษเสร็จ (เจ้าของเลือกข้อเสนอ 4 · 2026-12-25): ยิง 1 ครั้ง = ติ๊ก 1 งานที่ยังไม่เสร็จ (ต้องรับทราบก่อน)
  { code: `${PACK_CMD_PREFIX}SPDONE`, label: "งานพิเศษเสร็จ", en: "Special Done", hint: "ติ๊กงานพิเศษ (สลักชื่อ/ห่อ/การ์ด) ว่าทำเสร็จแล้ว ทีละงาน",
    howto: "ยิง 1 ครั้ง = ติ๊กงานพิเศษที่ยังไม่เสร็จ 1 งาน · ดูของจริงก่อนยิงทุกครั้ง · ยิง \"ย้อนการยิง\" = เลิกติ๊กงานล่าสุด",
    howtoEn: "Scan once = tick the next unfinished special task · check the actual item before each scan · scan \"Undo Scan\" = untick the last one" },
  // ✋ ติ๊กมือด้วยการ์ด (เจ้าของสั่ง 2026-12-17 · แบบ B): ยิงครั้งที่ 1 = เลือกรายการแรกที่ยังไม่ครบ · ยิงครั้งที่ 2 = ติ๊ก 1 ชิ้น "ไม่มีสติกเกอร์บาร์โค้ด" · ยิงต่อ = วนรายการถัดไป
  { code: `${PACK_CMD_PREFIX}MANUAL`, label: "ติ๊กมือ", en: "Hand Tick", hint: "สินค้าไม่มีบาร์โค้ด — ติ๊กแทนการยิงสินค้า",
    howto: "ยิง 1 ครั้ง = เลือกรายการแรกที่ยังไม่ครบ · ยิงซ้ำ = ติ๊ก 1 ชิ้น (ไม่มีสติกเกอร์บาร์โค้ด) · ยิงต่อ = ชิ้นถัดไป · ยิง \"ย้อนการยิง\" = ยกเลิกการเลือก",
    howtoEn: "Scan once = select the first unfinished item · scan again = tick 1 piece (no barcode sticker) · keep scanning = next piece · scan \"Undo Scan\" = cancel the selection" },
  // 🧯 ของเสีย (สเปก 7 ธ.ค.): ของเสีย → ยิงสินค้า → ยิงการ์ดรหัส D01… → บันทึก · การ์ดรหัส D พิมพ์จากรายการรหัสของเสีย (QC)
  { code: `${PACK_CMD_PREFIX}DEFECT`, label: "ของเสีย", en: "Defect", hint: "เปิดหน้าแจ้งของเสีย แล้วยิงสินค้าที่เสีย + การ์ดรหัส D" },
  { code: `${PACK_CMD_PREFIX}SAVE`, label: "บันทึก", en: "Save", hint: "บันทึกแจ้งของเสีย" },
];
/** การ์ดรหัสของเสีย → *PK-D01 */
export const defectCommandCode = (code: string): string => `${PACK_CMD_PREFIX}${code.toUpperCase()}`;
/** การ์ดกล่อง — บรรทัดรองภาษาอังกฤษ */
export const BOX_CARD_EN = "Box";
export const boxCommandCode = (box: string): string => `${PACK_CMD_PREFIX}BOX-${box}`;

export function parsePackCommand(raw: string): PackCommand | null {
  const s = String(raw ?? "").trim();
  if (!s.toUpperCase().startsWith(PACK_CMD_PREFIX)) return null;
  const rest = s.slice(PACK_CMD_PREFIX.length);
  const up = rest.toUpperCase();
  if (up === "DONE") return { kind: "done" };
  if (up === "PROBLEM") return { kind: "problem" };
  if (up === "REDO") return { kind: "redo" };
  if (up === "SKIP") return { kind: "skip" };
  if (up === "UNDO") return { kind: "undo" };
  if (up === "ACK") return { kind: "ack" };
  if (up === "SPDONE") return { kind: "special_done" };
  if (up === "DEFECT") return { kind: "defect" };
  if (up === "SAVE") return { kind: "save" };
  if (up === "MANUAL") return { kind: "manual" };
  if (/^D\d{2}$/.test(up)) return { kind: "defect_code", code: up };
  if (up.startsWith("BOX-") && rest.length > 4) return { kind: "box", box: rest.slice(4).trim() };
  return null;
}

// ── งานพิเศษ (สลักชื่อ/ห่อ/การ์ด) — ต้องรับทราบก่อนแพ็ค (สเปก 6 ธ.ค. · เจ้าของเลือกแบบบล็อก) ──
export type SpecialKind = "engrave" | "wrap" | "card" | "size" | "other";
/** keys = คีย์ของงาน (ไม่ขึ้นกับภาษา · ข้อความเปลี่ยน = คีย์เปลี่ยน ติ๊กเก่าไม่นับ) · need = ต้องติ๊กเสร็จก่อนจบ (หมายเหตุ/ที่อยู่/ข้อมูลทดลอง = ไม่ต้อง · lib/packing-special) */
export type SpecialItem = { kind: SpecialKind; label: string; text: string | null; todo: boolean; keys: string[]; need: boolean };
export type SpecialInstruction = { id?: string; is_trial?: boolean; commands: string[]; engrave: boolean; engrave_text: string | null; engrave_type?: string | null; engrave_position?: string | null; note?: string | null; status: string; /** ส่งไปที่อยู่อื่น (คำสั่ง "อื่นๆ" · 2026-12-18) */ address?: string | null };
export type SpecialGiftCard = { id?: string; message: string | null; done: boolean };

/** ชนิดงานจากชื่อคำสั่ง (หน้า /order-ops/instructions เก็บเป็นข้อความ เช่น "ห่อ" "การ์ดธรรมดา" "แก้ไซส์เข็มขัด") */
export function specialKindOf(command: string): SpecialKind {
  const c = String(command ?? "");
  if (/สลัก/.test(c)) return "engrave";
  if (/ห่อ/.test(c)) return "wrap";
  if (/การ์ด|ข้อความ/.test(c)) return "card";
  if (/ไซส์|ขนาด/.test(c)) return "size";
  return "other";
}

/**
 * รวมงานพิเศษทั้งหมดของออเดอร์ เป็นรายการเดียว (โชว์ครบก่อน แล้วรับทราบรวมครั้งเดียว)
 *   todo = หน้าคำสั่งพิเศษยังไม่กด "เสร็จ" / การ์ดยังไม่พิมพ์ → กล่องเตือนขึ้นสีแดง "ยังไม่ได้ทำ" (ข้อเสนอ 1)
 *   ไม่มีรายการ = ออเดอร์ธรรมดา ไม่ต้องรับทราบ
 */
const SPECIAL_KIND_EN: Record<SpecialKind, string> = { engrave: "Engrave", wrap: "Gift wrap", card: "Card", size: "Resize", other: "Note" };
/** lang = "en" → ป้ายอังกฤษ (คำสั่งที่พิมพ์ไว้เป็นไทย = "Gift wrap (ห่อ)" ให้เห็นทั้งชนิดและคำเดิม) */
export function packSpecialItems(ins: SpecialInstruction[], cards: SpecialGiftCard[] = [], cardWanted = false, lang: "th" | "en" = "th", wrapOnly = false): SpecialItem[] {
  const en = lang === "en";
  const out: SpecialItem[] = [];
  const seen = new Map<string, SpecialItem>();
  // งานเดียวกันจากหลายใบ = โชว์ครั้งเดียว แต่ติ๊กแล้วนับทุกใบ (รวมคีย์) · ใบไหนยังไม่ทำ = ยังไม่ทำ
  const push = (it: SpecialItem) => {
    const k = `${it.kind}|${it.label}|${it.text ?? ""}`;
    const old = seen.get(k);
    if (!old) { seen.set(k, it); out.push(it); return; }
    if (old.need === it.need) old.keys = [...new Set([...old.keys, ...it.keys])];
    else if (it.need) old.keys = it.keys;
    old.todo = old.todo || it.todo; old.need = old.need || it.need;
  };
  ins.forEach((i, n) => {
    const todo = i.status !== "done";
    const need = todo && !i.is_trial;
    const key = (part: string) => `${i.id ?? n}|${part}`.slice(0, 400);
    if (i.engrave) {
      const where = [i.engrave_type, i.engrave_position].filter((x) => x && String(x).trim()).join(" · ");
      push({ kind: "engrave", label: en ? "Engrave name" : "สลักชื่อ", text: [i.engrave_text?.trim() || null, where || null].filter(Boolean).join(" — ") || null, todo, need, keys: [key(`engrave|${i.engrave_text?.trim() ?? ""}|${where}`)] });
    }
    for (const c of i.commands ?? []) {
      const kind = specialKindOf(c);
      if (kind === "engrave" && i.engrave) continue;
      push({ kind, label: en && /[฀-๿]/.test(String(c)) ? `${SPECIAL_KIND_EN[kind]} (${c})` : String(c), text: null, todo, need, keys: [key(`cmd|${c}`)] });
    }
    if (i.note && i.note.trim()) push({ kind: "other", label: en ? "Note" : "หมายเหตุ", text: i.note.trim(), todo, need: need && !i.engrave && !(i.commands ?? []).length, keys: [key(`note|${i.note.trim()}`)] });   // มีงานอื่นในใบเดียวกัน = หมายเหตุเป็นแค่ข้อมูลประกอบ ไม่ต้องติ๊ก
    if (i.address && i.address.trim()) push({ kind: "other", label: en ? "Ship to another address (not the label)" : "ส่งที่อยู่อื่น (ไม่ใช่ตามใบปะหน้า)", text: i.address.trim(), todo: false, need: false, keys: [key("address")] });
  });
  cards.forEach((c, n) => push({ kind: "card", label: cards.length > 1 ? (en ? `Card ${n + 1}` : `การ์ดใบที่ ${n + 1}`) : (en ? "Card" : "การ์ด"), text: c.message?.trim() || null, todo: !c.done, need: !c.done, keys: [`card:${c.id ?? n}`] }));
  // ลูกค้าขอห่ออย่างเดียว: มีคำสั่ง "ห่อ" แล้ว = ติ๊กที่คำสั่งนั้นพอ (ไม่ทวงการ์ดที่ไม่ได้ขอ) · ยังไม่มีคำสั่ง = ยังล็อกไว้ให้ห่อก่อน
  if (!cards.length && cardWanted && wrapOnly) {
    if (!ins.some((i) => !i.is_trial && (i.commands ?? []).some((c) => specialKindOf(c) === "wrap"))) push({ kind: "wrap", label: en ? "Customer asked for gift wrap" : "ลูกค้าขอห่อของขวัญ", text: null, todo: true, need: true, keys: ["card-wanted"] });
  } else if (!cards.length && cardWanted) push({ kind: "card", label: en ? "Customer asked for a card / gift wrap" : "ลูกค้าขอการ์ด/ห่อของขวัญ", text: en ? "Card not written yet" : "ยังไม่ได้เขียนการ์ด", todo: true, need: true, keys: ["card-wanted"] });
  return out;
}

/** ข้อความสั้นสำหรับแถบเล็ก/ฝังคลิป เช่น "สลักชื่อ SOMCHAI · ห่อ · การ์ด" */
export function specialSummary(items: SpecialItem[], max = 80, lang: "th" | "en" = "th"): string {
  const s = items.map((i) => (i.kind === "engrave" && i.text ? `${lang === "en" ? "Engrave" : "สลัก"} ${i.text.split(" — ")[0]}` : i.label)).join(" · ");
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

// ── รหัสที่ยิงมาเปิดออเดอร์ ─────────────────────────────────────────────
/** ตัดช่องว่าง/ตัวที่ทำให้ตัวกรองค้นพัง · เหลือ "" = ใช้ไม่ได้ · ยาวเกิน 64 ตัด */
export function cleanScanCode(raw: string): string {
  return String(raw ?? "").trim().replace(/\s+/g, "").replace(/[^A-Za-z0-9\-_#./]/g, "").slice(0, 64);
}

// ── ออเดอร์นี้แพ็คได้ไหม ────────────────────────────────────────────────
export type GateLevel = "ok" | "warn" | "block";
export type PackGate = { level: GateLevel; reasons: string[] };
export type GateOrder = {
  status: string;
  platform_status?: string | null;
  packed_at?: string | null;
  packed_by_name?: string | null;
  /** ส่งจากคลังแพลตฟอร์ม (เช่น "ส่งจากคลัง Shopee") = เราไม่ต้องแพ็ค → เตือน (lib/platform-warehouse platformWhShipLabel) */
  wh_label?: { th: string; en: string } | null;
};

// 2026-11-20: + รหัสยังไม่จ่ายของ LINE SHOPPING / เว็บไซต์ (ดึงเข้าศูนย์ออเดอร์แล้ว · lib/platform-order-status isUnpaidPlatformStatus) · Lazada "unpaid" ตัวพิมพ์เล็ก = เทียบแบบตัวใหญ่
export const UNPAID_STATUSES = ["UNPAID", "ON_HOLD", "LINE_UNPAID", "LINE_EXPIRED", "WEB_UNPAID", "WEB_VERIFYING"];

/** lang = ภาษาของคนแพ็ค (🌐 โหมดอังกฤษ 2026-12-06) · "ห้ามแพ็ค" แสดง 2 ภาษาเสมอ (ภาษาที่เลือกขึ้นก่อน) กันพลาดตอนสำคัญ */
export function packGate(o: GateOrder, lang: "th" | "en" = "th"): PackGate {
  const reasons: string[] = [];
  const t = (th: string, en: string) => (lang === "en" ? en : th);
  const both = (th: string, en: string) => (lang === "en" ? [en, th] : [th, en]);
  if (o.status === "cancelled") return { level: "block", reasons: both("ออเดอร์ถูกยกเลิกแล้ว — ห้ามแพ็ค", "Order was cancelled — do not pack") };
  if (o.platform_status && UNPAID_STATUSES.includes(o.platform_status.toUpperCase())) {
    return { level: "block", reasons: both("ลูกค้ายังไม่จ่ายเงิน / ยังยกเลิกได้ — ยังไม่ต้องแพ็ค", "Customer hasn't paid yet / can still cancel — don't pack yet") };
  }
  if (o.wh_label) reasons.push(t(`${o.wh_label.th} — ไม่ต้องแพ็ค (คลังแพลตฟอร์มส่งให้แล้ว)`, `${o.wh_label.en} — no need to pack (the platform ships it)`));
  if (o.status === "shipped") reasons.push(t("ร้านค้าบอกว่าส่งไปแล้ว — แน่ใจว่าจะแพ็คซ้ำ?", "The shop says this was already shipped — pack it again?"));
  if (o.packed_at) reasons.push(lang === "en"
    ? `Already packed at ${fmtThaiTime(o.packed_at, "en")}${o.packed_by_name ? ` by ${o.packed_by_name}` : ""}`
    : `แพ็คไปแล้วเมื่อ ${fmtThaiTime(o.packed_at)}${o.packed_by_name ? ` โดย ${o.packed_by_name}` : ""}`);
  return { level: reasons.length ? "warn" : "ok", reasons };
}

/** "17 พ.ย. 10:42" เวลาไทย */
export function fmtThaiTime(iso: string, lang: "th" | "en" = "th"): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(lang === "en" ? "en-GB" : "th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
}

// ── กล่องที่แนะนำ ───────────────────────────────────────────────────────
export type BoxSize = { name: string; width_cm: number | null; length_cm: number | null; height_cm: number | null };
const volume = (b: BoxSize): number => (Number(b.width_cm) || 0) * (Number(b.length_cm) || 0) * (Number(b.height_cm) || 0);

/** กล่องใหญ่สุดในออเดอร์ (ปริมาตร) · ไม่มีขนาด = เอาตัวแรกที่มีชื่อ · ไม่มีเลย = null ("ยังไม่ได้ตั้งกล่อง") */
export function suggestBox(boxes: (BoxSize | null | undefined)[]): BoxSize | null {
  const list = boxes.filter((b): b is BoxSize => !!b && !!b.name);
  if (!list.length) return null;
  return list.reduce((best, b) => (volume(b) > volume(best) ? b : best), list[0]);
}

export function boxSizeText(b: BoxSize | null | undefined, lang: "th" | "en" = "th"): string {
  if (!b) return "";
  const dims = [b.width_cm, b.length_cm, b.height_cm].map((n) => Number(n) || 0);
  return dims.some((n) => n > 0) ? `${dims.map((n) => +n.toFixed(1)).join("×")} ${lang === "en" ? "cm" : "ซม."}` : "";
}

// ── เดาสินค้าจากรหัสร้าน (ตอนออเดอร์ยังจับคู่ไม่ได้) ─────────────────────────
/** รหัสร้านมักมีของต่อท้าย เช่น ไซซ์ "MGN369-01XXL" → ลองรหัสที่สั้นลงทีละช่วง (ตัดที่ขีด/ช่องว่าง หรือรอยต่อตัวเลข↔ตัวอักษร)
 *  เรียงยาว→สั้น · สั้นสุด 4 ตัวอักษร กันไปตรงรหัสสั้น ๆ ที่ไม่เกี่ยว · ใช้แค่ตอนแสดงในหน้าแพ็ก ไม่บันทึกการจับคู่ */
export const GUESS_MIN_LEN = 4;
export function shopCodeGuesses(code: string | null | undefined): string[] {
  const c = String(code ?? "").trim().toUpperCase();
  if (c.length < GUESS_MIN_LEN) return [];
  const out = new Set<string>();
  for (let i = c.length; i >= GUESS_MIN_LEN; i--) {
    const head = c.slice(0, i), next = c[i];
    if (next !== undefined) {
      const a = c[i - 1];
      const sep = /[-_ ./]/.test(next);
      const flip = /[0-9]/.test(a) !== /[0-9]/.test(next) && /[A-Z0-9]/.test(a) && /[A-Z0-9]/.test(next);
      if (!sep && !flip) continue;
    }
    const t = head.replace(/[-_ ./]+$/, "");
    if (t.length >= GUESS_MIN_LEN) out.add(t);
  }
  return [...out];
}
/** เลือกรหัสที่ยาวที่สุดที่มีอยู่จริง (เจาะจงที่สุด) · ไม่มี = null */
export function bestGuess(code: string | null | undefined, known: (c: string) => boolean): string | null {
  for (const g of shopCodeGuesses(code)) if (known(g)) return g;
  return null;
}

// ── เช็กของ ─────────────────────────────────────────────────────────────
export type CheckItem = {
  key: string;                // id บรรทัดในออเดอร์
  qty: number;                // จำนวนที่ต้องใส่
  codes: string[];            // รหัสที่ยิงแล้วนับเป็นบรรทัดนี้ (บาร์โค้ด / รหัส SKU / รหัสจากร้าน)
  scanned: number;            // ยิงแล้วกี่ชิ้น
  manual: number;             // ติ๊กมือกี่ชิ้น
};
export type ScanResult =
  | { kind: "ok"; key: string; done: boolean }
  | { kind: "over"; key: string }
  | { kind: "not_in_order" };

const norm = (s: string): string => String(s ?? "").trim().toUpperCase();
export const itemCount = (it: CheckItem): number => it.scanned + it.manual;

/** ยิงบาร์โค้ดสินค้า 1 ครั้ง → คืนผล + รายการใหม่ (ไม่แก้ของเดิม) · รหัสซ้ำหลายบรรทัด = ลงบรรทัดแรกที่ยังไม่ครบ */
export function applyItemScan(items: CheckItem[], raw: string): { result: ScanResult; items: CheckItem[] } {
  const code = norm(raw);
  const matches = items.filter((it) => it.codes.some((c) => norm(c) === code));
  if (!matches.length) return { result: { kind: "not_in_order" }, items };
  const target = matches.find((it) => itemCount(it) < it.qty);
  if (!target) return { result: { kind: "over", key: matches[0].key }, items };
  const next = items.map((it) => (it.key === target.key ? { ...it, scanned: it.scanned + 1 } : it));
  const after = next.find((it) => it.key === target.key)!;
  return { result: { kind: "ok", key: target.key, done: itemCount(after) >= after.qty }, items: next };
}

export function allChecked(items: CheckItem[]): boolean {
  return items.length > 0 && items.every((it) => itemCount(it) >= it.qty);
}

export function checkProgress(items: CheckItem[]): { done: number; total: number } {
  return items.reduce((a, it) => ({ done: a.done + Math.min(itemCount(it), it.qty), total: a.total + it.qty }), { done: 0, total: 0 });
}

/** ✋ การ์ดติ๊กมือ: รายการแรก (ตามลำดับเดิม) ที่ยังใส่ไม่ครบ — ไม่มี = null */
export function firstUnfinishedKey(items: CheckItem[]): string | null {
  return items.find((it) => itemCount(it) < it.qty)?.key ?? null;
}

// ── บันทึก ─────────────────────────────────────────────────────────────
export const PACK_FINISH_STATUSES = ["done", "problem", "abandoned"] as const;
export type PackFinishStatus = (typeof PACK_FINISH_STATUSES)[number];

// ── ย้อน / แก้ / ยกเลิกการแพ็ค (รอบ 3 · เจ้าของสั่ง 2026-11-19) ──────────
/** สถานะที่แก้ทีหลังได้ · voided = ยกเลิกการแพ็ค (เก็บแถวไว้เป็นประวัติ ไม่ลบจริง) */
export const PACK_EDIT_STATUSES = ["done", "problem", "voided"] as const;
export type PackEditStatus = (typeof PACK_EDIT_STATUSES)[number];
export const PACK_STATUS_LABEL: Record<string, string> = { packing: "กำลังแพ็ค", done: "เสร็จ", problem: "มีปัญหา", abandoned: "ข้าม", voided: "ยกเลิกการแพ็ค" };
export const PACK_STATUS_LABEL_EN: Record<string, string> = { packing: "Packing", done: "Done", problem: "Problem", abandoned: "Skipped", voided: "Pack cancelled" };
export const packStatusLabel = (s: string, lang: "th" | "en" = "th"): string => (lang === "en" ? PACK_STATUS_LABEL_EN : PACK_STATUS_LABEL)[s] ?? s;

/** แถว "กำลังแพ็ค" ที่เก่ากว่านี้ = ทิ้งค้าง (ปิดแท็บ/เน็ตหลุด) ไม่นับว่ามีคนแพ็คอยู่ */
export const PACK_LOCK_MINUTES = 15;
export function isFreshLock(startedAt: string, now = Date.now()): boolean {
  const t = new Date(startedAt).getTime();
  return Number.isFinite(t) && now - t < PACK_LOCK_MINUTES * 60_000;
}

/** วันไทย (YYYY-MM-DD) ของเวลานี้ */
export const bangkokDate = (iso: string | number | Date): string => new Date(new Date(iso).getTime() + 7 * 3600_000).toISOString().slice(0, 10);

/** แก้บันทึกการแพ็คได้ไหม: หัวหน้า (packing.manage) แก้ได้ทุกใบ · คนแพ็คแก้ได้เฉพาะของตัวเอง ภายในวันเดียวกัน (เวลาไทย) */
export function canEditPackSession(s: { packer_id: string | null; started_at: string; status: string }, me: { id: string | null; manager: boolean }, now = Date.now()): boolean {
  if (s.status === "packing") return false;
  if (me.manager) return true;
  return !!me.id && s.packer_id === me.id && bangkokDate(s.started_at) === bangkokDate(now);
}

/** เวลา "แพ็คแล้ว" ของออเดอร์ = บันทึก "เสร็จ" ล่าสุดที่ยังไม่ถูกยกเลิก · ไม่มี = null (กลับไปอยู่คิวรอแพ็ค) */
export function packedFromSessions(rows: { status: string; finished_at: string | null; packer_id: string | null }[]): { packed_at: string | null; packed_by: string | null } {
  const done = rows.filter((r) => r.status === "done" && r.finished_at).sort((a, b) => String(b.finished_at).localeCompare(String(a.finished_at)));
  return done.length ? { packed_at: done[0].finished_at, packed_by: done[0].packer_id } : { packed_at: null, packed_by: null };
}

/** ย้อนการยิงล่าสุด: ลดชิ้นที่ยิง (หรือติ๊กมือ) ของบรรทัดนั้น 1 ชิ้น · คืนรายการใหม่ */
export function undoItemScan<T extends CheckItem>(items: T[], key: string, kind: "scan" | "manual"): T[] {
  return items.map((it) => {
    if (it.key !== key) return it;
    if (kind === "manual" && it.manual > 0) return { ...it, manual: it.manual - 1 };
    if (it.scanned > 0) return { ...it, scanned: it.scanned - 1 };
    if (it.manual > 0) return { ...it, manual: it.manual - 1 };
    return it;
  });
}
export const PACK_PROBLEMS: { key: string; label: string; en: string }[] = [
  { key: "missing", label: "ของขาด", en: "Missing item" },
  { key: "wrong", label: "ของผิด", en: "Wrong item" },
  { key: "damaged", label: "ของเสีย/ชำรุด", en: "Damaged item" },
  { key: "other", label: "อื่น ๆ", en: "Other" },
];
export const packProblemLabel = (k: string | null | undefined, lang: "th" | "en" = "th"): string | null => {
  const p = PACK_PROBLEMS.find((x) => x.key === k);
  return p ? (lang === "en" ? p.en : p.label) : null;
};
/** เหตุผลติ๊กมือ — ค่าที่บันทึก = ไทยเสมอ (รายงาน/ประวัติอ่านเหมือนเดิม) · โหมดอังกฤษโชว์ manualReasonLabel */
export const MANUAL_REASONS = ["ไม่มีสติกเกอร์บาร์โค้ด", "สติกเกอร์อ่านไม่ออก", "เครื่องยิงเสีย", "สินค้าจับคู่ไม่ได้", "อื่น ๆ"];
const MANUAL_REASON_EN: Record<string, string> = { "ไม่มีสติกเกอร์บาร์โค้ด": "No barcode sticker", "สติกเกอร์อ่านไม่ออก": "Sticker unreadable", "เครื่องยิงเสีย": "Scanner broken", "สินค้าจับคู่ไม่ได้": "Product not matched", "อื่น ๆ": "Other" };
export const manualReasonLabel = (r: string, lang: "th" | "en" = "th"): string => (lang === "en" ? MANUAL_REASON_EN[r] ?? r : r);
export const FINISH_METHODS = ["next_label", "card", "pedal", "button"] as const;
export type FinishMethod = (typeof FINISH_METHODS)[number];

/** คลิปยาวสุด (วินาที) — เจ้าของกำหนด 60 */
export const CLIP_MAX_SEC = 60;

/** ปุ่มไอคอนใหญ่ในสถานีแพ็ค (big-choice.tsx): กดเลข 1-9 บนคีย์บอร์ด → ข้อที่เท่าไหร่ (null = ไม่ใช่) */
export function choiceIndexFromKey(e: { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }, count: number): number | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  if (!/^[1-9]$/.test(e.key)) return null;
  const i = Number(e.key) - 1;
  return i < count ? i : null;
}
