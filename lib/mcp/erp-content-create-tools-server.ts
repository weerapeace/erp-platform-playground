/**
 * 🧰 เครื่องมือประตู ERP — สร้างโพสต์ในปฏิทินคอนเทนต์ (create_content_post · ของกลาง)
 *   ใช้ร่วม: สั่งสร้างโพสต์ทั่วไป · สร้างโพสต์จากอัลบั้ม (งานแคปชั่น/อัลบั้ม สเปก 3) — ตัวเดียว ห้ามทำตัวที่ 2
 *   ไม่ใส่ confirm = ดูตัวอย่าง (แบรนด์/สินค้า/อัลบั้มที่จับได้ + ไฟล์ที่จะแนบ) · confirm=true หลังผู้ใช้ตกลง → ตัวสร้างกลางเดียวกับปุ่มในเว็บ (app/api/creative-content/run-create)
 *   undo = "<id หรือเลข CT->" → ลบแบบเก็บไว้ก่อน (is_active=false · กู้ได้จากถังของปฏิทิน) เฉพาะโพสต์ที่คนนี้สร้างผ่าน Claude ภายใน 24 ชม.
 *   ไม่โพสต์ขึ้นแพลตฟอร์ม — การโพสต์จริงใช้ prepare_social_post (ลิงก์ป๊อปยืนยัน คนกดเอง)
 */
import { appBaseUrl } from "@/lib/app-url";
import { writeAudit } from "@/lib/audit";
import { viaLabel, type AiConnectCtx } from "@/lib/ai-connect-server";
import { runContentCreate, type ContentCreateBody } from "@/app/api/creative-content/run-create";

type Content = { type: "text"; text: string };
type Result = { content: Content[]; isError?: boolean };
const json = (v: unknown): Result => ({ content: [{ type: "text", text: JSON.stringify(v, null, 1) }] });
const err = (msg: string): Result => ({ content: [{ type: "text", text: msg }], isError: true });
const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const like = (q: string) => q.replace(/[%_,()]/g, " ").trim();
const link = (id: string) => `${appBaseUrl()}/tasks/content-calendar?content=${id}`;
const UNDO_HOURS = 24;
const MAX_FILES = 50;

export const CONTENT_CREATE_TOOLS = [
  {
    name: "create_content_post",
    title: "Create a post in the Content Calendar",
    description: `Create a new post (draft) in the ERP Content Calendar — also from a content album (album + album_files). This does NOT publish anywhere; to post to Facebook/Instagram use prepare_social_post afterwards.
Call WITHOUT confirm first: shows what will be created (brand, products, album files, captions). Then confirm=true only after the user says yes. To undo within ${UNDO_HOURS} h, call with undo = the post id or CT- number (moves it to the calendar's trash, restorable there).
Fields: title (required) · brand (name or id) · platforms (keys: facebook, instagram, tiktok, shopee, lazada, line_oa, website, youtube, pinterest, x) · scheduled_at 'YYYY-MM-DDTHH:mm' Thai time · products (parent SKU codes, first = main) · captions [{platform, caption, hashtags}] · note · brief · album (album id or exact name from list_content_albums) · album_files ('all' or asset ids, max ${MAX_FILES}) · status (default draft).`,
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string" },
        brand: { type: "string" },
        platforms: { type: "array", items: { type: "string" } },
        scheduled_at: { type: "string", description: "YYYY-MM-DDTHH:mm Thai time" },
        products: { type: "array", items: { type: "string" }, description: "Parent SKU codes" },
        captions: { type: "array", items: { type: "object", properties: { platform: { type: "string" }, caption: { type: "string" }, hashtags: { type: "string" } }, required: ["platform"] } },
        note: { type: "string" }, brief: { type: "string" },
        album: { type: "string" },
        album_files: { description: "'all' or a list of asset ids from get_content_album_images", anyOf: [{ type: "string", enum: ["all"] }, { type: "array", items: { type: "string" } }] },
        status: { type: "string" },
        confirm: { type: "boolean" },
        undo: { type: "string", description: "Post id or CT- number to undo (only posts you created with this tool in the last 24 h)" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false },
  },
] as const;
export type ContentCreateToolName = (typeof CONTENT_CREATE_TOOLS)[number]["name"];
export const isContentCreateTool = (v: string): v is ContentCreateToolName => CONTENT_CREATE_TOOLS.some((t) => t.name === v);

const thaiWhen = (raw: string): string | null => {
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?$/);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0)));
  if (Number.isNaN(d.getTime()) || d.getUTCDate() !== +m[3]) return null;
  return `${m[1]}-${m[2]}-${m[3]}T${m[4] ?? "00"}:${m[5] ?? "00"}`;   // scheduled_at เก็บเวลาไทยแบบ naive (เหมือนช่องในเว็บ)
};

async function undo(ctx: AiConnectCtx, ref: string): Promise<Result> {
  if (!ctx.can("tasks.delete") && !ctx.can("tasks.create")) return err("This account can't remove posts.");
  const q = ctx.admin.from("erp_creative_content").select("id, content_no, title, is_active");
  const { data } = UUID.test(ref) ? await q.eq("id", ref).maybeSingle() : await q.eq("content_no", ref.toUpperCase()).maybeSingle();
  const c = data as { id: string; content_no: string | null; title: string | null; is_active: boolean } | null;
  if (!c) return err(`No post "${ref}".`);
  if (!c.is_active) return err("That post is already in the trash.");
  const since = new Date(Date.now() - UNDO_HOURS * 3600_000).toISOString();
  const { data: mine } = await ctx.admin.from("audit_logs").select("id").eq("entity_type", "creative_content").eq("entity_id", c.id).eq("action", "create")
    .eq("actor_user_id", ctx.user.id).eq("metadata->>via", "ai_connect").gte("created_at", since).limit(1);
  if (!(mine ?? []).length) return err(`Undo only works for posts you created with create_content_post in the last ${UNDO_HOURS} hours. Remove other posts in the ERP page.`);
  const { error } = await ctx.admin.from("erp_creative_content").update({ is_active: false, updated_at: new Date().toISOString() }).eq("id", c.id);
  if (error) return err("Couldn't undo — try again.");
  await writeAudit(ctx.admin, { action: "delete", entityType: "creative_content", entityId: c.id, actorId: ctx.user.id, actorName: ctx.user.name, metadata: { content_no: c.content_no, title: c.title, via: "ai_connect", ai_client: viaLabel(ctx.token.client), undo_of: "create_content_post", changes: { is_active: { old: true, new: false } } } });
  return json({ say: ctx.lang === "th" ? `ย้อนแล้ว ย้าย ${c.content_no ?? "โพสต์"} ไปถังแล้วครับ (กู้คืนได้ในปฏิทิน)` : `Undone — ${c.content_no ?? "post"} moved to the trash (restorable in the calendar).`, result: "undone" });
}

export async function runContentCreateTool(ctx: AiConnectCtx, _name: ContentCreateToolName, args: Record<string, unknown>): Promise<Result> {
  if (ctx.mode === "read") return err("This connection is read-only.");
  const undoRef = str(args.undo, 60);
  if (undoRef) return undo(ctx, undoRef);
  if (!ctx.can("tasks.create")) return err("This account can't create content posts (needs tasks.create) — ask an admin.");

  const title = str(args.title, 200);
  if (!title) return err("Give a title for the post.");
  const problems: string[] = [];

  // แบรนด์
  let brand: { id: string; name: string } | null = null;
  const bRef = str(args.brand, 80);
  if (bRef) {
    const { data } = UUID.test(bRef) ? await ctx.admin.from("brands").select("id, name").eq("id", bRef).limit(1) : await ctx.admin.from("brands").select("id, name").ilike("name", `%${like(bRef)}%`).limit(5);
    const list = (data ?? []) as { id: string; name: string }[];
    const exact = list.find((b) => b.name.toLowerCase() === bRef.toLowerCase());
    if (exact || list.length === 1) brand = exact ?? list[0];
    else if (list.length > 1) return err(`Brand "${bRef}" matches several: ${list.map((b) => b.name).join(", ")}. Which one?`);
    else problems.push(`brand "${bRef}" not found — will be left empty`);
  }

  // แพลตฟอร์ม (คีย์จากหน้าแพลตฟอร์มกลาง)
  const { data: pf } = await ctx.admin.from("erp_creative_options").select("key").eq("kind", "platform").neq("is_active", false);
  const validP = new Set(((pf ?? []) as { key: string }[]).map((p) => p.key));
  const rawP = Array.isArray(args.platforms) ? args.platforms.map((p) => str(p, 30).toLowerCase()).filter(Boolean) : [];
  const platforms = [...new Set(rawP.filter((p) => validP.has(p)))];
  const badP = rawP.filter((p) => !validP.has(p));
  if (badP.length) problems.push(`unknown platforms ignored: ${badP.join(", ")}`);

  // เวลา
  const whenRaw = str(args.scheduled_at, 30);
  const scheduled = whenRaw ? thaiWhen(whenRaw) : null;
  if (whenRaw && !scheduled) return err("scheduled_at must be 'YYYY-MM-DDTHH:mm' (Thai time).");

  // สินค้า (Parent SKU)
  const codes = Array.isArray(args.products) ? [...new Set(args.products.map((c) => str(c, 40)).filter(Boolean))].slice(0, 10) : [];
  let products: { parent_sku_id: string; code: string; name: string | null }[] = [];
  if (codes.length) {
    const { data } = await ctx.admin.from("parent_skus_v2").select("id, code, name:name_th").in("code", codes);
    const byCode = new Map(((data ?? []) as { id: string; code: string; name: string | null }[]).map((p) => [p.code.toLowerCase(), p]));
    products = codes.map((c) => byCode.get(c.toLowerCase())).filter((p): p is { id: string; code: string; name: string | null } => !!p).map((p) => ({ parent_sku_id: p.id, code: p.code, name: p.name }));
    const miss = codes.filter((c) => !byCode.has(c.toLowerCase()));
    if (miss.length) problems.push(`product codes not found (skipped): ${miss.join(", ")}`);
  }

  // อัลบั้ม + ไฟล์
  let album: { id: string; name: string } | null = null;
  let assetIds: string[] = [];
  const aRef = str(args.album, 120);
  if (aRef) {
    const { data } = UUID.test(aRef) ? await ctx.admin.from("asset_collections").select("id, name").eq("id", aRef).limit(1) : await ctx.admin.from("asset_collections").select("id, name").ilike("name", like(aRef)).limit(3);
    const cands = (data ?? []) as { id: string; name: string }[];
    const { data: ca } = cands.length ? await ctx.admin.from("content_albums").select("id").in("id", cands.map((c) => c.id)).is("trashed_at", null) : { data: [] as { id: string }[] };
    const ok = cands.filter((c) => ((ca ?? []) as { id: string }[]).some((x) => x.id === c.id));
    if (ok.length !== 1) return err(ok.length ? `Album "${aRef}" matches several — use the album id from list_content_albums.` : `No content album "${aRef}" (use list_content_albums).`);
    album = ok[0];
    const { data: map } = await ctx.admin.from("asset_collection_map").select("asset_id, sort_order").eq("collection_id", album.id).order("sort_order", { ascending: true }).limit(500);
    const inAlbum = ((map ?? []) as { asset_id: string }[]).map((m) => m.asset_id);
    if (args.album_files === "all") assetIds = inAlbum.slice(0, MAX_FILES);
    else if (Array.isArray(args.album_files)) {
      const want = args.album_files.map((x) => str(x, 40)).filter((x) => UUID.test(x));
      assetIds = want.filter((id) => inAlbum.includes(id)).slice(0, MAX_FILES);
      if (want.length > assetIds.length) problems.push(`${want.length - assetIds.length} file id(s) are not in this album or over ${MAX_FILES} — skipped`);
    }
  } else if (args.album_files) problems.push("album_files given without album — ignored");

  const captions = Array.isArray(args.captions)
    ? (args.captions as Record<string, unknown>[]).map((c) => ({ platform: str(c?.platform, 30).toLowerCase(), caption: str(c?.caption, 5000) || null, hashtags: str(c?.hashtags, 1000) || null }))
      .filter((c) => c.platform && (c.caption || c.hashtags))
    : [];
  // แคปชั่นของแพลตฟอร์มที่ไม่ได้เลือก → เพิ่มแพลตฟอร์มนั้นให้ (การ์ดแคปชั่นผูกกับแพลตฟอร์มของโพสต์)
  for (const c of captions) if (validP.has(c.platform) && !platforms.includes(c.platform)) platforms.push(c.platform);

  const body: ContentCreateBody = {
    title, brand_id: brand?.id ?? null, platforms, scheduled_at: scheduled, status: str(args.status, 30) || "draft",
    products: products.map((p) => ({ parent_sku_id: p.parent_sku_id, sku_id: null })), captions: captions.filter((c) => validP.has(c.platform)),
    note: str(args.note, 2000) || null, brief: str(args.brief, 4000) || null,
    album_id: album?.id ?? null, album_asset_ids: assetIds,
  };
  const preview = {
    title, brand: brand?.name ?? null, platforms, scheduled_thai: scheduled?.replace("T", " ") ?? null, status: body.status,
    products: products.map((p) => `${p.code}${p.name ? ` ${p.name}` : ""}`), album: album?.name ?? null, files_to_attach: assetIds.length,
    captions_for: body.captions?.map((c) => c.platform) ?? [], note: body.note, brief: body.brief,
  };
  if (args.confirm !== true) return json({ preview: true, will_create: preview, problems, ask_user: "Create this post? (call again with confirm=true after a yes)" });

  const r = await runContentCreate(ctx.admin, body, { id: ctx.user.id, name: ctx.user.name }, { via: "ai_connect", ai_client: viaLabel(ctx.token.client) });
  if (!r.ok) return err(r.error);
  return json({
    say: ctx.lang === "th" ? `สร้างโพสต์ ${r.content_no} แล้วครับ` : `Created post ${r.content_no}.`,
    result: "created", id: r.id, content_no: r.content_no, files_attached: r.album_files, warning: r.warning, problems,
    erp_link: link(r.id), next: "To post to Facebook/Instagram use prepare_social_post.", undo: `create_content_post with undo="${r.content_no}" within ${UNDO_HOURS} h.`,
  });
}
