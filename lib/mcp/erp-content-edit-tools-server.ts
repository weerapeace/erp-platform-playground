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
  if (!id) return { ok: false, note: "nothing to undo" };
  const before = (m.before && typeof m.before === "object" ? m.before : {}) as Record<string, unknown>;
  if (!Object.keys(before).length) return { ok: false, note: "nothing to restore" };
  const actor = { id: ctx.user.id, email: ctx.user.name };
  const r = m.kind === "album" ? await runAlbumPatch(id, before, actor, (p) => ctx.can(p)) : await runContentPatch(id, before, actor, (p) => ctx.can(p));
  return r.status < 300 ? { ok: true, note: "old values restored" } : { ok: false, note: String(r.body.error ?? "couldn't restore") };
}
