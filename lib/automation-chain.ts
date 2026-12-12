/**
 * ⚡ ระบบอัตโนมัติ — "เมื่อเอกสาร A เปลี่ยนสถานะ → ให้เอกสารที่เกี่ยวข้อง B เปลี่ยนตาม" (เจ้าของเลือก 2026-12-12 แบบ A + ข้อ 1-5)
 *   กติกาล้วน (pure) · ฝั่งเซิร์ฟเวอร์ = lib/automation-chain-server · หน้า /master/automation · เทสต์ lib/__tests__/automation-chain.test.ts
 *
 * หลัก:
 *   · เปลี่ยนสถานะผ่าน "ประตูสถานะเดิม" ของเอกสารนั้นเสมอ (ฟังก์ชัน DB *_transition / API เดิม) — ไม่แก้ช่อง status ตรง ๆ
 *   · แบบ "รอยืนยัน" (ค่าเริ่ม) = ขึ้นการ์ด คนกด "ยืนยัน" ใช้สิทธิ์ของตัวเอง
 *   · แบบ "ทำให้เลย" = ระบบทำในนามคนที่บันทึกกฎ (สิทธิ์คนนั้น) · ใช้ได้เฉพาะปลายทางที่ประตูเป็นฟังก์ชัน DB (auto: true)
 *   · "รอทุกใบ" = เปลี่ยนเมื่อเอกสาร A ทุกใบที่ผูกกับ B ใบเดียวกันถึงสถานะนั้นครบ (ใบที่ยกเลิกไม่นับ)
 *   · กันวน: กฎที่ทำให้เกิดวง (A→B และ B→A ...) บันทึกไม่ได้ (chainCycle)
 */

export type ChainDoc = "qt" | "so" | "iv" | "mo" | "dn" | "bn";
export type ChainMode = "confirm" | "auto";

type St = { th: string; en: string };
export const CHAIN_DOCS: Record<ChainDoc, { th: string; en: string; table: string; noCol: string; href: string; statuses: Record<string, St> }> = {
  qt: { th: "ใบเสนอราคา", en: "Quotation", table: "erp_playground_quotations", noCol: "quote_number", href: "/quotations",
    statuses: { draft: { th: "ร่าง", en: "Draft" }, sent: { th: "ส่งแล้ว", en: "Sent" }, accepted: { th: "ลูกค้าตอบรับ", en: "Accepted" }, rejected: { th: "ปฏิเสธ", en: "Rejected" }, expired: { th: "หมดอายุ", en: "Expired" }, converted: { th: "เปิดใบขายแล้ว", en: "Converted" }, cancelled: { th: "ยกเลิก", en: "Cancelled" } } },
  so: { th: "ใบสั่งขาย", en: "Sales order", table: "so_orders", noCol: "order_no", href: "/sales/orders",
    statuses: { confirmed: { th: "ยืนยันแล้ว", en: "Confirmed" }, shipped: { th: "ส่งแล้ว", en: "Shipped" }, cancelled: { th: "ยกเลิก", en: "Cancelled" } } },
  iv: { th: "ใบขาย (SO บัญชี)", en: "Sales invoice", table: "erp_playground_sales_orders", noCol: "so_number", href: "/sales-orders",
    statuses: { draft: { th: "ร่าง", en: "Draft" }, confirmed: { th: "ยืนยันแล้ว", en: "Confirmed" }, in_production: { th: "กำลังผลิต", en: "In production" }, ready: { th: "พร้อมจัดส่ง", en: "Ready" }, shipped: { th: "จัดส่งแล้ว", en: "Shipped" }, completed: { th: "ปิดแล้ว", en: "Completed" }, cancelled: { th: "ยกเลิก", en: "Cancelled" } } },
  mo: { th: "ใบสั่งผลิต", en: "Production order", table: "manufacturing_orders", noCol: "mo_no", href: "/master/mo-backlog",
    statuses: { draft: { th: "ร่าง", en: "Draft" }, confirmed: { th: "ยืนยันแล้ว", en: "Confirmed" }, in_production: { th: "กำลังผลิต", en: "In production" }, ready: { th: "พร้อม", en: "Ready" }, done: { th: "ปิดงาน", en: "Done" }, cancelled: { th: "ยกเลิก", en: "Cancelled" } } },
  dn: { th: "ใบส่งของ", en: "Delivery note", table: "erp_playground_delivery_notes", noCol: "dn_number", href: "/delivery-notes",
    statuses: { draft: { th: "ร่าง", en: "Draft" }, delivered: { th: "ส่งแล้ว", en: "Delivered" }, cancelled: { th: "ยกเลิก", en: "Cancelled" } } },
  bn: { th: "ใบวางบิล", en: "Billing note", table: "erp_playground_billing_notes", noCol: "bill_number", href: "/billing-notes",
    statuses: { draft: { th: "ร่าง", en: "Draft" }, issued: { th: "วางบิลแล้ว", en: "Issued" }, paid: { th: "ชำระแล้ว", en: "Paid" }, cancelled: { th: "ยกเลิก", en: "Cancelled" } } },
};
export const CHAIN_DOC_KEYS = Object.keys(CHAIN_DOCS) as ChainDoc[];
export const isChainDoc = (v: unknown): v is ChainDoc => typeof v === "string" && v in CHAIN_DOCS;

/** ปลายทางที่ตั้งได้: สถานะ → คำสั่งของประตูเดิม · from = สถานะที่เปลี่ยนมาได้ · auto = ทำให้เลยได้ไหม · revert = ย้อนกลับได้ด้วยคำสั่ง revert */
export type ChainTarget = { action: string; from: string[]; auto: boolean; reason?: boolean; revert?: boolean; note?: St };
export const CHAIN_TARGETS: Record<ChainDoc, Record<string, ChainTarget>> = {
  qt: {
    sent: { action: "send", from: ["draft"], auto: true },
    accepted: { action: "accept", from: ["sent"], auto: true },
    rejected: { action: "reject", from: ["draft", "sent", "accepted"], auto: true, reason: true },
    expired: { action: "expire", from: ["sent"], auto: true },
    cancelled: { action: "cancel", from: ["draft"], auto: true },
  },
  iv: {
    in_production: { action: "start_production", from: ["confirmed"], auto: true },
    ready: { action: "mark_ready", from: ["in_production"], auto: true },
    shipped: { action: "ship", from: ["confirmed", "ready"], auto: false, note: { th: "ตัดสต็อกออก — ต้องคนยืนยัน", en: "Moves stock out — needs a person" } },
    completed: { action: "complete", from: ["shipped"], auto: true },
  },
  so: {
    shipped: { action: "ship", from: ["confirmed"], auto: false, note: { th: "ทำเครื่องหมายส่งแล้ว (ไม่ออกใบขาย) — ต้องคนยืนยัน", en: "Marks shipped (no invoice) — needs a person" } },
  },
  mo: {
    done: { action: "close", from: ["draft", "confirmed", "in_production", "ready"], auto: false, note: { th: "กฎปิดงานเดิมเช็กอีกชั้น (ช่างส่งคืนครบ)", en: "Close rules still apply (all work returned)" } },
  },
  dn: {
    delivered: { action: "deliver", from: ["draft"], auto: true, revert: true },
  },
  bn: {
    issued: { action: "issue", from: ["draft"], auto: true, revert: true },
    paid: { action: "pay", from: ["issued"], auto: true, revert: true },
  },
};
export const chainTarget = (doc: ChainDoc, status: string): ChainTarget | undefined => CHAIN_TARGETS[doc]?.[status];

/** เอกสารที่ผูกกันได้ (มีช่องเชื่อมในฐานข้อมูลจริง) — ใช้ทั้งสองทิศ */
export const CHAIN_LINKS: { a: ChainDoc; b: ChainDoc; th: string; en: string }[] = [
  { a: "mo", b: "so", th: "ใบสั่งผลิตของใบสั่งขาย", en: "Production orders of a sales order" },
  { a: "bn", b: "iv", th: "ใบวางบิลที่มีใบขายนี้", en: "Billing notes containing the invoice" },
  { a: "dn", b: "iv", th: "ใบส่งของของใบขาย", en: "Delivery notes of the invoice" },
  { a: "qt", b: "iv", th: "ใบเสนอราคาที่เปิดเป็นใบขาย", en: "Quotation converted to the invoice" },
  { a: "qt", b: "so", th: "ใบเสนอราคาของใบสั่งขาย", en: "Quotation of the sales order" },
  { a: "so", b: "iv", th: "ใบขายที่ออกจากใบสั่งขาย", en: "Invoice issued from the sales order" },
];
export const linked = (x: ChainDoc, y: ChainDoc): boolean => CHAIN_LINKS.some((l) => (l.a === x && l.b === y) || (l.a === y && l.b === x));
export const linkedDocs = (x: ChainDoc): ChainDoc[] => CHAIN_DOC_KEYS.filter((y) => y !== x && linked(x, y));

export type ChainRule = {
  id: string; title: string; title_en?: string; on: boolean;
  when: { doc: ChainDoc; status: string };
  all: boolean;
  then: { doc: ChainDoc; status: string };
  mode: ChainMode;
  /** คนที่บันทึกกฎ — แบบ "ทำให้เลย" ทำในนามคนนี้ (เซิร์ฟเวอร์ตั้งเอง ห้ามเชื่อค่าจากหน้าจอ) */
  owner?: { id: string; name: string };
  updated_at?: string; deleted_at?: string;
};

const ID = /^[A-Za-z0-9_-]{4,40}$/;
const s = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);

export function cleanChains(raw: unknown, now = Date.now(), trashDays = 30): ChainRule[] {
  const out: ChainRule[] = [];
  for (const x of Array.isArray(raw) ? raw.slice(0, 100) : []) {
    const r = (x ?? {}) as Record<string, unknown>;
    const w = (r.when ?? {}) as Record<string, unknown>, th = (r.then ?? {}) as Record<string, unknown>;
    const id = typeof r.id === "string" && ID.test(r.id) ? r.id : null;
    if (!id || !isChainDoc(w.doc) || !isChainDoc(th.doc)) continue;
    const ws = s(w.status, 30), ts = s(th.status, 30);
    if (!ws || !(ws in CHAIN_DOCS[w.doc].statuses) || !ts || !chainTarget(th.doc, ts)) continue;
    const deleted = s(r.deleted_at, 40);
    if (deleted && now - Date.parse(deleted) > trashDays * 86400_000) continue;
    const o = (r.owner ?? null) as Record<string, unknown> | null;
    const owner = o && typeof o.id === "string" && typeof o.name === "string" ? { id: o.id.slice(0, 60), name: o.name.slice(0, 80) } : undefined;
    out.push({
      id, title: s(r.title, 120) ?? "", ...(s(r.title_en, 120) ? { title_en: s(r.title_en, 120) } : {}), on: r.on === true,
      when: { doc: w.doc, status: ws }, all: r.all === true, then: { doc: th.doc, status: ts },
      mode: r.mode === "auto" ? "auto" : "confirm",
      ...(owner ? { owner } : {}), ...(s(r.updated_at, 40) ? { updated_at: s(r.updated_at, 40) } : {}), ...(deleted ? { deleted_at: deleted } : {}),
    });
  }
  return out;
}

/** ชื่อกฎอัตโนมัติ (ว่าง = สร้างจากเงื่อนไข) */
export function chainLabel(r: Pick<ChainRule, "when" | "then" | "all">, t: (th: string, en: string) => string = (th) => th): string {
  const W = CHAIN_DOCS[r.when.doc], T = CHAIN_DOCS[r.then.doc];
  const ws = W.statuses[r.when.status], ts = T.statuses[r.then.status];
  return t(`${W.th}${r.all ? "ทุกใบ" : ""} ${ws?.th ?? r.when.status} → ${T.th} ${ts?.th ?? r.then.status}`,
    `${W.en}${r.all ? " (all)" : ""} ${ws?.en ?? r.when.status} → ${T.en} ${ts?.en ?? r.then.status}`);
}

/** วงวนระหว่างกฎที่เปิดอยู่ (เดินตามคู่ เอกสาร:สถานะ) — คืนกฎที่ทำให้วน หรือ null */
export function chainCycle(rules: ChainRule[]): ChainRule | null {
  const live = rules.filter((r) => r.on && !r.deleted_at);
  const key = (d: string, st: string) => `${d}:${st}`;
  const next = new Map<string, string[]>();
  for (const r of live) { const k = key(r.when.doc, r.when.status); next.set(k, [...(next.get(k) ?? []), key(r.then.doc, r.then.status)]); }
  for (const r of live) {
    const start = key(r.when.doc, r.when.status);
    const seen = new Set<string>(); const stack = [key(r.then.doc, r.then.status)];
    while (stack.length) {
      const k = stack.pop()!;
      if (k === start) return r;
      if (seen.has(k)) continue;
      seen.add(k); stack.push(...(next.get(k) ?? []));
    }
  }
  return null;
}

/** ปัญหาของกฎ (ภาษาคน) · [] = พร้อมใช้ */
export function chainProblems(r: ChainRule, all: ChainRule[], t: (th: string, en: string) => string = (th) => th): string[] {
  const out: string[] = [];
  if (r.when.doc === r.then.doc) out.push(t("เอกสารต้นทางกับปลายทางต้องคนละชนิด", "Source and target must be different documents"));
  else if (!linked(r.when.doc, r.then.doc)) out.push(t("สองเอกสารนี้ไม่ได้ผูกกันในระบบ", "These two documents aren't linked"));
  const tg = chainTarget(r.then.doc, r.then.status);
  if (!tg) out.push(t("ปลายทางนี้ยังเปลี่ยนอัตโนมัติไม่ได้", "This target status isn't supported"));
  else if (r.mode === "auto" && !tg.auto) out.push(t("ปลายทางนี้ต้องให้คนยืนยัน (ทำให้เลยไม่ได้)", "This target needs a person to confirm"));
  if (r.on) {
    const c = chainCycle(all.map((x) => (x.id === r.id ? r : x)).concat(all.some((x) => x.id === r.id) ? [] : [r]));
    if (c) out.push(t("กฎนี้ทำให้เกิดวนกันไปมา — แก้หรือปิดกฎใดกฎหนึ่ง", "These rules would loop — change or turn one off"));
  }
  return out;
}

/** คำขอไปประตูสถานะเดิม (หน้าจอเรียกด้วยสิทธิ์ของคนกด "ยืนยัน") */
export function chainRequests(doc: ChainDoc, status: string, ids: string[], reason?: string): { url: string; method: "POST" | "PATCH"; body: Record<string, unknown> }[] {
  const tg = chainTarget(doc, status);
  if (!tg || !ids.length) return [];
  const why = reason ?? "อัตโนมัติจากกฎ";
  const one = (base: string) => ids.map((id) => ({ url: `${base}/${encodeURIComponent(id)}/transition`, method: "POST" as const, body: { action: tg.action, ...(tg.reason ? { reason: why } : {}) } }));
  switch (doc) {
    case "qt": return one("/api/quotations");
    case "iv": return one("/api/sales-orders");
    case "dn": return one("/api/delivery-notes");
    case "bn": return one("/api/billing-notes");
    case "mo": return [{ url: "/api/mo/bulk-status", method: "POST", body: { ids, action: tg.action } }];
    case "so": return ids.map((id) => ({ url: `/api/so-orders/${encodeURIComponent(id)}`, method: "PATCH" as const, body: { action: tg.action } }));
  }
}

/** ฟังก์ชัน DB ของประตูสถานะ (แบบ "ทำให้เลย" ผ่าน erp_rpc_as_user) */
export const CHAIN_RPC: Partial<Record<ChainDoc, string>> = {
  qt: "erp_playground_quote_transition", iv: "erp_playground_so_transition",
  dn: "erp_playground_delivery_note_transition", bn: "erp_playground_billing_note_transition",
};

/** ที่ระบบทำเองอยู่แล้ว (ดูอย่างเดียว — ตั้งซ้ำไม่ต้อง) */
export const BUILTIN_AUTOMATIONS: { th: string; en: string; where: string }[] = [
  { th: "บิลจีนจ่ายแล้ว → ใบสั่งซื้อเป็น “จ่ายแล้ว”", en: "China bill paid → purchase order marked paid", where: "ฐานข้อมูล (trigger)" },
  { th: "ช่างส่งคืนครบ + QC ผ่าน → ปิดใบสั่งผลิตเอง", en: "All work returned + QC passed → production order closes itself", where: "app/api/mo/auto-close.ts" },
  { th: "ดึงใบเสนอราคาเข้าใบสั่งขาย → ใบเสนอราคาเป็น “เปิดใบขายแล้ว”", en: "Quotation pulled into a sales order → quotation marked converted", where: "app/api/so-orders" },
  { th: "เปิดใบสั่งขายที่ผูกใบสั่งผลิต → ใบสั่งผลิตเป็น “ยืนยันแล้ว”", en: "Sales order linked to production order → production order confirmed", where: "app/api/mo/route.ts" },
  { th: "รับของครบ → ใบสั่งซื้อเป็น “รับครบ”", en: "All goods received → purchase order fully received", where: "app/api/purchasing/goods-receipt" },
  { th: "ยกเลิกใบสั่งผลิต → เตือนใบขอซื้อที่ยังผูกอยู่ (ไม่ยกเลิกเอง)", en: "Production order cancelled → warns linked purchase requests (no auto-cancel)", where: "app/api/mo/bulk-status" },
];
