/**
 * 👥 ลูกค้า + ซัพพลายเออร์ ผ่าน Claude (สเปก MCP เต็ม รอบ D1 · เจ้าของเลือก 2026-12-03)
 *   find_partners  = ค้นลูกค้า/ซัพพลายเออร์ (ชื่อ · รหัส · เบอร์ · เลขภาษี) — อ่านอย่างเดียว
 *   save_partner   = เพิ่ม / แก้ข้อมูล (ชื่อ เบอร์ อีเมล LINE ที่อยู่ เลขภาษี/สาขา เครดิต วงเงิน lead time โน้ต แท็ก บทบาทลูกค้า/ซัพพลายเออร์)
 *                    archive = เก็บเข้าคลัง (is_active=false · กู้ได้) · ไม่แตะเลขบัญชีธนาคาร (ข้อมูลอ่อนไหว — แก้ใน ERP)
 *   ตาราง partners_v2 (ตัวเดียวกับหน้า ERP · บังคับมีอย่างน้อย 1 บทบาท) · สิทธิ์ customers.* / suppliers.* ตามบทบาทของรายการ
 *   ทุกครั้ง: พรีวิว old → new → confirm → audit (changes) → undo_last คืนค่าเดิม
 */
import { appBaseUrl } from "@/lib/app-url";
import { auditDiff, writeAudit } from "@/lib/audit";
import { viaLabel, type AiConnectCtx } from "@/lib/ai-connect-server";

type Content = { type: "text"; text: string };
type Result = { content: Content[]; isError?: boolean };
const json = (v: unknown): Result => ({ content: [{ type: "text", text: JSON.stringify(v, null, 1) }] });
const err = (msg: string): Result => ({ content: [{ type: "text", text: msg }], isError: true });
const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : "");
const T = (ctx: AiConnectCtx, th: string, en: string) => (ctx.lang === "th" ? th : en);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const like = (v: string) => v.replace(/[%_,()]/g, "");

/** ช่องที่ Claude แก้ได้ (ชนิด) — ไม่รวมบัญชีธนาคาร/นามบัตร (อ่อนไหว/รูป) */
export const PARTNER_FIELDS: Record<string, "text" | "number" | "bool"> = {
  code: "text", name_th: "text", name_en: "text", display_name: "text", is_customer: "bool", is_supplier: "bool", is_company: "bool",
  phone: "text", mobile: "text", email: "text", line_id: "text", website: "text",
  address_line: "text", sub_district: "text", district: "text", province: "text", postal_code: "text", country: "text",
  tax_id: "text", tax_branch: "text", payment_terms_days: "number", credit_limit: "number", default_currency: "text",
  purchase_credit_term: "text", purchase_lead_time: "text", supplier_lead_time_days: "number", ship_before_pay: "bool", buy_bill: "bool",
  notes: "text", tags: "text",
};
const COLS = ["id", "is_active", ...Object.keys(PARTNER_FIELDS)].join(", ");

export const PARTNER_TOOLS = [
  {
    name: "find_partners",
    title: "Find customers / suppliers",
    description: "Search customers and suppliers by name, code, phone or tax id. role='customer' | 'supplier' to filter. Returns id, code, names, roles, phone, tax id, address, credit terms, erp_link. Read-only.",
    inputSchema: { type: "object", properties: { query: { type: "string" }, role: { type: "string", enum: ["customer", "supplier"] }, include_archived: { type: "boolean" } }, required: ["query"], additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "save_partner",
    title: "Add or edit a customer / supplier",
    description: `Add a new customer/supplier (partner omitted, fields.name_th + is_customer/is_supplier) or edit one (partner = id/code/exact name from find_partners). fields: ${Object.keys(PARTNER_FIELDS).join(", ")}. archive=true moves it to the archive (restorable). Bank account details are not editable here. Call WITHOUT confirm first (old → new), then confirm=true after a yes. undo_last puts the old values back.`,
    inputSchema: {
      type: "object",
      properties: { partner: { type: "string" }, fields: { type: "object", additionalProperties: true }, archive: { type: "boolean" }, restore: { type: "boolean" }, confirm: { type: "boolean" } },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false },
  },
] as const;
export type PartnerToolName = (typeof PARTNER_TOOLS)[number]["name"];
export const isPartnerTool = (v: string): v is PartnerToolName => PARTNER_TOOLS.some((t) => t.name === v);

type Row = Record<string, unknown> & { id: string; is_customer: boolean | null; is_supplier: boolean | null; name_th: string | null; code: string | null; is_active: boolean | null };
const canSee = (ctx: AiConnectCtx, r: { is_customer?: boolean | null; is_supplier?: boolean | null }) => (r.is_customer && ctx.can("customers.view")) || (r.is_supplier && ctx.can("suppliers.view"));
const canEdit = (ctx: AiConnectCtx, r: { is_customer?: boolean | null; is_supplier?: boolean | null }, kind: "edit" | "create") => (!!r.is_customer && ctx.can(`customers.${kind}`)) || (!!r.is_supplier && ctx.can(`suppliers.${kind}`));
const link = (id: string) => `${appBaseUrl()}/master/partners?open=${id}`;
const brief = (r: Row) => ({
  id: r.id, code: r.code ?? undefined, name: r.name_th, name_en: r.name_en || undefined, roles: [r.is_customer && "customer", r.is_supplier && "supplier"].filter(Boolean),
  phone: r.phone || r.mobile || undefined, email: r.email || undefined, tax_id: r.tax_id || undefined,
  address: [r.address_line, r.sub_district, r.district, r.province, r.postal_code].filter(Boolean).join(" ") || undefined,
  credit_days: r.payment_terms_days ?? undefined, archived: r.is_active === false || undefined, erp_link: link(r.id),
});

export async function runPartnerTool(ctx: AiConnectCtx, name: PartnerToolName, args: Record<string, unknown>): Promise<Result> {
  if (!ctx.can("customers.view") && !ctx.can("suppliers.view")) return err("No permission to view customers or suppliers.");
  if (name === "find_partners") {
    const q = str(args.query, 80);
    if (!q) return err("Give a name, code, phone or tax id.");
    let qb = ctx.admin.from("partners_v2").select(COLS).or(["name_th", "name_en", "display_name", "code", "phone", "mobile", "tax_id"].map((c) => `${c}.ilike.%${like(q)}%`).join(",")).limit(15);
    if (args.include_archived !== true) qb = qb.not("is_active", "is", false);
    if (args.role === "customer") qb = qb.eq("is_customer", true);
    if (args.role === "supplier") qb = qb.eq("is_supplier", true);
    const { data } = await qb;
    const rows = ((data ?? []) as unknown as Row[]).filter((r) => canSee(ctx, r));
    return json({ say: T(ctx, rows.length ? `เจอ ${rows.length} ราย` : "ไม่เจอครับ", rows.length ? `Found ${rows.length}.` : "Nothing found."), results: rows.map(brief) });
  }
  return savePartner(ctx, args);
}

function cleanFields(raw: unknown): { patch: Record<string, unknown>; bad: string[] } {
  const patch: Record<string, unknown> = {}; const bad: string[] = [];
  for (const [k, v] of Object.entries((raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>)) {
    const t = PARTNER_FIELDS[k];
    if (!t) { bad.push(`${k} (not editable here)`); continue; }
    if (t === "bool") { if (typeof v === "boolean") patch[k] = v; else if (["true", "false"].includes(String(v))) patch[k] = String(v) === "true"; else bad.push(`${k} must be true/false`); continue; }
    if (t === "number") { if (v === null || v === "") { patch[k] = null; continue; } const n = Number(String(v).replace(/[,฿\s]/g, "")); if (Number.isFinite(n) && n >= 0) patch[k] = n; else bad.push(`${k} must be a number`); continue; }
    const s = v == null ? "" : String(v).trim().slice(0, k === "notes" ? 2000 : 300);
    if (k === "email" && s && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)) { bad.push("email looks wrong"); continue; }
    if (k === "tax_id" && s && !/^\d{13}$/.test(s.replace(/[-\s]/g, ""))) { bad.push("tax_id must be 13 digits"); continue; }
    patch[k] = k === "tax_id" ? s.replace(/[-\s]/g, "") || null : s || null;
  }
  return { patch, bad };
}

async function savePartner(ctx: AiConnectCtx, args: Record<string, unknown>): Promise<Result> {
  if (ctx.mode === "read") return err("This connection is read-only.");
  const { patch, bad } = cleanFields(args.fields);
  if (bad.length) return err(`Fix these: ${bad.join(" · ")}`);
  const ref = str(args.partner, 120);
  // ── เพิ่มใหม่ ──
  if (!ref) {
    if (!patch.name_th) return err("A new customer/supplier needs fields.name_th.");
    if (!patch.is_customer && !patch.is_supplier) return err("Say whether it is a customer, a supplier or both (is_customer / is_supplier).");
    if (!canEdit(ctx, patch, "create")) return err("No permission to create this kind of partner (customers.create / suppliers.create).");
    const { data: dup } = await ctx.admin.from("partners_v2").select("id, name_th, code").ilike("name_th", like(String(patch.name_th))).limit(3);
    if (args.confirm !== true) return json({ say: T(ctx, `เพิ่ม${patch.is_customer ? "ลูกค้า" : ""}${patch.is_customer && patch.is_supplier ? "/" : ""}${patch.is_supplier ? "ซัพพลายเออร์" : ""} "${patch.name_th}" ยืนยันไหมครับ`, `Add "${patch.name_th}". Confirm?`), will_create: patch, similar_names: (dup ?? []).length ? dup : undefined, next: "Call again with confirm=true after a yes." });
    const { data, error } = await ctx.admin.from("partners_v2").insert({ ...patch, is_company: patch.is_company ?? true, is_active: true }).select(COLS).single();
    if (error || !data) return err(`The ERP couldn't save it: ${error?.message ?? "unknown"}`);
    const row = data as unknown as Row;
    await writeAudit(ctx.admin, { action: "ai_connect.partner_create", entityType: "partners_v2", entityId: row.id, actorId: ctx.user.id, actorName: ctx.user.name, metadata: { name: row.name_th, via: viaLabel(ctx.token.client), changes: auditDiff({}, patch) } });
    return json({ say: T(ctx, `เพิ่ม "${row.name_th}" แล้วครับ`, `Added "${row.name_th}".`), result: "saved", partner: brief(row), undo: "undo_last archives it." });
  }
  // ── หาตัวเดิม ──
  const q = like(ref);
  const { data: hits } = UUID.test(ref)
    ? await ctx.admin.from("partners_v2").select(COLS).eq("id", ref).limit(1)
    : await ctx.admin.from("partners_v2").select(COLS).or(`code.ilike.${q},name_th.ilike.${q},name_en.ilike.${q},display_name.ilike.${q}`).limit(3);
  const list = (hits ?? []) as unknown as Row[];
  if (list.length !== 1) return err(list.length ? `Several match "${ref}" — use find_partners and pass the id.` : `"${ref}" not found — use find_partners.`);
  const cur = list[0];
  if (!canEdit(ctx, cur, "edit")) return err("No permission to edit this partner (customers.edit / suppliers.edit).");
  if (args.archive === true || args.restore === true) {
    const toActive = args.restore === true;
    if (args.confirm !== true) return json({ say: T(ctx, `${toActive ? "กู้คืน" : "เก็บเข้าคลัง"} "${cur.name_th}" ยืนยันไหมครับ`, `${toActive ? "Restore" : "Archive"} "${cur.name_th}". Confirm?`), next: "Call again with confirm=true after a yes." });
    await ctx.admin.from("partners_v2").update({ is_active: toActive }).eq("id", cur.id);
    await writeAudit(ctx.admin, { action: "ai_connect.partner_update", entityType: "partners_v2", entityId: cur.id, actorId: ctx.user.id, actorName: ctx.user.name, metadata: { name: cur.name_th, before: { is_active: cur.is_active }, via: viaLabel(ctx.token.client), changes: { is_active: { old: cur.is_active, new: toActive } } } });
    return json({ say: T(ctx, `${toActive ? "กู้คืน" : "เก็บเข้าคลัง"}แล้วครับ`, toActive ? "Restored." : "Archived."), result: "saved", undo: "undo_last reverses it." });
  }
  const changed: Record<string, unknown> = {}; const before: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) if (String(cur[k] ?? "") !== String(v ?? "")) { changed[k] = v; before[k] = cur[k] ?? null; }
  if (!Object.keys(changed).length) return json({ say: T(ctx, "ไม่มีอะไรเปลี่ยนครับ", "Nothing to change."), result: "nothing_changed" });
  const nextRoles = { is_customer: changed.is_customer ?? cur.is_customer, is_supplier: changed.is_supplier ?? cur.is_supplier };
  if (!nextRoles.is_customer && !nextRoles.is_supplier) return err("It must stay a customer, a supplier or both.");
  if (args.confirm !== true) return json({ say: T(ctx, `แก้ "${cur.name_th}" ${Object.keys(changed).length} ช่อง ยืนยันไหมครับ`, `Update ${Object.keys(changed).length} field(s) of "${cur.name_th}". Confirm?`), preview: Object.fromEntries(Object.keys(changed).map((k) => [k, { old: before[k], new: changed[k] }])), next: "Call again with confirm=true after a yes." });
  const { error } = await ctx.admin.from("partners_v2").update(changed).eq("id", cur.id);
  if (error) return err(`The ERP couldn't save it: ${error.message}`);
  await writeAudit(ctx.admin, { action: "ai_connect.partner_update", entityType: "partners_v2", entityId: cur.id, actorId: ctx.user.id, actorName: ctx.user.name, metadata: { name: cur.name_th, before, via: viaLabel(ctx.token.client), changes: auditDiff(before, changed) } });
  return json({ say: T(ctx, `แก้ "${cur.name_th}" แล้วครับ`, `Updated "${cur.name_th}".`), result: "saved", changed: Object.keys(changed), erp_link: link(cur.id), undo: "undo_last puts the old values back." });
}

export async function undoPartner(ctx: AiConnectCtx, action: string, id: string | null, m: Record<string, unknown>): Promise<{ ok: boolean; note: string }> {
  if (!id) return { ok: false, note: "nothing to undo" };
  if (action === "ai_connect.partner_create") {
    const { error } = await ctx.admin.from("partners_v2").update({ is_active: false }).eq("id", id);
    return error ? { ok: false, note: "couldn't archive it" } : { ok: true, note: "the new partner was archived" };
  }
  const before = (m.before && typeof m.before === "object" ? m.before : {}) as Record<string, unknown>;
  if (!Object.keys(before).length) return { ok: false, note: "nothing to restore" };
  const { error } = await ctx.admin.from("partners_v2").update(before).eq("id", id);
  return error ? { ok: false, note: "couldn't restore the old values" } : { ok: true, note: "old values restored" };
}
