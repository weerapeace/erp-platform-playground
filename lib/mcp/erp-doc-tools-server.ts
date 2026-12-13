/**
 * 📄 เอกสารผ่าน Claude (สเปก MCP เต็ม รอบ D3 + ใบงานออกแบบ · เจ้าของอนุมัติ 2026-12-03)
 *   update_design_sheet  = แก้ใบงานออกแบบ (ชื่อ · สถานะ · วันสั่ง/วันส่ง/วันนัด · รายละเอียด · โน้ต · รออะไรอยู่ · ลิงก์ Drive · จำนวนที่สั่ง)
 *                          ตัวแก้เดียวกับหน้าเว็บ (app/api/design-sheets/[id]/run-patch) · ตัวเลขต้นทุน (ค่าใช้จ่ายเพิ่ม/แบ่งกำไร) ไม่เปิดให้แก้ทางนี้
 *                          (หน้าเว็บไม่เก็บตัวเลขต้นทุนในประวัติ → ย้อนผ่าน undo_last ไม่ได้ · แก้ที่หน้าใบงานซึ่งมีเวอร์ชันตีราคา)
 *   save_quotation_draft = สร้าง / แก้ใบเสนอราคา "ร่าง" เท่านั้น — ตัวสร้าง/แก้เดียวกับหน้าเว็บ (app/api/quotations/run)
 *                          เรียกฟังก์ชันฐานข้อมูล "ในนามผู้ใช้" (lib/rpc-as-user) → เลขใบ/ยอดรวม/VAT/สิทธิ์ qt.* เหมือนกดบนเว็บ
 *   save_po_draft        = สร้าง / แก้ใบสั่งซื้อ "ร่าง" เท่านั้น (ระบบที่ใช้จริง purchase_orders_v2) — ตัวสร้าง lib/po-manual (draft) · ตัวแก้ app/api/purchasing/po-edit/run
 *                          คนกด "สั่งกับร้านแล้ว" เองใน ERP
 *   ทุกครั้ง: พรีวิว → confirm หลังผู้ใช้ตกลง → audit (changes) → undo_last
 *     สร้าง → ยกเลิกใบร่าง (ไม่ลบ) · แก้ → คืนค่าเดิม (เฉพาะใบที่ยังเป็นร่าง)
 */
import { appBaseUrl } from "@/lib/app-url";
import { writeAudit } from "@/lib/audit";
import { viaLabel, type AiConnectCtx } from "@/lib/ai-connect-server";
import { docCodeFromSpeech } from "@/lib/voice-code";
import { rpcAsUser } from "@/lib/rpc-as-user";
import { PO_DRAFT, PO_STATUS_LABEL } from "@/lib/po-status";
import { createManualPo } from "@/lib/po-manual";
import { runDesignSheetPatch, type PatchBody as DsPatchBody } from "@/app/api/design-sheets/[id]/run-patch";
import { runQuoteCreate, runQuoteUpdate } from "@/app/api/quotations/run";
import { runPoEdit, type InHeader as PoHeader } from "@/app/api/purchasing/po-edit/run";

type Content = { type: "text"; text: string };
type Result = { content: Content[]; isError?: boolean };
const json = (v: unknown): Result => ({ content: [{ type: "text", text: JSON.stringify(v, null, 1) }] });
const err = (msg: string): Result => ({ content: [{ type: "text", text: msg }], isError: true });
const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : "");
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const T = (ctx: AiConnectCtx, th: string, en: string) => (ctx.lang === "th" ? th : en);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const like = (v: string) => v.replace(/[%_,()]/g, "");
const round2 = (n: number) => Math.round(n * 100) / 100;

/** ช่องใบงานที่ Claude แก้ได้ (ส่วนหนึ่งของ PatchBody หน้าเว็บ — ไม่รวมตัวเลขต้นทุน/รหัส Parent/แบรนด์) */
export const DS_FIELDS = ["name", "status", "order_date", "deadline", "appointment_date", "detail", "note", "waiting_for", "drive_link", "order_qty"] as const;
const DS_DATES = new Set(["order_date", "deadline", "appointment_date"]);

const LINE_SCHEMA = {
  type: "array",
  items: {
    type: "object",
    properties: {
      sku: { type: "string", description: "SKU code (child SKU) — leave out for a free-text line" },
      name: { type: "string", description: "Line text (defaults to the SKU's name)" },
      qty: { type: "number" }, price: { type: "number", description: "Unit price (quotation: defaults to the SKU's list price)" },
      unit: { type: "string" }, discount_pct: { type: "number" }, note: { type: "string" },
    },
    required: ["qty"], additionalProperties: false,
  },
} as const;

export const DOC_TOOLS = [
  {
    name: "update_design_sheet",
    title: "Edit a design sheet",
    description: `Change a design sheet on the Design Dashboard (sheet = DS-… code or id from list_design_sheets / get_design_sheet). fields: ${DS_FIELDS.join(", ")} (dates = YYYY-MM-DD or null; status = the dashboard's status key or label; order_qty = {tab: qty}). Cost figures (extra costs, profit split) are not editable here — use the ERP page. Same rules as the ERP page. Call WITHOUT confirm first (old → new), then confirm=true after a yes. undo_last puts the old values back.`,
    inputSchema: { type: "object", properties: { sheet: { type: "string" }, fields: { type: "object", additionalProperties: true }, confirm: { type: "boolean" } }, required: ["sheet", "fields"], additionalProperties: false },
    annotations: { readOnlyHint: false },
  },
  {
    name: "save_quotation_draft",
    title: "Create or edit a DRAFT quotation",
    description: "Create a new DRAFT quotation (quotation omitted; customer = id/code/exact name from find_partners; lines = [{sku, qty, price?}] — price defaults to the SKU's list price) or edit a quotation that is still a draft (quotation = QT-… number or id; lines replaces the whole list). Optional: quote_date, valid_until (YYYY-MM-DD), note, vat_rate, vat_included, discount_pct (whole-bill %), shipping_fee. Numbering, VAT and totals follow the ERP's rules; a person sends it to the customer from the ERP. Call WITHOUT confirm first (shows the lines and an estimated total), then confirm=true after a yes. undo_last cancels a new draft (not deleted) or puts an edited draft back.",
    inputSchema: {
      type: "object",
      properties: {
        quotation: { type: "string" }, customer: { type: "string" }, lines: LINE_SCHEMA,
        quote_date: { type: "string" }, valid_until: { type: "string" }, note: { type: "string" },
        vat_rate: { type: "number" }, vat_included: { type: "boolean" }, discount_pct: { type: "number" }, shipping_fee: { type: "number" },
        confirm: { type: "boolean" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false },
  },
  {
    name: "save_po_draft",
    title: "Create or edit a DRAFT purchase order",
    description: "Create a new DRAFT purchase order (po omitted; supplier = id/code/exact name from find_partners role='supplier'; lines = [{sku or name, qty, price}] — price is the unit cost in the PO currency) or edit a PO that is still a draft (po = PO number or id; lines replaces the whole list). Optional: currency (THB / RMB …, defaults to the supplier's currency), order_date, expected_date (YYYY-MM-DD), note, vat_rate, vat_included. A person presses 'สั่งกับร้านแล้ว' in the ERP to place it. Call WITHOUT confirm first, then confirm=true after a yes. undo_last cancels a new draft (not deleted) or puts an edited draft back.",
    inputSchema: {
      type: "object",
      properties: {
        po: { type: "string" }, supplier: { type: "string" }, lines: LINE_SCHEMA, currency: { type: "string" },
        order_date: { type: "string" }, expected_date: { type: "string" }, note: { type: "string" },
        vat_rate: { type: "number" }, vat_included: { type: "boolean" }, confirm: { type: "boolean" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false },
  },
] as const;
export type DocToolName = (typeof DOC_TOOLS)[number]["name"];
export const isDocTool = (v: string): v is DocToolName => DOC_TOOLS.some((t) => t.name === v);

export async function runDocTool(ctx: AiConnectCtx, name: DocToolName, args: Record<string, unknown>): Promise<Result> {
  if (ctx.mode === "read") return err("This connection is read-only.");
  if (name === "update_design_sheet") return updateDesignSheet(ctx, args);
  if (name === "save_quotation_draft") return saveQuotationDraft(ctx, args);
  return savePoDraft(ctx, args);
}

// ───────────────────────── ใบงานออกแบบ ─────────────────────────
const sheetLink = (id: string) => `${appBaseUrl()}/master/design-sheets?open=${id}`;

async function updateDesignSheet(ctx: AiConnectCtx, args: Record<string, unknown>): Promise<Result> {
  if (!ctx.can("products.edit")) return err("Editing design sheets needs products.edit.");
  const ref = docCodeFromSpeech(str(args.sheet, 60));
  if (!ref) return err("Give the sheet code (DS-…).");
  const raw = (args.fields && typeof args.fields === "object" ? args.fields : {}) as Record<string, unknown>;
  const out: Record<string, unknown> = {}; const bad: string[] = [];
  for (const [k, v] of Object.entries(raw)) ((DS_FIELDS as readonly string[]).includes(k) ? (out[k] = v) : bad.push(k));
  if (bad.length) return err(`Not editable here: ${bad.join(", ")}. Editable: ${DS_FIELDS.join(", ")}${bad.some((b) => b === "cost_extra" || b === "profit_splits") ? " (cost figures: use the ERP page)" : ""}`);
  for (const k of DS_DATES) if (k in out && out[k] !== null && out[k] !== "" && !DATE.test(str(out[k], 10))) return err(`${k} must be YYYY-MM-DD or null.`);
  const keys = Object.keys(out);
  if (!keys.length) return err("Nothing to change.");

  const q0 = ctx.admin.from("design_sheets").select(["id", "code", "name", ...keys].filter((v, i, a) => a.indexOf(v) === i).join(","));
  const { data: d0 } = await (UUID.test(ref) ? q0.eq("id", ref) : q0.ilike("code", like(ref))).maybeSingle();
  const cur = d0 as unknown as Record<string, unknown> | null;
  if (!cur) return err("Design sheet not found. Use list_design_sheets.");
  const id = String(cur.id);

  // สถานะ: รับได้ทั้งรหัสและชื่อที่เห็นบนกระดาน (ระบบ Workflow กลาง)
  if ("status" in out) {
    const want = str(out.status, 60).toLowerCase();
    const { data: st } = await ctx.admin.from("erp_workflow_states").select("state_key, label").eq("entity_type", "design_sheet");
    const states = (st ?? []) as { state_key: string; label: string | null }[];
    const hit = states.find((s) => s.state_key.toLowerCase() === want || String(s.label ?? "").toLowerCase() === want);
    if (!hit) return err(`Unknown status "${str(out.status, 60)}". Choices: ${states.map((s) => `${s.state_key} (${s.label ?? ""})`).join(", ")}`);
    out.status = hit.state_key;
  }
  const before = Object.fromEntries(keys.map((k) => [k, cur[k] ?? null]));
  const preview = Object.fromEntries(keys.map((k) => [k, { old: before[k], new: out[k] }]));
  if (args.confirm !== true) return json({ say: T(ctx, `แก้ใบงาน ${String(cur.code ?? "")} ${keys.length} ช่อง ยืนยันไหมครับ`, `Update ${keys.length} field(s) of ${String(cur.code ?? "")}. Confirm?`), sheet: cur.code, name: cur.name, preview, next: "Call again with confirm=true after a yes." });

  const r = await runDesignSheetPatch(id, out as DsPatchBody, { id: ctx.user.id, email: ctx.user.name }, (p) => ctx.can(p));
  if (r.status >= 300) return err(String(r.body.error ?? `The ERP refused (${r.status}).`));
  await writeAudit(ctx.admin, {
    action: "ai_connect.doc_edit", entityType: "design_sheet", entityId: id, actorId: ctx.user.id, actorName: ctx.user.name,
    metadata: { kind: "design_sheet", code: cur.code, name: cur.name, before, via: viaLabel(ctx.token.client), changes: preview },
  });
  return json({ say: T(ctx, `แก้ใบงาน ${String(cur.code ?? "")} แล้วครับ`, `Design sheet ${String(cur.code ?? "")} updated.`), result: "saved", changed: keys, erp_link: sheetLink(id), undo: "undo_last puts the old values back." });
}

// ───────────────────────── ตัวช่วยร่วม: คู่ค้า + บรรทัดสินค้า ─────────────────────────
type Partner = { id: string; code: string | null; name_th: string | null; display_name: string | null; default_currency: string | null; is_customer: boolean | null; is_supplier: boolean | null };
const partnerName = (p: Partner) => p.display_name || p.name_th || p.code || "";

async function findPartner(ctx: AiConnectCtx, ref: string, role: "customer" | "supplier"): Promise<{ ok: true; p: Partner } | { ok: false; msg: string }> {
  if (!ref) return { ok: false, msg: `Give the ${role} (id, code or exact name from find_partners).` };
  const cols = "id, code, name_th, display_name, default_currency, is_customer, is_supplier";
  if (UUID.test(ref)) {
    const { data } = await ctx.admin.from("partners_v2").select(cols).eq("id", ref).maybeSingle();
    return data ? { ok: true, p: data as Partner } : { ok: false, msg: `${role} not found.` };
  }
  const k = like(ref);
  const { data } = await ctx.admin.from("partners_v2").select(cols).eq("is_active", true)
    .or(`code.ilike.${k},name_th.ilike.%${k}%,display_name.ilike.%${k}%,name_en.ilike.%${k}%`).limit(8);
  const list = (data ?? []) as Partner[];
  const low = ref.toLowerCase();
  const exact = list.filter((p) => [p.code, p.name_th, p.display_name].some((v) => String(v ?? "").toLowerCase() === low));
  const pick = exact.length === 1 ? exact[0] : list.length === 1 ? list[0] : null;
  if (pick) return { ok: true, p: pick };
  if (!list.length) return { ok: false, msg: `No ${role} matches "${ref}". Use find_partners, or add one with save_partner.` };
  return { ok: false, msg: `Several match "${ref}" — ${list.map((p) => `${partnerName(p)}${p.code ? ` (${p.code})` : ""}`).join(" | ")}. Ask the user which one.` };
}

type InLine = { sku?: unknown; name?: unknown; qty?: unknown; price?: unknown; unit?: unknown; discount_pct?: unknown; note?: unknown };
type Line = { sku_id: string | null; sku: string | null; name: string; qty: number; price: number; unit: string | null; discount_pct: number; note: string | null; price_from_sku: boolean };

async function resolveLines(ctx: AiConnectCtx, raw: unknown, defaultPrice: "list" | "none"): Promise<{ ok: true; lines: Line[]; warnings: string[] } | { ok: false; msg: string }> {
  const arr = (Array.isArray(raw) ? raw : []) as InLine[];
  if (!arr.length) return { ok: false, msg: "lines needs at least one line." };
  if (arr.length > 200) return { ok: false, msg: "At most 200 lines." };
  const codes = [...new Set(arr.map((l) => str(l.sku, 60).toUpperCase()).filter(Boolean))];
  const bySku = new Map<string, { id: string; code: string; name_th: string | null; list_price: number | null; is_active: boolean | null }>();
  if (codes.length) {
    const { data } = await ctx.admin.from("skus_v2").select("id, code, name_th, list_price, is_active").in("code", codes);
    for (const s of (data ?? []) as { id: string; code: string; name_th: string | null; list_price: number | null; is_active: boolean | null }[]) bySku.set(s.code.toUpperCase(), s);
  }
  const missing = codes.filter((c) => !bySku.has(c));
  if (missing.length) return { ok: false, msg: `SKU not found: ${missing.join(", ")} (use find_products / get_product for the exact child SKU code).` };
  const warnings: string[] = [];
  const lines: Line[] = [];
  for (const [i, l] of arr.entries()) {
    const code = str(l.sku, 60).toUpperCase();
    const s = code ? bySku.get(code)! : null;
    const qty = num(l.qty);
    if (qty <= 0) return { ok: false, msg: `Line ${i + 1}: qty must be more than 0.` };
    const name = str(l.name, 300) || s?.name_th || s?.code || "";
    if (!name) return { ok: false, msg: `Line ${i + 1}: give a sku or a name.` };
    const given = l.price !== undefined && l.price !== null && l.price !== "";
    const price = given ? num(l.price) : defaultPrice === "list" && s ? num(s.list_price) : 0;
    if (price < 0) return { ok: false, msg: `Line ${i + 1}: price can't be negative.` };
    if (price === 0) warnings.push(`Line ${i + 1} (${s?.code ?? name}) has price 0.`);
    if (s && s.is_active === false) warnings.push(`${s.code} is switched off in the ERP.`);
    const disc = num(l.discount_pct);
    if (disc < 0 || disc > 100) return { ok: false, msg: `Line ${i + 1}: discount_pct must be 0–100.` };
    lines.push({ sku_id: s?.id ?? null, sku: s?.code ?? null, name, qty, price, unit: str(l.unit, 30) || null, discount_pct: disc, note: str(l.note, 500) || null, price_from_sku: !given && !!s });
  }
  return { ok: true, lines, warnings };
}
const lineView = (l: Line) => ({ sku: l.sku, name: l.name, qty: l.qty, unit: l.unit, price: l.price, ...(l.discount_pct ? { discount_pct: l.discount_pct } : {}), line_total: round2(l.qty * l.price * (1 - l.discount_pct / 100)), ...(l.price_from_sku ? { price_note: "list price" } : {}) });

// ───────────────────────── ใบเสนอราคา (ร่าง) ─────────────────────────
const QT_LINK = () => `${appBaseUrl()}/quotations`;
const QT_LINE_COLS = "product_id, sku, product_name, qty, unit, unit_price, discount_type, discount_value, tax_code, note, image_key, ds_quote_id, sort_order";
const QT_HEAD_COLS = "id, quote_number, status, customer_id, customer_name, customer_code, quote_date, valid_until, vat_rate, vat_included, header_discount_type, header_discount_value, shipping_fee, note, grand_total, currency";

async function findQuote(ctx: AiConnectCtx, ref: string): Promise<Record<string, unknown> | null> {
  const r = UUID.test(ref) ? ref : docCodeFromSpeech(ref) || ref;
  const q = ctx.admin.from("erp_playground_quotations").select(QT_HEAD_COLS);
  const { data } = await (UUID.test(r) ? q.eq("id", r) : q.ilike("quote_number", like(r))).maybeSingle();
  return (data as Record<string, unknown> | null) ?? null;
}

async function saveQuotationDraft(ctx: AiConnectCtx, args: Record<string, unknown>): Promise<Result> {
  const ref = str(args.quotation, 60);
  const editing = !!ref;
  if (!ctx.can(editing ? "qt.edit" : "qt.create")) return err(`This needs ${editing ? "qt.edit" : "qt.create"}.`);
  for (const k of ["quote_date", "valid_until"]) if (args[k] !== undefined && !DATE.test(str(args[k], 10))) return err(`${k} must be YYYY-MM-DD.`);

  // หัวใบ (เฉพาะช่องที่ส่งมา — ชื่อคอลัมน์ตามฟังก์ชันฐานข้อมูล)
  const header: Record<string, unknown> = {};
  let customer: Partner | null = null;
  if (args.customer !== undefined) {
    const f = await findPartner(ctx, str(args.customer, 120), "customer");
    if (!f.ok) return err(f.msg);
    customer = f.p;
    header.customer_id = customer.id; header.customer_name = partnerName(customer); header.customer_code = customer.code;
  }
  if (args.quote_date !== undefined) header.quote_date = str(args.quote_date, 10);
  if (args.valid_until !== undefined) header.valid_until = str(args.valid_until, 10);
  if (args.note !== undefined) header.note = str(args.note, 2000);
  if (args.vat_rate !== undefined) { const v = num(args.vat_rate); if (v < 0 || v > 100) return err("vat_rate must be 0–100."); header.vat_rate = v; }
  if (args.vat_included !== undefined) header.vat_included = args.vat_included === true;
  if (args.discount_pct !== undefined) { const v = num(args.discount_pct); if (v < 0 || v > 100) return err("discount_pct must be 0–100."); header.header_discount_type = "percent"; header.header_discount_value = v; }
  if (args.shipping_fee !== undefined) { const v = num(args.shipping_fee); if (v < 0) return err("shipping_fee can't be negative."); header.shipping_fee = v; }

  let lines: Line[] | null = null; let warnings: string[] = [];
  if (args.lines !== undefined) {
    const r = await resolveLines(ctx, args.lines, "list");
    if (!r.ok) return err(r.msg);
    lines = r.lines; warnings = r.warnings;
  }
  const toQuoteLines = (ls: Line[]) => ls.map((l) => ({
    product_id: l.sku_id, sku: l.sku, product_name: l.name, qty: l.qty, unit: l.unit ?? "ชิ้น", unit_price: l.price,
    discount_type: "percent" as const, discount_value: l.discount_pct, tax_code: null, note: l.note,
  }));
  const estSubtotal = lines ? round2(lines.reduce((a, l) => a + l.qty * l.price * (1 - l.discount_pct / 100), 0)) : null;
  const rpc = rpcAsUser(ctx.admin, ctx.user.id);

  if (!editing) {
    if (!customer) return err("A new quotation needs customer.");
    if (!lines) return err("A new quotation needs lines.");
    if (args.confirm !== true) return json({
      say: T(ctx, `สร้างใบเสนอราคาร่างให้ ${partnerName(customer)} ${lines.length} รายการ ยอดก่อนภาษีประมาณ ${estSubtotal?.toLocaleString()} บาท ยืนยันไหมครับ`, `Create a draft quotation for ${partnerName(customer)}: ${lines.length} line(s), about ${estSubtotal?.toLocaleString()} before tax. Confirm?`),
      customer: partnerName(customer), lines: lines.map(lineView), estimated_subtotal: estSubtotal, header, warnings,
      note: "The ERP works out the number, VAT and the final total when it saves. It stays a draft until someone sends it from the ERP.",
      next: "Call again with confirm=true after a yes.",
    });
    const r = await runQuoteCreate(rpc, { header: { ...header, sale_person_name: ctx.user.name }, lines: toQuoteLines(lines), actor: ctx.user.name });
    if (r.status >= 300) return err(String(r.body.error ?? `The ERP refused (${r.status}).`));
    const id = String(r.body.id ?? "");
    const q = await findQuote(ctx, id);
    await writeAudit(ctx.admin, {
      action: "ai_connect.doc_create", entityType: "erp_playground_quote", entityId: id, actorId: ctx.user.id, actorName: ctx.user.name,
      metadata: { kind: "quotation", number: q?.quote_number ?? null, customer: partnerName(customer), lines: lines.length, via: viaLabel(ctx.token.client), changes: { quotation: { old: null, new: q?.quote_number ?? id } } },
    });
    return json({ say: T(ctx, `สร้างใบเสนอราคาร่าง ${String(q?.quote_number ?? "")} แล้วครับ ยอดรวม ${num(q?.grand_total).toLocaleString()} บาท`, `Draft quotation ${String(q?.quote_number ?? "")} created — total ${num(q?.grand_total).toLocaleString()}.`), result: "saved", quote_number: q?.quote_number, status: "draft", grand_total: q?.grand_total, erp_link: QT_LINK(), undo: "undo_last cancels this draft (kept, not deleted)." });
  }

  // แก้ใบเดิม — เฉพาะร่าง
  const cur = await findQuote(ctx, ref);
  if (!cur) return err("Quotation not found.");
  if (cur.status !== "draft") return err(`${String(cur.quote_number)} is no longer a draft (${String(cur.status)}) — edit it in the ERP.`);
  if (!lines && !Object.keys(header).length) return err("Nothing to change.");
  const id = String(cur.id);
  const { data: oldLines } = await ctx.admin.from("erp_playground_quote_lines").select(QT_LINE_COLS).eq("quote_id", id).order("sort_order");
  const before = { header: Object.fromEntries(Object.keys(header).map((k) => [k, cur[k] ?? null])), lines: lines ? (oldLines ?? []) : null };
  const preview: Record<string, unknown> = Object.fromEntries(Object.keys(header).filter((k) => k !== "customer_code").map((k) => [k, { old: cur[k] ?? null, new: header[k] }]));
  if (lines) preview.lines = { old: ((oldLines ?? []) as Record<string, unknown>[]).map((l) => `${l.sku ?? l.product_name} × ${l.qty} @ ${l.unit_price}`), new: lines.map(lineView) };
  if (args.confirm !== true) return json({ say: T(ctx, `แก้ใบเสนอราคาร่าง ${String(cur.quote_number)} ยืนยันไหมครับ`, `Update draft ${String(cur.quote_number)}. Confirm?`), quote_number: cur.quote_number, preview, ...(estSubtotal != null ? { estimated_subtotal: estSubtotal } : {}), warnings, next: "Call again with confirm=true after a yes." });
  const r = await runQuoteUpdate(rpc, ctx.admin, id, { header: Object.keys(header).length ? header : undefined, lines: lines ? toQuoteLines(lines) : undefined, actor: ctx.user.name }, { id: ctx.user.id, email: ctx.user.name });
  if (r.status >= 300) return err(String(r.body.error ?? `The ERP refused (${r.status}).`));
  const after = await findQuote(ctx, id);
  await writeAudit(ctx.admin, {
    action: "ai_connect.doc_edit", entityType: "erp_playground_quote", entityId: id, actorId: ctx.user.id, actorName: ctx.user.name,
    metadata: { kind: "quotation", number: cur.quote_number, before, via: viaLabel(ctx.token.client), changes: { ...preview, grand_total: { old: cur.grand_total, new: after?.grand_total ?? null } } },
  });
  return json({ say: T(ctx, `แก้ใบเสนอราคา ${String(cur.quote_number)} แล้วครับ ยอดรวม ${num(after?.grand_total).toLocaleString()} บาท`, `${String(cur.quote_number)} updated — total ${num(after?.grand_total).toLocaleString()}.`), result: "saved", grand_total: after?.grand_total, erp_link: QT_LINK(), undo: "undo_last puts the old values back." });
}

// ───────────────────────── ใบสั่งซื้อ (ร่าง) ─────────────────────────
const poLink = (id: string) => `${appBaseUrl()}/purchasing/po-list?open=${id}`;
const PO_HEAD_COLS = "id, po_no, status, seller_name, seller_partner_id, currency, order_date, expected_date, note, vat_rate, vat_included, grand_total";

async function findPo(ctx: AiConnectCtx, ref: string): Promise<Record<string, unknown> | null> {
  const r = UUID.test(ref) ? ref : docCodeFromSpeech(ref) || ref;
  const q = ctx.admin.from("purchase_orders_v2").select(PO_HEAD_COLS);
  const { data } = await (UUID.test(r) ? q.eq("id", r) : q.ilike("po_no", like(r))).maybeSingle();
  return (data as Record<string, unknown> | null) ?? null;
}

async function savePoDraft(ctx: AiConnectCtx, args: Record<string, unknown>): Promise<Result> {
  if (!ctx.can("products.edit")) return err("Purchase orders need products.edit (same as the ERP page).");
  for (const k of ["order_date", "expected_date"]) if (args[k] !== undefined && args[k] !== null && !DATE.test(str(args[k], 10))) return err(`${k} must be YYYY-MM-DD.`);
  const ref = str(args.po, 60);

  let supplier: Partner | null = null;
  if (args.supplier !== undefined) {
    const f = await findPartner(ctx, str(args.supplier, 120), "supplier");
    if (!f.ok) return err(f.msg);
    supplier = f.p;
  }
  let lines: Line[] | null = null; let warnings: string[] = [];
  if (args.lines !== undefined) {
    const r = await resolveLines(ctx, args.lines, "none");
    if (!r.ok) return err(r.msg);
    lines = r.lines; warnings = r.warnings;
    if (lines.some((l) => l.discount_pct)) return err("PO lines have no discount — put the net unit price in price.");
  }
  const currency = str(args.currency, 6).toUpperCase();
  const estTotal = lines ? round2(lines.reduce((a, l) => a + l.qty * l.price, 0)) : null;
  const toPoLines = (ls: Line[]) => ls.map((l) => ({ item_sku_id: l.sku_id, item_name: l.name, qty: l.qty, uom: l.unit, price: l.price }));

  if (!ref) {
    if (!supplier) return err("A new PO needs supplier.");
    if (!lines) return err("A new PO needs lines.");
    const cur = currency || str(supplier.default_currency, 6).toUpperCase() || "THB";
    const input = {
      seller_name: partnerName(supplier), seller_partner_id: supplier.id, currency: cur,
      order_date: str(args.order_date, 10) || undefined, expected_date: str(args.expected_date, 10) || null, note: str(args.note, 2000) || undefined,
      lines: toPoLines(lines), draft: true,
    };
    if (args.confirm !== true) return json({
      say: T(ctx, `สร้างใบสั่งซื้อร่างกับ ${partnerName(supplier)} ${lines.length} รายการ รวม ${estTotal?.toLocaleString()} ${cur} ยืนยันไหมครับ`, `Create a draft PO with ${partnerName(supplier)}: ${lines.length} line(s), ${estTotal?.toLocaleString()} ${cur}. Confirm?`),
      supplier: partnerName(supplier), currency: cur, lines: lines.map(lineView), estimated_total: estTotal, warnings,
      note: "It is saved as a DRAFT — someone presses 'สั่งกับร้านแล้ว' in the ERP to place it.",
      next: "Call again with confirm=true after a yes.",
    });
    const r = await createManualPo(ctx.admin, input, { id: ctx.user.id, name: ctx.user.name }, { via: "ai_connect" });
    if (!r.ok) return err(r.error);
    await writeAudit(ctx.admin, {
      action: "ai_connect.doc_create", entityType: "purchase_orders_v2", entityId: r.id, actorId: ctx.user.id, actorName: ctx.user.name,
      metadata: { kind: "po", number: r.po_no, supplier: partnerName(supplier), lines: r.line_count, via: viaLabel(ctx.token.client), changes: { po: { old: null, new: r.po_no } } },
    });
    return json({ say: T(ctx, `สร้างใบสั่งซื้อร่าง ${r.po_no} แล้วครับ`, `Draft PO ${r.po_no} created.`), result: "saved", po_no: r.po_no, status: PO_STATUS_LABEL[PO_DRAFT], grand_total: r.grand_total, erp_link: poLink(r.id), undo: "undo_last cancels this draft (kept, not deleted)." });
  }

  // แก้ใบเดิม — เฉพาะร่าง
  const cur = await findPo(ctx, ref);
  if (!cur) return err("Purchase order not found.");
  if (cur.status !== PO_DRAFT) return err(`${String(cur.po_no)} is no longer a draft (${PO_STATUS_LABEL[String(cur.status)] ?? String(cur.status)}) — edit it in the ERP.`);
  const header: Record<string, unknown> = {};
  if (supplier) { header.seller_name = partnerName(supplier); header.seller_partner_id = supplier.id; }
  if (currency) header.currency = currency;
  if (args.order_date !== undefined) header.order_date = str(args.order_date, 10) || null;
  if (args.expected_date !== undefined) header.expected_date = str(args.expected_date, 10) || null;
  if (args.note !== undefined) header.note = str(args.note, 2000) || null;
  if (args.vat_rate !== undefined) header.vat_rate = num(args.vat_rate);
  if (args.vat_included !== undefined) header.vat_included = args.vat_included === true;
  if (!lines && !Object.keys(header).length) return err("Nothing to change.");
  const id = String(cur.id);
  const { data: oldLines } = await ctx.admin.from("purchase_order_lines_v2").select("item_sku_id, item_name, qty, uom, price_est, is_active, sort_order").eq("po_id", id).order("sort_order");
  const activeOld = ((oldLines ?? []) as Record<string, unknown>[]).filter((l) => l.is_active !== false);
  const before = {
    header: Object.fromEntries(Object.keys(header).map((k) => [k, cur[k] ?? null])),
    lines: lines ? activeOld.map((l) => ({ item_sku_id: l.item_sku_id ?? null, item_name: l.item_name, qty: l.qty, uom: l.uom ?? null, price: l.price_est })) : null,
  };
  const preview: Record<string, unknown> = Object.fromEntries(Object.keys(header).filter((k) => k !== "seller_partner_id").map((k) => [k, { old: cur[k] ?? null, new: header[k] }]));
  if (lines) preview.lines = { old: activeOld.map((l) => `${l.item_name} × ${l.qty} @ ${l.price_est}`), new: lines.map(lineView) };
  if (args.confirm !== true) return json({ say: T(ctx, `แก้ใบสั่งซื้อร่าง ${String(cur.po_no)} ยืนยันไหมครับ`, `Update draft PO ${String(cur.po_no)}. Confirm?`), po_no: cur.po_no, preview, ...(estTotal != null ? { estimated_total: estTotal } : {}), warnings, next: "Call again with confirm=true after a yes." });
  const r = await runPoEdit(ctx.admin, { po_id: id, header: header as PoHeader, ...(lines ? { lines: toPoLines(lines) } : {}) }, { id: ctx.user.id, email: ctx.user.name });
  if (r.status >= 300) return err(String(r.body.error ?? `The ERP refused (${r.status}).`));
  await writeAudit(ctx.admin, {
    action: "ai_connect.doc_edit", entityType: "purchase_orders_v2", entityId: id, actorId: ctx.user.id, actorName: ctx.user.name,
    metadata: { kind: "po", number: cur.po_no, before, via: viaLabel(ctx.token.client), changes: { ...preview, grand_total: { old: cur.grand_total, new: r.body.total ?? null } } },
  });
  return json({ say: T(ctx, `แก้ใบสั่งซื้อ ${String(cur.po_no)} แล้วครับ`, `PO ${String(cur.po_no)} updated.`), result: "saved", grand_total: r.body.total ?? null, erp_link: poLink(id), undo: "undo_last puts the old values back." });
}

// ───────────────────────── ย้อน (เรียกจาก undo_last) ─────────────────────────
export function describeDocUndo(ctx: AiConnectCtx, action: string, m: Record<string, unknown>): string {
  const kind = m.kind === "design_sheet" ? T(ctx, "ใบงาน", "design sheet") : m.kind === "quotation" ? T(ctx, "ใบเสนอราคา", "quotation") : T(ctx, "ใบสั่งซื้อ", "PO");
  const label = String(m.number ?? m.code ?? "");
  return action === "ai_connect.doc_create"
    ? T(ctx, `การสร้าง${kind}ร่าง ${label} (จะยกเลิกใบ ไม่ลบ)`, `creating draft ${kind} ${label} (it will be cancelled, not deleted)`)
    : T(ctx, `การแก้${kind} ${label}`, `the edit of ${kind} ${label}`);
}

export async function undoDocChange(ctx: AiConnectCtx, action: string, id: string | null, m: Record<string, unknown>): Promise<{ ok: boolean; note: string }> {
  if (!id) return { ok: false, note: "nothing to undo" };
  const actor = { id: ctx.user.id, email: ctx.user.name };
  const before = (m.before && typeof m.before === "object" ? m.before : {}) as Record<string, unknown>;

  if (m.kind === "design_sheet") {
    if (!Object.keys(before).length) return { ok: false, note: "nothing to restore" };
    const r = await runDesignSheetPatch(id, before as DsPatchBody, actor, (p) => ctx.can(p));
    return r.status < 300 ? { ok: true, note: "old values restored" } : { ok: false, note: String(r.body.error ?? "couldn't restore") };
  }

  if (m.kind === "quotation") {
    const cur = await findQuote(ctx, id);
    if (!cur) return { ok: false, note: "quotation not found" };
    if (cur.status !== "draft") return { ok: false, note: `it is no longer a draft (${String(cur.status)}) — change it in the ERP` };
    const rpc = rpcAsUser(ctx.admin, ctx.user.id);
    if (action === "ai_connect.doc_create") {
      const { error } = await rpc("erp_playground_quote_transition", { p_id: id, p_action: "cancel", p_actor: ctx.user.name, p_reason: `undo (${viaLabel(ctx.token.client)})` });
      return error ? { ok: false, note: error.message } : { ok: true, note: "draft quotation cancelled (kept in the ERP)" };
    }
    const header = (before.header && typeof before.header === "object" ? before.header : {}) as Record<string, unknown>;
    const lines = Array.isArray(before.lines) ? (before.lines as Record<string, unknown>[]) : null;
    const r = await runQuoteUpdate(rpc, ctx.admin, id, { header: Object.keys(header).length ? header : undefined, lines: lines ? (lines as never) : undefined, actor: ctx.user.name }, actor);
    return r.status < 300 ? { ok: true, note: "old values restored" } : { ok: false, note: String(r.body.error ?? "couldn't restore") };
  }

  // ใบสั่งซื้อ
  const cur = await findPo(ctx, id);
  if (!cur) return { ok: false, note: "purchase order not found" };
  if (cur.status !== PO_DRAFT) return { ok: false, note: `it is no longer a draft (${PO_STATUS_LABEL[String(cur.status)] ?? String(cur.status)}) — change it in the ERP` };
  if (action === "ai_connect.doc_create") {
    const { error } = await ctx.admin.from("purchase_orders_v2").update({ status: "cancelled" }).eq("id", id).eq("status", PO_DRAFT);
    if (error) return { ok: false, note: error.message };
    await writeAudit(ctx.admin, { action: "cancel", entityType: "purchase_orders_v2", entityId: id, actorId: ctx.user.id, actorName: ctx.user.name, metadata: { po_no: cur.po_no, reason: `undo (${viaLabel(ctx.token.client)})`, via: viaLabel(ctx.token.client), changes: { status: { old: PO_DRAFT, new: "cancelled" } } } });
    return { ok: true, note: "draft PO cancelled (kept in the ERP)" };
  }
  const header = (before.header && typeof before.header === "object" ? before.header : {}) as Record<string, unknown>;
  const lines = Array.isArray(before.lines) ? (before.lines as { item_sku_id: string | null; item_name: string; qty: number; uom: string | null; price: number }[]) : null;
  const r = await runPoEdit(ctx.admin, { po_id: id, header: header as PoHeader, ...(lines ? { lines } : {}) }, actor);
  return r.status < 300 ? { ok: true, note: "old values restored" } : { ok: false, note: String(r.body.error ?? "couldn't restore") };
}
