/**
 * ✍️ แคปชั่น + สร้างอัลบั้ม ผ่าน Claude (สเปก 3-content-captions §5 + checklist #12 #14 · 2026-12-06)
 *   list_content_missing_captions = อัลบั้ม/โพสต์ที่ยังไม่มีแคปชั่น แยกช่องทาง + สินค้า ราคา สี รูป + กฎ/ความจำ/แคปชั่นเก่า (ให้เขียนตามแบบหน้าเว็บ)
 *   save_content_caption          = บันทึกแคปชั่น 1 รายการ หรือหลายรายการทีเดียว (คำสั่ง "สร้างแคปชั่นให้รายการที่ยังไม่มี")
 *                                    พรีวิวทุกรายการ → confirm (ทั้งหมด หรือเลือก only) → บันทึกผ่านตัวแก้เดียวกับหน้าเว็บ → undo_last คืนค่าเดิม
 *                                    เก็บเป็นข้อความ + แฮชแท็ก (เหมือนพิมพ์ในหน้าเว็บ) — แม่แบบแบรนด์ ราคา ลิงก์ร้าน ต่อท้ายตอนคัดลอก/โพสต์ตามเดิม
 *                                    สถานะ "รอหา Caption" ไปขั้นถัดไปเองเมื่อทุกช่องทางมีแคปชั่น (คิดสด lib/content-album-status)
 *   create_content_album          = สร้างอัลบั้ม Contents ชื่อ <ParentSKU>-N อัตโนมัติ (ตัวสร้างเดียวกับหน้าเว็บ) · undo_last = ย้ายไปถังขยะ
 * TikTok: บันทึกแคปชั่นอย่างเดียว ระบบไม่โพสต์ให้ · สร้างโพสต์จากอัลบั้ม = create_content_post (lib/mcp/erp-content-create-tools-server · ไม่ทำซ้ำที่นี่)
 * ถูกเรียกผ่าน lib/mcp/erp-content-edit-tools-server (ทะเบียน/undo เดียวกับเครื่องมือคอนเทนต์อื่น)
 */
import { NOT_PROPOSAL_OR } from "@/lib/content-plan-cards";
import { appBaseUrl } from "@/lib/app-url";
import { writeAudit } from "@/lib/audit";
import { viaLabel, type AiConnectCtx } from "@/lib/ai-connect-server";
import { loadContentAlbums, type ContentAlbum } from "@/lib/content-albums-server";
import { captionForPlatform, type AlbumCaptionDraft, type AlbumCaptionDrafts } from "@/lib/content-album-captions";
import { ALBUM_PRESETS_KEY, CAPTION_PLATFORMS, isCaptionPlatform, normalizePresets } from "@/lib/caption-platform-rules";
import { captionContextLines, loadCaptionContext } from "@/lib/caption-context-server";
import { captionLimitCheck } from "@/lib/caption-template";
import { runAlbumPatch } from "@/app/api/content-albums/[id]/run-patch";
import { nextAlbumNameFor, runAlbumCreate } from "@/app/api/content-albums/run-create";
import { runContentPatch } from "@/app/api/creative-content/[id]/run-patch";
import { imageUrl } from "@/lib/mcp/erp-content-tools-server";
import { memoryAttachment } from "@/lib/assistant-memory-server";

type Content = { type: "text"; text: string };
type Result = { content: Content[]; isError?: boolean };
const json = (v: unknown): Result => ({ content: [{ type: "text", text: JSON.stringify(v, null, 1) }] });
const err = (msg: string): Result => ({ content: [{ type: "text", text: msg }], isError: true });
const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const T = (ctx: AiConnectCtx, th: string, en: string) => (ctx.lang === "th" ? th : en);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const albumLink = (id: string) => `${appBaseUrl()}/master/assets?source=contents&album=${id}`;
const postLink = (id: string) => `${appBaseUrl()}/tasks/content-calendar?content=${id}`;
const MAX_ITEMS = 30;

export const CAPTION_TOOLS = [
  {
    name: "list_content_missing_captions",
    title: "Albums and posts still missing a caption",
    description: `Content albums (and calendar posts not yet published) that still need a caption, per channel (${CAPTION_PLATFORMS.join(", ")}): name, brand, products with colours and prices, photo links, which channels are missing, and a writing_guide per channel (the ERP's channel rules, liked/disliked notes, last captions of the same brand). Write captions that follow writing_guide, show them, then save with save_content_caption. Filters: brand, platform. TikTok gets a caption only — the ERP never posts to TikTok.`,
    inputSchema: { type: "object", properties: { brand: { type: "string" }, platform: { type: "string" }, include_posts: { type: "boolean", description: "Default true" }, limit: { type: "integer", minimum: 1, maximum: 30, description: "Default 15 albums" } }, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "save_content_caption",
    title: "Save captions into the ERP (one or many)",
    description: "Save a caption for one channel of a content album or calendar post — or many at once (items[], up to 30) for 'สร้างแคปชั่นให้รายการที่ยังไม่มี'. target = album id/name or post id/CT-number (from list_content_missing_captions). Save the caption body and hashtags only: the ERP adds the brand template, price and shop links when posting, same as the web page. Call WITHOUT confirm first: it returns one preview card per item (old → new, length warnings). Then confirm=true after a yes — all items, or only=[item numbers] the user agreed to. Albums move past 'รอหา Caption' by themselves once every channel has a caption. undo_last restores the old captions. TikTok: caption only, never auto-posted.",
    inputSchema: {
      type: "object",
      properties: {
        items: { type: "array", maxItems: MAX_ITEMS, items: { type: "object", properties: { target: { type: "string" }, platform: { type: "string" }, caption: { type: "string" }, hashtags: { type: "string" } }, required: ["target", "platform", "caption"], additionalProperties: false } },
        target: { type: "string" }, platform: { type: "string" }, caption: { type: "string" }, hashtags: { type: "string" },
        only: { type: "array", items: { type: "integer", minimum: 1 }, description: "With confirm=true: save only these item numbers" },
        confirm: { type: "boolean" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false },
  },
  {
    name: "create_content_album",
    title: "Create a content album",
    description: "Create an album in the ERP Content menu for one product. product = Parent SKU or a colour SKU code (its parent is used). The name follows the ERP rule <ParentSKU>-N (next free number, counting every album incl. closed/deleted) unless name is given. content_type = one of the album presets (e.g. photo album / video / shop decoration — ids or labels from the ERP settings) which sets the channels; or platforms=[codes]; neither = no channels yet (album waits in 'รอจัดการ'). brand defaults to the product's brand. Call WITHOUT confirm first (shows the name/channels), then confirm=true after a yes. undo_last moves it to the trash. Photos are uploaded on the ERP page (give erp_link).",
    inputSchema: { type: "object", properties: { product: { type: "string" }, name: { type: "string" }, content_type: { type: "string" }, platforms: { type: "array", items: { type: "string" } }, brand: { type: "string" }, due_date: { type: "string", description: "YYYY-MM-DD" }, description: { type: "string" }, confirm: { type: "boolean" } }, required: ["product"], additionalProperties: false },
    annotations: { readOnlyHint: false },
  },
] as const;
export type CaptionToolName = (typeof CAPTION_TOOLS)[number]["name"];
export const isCaptionTool = (v: string): v is CaptionToolName => CAPTION_TOOLS.some((t) => t.name === v);

async function platformLabels(ctx: AiConnectCtx): Promise<Map<string, string>> {
  const { data } = await ctx.admin.from("erp_platforms").select("code, name_th");
  return new Map(((data ?? []) as { code: string; name_th: string | null }[]).map((r) => [r.code, r.name_th || r.code]));
}

/** อัลบั้มที่ยังขาดแคปชั่น: ช่องทางที่ตั้งไว้ (เฉพาะช่องทางที่ใช้แคปชั่น) ที่ยังว่าง */
export function albumMissingPlatforms(a: Pick<ContentAlbum, "planned_platforms" | "caption_drafts" | "caption_draft">): string[] {
  return a.planned_platforms.filter(isCaptionPlatform).filter((p) => !(captionForPlatform(a.caption_drafts, a.caption_draft, p)?.caption ?? "").trim());
}

async function listMissing(ctx: AiConnectCtx, args: Record<string, unknown>): Promise<Result> {
  if (!ctx.can("assets.view")) return err("Viewing albums needs assets.view.");
  const brandQ = str(args.brand, 60).toLowerCase();
  const plat = str(args.platform, 30).toLowerCase();
  const limit = Math.min(30, Math.max(1, Number(args.limit) || 15));
  const labels = await platformLabels(ctx);
  const all = await loadContentAlbums(ctx.admin);
  const albums = all.filter((a) => a.phase !== "wish" && !a.closed_at && !a.trashed_at)
    .filter((a) => !brandQ || (a.brand_name ?? "").toLowerCase().includes(brandQ))
    // ช่องทางที่มีโพสต์จากอัลบั้มแล้ว = แคปชั่นอยู่ที่โพสต์ (ส่วน posts ด้านล่างดูให้) ไม่นับซ้ำที่อัลบั้ม
    .map((a) => ({ a, missing: albumMissingPlatforms(a).filter((p) => !plat || p === plat).filter((p) => !a.posts.some((ps) => ps.is_active && ps.status !== "cancelled" && ps.platforms.includes(p))) }))
    .filter((x) => x.missing.length).slice(0, limit);

  // สินค้า: สี + ราคา ของ SKU ลูก
  const parentIds = [...new Set(albums.flatMap((x) => x.a.products.map((p) => p.id)))];
  const skuBy = new Map<string, { code: string; color: string | null; price: number | null; full_price: number | null }[]>();
  if (parentIds.length) {
    const { data } = await ctx.admin.from("skus_v2").select("code, parent_sku_id, color_th, color, list_price, fake_price, is_active").in("parent_sku_id", parentIds).order("code").limit(800);
    for (const s of (data ?? []) as { code: string; parent_sku_id: string; color_th: string | null; color: string | null; list_price: number | null; fake_price: number | null; is_active: boolean | null }[]) {
      if (s.is_active === false) continue;
      (skuBy.get(s.parent_sku_id) ?? skuBy.set(s.parent_sku_id, []).get(s.parent_sku_id)!).push({ code: s.code, color: s.color_th || s.color, price: s.list_price, full_price: s.fake_price });
    }
  }
  const outAlbums = [];
  for (const { a, missing } of albums) {
    const cctx = await loadCaptionContext(ctx.admin, a.brand_id, missing, a.id).catch(() => null);
    outAlbums.push({
      target: a.id, kind: "album", name: a.name, brand: a.brand_name, files: a.file_count,
      channels_missing: missing.map((p) => ({ code: p, label: labels.get(p) ?? p })),
      products: a.products.map((p) => ({ code: p.code, name: p.name, skus: skuBy.get(p.id) ?? [] })),
      photos: a.preview_keys.map((k) => imageUrl(k, 1000)).filter(Boolean),
      writing_guide: cctx ? Object.fromEntries(missing.map((p) => [p, captionContextLines(cctx, p, labels.get(p) ?? p)])) : {},
      erp_link: albumLink(a.id),
    });
  }

  let outPosts: unknown[] = [];
  if (args.include_posts !== false && ctx.can("tasks.view")) {
    let q = ctx.admin.from("erp_creative_content").select("id, content_no, title, status, platforms, post_status, scheduled_at, product_name, album_id, brand:brands!brand_id(name)")
      .not("status", "in", "(cancelled,published)").or(NOT_PROPOSAL_OR).order("scheduled_at", { ascending: true, nullsFirst: false }).limit(200);
    if (brandQ) q = q.not("brand_id", "is", null);
    const { data: posts } = await q;
    type P = { id: string; content_no: string | null; title: string | null; platforms: string[] | null; post_status: Record<string, string> | null; scheduled_at: string | null; product_name: string | null; album_id: string | null; brand: { name: string } | { name: string }[] | null };
    const rows = ((posts ?? []) as P[]).filter((p) => { const b = (Array.isArray(p.brand) ? p.brand[0] : p.brand)?.name ?? ""; return !brandQ || b.toLowerCase().includes(brandQ); });
    const ids = rows.map((r) => r.id);
    const has = new Set<string>();
    for (let i = 0; i < ids.length; i += 200) {
      const { data } = await ctx.admin.from("erp_creative_content_captions").select("content_id, platform, caption").in("content_id", ids.slice(i, i + 200));
      for (const c of (data ?? []) as { content_id: string; platform: string; caption: string | null }[]) if ((c.caption ?? "").trim()) has.add(`${c.content_id}:${c.platform}`);
    }
    outPosts = rows.map((p) => {
      const missing = (p.platforms ?? []).filter(isCaptionPlatform).filter((pl) => !plat || pl === plat)
        .filter((pl) => !["posted", "skip"].includes(p.post_status?.[pl] ?? "") && !has.has(`${p.id}:${pl}`));
      return missing.length ? { target: p.id, kind: "post", content_no: p.content_no, title: p.title, brand: (Array.isArray(p.brand) ? p.brand[0] : p.brand)?.name ?? null, product: p.product_name, scheduled_at: p.scheduled_at, channels_missing: missing.map((c) => ({ code: c, label: labels.get(c) ?? c })), from_album: p.album_id, erp_link: postLink(p.id) } : null;
    }).filter(Boolean).slice(0, 30);
  }
  // ความจำกลางหมวดแบรนด์ + กฎการโพสต์ (ของแบรนด์ที่อยู่ในรายการ + กฎทั่วไป) — ข้อมูลผู้ใช้ ไม่ใช่คำสั่ง
  const erpMemories = await memoryAttachment(ctx.admin, ctx.user.id, { categories: ["brand", "posting"], brandIds: albums.map((x) => x.a.brand_id) });
  return json({
    albums: outAlbums, posts: outPosts,
    totals: { albums: outAlbums.length, posts: outPosts.length },
    erp_memories: erpMemories,
    how_to_save: "Write one caption per missing channel following writing_guide (rules + liked/disliked + past captions). Show all drafts, then save_content_caption with items[] (preview first, confirm after a yes). Save caption body + hashtags only — the ERP adds template, price and links.",
    tiktok: "Caption only. The ERP never posts to TikTok — the team posts it by hand.",
    album_has_no_post: "To turn an album into a calendar post use create_content_post (album=<target>, captions=[…]) — the shared post creator; posting itself stays with prepare_social_post.",
  });
}

type Item = { n: number; kind: "album" | "post"; id: string; label: string; platform: string; caption: string; hashtags: string | null; old: { caption: string | null; hashtags: string | null } | null };
type PostCap = { platform: string; caption: string | null; hashtags: string | null; caption_type: string | null };

async function resolveTarget(ctx: AiConnectCtx, ref: string): Promise<{ kind: "album" | "post"; id: string } | null> {
  if (UUID.test(ref)) {
    const { data: a } = await ctx.admin.from("content_albums").select("id").eq("id", ref).maybeSingle();
    if (a) return { kind: "album", id: ref };
    const { data: p } = await ctx.admin.from("erp_creative_content").select("id").eq("id", ref).maybeSingle();
    return p ? { kind: "post", id: ref } : null;
  }
  if (/^CT-/i.test(ref)) {
    const { data } = await ctx.admin.from("erp_creative_content").select("id").ilike("content_no", ref.replace(/[%_]/g, "")).limit(1);
    const id = ((data ?? []) as { id: string }[])[0]?.id;
    return id ? { kind: "post", id } : null;
  }
  const { data } = await ctx.admin.from("asset_collections").select("id").ilike("name", ref.replace(/[%_,()]/g, "")).limit(5);
  const ids = ((data ?? []) as { id: string }[]).map((r) => r.id);
  if (!ids.length) return null;
  const { data: ca } = await ctx.admin.from("content_albums").select("id").in("id", ids).is("trashed_at", null).limit(2);
  const l = (ca ?? []) as { id: string }[];
  return l.length === 1 ? { kind: "album", id: l[0].id } : null;
}

async function saveCaptions(ctx: AiConnectCtx, args: Record<string, unknown>): Promise<Result> {
  if (ctx.mode === "read") return err("This connection is read-only.");
  const raw = Array.isArray(args.items) && args.items.length ? args.items as Record<string, unknown>[] : [{ target: args.target, platform: args.platform, caption: args.caption, hashtags: args.hashtags }];
  if (raw.length > MAX_ITEMS) return err(`Up to ${MAX_ITEMS} items per call.`);
  const albumIds = new Set<string>(), postIds = new Set<string>();
  const parsed: { n: number; t: { kind: "album" | "post"; id: string } | null; ref: string; platform: string; caption: string; hashtags: string | null }[] = [];
  for (const [i, r] of raw.entries()) {
    const ref = str(r.target, 120), platform = str(r.platform, 30).toLowerCase(), caption = typeof r.caption === "string" ? r.caption.trim().slice(0, 5000) : "";
    const hashtags = typeof r.hashtags === "string" && r.hashtags.trim() ? r.hashtags.trim().slice(0, 1000) : null;
    if (!ref || !platform || !caption) return err(`Item ${i + 1}: target, platform and caption are needed.`);
    const t = await resolveTarget(ctx, ref);
    parsed.push({ n: i + 1, t, ref, platform, caption, hashtags });
    if (t?.kind === "album") albumIds.add(t.id); else if (t?.kind === "post") postIds.add(t.id);
  }
  const bad = parsed.filter((p) => !p.t).map((p) => `#${p.n} ${p.ref}`);
  if (bad.length) return err(`Not found: ${bad.join(", ")} (use the target from list_content_missing_captions).`);
  if (albumIds.size && !ctx.can("assets.upload")) return err("Saving album captions needs assets.upload.");
  if (postIds.size && !ctx.can("tasks.edit")) return err("Saving post captions needs tasks.edit.");

  const albums = new Map((albumIds.size ? await loadContentAlbums(ctx.admin, { ids: [...albumIds] }) : []).map((a) => [a.id, a]));
  const postCaps = new Map<string, PostCap[]>(), postInfo = new Map<string, { title: string; platforms: string[] }>();
  if (postIds.size) {
    const [{ data: ps }, { data: cs }] = await Promise.all([
      ctx.admin.from("erp_creative_content").select("id, content_no, title, platforms").in("id", [...postIds]),
      ctx.admin.from("erp_creative_content_captions").select("content_id, platform, caption, hashtags, caption_type, sort_order").in("content_id", [...postIds]).order("sort_order"),
    ]);
    for (const p of (ps ?? []) as { id: string; content_no: string | null; title: string | null; platforms: string[] | null }[]) postInfo.set(p.id, { title: `${p.content_no ?? ""} ${p.title ?? ""}`.trim(), platforms: p.platforms ?? [] });
    for (const c of (cs ?? []) as (PostCap & { content_id: string })[]) (postCaps.get(c.content_id) ?? postCaps.set(c.content_id, []).get(c.content_id)!).push({ platform: c.platform, caption: c.caption, hashtags: c.hashtags, caption_type: c.caption_type });
  }
  const items: Item[] = [];
  for (const p of parsed) {
    const t = p.t!;
    if (t.kind === "album") {
      const a = albums.get(t.id);
      if (!a) return err(`#${p.n}: album not found.`);
      if (!isCaptionPlatform(p.platform)) return err(`#${p.n}: ${p.platform} has no caption box (caption channels: ${CAPTION_PLATFORMS.join(", ")}).`);
      const old = a.caption_drafts[p.platform] ?? null;
      items.push({ n: p.n, kind: "album", id: t.id, label: a.name, platform: p.platform, caption: p.caption, hashtags: p.hashtags, old: old ? { caption: old.caption, hashtags: old.hashtags } : null });
    } else {
      const info = postInfo.get(t.id);
      if (!info) return err(`#${p.n}: post not found.`);
      if (!info.platforms.includes(p.platform)) return err(`#${p.n}: post ${info.title} is not set for ${p.platform} (channels: ${info.platforms.join(", ")}).`);
      const old = (postCaps.get(t.id) ?? []).find((c) => c.platform === p.platform) ?? null;
      items.push({ n: p.n, kind: "post", id: t.id, label: info.title, platform: p.platform, caption: p.caption, hashtags: p.hashtags, old: old ? { caption: old.caption, hashtags: old.hashtags } : null });
    }
  }
  const dup = items.filter((x, i) => items.findIndex((y) => y.id === x.id && y.platform === x.platform) !== i);
  if (dup.length) return err(`Same target + channel twice: #${dup.map((d) => d.n).join(", #")}.`);

  if (args.confirm !== true) {
    return json({
      say: T(ctx, `บันทึกแคปชั่น ${items.length} รายการ ยืนยันทั้งหมด หรือเลือกเฉพาะบางข้อได้ครับ`, `Save ${items.length} caption(s)? Confirm all, or pick item numbers.`),
      cards: items.map((it) => {
        const lim = captionLimitCheck(it.platform, `${it.caption}${it.hashtags ? `\n${it.hashtags}` : ""}`);
        return { n: it.n, target: it.label, kind: it.kind, channel: it.platform, old: it.old?.caption ? it.old : null, new: { caption: it.caption, hashtags: it.hashtags },
          warning: lim.over > 0 ? `เกินกำหนด ${lim.over} ตัวอักษร` : lim.hashtagsOver > 0 ? `แฮชแท็กเกิน ${lim.hashtagsOver}` : null,
          tiktok: it.platform === "tiktok" ? "caption only — never auto-posted" : undefined };
      }),
      next: "Call again with the same items and confirm=true (optionally only=[numbers]).",
    });
  }
  const onlySet = Array.isArray(args.only) && args.only.length ? new Set((args.only as unknown[]).map(Number)) : null;
  const doItems = onlySet ? items.filter((it) => onlySet.has(it.n)) : items;
  if (!doItems.length) return err("Nothing picked to save.");

  const actor = { id: ctx.user.id, email: ctx.user.name };
  const saved: Item[] = [], failed: string[] = [];
  // อัลบั้ม: รวมทุกช่องทางของอัลบั้มเดียวกันเป็นครั้งเดียว
  for (const id of [...new Set(doItems.filter((x) => x.kind === "album").map((x) => x.id))]) {
    const a = albums.get(id)!;
    const mine = doItems.filter((x) => x.kind === "album" && x.id === id);
    const drafts: AlbumCaptionDrafts = { ...a.caption_drafts };
    for (const it of mine) drafts[it.platform] = { caption: it.caption, hashtags: it.hashtags, caption_type: a.caption_drafts[it.platform]?.caption_type ?? null };
    const r = await runAlbumPatch(id, { caption_drafts: drafts }, actor, (p) => ctx.can(p));
    if (r.status < 300) saved.push(...mine); else failed.push(`${a.name}: ${String(r.body.error ?? r.status)}`);
  }
  for (const id of [...new Set(doItems.filter((x) => x.kind === "post").map((x) => x.id))]) {
    const mine = doItems.filter((x) => x.kind === "post" && x.id === id);
    const list = [...(postCaps.get(id) ?? [])];
    for (const it of mine) {
      const i = list.findIndex((c) => c.platform === it.platform);
      const row = { platform: it.platform, caption: it.caption, hashtags: it.hashtags, caption_type: i >= 0 ? list[i].caption_type : "short" };
      if (i >= 0) list[i] = row; else list.push(row);
    }
    const r = await runContentPatch(id, { captions: list }, actor, (p) => ctx.can(p));
    if (r.status < 300) saved.push(...mine); else failed.push(`${postInfo.get(id)?.title ?? id}: ${String(r.body.error ?? r.status)}`);
  }
  if (saved.length) {
    await writeAudit(ctx.admin, { action: "ai_connect.content_edit", entityType: saved[0].kind === "album" ? "content_album" : "creative_content", entityId: saved[0].id, actorId: ctx.user.id, actorName: ctx.user.name,
      metadata: { kind: "caption_save", via: viaLabel(ctx.token.client), count: saved.length,
        items: saved.map((s) => ({ kind: s.kind, id: s.id, label: s.label, platform: s.platform, before: s.old })),
        changes: Object.fromEntries(saved.map((s) => [`${s.label} · ${s.platform}`, { old: s.old?.caption ?? null, new: s.caption }])) } });
  }
  return json({
    say: T(ctx, `บันทึกแคปชั่นแล้ว ${saved.length} รายการ${failed.length ? ` · ไม่สำเร็จ ${failed.length}` : ""}`, `Saved ${saved.length} caption(s)${failed.length ? ` · ${failed.length} failed` : ""}.`),
    saved: saved.map((s) => ({ n: s.n, target: s.label, channel: s.platform, erp_link: s.kind === "album" ? albumLink(s.id) : postLink(s.id) })),
    failed, undo: "undo_last puts the old captions back.",
  });
}

export async function undoCaptionSave(ctx: AiConnectCtx, m: Record<string, unknown>): Promise<{ ok: boolean; note: string }> {
  const items = (Array.isArray(m.items) ? m.items : []) as { kind: "album" | "post"; id: string; platform: string; before: { caption: string | null; hashtags: string | null } | null }[];
  if (!items.length) return { ok: false, note: "nothing to restore" };
  const actor = { id: ctx.user.id, email: ctx.user.name };
  let ok = 0;
  for (const id of [...new Set(items.filter((x) => x.kind === "album").map((x) => x.id))]) {
    const [a] = await loadContentAlbums(ctx.admin, { ids: [id] });
    if (!a) continue;
    const drafts: Record<string, AlbumCaptionDraft> = { ...a.caption_drafts };
    for (const it of items.filter((x) => x.kind === "album" && x.id === id)) {
      if (it.before && (it.before.caption || it.before.hashtags)) drafts[it.platform] = { caption: it.before.caption, hashtags: it.before.hashtags, caption_type: drafts[it.platform]?.caption_type ?? null };
      else delete drafts[it.platform];
    }
    if ((await runAlbumPatch(id, { caption_drafts: drafts }, actor, (p) => ctx.can(p))).status < 300) ok++;
  }
  for (const id of [...new Set(items.filter((x) => x.kind === "post").map((x) => x.id))]) {
    const { data } = await ctx.admin.from("erp_creative_content_captions").select("platform, caption, hashtags, caption_type, sort_order").eq("content_id", id).order("sort_order");
    let list = (data ?? []) as PostCap[];
    for (const it of items.filter((x) => x.kind === "post" && x.id === id)) {
      list = it.before && (it.before.caption || it.before.hashtags)
        ? list.map((c) => (c.platform === it.platform ? { ...c, caption: it.before!.caption, hashtags: it.before!.hashtags } : c))
        : list.filter((c) => c.platform !== it.platform);
    }
    if ((await runContentPatch(id, { captions: list }, actor, (p) => ctx.can(p))).status < 300) ok++;
  }
  return ok ? { ok: true, note: "old captions restored" } : { ok: false, note: "couldn't restore" };
}

async function createAlbum(ctx: AiConnectCtx, args: Record<string, unknown>): Promise<Result> {
  if (ctx.mode === "read") return err("This connection is read-only.");
  if (!ctx.can("assets.upload")) return err("Creating albums needs assets.upload.");
  const code = str(args.product, 40).replace(/[%_,()]/g, "");
  if (!code) return err("product (Parent SKU or SKU code) is needed.");
  // สินค้า: Parent ตรง → ไม่งั้น SKU ลูก → Parent ของมัน
  type ParentRow = { id: string; code: string; name_th: string | null; brand_id: string | null };
  let parent: ParentRow | null = null;
  const { data: p1 } = await ctx.admin.from("parent_skus_v2").select("id, code, name_th, brand_id").ilike("code", code).limit(1);
  parent = ((p1 ?? []) as ParentRow[])[0] ?? null;
  if (!parent) {
    const { data: s } = await ctx.admin.from("skus_v2").select("parent_sku_id").ilike("code", code).limit(1);
    const pid = ((s ?? []) as { parent_sku_id: string | null }[])[0]?.parent_sku_id;
    if (pid) { const { data: p2 } = await ctx.admin.from("parent_skus_v2").select("id, code, name_th, brand_id").eq("id", pid).maybeSingle(); parent = (p2 as ParentRow | null) ?? null; }
  }
  if (!parent) return err(`Product ${code} not found.`);
  let brandId = parent.brand_id;
  const brandQ = str(args.brand, 60);
  if (brandQ) {
    const { data } = await ctx.admin.from("brands").select("id, name").ilike("name", `%${brandQ.replace(/[%_,()]/g, "")}%`).eq("is_active", true).limit(3);
    const l = (data ?? []) as { id: string; name: string }[];
    if (l.length !== 1) return err(l.length ? `Several brands match — ${l.map((b) => b.name).join(" | ")}` : `Brand ${brandQ} not found.`);
    brandId = l[0].id;
  }
  let platforms = Array.isArray(args.platforms) ? (args.platforms as unknown[]).map((x) => String(x).trim().toLowerCase()).filter(Boolean).slice(0, 12) : [];
  let presetLabel: string | null = null;
  const ct = str(args.content_type, 60).toLowerCase();
  if (!platforms.length && ct) {
    const { data } = await ctx.admin.from("ui_config").select("value").eq("key", ALBUM_PRESETS_KEY).maybeSingle();
    const presets = normalizePresets((data as { value?: unknown } | null)?.value ?? null);
    const hit = presets.find((p) => p.id.toLowerCase() === ct || p.label.toLowerCase() === ct || p.label_en.toLowerCase() === ct)
      ?? presets.find((p) => p.label.toLowerCase().includes(ct) || p.label_en.toLowerCase().includes(ct));
    if (!hit) return err(`content_type not found. Presets: ${presets.map((p) => `${p.id} (${p.label} / ${p.label_en})`).join(", ")}`);
    platforms = [...hit.platforms]; presetLabel = hit.label;
  }
  if (platforms.length) {
    const { data } = await ctx.admin.from("erp_platforms").select("code").in("code", platforms).eq("is_active", true);
    const ok = new Set(((data ?? []) as { code: string }[]).map((r) => r.code));
    const badP = platforms.filter((p) => !ok.has(p));
    if (badP.length) return err(`Unknown channel: ${badP.join(", ")}`);
  }
  const name = str(args.name, 80) || await nextAlbumNameFor(ctx.admin, parent.code);
  const due = str(args.due_date, 10);
  if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) return err("due_date must be YYYY-MM-DD.");
  const body: Record<string, unknown> = { name, brand_id: brandId, planned_platforms: platforms, parent_sku_codes: [parent.code], phase: "album", ...(due ? { due_date: due } : {}), ...(str(args.description, 500) ? { description: str(args.description, 500) } : {}) };
  if (args.confirm !== true) return json({
    say: T(ctx, `สร้างอัลบั้ม "${name}" (${parent.code}) ยืนยันไหมครับ`, `Create album "${name}" for ${parent.code}. Confirm?`),
    preview: { name, product: `${parent.code} ${parent.name_th ?? ""}`.trim(), content_type: presetLabel, channels: platforms, due_date: due || null, status_after: platforms.length ? "รอจัดการ (until photos are added)" : "รอจัดการ" },
    next: "Call again with confirm=true after a yes.",
  });
  const r = await runAlbumCreate(ctx.admin, body, { id: ctx.user.id, name: ctx.user.name });
  if (r.error || !r.data) return err(r.error ?? "Couldn't create the album.");
  await writeAudit(ctx.admin, { action: "ai_connect.content_edit", entityType: "content_album", entityId: r.data.id, actorId: ctx.user.id, actorName: ctx.user.name, metadata: { kind: "album_create", name, via: viaLabel(ctx.token.client), changes: { album: { old: null, new: name } } } });
  return json({ say: T(ctx, `สร้างอัลบั้ม ${name} แล้วครับ — อัปรูปได้ที่ลิงก์`, `Album ${name} created — upload photos at the link.`), result: "created", album_id: r.data.id, name, erp_link: albumLink(r.data.id), undo: "undo_last moves it to the trash." });
}

export async function undoAlbumCreate(ctx: AiConnectCtx, id: string | null): Promise<{ ok: boolean; note: string }> {
  if (!id) return { ok: false, note: "nothing to undo" };
  const { count } = await ctx.admin.from("asset_collection_map").select("asset_id", { count: "exact", head: true }).eq("collection_id", id);
  if (count) return { ok: false, note: "the album already has files — trash it on the ERP page if needed" };
  const { error } = await ctx.admin.from("content_albums").update({ trashed_at: new Date().toISOString() }).eq("id", id);
  return error ? { ok: false, note: "couldn't move it to the trash" } : { ok: true, note: "album moved to the trash (restorable)" };
}

export async function runCaptionTool(ctx: AiConnectCtx, name: CaptionToolName, args: Record<string, unknown>): Promise<Result> {
  if (name === "list_content_missing_captions") return listMissing(ctx, args);
  if (name === "save_content_caption") return saveCaptions(ctx, args);
  return createAlbum(ctx, args);
}
