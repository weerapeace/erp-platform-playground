/**
 * 🖼 จัดการรูปสินค้าผ่าน Claude (สเปก MCP เต็ม รอบ B · เจ้าของเลือก 2026-12-03 ข้อ B1 + B2)
 *   manage_product_images — op:
 *     list         รูปของสินค้าแม่ + SKU ลูกทุกตัว (เลขรูป · ปก ⭐ · ลิงก์)
 *     reorder      เรียงรูปใหม่ (สินค้าแม่ หรือ SKU)
 *     set_cover    ตั้งรูปปก (เปลี่ยน cover_image_r2_key → ทริกเกอร์ย้าย ⭐ ให้เอง · กฎ "⭐ = รูปที่ตรงกับปก")
 *     copy_to_sku  ผูกรูปเข้าแกลเลอรีของ SKU (ใช้ไฟล์เดิม ไม่อัปซ้ำ) · as_cover = ตั้งเป็นปก SKU ด้วย
 *     remove       เอารูปออกจากแกลเลอรี → เก็บเป็นเวอร์ชันเก่า (กู้ได้ในประวัติเวอร์ชัน · lib/attachment-remove)
 *     add          เพิ่มรูปจาก อัลบั้มคอนเทนต์ (ไฟล์ตัวจริงจาก Drive) · ใบงานออกแบบ · ลิงก์รูป https
 *   ที่เก็บ = erp_playground_attachments (แกลเลอรีตัวเดียวกับหน้า ERP · สูงสุด 9 รูป/รายการ) · ทุก op ที่แก้: พรีวิว → confirm → audit ai_connect.images (ย้อนได้ด้วย undo_last)
 *   รูปจากโทรศัพท์/แชต: แอป Claude ส่งไฟล์เข้า ERP ตรงไม่ได้ → ให้ลิงก์หน้าสินค้าไปอัปเอง
 */
import { appBaseUrl } from "@/lib/app-url";
import { writeAudit } from "@/lib/audit";
import { viaLabel, type AiConnectCtx } from "@/lib/ai-connect-server";
import { searchParentSkus } from "@/lib/parent-sku-search-server";
import { looksSpoken, spokenToCode } from "@/lib/voice-code";
import { r2PutObject } from "@/lib/r2";
import { afterAttachmentRemoved } from "@/lib/attachment-remove";
import { loadAlbumFiles, loadContentAlbums } from "@/lib/content-albums-server";
import { driveDownloadFile } from "@/lib/google-drive";
import { docCodeFromSpeech } from "@/lib/voice-code";

type Content = { type: "text"; text: string };
type Result = { content: Content[]; isError?: boolean };
const json = (v: unknown): Result => ({ content: [{ type: "text", text: JSON.stringify(v, null, 1) }] });
const err = (msg: string): Result => ({ content: [{ type: "text", text: msg }], isError: true });
const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : "");
const T = (ctx: AiConnectCtx, th: string, en: string) => (ctx.lang === "th" ? th : en);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const img = (key: string, w = 800) => `${appBaseUrl()}/api/r2-image?key=${encodeURIComponent(key)}&w=${w}`;
export const GALLERY_MAX = 9;
const MAX_URL_BYTES = 12 * 1024 * 1024;

export const IMAGE_TOOLS = [
  {
    name: "manage_product_images",
    title: "Manage product photos (order, cover, SKU photos, remove, add)",
    description: "Product photo gallery — the same gallery as the ERP product page (max 9 per product/SKU). op='list' first: numbered photos of the Parent SKU and each child SKU (n, cover ⭐, link). Then: 'reorder' (target = 'parent' or a SKU code, order = photo numbers/ids in the new order) · 'set_cover' (target + image) · 'copy_to_sku' (image + sku, as_cover optional — reuses the same file) · 'remove' (images — kept in version history, restorable) · 'add' (target + from: 'album' (album + files = numbers from get_content_album_images) / 'design_sheet' (sheet DS-… + files numbers) / 'url' (https image links)). Every change: call WITHOUT confirm first (preview), then confirm=true after a yes. undo_last reverses it. Photos from the user's phone can't come through chat — give them the ERP link to upload.",
    inputSchema: {
      type: "object",
      properties: {
        product: { type: "string" },
        op: { type: "string", enum: ["list", "reorder", "set_cover", "copy_to_sku", "remove", "add"] },
        target: { type: "string", description: "'parent' or a child SKU code" },
        image: { type: "string", description: "Photo number from op=list (e.g. P2, KR62-01:1) or attachment id" },
        images: { type: "array", items: { type: "string" } },
        order: { type: "array", items: { type: "string" } },
        sku: { type: "string" }, as_cover: { type: "boolean" },
        from: { type: "string", enum: ["album", "design_sheet", "url"] },
        album: { type: "string" }, sheet: { type: "string" },
        files: { type: "array", items: { type: "number" } }, urls: { type: "array", items: { type: "string" } },
        confirm: { type: "boolean" },
      },
      required: ["product", "op"], additionalProperties: false,
    },
    annotations: { readOnlyHint: false },
  },
] as const;
export type ImageToolName = (typeof IMAGE_TOOLS)[number]["name"];
export const isImageTool = (v: string): v is ImageToolName => IMAGE_TOOLS.some((t) => t.name === v);

type P = { id: string; code: string; name: string; cover: string | null };
type Sku = { id: string; code: string; cover: string | null };
type Att = { id: string; entity_type: string; entity_id: string; file_name: string | null; file_path: string | null; content_type: string | null; is_primary: boolean | null; sort_order: number | null };
type Holder = { kind: "parent" | "sku"; table: "parent_skus_v2" | "skus_v2"; id: string; code: string; cover: string | null; prefix: string; photos: (Att & { n: string })[] };

async function findProduct(ctx: AiConnectCtx, raw: unknown): Promise<P | null> {
  const q = str(raw, 80);
  if (!q) return null;
  const code = UUID.test(q) ? q : ((looksSpoken(q) ? spokenToCode(q) : null) ?? q);
  const sel = "id, code, name_th, cover_image_r2_key";
  let { data } = UUID.test(code)
    ? await ctx.admin.from("parent_skus_v2").select(sel).eq("id", code).limit(1)
    : await ctx.admin.from("parent_skus_v2").select(sel).ilike("code", code.replace(/[%_]/g, "")).not("is_active", "is", false).limit(1);
  if (!(data ?? []).length) {
    const kid = (await searchParentSkus(ctx.admin, code, 3)).find((h) => (h.matched_sku ?? "").toLowerCase() === code.toLowerCase());
    if (kid) ({ data } = await ctx.admin.from("parent_skus_v2").select(sel).eq("id", kid.id).limit(1));
  }
  const r = ((data ?? []) as { id: string; code: string; name_th: string | null; cover_image_r2_key: string | null }[])[0];
  return r ? { id: r.id, code: r.code, name: r.name_th ?? r.code, cover: r.cover_image_r2_key } : null;
}

const ATT_COLS = "id, entity_type, entity_id, file_name, file_path, content_type, is_primary, sort_order";
async function loadHolders(ctx: AiConnectCtx, p: P): Promise<Holder[]> {
  const { data: kids } = await ctx.admin.from("skus_v2").select("id, code, cover_image_r2_key").eq("parent_sku_id", p.id).not("is_active", "is", false).order("code");
  const skus = ((kids ?? []) as { id: string; code: string; cover_image_r2_key: string | null }[]).map((k): Sku => ({ id: k.id, code: k.code, cover: k.cover_image_r2_key }));
  const ids = [p.id, ...skus.map((s) => s.id)];
  const { data: atts } = await ctx.admin.from("erp_playground_attachments").select(ATT_COLS).in("entity_type", ["parent_skus_v2", "skus_v2"]).in("entity_id", ids)
    .order("sort_order", { ascending: true, nullsFirst: false }).order("created_at");
  const all = ((atts ?? []) as Att[]).filter((a) => String(a.content_type ?? "image/").startsWith("image/"));
  const mk = (kind: Holder["kind"], id: string, code: string, cover: string | null, prefix: string): Holder => ({
    kind, table: kind === "parent" ? "parent_skus_v2" : "skus_v2", id, code, cover, prefix,
    photos: all.filter((a) => a.entity_id === id).map((a, i) => ({ ...a, n: `${prefix}${i + 1}` })),
  });
  return [mk("parent", p.id, p.code, p.cover, "P"), ...skus.map((s) => mk("sku", s.id, s.code, s.cover, `${s.code}:`))];
}
const findPhoto = (hs: Holder[], ref: string) => {
  const r = ref.trim();
  for (const h of hs) for (const ph of h.photos) if (ph.id === r || ph.n.toLowerCase() === r.toLowerCase()) return { h, ph };
  return null;
};
const holderOf = (hs: Holder[], target: string) => {
  const t = target.trim().toLowerCase();
  return !t || t === "parent" || t === "p" ? hs[0] : hs.find((h) => h.code.toLowerCase() === t) ?? null;
};
const view = (hs: Holder[]) => hs.map((h) => ({
  target: h.kind === "parent" ? "parent" : h.code, cover: h.cover ? img(h.cover, 400) : "none",
  photos: h.photos.map((ph) => ({ n: ph.n, cover: (ph.file_path && ph.file_path === h.cover) || undefined, link: ph.file_path ? img(ph.file_path, 800) : undefined })),
}));

export async function runImageTool(ctx: AiConnectCtx, _name: ImageToolName, args: Record<string, unknown>): Promise<Result> {
  if (!ctx.can("products.view")) return err("No permission to view products.");
  const p = await findProduct(ctx, args.product);
  if (!p) return err(`Product "${str(args.product, 80)}" not found.`);
  const hs = await loadHolders(ctx, p);
  const op = str(args.op, 20);
  const erpLink = `${appBaseUrl()}/master/parent-skus?open=${p.id}`;
  if (op === "list") {
    return json({ product: p.code, holders: view(hs), max_per_gallery: GALLERY_MAX, erp_link: erpLink, upload_from_phone: `Open ${erpLink} on the phone and add photos there (chat can't pass files to the ERP).` });
  }
  if (!ctx.can("products.edit")) return err("Changing photos needs products.edit.");
  if (ctx.mode !== "direct") return err("This connection can't change photos (save mode is not direct).");
  const actor = { id: ctx.user.id, name: ctx.user.name };
  const audit = (kind: string, meta: Record<string, unknown>, changes: Record<string, unknown>) => writeAudit(ctx.admin, {
    action: "ai_connect.images", entityType: "parent_skus_v2", entityId: p.id, actorId: actor.id, actorName: actor.name,
    metadata: { op: kind, code: p.code, via: viaLabel(ctx.token.client), ...meta, changes },
  });
  const done = async (sayTh: string, sayEn: string, extra: Record<string, unknown> = {}) => json({ say: T(ctx, sayTh, sayEn), result: "saved", ...extra, holders: view(await loadHolders(ctx, p)), erp_link: erpLink, undo: "undo_last reverses this." });

  /* ── reorder ── */
  if (op === "reorder") {
    const h = holderOf(hs, str(args.target, 60));
    if (!h) return err("target must be 'parent' or one of this product's SKU codes.");
    const order = (Array.isArray(args.order) ? args.order : []).map((x) => findPhoto([h], str(x, 80))?.ph).filter((x): x is Holder["photos"][number] => !!x);
    if (!order.length) return err("order must list this gallery's photo numbers (op=list).");
    const rest = h.photos.filter((ph) => !order.some((o) => o.id === ph.id));
    const next = [...order, ...rest];
    if (args.confirm !== true) return json({ say: T(ctx, `เรียงรูปของ ${h.code} ใหม่ ยืนยันไหมครับ`, `Reorder ${h.code}'s photos. Confirm?`), new_order: next.map((x) => x.n), next: "Call again with confirm=true after a yes." });
    const before = h.photos.map((ph) => ({ id: ph.id, sort_order: ph.sort_order }));
    for (let i = 0; i < next.length; i++) await ctx.admin.from("erp_playground_attachments").update({ sort_order: i }).eq("id", next[i].id);
    await audit("reorder", { target: h.code, before }, { order: { old: h.photos.map((x) => x.n).join(","), new: next.map((x) => x.n).join(",") } });
    return done(`เรียงรูปของ ${h.code} แล้วครับ`, `Reordered ${h.code}'s photos.`);
  }
  /* ── set_cover ── */
  if (op === "set_cover") {
    const f = findPhoto(hs, str(args.image, 80));
    const h = str(args.target, 60) ? holderOf(hs, str(args.target, 60)) : f?.h ?? null;
    if (!f || !h || !f.ph.file_path) return err("image must be a photo number from op=list.");
    if (f.h.id !== h.id) return err("That photo isn't in this gallery — use copy_to_sku with as_cover=true to use it for a SKU.");
    if (args.confirm !== true) return json({ say: T(ctx, `ตั้งรูป ${f.ph.n} เป็นปกของ ${h.code} ยืนยันไหมครับ`, `Make ${f.ph.n} the cover of ${h.code}. Confirm?`), preview: img(f.ph.file_path, 400), next: "Call again with confirm=true after a yes." });
    const { error } = await ctx.admin.from(h.table).update({ cover_image_r2_key: f.ph.file_path }).eq("id", h.id);
    if (error) return err("Couldn't set the cover.");
    await audit("set_cover", { target: h.code, table: h.table, entity_id: h.id, before_cover: h.cover }, { cover: { old: h.cover, new: f.ph.file_path } });
    return done(`ตั้งปกของ ${h.code} แล้วครับ`, `Cover of ${h.code} set.`);
  }
  /* ── copy_to_sku ── */
  if (op === "copy_to_sku") {
    const f = findPhoto(hs, str(args.image, 80));
    const h = holderOf(hs, str(args.sku, 60));
    if (!f || !f.ph.file_path) return err("image must be a photo number from op=list.");
    if (!h || h.kind !== "sku") return err("sku must be one of this product's SKU codes.");
    if (h.photos.some((x) => x.file_path === f.ph.file_path)) return err(`${h.code} already has this photo.`);
    if (h.photos.length >= GALLERY_MAX) return err(`${h.code} already has ${GALLERY_MAX} photos — remove one first.`);
    if (args.confirm !== true) return json({ say: T(ctx, `ผูกรูป ${f.ph.n} เข้า ${h.code}${args.as_cover ? " และตั้งเป็นปก" : ""} ยืนยันไหมครับ`, `Add ${f.ph.n} to ${h.code}${args.as_cover ? " as its cover" : ""}. Confirm?`), preview: img(f.ph.file_path, 400), next: "Call again with confirm=true after a yes." });
    const id = await addAttachment(ctx, h, f.ph.file_path, f.ph.file_name ?? "photo.jpg", f.ph.content_type ?? "image/jpeg");
    if (!id) return err("Couldn't add the photo.");
    if (args.as_cover) await ctx.admin.from("skus_v2").update({ cover_image_r2_key: f.ph.file_path }).eq("id", h.id);
    await audit("add", { target: h.code, added: [id], cover_set: args.as_cover ? { table: "skus_v2", entity_id: h.id, before_cover: h.cover } : undefined }, { photos: { old: h.photos.length, new: h.photos.length + 1 } });
    return done(`ผูกรูปเข้า ${h.code} แล้วครับ`, `Photo added to ${h.code}.`);
  }
  /* ── remove ── */
  if (op === "remove") {
    const refs = (Array.isArray(args.images) ? args.images : [args.image]).map((x) => str(x, 80)).filter(Boolean);
    const hits = refs.map((r) => findPhoto(hs, r)).filter((x): x is NonNullable<ReturnType<typeof findPhoto>> => !!x);
    if (!hits.length) return err("images must be photo numbers from op=list.");
    if (!ctx.can("attachments.delete") && !ctx.can("products.edit")) return err("No permission to remove photos.");
    if (args.confirm !== true) return json({ say: T(ctx, `เอารูป ${hits.map((x) => x.ph.n).join(", ")} ออก (เก็บไว้ในประวัติเวอร์ชัน กู้ได้) ยืนยันไหมครับ`, `Remove ${hits.map((x) => x.ph.n).join(", ")} (kept in version history). Confirm?`), previews: hits.map((x) => x.ph.file_path ? img(x.ph.file_path, 300) : null), next: "Call again with confirm=true after a yes." });
    const removed: Att[] = [];
    for (const { ph } of hits) {
      const { error } = await ctx.admin.from("erp_playground_attachments").delete().eq("id", ph.id);
      if (error) continue;
      removed.push(ph);
      await afterAttachmentRemoved(ctx.admin, { id: ph.id, row: { entity_type: ph.entity_type, entity_id: ph.entity_id, file_name: ph.file_name, content_type: ph.content_type, sort_order: ph.sort_order, is_primary: ph.is_primary }, filePath: ph.file_path, actorId: actor.id, actorName: actor.name });
    }
    const covers = hs.filter((h) => removed.some((r) => r.entity_id === h.id && r.file_path === h.cover)).map((h) => ({ table: h.table, entity_id: h.id, before_cover: h.cover }));
    await audit("remove", { removed, covers }, { photos: { old: hits.length, new: 0 } });
    return done(`เอารูปออก ${removed.length} รูปแล้วครับ (กู้ได้ในประวัติเวอร์ชัน)`, `Removed ${removed.length} photo(s) (restorable from version history).`);
  }
  /* ── add ── */
  if (op === "add") {
    const h = holderOf(hs, str(args.target, 60));
    if (!h) return err("target must be 'parent' or one of this product's SKU codes.");
    const from = str(args.from, 20);
    type Src = { key?: string; fetch?: () => Promise<{ bytes: Uint8Array; mime: string; name: string } | null>; name: string; mime: string; preview: string };
    const srcs: Src[] = [];
    if (from === "album") {
      if (!ctx.can("assets.view")) return err("No permission to view content albums.");
      const ref = str(args.album, 120);
      let albumId = UUID.test(ref) ? ref : null;
      if (!albumId) { const { data } = await ctx.admin.from("asset_collections").select("id, name").ilike("name", `%${ref.replace(/[%_,()]/g, "")}%`).limit(2); const l = (data ?? []) as { id: string }[]; albumId = l.length === 1 ? l[0].id : null; }
      const [album] = albumId ? await loadContentAlbums(ctx.admin, { ids: [albumId] }) : [];
      if (!album) return err("Album not found (use list_content_albums / give its id).");
      const files = await loadAlbumFiles(ctx.admin, album.id, album.picked_asset_ids, album.file_order);
      for (const n of (Array.isArray(args.files) ? args.files : []).slice(0, GALLERY_MAX)) {
        const f = files[Number(n) - 1];
        if (!f || f.asset_type !== "image") continue;
        const thumb = f.r2_key && !f.r2_key.startsWith("drive:") ? f.r2_key : null;
        srcs.push({
          name: f.file_name, mime: f.content_type ?? "image/jpeg", preview: thumb ? img(thumb, 300) : f.file_name,
          // ตัวจริงอยู่ Drive (R2 เก็บแค่รูปย่อ) → ดึงตัวจริงมาเก็บ · ดึงไม่ได้ = ใช้รูปย่อ
          fetch: async () => { if (f.drive_file_id) { const d = await driveDownloadFile(f.drive_file_id).catch(() => null); if (d) return { bytes: d.bytes, mime: d.mimeType, name: d.name }; } return null; },
          key: thumb ?? undefined,
        });
      }
    } else if (from === "design_sheet") {
      const raw = str(args.sheet, 40);
      const code = docCodeFromSpeech(raw) ?? raw.toUpperCase();
      const { data: ds } = await ctx.admin.from("design_sheets").select("id, code").ilike("code", code.replace(/[%_]/g, "")).limit(1);
      const sheet = ((ds ?? []) as { id: string; code: string }[])[0];
      if (!sheet) return err(`Design sheet ${code} not found.`);
      const { data: atts } = await ctx.admin.from("erp_playground_attachments").select(ATT_COLS).eq("entity_type", "design_sheet").eq("entity_id", sheet.id).order("is_primary", { ascending: false }).order("sort_order").limit(40);
      const list = ((atts ?? []) as Att[]).filter((a) => String(a.content_type ?? "image/").startsWith("image/") && a.file_path);
      for (const n of (Array.isArray(args.files) ? args.files : []).slice(0, GALLERY_MAX)) { const a = list[Number(n) - 1]; if (a?.file_path) srcs.push({ key: a.file_path, name: a.file_name ?? "design.jpg", mime: a.content_type ?? "image/jpeg", preview: img(a.file_path, 300) }); }
    } else if (from === "url") {
      for (const u of (Array.isArray(args.urls) ? args.urls : []).map((x) => str(x, 600)).filter((x) => /^https:\/\//i.test(x)).slice(0, GALLERY_MAX)) {
        srcs.push({ name: u.split("/").pop()?.split("?")[0] || "photo.jpg", mime: "image/jpeg", preview: u, fetch: () => fetchImage(u) });
      }
    } else return err("from must be album / design_sheet / url.");
    if (!srcs.length) return err("No usable photos (check the file numbers / links — https images only).");
    const room = GALLERY_MAX - h.photos.length;
    if (room <= 0) return err(`${h.code} already has ${GALLERY_MAX} photos — remove some first.`);
    const take = srcs.slice(0, room);
    if (args.confirm !== true) return json({ say: T(ctx, `เพิ่ม ${take.length} รูปเข้า ${h.code}${srcs.length > room ? ` (เต็ม ${GALLERY_MAX} รูป เพิ่มได้แค่ ${room})` : ""}${args.as_cover ? " รูปแรกเป็นปก" : ""} ยืนยันไหมครับ`, `Add ${take.length} photo(s) to ${h.code}. Confirm?`), previews: take.map((x) => x.preview), next: "Call again with confirm=true after a yes." });
    const added: string[] = []; const failed: string[] = []; let firstKey: string | null = null;
    for (const s of take) {
      let key = s.key ?? null; let name = s.name; let mime = s.mime;
      if (s.fetch) {
        const got = await s.fetch().catch(() => null);
        if (got) {
          const ext = /png/.test(got.mime) ? "png" : /webp/.test(got.mime) ? "webp" : "jpg";
          key = `${h.table}/${h.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
          try { await r2PutObject(key, got.bytes, got.mime); name = got.name || name; mime = got.mime; } catch { key = s.key ?? null; }
        } else if (!s.key) { failed.push(s.name); continue; }
      }
      if (!key) { failed.push(s.name); continue; }
      const id = await addAttachment(ctx, h, key, name, mime);
      if (id) { added.push(id); firstKey ??= key; } else failed.push(s.name);
    }
    if (!added.length) return err(`Couldn't add the photos${failed.length ? `: ${failed.join(", ")}` : ""}.`);
    if (args.as_cover && firstKey) await ctx.admin.from(h.table).update({ cover_image_r2_key: firstKey }).eq("id", h.id);
    await audit("add", { target: h.code, from, added, cover_set: args.as_cover && firstKey ? { table: h.table, entity_id: h.id, before_cover: h.cover } : undefined }, { photos: { old: h.photos.length, new: h.photos.length + added.length } });
    return done(`เพิ่ม ${added.length} รูปเข้า ${h.code} แล้วครับ${failed.length ? ` (ไม่สำเร็จ ${failed.length})` : ""}`, `Added ${added.length} photo(s) to ${h.code}${failed.length ? ` (${failed.length} failed)` : ""}.`, { failed: failed.length ? failed : undefined });
  }
  return err("op must be list / reorder / set_cover / copy_to_sku / remove / add.");
}

/** แถวแกลเลอรีใหม่ (RPC เดียวกับหน้า ERP · ใส่ท้าย) → id */
async function addAttachment(ctx: AiConnectCtx, h: Holder, key: string, name: string, mime: string): Promise<string | null> {
  const { data, error } = await ctx.admin.rpc("erp_playground_attachments_add", {
    p_entity_type: h.table, p_entity_id: h.id, p_file_name: name.slice(0, 200), p_file_path: key, p_public_url: `/api/r2-image?key=${encodeURIComponent(key)}`,
    p_content_type: mime || "image/jpeg", p_size_bytes: null, p_uploaded_by: `ai_connect:${ctx.user.name}`.slice(0, 80),
  });
  if (error) return null;
  const id = typeof data === "string" ? data : (data as { id?: string } | null)?.id ?? (Array.isArray(data) ? (data[0] as { id?: string })?.id : null);
  if (id) return String(id);
  const { data: row } = await ctx.admin.from("erp_playground_attachments").select("id").eq("entity_id", h.id).eq("file_path", key).order("created_at", { ascending: false }).limit(1);
  return ((row ?? []) as { id: string }[])[0]?.id ?? null;
}

/** ดึงรูปจากลิงก์ https (รูปเท่านั้น · ≤12MB · 15 วิ) */
async function fetchImage(url: string): Promise<{ bytes: Uint8Array; mime: string; name: string } | null> {
  try {
    const host = new URL(url).hostname;
    if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host) || host.endsWith(".internal")) return null;
    const r = await fetch(url, { signal: AbortSignal.timeout(15000), redirect: "follow" });
    const mime = (r.headers.get("content-type") ?? "").split(";")[0].trim();
    if (!r.ok || !/^image\/(jpeg|png|webp|gif)$/.test(mime)) return null;
    const len = Number(r.headers.get("content-length") ?? 0);
    if (len > MAX_URL_BYTES) return null;
    const buf = new Uint8Array(await r.arrayBuffer());
    if (buf.byteLength > MAX_URL_BYTES || !buf.byteLength) return null;
    return { bytes: buf, mime, name: url.split("/").pop()?.split("?")[0] || "photo.jpg" };
  } catch { return null; }
}

/* ─────────── ย้อน (undo_last) ─────────── */
export async function undoImages(ctx: AiConnectCtx, m: Record<string, unknown>): Promise<{ ok: boolean; note: string }> {
  const op = String(m.op ?? "");
  const restoreCover = async (c: { table?: string; entity_id?: string; before_cover?: string | null } | undefined) => {
    if (c?.table && c.entity_id) await ctx.admin.from(c.table).update({ cover_image_r2_key: c.before_cover ?? null }).eq("id", c.entity_id);
  };
  if (op === "reorder") {
    for (const b of (Array.isArray(m.before) ? m.before : []) as { id: string; sort_order: number | null }[]) await ctx.admin.from("erp_playground_attachments").update({ sort_order: b.sort_order }).eq("id", b.id);
    return { ok: true, note: "previous order restored" };
  }
  if (op === "set_cover") {
    await restoreCover({ table: m.table as string, entity_id: m.entity_id as string, before_cover: (m.before_cover as string | null) ?? null });
    return { ok: true, note: "previous cover restored" };
  }
  if (op === "add") {
    const ids = (Array.isArray(m.added) ? m.added : []).map(String).filter((x) => UUID.test(x));
    if (ids.length) await ctx.admin.from("erp_playground_attachments").delete().in("id", ids);
    await restoreCover(m.cover_set as never);
    return { ok: true, note: `${ids.length} added photo(s) taken out` };
  }
  if (op === "remove") {
    const rows = (Array.isArray(m.removed) ? m.removed : []) as Att[];
    let n = 0;
    for (const r of rows) {
      if (!r.file_path) continue;
      const { error } = await ctx.admin.rpc("erp_playground_attachments_add", {
        p_entity_type: r.entity_type, p_entity_id: r.entity_id, p_file_name: r.file_name ?? "photo.jpg", p_file_path: r.file_path,
        p_public_url: `/api/r2-image?key=${encodeURIComponent(r.file_path)}`, p_content_type: r.content_type ?? "image/jpeg", p_size_bytes: null, p_uploaded_by: "ai_connect undo",
      });
      if (!error) { n++; if (r.sort_order != null) await ctx.admin.from("erp_playground_attachments").update({ sort_order: r.sort_order }).eq("entity_id", r.entity_id).eq("file_path", r.file_path); }
    }
    for (const c of (Array.isArray(m.covers) ? m.covers : []) as { table: string; entity_id: string; before_cover: string | null }[]) await restoreCover(c);
    return { ok: n > 0, note: `${n} photo(s) put back` };
  }
  return { ok: false, note: "unknown photo change" };
}
