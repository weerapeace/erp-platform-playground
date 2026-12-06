/**
 * ✏️ แก้ปฏิทินคอนเทนต์ + อัลบั้ม ผ่าน Claude (สเปก MCP เต็ม รอบ D2 · เจ้าของเลือก 2026-12-03)
 *   update_content_post  = แก้โพสต์ในปฏิทิน (ชื่อ · สถานะ · วันลง · แพลตฟอร์ม · โน้ต/บรีฟ/เป้าหมาย · ผูกสินค้า) — ตัวแก้เดียวกับหน้าเว็บ (app/api/creative-content/[id]/run-patch)
 *   update_content_album = แก้อัลบั้ม (ชื่อ · คำอธิบาย · วันที่ต้องลง · แพลตฟอร์มที่จะลง · รหัสสินค้าที่ติด · แคปชั่นร่าง · ปิดอัลบั้ม) — ตัวแก้เดียวกับหน้าเว็บ (app/api/content-albums/[id]/run-patch)
 *   พรีวิว old → new → confirm → บันทึก (กติกาเดิมของหน้าเว็บ: โพสต์ที่เผยแพร่แล้วล็อกเนื้อหา ฯลฯ) → audit ai_connect.content_edit → undo_last คืนค่าเดิม
 */
import { appBaseUrl } from "@/lib/app-url";
import { writeAudit } from "@/lib/audit";
import { viaLabel, type AiConnectCtx } from "@/lib/ai-connect-server";
import { runContentPatch } from "@/app/api/creative-content/[id]/run-patch";
import { runAlbumPatch } from "@/app/api/content-albums/[id]/run-patch";
import { linkSheetAlbum, loadAlbumProducts, saveAlbumProducts } from "@/lib/design-sheet-album-links-server";
import { CAPTION_TOOLS, isCaptionTool, runCaptionTool, undoAlbumCreate, undoCaptionSave } from "@/lib/mcp/erp-caption-tools-server";

type Content = { type: "text"; text: string };
type Result = { content: Content[]; isError?: boolean };
const json = (v: unknown): Result => ({ content: [{ type: "text", text: JSON.stringify(v, null, 1) }] });
const err = (msg: string): Result => ({ content: [{ type: "text", text: msg }], isError: true });
const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const T = (ctx: AiConnectCtx, th: string, en: string) => (ctx.lang === "th" ? th : en);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** ช่องโพสต์ที่ Claude แก้ได้ (ส่วนหนึ่งของ EDITABLE ของหน้าเว็บ — ไม่รวมรูป/ลิงก์ที่โพสต์จริง) */
const POST_FIELDS = ["title", "status", "scheduled_at", "platforms", "post_type", "note", "brief", "goal", "parent_sku_id", "assignee_ids"] as const;
const ALBUM_FIELDS = ["name", "description", "due_date", "planned_platforms", "parent_sku_codes", "caption_draft", "closed", "assignee_ids"] as const;

export const CONTENT_EDIT_TOOLS = [
  {
    name: "update_content_post",
    title: "Edit a post in the Content Calendar",
    description: `Change a post in the Content Calendar (post id from list_content_calendar). fields: ${POST_FIELDS.join(", ")} (scheduled_at = ISO date/time; status = the calendar's status key; parent_sku_id may be a product code). Same rules as the ERP page (published posts lock their content until the status is moved back). Call WITHOUT confirm first (old → new), then confirm=true after a yes. undo_last puts the old values back.`,
    inputSchema: { type: "object", properties: { post: { type: "string" }, fields: { type: "object", additionalProperties: true }, confirm: { type: "boolean" } }, required: ["post", "fields"], additionalProperties: false },
    annotations: { readOnlyHint: false },
  },
  {
    name: "update_content_album",
    title: "Edit a content album",
    description: `Change a content album (album id/name from list_content_albums). fields: ${ALBUM_FIELDS.join(", ")} (due_date = YYYY-MM-DD; parent_sku_codes = product codes; closed = true/false). Call WITHOUT confirm first (old → new), then confirm=true after a yes. undo_last puts the old values back.`,
    inputSchema: { type: "object", properties: { album: { type: "string" }, fields: { type: "object", additionalProperties: true }, confirm: { type: "boolean" } }, required: ["album", "fields"], additionalProperties: false },
    annotations: { readOnlyHint: false },
  },
  {
    name: "link_design_sheet_album",
    title: "Link / unlink a photo album and a design sheet",
    description: "Link a SAMPLE Images or Contents album to a Design Dashboard sheet, or unlink it. Links go through the product: link adds the sheet's Parent SKU codes to the album; unlink removes them (and their colour SKUs) from the album. The sheet needs a product first. sheet = DS-… code or id; album = album id (get_design_sheet linked_albums / list_content_albums) or exact name. Call WITHOUT confirm first (shows old → new products), then confirm=true after a yes. undo_last puts the old products back.",
    inputSchema: { type: "object", properties: { sheet: { type: "string" }, album: { type: "string" }, op: { type: "string", enum: ["link", "unlink"] }, confirm: { type: "boolean" } }, required: ["sheet", "album", "op"], additionalProperties: false },
    annotations: { readOnlyHint: false },
  },
  // ✍️ แคปชั่น + สร้างอัลบั้ม (lib/mcp/erp-caption-tools-server · สเปก §5 / checklist #12 #14)
  ...CAPTION_TOOLS,
] as const;
export type ContentEditToolName = (typeof CONTENT_EDIT_TOOLS)[number]["name"];
export const isContentEditTool = (v: string): v is ContentEditToolName => CONTENT_EDIT_TOOLS.some((t) => t.name === v);

const pick = (raw: unknown, allow: readonly string[]) => {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: Record<string, unknown> = {}; const bad: string[] = [];
  for (const [k, v] of Object.entries(o)) (allow.includes(k) ? (out[k] = v) : bad.push(k));
  return { out, bad };
};

export async function runContentEditTool(ctx: AiConnectCtx, name: ContentEditToolName, args: Record<string, unknown>): Promise<Result> {
  if (isCaptionTool(name)) return runCaptionTool(ctx, name, args);   // ตรวจโหมดอ่านอย่างเดียวในตัวเอง (รายการขาดแคปชั่นอ่านได้)
  if (ctx.mode === "read") return err("This connection is read-only.");
  const actor = { id: ctx.user.id, email: ctx.user.name };
  if (name === "update_content_post") {
    if (!ctx.can("tasks.edit")) return err("Editing calendar posts needs tasks.edit.");
    const id = str(args.post, 40);
    if (!UUID.test(id)) return err("post must be the post id from list_content_calendar.");
    const { out, bad } = pick(args.fields, POST_FIELDS);
    if (bad.length) return err(`Not editable here: ${bad.join(", ")}. Editable: ${POST_FIELDS.join(", ")}`);
    if (typeof out.parent_sku_id === "string" && out.parent_sku_id && !UUID.test(out.parent_sku_id)) {
      const { data } = await ctx.admin.from("parent_skus_v2").select("id").ilike("code", out.parent_sku_id.replace(/[%_]/g, "")).limit(1);
      const pid = ((data ?? []) as { id: string }[])[0]?.id;
      if (!pid) return err(`Product ${out.parent_sku_id} not found.`);
      out.parent_sku_id = pid;
    }
    const keys = Object.keys(out);
    if (!keys.length) return err("Nothing to change.");
    const { data: cur } = await ctx.admin.from("erp_creative_content").select(["id", "title", ...keys].join(",")).eq("id", id).maybeSingle();
    if (!cur) return err("Post not found.");
    const c = cur as unknown as Record<string, unknown>;
    const before = Object.fromEntries(keys.map((k) => [k, c[k] ?? null]));
    if (args.confirm !== true) return json({ say: T(ctx, `แก้โพสต์ "${String(c.title ?? "")}" ${keys.length} ช่อง ยืนยันไหมครับ`, `Update ${keys.length} field(s) of "${String(c.title ?? "")}". Confirm?`), preview: Object.fromEntries(keys.map((k) => [k, { old: before[k], new: out[k] }])), next: "Call again with confirm=true after a yes." });
    const r = await runContentPatch(id, out, actor, (p) => ctx.can(p));
    if (r.status >= 300) return err(String(r.body.error ?? `The ERP refused (${r.status}).`));
    await writeAudit(ctx.admin, { action: "ai_connect.content_edit", entityType: "creative_content", entityId: id, actorId: ctx.user.id, actorName: ctx.user.name, metadata: { kind: "post", title: c.title, before, via: viaLabel(ctx.token.client), changes: Object.fromEntries(keys.map((k) => [k, { old: before[k], new: out[k] }])) } });
    return json({ say: T(ctx, "แก้โพสต์แล้วครับ", "Post updated."), result: "saved", changed: keys, erp_link: `${appBaseUrl()}/tasks/content-calendar?content=${id}`, undo: "undo_last puts the old values back." });
  }
  if (name === "link_design_sheet_album") {
    if (!ctx.can("assets.edit")) return err("Linking albums needs assets.edit.");
    const sref = str(args.sheet, 60), aref = str(args.album, 120);
    const op = args.op === "unlink" ? "unlink" : "link";
    const sq = ctx.admin.from("design_sheets").select("id, code");
    const { data: sh } = await (UUID.test(sref) ? sq.eq("id", sref) : sq.ilike("code", sref.replace(/[%_,()]/g, ""))).maybeSingle();
    if (!sh) return err("Design sheet not found (list_design_sheets).");
    let albumId = UUID.test(aref) ? aref : null;
    if (!albumId) {
      const { data } = await ctx.admin.from("asset_collections").select("id, name, display_name").or(`name.ilike.${aref.replace(/[%_,()*]/g, "")},display_name.ilike.${aref.replace(/[%_,()*]/g, "")}`).is("deleted_at", null).limit(3);
      const l = (data ?? []) as { id: string; name: string }[];
      if (l.length !== 1) return err(l.length ? `Several albums match — ${l.map((x) => `${x.name} (${x.id})`).join(" | ")}` : "Album not found — use the album id.");
      albumId = l[0].id;
    }
    const sheetId = (sh as { id: string }).id;
    let r;
    try { r = await linkSheetAlbum(ctx.admin, sheetId, albumId, op, args.confirm !== true); }
    catch (e) { return err((e as Error).message); }
    if (!r.changed) return json({ say: T(ctx, op === "link" ? "อัลบั้มนี้เชื่อมกับใบงานอยู่แล้ว" : "อัลบั้มนี้ไม่ได้เชื่อมกับใบงานนี้", op === "link" ? "Already linked." : "Not linked to this sheet."), result: "no_change" });
    if (args.confirm !== true) return json({
      say: T(ctx, `${op === "link" ? "เชื่อม" : "เลิกเชื่อม"}อัลบั้ม "${r.album_name}" กับ ${r.sheet.code} ยืนยันไหมครับ`, `${op === "link" ? "Link" : "Unlink"} album "${r.album_name}" ${op === "link" ? "to" : "from"} ${r.sheet.code}. Confirm?`),
      preview: { album_products: { old: r.before, new: r.after } }, next: "Call again with confirm=true after a yes.",
    });
    await writeAudit(ctx.admin, { action: "ai_connect.content_edit", entityType: "asset_collection", entityId: albumId, actorId: ctx.user.id, actorName: ctx.user.name,
      metadata: { kind: "sheet_album_link", op, album_kind: r.kind, name: r.album_name, sheet_code: r.sheet.code, before: r.before, via: viaLabel(ctx.token.client), changes: { products: { old: r.before, new: r.after } } } });
    return json({ say: T(ctx, op === "link" ? "เชื่อมแล้วครับ" : "เลิกเชื่อมแล้วครับ", op === "link" ? "Linked." : "Unlinked."), result: "saved", album_products: r.after,
      erp_link: `${appBaseUrl()}/master/design-dashboard?open=${sheetId}`, undo: "undo_last puts the old products back." });
  }
  // update_content_album
  if (!ctx.can("assets.upload")) return err("Editing albums needs assets.upload.");
  const ref = str(args.album, 120);
  let id = UUID.test(ref) ? ref : null;
  if (!id) {
    const { data } = await ctx.admin.from("asset_collections").select("id, name").ilike("name", `%${ref.replace(/[%_,()]/g, "")}%`).limit(3);
    const l = (data ?? []) as { id: string; name: string }[];
    const exact = l.find((x) => x.name.toLowerCase() === ref.toLowerCase());
    id = exact?.id ?? (l.length === 1 ? l[0].id : null);
    if (!id) return err(l.length ? `Several albums match — ${l.map((x) => x.name).join(" | ")}` : "Album not found (list_content_albums).");
  }
  const { out, bad } = pick(args.fields, ALBUM_FIELDS);
  if (bad.length) return err(`Not editable here: ${bad.join(", ")}. Editable: ${ALBUM_FIELDS.join(", ")}`);
  const keys = Object.keys(out);
  if (!keys.length) return err("Nothing to change.");
  const [{ data: a }, { data: col }] = await Promise.all([
    ctx.admin.from("content_albums").select("*").eq("id", id).maybeSingle(),
    ctx.admin.from("asset_collections").select("name, description").eq("id", id).maybeSingle(),
  ]);
  if (!a || !col) return err("Album not found.");
  const cur: Record<string, unknown> = { ...(a as Record<string, unknown>), ...(col as Record<string, unknown>), closed: !!(a as Record<string, unknown>).closed_at };
  const before = Object.fromEntries(keys.map((k) => [k, cur[k] ?? null]));
  if (args.confirm !== true) return json({ say: T(ctx, `แก้อัลบั้ม "${String(cur.name ?? "")}" ${keys.length} ช่อง ยืนยันไหมครับ`, `Update ${keys.length} field(s) of album "${String(cur.name ?? "")}". Confirm?`), preview: Object.fromEntries(keys.map((k) => [k, { old: before[k], new: out[k] }])), next: "Call again with confirm=true after a yes." });
  const r = await runAlbumPatch(id, out, actor, (p) => ctx.can(p));
  if (r.status >= 300) return err(String(r.body.error ?? `The ERP refused (${r.status}).`));
  await writeAudit(ctx.admin, { action: "ai_connect.content_edit", entityType: "content_album", entityId: id, actorId: ctx.user.id, actorName: ctx.user.name, metadata: { kind: "album", name: cur.name, before, via: viaLabel(ctx.token.client), changes: Object.fromEntries(keys.map((k) => [k, { old: before[k], new: out[k] }])) } });
  return json({ say: T(ctx, "แก้อัลบั้มแล้วครับ", "Album updated."), result: "saved", changed: keys, erp_link: `${appBaseUrl()}/master/assets?source=contents&album=${id}`, undo: "undo_last puts the old values back." });
}

export async function undoContentEdit(ctx: AiConnectCtx, id: string | null, m: Record<string, unknown>): Promise<{ ok: boolean; note: string }> {
  if (m.kind === "caption_save") return undoCaptionSave(ctx, m);
  if (m.kind === "album_create") return undoAlbumCreate(ctx, id);
  if (!id) return { ok: false, note: "nothing to undo" };
  const before = (m.before && typeof m.before === "object" ? m.before : {}) as Record<string, unknown>;
  if (m.kind === "sheet_album_link") {   // เชื่อม/เลิกเชื่อมใบงาน ↔ อัลบั้ม: คืนสินค้าเดิมของอัลบั้ม
    const album = await loadAlbumProducts(ctx.admin, id);
    if (!album) return { ok: false, note: "album not found" };
    const prev = { parent_sku_codes: Array.isArray(before.parent_sku_codes) ? before.parent_sku_codes.map(String) : [], sku_codes: Array.isArray(before.sku_codes) ? before.sku_codes.map(String) : [] };
    try { await saveAlbumProducts(ctx.admin, id, album.kind, prev); return { ok: true, note: "album products restored" }; }
    catch (e) { return { ok: false, note: (e as Error).message }; }
  }
  if (!Object.keys(before).length) return { ok: false, note: "nothing to restore" };
  const actor = { id: ctx.user.id, email: ctx.user.name };
  const r = m.kind === "album" ? await runAlbumPatch(id, before, actor, (p) => ctx.can(p)) : await runContentPatch(id, before, actor, (p) => ctx.can(p));
  return r.status < 300 ? { ok: true, note: "old values restored" } : { ok: false, note: String(r.body.error ?? "couldn't restore") };
}
