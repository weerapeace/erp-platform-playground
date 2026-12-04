"use client";

/**
 * SellerBillPanel (ของกลาง) — "บิลจากร้าน (ภาษาจีน)" ในใบสำคัญรับ
 *   อัปโหลดรูป/PDF บิลร้าน → AI อ่านชื่อจีน + แปลไทย + จำนวน + ราคา ¥ → จับคู่กับบรรทัดใบสั่งซื้อ "ของร้านนี้เท่านั้น"
 *   → คนเช็กทีละแถว (ใช่ / เปลี่ยน / เลือกจับคู่เอง / ข้าม) → ใส่ลงใบสำคัญ (ผูก PO + ราคาจากบิล) + จำคู่ไว้ครั้งหน้า
 * ใช้: <SellerBillPanel voucherId readonly onApplied bare? />  (bare = ไม่มีกรอบ/หัวพับในตัว ใช้ในกล่องพับของหน้า) · API /api/purchasing/vouchers/<id>/seller-bills
 * กติกาจับคู่: lib/seller-bill-match.ts · เอกสาร docs/seller-bill-match.md
 */
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { FileInput } from "@/components/file-input";
import { useDragReorder, DragHandle, moveItem } from "@/components/sortable-list";
import { billLineNo } from "@/lib/bill-line-order";
import { HoverPreview } from "@/components/hover-image";
import { useFileRefUrls } from "@/components/file-ref";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { formatDate } from "@/lib/date";
import { isPdfRef } from "@/lib/file-ref";
import { SkuPicker, type SkuPickerValue } from "@/components/pickers";
import { nameMismatch, applyGroupToLine, checkBillMath, undecidedCount, shortfallOf, missingGroups, pendingReceiveOf, reducePlan, outsidePoLines, otherShopHint, roundsOf, autoSplitRounds, ensureRowIds, allocOf, editAlloc, addAllocRound, rebalanceAlloc, mergeSplitRows, expandAllocRows, normalizeBillLine, billLineDiscount, billRowCalc, billRowMismatch, type PoGroup, type SellerBillLine } from "@/lib/seller-bill-match";
import { SaveBar } from "@/components/save-bar";
import { useUserPref } from "@/lib/use-user-pref";
import { BillSummaryBox } from "./bill-summary";
import { RowMenu, type RowMenuItem } from "./row-menu";
import { useColWidths, ColGrip } from "@/components/col-resize";
import { emptySummary, billTotals, mergeBillTotals, billQtyText, type BillSummary, type BillTotalCheck } from "@/lib/seller-bill-summary";

/** ลากย้ายแถว: หลายบิลในแผงเดียวใช้ตัวลากตัวเดียว → ดัชนี = ลำดับบิล × ROW_SPAN + ลำดับแถว (ลากข้ามบิลไม่ได้) */
const ROW_SPAN = 10000;
/** ★ 2026-11-15 คอลัมน์คงที่ของแถวบิล (# · สินค้า · จำนวน · ราคา · ส่วนลด · ยอด · ปุ่ม) — ตัวเลขเรียงตรงกันทุกแถว */
const ROW_GRID = "md:grid md:grid-cols-[3.5rem_minmax(0,1fr)_4.75rem_5.25rem_6.5rem_5.5rem_9rem] md:gap-x-2";
/** ★ 2026-11-15 รอบ 4 (เจ้าของ: "ตารางล่างเอามารวมกับอันบน · compact") — หน้าใบส่งยอดบาทมา (lineMoney) = เพิ่ม ฿/ชิ้น + ยอด ฿ ต่อท้ายแถว */
const ROW_GRID_THB = "md:grid md:grid-cols-[2.75rem_minmax(0,1fr)_3.75rem_4.5rem_4.75rem_4.75rem_4.5rem_5.25rem_7.5rem] md:gap-x-2";
/** ★ 2026-11-16 มือถือ: แถวเป็นการ์ด (บรรทัด 1 = # + สินค้า + ปุ่ม · บรรทัด 2 = ตัวเลข) ไม่ต้องเลื่อนซ้ายขวา — จอ md ขึ้นไปเป็นตารางเหมือนเดิม */
const ROW_MOBILE = "flex flex-wrap items-center gap-x-2 gap-y-1";
/** ขึ้นบรรทัดใหม่ในการ์ดมือถือ (จอ PC ซ่อน = ไม่กินช่องตาราง) */
const MBreak = () => <span aria-hidden className="basis-full h-0 md:hidden max-md:order-1" />;
/** ป้ายเทียบยอดบิลในแถวรวม (ข้อ 1) */
function BillCheckBadge({ c, skipped = 0 }: { c: BillTotalCheck; skipped?: number }) {
  if (!c) return null;
  const f = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });
  const what = c.kind === "summary" ? "สรุปยอดบิล" : "ยอดบิล";
  return c.ok
    ? <span className="ml-1.5 text-[11px] font-normal text-emerald-700 whitespace-nowrap" title={`${what} ¥${c.expected.toLocaleString("en-US", { maximumFractionDigits: 2 })}`}>✓ ตรง{what}</span>
    : <span className="ml-1.5 text-[11px] font-normal text-amber-700 whitespace-nowrap" title="รวมแบบที่ใบคิด (จำนวน × ราคา − ส่วนลด)">⚠ {c.kind === "summary" ? "สรุปบิล" : "บิลเขียน"} ¥{f(c.expected)}{c.kind === "printed" && skipped > 0 ? ` · ทุกบรรทัดรวมที่ข้าม ¥${f(c.actual)}` : ""} ต่าง ¥{f(Math.abs(c.diff))}</span>;
}
/** ยอดบาทของรายการในใบ 1 บรรทัด (หน้าใบคิดด้วยสูตรกลาง computeVoucher) */
export type BillLineMoney = { unit_thb: number | null; total_thb: number | null };
/** รายการในใบ → มาจากบิลไหน (หน้าใบใช้ทำมุม "รวมเป็นตาราง" + กล่อง "ไม่มีบิล") */
export type BillLinkMap = Record<string, { bill_id: string; bill_no: string | null }>;

/** งานแก้ใบสั่งซื้อจากหน้านี้ (ผ่าน API กลาง po-edit / cancel-line) — ย้าย PO ทำ "ก่อน" ใส่ลงใบ · ลด/ปิดยอด ทำ "หลัง" */
type PoPlan = {
  billId: string;
  moves: { po_id: string; po_no: string; from_name: string | null }[];
  edits: { po_id: string; po_no: string; line_qty: { id: string; qty: number }[] }[];
  close: string[];
  reduceLabels: string[];
  closeLabels: string[];
  reason: string;
  /** ★ 2026-11-15 ย้าย PO ก่อนลงใบแถวเหล่านี้ (ยืนยันทีละแถว) */
  rids?: string[]; lines?: SellerBillLine[];
};
type PickTab = "this" | "other" | "sku";

type Bill = {
  id: string; r2_key: string; gr_id: string | null; bill_no: string | null; bill_date: string | null; seller_text: string | null;
  total_amount: number | null; currency: string | null; lines: SellerBillLine[]; status: string; applied_at: string | null; created_at: string;
  raw?: { files?: string[] } | null;   // บิลหลายหน้า (โยนรูปจากป๊อปออกใบสำคัญ) — r2_key = หน้าแรก
  summary?: BillSummary | null;        // ★ 2026-11-15 สรุปยอดบิล (付款详情) — lib/seller-bill-summary
};
type Candidate = { gr_id: string; gr_no: string; kind: "receipt" | "bill"; r2_key: string };

const n2 = (v: number | null | undefined, d = 2) => (v == null || !Number.isFinite(Number(v)) ? "—" : Number(v).toLocaleString("en-US", { maximumFractionDigits: d }));
const inp = "h-7 px-1.5 text-xs border border-slate-200 rounded-md bg-white text-right tabular-nums disabled:bg-transparent disabled:border-transparent disabled:text-slate-700";
const chip = "inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded border whitespace-nowrap";
const CHIP_OK = `${chip} bg-emerald-50 text-emerald-700 border-emerald-200`;
const CHIP_WARN = `${chip} bg-amber-50 text-amber-700 border-amber-200`;
/** เหตุผลจับคู่ที่โชว์เป็นป้าย (บิลไม่มีรหัส) — lib/seller-bill-match scoreCandidate / matchBillLines */
const WHY_CHIPS = new Set(["รูปตรง (AI)", "ราคาไม่ซ้ำตัวอื่น", "ราคาตรงตัวเดียวที่เหลือ", "เหลือตัวเดียวในใบสั่งซื้อ"]);
const CHIP_NEU = `${chip} bg-slate-50 text-slate-600 border-slate-200`;

function LevelBadge({ l }: { l: SellerBillLine }) {
  if (l.level === "fee") return <span className={CHIP_NEU}>ไม่ใช่สินค้า</span>;
  if (!l.match_key && l.sku_pick) return <span className={CHIP_WARN}>เลือกเอง · นอกใบสั่งซื้อ</span>;
  if (!l.match_key) return <span className={`${chip} bg-red-50 text-red-700 border-red-200`}>ไม่เจอใน PO ร้านนี้</span>;
  if (l.move_po) return <span className={`${chip} bg-blue-50 text-blue-700 border-blue-200`}>เลือกเอง · PO ร้านอื่น</span>;
  if (l.manual) return <span className={`${chip} bg-blue-50 text-blue-700 border-blue-200`}>เลือกเอง</span>;
  const pct = Math.round((l.score || 0) * 100);
  return l.level === "ok" ? <span className={CHIP_OK}>มั่นใจ {pct}%</span> : <span className={CHIP_WARN}>ให้เช็ก {pct}%</span>;
}

/**
 * ★ 2026-11-15 ให้หน้าใบคุมแผงนี้ได้ — แถบบันทึกร่างของหน้า (flush) · เช็กลิสต์ (undecided) · กด "ยืนยัน + ออกเลข" แล้วทำงานแก้ใบสั่งซื้อที่เลือกไว้ (runPoPlans)
 */
export type SellerBillPanelApi = {
  flush: () => Promise<void>;
  pending: () => boolean;
  undecided: () => number;
  poPlanLabels: () => string[];
  runPoPlans: () => Promise<{ ok: string[]; fail: string[] }>;
};

export function SellerBillPanel({ voucherId, readonly, onApplied, bare = false, controlRef, hideSaveBar = false, onStatus, lineMoney, onLinks }: {
  voucherId: string; readonly: boolean; onApplied: () => void | Promise<void>;
  /** bare = ไม่มีกรอบการ์ด + หัวพับในตัว (หน้าที่ห่อด้วยกล่องพับของตัวเองอยู่แล้ว) — แสดงเนื้อเลย */
  bare?: boolean;
  /** ★ 2026-11-15 หน้าใบคุมแผง (บันทึกร่างรวม · งานแก้ PO ตอนยืนยันใบ) */
  controlRef?: MutableRefObject<SellerBillPanelApi | null>;
  /** หน้าใบมีแถบบันทึกร่างของตัวเองแล้ว → ซ่อนแถบบันทึกของแผงนี้ */
  hideSaveBar?: boolean;
  /** แจ้งหน้าใบ: ยังมีที่ไม่บันทึกไหม · บิลยังเหลือแถวที่ไม่ได้เช็กกี่แถว */
  onStatus?: (s: { pending: boolean; undecided: number; bills: number }) => void;
  /** ★ 2026-11-15 ยอดบาทของรายการในใบ (id บรรทัด → ฿/ชิ้น · ยอด ฿) — ส่งมา = แถวบิลโชว์ 2 คอลัมน์บาท (ไม่ต้องดูตารางล่าง) */
  lineMoney?: Record<string, BillLineMoney>;
  /** ★ 2026-11-15 แจ้งหน้าใบว่ารายการในใบบรรทัดไหนมาจากบิลไหน */
  onLinks?: (m: BillLinkMap) => void;
}) {
  const toast = useToast();
  const [bills, setBills] = useState<Bill[]>([]);
  const [groups, setGroups] = useState<PoGroup[]>([]);
  const [cands, setCands] = useState<Candidate[]>([]);
  const [hasPartner, setHasPartner] = useState(true);
  const [draft, setDraft] = useState<Record<string, SellerBillLine[]>>({});
  const [busy, setBusy] = useState<string | null>(null);   // "parse" | bill id
  const [remember, setRemember] = useState(true);
  const [fillCn, setFillCn] = useState(true);
  const [open, setOpen] = useState(true);
  const [pickFor, setPickFor] = useState<{ billId: string; idx: number } | null>(null);
  const [pickQ, setPickQ] = useState("");
  const [delBill, setDelBill] = useState<Bill | null>(null);
  const [msg, setMsg] = useState<Record<string, string>>({});
  // "ไม่อยู่ในบิล": ต่อบิล → กลุ่ม PO → รอรอบหน้า (ค่าเริ่ม) / ปิดยอด · ขอบเขต PO เดียวกับบิล / ทั้งร้าน
  const [missAct, setMissAct] = useState<Record<string, Record<string, "wait" | "close">>>({});
  const [missScope, setMissScope] = useState<Record<string, "bill" | "shop">>({});
  // ★ 2026-11-16 เจ้าของ: "อยากให้ติ๊กเลือกได้ด้วย เพราะบางทีในบิลยังไม่ส่ง" → แบบ B: ติ๊กหลายรายการ แล้วกด รอรอบหน้า / ปิดยอด ทีเดียว
  const [missSel, setMissSel] = useState<Record<string, string[]>>({});
  // ★ 2026-11-16 เจ้าของ: "ตาลาย มองแถวไม่ออก" → แบบ A สลับสีพื้น + เส้นแบ่งชัด · ตัวกรอง (ข้อ 2 จำต่อคน) · ยืนยันทั้งชุดถามก่อน (ข้อ 5) · คีย์บอร์ด (ข้อ 6)
  const [rowFilter, setRowFilter] = useUserPref<"all" | "todo" | "done">("pv.billRowFilter", "all", (r) => (r === "all" || r === "todo" || r === "done" ? r : null));
  const [focusRow, setFocusRow] = useState<string | null>(null);   // "billId|rid" แถวที่มีกรอบฟ้า (ว่าง = แถวแรกที่ยังไม่ยืนยัน)
  const [highAsk, setHighAsk] = useState<{ billId: string; n: number } | null>(null);
  // ★ 2026-11-23 ข้อ 1: ชื่อในบิลกับสินค้าที่จับคู่ไม่เข้ากัน (เคสจริง: เข็มกลัดลายแมว ↔ เทปใส) → ถามก่อนยืนยัน
  const [nameAsk, setNameAsk] = useState<{ billId: string; idx: number; bill: string; prod: string } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollToFocus = useRef(false);
  const [poPlan, setPoPlan] = useState<PoPlan | null>(null);
  // ป๊อปเลือกจับคู่เอง 3 แท็บ: PO ร้านนี้ / PO ร้านอื่น / สินค้าทั้งหมด
  const [pickTab, setPickTab] = useState<PickTab>("this");
  const [pickAsk, setPickAsk] = useState<PoGroup | null>(null);       // PO ร้านอื่นที่กดเลือก → ถาม ย้าย PO / ใช้แค่รหัส
  const [pickSku, setPickSku] = useState<SkuPickerValue | null>(null);
  const [backfill, setBackfill] = useState(true);                       // เปิด PO ย้อนหลังให้รายการนอกใบสั่งซื้อ
  const [voucher, setVoucher] = useState<{ seller_name: string | null; seller_partner_id: string | null; currency: string } | null>(null);
  const [otherGroups, setOtherGroups] = useState<PoGroup[] | null>(null);
  const [pctRows, setPctRows] = useState<Set<string>>(new Set());   // ★ 2026-11-14 แถวที่ใส่ส่วนลดเป็น % (ยังไม่มีค่าก็จำโหมดไว้)
  const fileUrls = useFileRefUrls([...cands.map((c) => c.r2_key), ...bills.flatMap((b) => [b.r2_key, ...(b.raw?.files ?? [])])]);
  const gByKey = useMemo(() => new Map(groups.map((g) => [g.key, g])), [groups]);
  const otherByKey = useMemo(() => new Map((otherGroups ?? []).map((g) => [g.key, g])), [otherGroups]);
  const gAny = (key: string | null | undefined) => (key ? gByKey.get(key) ?? otherByKey.get(key) : undefined);
  // ★ 2026-11-14 ป้าย PO ในแถว (แถวเดียวลงหลาย PO — ของที่สั่ง 2 รอบแต่ส่งพร้อมกัน): แก้จำนวน / เพิ่ม PO / เอา PO ออก
  //   ของกลาง editAlloc / addAllocRound — จำนวนรวมทุก PO = จำนวนในบิลเสมอ · แก้เองแล้ว = manual (แบ่งอัตโนมัติไม่ทับ)
  const allocSet = (billId: string, idx: number, key: string, qty: number) => setLines(billId, (ls) => ls.map((l, i) => (i === idx ? editAlloc(l, key, "set", qty) : l)));
  const allocRemove = (billId: string, idx: number, key: string) => setLines(billId, (ls) => ls.map((l, i) => (i === idx ? editAlloc(l, key, "remove") : l)));
  const allocAdd = (billId: string, idx: number, key: string) => setLines(billId, (ls) => ls.map((l, i) => (i === idx ? addAllocRound(l, key, groups) : l)));
  /** ★ 2026-11-14 ลบแถว (AI อ่านผิด/ซ้ำ) — ลบทันที กด "เลิกทำ" ได้ 5 วิ · แถวที่ใส่ลงใบแล้วลบไม่ได้ (รายการในใบจะค้าง) */
  const removeRow = (billId: string, idx: number) => {
    const row = (draft[billId] ?? [])[idx]; if (!row) return;
    setLines(billId, (ls) => ls.filter((_, i) => i !== idx));
    toast.action(`ลบแถว ${row.no ? `#${row.no}` : "ที่เพิ่มเอง"} (${row.name_cn || row.name_th || "—"}) แล้ว`, "เลิกทำ",
      () => setLines(billId, (ls) => { const nx = [...ls]; nx.splice(Math.min(idx, nx.length), 0, row); return nx; }), { ms: 5000, variant: "info" });
  };
  /** ★ 2026-11-14 ลากย้ายแถว (เจ้าของขอ "อยากให้เราย้ายเองได้") — บันทึกอัตโนมัติ */
  const drag = useDragReorder((from, to) => {
    const bi = Math.floor(from / ROW_SPAN);
    if (Math.floor(to / ROW_SPAN) !== bi) return;   // ลากข้ามบิลไม่ได้
    const b = bills[bi]; if (!b) return;
    setLines(b.id, (ls) => moveItem(ls, from % ROW_SPAN, to % ROW_SPAN));
  }, { group: `seller-bill-${voucherId}` });
  // ★ 2026-11-14 บันทึกร่างอัตโนมัติ (เจ้าของ: "refresh ต้องบันทึก draft ไว้ กันหาย") — แก้แล้วรอ 2 วิ ค่อยส่ง · แถบสถานะ = ของกลาง SaveBar (mode auto)
  const draftRef = useRef(draft); draftRef.current = draft;
  // ★ 2026-11-15 สรุปยอดบิล (付款详情) ต่อบิล — แก้แล้วบันทึกอัตโนมัติพร้อมแถว
  const [sums, setSums] = useState<Record<string, BillSummary>>({});
  const sumsRef = useRef(sums); sumsRef.current = sums;
  const [rereading, setRereading] = useState<string | null>(null);
  const onAppliedRef = useRef(onApplied); onAppliedRef.current = onApplied;
  const dirtyBills = useRef(new Set<string>());
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [auto, setAuto] = useState<{ pending: boolean; saving: boolean; at: Date | null; err: string | null }>({ pending: false, saving: false, at: null, err: null });
  /**
   * ★ 2026-11-15 คิวบันทึก: บันทึกร่าง + ลงใบ วิ่งทีละคำขอ (เจอจริง: กดยืนยัน 2 แถวห่างกัน 0.5 วิ = 2 คำขอพร้อมกัน
   *   → คำขอหลังบันทึกทับ id รายการในใบของแถวแรก → ยืนยันแถวนั้นซ้ำได้รายการซ้ำในใบ) · เซิร์ฟเวอร์กันซ้ำอีกชั้น (อ่านล่าสุดก่อนเขียน)
   */
  const saveChain = useRef<Promise<unknown>>(Promise.resolve());
  const enqueue = useCallback(<T,>(fn: () => Promise<T>): Promise<T> => {
    const p = saveChain.current.then(fn, fn);
    saveChain.current = p.catch(() => undefined);
    return p;
  }, []);
  const flushSave = useCallback(() => enqueue(async () => {
    if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null; }
    const ids = [...dirtyBills.current]; if (!ids.length) return;
    dirtyBills.current.clear();
    setAuto((s) => ({ ...s, saving: true, pending: false }));
    try {
      let synced = false;
      for (const id of ids) {
        const res = await apiFetch(`/api/purchasing/vouchers/${voucherId}/seller-bills`, { method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ bill_id: id, lines: draftRef.current[id] ?? [], autosave: true, ...(sumsRef.current[id] ? { summary: sumsRef.current[id] } : {}) }) });
        const j = await res.json().catch(() => ({}));
        if (!res.ok || j.error) throw new Error(j.error ?? `HTTP ${res.status}`);
        if (j.synced) synced = true;
      }
      if (synced) void onAppliedRef.current();   // บิลที่ใส่ลงใบแล้ว + แก้สรุปยอด → หัวใบเปลี่ยน (ค่าส่งในจีน/ค่าธรรมเนียม/เรท) → โหลดใบใหม่
      setAuto({ pending: dirtyBills.current.size > 0, saving: false, at: new Date(), err: null });
    } catch (e) {
      ids.forEach((id) => dirtyBills.current.add(id));
      setAuto((s) => ({ ...s, saving: false, pending: true, err: String((e as Error).message ?? e) }));
    }
  }), [voucherId, enqueue]);
  const markDirty = (billId: string) => {
    if (readonly) return;
    dirtyBills.current.add(billId);
    setAuto((s) => ({ ...s, pending: true }));
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void flushSave(), 2000);
  };
  useEffect(() => () => { if (dirtyBills.current.size) void flushSave(); }, [flushSave]);   // ออกจากหน้า (ในเว็บ) = ส่งที่ค้างก่อน
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const [reading, setReading] = useState<{ done: number; total: number } | null>(null);
  /** ★ 2026-11-14 ลาก/วาง/เลือกไฟล์เสร็จ = ให้ AI อ่านต่อทันที (ไม่ต้องกดปุ่ม) · หลายไฟล์ = บิลละไฟล์ อ่านทีละใบตามคิว */
  const readUploaded = (ref: string | null) => {
    if (!ref) return;
    setReading((r) => ({ done: r?.done ?? 0, total: (r?.total ?? 0) + 1 }));
    queueRef.current = queueRef.current.then(() => parse(ref)).then(() =>
      setReading((r) => (!r || r.done + 1 >= r.total ? null : { ...r, done: r.done + 1 })));
  };
  const load = useCallback(async () => {
    try {
      const j = await apiFetch(`/api/purchasing/vouchers/${voucherId}/seller-bills`).then((r) => r.json());
      const rows = (j.data ?? []) as Bill[];
      setBills(rows); setGroups((j.groups ?? []) as PoGroup[]); setCands((j.candidates ?? []) as Candidate[]); setHasPartner(j.has_partner !== false);
      if (j.voucher) setVoucher(j.voucher);
      // บิลที่เคยแตกแถวลงหลาย PO (รอบก่อน) → รวมกลับเป็นแถวเดียว (mergeSplitRows) แล้วบันทึกให้เอง
      const merged: string[] = [];
      const add: Record<string, SellerBillLine[]> = {};
      for (const b of rows) if (!draftRef.current[b.id]) {
        const m = mergeSplitRows(b.lines ?? []);
        add[b.id] = m;
        if (m.length !== (b.lines ?? []).length) merged.push(b.id);
      }
      setDraft((p) => { const nx = { ...p }; for (const [k, v] of Object.entries(add)) if (!nx[k]) nx[k] = v; return nx; });
      setSums((p) => { const nx = { ...p }; for (const b of rows) if (!nx[b.id]) nx[b.id] = b.summary ?? emptySummary(); return nx; });
      draftRef.current = { ...draftRef.current, ...add };   // ให้บันทึกอัตโนมัติเห็นแถวที่รวมแล้วทันที
      if (merged.length && !readonly) { merged.forEach((id) => dirtyBills.current.add(id)); if (saveTimer.current) clearTimeout(saveTimer.current); saveTimer.current = setTimeout(() => void flushSave(), 2000); }
    } catch { /* แผงเสริม — เงียบ */ }
  }, [voucherId, readonly, flushSave]);
  useEffect(() => { void load(); }, [load]);
  // PO ร้านอื่น: โหลดเมื่อมีแถวที่ไม่เจอ (ไว้ใบ้) หรือเมื่อเปิดแท็บ ②
  const loadOther = useCallback(async () => {
    try {
      const j = await apiFetch(`/api/purchasing/vouchers/${voucherId}/seller-bills?other=1`).then((r) => r.json());
      setOtherGroups((j.other_groups ?? []) as PoGroup[]);
    } catch { setOtherGroups([]); }
  }, [voucherId]);
  const hasUnmatched = Object.values(draft).some((ls) => ls.some((l) => !l.is_fee && !l.match_key && !l.sku_pick && !l.decision));
  useEffect(() => { if (otherGroups == null && (hasUnmatched || (pickFor && pickTab === "other"))) void loadOther(); }, [hasUnmatched, pickFor, pickTab, otherGroups, loadOther]);

  /** แก้แถวของบิล (ทุกการแก้จากผู้ใช้ผ่านตัวนี้) → บันทึกอัตโนมัติใน 2 วิ */
  const setLines = (billId: string, fn: (ls: SellerBillLine[]) => SellerBillLine[]) => { setDraft((p) => ({ ...p, [billId]: fn(p[billId] ?? []) })); setMsg((m) => ({ ...m, [billId]: "" })); markDirty(billId); };
  const setLine = (billId: string, idx: number, patch: Partial<SellerBillLine>) => setLines(billId, (ls) => ls.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  // ★ 2026-11-15 สรุปยอดบิล: แก้ช่อง → บันทึกอัตโนมัติ · ติ๊ก "ราคาในแถวหักแล้ว" = ล้างส่วนลดแถว (กันหักซ้ำ)
  const setSum = (billId: string, patch: Partial<BillSummary>) => {
    setSums((p) => ({ ...p, [billId]: { ...(p[billId] ?? emptySummary()), ...patch } }));
    if (patch.discount_in_price === true) setLines(billId, (ls) => ls.map((l) => (!l.is_fee && (l.discount != null || l.discount_pct != null) ? { ...l, discount: null, discount_pct: null } : l)));
    else markDirty(billId);
  };
  // ★ 2026-11-15 เจ้าของ: "เอาใส่ลงใบอีกครั้งออก — พอยืนยันแล้ว ให้ลงในใบเลย และเปลี่ยนเป็น readonly"
  //   กด ✓ ยืนยัน / ข้าม / เป็นค่าใช้จ่าย = ลงใบแถวนั้นทันที (API apply_rids · แถวอื่นไม่แตะ) → แถวพับเป็นบรรทัดเดียว · กด "แก้" = เปิดกลับมาแก้
  //   งานแก้ใบสั่งซื้อ (ลด PO / ปิดยอด) ไม่ทำตอนนี้ → ทำตอนกด "ยืนยัน + ออกเลข" ที่หน้าใบ (controlRef.runPoPlans) · ย้าย PO ร้านอื่น = ถามก่อนลงแถวนั้น
  const [applying, setApplying] = useState<Set<string>>(new Set());
  const applyRows = (billId: string, rids: string[], nextLines: SellerBillLine[], opts?: { backfill?: boolean }) => {
    if (!rids.length) return Promise.resolve();
    setApplying((s) => { const nx = new Set(s); rids.forEach((r) => nx.add(r)); return nx; });
    return enqueue(async () => {
    dirtyBills.current.delete(billId);   // ส่งแถวทั้งบิลไปพร้อมกันแล้ว
    // ถึงคิวแล้วส่งแถว "ล่าสุด" (คำขอก่อนหน้าอาจเพิ่งลงใบแถวอื่น) · แถวที่จะลงใบ = ตามที่กดไว้
    const want = new Map(nextLines.filter((l) => l.rid).map((l) => [l.rid as string, l]));
    const send = (draftRef.current[billId] ?? nextLines).map((l) => (l.rid && rids.includes(l.rid) ? want.get(l.rid) ?? l : l));
    try {
      const res = await apiFetch(`/api/purchasing/vouchers/${voucherId}/seller-bills`, { method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bill_id: billId, lines: send, apply_rids: rids, remember, fill_cn: fillCn, backfill_po: !!opts?.backfill, ...(sumsRef.current[billId] ? { summary: sumsRef.current[billId] } : {}) }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) throw new Error(j.error ?? `HTTP ${res.status}`);
      const b = j.data as Bill;
      // รับผลเฉพาะแถวที่ลงใบ + id รายการในใบของทุกแถว — แถวอื่นคงที่ผู้ใช้กำลังทำ (เช่น แถวที่กดยืนยันรอคิวอยู่)
      const srv = new Map(b.lines.filter((l) => l.rid).map((l) => [l.rid as string, l]));
      const latest = draftRef.current[billId] ?? [];
      const merged = latest.length && latest.every((l) => !l.rid || srv.has(l.rid))
        ? latest.map((l) => { const s = l.rid ? srv.get(l.rid) : undefined; return !s ? l : rids.includes(l.rid as string) ? s : { ...l, voucher_line_ids: s.voucher_line_ids }; })
        : b.lines;
      setDraft((p) => ({ ...p, [billId]: merged }));
      draftRef.current = { ...draftRef.current, [billId]: merged };
      setBills((bs) => bs.map((x) => (x.id === billId ? { ...x, ...b } : x)));
      setAuto((st) => ({ ...st, at: new Date(), err: null, pending: dirtyBills.current.size > 0 }));
      if (j.applied?.backfilled) toast.success(`เปิด ${j.applied.backfilled.po_no} ย้อนหลังให้รายการนอกใบสั่งซื้อแล้ว`);
      await onAppliedRef.current();
      return true;
    } catch (e) {
      toast.error("ลงใบไม่สำเร็จ: " + String((e as Error).message ?? e));
      return false;
    } finally {
      setApplying((s) => { const nx = new Set(s); rids.forEach((r) => nx.delete(r)); return nx; });
    }
    });
  };
  /** ตัดสินแถว (ยืนยัน / ข้าม / ค่าใช้จ่าย) → ลงใบทันที · แถวที่เลือก PO ร้านอื่น = ถามย้าย PO ก่อน */
  const decide = (billId: string, idx: number, decision: "confirmed" | "skip" | "expense") => {
    const cur = draftRef.current[billId] ?? [];
    const row = cur[idx]; if (!row) return;
    const next = ensureRowIds(cur.map((l, k) => (k === idx ? { ...l, decision } : l)));
    const rid = next[idx].rid as string;
    setDraft((p) => ({ ...p, [billId]: next })); draftRef.current = { ...draftRef.current, [billId]: next };
    advanceFocusRef.current(billId, row.rid ?? `i${idx}`);
    if (decision === "confirmed" && row.move_po && !gByKey.has(row.match_key ?? "")) {
      setPoPlan({ billId, moves: [row.move_po], edits: [], close: [], reduceLabels: [], closeLabels: [], reason: "", rids: [rid], lines: next });
      return;
    }
    void applyRows(billId, [rid], next);
  };
  /** เปิดแถวที่ลงใบแล้วกลับมาแก้ (รายการในใบยังอยู่ — ยืนยันใหม่แล้วอัปเดตตาม) */
  const reopenRow = (billId: string, idx: number) => setLine(billId, idx, { decision: null });
  /** ยืนยันทุกแถวที่มั่นใจสูง → ลงใบพร้อมกันครั้งเดียว (ข้ามแถวที่ต้องย้าย PO ร้านอื่น) */
  /** ชื่อสินค้าที่แถวจับคู่อยู่ (PO ร้านนี้ / สินค้านอกใบสั่งซื้อ) + ชื่อไทยในบิล — ไว้เช็ก "ชื่อไม่เข้ากัน" */
  const rowProdName = (l: SellerBillLine) => (l.match_key ? gAny(l.match_key)?.item_name : null) ?? l.sku_pick?.name ?? null;
  const rowThText = (l: SellerBillLine) => [l.name_th, l.spec_th].filter(Boolean).join(" ");
  const rowNameOff = (l: SellerBillLine) => { const p = rowProdName(l); return !!p && nameMismatch(rowThText(l), p); };
  const confirmRow = (billId: string, idx: number) => {
    const row = (draftRef.current[billId] ?? [])[idx];
    if (row && rowNameOff(row)) { setNameAsk({ billId, idx, bill: rowThText(row), prod: rowProdName(row) ?? "" }); return; }
    decide(billId, idx, "confirmed");
  };
  const confirmHigh = (billId: string) => {
    const cur = ensureRowIds(draftRef.current[billId] ?? []);
    const rids: string[] = [];
    let offName = 0;
    const next = cur.map((l) => { if (l.level === "ok" && l.match_key && !l.decision && !l.move_po) { if (rowNameOff(l)) { offName++; return l; } rids.push(l.rid as string); return { ...l, decision: "confirmed" as const }; } return l; });
    if (offName) toast.warning(`ข้าม ${offName} แถวที่ชื่อในบิลกับสินค้าไม่เข้ากัน — เช็กแล้วกดยืนยันทีละแถว`);
    if (!rids.length) { toast.error("ไม่มีแถวที่มั่นใจสูงและยังไม่ได้ยืนยัน"); return; }
    setDraft((p) => ({ ...p, [billId]: next })); draftRef.current = { ...draftRef.current, [billId]: next };
    void applyRows(billId, rids, next).then((ok) => { if (ok) toast.success(`ลงใบแล้ว ${rids.length} แถว (แถวที่ระบบมั่นใจ)`); });
  };
  /** แถวนอกใบสั่งซื้อที่ลงใบแล้ว → เปิดใบสั่งซื้อย้อนหลังให้ครั้งเดียว (รวมทุกแถว) */
  const backfillOutside = (billId: string) => {
    const cur = draftRef.current[billId] ?? [];
    const rids = cur.filter((l) => l.decision === "confirmed" && !l.is_fee && !l.match_key && l.sku_pick && l.rid).map((l) => l.rid as string);
    void applyRows(billId, rids, cur, { backfill: true });
  };
  const rereadSummary = async (billId: string) => {
    setRereading(billId);
    try {
      const res = await apiFetch(`/api/purchasing/vouchers/${voucherId}/seller-bills`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bill_id: billId, reread_summary: true }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      if (j.summary) { setSums((p) => ({ ...p, [billId]: j.summary as BillSummary })); toast.success("AI อ่านสรุปยอดบิลแล้ว — ตรวจตัวเลขก่อนใส่ลงใบ"); void onAppliedRef.current(); }
      else toast.error(j.error ?? "ไม่เจอกล่องสรุปยอดในบิลนี้ — ใส่ยอดเองได้");
    } catch (e) { toast.error("อ่านไม่สำเร็จ: " + String((e as Error).message ?? e)); }
    finally { setRereading(null); }
  };

  const parse = async (r2_key: string, gr_id?: string) => {
    setBusy("parse");
    try {
      const res = await apiFetch(`/api/purchasing/vouchers/${voucherId}/seller-bills`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ r2_key, gr_id: gr_id ?? null }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) throw new Error(j.error ?? `HTTP ${res.status}`);
      const b = j.data as Bill;
      const ok = b.lines.filter((l) => l.level === "ok").length, mid = b.lines.filter((l) => l.level === "mid").length, no = b.lines.filter((l) => l.level === "no").length;
      toast.success(`อ่านบิลแล้ว ${b.lines.length} รายการ — มั่นใจ ${ok} · ให้เช็ก ${mid} · ไม่เจอ ${no} · ตรวจแล้วกดยืนยันทีละแถว`);
      setDraft((p) => ({ ...p, [b.id]: b.lines }));
      await load();
    } catch (e) { toast.error("อ่านบิลไม่สำเร็จ: " + String((e as Error).message ?? e)); }
    finally { setBusy(null); }
  };

  /** แผนแก้ใบสั่งซื้อจากที่ผู้ใช้เลือก: ลด PO ตามบิล (แถวที่บิลลงน้อยกว่า) + ปิดยอดของที่ไม่อยู่ในบิล */
  const buildPlan = (billId: string): PoPlan => {
    const lines = expandAllocRows(draft[billId] ?? []).parts;   // แถวที่ลงหลาย PO = คิดแยกทีละ PO
    const bill = bills.find((b) => b.id === billId);
    const edits = new Map<string, PoPlan["edits"][number]>();
    const close = new Set<string>();
    const reduceLabels: string[] = [], closeLabels: string[] = [];
    const moves = new Map<string, PoPlan["moves"][number]>();
    for (const l of lines) if (l.decision === "confirmed" && l.move_po && !gByKey.has(l.match_key ?? "")) moves.set(l.move_po.po_id, l.move_po);
    for (const l of lines) {
      const g = l.match_key ? gByKey.get(l.match_key) : undefined;
      if (l.decision !== "confirmed" || l.short_action !== "reduce" || !g || shortfallOf(l, g) <= 0) continue;
      const p = reducePlan(Number(l.qty ?? 0), g);
      if (p.line_qty.length) { const e = edits.get(g.po_id) ?? { po_id: g.po_id, po_no: g.po_no, line_qty: [] }; e.line_qty.push(...p.line_qty.map((x) => ({ id: x.id, qty: x.qty }))); edits.set(g.po_id, e); }
      p.close.forEach((id) => close.add(id));
      reduceLabels.push(`${g.code || g.item_name} (${g.po_no}) ค้าง ${n2(g.remaining)} → ตามบิล ${n2(l.qty)}`);
    }
    for (const [key, act] of Object.entries(missAct[billId] ?? {})) {
      const g = gByKey.get(key);
      if (act !== "close" || !g) continue;
      g.lines.forEach((x) => close.add(x.id));
      closeLabels.push(`${g.code || g.item_name} (${g.po_no}) ค้างรับ ${n2(pendingReceiveOf(g))}`);
    }
    return { billId, moves: [...moves.values()], edits: [...edits.values()], close: [...close], reduceLabels, closeLabels, reason: `ร้านไม่มีของ — ไม่อยู่ในบิลร้าน${bill?.bill_no ? ` No. ${bill.bill_no}` : ""}` };
  };
  const planCount = (p: PoPlan) => p.moves.length + p.reduceLabels.length + p.closeLabels.length;

  /** ย้าย PO ร้านอื่นมาเป็นร้านของใบนี้ (API กลาง po-edit) — ทำก่อนใส่ลงใบ · ล้ม = หยุด ไม่ใส่ลงใบ */
  const runMoves = async (p: PoPlan): Promise<string | null> => {
    if (!p.moves.length) return null;
    if (!voucher?.seller_name) return "ใบนี้ยังไม่ระบุร้าน — ย้าย PO มาไม่ได้";
    for (const m of p.moves) {
      const res = await apiFetch("/api/purchasing/po-edit", { method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ po_id: m.po_id, header: { seller_name: voucher.seller_name, seller_partner_id: voucher.seller_partner_id } }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) return `ย้าย ${m.po_no} ไม่สำเร็จ: ${j.error ?? `HTTP ${res.status}`}`;
    }
    toast.success(`ย้าย ${p.moves.map((m) => m.po_no).join(", ")} มาเป็นร้านนี้แล้ว`);
    return null;
  };

  /** แก้ใบสั่งซื้อผ่าน API กลาง (สิทธิ์/ประวัติ/สถานะใบ PO ตามกติกาเดิม) — คืนข้อความสรุป */
  const runPoPlan = async (p: PoPlan): Promise<{ ok: string[]; fail: string[] }> => {
    const ok: string[] = [], fail: string[] = [];
    for (const e of p.edits) {
      const res = await apiFetch("/api/purchasing/po-edit", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ po_id: e.po_id, line_qty: e.line_qty }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) fail.push(`ลดจำนวน ${e.po_no}: ${j.error ?? `HTTP ${res.status}`}`); else ok.push(`ลดจำนวน ${e.line_qty.length} บรรทัด (${e.po_no})`);
    }
    if (p.close.length) {
      const res = await apiFetch("/api/purchasing/cancel-line", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ po_line_ids: p.close, reason: p.reason }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) fail.push(`ปิดยอด: ${j.error ?? `HTTP ${res.status}`}`); else ok.push(`ปิดยอด ${j.cancelled ?? p.close.length} บรรทัด`);
    }
    return { ok, fail };
  };

  // ★ 2026-11-15 ให้หน้าใบคุม: บันทึกร่างรวม · นับแถวที่ยังไม่เช็ก · งานแก้ใบสั่งซื้อ (ลด PO ตามบิล / ปิดยอดของที่ไม่มา) ทำตอนยืนยันใบ
  const allPlans = () => bills.map((b) => buildPlan(b.id)).filter((p) => p.edits.length + p.close.length > 0);
  if (controlRef) controlRef.current = {
    flush: flushSave,
    pending: () => dirtyBills.current.size > 0,
    undecided: () => bills.reduce((a, b) => a + undecidedCount(draftRef.current[b.id] ?? b.lines), 0),
    poPlanLabels: () => allPlans().flatMap((p) => [...p.reduceLabels.map((x) => `ลดจำนวนใน PO: ${x}`), ...p.closeLabels.map((x) => `ปิดยอด (ของไม่มา): ${x}`)]),
    runPoPlans: async () => {
      const ok: string[] = [], fail: string[] = [];
      for (const p of allPlans()) { const r = await runPoPlan(p); ok.push(...r.ok); fail.push(...r.fail); setMissAct((m) => ({ ...m, [p.billId]: {} })); }
      return { ok, fail };
    },
  };
  const undecidedAll = bills.reduce((a, b) => a + undecidedCount(draft[b.id] ?? b.lines), 0);
  useEffect(() => { onStatus?.({ pending: auto.pending, undecided: undecidedAll, bills: bills.length }); }, [onStatus, auto.pending, undecidedAll, bills.length]);
  // ★ 2026-11-15 รายการในใบ → บิล (ส่งเฉพาะตอนเปลี่ยนจริง กันหน้าใบวาดซ้ำวน)
  const linksSig = useRef("");
  useEffect(() => {
    if (!onLinks) return;
    const m: BillLinkMap = {};
    for (const b of bills) for (const l of draft[b.id] ?? b.lines) for (const vid of l.voucher_line_ids ?? []) m[vid] = { bill_id: b.id, bill_no: b.bill_no };
    const sig = JSON.stringify(m);
    if (sig === linksSig.current) return;
    linksSig.current = sig; onLinks(m);
  }, [onLinks, bills, draft]);
  const thb = !!lineMoney;
  const GRID_MD = thb ? ROW_GRID_THB : ROW_GRID;
  const GRID = `${ROW_MOBILE} ${GRID_MD}`;
  // ★ 11-28 ลากเส้นหัวคอลัมน์เพื่อขยายได้ (เจ้าของ: "อยากได้ที่ขยาย column ด้วย") — จำต่อคน ทุกเครื่อง · ดับเบิลคลิก = พอดีชื่อ · มือถือเป็นการ์ด ไม่ใช้
  const cw = useColWidths(thb ? "seller_bill_cols_thb" : "seller_bill_cols", { min: 36 });
  const COLS: [string, string][] = thb
    ? [["sb_no", "2.75rem"], ["sb_name", "1fr"], ["sb_qty", "3.75rem"], ["sb_price", "4.5rem"], ["sb_disc", "4.75rem"], ["sb_amt", "4.75rem"], ["sb_uthb", "4.5rem"], ["sb_athb", "5.25rem"], ["sb_act", "7.5rem"]]
    : [["sb_no", "3.5rem"], ["sb_name", "1fr"], ["sb_qty", "4.75rem"], ["sb_price", "5.25rem"], ["sb_disc", "6.5rem"], ["sb_amt", "5.5rem"], ["sb_act", "9rem"]];
  const gridStyle: React.CSSProperties = { gridTemplateColumns: cw.track(COLS) };
  const gridMinW = cw.minWidth(COLS);
  /** กว้างรวมเกินจอ → เลื่อนซ้ายขวาได้ (เฉพาะจอ md ขึ้นไป) */
  const minWCls = gridMinW ? "md:min-w-[var(--sbw)]" : thb ? "md:min-w-[54rem]" : "md:min-w-[46rem]";
  const minWStyle = (gridMinW ? { "--sbw": `${gridMinW}px` } : undefined) as React.CSSProperties | undefined;
  const HEAD: [string, string, string, string?][] = [
    ["sb_no", "#", ""], ["sb_name", "สินค้า", ""], ["sb_qty", "จำนวน", "text-right"], ["sb_price", "ราคา ¥", "text-right"], ["sb_disc", "ส่วนลด", "text-right"], ["sb_amt", "ยอด ¥", "text-right"],
    ...(thb ? [["sb_uthb", "฿/ชิ้น", "text-right", "ราคาต่อชิ้นเป็นบาท (ราคา × เรท) — จากรายการในใบ"], ["sb_athb", "ยอด ฿", "text-right", "ค่าสินค้าเป็นบาท (ไม่รวมค่าส่ง) — จากรายการในใบ"]] as [string, string, string, string][] : []),
  ];
  /** ฿ ของแถวบิล = รวมรายการในใบที่แถวนี้ลงไว้ (แถวเดียวลงหลาย PO = หลายบรรทัด) */
  const rowThb = (l: SellerBillLine): BillLineMoney | null => {
    const ms = (l.voucher_line_ids ?? []).map((id) => lineMoney?.[id]).filter((x): x is BillLineMoney => !!x);
    if (!ms.length) return null;
    const tot = ms.reduce((a, x) => a + (x.total_thb ?? 0), 0);
    return { unit_thb: ms.find((x) => x.unit_thb != null)?.unit_thb ?? null, total_thb: ms.some((x) => x.total_thb != null) ? tot : null };
  };
  const fmtB = (v: number | null | undefined) => (v == null || !Number.isFinite(Number(v)) ? "—" : Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  // ★ 2026-11-15 สรุปยอดบิล + ไม่อยู่ในบิล = พับไว้ กดเปิดเมื่อจะดู
  const [extraOpen, setExtraOpen] = useState<Record<string, boolean>>({});

  /* ★ 2026-11-16 ตัวกรอง (ข้อ 2): ทั้งหมด / ต้องจัดการ (ยังไม่ยืนยัน รวมยังไม่จับคู่) / ลงใบแล้ว (ยืนยัน + ค่าใช้จ่าย) · แถวที่ข้ามเห็นใน "ทั้งหมด" */
  const rowDone = (l: SellerBillLine) => l.decision === "confirmed" || l.decision === "skip" || l.decision === "expense";
  const rowShown = (l: SellerBillLine) => rowFilter === "all" || (rowFilter === "todo" ? !rowDone(l) : l.decision === "confirmed" || l.decision === "expense");
  const rowKey = (billId: string, l: SellerBillLine, i: number) => `${billId}|${l.rid ?? `i${i}`}`;
  /* ข้อ 6: ลำดับแถวที่เห็นทุกบิล (เรียงตามกระดาษ) — กรอบฟ้า = ที่เลือกไว้ หรือแถวแรกที่ยังไม่ยืนยัน */
  const navRows = readonly ? [] : bills.flatMap((b) => (draft[b.id] ?? b.lines).map((l, i) => ({ key: rowKey(b.id, l, i), billId: b.id, i, l, done: rowDone(l) })).filter((x) => rowShown(x.l)));
  const activeKey = (focusRow && navRows.some((x) => x.key === focusRow) ? focusRow : navRows.find((x) => !x.done)?.key) ?? null;
  const navRef = useRef({ navRows, activeKey });
  navRef.current = { navRows, activeKey };
  const advanceFocusRef = useRef((billId: string, rid: string) => { void billId; void rid; });
  advanceFocusRef.current = (billId: string, rid: string) => {
    const { navRows: rows, activeKey: act } = navRef.current;
    const key = `${billId}|${rid}`;
    if (act !== key) return;   // กดยืนยันแถวอื่นด้วยเมาส์ = กรอบอยู่ที่เดิม
    const at = rows.findIndex((x) => x.key === key);
    const nx = rows.slice(at + 1).find((x) => !x.done) ?? rows.find((x) => !x.done && x.key !== key);
    setFocusRow(nx?.key ?? null);
    scrollToFocus.current = true;
  };

  const kbRef = useRef<(e: KeyboardEvent) => void>(() => {});
  kbRef.current = (e: KeyboardEvent) => {
    if (readonly || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key !== "Enter" && e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const t = e.target instanceof Element ? e.target : null;
    if (t && t !== document.body && t.closest("input, textarea, select, button, a, [contenteditable=true], [role=listbox], [role=menu]")) return;
    if (document.querySelector("[data-erp-modal]")) return;   // ป๊อปเปิดอยู่
    const root = rootRef.current;
    if (!root || root.offsetParent === null) return;          // แผงถูกซ่อน (มุมรวมเป็นตาราง)
    const r = root.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) return;   // แผงไม่อยู่บนจอ = ปล่อยให้เลื่อนหน้าปกติ
    const { navRows: rows, activeKey: act } = navRef.current;
    if (!rows.length) return;
    const at = rows.findIndex((x) => x.key === act);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const to = rows[Math.max(0, Math.min(rows.length - 1, at < 0 ? 0 : at + (e.key === "ArrowDown" ? 1 : -1)))];
      setFocusRow(to.key); scrollToFocus.current = true;
      return;
    }
    const row = rows[at];
    if (!row || row.done || applying.has(row.l.rid ?? "")) return;
    e.preventDefault();
    if (row.l.level === "fee") decide(row.billId, row.i, "expense");
    else if (gAny(row.l.match_key) || row.l.sku_pick) decide(row.billId, row.i, "confirmed");
    else openPick(row.billId, row.i);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => kbRef.current(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    if (!scrollToFocus.current || !activeKey) return;
    scrollToFocus.current = false;
    const el = rootRef.current?.querySelector(`[data-rowkey="${CSS.escape(activeKey)}"]`);
    (el as HTMLElement | null)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [activeKey]);

  const patch = async (billId: string, mode: "save" | "rematch" | "apply", plan?: PoPlan) => {
    const lines = draft[billId] ?? [];
    if (mode === "apply") {
      const left = undecidedCount(lines);
      if (left > 0) { setMsg((m) => ({ ...m, [billId]: `ยังเหลือ ${left} แถวที่ยังไม่ได้เช็ก — กด ใช่ / เลือกจับคู่เอง / ข้าม ให้ครบก่อน` })); return; }
      // มีงานแก้ใบสั่งซื้อ → ถามยืนยันก่อน (แตะใบสั่งซื้อจริง)
      if (!plan) { const p = buildPlan(billId); if (planCount(p) > 0) { setPoPlan(p); return; } }
    }
    setBusy(billId);
    dirtyBills.current.delete(billId);   // บันทึกพร้อมกดนี้แล้ว — ไม่ต้องบันทึกอัตโนมัติซ้ำ
    try {
      if (mode === "apply" && plan) { const err = await runMoves(plan); if (err) throw new Error(err); }
      const res = await apiFetch(`/api/purchasing/vouchers/${voucherId}/seller-bills`, { method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bill_id: billId, lines, rematch: mode === "rematch", apply: mode === "apply", remember, fill_cn: fillCn, backfill_po: backfill, ...(sums[billId] ? { summary: sums[billId] } : {}) }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) throw new Error(j.error ?? `HTTP ${res.status}`);
      const b = j.data as Bill;
      setDraft((p) => ({ ...p, [billId]: b.lines }));
      setAuto((st) => ({ ...st, at: new Date(), err: null, pending: dirtyBills.current.size > 0 }));
      if (mode === "apply" && j.applied) {
        const a = j.applied as { inserted: number; updated: number; expenses: number; remembered: number; filled_cn?: number; backfilled?: { po_no: string } | null };
        toast.success(`ใส่ลงใบสำคัญแล้ว — เพิ่ม ${a.inserted} · ใส่ราคา ${a.updated}${a.expenses ? ` · ค่าใช้จ่าย ${a.expenses}` : ""}${a.remembered ? ` · จำคู่ไว้ ${a.remembered}` : ""}${a.filled_cn ? ` · เติมชื่อจีน ${a.filled_cn} สินค้า` : ""}${a.backfilled ? ` · เปิด ${a.backfilled.po_no} ย้อนหลังให้รายการนอกใบสั่งซื้อ` : ""}`);
        if (plan && plan.edits.length + plan.close.length > 0) {
          const r = await runPoPlan(plan);
          if (r.ok.length) toast.success(`แก้ใบสั่งซื้อแล้ว — ${r.ok.join(" · ")}`);
          if (r.fail.length) toast.error(`แก้ใบสั่งซื้อไม่สำเร็จบางส่วน — ${r.fail.join(" · ")} (ลองกดใส่ลงใบอีกครั้ง)`);
          setMissAct((m) => ({ ...m, [billId]: {} }));
        }
        await onApplied();
      } else toast.success(mode === "rematch" ? "จับคู่ใหม่แล้ว" : "บันทึกแล้ว");
      await load();
    } catch (e) { toast.error((mode === "apply" ? "ใส่ลงใบไม่สำเร็จ: " : "บันทึกไม่สำเร็จ: ") + String((e as Error).message ?? e)); }
    finally { setBusy(null); }
  };

  const removeBill = async () => {
    if (!delBill) return;
    setBusy(delBill.id);
    try {
      const res = await apiFetch(`/api/purchasing/vouchers/${voucherId}/seller-bills?bill_id=${delBill.id}`, { method: "DELETE" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) throw new Error(j.error ?? `HTTP ${res.status}`);
      setDelBill(null); await load();
    } catch (e) { toast.error("ลบไม่สำเร็จ: " + String((e as Error).message ?? e)); }
    finally { setBusy(null); }
  };

  // ★ 2026-11-14 ปุ่ม "+ เพิ่มรายการเอง" = เปิดป๊อปเดียวกันในโหมดเพิ่ม (idx = -1) → เลือกสินค้า/PO แล้วได้แถวใหม่ท้ายบิล
  const NEW_PICK = useMemo(() => normalizeBillLine({ name_th: "รายการที่เพิ่มเอง" }), []);
  const pickLine = pickFor ? (pickFor.idx < 0 ? NEW_PICK : draft[pickFor.billId]?.[pickFor.idx]) : null;
  const pickList = useMemo(() => {
    const q = pickQ.trim().toLowerCase();
    const src = pickTab === "other" ? otherGroups ?? [] : groups;
    return src.filter((g) => !q || `${g.code} ${g.item_name} ${g.name_cn ?? ""} ${g.po_no} ${g.partner_name ?? ""}`.toLowerCase().includes(q)).slice(0, 200);
  }, [groups, otherGroups, pickQ, pickTab]);
  const openPick = (billId: string, idx: number, tab: PickTab = "this", q = "") => { setPickFor({ billId, idx }); setPickTab(tab); setPickQ(q); setPickAsk(null); setPickSku(null); };
  const closePick = () => { setPickFor(null); setPickQ(""); setPickAsk(null); setPickSku(null); };
  /** ใส่ผลที่เลือกในป๊อปลงแถว · split = บิลมากกว่าที่ค้างรอบนั้น → แบ่งลงรอบถัดไปให้อัตโนมัติ (เฉพาะแถวนี้ · เก่าก่อน) */
  const setPicked = (fn: (l: SellerBillLine) => SellerBillLine, split = false) => {
    if (!pickFor) return;
    const at = pickFor.idx;
    if (at < 0) {
      // แถวใหม่: จำนวน = ที่ค้างใน PO · ราคา = ราคา PO (แก้ต่อในแถวได้) · ไม่มีเลข # (ไม่ได้อยู่บนกระดาษ)
      setLines(pickFor.billId, (ls) => {
        let row = fn(normalizeBillLine({ rid: "m" + Date.now().toString(36), manual: true }));
        const g = row.match_key ? gAny(row.match_key) : undefined;
        if (g) { const q = g.remaining > 0 ? g.remaining : 1; row = { ...row, name_th: g.item_name, qty: q, unit_price: g.unit_price, amount: g.unit_price != null ? Math.round(q * g.unit_price * 100) / 100 : null }; }
        else if (row.sku_pick) row = { ...row, name_th: row.sku_pick.name };
        return ensureRowIds([...ls, row]);
      });
      closePick();
      return;
    }
    setLines(pickFor.billId, (ls) => {
      const next = ensureRowIds(ls.map((l, i) => (i === at ? fn(l) : l)));
      const rid = next[at]?.rid;
      return split && rid ? ensureRowIds(autoSplitRounds(next, groups, [], new Set([rid]), true)) : next;
    });
    closePick();
  };
  /** ① PO ร้านนี้ */
  const choose = (g: PoGroup) => setPicked((l) => ({ ...applyGroupToLine({ ...l, is_fee: false, sku_pick: null, move_po: null }, g, groups, [], true), decision: "confirmed" }), true);   // ★ 2026-11-14 แบ่งรอบอัตโนมัติถ้าบิลเกินที่ค้าง
  /** ② PO ร้านอื่น → ย้าย PO มาร้านนี้ (ทำตอนกดใส่ลงใบ) */
  const chooseMove = (g: PoGroup) => setPicked((l) => ({ ...applyGroupToLine({ ...l, is_fee: false, sku_pick: null }, g, [...groups, g], [], true), move_po: { po_id: g.po_id, po_no: g.po_no, from_name: g.partner_name ?? null }, decision: "confirmed" }));
  /** ★ 2026-12-04 ปุ่ม "ย้าย PO มาร้านนี้" ข้างใบ้ PO ร้านอื่น (คลิกเดียว) — ใส่คู่ให้แถว แล้วยืนยันแถว → ป๊อปถามยืนยันการย้ายก่อนเสมอ (decide) */
  const moveFromHint = (billId: string, idx: number, g: PoGroup) => {
    const cur = draftRef.current[billId] ?? [];
    const row = cur[idx]; if (!row) return;
    const moved = { ...applyGroupToLine({ ...row, is_fee: false, sku_pick: null }, g, [...groups, g], [], true), move_po: { po_id: g.po_id, po_no: g.po_no, from_name: g.partner_name ?? null } };
    const next = cur.map((l, k) => (k === idx ? moved : l));
    setDraft((p) => ({ ...p, [billId]: next })); draftRef.current = { ...draftRef.current, [billId]: next };
    decide(billId, idx, "confirmed");
  };
  /** ② ใช้แค่รหัสสินค้า · ③ สินค้าทั้งหมด → นอกใบสั่งซื้อ */
  const chooseSku = (sku: { id: string; code: string; name: string; uom: string | null }) =>
    setPicked((l) => ({ ...l, is_fee: false, match_key: null, move_po: null, sku_pick: sku, level: "mid", score: 1, reasons: [], warns: [], manual: true, decision: "confirmed" }));

  return (
    <div ref={rootRef} className={bare ? "" : "bg-white border border-slate-200 rounded-xl p-4"}>
      {!bare && (
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={() => setOpen((v) => !v)} className="text-sm font-semibold text-slate-700 inline-flex items-center gap-1.5">
            {open ? "▾" : "▸"} <Icon value="🧾" /> บิลจากร้าน (ภาษาจีน) {bills.length > 0 && <span className="font-normal text-slate-400">· {bills.length} ใบ</span>}
          </button>
          <span className="text-[11px] text-slate-400">ลากบิลมาวาง → AI อ่านจีน + แปลไทย → จับคู่กับใบสั่งซื้อของร้านนี้เท่านั้น → เช็กทีละแถว → ใส่ลงใบ (ราคา ¥ จากบิล)</span>
        </div>
      )}
      {(bare || open) && (
        <div className={`${bare ? "" : "mt-3 "}space-y-4`}>
          {!hasPartner && <div className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">ใบนี้ยังไม่ได้ผูกร้าน (คู่ค้า) — จับคู่ได้จากชื่อร้านในใบ และระบบจะยังไม่จำคู่ไว้ใช้ครั้งหน้า</div>}
          {groups.length === 0 && <div className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">ร้านนี้ไม่มีใบสั่งซื้อที่ยังค้าง (สกุลเดียวกับใบนี้) — บิลร้านจับคู่ได้เฉพาะของที่อยู่ในใบสั่งซื้อ</div>}
          {!readonly && (
            <div className="flex items-end gap-3 flex-wrap">
              {/* ★ 2026-11-14 ลาก/วาง Ctrl+V/เลือกไฟล์ = AI อ่านต่อเองทันที (ไม่มีปุ่ม "อ่านบิล") · หลายไฟล์ = บิลละไฟล์ */}
              <div className="w-full max-w-md">
                <FileInput label="รูปหรือ PDF บิลร้าน" value={null} onChange={readUploaded} folder="seller-bills" category="supplier_bills" multiple pasteFromPage
                  hint="วางแล้ว AI อ่าน + จับคู่ให้เลย (10-30 วิ/ใบ) · หลายไฟล์ = บิลละไฟล์" />
              </div>
              {reading && (
                <span className="h-9 inline-flex items-center gap-1.5 text-sm text-indigo-700"><span className="animate-pulse">⏳</span>
                  กำลังอ่าน + จับคู่ {reading.total > 1 ? `ใบที่ ${Math.min(reading.done + 1, reading.total)}/${reading.total}` : ""}… (10-30 วิ)</span>
              )}
              {cands.filter((c) => !bills.some((b) => b.r2_key === c.r2_key)).map((c) => (
                <button key={`${c.gr_id}-${c.kind}`} onClick={() => void parse(c.r2_key, c.gr_id)} disabled={busy === "parse"} title="ไฟล์ที่แนบไว้ตอนรับของ — ให้ AI อ่านได้เลย ไม่ต้องอัปโหลดซ้ำ"
                  className="h-9 px-3 text-xs rounded-md border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 disabled:opacity-40">
                  อ่านจาก{c.kind === "bill" ? "บิล" : "ใบรับของ"} {c.gr_no}
                </button>
              ))}
            </div>
          )}
          {bills.length === 0 && <div className="text-xs text-slate-300 text-center py-3 border border-dashed border-slate-200 rounded-lg">— ยังไม่มีบิลร้าน —</div>}

          {bills.map((b, bi) => {
            const lines = draft[b.id] ?? b.lines;
            const math = checkBillMath(lines, b.total_amount);
            const decided = lines.length - undecidedCount(lines);
            const url = fileUrls[b.r2_key] ?? undefined;
            const pdf = isPdfRef(b.r2_key);
            const ro = readonly || busy === b.id;
            // ★ 2026-11-15 แถบพับ "สรุปยอดบิล · ไม่อยู่ในบิล" — นับไว้โชว์บนแถบ
            const sumNow = sums[b.id] ?? b.summary ?? null;
            const missN = missingGroups(expandAllocRows(lines).parts, groups, missScope[b.id] ?? "bill").length;
            const closeN = Object.values(missAct[b.id] ?? {}).filter((a) => a === "close").length;
            const exOpen = extraOpen[b.id] ?? closeN > 0;
            const billThb = thb ? lines.reduce((a, l) => a + (l.decision === "skip" ? 0 : rowThb(l)?.total_thb ?? 0), 0) : 0;
            const T = billTotals(lines, b.total_amount, sumNow);   // ★ 2026-11-16 แถวรวมท้ายบิล
            // ★ 2026-11-16 ของที่ร้านยังไม่ส่ง (ไม่อยู่ในบิล · รอบเดียวกับบิล) — ป้าย "รอของ" (ข้อ 3) + บรรทัดในแถวรวม (ข้อ 1)
            const missBill = missingGroups(expandAllocRows(lines).parts, groups, "bill");
            const waitN = missBill.filter((g) => (missAct[b.id]?.[g.key] ?? "wait") === "wait").length;
            const missValue = missBill.reduce((a, g) => a + pendingReceiveOf(g) * (Number(g.unit_price) || 0), 0);
            return (
              <div key={b.id} className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="flex items-start gap-3 px-3 py-2 bg-slate-50 flex-wrap">
                  {pdf
                    ? <a href={url} target="_blank" rel="noreferrer" className="w-12 h-14 rounded border border-slate-200 bg-white flex items-center justify-center text-[10px] font-semibold text-red-600">PDF</a>
                    : <HoverPreview url={url} previewW={560}><a href={url} target="_blank" rel="noreferrer" className="block w-12 h-14 rounded overflow-hidden border border-slate-200 bg-white">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={url} alt="" className="w-full h-full object-cover" /></a></HoverPreview>}
                  <div className="flex-1 min-w-[14rem]">
                    <div className="text-sm text-slate-800 font-medium">บิลร้าน {b.bill_no ? <span className="font-mono text-xs">No. {b.bill_no}</span> : null} <span className="text-xs font-normal text-slate-400">{b.bill_date ? `· ${formatDate(b.bill_date)}` : ""}</span>
                      {(() => { const n = lines.filter((x) => (x.voucher_line_ids ?? []).length > 0 || x.decision === "skip").length; return (
                        <span className={`ml-2 ${n === lines.length && lines.length ? CHIP_OK : n ? CHIP_NEU : CHIP_WARN}`}>{n === lines.length && lines.length ? "ลงใบครบแล้ว" : n ? `ลงใบแล้ว ${n}/${lines.length}` : "ยังไม่ได้ลงใบ"}</span>
                      ); })()}
                      {waitN > 0 && <button type="button" onClick={() => setExtraOpen((m) => ({ ...m, [b.id]: true }))} title="ของที่สั่งรอบเดียวกับบิลนี้ แต่ร้านยังไม่ส่ง — กดเพื่อดูรายการ" className={`ml-1.5 ${CHIP_WARN} hover:bg-amber-100`}>รอของ {waitN} รายการ</button>}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">ร้านในบิล: {b.seller_text ?? "—"}{(b.raw?.files ?? []).length > 1 && <span className="ml-2">· ไฟล์บิล {(b.raw?.files ?? []).map((ref, k) => <a key={ref} href={fileUrls[ref] ?? undefined} target="_blank" rel="noreferrer" className="ml-1 text-blue-600 hover:underline">หน้า {k + 1}</a>)}</span>}</div>
                    {/* ★ 2026-11-15 ป้ายหัวบิล — โชว์เฉพาะที่ต้องดู (เดิม: อ่านได้ n แถว · ค้นใน PO n รายการ · ส่วนลดรวม … ตาลาย)
                         บิลที่มีสรุปยอด (付款详情) = กล่องสรุปเช็กยอดแทน · ป้าย "รวมรายการ ≠ ยอดบิล" เดิมเทียบกับยอดก่อนลด จึงขัดกับสรุป */}
                    {/* ★ 2026-11-16 เทียบยอดบิลย้ายไปแถวรวมท้ายบิล (ข้อ 1) — หัวบิลเหลือเฉพาะ "ยอดแถวไม่ตรงบิล" */}
                    {(() => {
                      const badRows = math.rowsBad.map((k) => `#${billLineNo(lines[k]?.no, k)}`);
                      if (badRows.length === 0) return null;
                      return (
                        <div className="flex gap-1.5 flex-wrap mt-1.5" title={`AI อ่านได้ ${lines.length} แถว · ค้นใน PO ร้านนี้ ${groups.length} รายการ`}>
                          <span className={CHIP_WARN}>ยอดแถวไม่ตรงบิล: {badRows.join(", ")}</span>
                        </div>
                      );
                    })()}
                  </div>
                  {!readonly && <button onClick={() => setDelBill(b)} disabled={busy === b.id} title="ถอดบิลนี้" className="h-8 w-8 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50"><Icon value="🗑️" /></button>}
                </div>

                {/* ★ 2026-11-15 แถวแบบใหม่ (เจ้าของ: "ชื่อสินค้าเด่นกว่านี้ · ตัวเลขเรียงกัน · ยืนยันแล้วลงใบเลย + readonly ไม่รก")
                     คอลัมน์คงที่: # · สินค้า · จำนวน · ราคา ¥ · ส่วนลด · ยอด ¥ · ปุ่ม — ตัวเลขตรงกันทุกแถว
                     แถวที่ตัดสินแล้ว (ยืนยัน/ข้าม/ค่าใช้จ่าย) = ลงใบแล้ว พับเหลือบรรทัดเดียว กด "แก้" เปิดกลับ · ปุ่มรองอยู่ในเมนู ⋯ */}
                {lines.length > 0 && (() => {
                  const nTodo = lines.filter((l) => !rowDone(l)).length;
                  const nDone = lines.filter((l) => l.decision === "confirmed" || l.decision === "expense").length;
                  const highN = lines.filter((l) => l.level === "ok" && l.match_key && !l.decision && !l.move_po).length;
                  return (
                    <div className="flex items-center gap-2 flex-wrap px-3 py-1.5 border-t border-slate-200 bg-white">
                      <div className="inline-flex rounded-md border border-slate-200 overflow-hidden text-[11px]" role="tablist" aria-label="กรองแถวในบิล">
                        {([["all", `ทั้งหมด ${lines.length}`], ["todo", `ต้องจัดการ ${nTodo}`], ["done", `ลงใบแล้ว ${nDone}`]] as const).map(([k, label], n) => (
                          <button key={k} type="button" role="tab" aria-selected={rowFilter === k} onClick={() => setRowFilter(k)}
                            className={`h-7 px-2.5 ${n > 0 ? "border-l border-slate-200" : ""} ${rowFilter === k ? "bg-slate-800 text-white" : k === "todo" && nTodo > 0 ? "bg-white text-amber-700 hover:bg-amber-50" : "bg-white text-slate-600 hover:bg-slate-50"}`}>{label}</button>
                        ))}
                      </div>
                      {cw.changed && <button type="button" onClick={cw.reset} title="คืนความกว้างคอลัมน์เป็นค่าเริ่มต้น" className="hidden md:inline text-[11px] text-slate-400 hover:text-sky-700 underline">คืนความกว้างคอลัมน์</button>}
                      {!ro && highN > 0 && (
                        <button type="button" onClick={() => setHighAsk({ billId: b.id, n: highN })} disabled={applying.size > 0} title="ลงใบทุกแถวที่จับคู่แล้วและระบบมั่นใจสูง (ไม่รวมแถว ให้เช็ก และแถวที่ยังไม่จับคู่) — ถามก่อน"
                          className="ml-auto h-7 px-2.5 text-[11px] font-medium rounded-md border border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 disabled:opacity-40">✓ ยืนยันทุกแถวที่มั่นใจ ({highN})</button>
                      )}
                    </div>
                  );
                })()}
                <div className="overflow-x-auto">
                <div className={minWCls} style={minWStyle}>
                <div className={`hidden ${GRID_MD} px-3 py-1 text-[10px] text-slate-400 border-y border-slate-200 bg-slate-100/70`} style={gridStyle}>
                  {HEAD.map(([k, label, cls, tip]) => <span key={k} data-col={k} className={`relative ${cls}`} title={tip}>{label}<ColGrip {...cw.grip(k)} /></span>)}<span />
                </div>
                <div className="divide-y divide-slate-200">
                  {lines.length > 0 && !lines.some(rowShown) && <div className="px-3 py-3 text-center text-[11px] text-slate-400">— {rowFilter === "todo" ? "ไม่มีแถวที่ต้องจัดการแล้ว" : "ยังไม่มีแถวที่ลงใบ"} —</div>}
                  {lines.map((l, i) => ({ l, i })).filter((x) => rowShown(x.l)).map(({ l, i }, vi) => {
                    /* ★ 2026-11-16 แบบ A: แถวคู่/คี่สลับสีพื้น (นับตามแถวที่เห็น) + เส้นแบ่งเข้มขึ้น · กรอบฟ้า = แถวที่กำลังเช็ก (คีย์บอร์ด) */
                    const zebra = vi % 2 === 1 ? "bg-slate-50" : "bg-white";
                    const rkey = rowKey(b.id, l, i);
                    const isFocus = !ro && activeKey === rkey;
                    const focusCls = isFocus ? "md:ring-2 md:ring-inset md:ring-sky-500" : "";   // ฟ้าจริง (blue ในระบบนี้ = ส้มแบรนด์)
                    const rowEvents = { "data-rowkey": rkey, onMouseDown: () => { if (!ro) setFocusRow(rkey); } };
                    const g = gAny(l.match_key);
                    const hint = !g && otherGroups ? otherShopHint(l, otherGroups) : null;
                    const picked = !g && l.sku_pick ? l.sku_pick : null;
                    const done = l.decision === "confirmed" || l.decision === "skip" || l.decision === "expense";
                    const mis = billRowMismatch(l);
                    const calc = billRowCalc(l);
                    const dk = bi * ROW_SPAN + i;   // ดัชนีของตัวลาก (แยกบิล)
                    const added = !l.no && (l.rid ?? "").startsWith("m");
                    const alloc = allocOf(l);
                    const multi = alloc.length >= 2;
                    const short = g ? expandAllocRows([l]).parts.reduce((s2, p) => s2 + shortfallOf(p, gAny(p.match_key)), 0) : 0;
                    const addable = g && !l.move_po ? roundsOf(g, groups).filter((r) => !alloc.some((a) => a.key === r.key) && r.remaining > 0) : [];
                    const applied = (l.voucher_line_ids?.length ?? 0) > 0;
                    const busyRow = !!l.rid && applying.has(l.rid);
                    const rk = l.rid ?? String(i);
                    const pctMode = (l.discount_pct ?? 0) > 0 || pctRows.has(rk);
                    const disc = billLineDiscount({ ...l, amount: null });
                    const setQty = (q: number | null) => setLines(b.id, (ls) => ls.map((x, k) => (k === i ? rebalanceAlloc({ ...x, qty: q, amount: q != null && x.unit_price != null ? Math.round(q * x.unit_price * 100) / 100 : x.amount }) : x)));
                    const billText = [l.name_cn, l.spec_cn].filter(Boolean).join(" ");
                    const thText = [l.name_th, l.spec_th].filter(Boolean).join(" ");
                    const prodName = g ? g.item_name : picked ? picked.name : null;
                    const prodCode = g ? g.code : picked ? picked.code : null;
                    const poLabel = alloc.map((a) => (gAny(a.key)?.po_no ?? "").replace(/^PO-\d{4}-/, "PO-")).filter(Boolean).join(", ");
                    const noCell = (
                      <span className="flex items-center gap-0.5 pt-1">
                        {!ro && !done && rowFilter === "all" && <DragHandle {...drag.handleProps(dk)} title="ลากเพื่อย้ายแถว" className="text-base" />}
                        <span className={`font-mono text-[11px] ${added ? "text-blue-600" : "text-slate-400"}`} title={added ? "รายการที่เพิ่มเอง (ไม่ได้อยู่บนกระดาษ)" : "บรรทัดที่เท่าไรในบิล (บนกระดาษ)"}>{added ? "เพิ่ม" : `#${billLineNo(l.no, i)}`}</span>
                      </span>
                    );

                    /* ── แถวที่ตัดสินแล้ว = ลงใบแล้ว → บรรทัดเดียว อ่านอย่างเดียว ── */
                    if (done) {
                      const notIn = (l.decision === "confirmed" || l.decision === "expense") && !applied && !busyRow;
                      return (
                        <div key={l.rid ?? i} {...drag.rowProps(dk)} {...rowEvents} style={gridStyle} className={`${GRID} items-center px-3 py-1 ${zebra} ${l.decision === "skip" ? "text-slate-400" : "text-slate-500"} ${focusCls} ${drag.rowCls(dk)}`}>
                          {noCell}
                          <div data-col="sb_name" className="min-w-0 flex items-center gap-1.5 max-md:flex-1">
                            {l.decision === "skip"
                              ? <span className="text-xs truncate" title={`${billText} ${thText}`}>ข้าม · บิล: {billText || thText || "—"}</span>
                              : <>
                                  <Icon name="done" mode="line" size={15} className={notIn ? "text-amber-500" : "text-emerald-600"} />
                                  {g?.image_url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={g.image_url} alt="" className="w-6 h-6 rounded object-cover border border-slate-100 shrink-0" />}
                                  <span className="min-w-0 truncate text-[13px] text-slate-600" title={`${prodCode ?? ""} ${prodName ?? ""}\nบิล: ${billText} ${thText}`}>
                                    {l.decision === "expense" ? <>ค่าใช้จ่าย: {billText || thText || "—"}</> : <>{prodName ?? (thText || billText || "—")}{prodCode && <span className="ml-1 font-mono text-[11px] font-normal text-slate-400">{prodCode}</span>}</>}
                                  </span>
                                  {poLabel && <span className="shrink-0 text-[11px] text-slate-400">· {poLabel}</span>}
                                  {l.decision === "confirmed" && prodName && nameMismatch(thText, prodName) && <span className={`${CHIP_WARN} shrink-0`} title={`บิล: ${thText}\nสินค้า: ${prodName}\nชื่อไม่เข้ากัน — ถ้าจับคู่ผิด กด แก้ แล้วเลือกสินค้าใหม่ (ก่อนยืนยันใบ)`}>⚠ ชื่อไม่เข้ากัน</span>}
                                  {l.short_action === "reduce" && short > 0 && <span className={`${CHIP_WARN} shrink-0`} title="ทำตอนกด ยืนยัน + ออกเลข ที่หน้าใบ">ลด PO ตามบิล</span>}
                                  {mis && <span className={`${CHIP_WARN} shrink-0`} title={`บิลเขียน ¥${n2(mis.printed)} · จำนวน × ราคา ¥${n2(mis.calc)} — กด แก้ เพื่อแก้ตัวเลข`}>บิลเขียน ¥{n2(mis.printed)}</span>}
                                  {notIn && <span className={`${CHIP_WARN} shrink-0`}>ยังไม่ลงใบ</span>}
                                </>}
                          </div>
                          {l.decision !== "skip" && <MBreak />}
                          <span className={`text-right text-xs tabular-nums text-slate-600 max-md:order-2 max-md:pl-6 ${l.decision === "skip" ? "max-md:hidden" : ""}`}>{l.decision === "skip" ? "" : n2(l.qty)}</span>
                          <span className={`text-right text-xs tabular-nums text-slate-600 max-md:order-2 ${l.decision === "skip" ? "max-md:hidden" : ""}`}>{l.decision === "skip" ? "" : <><span className="md:hidden">× ¥</span>{n2(l.unit_price, 4)}</>}</span>
                          <span className={`text-right text-xs tabular-nums text-red-500 max-md:order-2 ${disc > 0 ? "" : "max-md:hidden"}`}>{disc > 0 ? `−${n2(disc)}` : ""}</span>
                          <span className={`text-right text-[13px] tabular-nums max-md:order-2 max-md:ml-auto ${l.decision === "skip" ? "text-slate-300 max-md:hidden" : "text-slate-600"}`}>{l.decision === "skip" ? "—" : <><span className="md:hidden">¥</span>{n2(calc)}</>}</span>
                          {thb && (() => { const m = l.decision === "skip" ? null : rowThb(l); return (<>
                            <span className="text-right text-xs tabular-nums text-slate-600 max-md:hidden">{m ? fmtB(m.unit_thb) : ""}</span>
                            <span className={`text-right text-[13px] tabular-nums text-slate-600 max-md:order-2 ${m ? "" : "max-md:hidden"}`}>{m ? <><span className="md:hidden">· ฿</span>{fmtB(m.total_thb)}</> : ""}</span>
                          </>); })()}
                          <span className="flex items-center justify-end gap-1">
                            {busyRow ? <span className="text-[11px] text-slate-400">กำลังลงใบ…</span> : (<>
                              {notIn && !ro && <button type="button" onClick={() => void applyRows(b.id, [l.rid as string], draftRef.current[b.id] ?? lines)} className="h-6 px-2 text-[11px] rounded-md border border-amber-300 text-amber-700 hover:bg-amber-50">ลงใบอีกที</button>}
                              {!ro && <button type="button" onClick={() => reopenRow(b.id, i)} title="เปิดแถวนี้กลับมาแก้ — แก้แล้วกดยืนยันใหม่ รายการในใบอัปเดตตาม" className="h-6 px-2 text-[11px] rounded-md border border-slate-200 text-slate-500 hover:bg-slate-50">แก้</button>}
                            </>)}
                          </span>
                        </div>
                      );
                    }

                    /* ── แถวที่ยังต้องเช็ก ── */
                    const menu: RowMenuItem[] = l.level === "fee"
                      ? [
                          { label: "เป็นสินค้า (เลือกจับคู่)", onClick: () => { setLine(b.id, i, { is_fee: false, level: "no", decision: null }); openPick(b.id, i); }, title: "ไม่ใช่ค่าใช้จ่าย — เป็นสินค้าที่สั่ง (เช่น ถุง/กล่องจากร้านบรรจุภัณฑ์)" },
                          { label: "ข้าม", onClick: () => decide(b.id, i, "skip") },
                          { label: "ลบแถว (AI อ่านผิด/ซ้ำ)", onClick: () => removeRow(b.id, i), danger: true, disabled: applied },
                        ]
                      : [
                          ...(g || picked ? [{ label: "เปลี่ยนสินค้าที่จับคู่", onClick: () => openPick(b.id, i) }] : []),
                          { label: "ข้าม (ไม่ลงใบ)", onClick: () => decide(b.id, i, "skip") },
                          { label: "ลบแถว (AI อ่านผิด/ซ้ำ)", onClick: () => removeRow(b.id, i), danger: true, disabled: applied, title: applied ? "แถวนี้มีรายการในใบอยู่ — กดข้ามแทน" : undefined },
                        ];
                    return (
                      <div key={l.rid ?? i} {...drag.rowProps(dk)} {...rowEvents} style={gridStyle} className={`${GRID} items-start px-3 py-1.5 ${l.level === "no" && !picked ? "bg-red-50/50" : zebra} ${focusCls} ${drag.rowCls(dk)}`}>
                        {noCell}
                        <div className="min-w-0 max-md:flex-1">
                          {/* บรรทัดบน: สินค้าของเรา (ตัวหนา) — ยังไม่จับคู่ = ชื่อตามบิล */}
                          <div data-col="sb_name" className="flex items-center gap-1.5 min-w-0">
                            {g?.image_url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={g.image_url} alt="" className="w-7 h-7 rounded object-cover border border-slate-100 shrink-0" />}
                            {added && !prodName ? (
                              <input value={l.name_th ?? ""} disabled={ro} onChange={(e) => setLine(b.id, i, { name_th: e.target.value || null })} placeholder="ชื่อรายการ"
                                className="h-7 px-2 text-xs border border-slate-200 rounded-md w-56 max-w-full" title="ชื่อรายการที่เพิ่มเอง" />
                            ) : (
                              <span className="min-w-0 truncate text-[13px] font-medium text-slate-800" title={`${prodCode ?? ""} ${prodName ?? ""}\nบิล: ${billText} ${thText}`}>
                                {prodName ?? (billText || thText || "—")}
                                {prodCode && <span className="ml-1 font-mono text-[11px] font-normal text-slate-400">{prodCode}</span>}
                              </span>
                            )}
                            {picked && <span className={`${CHIP_NEU} shrink-0`} title="ราคา ¥ จากบิล → ราคาต่อร้าน + ราคาบนสินค้า">นอกใบสั่งซื้อ</span>}
                            {prodName && nameMismatch(thText, prodName) && <span className={`${CHIP_WARN} shrink-0`} title={`บิล: ${thText}\nสินค้า: ${prodName}\nชื่อไม่เข้ากัน — เช็กว่าจับคู่ถูกไหม`}>⚠ ชื่อไม่เข้ากัน</span>}
                          </div>
                          {/* บรรทัดล่าง: บิลเขียนว่าอะไร · PO · เฉพาะป้ายที่ต้องเช็ก */}
                          <div className="flex items-center gap-1.5 flex-wrap mt-0.5 text-[11px] text-slate-500" title={(l.reasons ?? []).join("\n") || undefined}>
                            {(prodName || added) && (billText || thText) && <span className="min-w-0 max-w-[22rem] truncate">บิล: {billText}{thText && <span className="text-slate-400"> · {thText}</span>}</span>}
                            {!prodName && !added && thText && <span className="min-w-0 max-w-[22rem] truncate text-slate-400">{thText}</span>}
                            {l.level === "fee" ? (
                              <span className="text-slate-500">ค่าใช้จ่ายในบิล? — กด เป็นค่าใช้จ่าย หรือ ⋯ เป็นสินค้า</span>
                            ) : g ? (<>
                              {l.move_po ? (
                                <span className={`${chip} bg-blue-50 text-blue-700 border-blue-200`}>ย้าย {l.move_po.po_no} มาร้านนี้{l.move_po.from_name ? ` (จาก ${l.move_po.from_name})` : ""} ตอนยืนยัน</span>
                              ) : alloc.map((a) => {
                                const r = gAny(a.key);
                                const label = (r?.po_no ?? "PO").replace(/^PO-\d{4}-/, "PO-");
                                const tip = r ? `${r.po_no} · สั่ง ${r.order_date ? formatDate(r.order_date) : "—"} · ค้าง ${n2(r.remaining)} ${r.uom ?? ""} · ${r.unit_price != null ? `¥${n2(r.unit_price, 4)}` : "PO ไม่มีราคา"}` : a.key;
                                return multi ? (
                                  <span key={a.key} className={`${chip} bg-blue-50 text-blue-700 border-blue-200 gap-0.5`} title={`${tip}\nแก้จำนวนที่ลง PO นี้ได้ — PO อื่นปรับให้รวมเท่าจำนวนในบิล`}>
                                    {label} ·
                                    <input type="number" inputMode="decimal" step="any" min={0} value={a.qty} disabled={ro} onChange={(e) => allocSet(b.id, i, a.key, Number(e.target.value) || 0)}
                                      className="w-12 h-5 px-0.5 text-[11px] text-right bg-white border border-blue-200 rounded tabular-nums disabled:bg-transparent disabled:border-transparent" />
                                    {!ro && <button type="button" onClick={() => allocRemove(b.id, i, a.key)} title="เอา PO นี้ออก" className="ml-0.5 text-blue-400 hover:text-red-600">×</button>}
                                  </span>
                                ) : (
                                  <span key={a.key} className="text-slate-500" title={tip}>{label} · ค้าง {n2(r?.remaining)}</span>
                                );
                              })}
                              {/* ★ 2026-12-04 บิลไม่มีรหัส — บอกว่าจับคู่จากอะไร (รูป / ราคาไม่ซ้ำ / ตัดตัวเลือก) */}
                              {!l.decision && (l.reasons ?? []).filter((r) => WHY_CHIPS.has(r)).map((r) => <span key={r} className={`${chip} bg-emerald-50 text-emerald-700 border-emerald-200`}>{r}</span>)}
                              {!ro && addable.length > 0 && (
                                <select value="" onChange={(e) => { if (e.target.value) allocAdd(b.id, i, e.target.value); }} title="ของที่สั่งหลาย PO แต่ส่งมาพร้อมกัน — เพิ่ม PO ในแถวนี้ แล้วแบ่งจำนวนเก่าก่อน"
                                  className="h-5 px-1 text-[11px] border border-dashed border-blue-300 rounded text-blue-700 bg-white">
                                  <option value="">+ PO ({addable.length})</option>
                                  {addable.map((r) => <option key={r.key} value={r.key}>{r.po_no} · {r.order_date ? formatDate(r.order_date) : "—"} · ค้าง {n2(r.remaining)}</option>)}
                                </select>
                              )}
                              {/* ★ 2026-11-16 ข้อ 3: จอคอม ป้ายย้ายไปเหนือปุ่มด้านขวา (แถวเตี้ยลง) · มือถืออยู่ตรงนี้ */}
                              {(l.level !== "ok" || l.manual) && <span className="md:hidden"><LevelBadge l={l} /></span>}
                              {(l.warns ?? []).length > 0 && <span className={`${CHIP_WARN} cursor-help md:hidden`} title={(l.warns ?? []).join("\n")}>เตือน {(l.warns ?? []).length}</span>}
                            </>) : picked ? null : (<>
                              <span className="text-red-600">ยังไม่จับคู่ — กดเลือกจับคู่ หรือ ⋯ ข้าม</span>
                              {hint && !ro && (<>
                                <span className={CHIP_WARN} title={`${hint.po_no} · ${hint.partner_name ?? "—"} · ${hint.code || "—"} ${hint.item_name}`}>ใบ้: เจอใน {hint.po_no} ({hint.partner_name ?? "ร้านอื่น"})</span>
                                {!hint.po_locked && voucher?.seller_name && (
                                  <button type="button" onClick={() => moveFromHint(b.id, i, hint)} title={`ทั้งใบ ${hint.po_no} เปลี่ยนร้านเป็น ${voucher.seller_name} แล้วลงแถวนี้ (ถามยืนยันก่อน · ลงประวัติ)`}
                                    className="h-6 px-2 rounded border border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100">ย้าย PO มาร้านนี้</button>
                                )}
                                <button type="button" onClick={() => openPick(b.id, i, "other", hint.code || hint.item_name)} className="text-blue-600 hover:underline">ดู</button>
                              </>)}
                            </>)}
                          </div>
                          {/* ★ 2026-11-15 ยอดที่บิลเขียนไม่ตรง จำนวน × ราคา (เจ้าของ: "บวกเลขไม่ตรง") → บอก + ปุ่มแก้ */}
                          {mis && (
                            <div className="flex items-center gap-1.5 flex-wrap mt-1 text-[11px]">
                              <span className={CHIP_WARN}>บิลเขียน ¥{n2(mis.printed)} · ต่าง ¥{n2(Math.abs(mis.diff))}</span>
                              {!ro && mis.fixQty != null && <button type="button" onClick={() => setQty(mis.fixQty)} className="text-blue-600 hover:underline">จำนวนเป็น {n2(mis.fixQty)}</button>}
                              {!ro && mis.fixPrice != null && <button type="button" onClick={() => setLine(b.id, i, { unit_price: mis.fixPrice, amount: mis.printed })} className="text-blue-600 hover:underline">ราคาเป็น {n2(mis.fixPrice, 4)}</button>}
                              {!ro && <button type="button" onClick={() => setLine(b.id, i, { amount: mis.calc })} title="บิลพิมพ์ยอดผิด — ใช้ จำนวน × ราคา" className="text-slate-500 hover:underline">ใช้ ¥{n2(mis.calc)} (จำนวน × ราคา)</button>}
                            </div>
                          )}
                          {/* บิลลงน้อยกว่าที่ค้าง → คงไว้รอส่วนที่เหลือ (ค่าเริ่ม) / ลด PO ตามบิล (ทำตอนยืนยันใบ) */}
                          {g && short > 0 && (
                            <div className="flex items-center gap-1.5 flex-wrap mt-1 text-[11px]">
                              <span className="text-amber-700">ขาด {n2(short)} {g.uom ?? ""}:</span>
                              <div className="inline-flex rounded-md border border-slate-200 overflow-hidden">
                                <button type="button" disabled={ro} onClick={() => setLine(b.id, i, { short_action: "keep" })} title="ใบสั่งซื้อคงจำนวนเดิม — ส่วนที่เหลือยังค้างรับ รอร้านส่งรอบหน้า"
                                  className={`h-5 px-2 ${l.short_action !== "reduce" ? "bg-slate-700 text-white" : "bg-white text-slate-600 hover:bg-slate-50"} disabled:opacity-60`}>คงไว้รอส่วนที่เหลือ</button>
                                <button type="button" disabled={ro} onClick={() => setLine(b.id, i, { short_action: "reduce" })} title="แก้จำนวนในใบสั่งซื้อเท่าที่บิลลงมา (บรรทัดที่ไม่ได้ของเลย = ปิดยอด) — ทำตอนกด ยืนยัน + ออกเลข"
                                  className={`h-5 px-2 border-l border-slate-200 ${l.short_action === "reduce" ? "bg-amber-600 text-white" : "bg-white text-slate-600 hover:bg-slate-50"} disabled:opacity-60`}>ลด PO ตามบิล</button>
                              </div>
                            </div>
                          )}
                        </div>
                        <MBreak />
                        <label className="md:contents flex items-center gap-1 max-md:order-2"><span className="md:hidden text-[10px] text-slate-400">จำนวน</span>
                        <input type="number" inputMode="decimal" step="any" min={0} value={l.qty ?? ""} disabled={ro} onChange={(e) => setQty(e.target.value === "" ? null : Number(e.target.value))}
                          className={`${inp} w-full max-md:w-14 ${mis ? "border-amber-300" : ""}`} title={`จำนวนในบิล${l.unit ? ` (${l.unit})` : ""} — แก้ได้ถ้า AI อ่านผิด`} /></label>
                        <label className="md:contents flex items-center gap-1 max-md:order-2"><span className="md:hidden text-[10px] text-slate-400">¥</span>
                        <input type="number" inputMode="decimal" step="any" min={0} value={l.unit_price ?? ""} disabled={ro}
                          onChange={(e) => { const p = e.target.value === "" ? null : Number(e.target.value); setLine(b.id, i, { unit_price: p, amount: p != null && l.qty != null ? Math.round(l.qty * p * 100) / 100 : l.amount }); }}
                          className={`${inp} w-full max-md:w-16 ${mis ? "border-amber-300" : ""}`} title="ราคาต่อหน่วยในบิล (¥)" /></label>
                        <span className="flex items-center gap-0.5 max-md:order-2 max-md:w-24"><span className="md:hidden text-[10px] text-slate-400 mr-0.5">ลด</span>
                          <input type="number" inputMode="decimal" step="any" min={0} disabled={ro} value={(pctMode ? l.discount_pct : l.discount) ?? ""} placeholder="0"
                            onChange={(e) => { const v = e.target.value === "" ? null : Number(e.target.value); setLine(b.id, i, pctMode ? { discount_pct: v, discount: null } : { discount: v, discount_pct: null }); }}
                            className={`${inp} w-full min-w-0 ${disc > 0 ? "border-red-200 text-red-600" : ""}`} title={pctMode ? "ส่วนลดเป็น % ของ จำนวน × ราคา" : "ส่วนลดเป็นยอดเงิน ¥"} />
                          <button type="button" disabled={ro} onClick={() => { setPctRows((p) => { const nx = new Set(p); if (pctMode) nx.delete(rk); else nx.add(rk); return nx; }); setLine(b.id, i, { discount: null, discount_pct: null }); }}
                            title={pctMode ? "ตอนนี้: เป็น % — กดเพื่อใส่เป็นยอดเงิน ¥" : "ตอนนี้: เป็นยอดเงิน ¥ — กดเพื่อใส่เป็น %"}
                            className="h-7 min-w-6 px-1 text-[11px] rounded-md border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-50">{pctMode ? "%" : "¥"}</button>
                        </span>
                        <span className="pt-1 text-right text-[13px] font-medium tabular-nums text-slate-800 max-md:order-2 max-md:ml-auto max-md:pt-0" title="จำนวน × ราคา − ส่วนลด (ยอดที่ลงใบ)"><span className="md:hidden">¥</span>{n2(calc)}</span>
                        {thb && <><span className="pt-1 text-right text-[11px] text-slate-300 max-md:hidden" title="ยังไม่ลงใบ — ยืนยันแล้วขึ้นยอดบาท">—</span><span className="pt-1 text-right text-[11px] text-slate-300 max-md:hidden">—</span></>}
                        <span className="flex flex-col items-end gap-1 max-md:order-3 max-md:basis-full">
                          {g && ((l.level !== "ok" || l.manual) || (l.warns ?? []).length > 0) && (
                            <span className="max-md:hidden flex flex-wrap justify-end gap-1 max-w-full">
                              {(l.level !== "ok" || l.manual) && <LevelBadge l={l} />}
                              {(l.warns ?? []).length > 0 && <span className={`${CHIP_WARN} cursor-help`} title={(l.warns ?? []).join("\n")}>เตือน {(l.warns ?? []).length}</span>}
                            </span>
                          )}
                          <span className="flex items-center justify-end gap-1">
                          {busyRow ? <span className="text-[11px] text-slate-400">กำลังลงใบ…</span>
                            : l.level === "fee"
                              ? <button type="button" disabled={ro} onClick={() => decide(b.id, i, "expense")} title="ลงใบเป็นรายการค่าใช้จ่าย" className="h-7 px-2 text-[11px] rounded-md border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-50">เป็นค่าใช้จ่าย</button>
                              : g || picked
                                ? <button type="button" disabled={ro} onClick={() => confirmRow(b.id, i)} title="ยืนยัน = ลงใบสำคัญทันที" className="h-7 px-2.5 text-[11px] font-medium rounded-md bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50">✓ ยืนยัน</button>
                                : <button type="button" disabled={ro} onClick={() => openPick(b.id, i)} className="h-7 px-2 text-[11px] rounded-md border border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100 disabled:opacity-50">เลือกจับคู่</button>}
                          {!ro && !busyRow && <RowMenu items={menu} />}
                          </span>
                        </span>
                      </div>
                    );
                  })}
                </div>
                {/* ★ 2026-11-16 แถวรวมท้ายบิล (เจ้าของ: "อยากได้ Total ของแต่ละบิลด้วย") — ยอด ¥ แบบที่ใบคิด · ยอด ฿ จากรายการในใบ · เทียบยอดบิล */}
                {lines.length > 0 && (
                  <div style={gridStyle} className={`${GRID} items-center px-3 py-1.5 border-t border-slate-300 bg-slate-50 text-slate-800`}>
                    <span className="max-md:hidden" />
                    <span className="min-w-0 text-xs font-semibold max-md:basis-full">รวมบิลนี้ {T.rows} แถว{T.skipped > 0 && <span className="font-normal text-slate-400"> (ข้าม {T.skipped})</span>}<BillCheckBadge c={T.check} skipped={T.skipped} />
                      {(() => { const n = lines.filter((l) => l.decision !== "skip" && !(l.voucher_line_ids ?? []).length).length; return thb && n > 0 ? <span className="ml-1.5 text-[11px] font-normal text-slate-500" title="ยอด ฿ นับเฉพาะแถวที่ลงใบแล้ว">· ยังไม่ลงใบ {n} แถว (฿ ยังไม่นับ)</span> : null; })()}
                      {missBill.length > 0 && (
                        <button type="button" onClick={() => setExtraOpen((m) => ({ ...m, [b.id]: true }))} title="ของที่สั่งรอบเดียวกับบิลนี้ แต่บิลนี้ไม่มี — กดเพื่อดู/ติ๊กเลือก"
                          className="block text-left text-[11px] font-normal text-amber-700 hover:underline">
                          ร้านยังไม่ส่ง {missBill.length} รายการ{missValue > 0 ? ` ≈ ¥${n2(missValue)} (ราคา PO)` : ""}{missBill.length - waitN > 0 ? ` · ปิดยอด ${missBill.length - waitN}` : ""} — ไม่นับในยอดบิลนี้
                        </button>
                      )}</span>
                    <span className="text-right text-xs font-semibold tabular-nums whitespace-nowrap" title="จำนวนรวม — ไม่นับค่าใช้จ่ายและแถวที่ข้าม · หน่วยต่างกันไม่บวกรวมกัน">{billQtyText(T.qty)}</span>
                    <span className="max-md:hidden" />
                    <span className={`text-right text-xs tabular-nums text-red-500 ${T.discount > 0 ? "" : "max-md:hidden"}`}>{T.discount > 0 ? `−${n2(T.discount)}` : ""}</span>
                    <span className="text-right text-[13px] font-semibold tabular-nums max-md:ml-auto"><span className="md:hidden">¥</span>{n2(T.yuan)}</span>
                    {thb && <><span className="max-md:hidden" /><span className="text-right text-[13px] font-semibold tabular-nums"><span className="md:hidden">· ฿</span>{fmtB(billThb)}</span></>}
                    <span className="max-md:hidden" />
                  </div>
                )}
                </div>
                </div>
                {!ro && (
                  <button type="button" onClick={() => openPick(b.id, -1)} className="w-full h-8 text-[11px] text-blue-600 hover:bg-blue-50 border-t border-slate-100 inline-flex items-center justify-center gap-1">
                    <Icon name="add" /> เพิ่มรายการสินค้าเอง (AI อ่านตกหล่น)
                  </button>
                )}

                {/* ★ 2026-11-15 สรุปยอดบิล (付款详情) — ยอดสินค้า/ส่วนลด/ค่าส่งในจีน/ค่าธรรมเนียม/ยอดจ่ายจริง → ใส่ลงใบแล้วขึ้นหัวใบ + เรทจากยอดจ่ายจริง */}
                <button type="button" onClick={() => setExtraOpen((m) => ({ ...m, [b.id]: !exOpen }))}
                  className="w-full flex items-center gap-2 flex-wrap px-3 py-1.5 border-t border-slate-100 text-left text-[11px] text-slate-500 hover:bg-slate-50">
                  <span className="text-slate-400">{exOpen ? "▾" : "▸"}</span>
                  <span className="font-medium text-slate-600">สรุปยอดบิล</span>
                  <span>{sumNow?.paid_total ? `ยอดจ่าย ${sumNow.paid_currency === "THB" ? "฿" : "¥"}${n2(sumNow.paid_total)}` : sumNow?.goods_total ? `ยอดสินค้า ¥${n2(sumNow.goods_total)}` : "ยังไม่ได้กรอก"}</span>
                  {missN > 0 && <span>· ไม่อยู่ในบิล ({missN}){closeN > 0 && <span className="text-red-600"> · ปิดยอด {closeN}</span>}</span>}
                  {!exOpen && <span className="ml-auto text-slate-400">กดเพื่อดู</span>}
                </button>
                {exOpen && <BillSummaryBox s={sums[b.id] ?? b.summary ?? emptySummary()} lines={lines} readonly={ro} rereading={rereading === b.id}
                  onChange={(p) => setSum(b.id, p)} onReread={() => void rereadSummary(b.id)} />}

                {/* ไม่อยู่ในบิล — ของที่สั่งรอบเดียวกัน (PO เดียวกัน + วันเดียวกัน) ที่ร้านยังไม่ส่ง: รอรอบหน้า (คงค้างรับ) / ปิดยอด (ของไม่มาแล้ว → หน้าขอซื้อ/ใบสั่งผลิตกลับเป็น "ต้องซื้อ") */}
                {exOpen && (() => {
                  const scope = missScope[b.id] ?? "bill";
                  const flat = expandAllocRows(lines).parts;   // แถวที่ลงหลาย PO นับทุก PO
                  const miss = missingGroups(flat, groups, scope);
                  const shopCount = missingGroups(flat, groups, "shop").length;
                  if (miss.length === 0 && shopCount === 0) return null;
                  const acts = missAct[b.id] ?? {};
                  const setAct = (key: string, a: "wait" | "close") => setMissAct((m) => ({ ...m, [b.id]: { ...(m[b.id] ?? {}), [key]: a } }));
                  // ★ 2026-11-16 ติ๊กเลือก (แบบ B) — เลือกทั้งหมด (ข้อ 2) · กด รอรอบหน้า / ปิดยอด ให้ทุกรายการที่ติ๊กทีเดียว
                  const sel = new Set((missSel[b.id] ?? []).filter((k) => miss.some((g) => g.key === k)));
                  const setSel = (keys: string[]) => setMissSel((m) => ({ ...m, [b.id]: keys }));
                  const toggleSel = (key: string) => setSel(sel.has(key) ? [...sel].filter((k) => k !== key) : [...sel, key]);
                  const allSel = miss.length > 0 && miss.every((g) => sel.has(g.key));
                  const applySel = (a: "wait" | "close") => { setMissAct((m) => { const cur = { ...(m[b.id] ?? {}) }; for (const k of sel) cur[k] = a; return { ...m, [b.id]: cur }; }); setSel([]); };
                  const waitHere = miss.filter((g) => (acts[g.key] ?? "wait") === "wait").length;
                  const valueHere = miss.reduce((s2, g) => s2 + pendingReceiveOf(g) * (Number(g.unit_price) || 0), 0);
                  return (
                    <div className="border-t border-slate-200">
                      <div className="flex items-center gap-2 flex-wrap px-3 py-2 bg-amber-50/40">
                        {!ro && miss.length > 0 && <input type="checkbox" checked={allSel} onChange={() => setSel(allSel ? [] : miss.map((g) => g.key))} title="เลือกทั้งหมด" aria-label="เลือกทั้งหมด" className="w-4 h-4 accent-slate-700" />}
                        <span className="text-xs font-semibold text-slate-700">ไม่อยู่ในบิล</span>
                        <span className="text-[11px] text-slate-500">{scope === "bill" ? "ของที่สั่งรอบเดียวกับบิลนี้ (PO เดียวกัน + PO ที่สั่งวันเดียวกัน) ที่ร้านยังไม่ส่ง" : "ของค้างรับทั้งร้าน ที่บิลนี้ไม่มี"} ({miss.length}){valueHere > 0 ? ` ≈ ¥${n2(valueHere)}` : ""} · รอรอบหน้า {waitHere}{miss.length - waitHere > 0 ? ` · ปิดยอด ${miss.length - waitHere}` : ""}</span>
                        <button type="button" onClick={() => { setMissScope((m) => ({ ...m, [b.id]: scope === "bill" ? "shop" : "bill" })); setSel([]); }} className="text-[11px] text-blue-600 hover:underline">{scope === "bill" ? `แสดงทั้งร้าน (${shopCount})` : "เฉพาะรอบเดียวกับบิล"}</button>
                      </div>
                      {!ro && sel.size > 0 && (
                        <div className="flex items-center gap-2 flex-wrap px-3 py-1.5 bg-slate-800 text-white text-xs">
                          <span className="font-medium">เลือก {sel.size} รายการ</span>
                          <button type="button" onClick={() => applySel("wait")} title="คงค้างรับเหมือนเดิม รอร้านส่งรอบหน้า" className="h-7 px-2.5 rounded-md bg-white text-slate-800 hover:bg-slate-100">รอรอบหน้า</button>
                          <button type="button" onClick={() => applySel("close")} title="ของไม่มาแล้ว — ปิดยอดบรรทัดเหล่านี้ในใบสั่งซื้อ (ทำตอนกด ยืนยัน + ออกเลข)" className="h-7 px-2.5 rounded-md bg-red-600 text-white hover:bg-red-700">ปิดยอด</button>
                          <button type="button" onClick={() => setSel([])} className="ml-auto h-7 px-2 rounded-md text-slate-300 hover:text-white">ล้างที่เลือก</button>
                        </div>
                      )}
                      {miss.length === 0 ? <div className="px-3 py-2 text-[11px] text-slate-400">— บิลนี้มีครบทุกรายการใน PO เดียวกัน —</div> : (
                        <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                          {miss.map((g) => {
                            const a = acts[g.key] ?? "wait";
                            const on = sel.has(g.key);
                            return (
                              <div key={g.key} className={`flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-1.5 text-xs ${on ? "bg-blue-50" : a === "close" ? "bg-red-50/40" : ""}`}>
                                {!ro && <input type="checkbox" checked={on} onChange={() => toggleSel(g.key)} aria-label={`เลือก ${g.item_name}`} className="w-4 h-4 shrink-0 accent-slate-700" />}
                                {g.image_url ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={g.image_url} alt="" className="w-7 h-7 rounded object-cover border border-slate-100 shrink-0" /> : <span className="w-7 h-7 rounded bg-slate-50 border border-slate-100 shrink-0" />}
                                <span className="font-mono text-[11px] text-slate-500 w-28 shrink-0 truncate max-md:hidden">{g.code || "—"}</span>
                                <span className="flex-1 min-w-0 max-md:min-w-[calc(100%-4.5rem)]" onClick={!ro ? () => toggleSel(g.key) : undefined}>
                                  <span className="block truncate text-slate-800" title={g.item_name}>{g.item_name}</span>
                                  <span className="md:hidden block truncate text-[11px] text-slate-500">{g.code || "—"} · {g.po_no} · ค้างรับ {n2(pendingReceiveOf(g))} {g.uom ?? ""}</span>
                                </span>
                                <span className="text-[11px] text-slate-500 shrink-0 max-md:hidden">{g.po_no} · ค้างรับ {n2(pendingReceiveOf(g))} {g.uom ?? ""}</span>
                                <div className="inline-flex rounded-md border border-slate-200 overflow-hidden shrink-0 max-md:ml-auto">
                                  <button type="button" disabled={ro} onClick={() => setAct(g.key, "wait")} title="คงค้างรับเหมือนเดิม รอร้านส่งรอบหน้า"
                                    className={`h-6 px-2 text-[11px] ${a === "wait" ? "bg-slate-700 text-white" : "bg-white text-slate-600 hover:bg-slate-50"} disabled:opacity-60`}>รอรอบหน้า</button>
                                  <button type="button" disabled={ro} onClick={() => setAct(g.key, "close")} title="ของไม่มาแล้ว — ปิดยอดบรรทัดนี้ในใบสั่งซื้อ (หน้าขอซื้อ/ใบสั่งผลิตจะกลับเป็น ต้องซื้อ) · ทำตอนกดใส่ลงใบ"
                                    className={`h-6 px-2 text-[11px] border-l border-slate-200 ${a === "close" ? "bg-red-600 text-white" : "bg-white text-slate-600 hover:bg-slate-50"} disabled:opacity-60`}>ปิดยอด</button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* ★ 2026-11-15 ท้ายบิล — ไม่มีปุ่ม "ใส่ลงใบ" แล้ว (ยืนยันแถวไหน ลงใบแถวนั้นทันที) · ตัวเลือกที่ใช้น้อยอยู่ในเมนู ⋯ */}
                {!readonly && (
                  <div className="flex items-center gap-2 flex-wrap px-3 py-2 border-t border-slate-100 bg-slate-50/60">
                    {(() => {
                      const left = undecidedCount(lines);
                      const outsideN = lines.filter((l) => l.decision === "confirmed" && !l.is_fee && !l.match_key && l.sku_pick && (l.voucher_line_ids ?? []).length > 0).length;
                      return (<>
                        <span className="text-xs text-slate-600">{left === 0 ? <span className="text-emerald-700">✓ ลงใบครบทุกแถวแล้ว ({lines.length})</span> : <>ลงใบแล้ว {decided}/{lines.length} แถว · <span className="text-amber-700">เหลือเช็ก {left}</span></>}</span>
                        {outsideN > 0 && (
                          <span className="text-xs text-amber-700" title="เปิดใบสั่งซื้อของร้านนี้ (วันที่บิล) ใส่รายการนอกใบสั่งซื้อ แล้วผูกให้ → รับของได้ · ใบสั่งผลิตรู้ว่าซื้อแล้ว · มีใบให้มาร์คจ่ายเงิน">
                            นอกใบสั่งซื้อ {outsideN} รายการ · <button type="button" onClick={() => backfillOutside(b.id)} disabled={applying.size > 0} className="text-blue-600 hover:underline disabled:opacity-50">เปิดใบสั่งซื้อย้อนหลังให้</button>
                          </span>
                        )}
                        <span className="flex-1" />
                        {/* ★ 2026-11-16 ปุ่ม "ยืนยันทุกแถวที่มั่นใจ" ย้ายไปหัวตาราง (ข้อ 5 · ถามก่อน) */}
                        <RowMenu label="⋯" title="ตัวเลือกบิลนี้" items={[
                          { label: "จับคู่ใหม่ (แถวที่ยังไม่ได้ยืนยัน)", onClick: () => void patch(b.id, "rematch") },
                          { label: "จำคู่ที่ยืนยันไว้ ครั้งหน้าจับให้เอง", checked: remember, onClick: () => setRemember((v) => !v) },
                          { label: "เติมชื่อจีนให้สินค้าที่ยังไม่มี", checked: fillCn, onClick: () => setFillCn((v) => !v), title: "ใช้ชื่อ + สเปกตามบิลร้านเป็นชื่อจีนของสินค้า — ไม่ทับชื่อที่มีอยู่แล้ว" },
                        ]} />
                      </>);
                    })()}
                    {msg[b.id] && <div className="basis-full text-[11px] text-red-600">{msg[b.id]}</div>}
                  </div>
                )}
              </div>
            );
          })}
          {/* ★ 2026-11-16 ข้อ 6: วิธีใช้คีย์บอร์ด (เฉพาะคอม) */}
          {!readonly && navRows.some((x) => !x.done) && (
            <div className="hidden md:block text-[11px] text-slate-400">แป้นพิมพ์: <b className="font-medium text-slate-500">↑ ↓</b> เลื่อนกรอบฟ้า · <b className="font-medium text-slate-500">Enter</b> = ยืนยันแถวที่มีกรอบ (ค่าใช้จ่าย = เป็นค่าใช้จ่าย · ยังไม่จับคู่ = เปิดเลือกจับคู่) แล้วไปแถวถัดไป · กดที่แถวเพื่อย้ายกรอบ</div>
          )}
          <ConfirmDialog open={!!nameAsk} onClose={() => setNameAsk(null)} onConfirm={() => { const a = nameAsk; setNameAsk(null); if (a) decide(a.billId, a.idx, "confirmed"); }}
            title="ชื่อในบิลกับสินค้าที่เลือกไม่เข้ากัน — ยืนยันไหม?"
            message={`บิลเขียนว่า: ${nameAsk?.bill ?? ""}\nจับคู่กับ: ${nameAsk?.prod ?? ""}\n\nถ้าจับคู่ผิด ตอนยืนยันใบ ราคาจะไปเขียนทับสินค้าตัวนั้นใน PO — กด ยกเลิก แล้วเลือกสินค้าใหม่`}
            confirmText="ถูกแล้ว ยืนยัน" cancelText="ยกเลิก · เลือกใหม่" variant="danger" />
          <ConfirmDialog open={!!highAsk} onClose={() => setHighAsk(null)} onConfirm={() => { const a = highAsk; setHighAsk(null); if (a) confirmHigh(a.billId); }}
            title={`ลงใบ ${highAsk?.n ?? 0} แถวที่ระบบมั่นใจ?`}
            message="ยืนยันทุกแถวที่จับคู่แล้วและระบบมั่นใจสูงในบิลนี้ — ลงใบสำคัญทันที (แถว ให้เช็ก และแถวที่ยังไม่จับคู่ ไม่รวม) · แก้ทีละแถวได้ภายหลังด้วยปุ่ม แก้"
            confirmText={`ลงใบ ${highAsk?.n ?? 0} แถว`} cancelText="ยกเลิก" />
          {/* ★ 2026-11-16 รวมทุกบิล (ข้อ 2) — ใบที่รวมหลายบิลร้าน เทียบกับกระดาษทั้งชุดได้ในบรรทัดเดียว */}
          {bills.length >= 2 && (() => {
            const all = bills.map((b) => { const ls = draft[b.id] ?? b.lines; return { t: billTotals(ls, b.total_amount, sums[b.id] ?? b.summary ?? null), thbSum: thb ? ls.reduce((a, l) => a + (l.decision === "skip" ? 0 : rowThb(l)?.total_thb ?? 0), 0) : 0 }; });
            const M = mergeBillTotals(all.map((x) => x.t));
            const thbAll = all.reduce((a, x) => a + x.thbSum, 0);
            const bad = all.filter((x) => x.t.check && !x.t.check.ok).length;
            return (
              <div className="border-2 border-slate-300 rounded-lg overflow-hidden">
                <div className="overflow-x-auto"><div className={minWCls} style={minWStyle}>
                  <div style={gridStyle} className={`${GRID} items-center px-3 py-2 bg-slate-100 text-slate-900`}>
                    <span className="max-md:hidden" />
                    <span className="min-w-0 text-sm font-semibold max-md:basis-full">รวมทุกบิล <span className="text-xs font-normal text-slate-500">{M.bills} บิล · {M.rows} แถว</span>
                      {bad > 0 ? <span className="ml-1.5 text-[11px] font-normal text-amber-700">⚠ ยอดไม่ตรงบิล {bad} ใบ</span> : all.every((x) => x.t.check?.ok) ? <span className="ml-1.5 text-[11px] font-normal text-emerald-700">✓ ตรงทุกบิล</span> : null}</span>
                    <span className="text-right text-xs font-semibold tabular-nums whitespace-nowrap">{billQtyText(M.qty)}</span>
                    <span className="max-md:hidden" />
                    <span className={`text-right text-xs tabular-nums text-red-500 ${M.discount > 0 ? "" : "max-md:hidden"}`}>{M.discount > 0 ? `−${n2(M.discount)}` : ""}</span>
                    <span className="text-right text-sm font-semibold tabular-nums max-md:ml-auto"><span className="md:hidden">¥</span>{n2(M.yuan)}</span>
                    {thb && <><span className="max-md:hidden" /><span className="text-right text-sm font-semibold tabular-nums"><span className="md:hidden">· ฿</span>{fmtB(thbAll)}</span></>}
                    <span className="max-md:hidden" />
                  </div>
                </div></div>
              </div>
            );
          })()}
          {/* ★ 2026-11-14 บันทึกร่างอัตโนมัติ — แถบสถานะกลาง (SaveBar mode auto · ถามก่อนปิด/รีโหลดถ้ายังไม่บันทึก) */}
          {!readonly && !hideSaveBar && bills.length > 0 && (
            <SaveBar mode="auto" dirty={auto.pending} saving={auto.saving} error={auto.err} savedAt={auto.at} onSave={() => void flushSave()} note="บิลจากร้าน — แก้/ย้าย/ลบแถว ระบบเก็บร่างให้เองใน 2 วิ" />
          )}
        </div>
      )}

      {/* ป๊อปเลือกจับคู่เอง 3 แท็บ: ① PO ร้านนี้ · ② PO ร้านอื่น (ย้าย PO มา / ใช้แค่รหัส) · ③ สินค้าทั้งหมด (นอกใบสั่งซื้อ) */}
      {pickFor && pickLine && (
        <ERPModal open onClose={closePick} size="lg" storageKey="pv-seller-bill-pick"
          title={pickFor.idx < 0 ? "เพิ่มรายการเอง — เลือกสินค้า" : `เลือกจับคู่: ${pickLine.name_cn ?? ""} ${pickLine.spec_cn ?? ""}`.trim()}
          description={pickFor.idx < 0 ? "เลือกจาก PO ร้านนี้ (ได้จำนวนที่ค้าง + ราคา PO) หรือสินค้าทั้งหมด — แก้จำนวน/ราคาต่อในแถวได้" : `${[pickLine.name_th, pickLine.spec_th].filter(Boolean).join(" ")} · ${n2(pickLine.qty)} × ¥${n2(pickLine.unit_price, 4)}`}
          footer={<button onClick={closePick} className="px-4 h-9 text-sm border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50">ปิด</button>}>
          <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden text-xs mb-2">
            {([["this", `① PO ร้านนี้ (${groups.length})`], ["other", `② PO ร้านอื่น${otherGroups ? ` (${otherGroups.length})` : ""}`], ["sku", "③ สินค้าทั้งหมด"]] as [PickTab, string][]).map(([k, label], n) => (
              <button key={k} type="button" onClick={() => { setPickTab(k); setPickAsk(null); }} className={`h-8 px-3 ${n > 0 ? "border-l border-slate-200" : ""} ${pickTab === k ? "bg-blue-600 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}>{label}</button>
            ))}
          </div>
          <p className="text-[11px] text-slate-500 mb-2">
            {pickTab === "this" ? "ใบสั่งซื้อที่ยังค้างของร้านนี้ (แบบเดิม)"
              : pickTab === "other" ? "ใบสั่งซื้อที่ยังค้างของร้านอื่น (สกุลเดียวกับใบนี้) — เลือกแล้วระบบถามว่าจะย้าย PO มาร้านนี้ หรือใช้แค่รหัสสินค้า"
              : "สินค้าทุกตัวในคลัง — ผูกรหัสสินค้าอย่างเดียว ไม่มีใบสั่งซื้อ (เปิด PO ย้อนหลังให้ได้ตอนใส่ลงใบ)"}
          </p>
          {pickTab === "sku" ? (
            <div className="space-y-2">
              <SkuPicker value={pickSku} onChange={(v) => setPickSku(v)} placeholder="ค้นรหัส / ชื่อสินค้า…" />
              {pickSku && (
                <div className="flex items-center gap-2 flex-wrap border border-slate-200 rounded-lg px-3 py-2">
                  <span className="font-mono text-xs text-slate-500">{pickSku.code}</span><span className="text-sm text-slate-800">{pickSku.name}</span>
                  <span className={CHIP_WARN}>นอกใบสั่งซื้อ</span>
                  <button type="button" onClick={() => chooseSku({ id: pickSku.id, code: pickSku.code, name: pickSku.name, uom: pickSku.uom_name ?? null })} className="ml-auto h-8 px-3 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700">ใช้สินค้านี้</button>
                </div>
              )}
            </div>
          ) : (
            <>
              <input autoFocus value={pickQ} onChange={(e) => setPickQ(e.target.value)} placeholder={pickTab === "other" ? "ค้นรหัส ชื่อ เลข PO หรือชื่อร้าน" : "ค้นรหัส ชื่อไทย/จีน หรือเลข PO"} className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg mb-2" />
              {pickTab === "other" && otherGroups == null && <div className="text-xs text-slate-400 py-3 text-center">กำลังโหลดใบสั่งซื้อร้านอื่น…</div>}
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-[50vh] overflow-y-auto">
                {pickList.map((g) => {
                  const on = pickLine.match_key === g.key || pickAsk?.key === g.key;
                  return (
                    <button key={g.key} onClick={() => (pickTab === "other" ? setPickAsk(g) : choose(g))} className={`w-full text-left flex items-center gap-2 px-3 py-2 text-sm ${on ? "bg-blue-50" : "hover:bg-slate-50"}`}>
                      <span className="w-9 h-9 rounded bg-slate-50 border border-slate-100 overflow-hidden shrink-0 flex items-center justify-center">{g.image_url ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={g.image_url} alt="" className="w-full h-full object-cover" /> : <span className="text-slate-300 text-xs">—</span>}</span>
                      <span className="font-mono text-xs text-slate-500 w-28 shrink-0 truncate">{g.code || "—"}</span>
                      <span className="flex-1 min-w-0"><span className="block truncate text-slate-800">{g.item_name}{g.name_cn && <span className="ml-1 text-slate-400">· {g.name_cn}</span>}</span><span className="block text-[11px] text-slate-400">{g.po_no}{pickTab === "other" && g.partner_name ? ` · ${g.partner_name}` : ""}{g.order_date ? ` · ${formatDate(g.order_date)}` : ""}{g.lines.length > 1 ? ` · ${g.lines.length} บรรทัด` : ""}{g.in_voucher ? " · อยู่ในใบนี้แล้ว" : ""}</span></span>
                      <span className="text-xs text-slate-500 tabular-nums shrink-0 w-20 text-right">ค้าง {n2(g.remaining)}</span>
                      <span className="text-xs text-slate-700 tabular-nums shrink-0 w-16 text-right">{g.unit_price != null ? `¥${n2(g.unit_price, 4)}` : "—"}</span>
                    </button>
                  );
                })}
                {pickList.length === 0 && (pickTab !== "other" || otherGroups != null) && <div className="px-3 py-6 text-center text-xs text-slate-400">ไม่พบ ลองค้นคำอื่น หรือดูแท็บอื่น</div>}
              </div>
              {/* ② เลือก PO ร้านอื่นแล้ว → ถามวิธี (ผูกเฉย ๆ ราคา/การจ่ายเงินจะไปลงร้านนั้น) */}
              {pickTab === "other" && pickAsk && (
                <div className="mt-3 border border-amber-200 bg-amber-50/50 rounded-lg p-3 space-y-2">
                  <div className="text-xs text-slate-700"><span className={CHIP_WARN}>ใบสั่งซื้อนี้เป็นของ {pickAsk.partner_name ?? "ร้านอื่น"}</span> <span className="ml-1">ถ้าผูกเฉย ๆ ราคาและการจ่ายเงินจะไปลงร้านนั้น ไม่ใช่ร้านในบิล — เลือกวิธี:</span></div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button type="button" disabled={!!pickAsk.po_locked || !voucher?.seller_name} onClick={() => chooseMove(pickAsk)} title={pickAsk.po_locked ? `ย้ายไม่ได้ — ${pickAsk.po_locked}` : `ทั้งใบ ${pickAsk.po_no} เปลี่ยนร้านเป็น ${voucher?.seller_name ?? "ร้านนี้"} (ตัวแก้ใบสั่งซื้อกลาง · ลงประวัติ) ตอนกดใส่ลงใบ`}
                      className="h-8 px-3 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40">ย้าย {pickAsk.po_no} มาเป็นร้านนี้ (แนะนำ)</button>
                    <button type="button" disabled={!pickAsk.item_sku_id} onClick={() => pickAsk.item_sku_id && chooseSku({ id: pickAsk.item_sku_id, code: pickAsk.code, name: pickAsk.item_name, uom: pickAsk.uom })} title={pickAsk.item_sku_id ? "ผูกรหัสสินค้าอย่างเดียว ไม่แตะใบสั่งซื้อของร้านนั้น" : "บรรทัดนี้ไม่มีรหัสสินค้า — ใช้แท็บ สินค้าทั้งหมด แทน"}
                      className="h-8 px-3 text-xs rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40">ใช้แค่รหัสสินค้า ไม่ผูก PO</button>
                  </div>
                  {pickAsk.po_locked && <div className="text-[11px] text-red-600">ย้าย PO ไม่ได้ — {pickAsk.po_locked} (กันข้อมูลการเงิน/สต๊อกผิดร้าน)</div>}
                </div>
              )}
            </>
          )}
        </ERPModal>
      )}

      {/* ยืนยันก่อนแก้ใบสั่งซื้อ (ลดจำนวนตามบิล / ปิดยอดของที่ไม่มา) */}
      <ConfirmDialog open={!!poPlan}
        onClose={() => { const p = poPlan; setPoPlan(null); if (p?.rids) setLines(p.billId, (ls) => ls.map((l) => (l.rid && p.rids!.includes(l.rid) ? { ...l, decision: null } : l))); }}
        variant={poPlan?.closeLabels.length ? "danger" : "default"} loading={!!poPlan && busy === poPlan.billId}
        onConfirm={() => {
          const p = poPlan; setPoPlan(null); if (!p) return;
          // ★ 2026-11-15 ยืนยันแถวที่เลือก PO ร้านอื่น → ย้าย PO ก่อน แล้วลงใบแถวนั้น
          if (p.rids) void (async () => { const err = await runMoves(p); if (err) { toast.error(err); setLines(p.billId, (ls) => ls.map((l) => (l.rid && p.rids!.includes(l.rid) ? { ...l, decision: null } : l))); return; } await load(); await applyRows(p.billId, p.rids!, p.lines ?? draftRef.current[p.billId] ?? []); })();
          else void patch(p.billId, "apply", p);
        }}
        title={poPlan?.rids ? "ย้ายใบสั่งซื้อมาเป็นร้านนี้?" : "ใส่ลงใบสำคัญ + แก้ใบสั่งซื้อ?"} confirmText="ยืนยัน"
        message={poPlan && (
          <div className="space-y-2 text-[13px]">
            {poPlan.moves.length > 0 && <div><b className="font-medium text-blue-700">ย้ายใบสั่งซื้อมาเป็นร้านนี้ ({poPlan.moves.length})</b><ul className="list-disc pl-5 text-slate-600">{poPlan.moves.map((m) => <li key={m.po_id}>{m.po_no}{m.from_name ? ` (จาก ${m.from_name})` : ""} → {voucher?.seller_name ?? "ร้านนี้"}</li>)}</ul></div>}
            {poPlan.reduceLabels.length > 0 && <div><b className="font-medium text-slate-700">ลดจำนวนใน PO ตามบิล ({poPlan.reduceLabels.length})</b><ul className="list-disc pl-5 text-slate-600">{poPlan.reduceLabels.map((t) => <li key={t}>{t}</li>)}</ul></div>}
            {poPlan.closeLabels.length > 0 && <div><b className="font-medium text-red-700">ปิดยอด — ของไม่มาแล้ว ({poPlan.closeLabels.length})</b><ul className="list-disc pl-5 text-slate-600">{poPlan.closeLabels.map((t) => <li key={t}>{t}</li>)}</ul></div>}
            {poPlan.reduceLabels.length + poPlan.closeLabels.length > 0 && <p className="text-[11px] text-slate-500">ของที่ปิดยอด หน้าขอซื้อ / ใบสั่งผลิตจะกลับเป็น &quot;ต้องซื้อ&quot; เอง · ของที่รับเข้าแล้วไม่ถูกแตะ · ลงประวัติทุกบรรทัด</p>}
            {poPlan.moves.length > 0 && <p className="text-[11px] text-slate-500">ย้ายร้านทั้งใบ (ราคา/การจ่ายเงินของใบนั้นจะไปอยู่ที่ร้านนี้) · ย้ายก่อน แล้วค่อยใส่ลงใบ · ลงประวัติใบสั่งซื้อ</p>}
          </div>
        )} />

      <ConfirmDialog open={!!delBill} onClose={() => setDelBill(null)} onConfirm={() => void removeBill()} variant="danger" loading={!!delBill && busy === delBill.id}
        title="ถอดบิลร้านนี้?" message="ผลที่ AI อ่านและการจับคู่ของบิลนี้จะหายไป · รายการที่ใส่ลงใบสำคัญแล้วยังอยู่ (ลบได้ที่ตารางรายการ)" confirmText="ถอดบิล" />
    </div>
  );
}
