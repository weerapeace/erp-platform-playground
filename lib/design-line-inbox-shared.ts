/**
 * งานออกแบบจากไลน์ — ชนิดข้อมูล + ตัวช่วยที่ใช้ได้ทั้งหน้าเว็บและ server (pure ไม่แตะ DB)
 * server: lib/design-line-inbox.ts · หน้าจอ: components/design-dashboard/line-inbox.tsx
 */

export type LineInboxStatus = "pending" | "converted" | "rejected";
export type LineInboxTab = LineInboxStatus;

/** ป้ายเตือน "อาจซ้ำ" — รูปเดิม / ชื่อคล้ายใบงานหรือร่างอื่น */
export type LineInboxDup = { kind: "image" | "name"; label: string; sheet_id: string | null; inbox_id: string | null };

/** 1 ร่างในกล่อง (ที่ API ส่งให้หน้าจอ) */
export type LineInboxItem = {
  id: string;
  status: LineInboxStatus;
  source: "line" | "manual";
  text: string | null;
  images: string[];            // URL รูป (proxy /api/r2-image)
  sender_name: string | null;
  created_at: string;
  last_message_at: string;
  name: string | null;         // AI เดาชื่องาน
  brand_id: string | null;     // AI เดาแบรนด์
  brand_name: string | null;
  deadline: string | null;     // AI เดากำหนดส่ง (YYYY-MM-DD)
  appointment: string | null;  // เลิกใช้ 2026-12-10 (รวมเข้า deadline) — คงช่องไว้ให้โค้ดเดิมไม่พัง ค่าเป็น null เสมอ
  ai_error: string | null;
  sheet: { id: string; code: string | null; name: string | null } | null;   // ใบงานที่เปิดแล้ว
  converted_by_name: string | null;
  converted_at: string | null;
  rejected_by: string | null;
  rejected_at: string | null;
  reject_reason: string | null;
  dups: LineInboxDup[];
  /** ไฟล์งาน (AI/PDF/PSD/EPS/SVG ฯลฯ) ที่ส่งเป็น "ไฟล์" ในกลุ่ม หรือวางเองในเว็บ — ต้นฉบับอยู่ Drive · แถวในคลังไฟล์กลาง (assets) */
  files: LineInboxFile[];
};

/** 1 ไฟล์งานในร่าง (ต้นฉบับ Google Drive · พรีวิว R2 ถ้ามี) */
export type LineInboxFile = {
  asset_id: string;
  name: string;
  ext: string | null;
  size: number | null;
  drive_file_id: string;
  drive_url: string;
  /** URL รูปพรีวิว (R2) · null = ยังไม่มี → โชว์ไอคอนชนิดไฟล์ */
  preview_url: string | null;
  /** ส่งไปที่ไหนแล้วบ้าง (ใบงาน / ตั๋วงานช่าง) — ไฟล์เดียวส่งได้หลายที่ (ชี้ไฟล์เดิม ไม่ก๊อปซ้ำ) */
  sent_to: LineInboxFileTarget[];
};

export type LineInboxFileTarget = { kind: "design_sheet" | "pattern_ticket"; id: string; label: string };

/** สิ่งที่สร้างตอนส่งไฟล์ไปที่หนึ่ง (ทางลัดใน Drive + แถวทะเบียนการใช้ไฟล์) — เก็บไว้ทำ "ย้อนกลับ" · server ตรวจซ้ำก่อนลบ */
export type LineFileLink = { asset_id: string; kind: "design_sheet" | "pattern_ticket"; record_id: string; shortcut_id: string; label: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** ตรวจ/ทำความสะอาด LineFileLink ที่หน้าจอส่งกลับมา (ย้อนกลับ) */
export function cleanFileLinks(raw: unknown): LineFileLink[] {
  return (Array.isArray(raw) ? raw : []).slice(0, 50).flatMap((x) => {
    const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const kind = o.kind === "pattern_ticket" ? "pattern_ticket" : o.kind === "design_sheet" ? "design_sheet" : null;
    const asset = String(o.asset_id ?? ""), rec = String(o.record_id ?? ""), sc = String(o.shortcut_id ?? "");
    if (!kind || !UUID_RE.test(asset) || !UUID_RE.test(rec) || !/^[\w-]{10,}$/.test(sc)) return [];
    return [{ asset_id: asset, kind, record_id: rec, shortcut_id: sc, label: String(o.label ?? "").slice(0, 60) }];
  });
}

// ---------------------------------------------------------------- ไฟล์งานจากไลน์

/** ไฟล์ใหญ่สุดที่บอทรับจากไลน์ (เกินนี้บอทตอบให้วางในเว็บแทน) */
export const LINE_FILE_MAX_BYTES = 1024 * 1024 * 1024;
/** ขนาดไฟล์ที่คนอ่านเข้าใจ */
export function fileSizeLabel(n: number | null | undefined): string {
  const b = Number(n) || 0;
  if (b <= 0) return "";
  if (b < 1024 * 1024) return `${Math.max(1, Math.round(b / 1024))} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / 1024 / 1024).toFixed(b < 10 * 1024 * 1024 ? 1 : 0)} MB`;
  return `${(b / 1024 / 1024 / 1024).toFixed(1)} GB`;
}

/**
 * บรรทัดเรื่องไฟล์ในข้อความตอบกลับกลุ่ม — ok = ชื่อไฟล์ที่รับแล้ว (ทั้งร่าง) · failed = ไฟล์ในชุดนี้ที่รับไม่ได้
 * ไฟล์ใหญ่เกิน/ดึงไม่ทัน → บอกให้วางในเว็บแทน (ลิงก์อยู่บรรทัดท้ายของข้อความตอบอยู่แล้ว)
 */
export function fileReplyLines(ok: string[], failed: { name: string; reason: "too_big" | "failed" }[]): string[] {
  const lines: string[] = [];
  if (ok.length) {
    const names = ok.slice(0, 3).join(", ") + (ok.length > 3 ? ` +${ok.length - 3}` : "");
    lines.push(`ไฟล์ ${ok.length}: ${names}`);
  }
  for (const f of failed.slice(0, 3)) {
    lines.push(f.reason === "too_big"
      ? `⚠️ ${f.name} ใหญ่เกิน ${fileSizeLabel(LINE_FILE_MAX_BYTES)} — ลากไฟล์วางในหน้า "งานจากไลน์" บนเว็บแทน`
      : `⚠️ รับ ${f.name} ไม่สำเร็จ — ลองส่งใหม่ หรือลากไฟล์วางในหน้า "งานจากไลน์" บนเว็บ`);
  }
  if (failed.length > 3) lines.push(`⚠️ และอีก ${failed.length - 3} ไฟล์ที่รับไม่ได้`);
  return lines;
}

export const LINE_INBOX_TAB_LABEL: Record<LineInboxTab, string> = {
  pending: "รอเปิดใบงาน",
  rejected: "ไม่ใช่งาน",
  converted: "เปิดใบงานแล้ว",
};

// ---------------------------------------------------------------- ผล AI (ตรวจ/ทำความสะอาด)

export type InboxBrand = { id: string; name: string };
export type DesignAiResult = {
  is_job: boolean | null; name: string | null; brand_id: string | null; deadline: string | null; appointment: string | null;
};

/** วันนี้ตามเวลาไทย (YYYY-MM-DD) */
export const todayBangkok = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

/** วันที่จาก AI → YYYY-MM-DD ที่สมเหตุผล (พ.ศ. → ค.ศ. · ย้อนหลังเกิน 60 วัน / ไกลเกิน 2 ปี = AI เดาปีผิด → null) */
export function cleanAiDate(v: unknown, today = todayBangkok()): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v ?? "").trim());
  if (!m) return null;
  let y = Number(m[1]);
  if (y > 2400) y -= 543;
  const d = `${y}-${m[2]}-${m[3]}`;
  const t = Date.parse(`${d}T00:00:00Z`), now = Date.parse(`${today}T00:00:00Z`);
  return !isNaN(t) && t >= now - 60 * 86400000 && t <= now + 730 * 86400000 ? d : null;
}

/** ตรวจ/ทำความสะอาดคำตอบ AI — แบรนด์ต้องอยู่ในรายชื่อจริง · วันที่ต้องสมเหตุผล (กัน AI เดาปีผิด) */
export function sanitizeDesignAi(raw: Record<string, unknown>, brands: InboxBrand[], today = todayBangkok()): DesignAiResult {
  const s = (v: unknown) => String(v ?? "").trim();
  const name = s(raw.name).replace(/\s+/g, " ").slice(0, 80) || null;
  const b = s(raw.brand).toLowerCase();
  // ตรงตัวก่อน · ไม่ตรงค่อยเทียบบางส่วน (ต้องยาว ≥ 4 ตัว และเจอแบรนด์เดียว — กัน "IG" ไปตรงกับ "Findig")
  const partial = b.length >= 4
    ? brands.filter((x) => b.includes(x.name.toLowerCase()) || x.name.toLowerCase().includes(b))
    : [];
  const brand = b ? brands.find((x) => x.name.toLowerCase() === b) ?? (partial.length === 1 ? partial[0] : undefined) : undefined;
  // วันนัด รวมเข้า "วันส่งงาน / วันนัด" (deadline) แล้ว 2026-12-10 — ผลเก่าที่ AI แยก appointment ไว้ ใช้เป็น deadline ถ้า deadline ว่าง
  const deadline = cleanAiDate(raw.deadline, today) ?? cleanAiDate(raw.appointment, today);
  const appointment = null;
  const isJob = typeof raw.is_job === "boolean" ? raw.is_job : null;
  return { is_job: isJob, name, brand_id: brand?.id ?? null, deadline, appointment };
}

// ---------------------------------------------------------------- หลายรูป / หลายงาน

/** ขึ้นต้นข้อความด้วย "งานใหม่" (หรือ "#งานใหม่" / "new job") = เริ่มงานใหม่ทันที ไม่รวมกับงานก่อนหน้าใน 5 นาที — คืนข้อความที่ตัดคำนำออกแล้ว */
export function splitNewJobKeyword(text: string | null | undefined): { forceNew: boolean; text: string } {
  const raw = String(text ?? "");
  const m = /^\s*[#＃]?\s*(?:งานใหม่|new\s+job\b)\s*[:：\-–—.,]?\s*/i.exec(raw);
  return m ? { forceNew: true, text: raw.slice(m[0].length).trim() } : { forceNew: false, text: raw.trim() };
}

/**
 * บอทควรตอบในกลุ่มไหม — เรียกตอน "ชุดที่ส่งติดกันจบแล้ว" (เงียบไปสักพัก) เท่านั้น
 * ตอบเมื่อ: ยังไม่เคยตอบงานนี้ · มีรูปเพิ่มจากตอนตอบครั้งก่อน · ข้อความแรกมาถึงหลังตอบไปแล้ว (มีชื่อ/แบรนด์/วันใหม่ให้ดู)
 * ไม่ตอบ: ข้อความเพิ่มเติมทีหลัง (เช่น "ขอบคุณ" / แก้รายละเอียด) — AI อ่านใหม่เงียบ ๆ ในระบบ
 * image_count = รูป + ไฟล์งาน (ช่อง replied_images ในตารางจำ "รูป+ไฟล์" ที่ตอบไปแล้ว — ไม่ต้องเพิ่มคอลัมน์)
 */
export function decideDesignReply(s: {
  replied_at: string | null; replied_images: number | null; replied_text: boolean; image_count: number; has_text: boolean;
}): { reply: boolean; first: boolean; added: number } {
  if (!s.replied_at) return { reply: true, first: true, added: s.image_count };
  const added = Math.max(0, s.image_count - (s.replied_images ?? 0));
  return { reply: added > 0 || (s.has_text && !s.replied_text), first: false, added };
}

/** ใบงานที่ให้เลือกตอนกด "รวมกับงาน…" (หน้าแม่ส่งมาจากรายการบนบอร์ด) */
export type MergeSheetOption = { id: string; code: string; name: string; brand_name: string | null; cover_url: string | null; updated_at: string };

// ---------------------------------------------------------------- "รวมกับงาน…" เข้าใบงานที่มีแล้ว: เลือกว่าอะไรไปลงตรงไหน

/** ปลายทางของรูปแต่ละรูป: ไฟล์แนบ/รูปภาพงานออกแบบ (แบบเดิม) หรือ รูปประกอบใน Comment ลูกค้า */
export type AttachImageDest = "attach" | "comment";

export type AttachToSheetOptions = {
  /** ปลายทางรายรูป เรียงตามรูปในร่าง (ขาด = attach) */
  image_dest: AttachImageDest[];
  /** ข้อความที่จะใส่เป็น Comment ลูกค้า (null/ว่าง = ไม่ใส่ · ถ้ามีรูปไปคอมเมนต์แต่ไม่มีข้อความ ระบบใส่ "รูปจากไลน์") */
  comment_text: string | null;
  /** ลงช่องวันที่ของใบงาน (null = ไม่แตะช่องนั้น) */
  deadline: string | null;
  appointment_date: string | null;
  /** ไฟล์งานที่จะส่งเข้าโฟลเดอร์ Drive ของใบงาน (asset id) · null = ทุกไฟล์ · [] = ไม่ส่ง */
  file_ids: string[] | null;
};

/** ข้อมูลไว้ "ย้อนกลับ" หลังแนบเข้าใบงาน — server ตรวจซ้ำว่าเป็นของที่เพิ่งใส่จริงก่อนลบ */
export type AttachUndoToken = {
  inbox_id: string;
  sheet_id: string;
  attachment_ids: string[];
  comment_id: string | null;
  /** ช่องวันที่ที่เปลี่ยน: ค่าเดิม → ค่าที่ใส่ (ย้อนกลับเฉพาะช่องที่ยังเป็นค่าที่ใส่อยู่) */
  dates: { field: "deadline" | "appointment_date"; old: string | null; new: string }[];
  /** ไฟล์งานที่ส่งเข้าใบงาน (ทางลัดใน Drive) */
  file_links?: LineFileLink[];
};

/** ตอน "เปิดใบงานใหม่" จากร่าง: รูปรายรูปไปรูปงาน / Comment ลูกค้า + ข้อความเป็น Comment (ข้อความลง Note หน้าจอใส่เองในฟอร์ม) */
export type ConvertOptions = { image_dest: AttachImageDest[]; comment_text: string | null };

export function cleanConvertOptions(raw: unknown, imageCount: number): ConvertOptions {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const dests = Array.isArray(o.image_dest) ? o.image_dest : [];
  return {
    image_dest: Array.from({ length: imageCount }, (_, i) => (dests[i] === "comment" ? "comment" : "attach")),
    comment_text: String(o.comment_text ?? "").trim().slice(0, 4000) || null,
  };
}

/** ตรวจ/ทำความสะอาดตัวเลือกที่หน้าจอส่งมา */
export function cleanAttachOptions(raw: unknown, imageCount: number): AttachToSheetOptions {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const dests = Array.isArray(o.image_dest) ? o.image_dest : [];
  const image_dest: AttachImageDest[] = Array.from({ length: imageCount }, (_, i) => (dests[i] === "comment" ? "comment" : "attach"));
  const text = String(o.comment_text ?? "").trim().slice(0, 4000);
  const iso = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) ? String(v) : null);
  const file_ids = Array.isArray(o.file_ids) ? o.file_ids.map(String).filter((x) => UUID_RE.test(x)).slice(0, 100) : null;
  return { image_dest, comment_text: text || null, deadline: iso(o.deadline), appointment_date: iso(o.appointment_date), file_ids };
}
