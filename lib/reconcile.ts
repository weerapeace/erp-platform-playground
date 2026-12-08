/**
 * ตรวจตามสเตทเมนต์ (Reconcile · สเปกการเงินข้อ 6) — กติกากลาง (pure · ใช้ได้ทั้งหน้าจอ เซิร์ฟเวอร์ และเทสต์)
 *
 *   อ่านสเตทเมนต์   statementRowsFromGrid (CSV/Excel/วาง) · normalizeAiStatementRows (AI อ่าน PDF/รูป) → StatementRow[]
 *   กันบรรทัดซ้ำ    statementFingerprints (ต่อบัญชี · บรรทัดเหมือนกันในไฟล์เดียวกันนับลำดับ)
 *   จับคู่อัตโนมัติ  reconcileRows (ยอด + วัน ±3 + ชื่อ) → 4 ผล: ตรงกัน / ยอดไม่ตรง / ระบบไม่มี / สเตทเมนต์ไม่มี
 *                   แล้วทับด้วย "การตัดสินของคน" (ตาราง reconcile_results)
 *   สรุปบน         reconcileSummary
 *   สีสถานะ        DEFAULT_STATUS_COLORS (ต่อผู้ใช้ เก็บที่ reconcile_status_colors)
 * ใช้ที่: API /api/reconcile/* · หน้า /cashflow/reconcile (components/reconcile) · คู่มือ docs/reconcile.md
 */
import { parseDateCell, parseNumberCell } from "@/lib/paste-table";
import { namesMatch, sameAmount } from "@/lib/payconfirm";

export type ReconStatus = "matched" | "amount_mismatch" | "missing_in_system" | "missing_in_statement";
export const RECON_STATUSES: ReconStatus[] = ["matched", "amount_mismatch", "missing_in_system", "missing_in_statement"];
export const RECON_STATUS_LABEL: Record<ReconStatus, string> = {
  matched: "ตรงกัน", amount_mismatch: "ยอดไม่ตรง", missing_in_system: "ระบบไม่มี", missing_in_statement: "สเตทเมนต์ไม่มี",
};
/** สีเริ่มต้น (สเปกข้อ 6) — ผู้ใช้เปลี่ยนเองได้ด้วย ⚙ */
export const DEFAULT_STATUS_COLORS: Record<ReconStatus, string> = {
  matched: "#17613A", amount_mismatch: "#E0A100", missing_in_system: "#B3203F", missing_in_statement: "#7A5AA6",
};
/** สีสำเร็จรูปในป๊อป ⚙ */
export const STATUS_COLOR_PRESETS = ["#17613A", "#0F766E", "#2563EB", "#1B2A5C", "#7A5AA6", "#DB2777", "#B3203F", "#E8590C", "#E0A100", "#64748B"];
export const isReconStatus = (s: unknown): s is ReconStatus => typeof s === "string" && (RECON_STATUSES as string[]).includes(s);
export const isHexColor = (s: unknown): s is string => typeof s === "string" && /^#[0-9a-fA-F]{6}$/.test(s);

/** การตัดสินของคน (reconcile_results.resolution) */
export type ReconResolution = "released" | "new_expense" | "fee" | "matched" | "undone" | "other_account" | "amount_fixed" | "edited";
export const RESOLUTION_LABEL: Record<ReconResolution, string> = {
  released: "ปล่อยผ่านแล้ว", new_expense: "บันทึกเป็นรายจ่ายใหม่แล้ว", fee: "บันทึกเป็นค่าธรรมเนียมแล้ว", matched: "จับคู่เองแล้ว",
  undone: "ยกเลิกการตัดยอดแล้ว", other_account: "จ่ายจากบัญชีอื่น", amount_fixed: "แก้ยอดในระบบแล้ว", edited: "แก้ไขแล้ว",
};

const round2 = (n: number) => Math.round(n * 100) / 100;

// ───────────────────────── อ่านสเตทเมนต์ ─────────────────────────

export type StatementRow = { date: string; description: string; money_in: number; money_out: number; balance: number | null };

const H_DATE = /วันที่|date|posting|value\s*date/i;
const H_DESC = /รายการ|รายละเอียด|คำอธิบาย|description|details?|particular|memo|narrative|remark/i;
const H_OUT = /ถอน|เงินออก|จ่าย|withdraw|debit|\bdr\b/i;
const H_IN = /ฝาก|เงินเข้า|รับ|deposit|credit|\bcr\b/i;
const H_BAL = /คงเหลือ|balance/i;
const H_AMT = /จำนวนเงิน|amount/i;

type ColMap = { date: number; desc: number[]; in: number; out: number; bal: number; amt: number };

function headerMap(cells: string[]): ColMap | null {
  const idx = (re: RegExp, skip: number[] = []) => cells.findIndex((c, i) => !skip.includes(i) && re.test(c));
  const date = idx(H_DATE);
  if (date < 0) return null;
  const bal = idx(H_BAL, [date]);
  const out = idx(H_OUT, [date, bal]);
  const inn = idx(H_IN, [date, bal, out]);
  const amt = out < 0 && inn < 0 ? idx(H_AMT, [date, bal]) : -1;
  if (out < 0 && inn < 0 && amt < 0) return null;
  const used = [date, bal, out, inn, amt];
  const desc = cells.map((c, i) => (!used.includes(i) && H_DESC.test(c) ? i : -1)).filter((i) => i >= 0);
  return { date, desc, in: inn, out, bal, amt };
}

/**
 * ตารางจากไฟล์ CSV / Excel / ที่วาง → บรรทัดสเตทเมนต์
 *   หาแถวหัวตาราง (วันที่ + ถอน/ฝาก หรือ จำนวนเงิน) ภายใน 30 แถวแรก — ไฟล์ธนาคารมักมีหัวกระดาษก่อนตาราง
 *   ไม่เจอหัว = อ่านตามตำแหน่ง: วันที่ | รายละเอียด | เงินเข้า | เงินออก | ยอดคงเหลือ (แบบเดียวกับนำเข้า OD)
 */
export function statementRowsFromGrid(grid: string[][]): { rows: StatementRow[]; bad: number; mapped: boolean } {
  let start = 0;
  let map: ColMap | null = null;
  for (let i = 0; i < Math.min(grid.length, 30); i++) {
    const m = headerMap(grid[i] ?? []);
    if (m) { map = m; start = i + 1; break; }
  }
  const mapped = !!map;
  if (!map) map = { date: 0, desc: [1], in: 2, out: 3, bal: 4, amt: -1 };
  const rows: StatementRow[] = [];
  let bad = 0;
  for (let i = start; i < grid.length; i++) {
    const c = grid[i] ?? [];
    if (c.every((x) => String(x ?? "").trim() === "")) continue;
    const date = parseDateCell(c[map.date]);
    if (!date) { bad++; continue; }
    let money_in = map.in >= 0 ? Math.abs(parseNumberCell(c[map.in])) : 0;
    let money_out = map.out >= 0 ? Math.abs(parseNumberCell(c[map.out])) : 0;
    if (map.amt >= 0) {
      const a = parseNumberCell(c[map.amt]);
      if (a >= 0) money_in = a; else money_out = -a;
    }
    if (money_in === 0 && money_out === 0) { bad++; continue; }
    const balRaw = map.bal >= 0 ? String(c[map.bal] ?? "").trim() : "";
    rows.push({
      date, description: map.desc.map((j) => String(c[j] ?? "").trim()).filter(Boolean).join(" · ").slice(0, 300),
      money_in: round2(money_in), money_out: round2(money_out), balance: balRaw ? round2(parseNumberCell(balRaw)) : null,
    });
  }
  return { rows, bad, mapped };
}

/** คำตอบ AI (อ่าน PDF/รูปสเตทเมนต์) → บรรทัด · ค่าเพี้ยน/ไม่มีวันที่ = ทิ้ง */
export function normalizeAiStatementRows(raw: unknown): StatementRow[] {
  if (!Array.isArray(raw)) return [];
  const out: StatementRow[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const date = parseDateCell(o.date);
    if (!date) continue;
    const money_in = Math.abs(parseNumberCell(o.money_in));
    const money_out = Math.abs(parseNumberCell(o.money_out));
    if (money_in === 0 && money_out === 0) continue;
    const b = o.balance;
    out.push({
      date, description: String(o.description ?? "").trim().slice(0, 300),
      money_in: round2(money_in), money_out: round2(money_out),
      balance: b === null || b === undefined || String(b).trim() === "" ? null : round2(parseNumberCell(b)),
    });
  }
  return out;
}

export const STATEMENT_OCR_SYSTEM =
  "คุณอ่านสเตทเมนต์ธนาคารไทย (รายการเดินบัญชี) จากรูป ตอบเป็น JSON อย่างเดียว รูปแบบ " +
  '{"account_no":"<เลขบัญชีที่เห็นบนหัวกระดาษ ตัวเลขล้วน หรือว่าง>","rows":[{"date":"YYYY-MM-DD","description":"<รายการ/รายละเอียด>","money_in":<เงินเข้า/ฝาก ตัวเลข หรือ 0>,"money_out":<เงินออก/ถอน ตัวเลข หรือ 0>,"balance":<ยอดคงเหลือ ตัวเลข หรือ null>}],"note":"<สิ่งที่อ่านไม่ชัด ถ้ามี>"} ' +
  "อ่านทุกแถวตามลำดับในรูป ปี พ.ศ. ให้แปลงเป็น ค.ศ. (ลบ 543) ห้ามเดาตัวเลขที่มองไม่เห็น ห้ามรวมแถวยอดยกมา/ยอดรวม";

/** ตรวจแถวก่อนบันทึก (ให้คนเห็นจุดน่าสงสัย) */
export type RowFlag = "both_sides" | "balance_jump" | "future";
export const ROW_FLAG_LABEL: Record<RowFlag, string> = {
  both_sides: "มีทั้งเงินเข้าและเงินออกในบรรทัดเดียว", balance_jump: "ยอดคงเหลือไม่ต่อจากบรรทัดก่อน", future: "วันที่อยู่ในอนาคต",
};
export function checkStatementRows(rows: StatementRow[], today: string): RowFlag[][] {
  return rows.map((r, i) => {
    const f: RowFlag[] = [];
    if (r.money_in > 0 && r.money_out > 0) f.push("both_sides");
    if (r.date > today) f.push("future");
    const prev = rows[i - 1];
    if (prev && prev.balance != null && r.balance != null && Math.abs(round2(prev.balance + r.money_in - r.money_out) - r.balance) > 0.011) f.push("balance_jump");
    return f;
  });
}

/** รหัสกันบรรทัดซ้ำ (ต่อบัญชี) — บรรทัดหน้าตาเหมือนกันในไฟล์เดียวกัน (เช่น ค่าธรรมเนียม 2 ครั้งวันเดียว) นับลำดับ */
export function statementFingerprints(rows: StatementRow[]): string[] {
  const seen = new Map<string, number>();
  return rows.map((r) => {
    const base = `${r.date}|${r.money_in.toFixed(2)}|${r.money_out.toFixed(2)}|${r.balance == null ? "" : r.balance.toFixed(2)}|${r.description.replace(/\s+/g, " ").trim().toLowerCase()}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return `${base}|${n}`;
  });
}

/** เดาบัญชีจากเลขบัญชีที่เจอ (ชื่อไฟล์ / หัวกระดาษ) — ตรงท้าย 4 หลักขึ้นไปของบัญชีเดียว = บัญชีนั้น */
export function guessAccountByDigits(text: string, accounts: { id: string; account_no: string }[]): string | null {
  const digits = String(text ?? "").replace(/\D/g, "");
  if (digits.length < 4) return null;
  const hits = accounts.filter((a) => {
    const no = a.account_no.replace(/\D/g, "");
    return no.length >= 4 && (digits.includes(no) || no.includes(digits) || (digits.length >= 4 && digits.endsWith(no.slice(-4))));
  });
  return hits.length === 1 ? hits[0].id : null;
}

// ───────────────────────── จับคู่ ─────────────────────────

export type StatementLine = { id: string; date: string; description: string; money_in: number; money_out: number; balance: number | null; line_no: number };
export const lineAmount = (l: Pick<StatementLine, "money_in" | "money_out">): number => round2(l.money_in - l.money_out);

/** รายการเงินเข้า-ออกที่ระบบบันทึกไว้แล้ว (จ่ายแล้ว / รับแล้ว) — lib/reconcile-server.ts loadSystemRecords */
export type SystemRecord = {
  ref: string;               // pm:<id> · po:<id> · lp:<id> · card:<id> · pay:<id> · cr:<id> · manual:<id>:<period>
  source: "payconfirm" | "purchase_order" | "loan" | "card" | "payroll" | "receipt" | "manual";
  title: string;             // เลขเอกสาร/ชื่อ เช่น "PO-2026-00285"
  party: string;
  verb: string;              // "ตัดจ่ายแล้ว" / "บันทึกจ่าย" / "ตัดแล้ว"
  amount: number;            // มีเครื่องหมาย: เงินเข้า + · เงินออก −
  date: string;
  accountId: string | null;  // ผูกบัญชีบริษัทได้ (เช่น สลิปจาก PayConfirm ที่รู้บัญชีต้นทาง) · null = ไม่รู้บัญชี
  companyId: string | null;
  href: string | null;
  statementLineId?: string | null;   // สร้างจากการแก้ในหน้านี้ (ผูกบรรทัดตรง)
  undo?: boolean;            // ยกเลิกการตัดยอดจากหน้านี้ได้
  note?: string;
};

export type ReconDecision = {
  id: string; statement_line_id: string | null; system_ref: string | null; system_label: string;
  status: ReconStatus | null; override_amount: number | null; note: string; resolution: ReconResolution | null;
  other_account_id: string | null; match_id: string | null; resolved_by: string | null; resolved_at: string | null;
};

export type ReconRow = {
  key: string;                       // line:<id> หรือ sys:<ref>
  line: StatementLine | null;
  system: SystemRecord | null;
  autoStatus: ReconStatus;
  status: ReconStatus;
  systemAmount: number | null;       // ยอดตามระบบที่ใช้ (ทับด้วยยอดที่คนแก้)
  diff: number;                      // ยอดสเตทเมนต์ − ยอดตามระบบ (มีเครื่องหมาย)
  reason: string;                    // ระบบอธิบายผล เช่น "ยอดในสเตทเมนต์มากกว่าที่บันทึก ฿24"
  decision: ReconDecision | null;
};

const dayDiff = (a: string, b: string) => Math.round((Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10)) - Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10))) / 86400000);
export const DATE_WINDOW = 3;

/** ยอดใกล้พอจะเรียกว่า "ยอดไม่ตรง" (ไม่ใช่คนละรายการ) — ชื่อตรง ≤ 5% · ไม่รู้ชื่อแต่บัญชีตรงและวันใกล้ ≤ 1% */
function nearAmount(a: number, b: number, pct: number): boolean {
  const x = Math.abs(a), y = Math.abs(b);
  return Math.abs(x - y) <= Math.max(1, Math.max(x, y) * pct);
}

const fmt = (n: number) => Math.abs(n).toLocaleString("th-TH", { maximumFractionDigits: 2 });

function mismatchReason(line: StatementLine, sysAmt: number): string {
  const d = round2(Math.abs(lineAmount(line)) - Math.abs(sysAmt));
  if (d === 0) return "";
  return d > 0 ? `ยอดในสเตทเมนต์มากกว่าที่บันทึก ฿${fmt(d)}` : `ยอดในสเตทเมนต์น้อยกว่าที่บันทึก ฿${fmt(d)}`;
}

/**
 * จับคู่บรรทัดสเตทเมนต์ของบัญชีหนึ่ง กับรายการในระบบ ในช่วงวันที่เลือก
 *   1) ผูกตรง: รายการที่สร้างจากการแก้ในหน้านี้ (statementLineId) · คนจับคู่เอง (decision.system_ref)
 *   2) ยอดตรง + ทิศเดียวกัน + วัน ±3 → ตรงกัน (ชื่อตรง/บัญชีตรง/วันใกล้ ได้ก่อน)
 *   3) ยอดใกล้ + (ชื่อตรง หรือ บัญชีตรง) → ยอดไม่ตรง
 *   4) บรรทัดที่เหลือ → ระบบไม่มี · รายการในระบบที่ผูกบัญชีนี้ไว้แต่ไม่เจอในสเตทเมนต์ (ในช่วงวัน) → สเตทเมนต์ไม่มี
 *      (รายการที่ไม่รู้บัญชี ไม่ถูกกล่าวหาว่า "สเตทเมนต์ไม่มี" — อาจจ่ายจากบัญชีอื่น)
 *   5) ทับด้วยการตัดสินของคน (สถานะ · ยอดที่แก้ · หมายเหตุ · ปล่อยผ่าน · จ่ายจากบัญชีอื่น)
 */
export function reconcileRows(
  lines: StatementLine[], records: SystemRecord[], decisions: ReconDecision[],
  opt: { accountId: string; from: string; to: string },
): ReconRow[] {
  const byLine = new Map(decisions.filter((d) => d.statement_line_id).map((d) => [d.statement_line_id as string, d]));
  const bySys = new Map(decisions.filter((d) => !d.statement_line_id && d.system_ref).map((d) => [d.system_ref as string, d]));
  const recByRef = new Map(records.map((r) => [r.ref, r]));
  const used = new Set<string>();
  const pairs = new Map<string, { rec: SystemRecord; auto: ReconStatus; reason: string }>();

  const sortedLines = [...lines].sort((a, b) => (a.date === b.date ? a.line_no - b.line_no : a.date < b.date ? -1 : 1));

  // 1) ผูกตรง
  for (const l of sortedLines) {
    const d = byLine.get(l.id);
    const direct = records.find((r) => !used.has(r.ref) && r.statementLineId === l.id)
      ?? (d?.system_ref && recByRef.has(d.system_ref) && !used.has(d.system_ref) ? recByRef.get(d.system_ref)! : undefined);
    if (!direct) continue;
    used.add(direct.ref);
    const same = sameAmount(Math.abs(lineAmount(l)), Math.abs(direct.amount));
    pairs.set(l.id, { rec: direct, auto: same ? "matched" : "amount_mismatch", reason: same ? "" : mismatchReason(l, direct.amount) });
  }

  const sameSign = (l: StatementLine, r: SystemRecord) => Math.sign(lineAmount(l)) === Math.sign(r.amount);
  const nameOk = (l: StatementLine, r: SystemRecord) => namesMatch(l.description, r.party) || namesMatch(l.description, r.title);
  const pick = (l: StatementLine, ok: (r: SystemRecord) => boolean) => {
    const cands = records.filter((r) => !used.has(r.ref) && sameSign(l, r) && Math.abs(dayDiff(l.date, r.date)) <= DATE_WINDOW && ok(r));
    if (!cands.length) return null;
    const score = (r: SystemRecord) => (nameOk(l, r) ? 4 : 0) + (r.accountId === opt.accountId ? 2 : r.accountId ? -3 : 0) - Math.abs(dayDiff(l.date, r.date)) * 0.5;
    return cands.sort((a, b) => score(b) - score(a))[0];
  };

  // 2) ยอดตรง
  for (const l of sortedLines) {
    if (pairs.has(l.id)) continue;
    const r = pick(l, (x) => sameAmount(Math.abs(lineAmount(l)), Math.abs(x.amount)) && (x.accountId == null || x.accountId === opt.accountId));
    if (r) { used.add(r.ref); pairs.set(l.id, { rec: r, auto: "matched", reason: "" }); }
  }
  // 3) ยอดใกล้
  for (const l of sortedLines) {
    if (pairs.has(l.id)) continue;
    const r = pick(l, (x) => (x.accountId == null || x.accountId === opt.accountId) && (
      (nameOk(l, x) && nearAmount(lineAmount(l), x.amount, 0.05))
      || (x.accountId === opt.accountId && Math.abs(dayDiff(l.date, x.date)) <= 1 && nearAmount(lineAmount(l), x.amount, 0.01))));
    if (r) { used.add(r.ref); pairs.set(l.id, { rec: r, auto: "amount_mismatch", reason: mismatchReason(l, r.amount) }); }
  }

  const rows: ReconRow[] = [];
  for (const l of sortedLines) {
    const p = pairs.get(l.id) ?? null;
    const d = byLine.get(l.id) ?? null;
    const auto: ReconStatus = p ? p.auto : "missing_in_system";
    const sysAmt = d?.override_amount != null ? Math.sign(lineAmount(l) || -1) * Math.abs(d.override_amount) : p ? p.rec.amount : null;
    const status = d?.status ?? (d?.override_amount != null && p && sameAmount(Math.abs(d.override_amount), Math.abs(lineAmount(l))) ? "matched" : auto);
    rows.push({
      key: `line:${l.id}`, line: l, system: p?.rec ?? null, autoStatus: auto, status,
      systemAmount: sysAmt, diff: round2(lineAmount(l) - (sysAmt ?? 0)),
      reason: p ? (sysAmt != null && !sameAmount(Math.abs(sysAmt), Math.abs(lineAmount(l))) ? mismatchReason(l, sysAmt) : p.reason)
        : lineAmount(l) < 0 ? "มีเงินออกจริงแต่ยังไม่ได้บันทึกรายจ่าย" : "มีเงินเข้าจริงแต่ยังไม่ได้บันทึกรับชำระ",
      decision: d,
    });
  }
  // 4) รายการในระบบที่ผูกบัญชีนี้ แต่ไม่เจอในสเตทเมนต์
  for (const r of records) {
    if (used.has(r.ref) || r.accountId !== opt.accountId || r.date < opt.from || r.date > opt.to) continue;
    const d = bySys.get(r.ref) ?? null;
    if (d?.resolution === "other_account") continue;
    const sysAmt = d?.override_amount != null ? Math.sign(r.amount || -1) * Math.abs(d.override_amount) : r.amount;
    rows.push({
      key: `sys:${r.ref}`, line: null, system: r, autoStatus: "missing_in_statement", status: d?.status ?? "missing_in_statement",
      systemAmount: sysAmt, diff: round2(-sysAmt),
      reason: r.amount < 0 ? "ระบบบันทึกว่าจ่ายแล้ว แต่ไม่เจอเงินออกในสเตทเมนต์ — อาจตัดยอดผิด หรือจ่ายจากบัญชีอื่น" : "ระบบบันทึกว่ารับแล้ว แต่ไม่เจอเงินเข้าในสเตทเมนต์",
      decision: d,
    });
  }
  return rows.sort((a, b) => {
    const da = a.line?.date ?? a.system?.date ?? "", db = b.line?.date ?? b.system?.date ?? "";
    return da === db ? (a.line ? 0 : 1) - (b.line ? 0 : 1) : da < db ? -1 : 1;
  });
}

export const isSettled = (r: ReconRow): boolean => r.status === "matched" || r.decision?.resolution === "released";

export type ReconSummary = {
  statementEnd: number; systemEnd: number; diff: number; hasBalance: boolean;
  checked: number; total: number; counts: Record<ReconStatus, number>;
};

/**
 * สรุปบน — ยอดปลายสเตทเมนต์ (ยอดคงเหลือบรรทัดสุดท้าย) vs ยอดตามระบบ (ยอดยกมา + เงินเข้า-ออกที่ระบบบันทึก) + ส่วนต่าง
 *   ไม่มียอดคงเหลือในไฟล์ = เทียบยอดเงินเข้า-ออกสุทธิของช่วงนั้นแทน (hasBalance false)
 *   รายการที่ "ปล่อยผ่าน" ไม่นับเป็นส่วนต่าง
 */
export function reconcileSummary(rows: ReconRow[], lines: StatementLine[]): ReconSummary {
  const sorted = [...lines].sort((a, b) => (a.date === b.date ? a.line_no - b.line_no : a.date < b.date ? -1 : 1));
  const first = sorted[0], last = sorted[sorted.length - 1];
  const hasBalance = !!first && first.balance != null && last.balance != null;
  const opening = hasBalance ? round2((first.balance as number) - lineAmount(first)) : 0;
  let lineSum = 0, sysSum = 0;
  for (const r of rows) {
    const la = r.line ? lineAmount(r.line) : 0;
    const sa = r.systemAmount ?? 0;
    lineSum += la;
    sysSum += r.decision?.resolution === "released" ? la : sa;
  }
  const statementEnd = hasBalance ? round2(last.balance as number) : round2(lineSum);
  const systemEnd = round2(opening + sysSum);
  const counts = { matched: 0, amount_mismatch: 0, missing_in_system: 0, missing_in_statement: 0 } as Record<ReconStatus, number>;
  for (const r of rows) counts[r.status] += 1;
  return {
    statementEnd, systemEnd, diff: round2(statementEnd - (hasBalance ? systemEnd : round2(sysSum))), hasBalance,
    checked: rows.filter(isSettled).length, total: rows.length, counts,
  };
}

/** ปุ่มแก้ให้ตรงตามชนิด (ตรงตามดีไซน์ภาพ 13) */
export type ReconAction = "fix_amount" | "release" | "new_expense" | "fee" | "match_existing" | "undo_cut" | "other_account";
export function rowActions(r: ReconRow): ReconAction[] {
  if (r.decision?.resolution === "released" || r.status === "matched") return [];
  if (r.status === "amount_mismatch") return r.system ? ["fix_amount", "release"] : ["release"];
  if (r.status === "missing_in_system") {
    if (!r.line) return ["release"];
    const out = lineAmount(r.line) < 0;
    if (!out) return ["match_existing", "release"];
    return looksLikeFee(r.line.description) ? ["fee", "release"] : ["new_expense", "match_existing"];
  }
  if (r.status === "missing_in_statement") return r.system?.undo ? ["undo_cut", "other_account"] : ["other_account", "release"];
  return [];
}

export const looksLikeFee = (desc: string): boolean => /ค่าธรรมเนียม|fee|charge|ค่าบริการ/i.test(desc);
