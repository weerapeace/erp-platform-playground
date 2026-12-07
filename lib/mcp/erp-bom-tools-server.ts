/**
 * 🧵 ร่างสูตรการผลิต (BOM) ผ่าน Claude — เจ้าของเลือกข้อ 5 (2026-12-07) · สเปก BOM §3
 *   bom_draft op:
 *     view    สูตรปัจจุบันของ SKU (ลำดับ · รหัส · ชื่อ · จำนวน หน่วย) — ใช้อ้าง index ตอนแก้/ลบ
 *     search  ค้นวัตถุดิบในคลังจริงจากชื่อ/คำค้น (คำเรียกช่างที่อนุมัติขึ้นก่อน) · ราคา/สต็อก เฉพาะคนมีสิทธิ์ดูต้นทุน
 *     submit  ส่ง "คำขอแก้สูตร" เข้าคิวรออนุมัติ (bom_change_requests — คิวเดียวกับปุ่มขอแก้สูตรในหน้า ERP)
 *             เรียกแบบไม่ confirm ก่อน = พรีวิว (เทียบของเดิม → ใหม่) · confirm=true หลังผู้ใช้ตกลง
 *   ⚠️ ไม่เขียน bom_lines ตรง · ห้ามเดารหัส: material_code ต้องมีจริงในคลัง ไม่งั้นปฏิเสธ (ไม่รู้รหัส = ใช้ free_text ให้คนอนุมัติจับคู่)
 *   ย้อน: ผู้ขอกด "ยกเลิกคำขอ" ในคิวคำขอแก้สูตร (คำขอยังไม่แตะสูตรจริงจนกว่าจะอนุมัติ)
 */
import { appBaseUrl } from "@/lib/app-url";
import { writeAudit } from "@/lib/audit";
import { notifyEvent } from "@/lib/board-notify";
import { COST_PERM } from "@/lib/cost-access";
import { viaLabel, type AiConnectCtx } from "@/lib/ai-connect-server";
import { candidatesForOps, loadBaseBom, materialsByCode } from "@/lib/bom-ai-draft-server";
import type { DraftOp } from "@/lib/bom-ai-draft";

type Content = { type: "text"; text: string };
type Result = { content: Content[]; isError?: boolean };
const json = (v: unknown): Result => ({ content: [{ type: "text", text: JSON.stringify(v, null, 1) }] });
const err = (msg: string): Result => ({ content: [{ type: "text", text: msg }], isError: true });
const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : "");
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null);

export const BOM_TOOLS = [
  {
    name: "bom_draft",
    title: "Draft a change to a production recipe (BOM) — goes to the approval queue",
    description: "Production recipe (BOM) of a child SKU. op='view' + product (SKU code): current lines with index, material code, name, qty, unit. op='search' + items [{name, keywords?}]: real materials from the ERP stock list for each item (approved shop-floor nicknames first) — NEVER invent a material code; if nothing fits, use free_text. op='submit' + product + changes [{action: add|change|remove, index (for change/remove, from view), material_code (from search), free_text (name only, when the code is unknown), qty, uom, raw (the user's words)}] + optional base_product (copy that SKU's recipe first) + note: creates a change REQUEST that a manager must approve — the real recipe is not changed. Call submit WITHOUT confirm first (preview old → new), then confirm=true after a yes. To undo, the requester cancels it in the ERP request queue.",
    inputSchema: {
      type: "object",
      properties: {
        op: { type: "string", enum: ["view", "search", "submit"] },
        product: { type: "string", description: "Child SKU code whose recipe to view/change" },
        base_product: { type: "string", description: "submit: start from this SKU's recipe instead" },
        items: { type: "array", items: { type: "object", properties: { name: { type: "string" }, keywords: { type: "array", items: { type: "string" } } }, required: ["name"], additionalProperties: false } },
        changes: {
          type: "array",
          items: {
            type: "object",
            properties: {
              action: { type: "string", enum: ["add", "change", "remove"] }, index: { type: "number" },
              material_code: { type: "string" }, free_text: { type: "string" },
              qty: { type: "number" }, uom: { type: "string" }, raw: { type: "string" },
            },
            required: ["action"], additionalProperties: false,
          },
        },
        note: { type: "string" },
        confirm: { type: "boolean" },
      },
      required: ["op"], additionalProperties: false,
    },
    annotations: { readOnlyHint: false },
  },
] as const;
export type BomToolName = (typeof BOM_TOOLS)[number]["name"];
export const isBomTool = (v: string): v is BomToolName => BOM_TOOLS.some((t) => t.name === v);

/** คอลัมน์ที่ตัวบันทึกสูตรรับ (ชุดเดียวกับ toSaveLine ของป๊อปขอแก้สูตร) — บรรทัดเดิมเก็บทั้งก้อน อนุมัติแล้วข้อมูลไม่หาย */
const SAVE_KEYS = ["slot_code", "component_sku", "component_name", "qty", "uom", "waste_percent", "is_optional", "sequence", "source", "odoo_bom_line_id",
  "calc_mode", "cut_block_id", "cut_block_code", "piece_name", "pieces", "cut_width", "cut_length", "face_width_cm", "sheet_width", "sheet_length",
  "material_type", "size_variant", "size_dim", "size_values", "no_rotate", "supply_form", "shape", "sku_ack"] as const;
const toReqLine = (r: Record<string, unknown>, i: number) => {
  const o: Record<string, unknown> = {};
  for (const k of SAVE_KEYS) o[k] = r[k] ?? null;
  o.sequence = i + 1;
  return o;
};
const brief = (l: Record<string, unknown>) => `${l.component_sku ?? "(free text)"} · ${l.component_name ?? ""} · ${l.qty ?? ""} ${l.uom ?? ""}`.trim();

export async function runBomTool(ctx: AiConnectCtx, _name: BomToolName, args: Record<string, unknown>): Promise<Result> {
  if (!ctx.can("products.view")) return err("This account has no permission to view products (products.view).");
  const op = str(args.op, 10);
  const canCost = ctx.can(COST_PERM);

  if (op === "search") {
    const items = (Array.isArray(args.items) ? args.items : []).slice(0, 20).map((x) => (x ?? {}) as Record<string, unknown>);
    if (!items.length) return err("Give items: [{name, keywords?}].");
    const ops: DraftOp[] = items.map((it) => {
      const name = str(it.name, 120);
      const kw = (Array.isArray(it.keywords) ? it.keywords : []).map((k) => str(k, 40)).filter(Boolean);
      return { action: "add", target_index: null, raw: name, name, keywords: kw.length ? kw : [name], qty: null, uom: null, confidence: 1, unclear: [] };
    });
    const cands = await candidatesForOps(ctx.admin, ops, { canCost });
    return json({
      results: items.map((it, i) => ({
        name: str(it.name, 120),
        candidates: cands[i].map((c) => ({ code: c.code, name: c.name, group: c.material_type, uom: c.uom_name, width_cm: c.fabric_width_cm, has_image: !!c.image_key,
          ...(canCost ? { price: c.standard_price ?? null, stock: c.stock ?? null } : {}), ...(c.via_alias ? { approved_nickname: c.via_alias } : {}) })),
      })),
      rule: "Show the options to the user and let them pick when there is more than one. Never make up a code — if none fits, submit it as free_text.",
    });
  }

  const product = str(args.product, 60);
  if (!product) return err("Give product = the child SKU code.");
  const cur = await loadBaseBom(ctx.admin, product);

  if (op === "view") {
    if (!cur) return json({ product, recipe: null, message: "This SKU has no recipe yet — submit 'add' changes to request one (a manager creates it on approval)." });
    return json({ product: cur.product_sku, bom_code: cur.bom_code, version: cur.version,
      lines: cur.lines.map((l, i) => ({ index: i, code: l.component_sku ?? null, name: l.component_name ?? null, qty: l.qty, uom: l.uom, cut_block: l.cut_block_code ?? null })) });
  }
  if (op !== "submit") return err("op must be view, search or submit.");
  if (ctx.mode === "read") return err("This connection is read-only.");

  const changes = (Array.isArray(args.changes) ? args.changes : []).slice(0, 60).map((x) => (x ?? {}) as Record<string, unknown>);
  const baseProduct = str(args.base_product, 60);
  const base = baseProduct ? await loadBaseBom(ctx.admin, baseProduct) : null;
  if (baseProduct && !base) return err(`No recipe found for base_product "${baseProduct}".`);
  if (!changes.length && !base) return err("Give changes (or base_product).");

  const codes = await materialsByCode(ctx.admin, changes.map((c) => str(c.material_code, 60)).filter(Boolean));
  const startRows = (base ?? cur)?.lines ?? [];
  let lines = startRows.map((r, i) => toReqLine(r, i));
  const problems: string[] = [];
  const removeIdx = new Set<number>();
  const added: Record<string, unknown>[] = [];
  const changedDesc: string[] = [];
  changes.forEach((c, n) => {
    const action = str(c.action, 10);
    const idx = num(c.index);
    const code = str(c.material_code, 60);
    const free = str(c.free_text, 120);
    const mat = code ? codes.get(code.toLowerCase()) : undefined;
    if (code && !mat) { problems.push(`#${n + 1}: material code "${code}" is not in the ERP — use op=search, or send free_text`); return; }
    const raw = str(c.raw, 200);
    const ai = { ai_source: "claude", ai_raw: raw || brief({ component_sku: code || null, component_name: free, qty: c.qty, uom: c.uom }), ai_confidence: 1 };
    if (action === "add") {
      if (!mat && !free) { problems.push(`#${n + 1}: add needs material_code or free_text`); return; }
      const qty = num(c.qty);
      if (!(qty != null && qty > 0)) { problems.push(`#${n + 1}: add needs qty > 0`); return; }
      added.push({
        slot_code: null, component_sku: mat?.code ?? null, component_name: mat?.name ?? free, qty, uom: str(c.uom, 20) || mat?.uom_name || null,
        waste_percent: mat?.loss_percent ?? 0, is_optional: false, source: "manual", calc_mode: "manual", pieces: 1, material_type: mat?.material_type ?? null,
        face_width_cm: mat?.fabric_width_cm ?? null, free_text: !mat, ...ai,
      });
      return;
    }
    if (idx == null || !Number.isInteger(idx) || idx < 0 || idx >= lines.length) { problems.push(`#${n + 1}: ${action} needs a valid index (0–${lines.length - 1}) from op=view${base ? " of base_product" : ""}`); return; }
    if (action === "remove") { removeIdx.add(idx); return; }
    if (action === "change") {
      const l = { ...lines[idx] };
      if (mat) Object.assign(l, { component_sku: mat.code, component_name: mat.name, material_type: mat.material_type ?? l.material_type });
      else if (free) Object.assign(l, { component_sku: null, component_name: free, free_text: true });
      const qty = num(c.qty);
      if (qty != null) { if (qty < 0) { problems.push(`#${n + 1}: qty must be ≥ 0`); return; } l.qty = qty; }
      if (str(c.uom, 20)) l.uom = str(c.uom, 20);
      changedDesc.push(`${brief(lines[idx])} → ${brief(l)}`);
      lines[idx] = { ...l, ...ai };
      return;
    }
    problems.push(`#${n + 1}: unknown action "${action}"`);
  });
  if (problems.length) return err(`Nothing sent. Fix these first:\n- ${problems.join("\n- ")}`);
  lines = [...lines.filter((_, i) => !removeIdx.has(i)), ...added].map((l, i) => ({ ...l, sequence: i + 1 }));

  const baseLines = (cur?.lines ?? []).map((r, i) => toReqLine(r, i));
  const preview = {
    product, recipe: cur ? `${cur.bom_code} · ${cur.version ?? "—"}` : "(none yet)", base_from: base ? `${base.product_sku} (${base.bom_code})` : null,
    removed: base ? null : [...removeIdx].map((i) => brief(baseLines[i] ?? {})),
    changed: changedDesc,
    added: added.map(brief),
    free_text_lines: lines.filter((l) => !l.component_sku).length,
    total_lines_after: lines.length,
  };
  if (args.confirm !== true) return json({ preview, next: "Show this to the user. After a yes, call again with confirm=true. It becomes a REQUEST for a manager to approve (the real recipe does not change yet)." });

  const note = [str(args.note, 500), `✨ ร่างผ่าน ${viaLabel(ctx.token.client)}${base ? ` · ฐานจากสูตร ${base.product_sku} (${base.bom_code})` : ""}`].filter(Boolean).join("\n");
  const { data, error } = await ctx.admin.from("bom_change_requests").insert({
    bom_id: cur?.id ?? null, bom_code: cur?.bom_code ?? null, bom_version: cur?.version ?? null,
    product_sku: cur?.product_sku ?? product, product_name: cur?.product_name ?? null, mo_no: null,
    base_lines: baseLines, lines, note, requested_by: ctx.user.id, requested_by_name: ctx.user.name,
  }).select("id").single();
  if (error) return err(`Could not create the request: ${error.message}`);
  const id = (data as { id: string }).id;
  await writeAudit(ctx.admin, {
    action: "create", entityType: "bom_change_requests", entityId: id, actorId: ctx.user.id, actorName: ctx.user.name,
    metadata: { product_sku: product, bom_code: cur?.bom_code ?? null, lines: lines.length, via: viaLabel(ctx.token.client), ai_client: ctx.token.client },
  }).catch(() => { /* audit ห้ามบล็อกงานหลัก */ });
  await notifyEvent(ctx.admin, "bom_request.created", "bom_change_requests", id, ctx.user.id, {
    sku: product, actor: ctx.user.name, lines: String(lines.length), note: args.note ? ` · ${str(args.note, 200)}` : "",
  }).catch(() => { /* best-effort */ });
  return json({ ok: true, request_id: id, preview, message: "Sent to the approval queue (คำขอแก้สูตร). The real recipe changes only after a manager approves. The requester can cancel it in the queue.", link: `${appBaseUrl()}/master/work-board` });
}
