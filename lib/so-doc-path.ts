/**
 * เส้นทางเอกสารของใบสั่งขาย 6 ขั้น — ตัวคิดกลาง (pure · ใช้ได้ทั้งหน้าเว็บและ server · เทสต์ lib/__tests__/so-doc-path.test.ts)
 * เจ้าของเลือก 2026-12-11: เสนอราคา → สั่งขาย → สั่งผลิต → ซื้อวัตถุดิบ → ส่งของ → วางบิล/ใบขาย
 *
 * สีต่อขั้น: เสร็จ (เขียว) · กำลังทำ (ส้ม) · ติดปัญหา (แดง) · ยังไม่ถึง (เทา) · ข้าม (เทาเส้นประ — เช่นไม่ได้มาจากใบเสนอราคา)
 *   ขั้นที่ทำครบ = เสร็จ · ขั้นแรกที่ยังไม่ครบ = กำลังทำ (เลยกำหนดส่งแล้ว = ติดปัญหา) · ขั้นหลังจากนั้นที่เริ่มไปบางส่วน = กำลังทำ · ที่เหลือ = ยังไม่ถึง
 *   stuck = ขั้นแรกที่ยังไม่ครบ (ตัวกรอง "ค้างอยู่ขั้นไหน") · ครบทุกขั้น = "done"
 *
 * ข้อเท็จจริงมาจาก lib/so-doc-path-server (ไม่คิดกติกาเองซ้ำ):
 *   ใบเสนอราคา = so_orders.quote_id + so_order_lines.quote_id · สั่งผลิต/ส่งของ = app/api/so-orders/ship-lines (lib/mo-so-rule)
 *   วัตถุดิบ = lib/customer-portal/status-materials (lib/mo-material-status + mo-material-stage ตัวเดียวกับหน้าขอซื้อ/บอร์ดจ่ายงาน)
 *   ใบขาย = so_orders.invoice_so_id · so_delivery_rounds.invoice_so_id · mo_sales_links.sale_id · วางบิล = ใบวางบิลที่มีใบขายนั้น หรือ payment_status
 * ใครใช้: GET /api/so-orders/path · components/so-doc-path (แถบในตาราง /sales/orders · แผงในใบ · ลิ้นชักแดชบอร์ดผลิต)
 */

export type DocStageKey = "quote" | "so" | "mo" | "material" | "ship" | "bill";
export type DocStageState = "done" | "now" | "problem" | "todo" | "skip";

export const DOC_STAGES: { key: DocStageKey; label: string; label_en: string }[] = [
  { key: "quote", label: "เสนอราคา", label_en: "Quotation" },
  { key: "so", label: "สั่งขาย", label_en: "Sales order" },
  { key: "mo", label: "สั่งผลิต", label_en: "Production" },
  { key: "material", label: "ซื้อวัตถุดิบ", label_en: "Materials" },
  { key: "ship", label: "ส่งของ", label_en: "Delivery" },
  { key: "bill", label: "วางบิล/ใบขาย", label_en: "Invoice / billing" },
];

export const DOC_STATE_LABEL: Record<DocStageState, { th: string; en: string }> = {
  done: { th: "เสร็จ", en: "Done" },
  now: { th: "กำลังทำ", en: "In progress" },
  problem: { th: "ติดปัญหา", en: "Problem" },
  todo: { th: "ยังไม่ถึง", en: "Not yet" },
  skip: { th: "ข้าม", en: "Skipped" },
};

export type DocRef = { id: string; no: string; href: string | null; status?: string | null };
export type DocStage = { key: DocStageKey; state: DocStageState; note: string; note_en: string; refs: DocRef[] };
export type DocPath = { order_id: string; stages: DocStage[]; stuck: DocStageKey | "done" | "cancelled" };

/** ข้อเท็จจริงของใบ 1 ใบ (server รวบรวมมาให้) */
export type DocPathFacts = {
  order_id: string;
  status: string;                       // confirmed / shipped / cancelled
  merged_into_no: string | null;        // ใบนี้ถูกรวมเข้าใบอื่น
  due_date: string | null;
  today: string;                        // YYYY-MM-DD (เวลาไทย)
  payment_status: string | null;        // unbilled / billed / paid
  quotes: DocRef[];
  lines: number; lines_with_mo: number;
  mos: DocRef[]; mos_done: number;
  mat_mos: number; mat_waiting: number; mat_eta: string | null;   // ใบสั่งผลิตที่ยังต้องดูวัตถุดิบ / ยังรอของ / วันของเข้าครบ
  ordered: number; shipped: number;
  invoices: DocRef[];
  bills: DocRef[];
};

type Raw = { done: boolean; started: boolean; skip?: boolean; problem?: string | null; problem_en?: string | null; note: string; note_en: string; refs: DocRef[] };

const fmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString("th-TH");

export function computeDocPath(f: DocPathFacts): DocPath {
  const late = !!f.due_date && f.due_date.slice(0, 10) < f.today;
  const shippedAll = f.status === "shipped" || (f.ordered > 0 && f.shipped >= f.ordered - 0.0001);
  const raw: Record<DocStageKey, Raw> = {
    quote: f.quotes.length
      ? { done: true, started: true, note: `มาจาก ${f.quotes.map((q) => q.no).join(", ")}`, note_en: `From ${f.quotes.map((q) => q.no).join(", ")}`, refs: f.quotes }
      : { done: false, started: false, skip: true, note: "ไม่ได้มาจากใบเสนอราคา", note_en: "Not from a quotation", refs: [] },
    so: f.status === "cancelled"
      ? { done: false, started: true, problem: f.merged_into_no ? `รวมเข้า ${f.merged_into_no}` : "ยกเลิกแล้ว", problem_en: f.merged_into_no ? `Merged into ${f.merged_into_no}` : "Cancelled", note: "", note_en: "", refs: [] }
      : { done: true, started: true, note: f.due_date ? `กำหนดส่ง ${f.due_date.slice(0, 10)}` : "ยังไม่ใส่กำหนดส่ง", note_en: f.due_date ? `Due ${f.due_date.slice(0, 10)}` : "No due date yet", refs: [] },
    mo: (() => {
      if (f.lines > 0 && f.lines_with_mo >= f.lines) return { done: true, started: true, note: `เปิดครบ ${f.mos.length} ใบ${f.mos_done ? ` · เสร็จ ${f.mos_done}` : ""}`, note_en: `${f.mos.length} opened${f.mos_done ? ` · ${f.mos_done} done` : ""}`, refs: f.mos };
      if (shippedAll && f.lines_with_mo === 0) return { done: true, started: true, note: "ส่งจากของในสต็อก ไม่ต้องผลิต", note_en: "Shipped from stock", refs: [] };
      if (f.lines_with_mo > 0) return { done: false, started: true, note: `เปิดแล้ว ${f.lines_with_mo}/${f.lines} รายการ`, note_en: `${f.lines_with_mo}/${f.lines} lines opened`, refs: f.mos };
      return { done: false, started: false, note: "ยังไม่เปิดใบสั่งผลิต", note_en: "No production order yet", refs: [] };
    })(),
    material: (() => {
      if (f.mos.length === 0) return shippedAll
        ? { done: true, started: true, note: "ไม่ต้องซื้อ", note_en: "Not needed", refs: [] }
        : { done: false, started: false, note: "รอเปิดใบสั่งผลิตก่อน", note_en: "Open production first", refs: [] };
      if (f.mat_waiting === 0) return { done: true, started: true, note: "วัตถุดิบพร้อม", note_en: "Materials ready", refs: [] };
      const etaLate = !!f.mat_eta && !!f.due_date && f.mat_eta.slice(0, 10) > f.due_date.slice(0, 10);
      return { done: false, started: true, refs: [],
        note: `รอของ ${f.mat_waiting}/${f.mat_mos} ใบ${f.mat_eta ? ` · ครบราว ${f.mat_eta.slice(0, 10)}` : ""}`,
        note_en: `Waiting ${f.mat_waiting}/${f.mat_mos}${f.mat_eta ? ` · ETA ${f.mat_eta.slice(0, 10)}` : ""}`,
        problem: etaLate ? `ของเข้าหลังกำหนดส่ง (${f.mat_eta!.slice(0, 10)})` : null, problem_en: etaLate ? `Materials arrive after due (${f.mat_eta!.slice(0, 10)})` : null };
    })(),
    ship: shippedAll
      ? { done: true, started: true, note: `ส่งครบ ${fmt(f.ordered)} ชิ้น`, note_en: `All ${fmt(f.ordered)} shipped`, refs: [] }
      : { done: false, started: f.shipped > 0, note: `ส่งแล้ว ${fmt(f.shipped)}/${fmt(f.ordered)} ชิ้น`, note_en: `Shipped ${fmt(f.shipped)}/${fmt(f.ordered)}`, refs: [] },
    bill: (() => {
      const billed = f.bills.length > 0 || f.payment_status === "billed" || f.payment_status === "paid";
      if (billed && shippedAll) return { done: true, started: true, note: f.payment_status === "paid" ? "ชำระแล้ว" : "วางบิลแล้ว", note_en: f.payment_status === "paid" ? "Paid" : "Billed", refs: [...f.invoices, ...f.bills] };
      if (f.invoices.length || billed) return { done: false, started: true, note: billed ? "วางบิลบางส่วน" : `ออกใบขายแล้ว ${f.invoices.length} ใบ · ยังไม่วางบิล`, note_en: billed ? "Partly billed" : `${f.invoices.length} invoice(s) · not billed yet`, refs: [...f.invoices, ...f.bills] };
      return { done: false, started: false, note: "ยังไม่ออกใบขาย", note_en: "No invoice yet", refs: [] };
    })(),
  };

  let firstOpen: DocStageKey | null = null;
  const stages: DocStage[] = DOC_STAGES.map(({ key }) => {
    const r = raw[key];
    let state: DocStageState;
    if (r.skip) state = "skip";
    else if (r.done) state = "done";
    else if (r.problem) state = "problem";
    else if (!firstOpen) state = late ? "problem" : "now";
    else state = r.started ? "now" : "todo";
    if (!r.skip && !r.done && !firstOpen) firstOpen = key;
    const lateNote = state === "problem" && !r.problem && late;
    return { key, state, refs: r.refs,
      note: r.problem ?? (lateNote ? `${r.note} · เลยกำหนดส่ง` : r.note),
      note_en: r.problem_en ?? (lateNote ? `${r.note_en} · overdue` : r.note_en) };
  });
  const stuck: DocPath["stuck"] = f.status === "cancelled" ? "cancelled" : (firstOpen ?? "done");
  return { order_id: f.order_id, stages, stuck };
}

/** ตัวกรอง "ค้างอยู่ขั้นไหน" (หน้ารายการ) */
export const DOC_STUCK_FILTERS: { key: DocPath["stuck"]; label: string; label_en: string }[] = [
  { key: "mo", label: "ค้างสั่งผลิต", label_en: "Stuck: production" },
  { key: "material", label: "ค้างวัตถุดิบ", label_en: "Stuck: materials" },
  { key: "ship", label: "ค้างส่งของ", label_en: "Stuck: delivery" },
  { key: "bill", label: "ค้างวางบิล", label_en: "Stuck: billing" },
  { key: "done", label: "ครบทุกขั้น", label_en: "All done" },
];
