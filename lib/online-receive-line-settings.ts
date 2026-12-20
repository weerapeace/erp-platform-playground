/**
 * ค่าตั้งบอทไลน์รับของ (แก้ได้ทุกอย่างในป๊อป "บอทไลน์รับของ") — กติกาล้วน ไม่มี I/O · เก็บที่ china_app_settings skey ORL_SETTINGS_SKEY
 *   เจ้าของเลือก 2026-12-19: คำเรียกแบบ A (ไม่บังคับ) · ข้อเสนอ 1-6
 *   คำที่บอทอ่าน · ขั้นตอนเปิด/ปิด · ข้อความตอบ (มีตัวแปร {รหัส} ฯลฯ) · ประวัติย้อนได้ 10 รุ่น
 */

export const ORL_SETTINGS_SKEY = "online_receive_line_bot";

export type OrlMsgKey =
  | "trial_badge" | "confirm_q" | "pick_guess" | "no_qty" | "found_hint" | "trial_help" | "not_found" | "over"
  | "ask_sale" | "ask_sale_bad" | "done_presale" | "done_qc_only" | "done_qc_sale" | "undo_hint" | "undone" | "not_linked" | "no_perm"
  | "off_hours" | "off_hours_en" | "undo_pick" | "edited" | "moved";

/** โหมดนอกเวลา: reply = ตอบข้อความนอกเวลา · silent = เงียบ */
export type OrlOffMode = "reply" | "silent";

export type OrlSettings = {
  require_trigger: boolean;
  triggers: string[];
  mention_trigger: boolean;  // แท็กบอท (@ชื่อบอท) = นับเป็นคำเรียก (เจ้าของขอ 2026-12-19)
  trial_words: string[];
  good_words: string[];
  bad_words: string[];
  units: string[];
  undo_words: string[];
  filler_words: string[];
  flow: "link" | "chat";     // link = บอทตอบการ์ดเล็ก "จัดการ ›" เปิดหน้าเล็กในไลน์ (ค่าเริ่ม · เจ้าของเลือก 2026-12-19) · chat = ถามตอบในแชตแบบเดิม
  confirm_item: boolean;     // ถาม "ใช่ตัวนี้ไหม" (ปิด = เจอชัดแล้วไปขั้นถัดไปเลย)
  ask_sale: boolean;         // ถาม "เปิดขายเลยไหม" (ปิด = บันทึกตามปุ่มหลักเลย)
  default_sale: "presale" | "checked";
  suggest_near: boolean;
  suggest_max: number;
  over_button: boolean;
  ask_qty: boolean;
  bare_number: boolean;      // ตัวเลขโดด ๆ หลังรหัส = จำนวนของดี ("WK44 30")
  trial_no_perm: boolean;
  sample_count: number;
  undo_minutes: number;
  // ⏰ หมวดเวลา (เจ้าของเลือก 2026-12-20 · แบบในตัวอย่าง + ข้อเสนอ 1-5)
  link_minutes: number;      // ลิงก์หน้าเล็กใช้ได้นาน (นาที · อย่างน้อยเท่าเวลายกเลิก)
  recent_days: number;       // แท็บ "รับแล้ว" ดู/ย้อนได้ย้อนหลังกี่วัน
  hours_on: boolean;         // จำกัดช่วงเวลาที่บอทตอบ
  hours_from: string;        // "HH:MM" เวลาไทย
  hours_to: string;          // "HH:MM" (ข้ามเที่ยงคืนได้)
  hours_days: number[];      // วันที่เปิด 0=อา … 6=ส
  holidays: string[];        // วันหยุดพิเศษ "YYYY-MM-DD" (ปิดทั้งวัน)
  off_mode: OrlOffMode;
  boss_anytime: boolean;     // หัวหน้า (สิทธิ์ปรับสต็อก) + แอดมิน ใช้นอกเวลาได้
  edit_scope: "day" | "minutes";  // แก้/ย้อนรายการได้ถึงเมื่อไหร่: day = ถึงเที่ยงคืนวันที่รับ (ค่าเริ่ม · เจ้าของเลือก 2026-12-20) · minutes = ตาม undo_minutes
  edit_words: string[];      // "แก้ WK44 25" = แก้จำนวนรวมของใบล่าสุดของคนพิมพ์
  move_words: string[];      // "ย้าย WK44 WK45" = ใส่รหัสผิด ย้ายไปรหัสที่ถูก
  msgs: Record<OrlMsgKey, string>;
};

export const ORL_MSG_LABEL: Record<OrlMsgKey, { th: string; en: string; vars: string }> = {
  trial_badge: { th: "ป้ายโหมดทดลอง", en: "Trial badge", vars: "" },
  confirm_q: { th: "ถามใช่ตัวนี้ไหม (ในการ์ด)", en: "Confirm item (in card)", vars: "" },
  pick_guess: { th: "รหัสผิด → เสนอตัวใกล้เคียง", en: "Typo → close matches", vars: "{คำค้น}" },
  no_qty: { th: "ลืมใส่จำนวน (ถาม แล้วตอบแค่ตัวเลขได้)", en: "Missing quantity (reply with just a number)", vars: "{คำค้น} {ทดลอง}" },
  found_hint: { th: "บอกว่าเจอตัวไหน (ต่อท้ายลืมจำนวน)", en: "Found item hint", vars: "{รหัส} {ใบสั่งงาน} {รอ}" },
  trial_help: { th: "โหมดทดลองอ่านไม่ออก", en: "Trial: can't read", vars: "" },
  not_found: { th: "ไม่เจอสินค้า", en: "Not found", vars: "{คำค้น} {จำนวนใบ}" },
  over: { th: "กรอกเกินที่รอ QC", en: "Over quantity", vars: "{รหัส} {จำนวน} {รอ} {รับได้}" },
  ask_sale: { th: "ถามเปิดขาย (ไม่มีของเสีย)", en: "Ask to sell (no defects)", vars: "{รหัส} {ดี} {ออนไลน์ก่อน} {ออนไลน์หลัง}" },
  ask_sale_bad: { th: "ถามเปิดขาย (มีของเสีย)", en: "Ask to sell (with defects)", vars: "{รหัส} {จำนวน} {ดี} {ออนไลน์ก่อน} {ออนไลน์หลัง}" },
  done_presale: { th: "บันทึกแล้ว: เปิดขาย รอตรวจ", en: "Saved: on sale, check later", vars: "{รหัส} {ดี}" },
  done_qc_only: { th: "บันทึกแล้ว: รับเข้า QC อย่างเดียว", en: "Saved: QC only", vars: "{รหัส} {จำนวน}" },
  done_qc_sale: { th: "บันทึกแล้ว: QC + เปิดขาย", en: "Saved: QC + on sale", vars: "{รหัส} {จำนวน} {ดี}" },
  undo_hint: { th: "บอกวิธียกเลิก (ต่อท้ายบันทึกแล้ว)", en: "Undo hint", vars: "{นาที} {ลิงก์}" },
  undone: { th: "ย้อนแล้ว", en: "Undone", vars: "{รหัส}" },
  not_linked: { th: "ยังไม่ผูกไลน์", en: "LINE not linked", vars: "{ลิงก์ผูก}" },
  no_perm: { th: "ไม่มีสิทธิ์รับ QC", en: "No QC permission", vars: "{ชื่อ}" },
  off_hours: { th: "นอกเวลาทำการ", en: "Outside working hours", vars: "{เวลา}" },
  off_hours_en: { th: "นอกเวลาทำการ (อังกฤษ · ใส่แล้วต่อท้ายข้อความไทย)", en: "Outside working hours (English · appended if set)", vars: "{เวลา}" },
  undo_pick: { th: "ยกเลิก: มีหลายใบ ให้เลือกใบที่จะย้อน", en: "Undo: several receipts, pick one", vars: "{ภายใน} {นาที}" },
  edited: { th: "แก้จำนวนแล้ว", en: "Quantity edited", vars: "{รหัส} {เดิม} {ใหม่}" },
  moved: { th: "ย้ายรหัสแล้ว", en: "Moved to another code", vars: "{รหัสเดิม} {รหัส} {จำนวน}" },
};

export const ORL_DEFAULT_MSGS: Record<OrlMsgKey, string> = {
  trial_badge: "🧪 ทดลอง — ไม่แตะสต็อกจริง",
  confirm_q: "ใช่ตัวนี้ไหม?",
  pick_guess: "ไม่เจอ \"{คำค้น}\" ตรง ๆ — หมายถึงตัวไหนคะ? (ใกล้เคียงที่รอ QC)",
  no_qty: "ลืมใส่จำนวนค่ะ — ตอบแค่ตัวเลขมาได้เลย เช่น 30",
  found_hint: "เจอ {รหัส} ({ใบสั่งงาน}) ช่างส่งคืนรอ QC {รอ} ชิ้น",
  trial_help: "ยังอ่านไม่ออกค่ะ — พิมพ์แบบนี้: \"ทดลอง TTM131 ดำ เข้า 50\" หรือ \"ทดลอง TTM131 เข้า49 เสีย1 ด้ายหลุด\"",
  not_found: "ไม่เจอ \"{คำค้น}\" ในใบสั่งงานที่ช่างส่งคืนรอ QC ({จำนวนใบ} ใบ)\nเช็กรหัสสินค้าอีกครั้ง หรือพิมพ์เลขใบสั่งงาน (MO-…) · ถ้าช่างยังไม่ส่งคืน ต้องให้ส่งคืนก่อนค่ะ",
  over: "{รหัส}: พิมพ์ {จำนวน} แต่ช่างส่งคืนรอ QC แค่ {รอ} ชิ้น\nรับเข้าเท่าที่รอ ({รับได้} ชิ้น) ไหม? หรือพิมพ์ใหม่",
  ask_sale: "{รหัส}: เปิดขาย {ดี} ชิ้นเลยไหม?\n(ของยังอยู่ที่ QC — ตรวจทีหลังในเว็บ)\nคลังออนไลน์ {ออนไลน์ก่อน} → {ออนไลน์หลัง}",
  ask_sale_bad: "{รหัส}: บันทึก QC {จำนวน}\nแล้วเปิดขายของดี {ดี} ชิ้นเลยไหม?\nคลังออนไลน์ {ออนไลน์ก่อน} → {ออนไลน์หลัง}",
  done_presale: "✅ เปิดขายแล้ว {รหัส} +{ดี} (ของยังอยู่ที่ QC — รอตรวจในเว็บ)",
  done_qc_only: "✅ รับเข้า QC แล้ว {รหัส} · {จำนวน}\nของดีอยู่คลังสินค้าสำเร็จ — ย้ายเข้าออนไลน์ได้ที่หน้าเว็บ",
  done_qc_sale: "✅ บันทึก QC + เปิดขายแล้ว {รหัส} · {จำนวน} · ออนไลน์ +{ดี}",
  undo_hint: "ลงผิด? กด \"จัดการ\" ในการ์ดเดิม หรือพิมพ์ \"แก้ รหัส จำนวน\" / \"ยกเลิก\" ได้{ภายใน} · {ลิงก์}",
  undone: "↩️ ย้อนแล้ว {รหัส} — ของกลับไปรอ QC รับ",
  not_linked: "ยังไม่ได้ผูกไลน์กับบัญชี ERP — ผูกที่ {ลิงก์ผูก} แล้วพิมพ์ใหม่ค่ะ",
  no_perm: "{ชื่อ} ยังไม่มีสิทธิ์รับของเข้า QC — ขอสิทธิ์จากหัวหน้าก่อนค่ะ",
  off_hours: "ตอนนี้นอกเวลาทำการค่ะ ({เวลา}) — พิมพ์ใหม่ในเวลาทำการนะคะ",
  off_hours_en: "",
  undo_pick: "มีหลายใบที่ย้อนได้{ภายใน} — กดเลือกใบที่จะย้อนค่ะ",
  edited: "✏️ แก้จำนวนแล้ว {รหัส}: {เดิม} → {ใหม่} ชิ้น",
  moved: "🔁 ย้ายรหัสแล้ว {รหัสเดิม} → {รหัส} · {จำนวน} ชิ้น",
};
/** ข้อความเริ่มต้นรุ่นก่อน — ถ้าค่าที่บันทึกไว้ยังเป็นตัวเดิมเป๊ะ ให้ใช้ตัวใหม่แทน (ไม่ทับข้อความที่เจ้าของแก้เอง) */
const OLD_DEFAULT_MSGS: Partial<Record<OrlMsgKey, string[]>> = {
  undo_hint: ["พิมพ์ \"ยกเลิก\" ภายใน {นาที} นาทีเพื่อย้อน · {ลิงก์}"],
};
/** ข้อความที่เว้นว่างได้ (ว่าง = ไม่ส่ง) */
const ORL_MSG_OPTIONAL: OrlMsgKey[] = ["off_hours_en"];

export const ORL_DEFAULTS: OrlSettings = {
  require_trigger: false,
  triggers: ["รับ", "#รับ"],
  mention_trigger: true,
  trial_words: ["ทดลอง", "test"],
  good_words: ["เข้า", "ดี", "รับ", "รับงาน", "รับของ", "รับเข้า"],
  bad_words: ["เสีย", "ตำหนิ"],
  units: ["ใบ", "ชิ้น", "ตัว", "อัน", "คู่", "pcs", "pc"],
  undo_words: ["ยกเลิก", "ย้อน", "undo", "cancel"],
  filler_words: ["ของ", "งาน", "จำนวน", "ทั้งหมด", "ค่ะ", "คะ", "ครับ", "นะ", "จ้า"],
  flow: "link",
  confirm_item: true,
  ask_sale: true,
  default_sale: "presale",
  suggest_near: true,
  suggest_max: 3,
  over_button: true,
  ask_qty: true,
  bare_number: true,
  trial_no_perm: true,
  sample_count: 5,
  undo_minutes: 10,
  link_minutes: 60,
  recent_days: 14,
  hours_on: false,
  hours_from: "08:00",
  hours_to: "18:00",
  hours_days: [1, 2, 3, 4, 5, 6],
  holidays: [],
  off_mode: "reply",
  boss_anytime: true,
  edit_scope: "day",
  edit_words: ["แก้", "แก้ไข"],
  move_words: ["ย้าย", "เปลี่ยนรหัส"],
  msgs: { ...ORL_DEFAULT_MSGS },
};

/** ชื่อช่อง (ใช้ในประวัติการแก้) */
export const ORL_FIELD_LABEL: Record<Exclude<keyof OrlSettings, "msgs">, { th: string; en: string }> = {
  require_trigger: { th: "บังคับขึ้นต้นคำเรียก", en: "Require trigger word" },
  triggers: { th: "คำเรียก", en: "Trigger words" },
  mention_trigger: { th: "แท็กบอท = คำเรียก", en: "Tagging the bot = trigger" },
  trial_words: { th: "คำโหมดทดลอง", en: "Trial words" },
  good_words: { th: "คำบอกจำนวนของดี", en: "Good-quantity words" },
  bad_words: { th: "คำบอกของเสีย", en: "Defect words" },
  units: { th: "หน่วย", en: "Units" },
  undo_words: { th: "คำยกเลิก", en: "Undo words" },
  filler_words: { th: "คำที่ตัดทิ้งก่อนค้น", en: "Ignored words" },
  flow: { th: "วิธีตอบ (ลิงก์หน้าเล็ก / ถามตอบในแชต)", en: "Reply style (mini page / chat)" },
  confirm_item: { th: "ถามใช่ตัวนี้ไหม", en: "Confirm item" },
  ask_sale: { th: "ถามเปิดขายเลยไหม", en: "Ask to sell" },
  default_sale: { th: "ปุ่มหลักครั้งที่ 2", en: "Main 2nd button" },
  suggest_near: { th: "เสนอตัวใกล้เคียง", en: "Suggest close matches" },
  suggest_max: { th: "จำนวนตัวเลือก", en: "Max options" },
  over_button: { th: "ปุ่มรับเท่าที่รอ", en: "Receive-what's-waiting button" },
  ask_qty: { th: "ลืมจำนวน → ถามจำนวน", en: "Ask for missing quantity" },
  bare_number: { th: "เลขโดด ๆ หลังรหัส = จำนวน", en: "Bare number after code = quantity" },
  trial_no_perm: { th: "ทดลองไม่ต้องมีสิทธิ์", en: "Trial needs no permission" },
  sample_count: { th: "ใบตัวอย่างโหมดทดลอง", en: "Sample orders" },
  undo_minutes: { th: "ยกเลิกในไลน์ได้ภายใน (นาที)", en: "Undo window (min)" },
  link_minutes: { th: "ลิงก์หน้าเล็กใช้ได้นาน (นาที)", en: "Mini page link lasts (min)" },
  recent_days: { th: "แท็บรับแล้ว ดูย้อนหลัง (วัน)", en: "Received tab look-back (days)" },
  hours_on: { th: "จำกัดช่วงเวลาที่บอทตอบ", en: "Limit bot hours" },
  hours_from: { th: "เวลาเริ่ม", en: "Start time" },
  hours_to: { th: "เวลาเลิก", en: "End time" },
  hours_days: { th: "วันที่บอทตอบ", en: "Bot days" },
  holidays: { th: "วันหยุดพิเศษ", en: "Special holidays" },
  off_mode: { th: "นอกเวลาให้บอททำอะไร", en: "Outside hours" },
  boss_anytime: { th: "หัวหน้า/แอดมินใช้นอกเวลาได้", en: "Leads/admins anytime" },
  edit_scope: { th: "แก้/ย้อนได้ถึง (ทั้งวัน / ตามนาที)", en: "Edit/undo until (end of day / minutes)" },
  edit_words: { th: "คำแก้จำนวน", en: "Edit words" },
  move_words: { th: "คำย้ายรหัส", en: "Move words" },
};

export const ORL_DAY_LABEL: { th: string; en: string }[] = [
  { th: "อา", en: "Sun" }, { th: "จ", en: "Mon" }, { th: "อ", en: "Tue" }, { th: "พ", en: "Wed" }, { th: "พฤ", en: "Thu" }, { th: "ศ", en: "Fri" }, { th: "ส", en: "Sat" },
];
export const ORL_LINK_MINUTE_OPTS = [30, 60, 120, 240, 480, 1440];
export const ORL_RECENT_DAY_OPTS = [7, 14, 30, 60, 90];

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const words = (v: unknown, def: string[]): string[] => {
  if (!Array.isArray(v)) return [...def];
  const out = [...new Set(v.map((x) => String(x ?? "").trim().replace(/\s+/g, " ").slice(0, 20)).filter(Boolean))].slice(0, 30);
  return out;
};
const bool = (v: unknown, def: boolean) => (typeof v === "boolean" ? v : def);
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const hm = (v: unknown, def: string) => (typeof v === "string" && HM.test(v) ? v : def);
const int = (v: unknown, def: number, lo: number, hi: number) => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def; };

/** ทำค่าตั้งให้ใช้ได้เสมอ (ช่องหาย/ผิดชนิด = ค่าเริ่มต้น) */
export function cleanOrlSettings(raw: unknown): OrlSettings {
  const r = isObj(raw) ? raw : {};
  const d = ORL_DEFAULTS;
  const m = isObj(r.msgs) ? r.msgs : {};
  const msgs = { ...ORL_DEFAULT_MSGS };
  for (const k of Object.keys(ORL_DEFAULT_MSGS) as OrlMsgKey[]) {
    const v = typeof m[k] === "string" ? String(m[k]).slice(0, 1000) : "";
    if (v.trim()) { if (!(OLD_DEFAULT_MSGS[k] ?? []).includes(v)) msgs[k] = v; }
    else if (ORL_MSG_OPTIONAL.includes(k) && typeof m[k] === "string") msgs[k] = "";
  }
  return {
    require_trigger: bool(r.require_trigger, d.require_trigger),
    triggers: words(r.triggers, d.triggers),
    mention_trigger: bool(r.mention_trigger, d.mention_trigger),
    trial_words: words(r.trial_words, d.trial_words),
    good_words: words(r.good_words, d.good_words),
    bad_words: words(r.bad_words, d.bad_words),
    units: words(r.units, d.units),
    undo_words: words(r.undo_words, d.undo_words),
    filler_words: words(r.filler_words, d.filler_words),
    flow: r.flow === "chat" ? "chat" : "link",
    confirm_item: bool(r.confirm_item, d.confirm_item),
    ask_sale: bool(r.ask_sale, d.ask_sale),
    default_sale: r.default_sale === "checked" ? "checked" : "presale",
    suggest_near: bool(r.suggest_near, d.suggest_near),
    suggest_max: int(r.suggest_max, d.suggest_max, 1, 10),
    over_button: bool(r.over_button, d.over_button),
    ask_qty: bool(r.ask_qty, d.ask_qty),
    bare_number: bool(r.bare_number, d.bare_number),
    trial_no_perm: bool(r.trial_no_perm, d.trial_no_perm),
    sample_count: int(r.sample_count, d.sample_count, 0, 10),
    undo_minutes: int(r.undo_minutes, d.undo_minutes, 1, 120),
    link_minutes: int(r.link_minutes, d.link_minutes, 10, 1440),
    recent_days: int(r.recent_days, d.recent_days, 1, 90),
    hours_on: bool(r.hours_on, d.hours_on),
    hours_from: hm(r.hours_from, d.hours_from),
    hours_to: hm(r.hours_to, d.hours_to),
    hours_days: Array.isArray(r.hours_days) ? [...new Set(r.hours_days.map((x) => Math.floor(Number(x))).filter((x) => x >= 0 && x <= 6))].sort((a, b) => a - b) : [...d.hours_days],
    holidays: Array.isArray(r.holidays) ? [...new Set(r.holidays.map((x) => String(x ?? "").trim()).filter((x) => YMD.test(x)))].sort().slice(-100) : [],
    off_mode: r.off_mode === "silent" ? "silent" : "reply",
    boss_anytime: bool(r.boss_anytime, d.boss_anytime),
    edit_scope: r.edit_scope === "minutes" ? "minutes" : "day",
    edit_words: words(r.edit_words, d.edit_words),
    move_words: words(r.move_words, d.move_words),
    msgs,
  };
}

/** ข้อผิดพลาดก่อนบันทึก (ภาษาคน) · ว่าง = บันทึกได้ */
export function validateOrlSettings(s: OrlSettings): { th: string; en: string }[] {
  const e: { th: string; en: string }[] = [];
  if (s.require_trigger && !s.triggers.length && !s.mention_trigger) e.push({ th: "เปิดบังคับคำเรียกแล้ว แต่ยังไม่มีคำเรียก และปิดแท็กบอทไว้", en: "Trigger required but no trigger words and tagging is off" });
  if (!s.good_words.length && !s.units.length) e.push({ th: "ต้องมีคำบอกจำนวนของดี หรือหน่วย อย่างน้อย 1 คำ", en: "Need at least one good-quantity word or unit" });
  if (!s.undo_words.length) e.push({ th: "ต้องมีคำยกเลิกอย่างน้อย 1 คำ", en: "Need at least one undo word" });
  if (!s.trial_words.length) e.push({ th: "ต้องมีคำโหมดทดลองอย่างน้อย 1 คำ", en: "Need at least one trial word" });
  const overlap = s.trial_words.filter((w) => s.triggers.includes(w));
  if (s.hours_on && !s.hours_days.length) e.push({ th: "เปิดจำกัดเวลาแล้ว แต่ไม่ได้เลือกวันที่บอทตอบเลย", en: "Hours limit is on but no days are picked" });
  if (s.hours_on && s.hours_from === s.hours_to) e.push({ th: "เวลาเริ่มกับเวลาเลิกต้องไม่เท่ากัน", en: "Start and end time must differ" });
  if (overlap.length) e.push({ th: `"${overlap[0]}" อยู่ทั้งคำเรียกและคำทดลอง`, en: `"${overlap[0]}" is both a trigger and a trial word` });
  return e;
}

/** ช่องที่ต่างกัน (ใช้ลงประวัติ) */
export function diffOrlSettings(a: OrlSettings, b: OrlSettings): { field: string; label: string; old: unknown; new: unknown }[] {
  const out: { field: string; label: string; old: unknown; new: unknown }[] = [];
  for (const k of Object.keys(ORL_FIELD_LABEL) as (keyof typeof ORL_FIELD_LABEL)[]) {
    if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) out.push({ field: k, label: ORL_FIELD_LABEL[k].th, old: a[k], new: b[k] });
  }
  for (const k of Object.keys(ORL_DEFAULT_MSGS) as OrlMsgKey[]) {
    if (a.msgs[k] !== b.msgs[k]) out.push({ field: `msgs.${k}`, label: `ข้อความ: ${ORL_MSG_LABEL[k].th}`, old: a.msgs[k], new: b.msgs[k] });
  }
  return out;
}

// ---------------------------------------------------------------- ⏰ ช่วงเวลาที่บอทตอบ (เวลาไทย)

/** วันที่+เวลาไทยของตอนนี้ */
export function bangkokNow(now = Date.now()): { ymd: string; hm: string; dow: number } {
  const d = new Date(now + 7 * 3600_000);
  return { ymd: d.toISOString().slice(0, 10), hm: d.toISOString().slice(11, 16), dow: d.getUTCDay() };
}
/** บอทเปิดรับตอนนี้ไหม · ช่วงข้ามเที่ยงคืน (เช่น 20:00–02:00) นับวันตามวันที่เริ่มช่วง */
export function orlOpenAt(s: Pick<OrlSettings, "hours_on" | "hours_from" | "hours_to" | "hours_days" | "holidays">, now = Date.now()): boolean {
  if (!s.hours_on) return true;
  const { ymd, hm: t, dow } = bangkokNow(now);
  const overnight = s.hours_from > s.hours_to;
  if (overnight && t < s.hours_to) {   // หลังเที่ยงคืนของกะข้ามคืน = เป็นของ "เมื่อวาน"
    const y = bangkokNow(now - 86400_000);
    return s.hours_days.includes(y.dow) && !s.holidays.includes(y.ymd);
  }
  if (!s.hours_days.includes(dow) || s.holidays.includes(ymd)) return false;
  return overnight ? t >= s.hours_from : t >= s.hours_from && t < s.hours_to;
}
/** ป้ายช่วงเวลา เช่น "จ–ส 08:00–18:00" (ตัวแปร {เวลา} ในข้อความ) */
export function orlHoursLabel(s: Pick<OrlSettings, "hours_from" | "hours_to" | "hours_days">, lang: "th" | "en" = "th"): string {
  const seq = [...s.hours_days].map((x) => (x + 6) % 7).sort((a, b) => a - b);   // 0 = จันทร์
  const name = (i: number) => ORL_DAY_LABEL[(i + 1) % 7][lang];
  const contiguous = seq.every((x, i) => i === 0 || x === seq[i - 1] + 1);
  const days = seq.length === 7 ? (lang === "th" ? "ทุกวัน" : "Every day") : contiguous && seq.length > 2 ? `${name(seq[0])}–${name(seq[seq.length - 1])}` : seq.map(name).join(" ");
  return `${days} ${s.hours_from}–${s.hours_to}`;
}
/** ข้อความนอกเวลา (ไทย + อังกฤษต่อท้ายถ้าใส่) */
export function orlOffHoursText(s: OrlSettings): string {
  const th = fillMsg(s.msgs.off_hours, { เวลา: orlHoursLabel(s, "th") });
  const en = s.msgs.off_hours_en.trim() ? fillMsg(s.msgs.off_hours_en, { เวลา: orlHoursLabel(s, "en") }) : "";
  return en ? `${th}\n${en}` : th;
}
/** ลิงก์หน้าเล็กใช้ได้กี่นาที (ไม่น้อยกว่าเวลายกเลิก) */
export const orlLinkMinutes = (s: Pick<OrlSettings, "link_minutes" | "undo_minutes">) => Math.max(s.link_minutes, s.undo_minutes);
/** แก้/ย้อนรายการได้ถึงเมื่อไหร่ (ms) — day = 23:59:59 ของวันที่รับ (เวลาไทย) · minutes = รับ + undo_minutes */
export function orlEditUntil(atIso: string, s: Pick<OrlSettings, "edit_scope" | "undo_minutes">): number {
  const at = Date.parse(atIso);
  if (!Number.isFinite(at)) return 0;
  if (s.edit_scope === "minutes") return at + s.undo_minutes * 60_000;
  const TH = 7 * 3600_000;
  const d = new Date(at + TH);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 23, 59, 59, 999) - TH;
}
/** คำบอกช่วงเวลาแก้ (ใส่ในข้อความ {ภายใน}) */
export const orlEditWithin = (s: Pick<OrlSettings, "edit_scope" | "undo_minutes">) => (s.edit_scope === "minutes" ? ` ภายใน ${s.undo_minutes} นาที` : " ถึงเที่ยงคืนวันนี้");

/** เติมตัวแปรในข้อความ {รหัส} → ค่า (ตัวแปรที่ไม่รู้จัก = เว้นว่าง) */
export function fillMsg(tpl: string, vars: Record<string, string | number>): string {
  return tpl.replace(/\{([^{}\s]{1,20})\}/g, (_, k: string) => (k in vars ? String(vars[k]) : ""));
}
