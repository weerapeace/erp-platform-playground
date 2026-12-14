/**
 * 🧰 เครื่องมือประตู ERP รอบ 6 (รายงาน Patty 2026-11-30) — อ่าน Design Dashboard + Content Calendar + คลัง Contents
 *   list_design_sheets / get_design_sheet      = ใบงานออกแบบ (Design Dashboard · ตาราง design_sheets) — สิทธิ์ products.view
 *   list_content_calendar                      = โพสต์ในปฏิทินคอนเทนต์ (erp_creative_content) — สิทธิ์ tasks.view
 *   list_content_albums / get_content_album_images = อัลบั้มเมนู Contents (lib/content-albums-server) — สิทธิ์ assets.view
 *   อ่านอย่างเดียว · ทุกแถวมี erp_link · รูปส่งให้ AI ดู + ลิงก์รูปให้คนกดเปิด
 * ถูกเรียกจาก runTool (lib/mcp/erp-tools-server · audit เดียว) · เอกสาร docs/ai-connect.md
 */
import { NOT_PROPOSAL_OR } from "@/lib/content-plan-cards";
import { appBaseUrl } from "@/lib/app-url";
import type { AiConnectCtx } from "@/lib/ai-connect-server";
import { designSheetCoverMap } from "@/lib/design-sheet-covers";
import { loadChecklistSummaries } from "@/lib/record-tasks-server";
import { DESIGN_WAITING } from "@/lib/design-sheet-waiting";
import { loadAlbumFiles, loadContentAlbums } from "@/lib/content-albums-server";
import { ALBUM_STAGE_META } from "@/lib/content-album-status";
import { albumsForCodes, sheetParentCodes } from "@/lib/design-sheet-album-links-server";
import { docCodeFromSpeech } from "@/lib/voice-code";
import { workflowProgress } from "@/lib/dept-status";
import { PHOTO_GALLERY_URI, type GalleryData } from "@/lib/mcp/photo-gallery-view";

const GALLERY_META = { ui: { resourceUri: PHOTO_GALLERY_URI }, "ui/resourceUri": PHOTO_GALLERY_URI };

type Content = { type: "text"; text: string } | { type: "image"; data: string; mimeType: string };
type Result = { content: Content[]; structuredContent?: Record<string, unknown>; isError?: boolean };
const json = (v: unknown): Result => ({ content: [{ type: "text", text: JSON.stringify(v, null, 1) }] });
const err = (msg: string): Result => ({ content: [{ type: "text", text: msg }], isError: true });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const like = (v: string) => v.replace(/[%_,()]/g, "");
const str = (v: unknown, max = 100) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const bkkToday = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
const daysFrom = (d: string | null) => (d ? Math.round((Date.parse(bkkToday()) - Date.parse(d.slice(0, 10))) / 86_400_000) : null);
const dueText = (d: string | null) => { const od = daysFrom(d); return od == null ? "no date" : od > 0 ? `${od} days overdue` : od === 0 ? "today" : `in ${-od} days`; };
/** ลิงก์เปิดรูป (ตัวเสิร์ฟรูปกลางของ ERP · กดเปิดในเบราว์เซอร์ได้) */
export function imageUrl(key: string | null | undefined, w = 1200): string | null {
  if (!key || key.startsWith("drive:")) return null;
  if (/^https?:\/\//i.test(key)) return key;
  // บางที่เก็บเป็นลิงก์ตัวเสิร์ฟรูปอยู่แล้ว (/api/r2-image?key=…) → ดึง key ออกมาก่อน
  if (key.startsWith("/")) {
    const m = /[?&]key=([^&]+)/.exec(key);
    if (!m) return `${appBaseUrl()}${key}`;
    key = decodeURIComponent(m[1]);
  }
  return `${appBaseUrl()}/api/r2-image?key=${encodeURIComponent(key)}&w=${w}`;
}

async function brandIdsByName(ctx: AiConnectCtx, name: unknown): Promise<string[] | null | "none"> {
  const q = str(name, 80);
  if (!q) return null;
  const { data } = await ctx.admin.from("brands").select("id").ilike("name", `%${like(q)}%`).limit(10);
  const ids = ((data ?? []) as { id: string }[]).map((b) => b.id);
  return ids.length ? ids : "none";
}

export const CONTENT_TOOLS = [
  {
    name: "list_design_sheets",
    title: "Design Dashboard — design sheets",
    description: "Design sheets (new product designs) like the ERP Design Dashboard: code, name, brand, status, progress % (from the status stage), deadline + days_overdue (overdue first), what it is waiting for, linked product codes, cover image link, erp_link. Filters: brand, status (key or Thai label), search (code/name), overdue_only.",
    inputSchema: {
      type: "object",
      properties: {
        brand: { type: "string" }, status: { type: "string" }, search: { type: "string" },
        overdue_only: { type: "boolean" }, include_finished: { type: "boolean", description: "Also show finished/cancelled sheets" },
        limit: { type: "integer", minimum: 1, maximum: 50, description: "Default 25" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "get_design_sheet",
    title: "One design sheet in detail",
    description: "Everything about one design sheet: detail, note, status, deadline, waiting-for checklist, latest comments, quotation rounds, linked product codes, all attached images (links) and erp_link. Set with_images=true to also look at up to 6 images yourself.",
    inputSchema: {
      type: "object",
      properties: { sheet: { type: "string", description: "Sheet code like DS-2026-0012, or id" }, with_images: { type: "boolean" } },
      required: ["sheet"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    _meta: GALLERY_META,
  },
  {
    name: "list_content_calendar",
    title: "Content Calendar — scheduled posts",
    description: "Posts in the ERP Content Calendar between two dates (default: today → 14 days ahead): date/time (Thai time), title, brand, channels, status, post status, products, caption written per channel or not, album, erp_link. Filters: brand, platform, from, to (YYYY-MM-DD).",
    inputSchema: {
      type: "object",
      properties: {
        from: { type: "string" }, to: { type: "string" }, brand: { type: "string" }, platform: { type: "string" },
        limit: { type: "integer", minimum: 1, maximum: 100, description: "Default 50" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "list_content_albums",
    title: "Content menu — albums",
    description: "Albums in the ERP Content menu (photo/video sets from one shoot, or 'wish' lists): name, brand, status (waiting to sort / waiting caption / ready / posted), file count, tagged product codes, due date, planned channels, posts made from it, erp_link. Use get_content_album_images to look at the pictures.",
    inputSchema: {
      type: "object",
      properties: { brand: { type: "string" }, search: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: 50, description: "Default 20" } },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "get_content_album_images",
    title: "Pictures in a Content album",
    description: "Images of one Content album: you get the pictures to look at (max 8 per call, page with offset) and the user gets a link for each (open in browser). Videos are listed with their cover image. picked=true marks images the team chose to use; used_in lists posts already using a file.",
    inputSchema: {
      type: "object",
      properties: {
        album: { type: "string", description: "Album id or name" },
        offset: { type: "integer", minimum: 0 }, max: { type: "integer", minimum: 1, maximum: 8 },
        picked_only: { type: "boolean" },
      },
      required: ["album"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    _meta: GALLERY_META,
  },
] as const;
export type ContentToolName = (typeof CONTENT_TOOLS)[number]["name"];
export const isContentTool = (v: string): v is ContentToolName => CONTENT_TOOLS.some((t) => t.name === v);

export async function runContentTool(
  ctx: AiConnectCtx, name: ContentToolName, args: Record<string, unknown>,
  imageForAi: (key: string, width: number) => Promise<{ data: string; mimeType: string } | null>,
): Promise<Result> {
  // ── Design Dashboard ──
  if (name === "list_design_sheets" || name === "get_design_sheet") {
    if (!ctx.can("products.view")) return err("This account has no permission to view design sheets (products.view).");
    const { data: st } = await ctx.admin.from("erp_workflow_states").select("state_key, label, is_terminal").eq("entity_type", "design_sheet").order("sort_order");
    const states = (st ?? []) as { state_key: string; label: string; is_terminal: boolean | null }[];
    const label = (k: string | null) => states.find((s) => s.state_key === k)?.label ?? k;
    const sheetLink = (id: string) => `${appBaseUrl()}/master/design-sheets?open=${id}`;

    if (name === "list_design_sheets") {
      const limit = Math.min(Math.max(Number(args.limit) || 25, 1), 50);
      const b = await brandIdsByName(ctx, args.brand);
      if (b === "none") return json({ sheets: [], note: "No brand matched that name." });
      let q = ctx.admin.from("design_sheets")
        .select("id, code, name, status, deadline, order_date, parent_sku_codes, updated_at, brand:brands!brand_id(name)")
        .eq("is_active", true).order("deadline", { ascending: true, nullsFirst: false }).limit(300);
      if (b) q = q.in("brand_id", b);
      const s = str(args.search, 60);
      if (s) q = q.or(`code.ilike.%${like(s)}%,name.ilike.%${like(s)}%`);
      const sq = str(args.status, 60).toLowerCase();
      if (sq) {
        const hit = states.find((x) => x.state_key.toLowerCase() === sq || x.label.toLowerCase().includes(sq));
        if (!hit) return json({ sheets: [], note: `Unknown status. Choices: ${states.map((x) => `${x.state_key}=${x.label}`).join(", ")}` });
        q = q.eq("status", hit.state_key);
      } else if (args.include_finished !== true) {
        const done = states.filter((x) => x.is_terminal).map((x) => x.state_key);
        if (done.length) q = q.not("status", "in", `(${done.join(",")})`);
      }
      const { data, error } = await q;
      if (error) return err("Couldn't load design sheets, try again.");
      type R = { id: string; code: string | null; name: string | null; status: string | null; deadline: string | null; parent_sku_codes: string[] | null; brand: { name: string } | { name: string }[] | null };
      let rows = (data ?? []) as R[];
      if (args.overdue_only === true) rows = rows.filter((r) => (daysFrom(r.deadline) ?? -1) > 0);
      const top = rows.slice(0, limit);
      const ids = top.map((r) => r.id);
      const [covers, waiting] = await Promise.all([designSheetCoverMap(ctx.admin, ids), loadChecklistSummaries(ctx.admin, DESIGN_WAITING.moduleKey, ids)]);
      return json({
        total: rows.length, shown: top.length, overdue: rows.filter((r) => (daysFrom(r.deadline) ?? -1) > 0).length,
        sheets: top.map((r) => ({
          code: r.code, name: r.name, brand: (Array.isArray(r.brand) ? r.brand[0] : r.brand)?.name ?? null,
          status: label(r.status), progress: workflowProgress(r.status, states), deadline: r.deadline, days_overdue: daysFrom(r.deadline), due_text: dueText(r.deadline),
          waiting_for: waiting.get(r.id)?.open ?? [], products: r.parent_sku_codes ?? [],
          cover_image: imageUrl(covers.get(r.id), 800), erp_link: sheetLink(r.id),
        })),
        status_choices: states.map((x) => x.label),
        format_hint: "Short list: code · name · status · due text · waiting for. Make code a link (erp_link).",
      });
    }

    const ref = docCodeFromSpeech(str(args.sheet, 60));   // พูดรหัสด้วยเสียงได้ (ดีเอส 2026 012 → DS-2026-0012)
    if (!ref) return err("Give the sheet code.");
    const q0 = ctx.admin.from("design_sheets").select("id, code, name, detail, note, status, order_date, deadline, appointment_date, drive_link, parent_sku_code, parent_sku_codes, order_qty, is_active, brand:brands!brand_id(name)");
    const { data: d0 } = await (UUID.test(ref) ? q0.eq("id", ref) : q0.ilike("code", like(ref))).maybeSingle();
    const d = d0 as Record<string, unknown> | null;
    if (!d) return err("Design sheet not found. Use list_design_sheets.");
    const id = String(d.id);
    // อัลบั้ม SAMPLE / Contents ที่มีสินค้าเดียวกัน (สเปก §11 แบบ A · ต้องมีสิทธิ์ดูคลังรูป)
    const sheetCodes = sheetParentCodes({ parent_sku_code: d.parent_sku_code as string | null, parent_sku_codes: d.parent_sku_codes });
    const linkedAlbums = sheetCodes.length && (ctx.can("assets.view") || ctx.isAdmin) ? await albumsForCodes(ctx.admin, sheetCodes, 1).catch(() => []) : [];
    const [{ data: com }, { data: quotes }, { data: atts }, waiting] = await Promise.all([
      ctx.admin.from("design_sheet_comments").select("comment_date, body, created_at").eq("sheet_id", id).order("created_at", { ascending: false }).limit(10),
      ctx.admin.from("design_sheet_quotes").select("batch, round, quote_date, status, parent_code, qty, offered_price, note").eq("sheet_id", id).order("quote_date", { ascending: false }).limit(10),
      ctx.admin.from("erp_playground_attachments").select("file_path, file_name, content_type, is_primary").eq("entity_type", "design_sheet").eq("entity_id", id).order("is_primary", { ascending: false }).order("sort_order").limit(40),
      loadChecklistSummaries(ctx.admin, DESIGN_WAITING.moduleKey, [id]),
    ]);
    const imgs = ((atts ?? []) as { file_path: string; file_name: string | null; content_type: string | null }[]).filter((a) => !a.content_type || a.content_type.startsWith("image/"));
    const canPrice = ctx.can("products.cost.view") || ctx.isAdmin;
    const out: Content[] = [{ type: "text", text: JSON.stringify({
      code: d.code, name: d.name, brand: (Array.isArray(d.brand) ? d.brand[0] : d.brand as { name?: string } | null)?.name ?? null,
      status: label(d.status as string | null), progress: workflowProgress(d.status as string | null, states), order_date: d.order_date, deadline: d.deadline, days_overdue: daysFrom(d.deadline as string | null), due_text: dueText(d.deadline as string | null),
      appointment_date: d.appointment_date, order_qty: d.order_qty, archived: d.is_active === false,
      detail: d.detail, note: d.note, products: d.parent_sku_codes ?? [], drive_link: d.drive_link,
      waiting_for: waiting.get(id)?.open ?? [],
      latest_comments: ((com ?? []) as { comment_date: string | null; body: string }[]).map((c) => ({ date: c.comment_date, text: c.body })),
      quotation_rounds: ((quotes ?? []) as Record<string, unknown>[]).map((q) => ({ ...q, offered_price: canPrice ? q.offered_price : undefined })),
      images: imgs.map((a, i) => ({ n: i + 1, name: a.file_name, url: imageUrl(a.file_path) })),
      linked_albums: linkedAlbums.map((a) => ({
        id: a.id, name: a.name, kind: a.kind === "sample" ? "SAMPLE Images" : "Contents", photos: a.photos,
        products: a.match_codes, colour_skus: a.sku_codes.length ? a.sku_codes : "all colours",
        cover_image: a.cover_keys[0] ? imageUrl(a.cover_keys[0], 800) : null,
        erp_link: a.kind === "sample" ? `${appBaseUrl()}/tasks/samples?album=${a.id}` : `${appBaseUrl()}/master/assets?source=contents&album=${a.id}`,
      })),
      linked_albums_note: "Albums are linked through the product codes. link_design_sheet_album links/unlinks one.",
      erp_link: sheetLink(id),
    }, null, 1) }];
    if (args.with_images === true) {
      for (const a of imgs.slice(0, 6)) { const im = await imageForAi(a.file_path, 1024); if (im) out.push({ type: "image", ...im }); }
    }
    const lang = ctx.lang === "th" ? "th" : "en";
    const gallery: GalleryData = {
      title: `${d.code ?? ""} · ${d.name ?? ""}`, subtitle: `${label(d.status as string | null) ?? ""} · ${imgs.length} ${lang === "th" ? "รูป" : "images"}`, lang,
      erp_link: sheetLink(id), kinds: [{ key: "img", label: lang === "th" ? "รูป" : "Images" }],
      images: imgs.map((a, i) => ({ kind: "img", label: a.file_name || String(i + 1), thumb: imageUrl(a.file_path, 400) ?? "", full: imageUrl(a.file_path, 1600) ?? "" })).filter((x) => x.thumb),
    };
    return { content: out, structuredContent: { gallery } };
  }

  // ── Content Calendar ──
  if (name === "list_content_calendar") {
    if (!ctx.can("tasks.view")) return err("This account has no permission to view the content calendar (tasks.view).");
    const D = /^\d{4}-\d{2}-\d{2}$/;
    const from = D.test(str(args.from, 10)) ? str(args.from, 10) : bkkToday();
    const to = D.test(str(args.to, 10)) ? str(args.to, 10) : new Date(Date.parse(from) + 14 * 86_400_000).toISOString().slice(0, 10);
    const limit = Math.min(Math.max(Number(args.limit) || 50, 1), 100);
    const b = await brandIdsByName(ctx, args.brand);
    if (b === "none") return json({ posts: [], note: "No brand matched that name." });
    // วันที่ไทย → ช่วงเวลา UTC (เที่ยงคืนไทย = 17:00 UTC วันก่อน)
    const startUtc = new Date(Date.parse(`${from}T00:00:00+07:00`)).toISOString();
    const endUtc = new Date(Date.parse(`${to}T23:59:59+07:00`)).toISOString();
    let q = ctx.admin.from("erp_creative_content")
      .select("id, content_no, title, status, post_status, platforms, scheduled_at, published_url, parent_sku_id, product_name, album_id, brand:brands!brand_id(name)")
      .eq("is_active", true).eq("is_template", false).or(NOT_PROPOSAL_OR).gte("scheduled_at", startUtc).lte("scheduled_at", endUtc)
      .order("scheduled_at", { ascending: true }).limit(limit);
    if (b) q = q.in("brand_id", b);
    const plat = str(args.platform, 40).toLowerCase();
    if (plat) q = q.contains("platforms", [plat]);
    const { data, error } = await q;
    if (error) return err("Couldn't load the calendar, try again.");
    type R = { id: string; content_no: string | null; title: string | null; status: string | null; post_status: string | null; platforms: string[] | null; scheduled_at: string | null; published_url: string | null; parent_sku_id: string | null; product_name: string | null; album_id: string | null; brand: { name: string } | { name: string }[] | null };
    const rows = (data ?? []) as R[];
    const ids = rows.map((r) => r.id);
    const [{ data: caps }, { data: prods }, { data: albums }] = await Promise.all([
      ids.length ? ctx.admin.from("erp_creative_content_captions").select("content_id, platform, caption").in("content_id", ids) : Promise.resolve({ data: [] as unknown[] }),
      ids.length ? ctx.admin.from("erp_creative_content_products").select("content_id, parent_sku_id").in("content_id", ids) : Promise.resolve({ data: [] as unknown[] }),
      ctx.admin.from("asset_collections").select("id, name").in("id", [...new Set(rows.map((r) => r.album_id).filter((x): x is string => !!x))].concat(["00000000-0000-0000-0000-000000000000"])),
    ]);
    const capMap = new Map<string, string[]>();
    for (const c of (caps ?? []) as { content_id: string; platform: string; caption: string | null }[]) if ((c.caption ?? "").trim()) (capMap.get(c.content_id) ?? capMap.set(c.content_id, []).get(c.content_id)!).push(c.platform);
    const pRows = (prods ?? []) as { content_id: string; parent_sku_id: string | null }[];
    const pIds = [...new Set([...pRows.map((p) => p.parent_sku_id), ...rows.map((r) => r.parent_sku_id)].filter((x): x is string => !!x))];
    const { data: pc } = pIds.length ? await ctx.admin.from("parent_skus_v2").select("id, code").in("id", pIds) : { data: [] as unknown[] };
    const codeOf = new Map(((pc ?? []) as { id: string; code: string }[]).map((p) => [p.id, p.code]));
    const prodMap = new Map<string, string[]>();
    for (const p of pRows) { const code = p.parent_sku_id ? codeOf.get(p.parent_sku_id) : null; if (code) (prodMap.get(p.content_id) ?? prodMap.set(p.content_id, []).get(p.content_id)!).push(code); }
    for (const r of rows) if (!prodMap.has(r.id) && r.parent_sku_id && codeOf.get(r.parent_sku_id)) prodMap.set(r.id, [codeOf.get(r.parent_sku_id)!]);
    const albumName = new Map(((albums ?? []) as { id: string; name: string }[]).map((a) => [a.id, a.name]));
    const th = (iso: string | null) => (iso ? new Date(Date.parse(iso) + 7 * 3600_000).toISOString().slice(0, 16).replace("T", " ") : null);
    return json({
      from, to, total: rows.length,
      posts: rows.map((r) => ({
        content_no: r.content_no, when: th(r.scheduled_at), title: r.title, brand: (Array.isArray(r.brand) ? r.brand[0] : r.brand)?.name ?? null,
        channels: r.platforms ?? [], status: r.status, post_status: r.post_status,
        products: prodMap.get(r.id) ?? (r.product_name ? [r.product_name] : []),
        captions_written_for: capMap.get(r.id) ?? [], caption_missing_for: (r.platforms ?? []).filter((p) => !(capMap.get(r.id) ?? []).includes(p)),
        album: r.album_id ? albumName.get(r.album_id) ?? null : null, published_url: r.published_url,
        erp_link: `${appBaseUrl()}/tasks/content-calendar?content=${r.id}`,
      })),
      note: "Read only for now — to change a post open its erp_link.",
    });
  }

  // ── Contents albums ──
  if (!ctx.can("assets.view")) return err("This account has no permission to view the Content menu (assets.view).");
  const albumLink = (id: string) => `${appBaseUrl()}/master/assets?source=contents&album=${id}`;
  const lang = ctx.lang === "th" ? "th" : "en";
  if (name === "list_content_albums") {
    const limit = Math.min(Math.max(Number(args.limit) || 20, 1), 50);
    const b = await brandIdsByName(ctx, args.brand);
    if (b === "none") return json({ albums: [], note: "No brand matched that name." });
    let list = await loadContentAlbums(ctx.admin, {});
    if (b) list = list.filter((a) => a.brand_id && b.includes(a.brand_id));
    const s = str(args.search, 60).toLowerCase();
    if (s) list = list.filter((a) => a.name.toLowerCase().includes(s) || a.parent_sku_codes.some((c) => c.toLowerCase().includes(s)));
    return json({
      total: list.length,
      albums: list.slice(0, limit).map((a) => ({
        id: a.id, name: a.name, kind: a.phase === "wish" ? "wish list (not shot yet)" : "album",
        brand: a.brand_name, status: ALBUM_STAGE_META[a.status.stage]?.[lang] ?? a.status.stage,
        files: a.file_count, videos: a.video_count, products: a.parent_sku_codes, due_date: a.due_date,
        planned_channels: a.planned_platforms, posts: a.posts.map((p) => p.content_no ?? p.title).filter(Boolean),
        cover_image: imageUrl(a.cover_key, 800), erp_link: albumLink(a.id),
      })),
    });
  }

  // get_content_album_images
  const ref = str(args.album, 120);
  if (!ref) return err("Give the album id or name.");
  let albumId = UUID.test(ref) ? ref : null;
  if (!albumId) {
    const { data } = await ctx.admin.from("asset_collections").select("id, name").ilike("name", `%${like(ref)}%`).limit(5);
    const hits = (data ?? []) as { id: string; name: string }[];
    const exact = hits.find((h) => h.name.toLowerCase() === ref.toLowerCase());
    if (!exact && hits.length > 1) return json({ note: "Several albums match — ask which one.", matches: hits.map((h) => ({ id: h.id, name: h.name })) });
    albumId = (exact ?? hits[0])?.id ?? null;
  }
  const [album] = albumId ? await loadContentAlbums(ctx.admin, { ids: [albumId] }) : [];
  if (!album) return err("Album not found. Use list_content_albums.");
  let files = await loadAlbumFiles(ctx.admin, album.id, album.picked_asset_ids, album.file_order);
  if (args.picked_only === true) files = files.filter((f) => f.picked);
  const offset = Math.max(Number(args.offset) || 0, 0);
  const max = Math.min(Math.max(Number(args.max) || 8, 1), 8);
  const page = files.slice(offset, offset + max);
  const out: Content[] = [{ type: "text", text: JSON.stringify({
    album: album.name, brand: album.brand_name, total_files: files.length, showing: page.length ? `${offset + 1}-${offset + page.length} of ${files.length}` : "none",
    files: page.map((f, i) => ({
      n: offset + i + 1, name: f.file_name, type: f.asset_type, picked: f.picked || undefined,
      used_in: f.used_in.length ? f.used_in.map((u) => u.label ?? u.content_id) : undefined,
      link: imageUrl(f.r2_key, 1600), missing_on_drive: f.drive_missing || undefined,
    })),
    more: offset + page.length < files.length ? `offset=${offset + page.length}` : undefined,
    erp_link: albumLink(album.id),
    hint: "Give the user each file's link (they cannot see the pictures you see).",
  }, null, 1) }];
  for (const f of page) {
    if (!f.r2_key || f.r2_key.startsWith("drive:")) continue;
    const im = await imageForAi(f.r2_key, 1024);
    if (im) out.push({ type: "image", ...im });
  }
  const kindsOf = (f: { asset_type: string; picked: boolean }) => (f.asset_type === "video" ? "video" : "image");
  const gallery: GalleryData = {
    title: album.name, lang, erp_link: albumLink(album.id),
    subtitle: `${album.brand_name ?? ""} · ${files.length} ${lang === "th" ? "ไฟล์" : "files"}${album.picked_asset_ids.length ? ` · ${lang === "th" ? "เลือกไว้" : "picked"} ${album.picked_asset_ids.length}` : ""}`,
    kinds: [{ key: "picked", label: lang === "th" ? "เลือกใช้" : "Picked" }, { key: "image", label: lang === "th" ? "รูป" : "Images" }, { key: "video", label: lang === "th" ? "วิดีโอ (ภาพปก)" : "Videos (cover)" }],
    images: files.filter((f) => f.r2_key && !f.r2_key.startsWith("drive:")).map((f) => ({
      kind: f.picked ? "picked" : kindsOf(f), label: f.file_name, thumb: imageUrl(f.r2_key, 400) ?? "", full: imageUrl(f.r2_key, 1600) ?? "",
    })),
  };
  return { content: out, structuredContent: { gallery } };
}
