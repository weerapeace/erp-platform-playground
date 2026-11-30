/**
 * 🧰 เครื่องมือของประตู ERP ที่ Claude / Codex เรียกได้ (MCP tools) — เรียกจาก app/api/mcp/route.ts
 *   ทุกเครื่องมือทำได้เท่าสิทธิ์ของเจ้าของรหัส (ctx.can · สิทธิ์ระดับฟิลด์ตามตำแหน่ง) · ทุกครั้งลง audit (ai_connect.tool)
 *   ไม่เรียก GPT ของ ERP เลย — AI ภายนอกคิด/เขียนเองด้วยแพ็กเกจของผู้ใช้ (ไม่กินเครดิตศูนย์ AI)
 * เพิ่มเครื่องมือใหม่ → เพิ่มใน ERP_TOOLS + handler ใน runTool (+ docs/ai-connect.md)
 */
import { appBaseUrl } from "@/lib/app-url";
import { writeAudit } from "@/lib/audit";
import { getFieldAccessForRole } from "@/lib/field-permissions";
import { r2GetObject } from "@/lib/r2";
import { parentImageKeyGroups, type ImageGroup } from "@/lib/product-image-keys";
import { searchParentSkus } from "@/lib/parent-sku-search-server";
import { FIELD_SHAPE, loadProductWritingFacts, loadWritingPrompts } from "@/lib/product-writing-context-server";
import { DESC_AI_MEMORY_KEY, memoryFor, normalizeMemory } from "@/lib/desc-ai-memory";
import { saveProductText } from "@/lib/product-text-save-server";
import { createDraft, draftProductLabels, listDrafts } from "@/lib/ai-drafts-server";
import { viaLabel, type AiConnectCtx } from "@/lib/ai-connect-server";
import { AI_TEXT_FIELDS, DRAFT_STATUS_LABEL, aiFieldLabel, cleanMeanings, cleanTextPatch, readsThai, uiLang } from "@/lib/ai-connect";
import { TASK_TOOLS, isTaskTool, runTaskTool } from "@/lib/mcp/erp-task-tools-server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PARENT_PAGE = "/master/parent-skus";

export type ToolContent = { type: "text"; text: string } | { type: "image"; data: string; mimeType: string };
export type ToolResult = { content: ToolContent[]; isError?: boolean };

const textFieldProps = Object.fromEntries(AI_TEXT_FIELDS.map((f) => [f.key, { type: "string", description: `${f.en} — ${f.th}` }]));

/** รายการเครื่องมือ (MCP tools/list) — คำอธิบายเป็นอังกฤษ (AI อ่าน) */
export const ERP_TOOLS = [
  {
    name: "whoami",
    title: "Who am I in the ERP",
    description: "Call first. Returns the ERP user behind this token: name, role, language to talk in (th/en), and save mode (direct / draft / read).",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "find_products",
    title: "Find products (Parent SKU)",
    description: "Search parent products by code or name (all words must match). Or set missing_description_only=true (query optional) to list products whose Thai description is still empty — for working through several products in a row.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Product code or name words, e.g. 'LY22' or 'tote canvas'" },
        missing_description_only: { type: "boolean", description: "Only products with an empty Thai description" },
        brand: { type: "string", description: "Optional brand name filter" },
        limit: { type: "integer", minimum: 1, maximum: 20, description: "Default 10" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "get_product",
    title: "Get product writing context",
    description: "Everything needed to write the product text: current name/intro/description (TH+EN), brand + brand card, collection, category, tags, colors/sizes/price range, measured sizes, the owner's writing rules (general + per field + output shape), product-type rules, liked/disliked examples, and open drafts with reviewer notes.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string", description: "Parent SKU id (uuid) from find_products" }, code: { type: "string", description: "Or the exact product code" } },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "get_product_images",
    title: "Get product photos",
    description: "Returns the product photos (cover → gallery → description/spec images → child SKU photos) as images so you can look at them. Read sizes only from numbers written in the photos — never guess.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "Parent SKU id (uuid)" },
        max: { type: "integer", minimum: 1, maximum: 8, description: "How many photos (default 6)" },
      },
      required: ["id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "save_product_text",
    title: "Save product text (direct or draft)",
    description: "Save the text after the user has seen the preview and agreed. The ERP decides the mode: 'direct' writes into the product (old values kept in version history, undoable), 'draft' creates a draft for a reviewer. Only send fields the user approved. For lang='en' or 'my' users, include meanings = back-translations of the Thai fields (in the language the user is using).",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "Parent SKU id (uuid)" },
        fields: { type: "object", properties: textFieldProps, additionalProperties: false, description: "Only the fields to save" },
        meanings: { type: "object", properties: Object.fromEntries(AI_TEXT_FIELDS.filter((f) => f.lang === "th").map((f) => [f.key, { type: "string" }])), additionalProperties: false, description: "Back-translation of each Thai field for users who cannot read Thai (English or Burmese)" },
        note: { type: "string", description: "Short note for the reviewer (what the user asked / anything uncertain)" },
        user_confirmed: { type: "boolean", description: "Must be true: the user saw the preview in this chat and agreed to save" },
      },
      required: ["id", "fields", "user_confirmed"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  },
  {
    name: "list_my_drafts",
    title: "My drafts",
    description: "Drafts this user saved (waiting review / sent back with a reviewer note / applied / discarded). Use to continue a draft that was sent back.",
    inputSchema: {
      type: "object",
      properties: { status: { type: "string", enum: ["open", "all"], description: "open = waiting or sent back (default)" } },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
] as const;

export type ToolName = (typeof ERP_TOOLS)[number]["name"];
export const isToolName = (v: string): v is ToolName => ERP_TOOLS.some((t) => t.name === v);
/** ทุกเครื่องมือที่ประกาศให้ AI (tools/list) — สินค้า (รอบ 1) + งาน WIP/ความพร้อม (รอบ 3 · lib/mcp/erp-task-tools-server) */
export const ALL_TOOLS = [...ERP_TOOLS, ...TASK_TOOLS];

const json = (v: unknown): ToolResult => ({ content: [{ type: "text", text: JSON.stringify(v, null, 1) }] });
const err = (msg: string): ToolResult => ({ content: [{ type: "text", text: msg }], isError: true });
const link = (path: string) => `${appBaseUrl()}${path}`;
const productLink = (id: string) => link(`${PARENT_PAGE}?open=${encodeURIComponent(id)}`);
const MODE_MEANING: Record<string, string> = {
  direct: "Saving writes into the product right away (old values kept in version history; undo in the ERP).",
  draft: "Saving creates a draft only. A reviewer opens the ERP and approves, edits, sends back or discards it.",
  read: "Read only — this account/token cannot save. Show the text to the user so they can paste it themselves.",
};

async function resolveParent(ctx: AiConnectCtx, a: { id?: unknown; code?: unknown }): Promise<string | null> {
  const id = typeof a.id === "string" ? a.id.trim() : "";
  if (UUID.test(id)) return id;
  const code = typeof a.code === "string" ? a.code.trim() : typeof a.id === "string" ? a.id.trim() : "";
  if (!code) return null;
  const { data } = await ctx.admin.from("parent_skus_v2").select("id").ilike("code", code.replace(/[%_]/g, "")).not("is_active", "is", false).limit(1);
  return ((data ?? []) as { id: string }[])[0]?.id ?? null;
}

const GROUP_LABEL: Record<ImageGroup, string> = { parent: "product photo", desc: "description/spec image", sku: "child SKU photo" };

/** อ่านรูปจาก R2 → ย่อเป็น JPEG กว้างไม่เกิน width (ประหยัดขนาดที่ส่งให้ AI) · รูปไหนอ่าน/ย่อไม่ได้ก็ข้าม */
async function imageForAi(key: string, width: number): Promise<{ data: string; mimeType: string } | null> {
  try {
    const obj = await r2GetObject(key);
    if (!obj) return null;
    const input = Buffer.from(await new Response(obj.body as ReadableStream).arrayBuffer());
    const sharp = (await import("sharp")).default;
    const out = await sharp(input, { failOn: "none" }).rotate().resize({ width, height: width, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" }).jpeg({ quality: 78 }).toBuffer();
    return { data: out.toString("base64"), mimeType: "image/jpeg" };
  } catch { return null; }
}

async function runToolInner(ctx: AiConnectCtx, name: ToolName, args: Record<string, unknown>): Promise<ToolResult> {
  const lang = ctx.lang;
  if (name === "whoami") {
    return json({
      name: ctx.user.name, role: ctx.user.role, lang,
      talk_in: lang === "en" ? "English (show 'Meaning:' back-translation under every Thai field)"
        : lang === "my" ? "Burmese (Myanmar) — the user may switch to English; reply in the language they write. Show 'Meaning:' back-translation under every Thai field in that language"
        : "Thai",
      save_mode: ctx.mode, save_mode_meaning: MODE_MEANING[ctx.mode], token: ctx.token.name, via: viaLabel(ctx.token.client),
      erp: appBaseUrl(),
    });
  }

  if (!ctx.can("products.view")) return err("This account has no permission to view products (products.view).");

  if (name === "find_products") {
    const limit = Math.min(Math.max(Number(args.limit) || 10, 1), 20);
    const query = typeof args.query === "string" ? args.query.trim() : "";
    const missing = args.missing_description_only === true;
    let brandIds: string[] | null = null;
    if (typeof args.brand === "string" && args.brand.trim()) {
      const { data: b } = await ctx.admin.from("brands").select("id").ilike("name", `%${args.brand.trim().replace(/[%_,()]/g, "")}%`).limit(10);
      brandIds = ((b ?? []) as { id: string }[]).map((x) => x.id);
      if (!brandIds.length) return json({ products: [], note: "No brand matched that name." });
    }
    type Row = { id: string; code: string | null; name_th: string | null; name_en: string | null; brand_id: string | null; description: string | null; english_description: string | null };
    let rows: Row[];
    if (query) {
      rows = (await searchParentSkus(ctx.admin, query, missing || brandIds ? 50 : limit, "brand_id, description, english_description")) as unknown as Row[];
      if (missing) rows = rows.filter((r) => !String(r.description ?? "").trim());
      if (brandIds) rows = rows.filter((r) => r.brand_id && brandIds!.includes(r.brand_id));
      rows = rows.slice(0, limit);
    } else if (missing) {
      let q = ctx.admin.from("parent_skus_v2").select("id, code, name_th, name_en, brand_id, description, english_description")
        .not("is_active", "is", false).or("description.is.null,description.eq.").order("updated_at", { ascending: false }).limit(limit);
      if (brandIds) q = q.in("brand_id", brandIds);
      const { data, error } = await q;
      if (error) return err("Search failed, try again.");
      rows = (data ?? []) as Row[];
    } else return err("Give a query, or set missing_description_only=true.");
    const bIds = [...new Set(rows.map((r) => r.brand_id).filter((x): x is string => !!x))];
    const { data: brands } = bIds.length ? await ctx.admin.from("brands").select("id, name").in("id", bIds) : { data: [] };
    const bName = new Map(((brands ?? []) as { id: string; name: string }[]).map((b) => [b.id, b.name]));
    return json({
      products: rows.map((r) => ({
        id: r.id, code: r.code, name_th: r.name_th, name_en: r.name_en, brand: r.brand_id ? bName.get(r.brand_id) ?? null : null,
        has_thai_description: !!String(r.description ?? "").trim(), has_english_description: !!String(r.english_description ?? "").trim(),
      })),
    });
  }

  if (name === "get_product") {
    const id = await resolveParent(ctx, args);
    if (!id) return err("Product not found. Use find_products first.");
    const [wf, access, skuAccess, { data: memRow }, drafts] = await Promise.all([
      loadProductWritingFacts(ctx.admin, id),
      getFieldAccessForRole(ctx.admin, "parent_skus_v2", ctx.user.role),
      getFieldAccessForRole(ctx.admin, "skus_v2", ctx.user.role),
      ctx.admin.from("ui_config").select("value").eq("key", DESC_AI_MEMORY_KEY).maybeSingle(),
      listDrafts(ctx.admin, { entityId: id, statuses: ["pending", "returned"], limit: 5 }),
    ]);
    if (!wf) return err("Product not found.");
    const hidden = new Set(access.hiddenCols);
    const prompts = await loadWritingPrompts(wf.brandId);
    const mem = memoryFor(normalizeMemory((memRow as { value?: unknown } | null)?.value ?? null), wf.brandId);
    const current = Object.fromEntries(AI_TEXT_FIELDS.filter((f) => !hidden.has(f.key)).map((f) => [f.key, (wf.p[f.key] as string | null) ?? ""]));
    const showPrice = !skuAccess.hiddenCols.includes("list_price");
    return json({
      id, code: wf.p.code, erp_link: productLink(id), save_mode: ctx.mode,
      current_text: current,
      facts: {
        brand: wf.brandName, collection: wf.collectionName ?? "none (do not invent a collection)", category: wf.categoryName,
        tags: wf.tagNames, colors: wf.colors, sizes_or_variants: wf.variants,
        price_range: showPrice && wf.priceText ? `${wf.priceText} (context only — never write the price in the text)` : undefined,
        measured: wf.sizeText || "no measurements in the system — read numbers from spec photos only",
        product_type_hints: wf.ruleHints || undefined,
      },
      brand_card: wf.brandCard || undefined,
      writing_rules: {
        owner_general: prompts.custom.trim() || undefined,
        owner_per_field: Object.keys(prompts.fieldPrompts).length ? prompts.fieldPrompts : undefined,
        output_shape: FIELD_SHAPE,
        product_type_rules: wf.ruleInstruction || undefined,
        required_topics_in_description: wf.ruleTopics.length ? wf.ruleTopics : undefined,
        english_fields: "Translate from the Thai pair: same structure, same number of lines; keep brand/collection/product code as is.",
        note: "owner_general / owner_per_field were written for the ERP's own AI (which answers in JSON). Follow their writing style and content rules; ignore any instruction about JSON output.",
      },
      liked_examples: mem.liked.slice(0, 10).map((m) => m.text),
      disliked_examples: mem.disliked.slice(0, 10).map((m) => m.text),
      team_rules: mem.rules.slice(0, 10).map((m) => m.text),
      open_drafts: drafts.map((d) => ({
        draft_id: d.id, status: d.status, by: d.created_by_name, at: d.created_at,
        fields: Object.keys(d.fields), review_note: d.review_note,
      })),
    });
  }

  if (name === "get_product_images") {
    const id = await resolveParent(ctx, args);
    if (!id) return err("Product not found. Use find_products first.");
    const max = Math.min(Math.max(Number(args.max) || 6, 1), 8);
    const { data: p } = await ctx.admin.from("parent_skus_v2").select("code, cover_image_r2_key").eq("id", id).maybeSingle();
    if (!p) return err("Product not found.");
    const list = await parentImageKeyGroups(ctx.admin, id, (p.cover_image_r2_key as string | null) ?? null, max);
    if (!list.length) return { content: [{ type: "text", text: `${p.code ?? id}: no photos in the ERP. Write only from the text facts and say so to the user.` }] };
    const imgs = await Promise.all(list.map((x) => imageForAi(x.key, 1024)));   // 1024px พอให้อ่านตัวเลขในรูปสเปคได้ (~40-70KB/รูป)
    const content: ToolContent[] = [];
    const lines: string[] = [];
    imgs.forEach((img, i) => {
      if (!img) return;
      content.push({ type: "image", data: img.data, mimeType: img.mimeType });
      lines.push(`${content.length}. ${GROUP_LABEL[list[i].group]}`);
    });
    if (!content.length) return err("Could not read the photos right now. Try again.");
    return { content: [{ type: "text", text: `${p.code ?? id}: ${content.length} photo(s) in order:\n${lines.join("\n")}` }, ...content] };
  }

  if (name === "save_product_text") {
    if (args.user_confirmed !== true) return err("Show the preview to the user first and save only after they agree (user_confirmed=true).");
    if (ctx.mode === "read") return err("This account/token is read-only. Give the text to the user to paste, or ask an admin to change the mode in the ERP (Connect Claude/Codex page).");
    const id = await resolveParent(ctx, args);
    if (!id) return err("Product not found. Use find_products first.");
    const { patch, rejected } = cleanTextPatch(args.fields);
    if (!Object.keys(patch).length) return err(`Nothing to save. Allowed fields: ${AI_TEXT_FIELDS.map((f) => f.key).join(", ")}${rejected.length ? ` (not allowed: ${rejected.join(", ")})` : ""}`);
    const meanings = cleanMeanings(args.meanings, patch);
    const via = viaLabel(ctx.token.client);
    const fieldsTxt = Object.keys(patch).map((k) => aiFieldLabel(k, ctx.lang)).join(", ");

    if (ctx.mode === "draft") {
      const r = await createDraft(ctx.admin, {
        parentId: id, patch, meanings, note: typeof args.note === "string" ? args.note : null, lang: ctx.lang,
        source: ctx.token.client, via, tokenId: ctx.token.id, user: ctx.user,
      });
      if (!r.ok) return err(r.error);
      return json({
        result: "saved_as_draft", draft_id: r.draft.id, product: r.code, fields: fieldsTxt, replaced_older_drafts: r.replaced || undefined,
        tell_user: !readsThai(ctx.lang)
          ? "Saved as a draft. A Thai reviewer will check it in the ERP before it goes live."
          : "บันทึกเป็นร่างแล้ว รอหัวหน้าตรวจใน ERP ก่อนขึ้นสินค้าจริง",
        not_saved: rejected.length ? rejected : undefined,
      });
    }

    // direct — บันทึกลงสินค้าตามทางกลาง (สิทธิ์ระดับฟิลด์ · เวอร์ชันเก่า · audit · Platform Description ตามสูตร)
    const r = await saveProductText(ctx.admin, { parentId: id, patch, actor: ctx.user, source: "ai_connect", via, auditMeta: { token_id: ctx.token.id } });
    if (!r.ok) return err(r.error);
    return json({
      result: r.saved.length ? "saved" : "nothing_changed", product: r.code, erp_link: productLink(id),
      saved: r.saved.map((k) => aiFieldLabel(k, ctx.lang)), unchanged: r.unchanged.length ? r.unchanged : undefined,
      no_permission: r.skipped.length ? r.skipped : undefined, not_allowed: rejected.length ? rejected : undefined,
      tell_user: !readsThai(ctx.lang)
        ? "Saved. The old text is kept in the product's version history and can be undone in the ERP."
        : "บันทึกแล้ว ค่าเดิมเก็บในประวัติเวอร์ชันของสินค้า ย้อนกลับได้ใน ERP",
    });
  }

  if (name === "list_my_drafts") {
    const open = args.status !== "all";
    const rows = await listDrafts(ctx.admin, { createdBy: ctx.user.id, statuses: open ? ["pending", "returned"] : undefined, limit: 20 });
    const labels = await draftProductLabels(ctx.admin, rows.map((r) => r.entity_id));
    return json({
      drafts: rows.map((d) => ({
        draft_id: d.id, product_id: d.entity_id, product: labels[d.entity_id]?.code ?? null,
        status: d.status, status_label: DRAFT_STATUS_LABEL[d.status][uiLang(ctx.lang)],
        fields: Object.keys(d.fields), review_note: d.review_note, reviewed_by: d.reviewed_by_name, at: d.created_at,
        draft_text: d.status === "returned" ? d.fields : undefined,
      })),
      hint: "review_note may be Thai — translate it for the user if they talk in English. To revise, call save_product_text again (it replaces the old draft).",
    });
  }
  return err("Unknown tool.");
}

/** เรียกเครื่องมือ + ลง audit ทุกครั้ง (ไม่จดข้อความยาว ๆ) */
export async function runTool(ctx: AiConnectCtx, name: string, rawArgs: unknown): Promise<ToolResult> {
  if (!isToolName(name) && !isTaskTool(name)) return err(`Unknown tool: ${name}`);
  const args = (rawArgs && typeof rawArgs === "object" ? rawArgs : {}) as Record<string, unknown>;
  let res: ToolResult;
  try { res = isTaskTool(name) ? await runTaskTool(ctx, name, args) : await runToolInner(ctx, name as ToolName, args); }
  catch (e) {
    console.error("[mcp] tool", name, e);
    res = err("The ERP had a problem running this tool. Try again in a moment.");
  }
  const brief: Record<string, unknown> = {};
  for (const k of ["id", "code", "query", "missing_description_only", "brand", "max", "status", "scope", "task", "field"]) if (k in args) brief[k] = args[k];
  if ((name === "save_product_text" || name === "save_product_fields") && args.fields && typeof args.fields === "object") brief.fields = Object.keys(args.fields as object);
  if (name === "save_product_fields" && Array.isArray(args.skus)) brief.skus = (args.skus as { sku?: unknown }[]).map((s) => String(s?.sku ?? ""));
  await writeAudit(ctx.admin, {
    action: "ai_connect.tool", entityType: "erp_api_tokens", entityId: ctx.token.id, actorId: ctx.user.id, actorName: ctx.user.name,
    metadata: { tool: name, via: viaLabel(ctx.token.client), token: ctx.token.name, mode: ctx.mode, args: brief, ok: !res.isError },
  });
  return res;
}
