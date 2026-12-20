/**
 * 📊 สถานะแผนก (ของกลาง · ใช้ได้ทั้งเบราว์เซอร์และเซิร์ฟเวอร์) — "เช็คสถานะ…" ทุกแผนก
 *   หน้าเว็บ = /status/<แผนก>  ·  API = GET /api/dept-status/<แผนก>  ·  Claude = open_dashboard / department_summary
 *   ทั้ง 3 ทางใช้ข้อมูลก้อนเดียวกัน (DeptSummary) จาก lib/dept-status-server → ตัวเลขบนจอ = ตัวเลขที่ Claude ตอบ
 *
 * การ์ด 1 ใบ = 1 หน้าในเมนูของแผนก (อ่านเมนูจริงจาก erp_menu_items ตาม app_keys ด้านล่าง — เพิ่ม/ย้ายเมนูแล้วหน้านี้ตามเอง)
 *   หน้าไหนมี "ตัวอ่านสถานะ" (lib/dept-status-sources-server) → การ์ดมีตัวเลข + รายการ (เลยกำหนดก่อน)
 *   หน้าไหนยังไม่มี → การ์ดลิงก์เปิดหน้า (เติมตัวอ่านทีละหน้าได้ ไม่ต้องแก้หน้าจอ)
 * คู่มือ docs/dept-status.md
 */

export type DeptKey =
  | "design" | "production" | "production-wip" | "qc" | "sales" | "stock" | "purchasing" | "accounting" | "hr" | "content";

export type DeptDef = {
  key: DeptKey;
  label: string;          // ชื่อแผนก (ไทย)
  en: string;             // ชื่ออังกฤษ (ให้ AI จับคู่คำพูด)
  icon: string;           // i:<key> ของระบบไอคอนกลาง
  appKeys: string[];      // แอปในเมนูที่นับเป็นแผนกนี้ (erp_menu_items.app_keys)
  words: string[];        // คำที่คนพูดถึงแผนกนี้ (ไทย/อังกฤษ) — ใช้แปลงคำพูดเป็นแผนก
  /** หน้าที่เปิดแทนหน้าสถานะกลาง (เช่น กระดาน WIP) — ไม่มี = /status/<key> */
  page?: string;
};

export const DEPARTMENTS: DeptDef[] = [
  { key: "design", label: "ออกแบบ", en: "Design", icon: "i:palette", appKeys: ["design"], words: ["ออกแบบ", "ดีไซน์", "design", "ใบงานออกแบบ"] },
  { key: "production", label: "ผลิต", en: "Production", icon: "i:building-factory-2", appKeys: ["production", "dispatch"], words: ["ผลิต", "โรงงาน", "จ่ายงาน", "production", "factory", "mo"] },
  { key: "production-wip", label: "ทีมโปรดักชัน (งาน WIP)", en: "Production team (WIP tasks)", icon: "i:checklist", appKeys: [], words: ["ทีมโปรดักชัน", "งาน wip", "wip", "งานทีม", "task"], page: "/tasks" },
  { key: "qc", label: "QC", en: "QC", icon: "i:shield-check", appKeys: ["qc"], words: ["qc", "คิวซี", "ตรวจคุณภาพ", "ของเสีย"] },
  { key: "sales", label: "ขาย", en: "Sales", icon: "i:shopping-cart", appKeys: ["sales", "marketplace"], words: ["ขาย", "ยอดขาย", "ออเดอร์", "sales", "order"] },
  { key: "stock", label: "สต๊อก / คลัง", en: "Stock & warehouse", icon: "i:building-warehouse", appKeys: ["inventory"], words: ["สต๊อก", "สต็อก", "คลัง", "โกดัง", "stock", "inventory", "warehouse"] },
  { key: "purchasing", label: "จัดซื้อ", en: "Purchasing", icon: "i:truck", appKeys: ["purchasing"], words: ["จัดซื้อ", "สั่งซื้อ", "po", "pr", "purchasing", "purchase"] },
  { key: "accounting", label: "บัญชี / การเงิน", en: "Accounting", icon: "i:calculator", appKeys: ["cashflow", "loan-od"], words: ["บัญชี", "การเงิน", "เงินสด", "accounting", "finance", "cash"] },
  { key: "hr", label: "บุคคล / เงินเดือน", en: "HR & payroll", icon: "i:users", appKeys: ["payroll"], words: ["บุคคล", "เงินเดือน", "พนักงาน", "hr", "payroll"] },
  { key: "content", label: "คอนเทนต์", en: "Content", icon: "i:photo", appKeys: ["tasks"], words: ["คอนเทนต์", "content", "โพสต์", "ปฏิทินคอนเทนต์", "อัลบั้ม"] },
];

export const DEPT_KEYS = DEPARTMENTS.map((d) => d.key);
export const deptByKey = (k: string): DeptDef | undefined => DEPARTMENTS.find((d) => d.key === k);

/** แปลงคำพูด/คำพิมพ์ ("งานแผนกออกแบบ", "production", "ผลิต") เป็นแผนก — ไม่เจอ = undefined */
export function resolveDept(input: string): DeptDef | undefined {
  const s = String(input ?? "").trim().toLowerCase();
  if (!s) return undefined;
  const exact = DEPARTMENTS.find((d) => d.key === s);
  if (exact) return exact;
  // คำยาวสุดที่เจอในข้อความ ชนะ (กัน "ผลิต" ไปชน "ทีมโปรดักชัน")
  let best: { d: DeptDef; len: number } | undefined;
  for (const d of DEPARTMENTS) for (const w of [d.label.toLowerCase(), d.en.toLowerCase(), ...d.words]) {
    if (w && s.includes(w) && (!best || w.length > best.len)) best = { d, len: w.length };
  }
  return best?.d;
}

/** ที่อยู่หน้าสถานะของแผนก (path ภายใน — ใส่ origin ที่ผู้เรียก) */
export const deptPagePath = (d: DeptDef) => d.page ?? `/status/${d.key}`;

// ── รูปข้อมูล ──────────────────────────────────────────────

export type StatusTone = "neutral" | "info" | "warning" | "success" | "danger" | "muted";

/** 1 แถวในการ์ด (ใบงาน / MO / PO …) — กฎสเปก: คนทำ · สถานะ · กำหนด · เลยกี่วัน · คืบหน้า · ลิงก์ */
export type StatusRow = {
  id: string;
  code: string | null;
  title: string;
  owner: string | null;         // คนทำ/ผู้รับผิดชอบ (ไม่มีช่องคนทำ = ผู้สร้าง — ownerKind บอก)
  /** ค่าเดิมของช่องที่ปุ่มตั้งกำหนดส่งแก้ (ถ้าต่างจาก due ที่โชว์) — ใช้ตอนย้อนกลับ */
  editDue?: string | null;
  status: string;               // ป้ายสถานะ (ไทย)
  statusKey: string;
  tone: StatusTone;
  due: string | null;           // YYYY-MM-DD
  daysOverdue: number | null;   // >0 = เลยกำหนดกี่วัน · 0 = ครบวันนี้ · <0 = เหลืออีกกี่วัน · null = ไม่มีกำหนด
  progress: number | null;      // 0-100
  href: string;                 // path ภายใน
  brand?: string | null;
  /** บรรทัดอธิบายสั้น ๆ ใต้ชื่อ (เช่น MO: ต้องซื้อ x · รอของ y) */
  note?: string | null;
  /** รหัสสินค้าของงานนี้ (ถ้ามี) — ทีวีใช้หารูปสินค้า */
  sku?: string | null;
  /** จำนวน (ชิ้น) ของงานนี้ ถ้ามี — ทีวีปฏิทินโชว์คู่รูป */
  qty?: number | null;
  /** R2 key รูปสินค้า (เติมเฉพาะข้อมูลที่ส่งให้ทีวี · lib/tv-dashboard-server) */
  image?: string | null;
  /** ประเภทงาน (เฉพาะงาน WIP: erp_creative_tasks.task_type → ป้ายจาก erp_creative_options kind=task_type) — ทีวีใช้โชว์ชิป/จุดสี */
  jobType?: { key: string; label: string } | null;
  /** สีกรอบบนปฏิทินทีวี (เจ้าของเลือก 2026-12-20 · เหมือนปฏิทินหน้า QC): qc = อยู่ QC แล้ว (เขียวน้ำทะเล) · worker = ยังอยู่ที่ช่าง (ส้ม) · late = เลยนัด (แดง) */
  calMark?: "qc" | "worker" | "late" | null;
  /** วันที่ของแถวนี้เป็นวันแบบไหน — กล่องปฏิทินเลือกได้ (TvWidget.calDate) · ไม่มี = ใช้ทุกแถว */
  calKind?: "customer" | "worker" | null;
};

export type StatusCount = { key: string; label: string; n: number; tone: StatusTone };

export type StatusCard = {
  key: string;                  // = href ของหน้าในเมนู
  label: string;
  href: string;
  section: string | null;
  hasData: boolean;             // false = การ์ดลิงก์ (ยังไม่มีตัวอ่านสถานะ)
  counts: StatusCount[];        // ตัวเลขต่อสถานะ
  rows: StatusRow[];            // เรียง เลยกำหนดก่อน → ใกล้ครบ → ไม่มีกำหนด
  totalRows: number;            // จำนวนจริงทั้งหมด (rows อาจถูกตัดตอนส่งให้ AI)
  overdue: number;
  noDue: number;
  ownerKind?: "assignee" | "creator";
  /** ช่องที่แก้ได้จากหน้านี้ (ตอนนี้: ตั้งกำหนดส่งหลายใบ) */
  bulkDue?: BulkDue;
  /** false = ไม่นับในตัวเลขรวมของแผนก (การ์ดนี้เป็นอีกมุมมองของงานที่การ์ดอื่นนับแล้ว) */
  inTotals?: boolean;
  note?: string | null;
  error?: string | null;
};

/** วิธีตั้งกำหนดส่งหลายใบผ่านทางแก้เดิมของหน้านั้น (ลง audit ที่ API เอง)
 *  api มี {id} = ใส่ id ใน path · idInBody = ส่ง { id } ใน body · extra = ค่าที่ส่งเพิ่มทุกครั้ง · perm = สิทธิ์ที่ต้องมี (ค่าเริ่มต้น products.edit)
 *  items = API รับเป็นรายการ เช่น { items: [{ order_id, due_date }] } → { key: "items", idField: "order_id" } */
export type BulkDue = { api: string; field: string; method?: "PATCH" | "POST"; idInBody?: boolean; items?: { key: string; idField: string }; extra?: Record<string, unknown>; perm?: string };

/** body + url ของการตั้งกำหนดส่ง 1 ใบ */
export function bulkDueRequest(b: BulkDue, id: string, value: string | null): { url: string; init: { method: string; body: string } } {
  const body: Record<string, unknown> = b.items
    ? { ...(b.extra ?? {}), [b.items.key]: [{ [b.items.idField]: id, [b.field]: value }] }
    : { ...(b.extra ?? {}), [b.field]: value };
  if (b.idInBody) body.id = id;
  return { url: b.api.replace("{id}", encodeURIComponent(id)), init: { method: b.method ?? "PATCH", body: JSON.stringify(body) } };
}

export type DeptSummary = {
  dept: DeptKey;
  label: string;
  icon: string;
  path: string;                 // หน้าเว็บ (path)
  generatedAt: string;
  totals: { cards: number; withData: number; open: number; overdue: number; noDue: number };
  cards: StatusCard[];
};

// ── ตัวช่วยคำนวณ (pure · มีเทสต์) ─────────────────────────

/** วันนี้ตามเวลาไทย YYYY-MM-DD */
export const bkkToday = (now = Date.now()) => new Date(now + 7 * 3600000).toISOString().slice(0, 10);

/** เลยกำหนดกี่วัน (วันตามปฏิทินไทย) · ไม่มีกำหนด = null */
export function daysOverdue(due: string | null | undefined, today = bkkToday()): number | null {
  if (!due) return null;
  const d = Date.parse(`${String(due).slice(0, 10)}T00:00:00Z`);
  const t = Date.parse(`${today}T00:00:00Z`);
  if (!Number.isFinite(d) || !Number.isFinite(t)) return null;
  return Math.round((t - d) / 86400000);
}

/** เรียงแถว: เลยกำหนดมากสุดก่อน → ใกล้ครบ → ไม่มีกำหนดไว้ท้าย */
export function sortRows(rows: StatusRow[]): StatusRow[] {
  return [...rows].sort((a, b) => {
    const ao = a.daysOverdue, bo = b.daysOverdue;
    if (ao === null && bo === null) return (a.code ?? "").localeCompare(b.code ?? "");
    if (ao === null) return 1;
    if (bo === null) return -1;
    return bo - ao;
  });
}

/**
 * ความคืบหน้าจากขั้นสถานะ (เจ้าของเลือก 2026-12-06 ข้อ 2: ไม่ต้องกรอกเพิ่ม)
 *   ขั้นที่ยังไม่จบเรียงตาม sort_order → ขั้นแรก 15% … ขั้นท้าย 85% · จบแล้ว 100% · ยกเลิก = null
 */
export function stageProgress(statusKey: string, openStates: string[], terminal: { key: string; done: boolean }[]): number | null {
  const t = terminal.find((x) => x.key === statusKey);
  if (t) return t.done ? 100 : null;
  const i = openStates.indexOf(statusKey);
  if (i < 0) return null;
  if (openStates.length === 1) return 50;
  return Math.round(15 + (70 * i) / (openStates.length - 1));
}

// สถานะ "จบดี" (นับ 100%) — ขั้นจบที่เหลือ = ยกเลิก/ปิดทิ้ง (ไม่มี %)
const DONE_HINT = /(sku_created|done|complete|finished|closed|state_9|state_8)/;

/** คืบหน้าจากขั้นของ workflow (erp_workflow_states เรียงตาม sort_order) — ใช้ทั้งหน้าสถานะแผนกและเครื่องมือ AI */
export function workflowProgress(statusKey: string | null | undefined, states: { state_key: string; is_terminal: boolean | null }[]): number | null {
  if (!statusKey) return null;
  const open = states.filter((s) => !s.is_terminal).map((s) => s.state_key);
  const terminal = states.filter((s) => s.is_terminal).map((s) => ({ key: s.state_key, done: DONE_HINT.test(s.state_key) && s.state_key !== "cancelled" }));
  return stageProgress(statusKey, open, terminal);
}

/** สีป้ายจากสีของ workflow state (slate/amber/blue/emerald/purple/red) */
export function toneFromColor(color: string | null | undefined): StatusTone {
  switch (color) {
    case "red": case "rose": return "danger";
    case "amber": case "orange": case "yellow": return "warning";
    case "emerald": case "green": case "teal": return "success";
    case "blue": case "sky": case "indigo": case "purple": case "violet": return "info";
    case "gray": return "muted";
    default: return "neutral";
  }
}

/** ข้อความสั้นสำหรับ "กำหนด" — เลย 3 วัน / ครบวันนี้ / อีก 2 วัน / ไม่มี */
export function dueText(r: Pick<StatusRow, "daysOverdue">): string {
  const d = r.daysOverdue;
  if (d === null) return "ไม่มีกำหนด";
  if (d > 0) return `เลย ${d} วัน`;
  if (d === 0) return "ครบวันนี้";
  return `อีก ${-d} วัน`;
}

/** จัดกลุ่มแถว (ตามสถานะ / คน / แบรนด์) — เจ้าของเลือก ข้อ 4 */
export type GroupBy = "status" | "owner" | "brand";
export function groupRows(rows: StatusRow[], by: GroupBy): { key: string; label: string; rows: StatusRow[] }[] {
  const m = new Map<string, StatusRow[]>();
  for (const r of rows) {
    const k = by === "status" ? r.status : by === "owner" ? (r.owner || "ยังไม่ระบุ") : (r.brand || "ไม่ระบุแบรนด์");
    const arr = m.get(k); if (arr) arr.push(r); else m.set(k, [r]);
  }
  return [...m.entries()]
    .map(([k, rs]) => ({ key: k, label: k, rows: sortRows(rs) }))
    .sort((a, b) => b.rows.filter((r) => (r.daysOverdue ?? -1) > 0).length - a.rows.filter((r) => (r.daysOverdue ?? -1) > 0).length || b.rows.length - a.rows.length);
}

/** สรุปเป็นข้อความสั้น ๆ ให้ AI ตอบในแชต (ไม่ต้องอ่าน JSON ทั้งก้อน) */
export function summaryLines(s: DeptSummary): string[] {
  const lines = [`${s.label}: งานเปิด ${s.totals.open} · เลยกำหนด ${s.totals.overdue} · ไม่มีกำหนด ${s.totals.noDue} (การ์ดมีตัวเลข ${s.totals.withData}/${s.totals.cards})`];
  for (const c of s.cards) {
    if (!c.hasData) continue;
    const cnt = c.counts.map((x) => `${x.label} ${x.n}`).join(", ");
    lines.push(`- ${c.label}: ${cnt}${c.overdue ? ` · เลยกำหนด ${c.overdue}` : ""}${c.noDue ? ` · ไม่มีกำหนด ${c.noDue}` : ""}`);
  }
  const linkOnly = s.cards.filter((c) => !c.hasData).map((c) => c.label);
  if (linkOnly.length) lines.push(`(ยังไม่มีตัวเลข เปิดดูหน้าเอง: ${linkOnly.join(", ")})`);
  return lines;
}
