/**
 * ของกลาง "นำเข้าตารางผ่อน" (server-safe · ไม่มี React)
 * --------------------------------------------------------------------------
 * ใช้ 3 ทางเข้า → แถวงวดหน้าตาเดียวกัน (ImportRow) แล้วให้คนตรวจก่อนบันทึก:
 *   1. วางตารางจาก Excel / คัดลอกจากเว็บธนาคาร       → parseScheduleGrid(parsePastedTable(text))
 *   2. ไฟล์ .xlsx / .csv (ฝั่งจออ่านเป็นตารางก่อน)     → parseScheduleGrid(grid)
 *   3. รูปถ่ายตารางผ่อน (AI อ่านเป็น JSON)              → normalizeAiRows(json.rows)
 * แล้ว checkRows() ติดธงแถวที่น่าสงสัย (ไม่มีวันที่ / ยอดรวมไม่เท่าต้น+ดอก / วันที่ถอยหลัง)
 *
 * บันทึกจริงผ่าน POST /api/loan-schedule/import (สร้างเวอร์ชันใหม่ เก็บของเดิมเป็นประวัติ)
 * ป๊อปแก้งวดเดิม (app/loan-contracts/installments-modal.tsx) ใช้ parseScheduleGrid ตัวเดียวกัน
 * คู่มือ: docs/loan-schedule-import.md
 */
import { dropHeaderRow, isDateCell, parseDateCell, parseNumberCell } from "@/lib/paste-table";

export type ImportRow = {
  due_date: string;     // YYYY-MM-DD หรือ "" (อ่านไม่ออก → ให้คนกรอก)
  principal: number;
  interest: number;
  /** ยอดรวมที่อ่านได้จากต้นฉบับ (ไว้เทียบ ต้น+ดอก) · 0 = ต้นฉบับไม่มี */
  total: number;
  /** ต้นฉบับบอกว่าจ่ายแล้ว (ข้อมูลประกอบเท่านั้น — สถานะจ่ายจริงมาจากใบจ่าย) */
  paid_hint: boolean;
};

export type RowFlag = "no_date" | "total_mismatch" | "date_order" | "zero";
export const FLAG_LABEL: Record<RowFlag, string> = {
  no_date: "ไม่มีวันครบกำหนด",
  total_mismatch: "ยอดรวมไม่เท่าเงินต้น+ดอกเบี้ย",
  date_order: "วันที่ไม่เรียงต่อจากงวดก่อน",
  zero: "ไม่มียอดเงิน",
};

const HEADER_RE = /งวด|วันที่|ครบกำหนด|เงินต้น|ดอกเบี้ย|ยอด|คงเหลือ|date|principal|interest|amount|balance/i;
const PAID_RE = /จ่ายแล้ว|ชำระแล้ว|paid/i;
const r2 = (n: number) => Math.round(n * 100) / 100;
const num = (v: unknown) => { const n = parseNumberCell(v); return isFinite(n) && n > 0 ? r2(n) : 0; };

/**
 * ตาราง (แถว × ช่อง) → งวด · คอลัมน์ที่รองรับ: [งวดที่] วันครบกำหนด เงินต้น ดอกเบี้ย [ยอดรวม] [อื่น ๆ]
 * แถวที่ไม่มีวันที่ = ข้าม (นับเป็น bad) — เช่น แถวหัว/แถวรวมท้ายตาราง
 */
export function parseScheduleGrid(grid: string[][]): { rows: ImportRow[]; bad: number } {
  const body = dropHeaderRow(grid.filter((r) => r.some((c) => String(c ?? "").trim() !== "")), HEADER_RE);
  const rows: ImportRow[] = [];
  let bad = 0;
  for (const cells of body) {
    // มีคอลัมน์ "งวดที่" นำหน้าไหม → ช่องแรกไม่ใช่วันที่ แต่ช่องที่สองเป็นวันที่
    const o = !isDateCell(cells[0]) && isDateCell(cells[1]) ? 1 : 0;
    const due = parseDateCell(cells[o]);
    if (!due) { bad++; continue; }
    rows.push({
      due_date: due,
      principal: num(cells[o + 1]),
      interest: num(cells[o + 2]),
      total: num(cells[o + 3]),
      paid_hint: cells.some((c) => PAID_RE.test(String(c ?? ""))),
    });
  }
  return { rows, bad };
}

/** ผล AI อ่านรูป ({no, due_date, principal, interest, total, paid}) → งวด · เรียงตามเลขงวด/วันที่ */
export function normalizeAiRows(raw: unknown): ImportRow[] {
  if (!Array.isArray(raw)) return [];
  const out: { no: number; row: ImportRow }[] = [];
  raw.forEach((r, i) => {
    if (!r || typeof r !== "object") return;
    const o = r as Record<string, unknown>;
    const row: ImportRow = {
      due_date: parseDateCell(o.due_date ?? o.date ?? ""),
      principal: num(o.principal),
      interest: num(o.interest),
      total: num(o.total),
      paid_hint: o.paid === true || PAID_RE.test(String(o.paid ?? "")),
    };
    if (!row.due_date && !row.principal && !row.interest && !row.total) return;
    const n = Number(o.no);
    out.push({ no: isFinite(n) && n > 0 ? n : 100000 + i, row });
  });
  out.sort((a, b) => a.no - b.no);
  return out.map((x) => x.row);
}

/** ต่อแถวจากหลายรูป (หน้า 1, 2, …) — ตัดแถวซ้ำที่วันเดียวกัน+ยอดเดียวกัน (รูปถ่ายซ้อนกันบางส่วน) */
export function mergeRows(parts: ImportRow[][]): ImportRow[] {
  const seen = new Set<string>();
  const out: ImportRow[] = [];
  for (const part of parts) for (const r of part) {
    const k = `${r.due_date}|${r.principal}|${r.interest}`;
    if (r.due_date && seen.has(k)) continue;
    seen.add(k);
    out.push(r);
  }
  return out;
}

/**
 * ต้นฉบับมีแต่ยอดรวม + ดอก (ไม่มีเงินต้น) → เงินต้น = รวม − ดอก
 * ต้นฉบับมีแต่ยอดรวม + เงินต้น → ดอก = รวม − ต้น
 */
export function fillFromTotal(r: ImportRow): ImportRow {
  if (r.total > 0 && r.principal === 0 && r.interest > 0 && r.total > r.interest) return { ...r, principal: r2(r.total - r.interest) };
  if (r.total > 0 && r.interest === 0 && r.principal > 0 && r.total > r.principal) return { ...r, interest: r2(r.total - r.principal) };
  return r;
}

/** ธงต่อแถว (index เดียวกับ rows) — แถวมีธง = ไฮไลต์ให้คนตรวจก่อนบันทึก */
export function checkRows(rows: ImportRow[]): RowFlag[][] {
  return rows.map((r, i) => {
    const f: RowFlag[] = [];
    if (!r.due_date) f.push("no_date");
    if (r.principal === 0 && r.interest === 0) f.push("zero");
    if (r.total > 0 && Math.abs(r2(r.principal + r.interest) - r.total) > 1) f.push("total_mismatch");
    const prev = rows[i - 1];
    if (r.due_date && prev?.due_date && r.due_date <= prev.due_date) f.push("date_order");
    return f;
  });
}

/** สรุปให้คนตรวจ: กี่งวด · เงินต้นรวม · ดอกรวม · ช่วงวัน · กี่แถวต้องตรวจ */
export function summarizeRows(rows: ImportRow[]) {
  const flags = checkRows(rows);
  const dates = rows.map((r) => r.due_date).filter(Boolean).sort();
  return {
    count: rows.length,
    principal: r2(rows.reduce((s, r) => s + r.principal, 0)),
    interest: r2(rows.reduce((s, r) => s + r.interest, 0)),
    first: dates[0] ?? "",
    last: dates[dates.length - 1] ?? "",
    flagged: flags.filter((f) => f.length > 0).length,
    paidHint: rows.filter((r) => r.paid_hint).length,
  };
}

/** แถวที่พร้อมส่ง API (ทุกแถวต้องมีวันที่ — ไม่งั้นบันทึกไม่ได้) */
export function rowsForSave(rows: ImportRow[]): { due_date: string; principal_due: number; interest_due: number }[] | null {
  if (rows.length === 0 || rows.some((r) => !r.due_date)) return null;
  return rows.map((r) => ({ due_date: r.due_date, principal_due: r.principal, interest_due: r.interest }));
}

/** คำสั่ง AI อ่านรูปตารางผ่อน (ตอบ JSON) */
export const SCHEDULE_OCR_SYSTEM =
  "You read photos/screenshots of Thai loan repayment schedules (ตารางผ่อนชำระ). " +
  "Extract every installment row you can see. Thai Buddhist years (e.g. 2569) are fine — copy dates exactly as written. " +
  "Reply JSON only: {\"rows\":[{\"no\":<installment number or null>,\"due_date\":\"<date as written>\",\"principal\":<number>,\"interest\":<number>,\"total\":<number>,\"paid\":<true if the row is marked paid>}],\"note\":\"<short Thai note if something is unclear>\"}. " +
  "Numbers without commas. Missing value = 0. Do not invent rows that are not in the image. Skip header and grand-total rows.";
