/**
 * 🎨 Creative Studio — อ่านข้อมูลฝั่งเซิร์ฟเวอร์ (ใช้กับ /api/studio เท่านั้น)
 *   loadStudioProjects = รายการโปรเจกต์ + ชื่อแบรนด์ / สินค้า / ใบงาน / คนสร้าง (แปลง id → ชื่อในที่เดียว)
 *   loadStudioSizes    = ชุดขนาดแพลตฟอร์มจาก ui_config (ว่าง = ค่าเริ่มต้น)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { STUDIO_SIZES_KEY, STUDIO_TABLE, cleanSizes, isStudioStatus, sizesFromConfig, type StudioListRow, type StudioSize } from "@/lib/creative-studio";
import { STUDIO_READS_TABLE, STUDIO_REFS_TABLE, normalizeResult, type StudioRead, type StudioRef } from "@/lib/creative-studio-refs";
import { STUDIO_DRAFTS_TABLE, cleanDocs, isDraftStatus, type StudioDraft } from "@/lib/creative-studio-drafts";
import { STUDIO_PS_TABLE, cleanFontList, isPsJobStatus, type PsJob } from "@/lib/creative-studio-ps";
import { BRAND_FONTS_TABLE, STUDIO_TYPE_TABLE, type TypeItem } from "@/lib/creative-studio-type";
import { STUDIO_READ_DEFAULT_MODEL, STUDIO_READ_KEY } from "@/lib/creative-studio-refs";
import { EFFECT_CASES_TABLE, EFFECT_READS_TABLE, isVerdict, type EffectCaseRow, type EffectRead } from "@/lib/creative-studio-effects";
import { callTokensFor, loadServiceSettings } from "@/lib/paid-services-server";
import { perCallThb } from "@/lib/paid-services";
import { AI_MODEL_CHOICES } from "@/lib/ai-caption-models";

type Row = {
  id: string; name: string; brand_id: string | null; sizes: unknown; parent_sku_ids: string[] | null;
  creative_task_id: string | null; status: string; cover_r2_key: string | null; note: string | null;
  created_by: string | null; updated_at: string; deleted_at: string | null;
};

const COLS = "id, name, brand_id, sizes, parent_sku_ids, creative_task_id, status, cover_r2_key, note, created_by, updated_at, deleted_at";

export async function loadStudioSizes(admin: SupabaseClient): Promise<StudioSize[]> {
  const { data } = await admin.from("ui_config").select("value").eq("key", STUDIO_SIZES_KEY).maybeSingle();
  return sizesFromConfig((data as { value?: unknown } | null)?.value);
}

export async function loadStudioProjects(admin: SupabaseClient, opts: { trash?: boolean; ids?: string[]; taskId?: string } = {}): Promise<StudioListRow[]> {
  let q = admin.from(STUDIO_TABLE).select(COLS).eq("is_active", !opts.trash);
  if (opts.ids) q = q.in("id", opts.ids);
  if (opts.taskId) q = q.eq("creative_task_id", opts.taskId);
  const { data, error } = await q.order("updated_at", { ascending: false }).limit(500);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Row[];
  if (!rows.length) return [];

  const uniq = (xs: (string | null | undefined)[]) => [...new Set(xs.filter((x): x is string => !!x))];
  const brandIds = uniq(rows.map((r) => r.brand_id));
  const skuIds = uniq(rows.flatMap((r) => r.parent_sku_ids ?? []));
  const taskIds = uniq(rows.map((r) => r.creative_task_id));
  const userIds = uniq(rows.map((r) => r.created_by));

  const [brands, skus, tasks, users] = await Promise.all([
    brandIds.length ? admin.from("brands").select("id, name").in("id", brandIds) : Promise.resolve({ data: [] }),
    skuIds.length ? admin.from("parent_skus_v2").select("id, code, name_th, cover_image_r2_key").in("id", skuIds) : Promise.resolve({ data: [] }),
    taskIds.length ? admin.from("erp_creative_tasks").select("id, task_no, title, cover_image_r2_key").in("id", taskIds) : Promise.resolve({ data: [] }),
    userIds.length ? admin.from("user_profiles").select("id, display_name, username").in("id", userIds) : Promise.resolve({ data: [] }),
  ]);
  const bMap = new Map(((brands.data ?? []) as { id: string; name: string }[]).map((b) => [b.id, b.name]));
  const sMap = new Map(((skus.data ?? []) as { id: string; code: string | null; name_th: string | null; cover_image_r2_key: string | null }[])
    .map((s) => [s.id, { id: s.id, code: s.code ?? "", name: s.name_th ?? s.code ?? "", image_key: s.cover_image_r2_key }]));
  const tMap = new Map(((tasks.data ?? []) as { id: string; task_no: string | null; title: string | null; cover_image_r2_key: string | null }[])
    .map((t) => [t.id, t]));
  const uMap = new Map(((users.data ?? []) as { id: string; display_name: string | null; username: string | null }[])
    .map((u) => [u.id, u.display_name || u.username || null]));

  return rows.map((r) => {
    const products = (r.parent_sku_ids ?? []).map((id) => sMap.get(id)).filter((x): x is NonNullable<typeof x> => !!x);
    const task = r.creative_task_id ? tMap.get(r.creative_task_id) : undefined;
    const sz = cleanSizes(r.sizes, { allowEmpty: true });
    return {
      id: r.id, name: r.name, brand_id: r.brand_id, brand_name: r.brand_id ? bMap.get(r.brand_id) ?? null : null,
      status: isStudioStatus(r.status) ? r.status : "draft",
      sizes: sz.ok ? sz.sizes : [],
      products,
      creative_task: task ? { id: task.id, task_no: task.task_no, title: task.title ?? "" } : null,
      // รูปปก: ตั้งเอง → รูปสินค้าตัวแรก → รูปปกใบงาน
      cover_key: r.cover_r2_key || products.find((p) => p.image_key)?.image_key || task?.cover_image_r2_key || null,
      created_by: r.created_by, created_by_name: r.created_by ? uMap.get(r.created_by) ?? null : null,
      note: r.note, updated_at: r.updated_at, deleted_at: r.deleted_at,
    };
  });
}

// ── รอบ 2: รูปตัวอย่างของโปรเจกต์ (studio_references + คลังกลาง assets) ──

const REF_COLS = "id, project_id, asset_id, source_url, sort_order, ai_result, ai_model, ai_read_at, ai_edited_at, created_by, deleted_at, created_at";

/** รูปตัวอย่างของโปรเจกต์ (เรียงตาม sort_order) · trash = เฉพาะที่ลบเข้าถังขยะ · ids = เฉพาะแถวเหล่านี้ */
export async function loadStudioRefs(admin: SupabaseClient, projectId: string, opts: { trash?: boolean; ids?: string[] } = {}): Promise<StudioRef[]> {
  let q = admin.from(STUDIO_REFS_TABLE).select(REF_COLS).eq("project_id", projectId);
  if (opts.ids) q = q.in("id", opts.ids);
  else q = q.eq("is_active", !opts.trash);
  const { data } = await q.order("sort_order", { ascending: true }).order("created_at", { ascending: true }).limit(200);
  const rows = (data ?? []) as Record<string, unknown>[];
  const assetIds = [...new Set(rows.map((r) => r.asset_id as string))];
  const assets = new Map<string, { r2_key: string; title: string | null; width: number | null; height: number | null }>();
  if (assetIds.length) {
    const { data: a } = await admin.from("assets").select("id, r2_key, title, width, height").in("id", assetIds);
    for (const x of (a ?? []) as { id: string; r2_key: string; title: string | null; width: number | null; height: number | null }[]) assets.set(x.id, x);
  }
  return rows.map((r) => {
    const a = assets.get(r.asset_id as string);
    return {
      id: r.id as string, project_id: r.project_id as string, asset_id: r.asset_id as string,
      r2_key: a?.r2_key ?? null, title: a?.title ?? null, width: a?.width ?? null, height: a?.height ?? null,
      source_url: (r.source_url as string | null) ?? null, sort_order: Number(r.sort_order) || 0,
      ai_result: r.ai_result ? normalizeResult(r.ai_result) : null, ai_model: (r.ai_model as string | null) ?? null,
      ai_read_at: (r.ai_read_at as string | null) ?? null, ai_edited_at: (r.ai_edited_at as string | null) ?? null,
      created_by: (r.created_by as string | null) ?? null, deleted_at: (r.deleted_at as string | null) ?? null, created_at: r.created_at as string,
    };
  });
}

// ── รอบ 3: แบบร่าง / แม่แบบ (studio_drafts) ──

const DRAFT_COLS = "id, kind, project_id, brand_id, name, version_no, parent_id, from_ref_id, sizes, docs, status, created_by, updated_by, created_at, updated_at, deleted_at";

/** แบบร่างของโปรเจกต์ (projectId) หรือแม่แบบ (templates) · trash = ถังขยะ · ids = เฉพาะแถวเหล่านี้ (ไม่สนถังขยะ) */
export async function loadStudioDrafts(admin: SupabaseClient, opts: { projectId?: string; templates?: boolean; brandId?: string | null; trash?: boolean; ids?: string[] }): Promise<StudioDraft[]> {
  let q = admin.from(STUDIO_DRAFTS_TABLE).select(DRAFT_COLS);
  if (opts.ids) q = q.in("id", opts.ids);
  else {
    q = q.eq("is_active", !opts.trash);
    if (opts.templates) { q = q.eq("kind", "template"); if (opts.brandId) q = q.eq("brand_id", opts.brandId); }
    else if (opts.projectId) q = q.eq("project_id", opts.projectId).eq("kind", "draft");
    else return [];
  }
  const { data, error } = await q.order(opts.templates ? "updated_at" : "version_no", { ascending: !opts.templates }).limit(300);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Record<string, unknown>[];
  const userIds = [...new Set(rows.flatMap((r) => [r.created_by, r.updated_by]).filter((x): x is string => typeof x === "string"))];
  const users = new Map<string, string | null>();
  if (userIds.length) {
    const { data: u } = await admin.from("user_profiles").select("id, display_name, username").in("id", userIds);
    for (const x of (u ?? []) as { id: string; display_name: string | null; username: string | null }[]) users.set(x.id, x.display_name || x.username || null);
  }
  return rows.map((r) => {
    const sz = cleanSizes(r.sizes, { allowEmpty: true });
    const sizes = sz.ok ? sz.sizes : [];
    return {
      id: r.id as string, kind: r.kind === "template" ? "template" : "draft",
      project_id: (r.project_id as string | null) ?? null, brand_id: (r.brand_id as string | null) ?? null,
      name: String(r.name ?? ""), version_no: Number(r.version_no) || 1,
      parent_id: (r.parent_id as string | null) ?? null, from_ref_id: (r.from_ref_id as string | null) ?? null,
      sizes, docs: cleanDocs(r.docs, sizes), status: isDraftStatus(r.status) ? r.status : "draft",
      created_by: (r.created_by as string | null) ?? null,
      created_by_name: r.created_by ? users.get(r.created_by as string) ?? null : null,
      updated_by_name: r.updated_by ? users.get(r.updated_by as string) ?? null : null,
      updated_at: r.updated_at as string, created_at: r.created_at as string, deleted_at: (r.deleted_at as string | null) ?? null,
    };
  });
}

// ─── รอบ 4: คิวส่ง Photoshop ───
const PS_COLS = "id, draft_id, project_id, version_no, size_key, size, status, requested_by, claimed_by, claimed_at, machine, psd_file_id, psd_link, psd_bytes, png_asset_id, png_url, png_at, fonts_missing, error, created_at, updated_at, deleted_at";

/** คิว/ประวัติ PSD · draftId = ของเวอร์ชันนี้ · queue = งานที่ยังไม่จบ (แผง) · mine = เฉพาะที่คนนี้ส่ง */
export async function loadPsJobs(admin: SupabaseClient, opts: { draftId?: string; ids?: string[]; queue?: boolean; mine?: string | null; trash?: boolean }): Promise<PsJob[]> {
  let q = admin.from(STUDIO_PS_TABLE).select(PS_COLS);
  if (opts.ids) q = q.in("id", opts.ids);
  else {
    q = q.eq("is_active", !opts.trash);
    if (opts.draftId) q = q.eq("draft_id", opts.draftId);
    else if (opts.queue) q = q.in("status", ["queued", "building"]);
    else return [];
    if (opts.mine) q = q.eq("requested_by", opts.mine);
  }
  const { data, error } = await q.order("created_at", { ascending: false }).limit(200);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Record<string, unknown>[];
  const userIds = [...new Set(rows.flatMap((r) => [r.requested_by, r.claimed_by]).filter((x): x is string => typeof x === "string"))];
  const users = new Map<string, string | null>();
  if (userIds.length) {
    const { data: u } = await admin.from("user_profiles").select("id, display_name, username").in("id", userIds);
    for (const x of (u ?? []) as { id: string; display_name: string | null; username: string | null }[]) users.set(x.id, x.display_name || x.username || null);
  }
  const draftIds = [...new Set(rows.map((r) => r.draft_id as string))];
  const projIds = [...new Set(rows.map((r) => r.project_id).filter((x): x is string => typeof x === "string"))];
  const drafts = new Map<string, string>(), projs = new Map<string, string>();
  if (draftIds.length) {
    const { data: d } = await admin.from(STUDIO_DRAFTS_TABLE).select("id, name").in("id", draftIds);
    for (const x of (d ?? []) as { id: string; name: string }[]) drafts.set(x.id, x.name);
  }
  if (projIds.length) {
    const { data: p } = await admin.from(STUDIO_TABLE).select("id, name").in("id", projIds);
    for (const x of (p ?? []) as { id: string; name: string }[]) projs.set(x.id, x.name);
  }
  const nameOf = (id: unknown) => (typeof id === "string" ? users.get(id) ?? null : null);
  return rows.map((r) => {
    const sz = cleanSizes([r.size], { allowEmpty: true });
    return {
      id: r.id as string, draft_id: r.draft_id as string, project_id: (r.project_id as string | null) ?? null, version_no: Number(r.version_no) || 1,
      size_key: String(r.size_key ?? ""), size: sz.ok && sz.sizes[0] ? sz.sizes[0] : { key: String(r.size_key ?? ""), label: String(r.size_key ?? ""), w: 0, h: 0 },
      status: isPsJobStatus(r.status) ? r.status : "queued",
      requested_by: (r.requested_by as string | null) ?? null, requested_by_name: nameOf(r.requested_by),
      claimed_by: (r.claimed_by as string | null) ?? null, claimed_by_name: nameOf(r.claimed_by),
      claimed_at: (r.claimed_at as string | null) ?? null, machine: (r.machine as string | null) ?? null,
      psd_file_id: (r.psd_file_id as string | null) ?? null, psd_link: (r.psd_link as string | null) ?? null, psd_bytes: r.psd_bytes == null ? null : Number(r.psd_bytes),
      png_asset_id: (r.png_asset_id as string | null) ?? null, png_url: (r.png_url as string | null) ?? null, png_at: (r.png_at as string | null) ?? null,
      fonts_missing: cleanFontList(r.fonts_missing), error: (r.error as string | null) ?? null,
      project_name: r.project_id ? projs.get(r.project_id as string) ?? null : null, draft_name: drafts.get(r.draft_id as string) ?? null,
      created_at: r.created_at as string, updated_at: r.updated_at as string, deleted_at: (r.deleted_at as string | null) ?? null,
    };
  });
}

// ── รอบ 5: ตัวหนังสือศิลป์ของโปรเจกต์ (studio_type_items) ──

const TYPE_COLS = "id, project_id, kind, words, style_key, category, prompt, source, r2_key, width, height, model, cost_thb, asset_id, starred_at, requested_by, deleted_at, created_at, updated_at";

/** ตัวหนังสือศิลป์ของโปรเจกต์ (ใหม่สุดก่อน) · trash = เฉพาะในถังขยะ · ids = เฉพาะแถวเหล่านี้ (รวมที่ลบแล้ว) */
export async function loadTypeItems(admin: SupabaseClient, opts: { projectId?: string; trash?: boolean; ids?: string[]; kind?: "type" | "element" }): Promise<TypeItem[]> {
  let q = admin.from(STUDIO_TYPE_TABLE).select(TYPE_COLS);
  if (opts.ids) q = q.in("id", opts.ids);
  else if (opts.projectId) { q = q.eq("project_id", opts.projectId).eq("is_active", !opts.trash); if (opts.kind) q = q.eq("kind", opts.kind); }
  else return [];
  const { data, error } = await q.order("created_at", { ascending: false }).limit(300);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Record<string, unknown>[];
  const userIds = [...new Set(rows.map((r) => r.requested_by).filter((x): x is string => typeof x === "string"))];
  const users = new Map<string, string | null>();
  if (userIds.length) {
    const { data: u } = await admin.from("user_profiles").select("id, display_name, username").in("id", userIds);
    for (const x of (u ?? []) as { id: string; display_name: string | null; username: string | null }[]) users.set(x.id, x.display_name || x.username || null);
  }
  return rows.map((r) => ({
    id: String(r.id), project_id: String(r.project_id), kind: r.kind === "element" ? "element" : "type", words: String(r.words ?? ""), style_key: (r.style_key as string | null) ?? null,
    prompt: (r.prompt as string | null) ?? null, source: r.source === "manual" ? "manual" : r.source === "freepik" ? "freepik" : "ai", r2_key: String(r.r2_key),
    width: r.width == null ? null : Number(r.width), height: r.height == null ? null : Number(r.height),
    model: (r.model as string | null) ?? null, cost_thb: Number(r.cost_thb) || 0, asset_id: (r.asset_id as string | null) ?? null,
    starred_at: (r.starred_at as string | null) ?? null, requested_by: (r.requested_by as string | null) ?? null,
    requested_by_name: typeof r.requested_by === "string" ? users.get(r.requested_by) ?? null : null,
    deleted_at: (r.deleted_at as string | null) ?? null, created_at: String(r.created_at), updated_at: String(r.updated_at),
  }));
}

/** จำนวนรูปที่ AI สร้างแบบเสียเงินแล้วในโปรเจกต์ (นับที่ลบไปแล้วด้วย — จ่ายเงินไปแล้ว) */
export async function typeAiUsed(admin: SupabaseClient, projectId: string): Promise<number> {
  const { count } = await admin.from(STUDIO_TYPE_TABLE).select("id", { count: "exact", head: true }).eq("project_id", projectId).eq("source", "ai");
  return count ?? 0;
}

// ── รอบ 9: ผล AI อ่านรูปทุกครั้ง (studio_ref_reads) + รายชื่อฟอนต์ที่ AI เลือกได้ ──
/** ฟอนต์ในคลังเรา = ฟอนต์ระบบ (THEME_FONTS) + ฟอนต์แบรนด์ที่อัปโหลด (ยังไม่ลบ) · fontIds = ชื่อ → "upload:<id>" ไว้ใส่แบบร่าง */
export async function libraryFonts(admin: SupabaseClient): Promise<{ names: string[]; uploads: Record<string, string> }> {
  const { THEME_FONTS } = await import("@/lib/erp-theme-fonts");
  const { data } = await admin.from(BRAND_FONTS_TABLE).select("id, name").is("deleted_at", null).limit(500);
  const uploads: Record<string, string> = {};
  for (const f of (data ?? []) as { id: string; name: string }[]) if (f.name) uploads[f.name] = `upload:${f.id}`;
  const names = [...new Set([...THEME_FONTS.map((f) => f.google ?? f.label), ...Object.keys(uploads)])];
  return { names, uploads };
}
const READ_COLS = "id, ref_id, model, result, cost_thb, chosen, created_at";
export async function loadReads(admin: SupabaseClient, refId: string): Promise<StudioRead[]> {
  const { data } = await admin.from(STUDIO_READS_TABLE).select(READ_COLS).eq("ref_id", refId).order("created_at", { ascending: false }).limit(30);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: String(r.id), ref_id: String(r.ref_id), model: (r.model as string | null) ?? null, result: normalizeResult(r.result),
    cost_thb: r.cost_thb == null ? null : Number(r.cost_thb), chosen: !!r.chosen, created_at: String(r.created_at),
  }));
}
/** เก็บผลอ่าน 1 ครั้ง · chosen = ให้เป็นผลที่ใช้อยู่ (ปลดแถวเดิมก่อน) */
export async function recordRead(admin: SupabaseClient, row: { ref_id: string; model: string | null; result: unknown; cost_thb: number; chosen: boolean; created_by: string | null }): Promise<string | null> {
  if (row.chosen) await admin.from(STUDIO_READS_TABLE).update({ chosen: false }).eq("ref_id", row.ref_id).eq("chosen", true);
  const { data, error } = await admin.from(STUDIO_READS_TABLE).insert(row).select("id").maybeSingle();
  if (error) { console.error("[studio/recordRead]", error.message); return null; }
  return (data as { id: string } | null)?.id ?? null;
}
/** ตั้งแถวที่มีอยู่แล้วให้เป็นผลที่ใช้ */
export async function chooseRead(admin: SupabaseClient, refId: string, readId: string): Promise<void> {
  await admin.from(STUDIO_READS_TABLE).update({ chosen: false }).eq("ref_id", refId).eq("chosen", true);
  await admin.from(STUDIO_READS_TABLE).update({ chosen: true }).eq("id", readId).eq("ref_id", refId);
}

// ── รอบ 10: คลังข้อความแบนเนอร์ ──
export async function loadCopyLib(admin: SupabaseClient, opts: { brandId?: string | null; projectId?: string | null; ids?: string[]; trash?: boolean }): Promise<import("@/lib/creative-studio-copy").CopyLibItem[]> {
  const { COPY_SETS_TABLE, cleanLang, cleanTone, cleanLibValues } = await import("@/lib/creative-studio-copy");
  let q = admin.from(COPY_SETS_TABLE).select("id, brand_id, project_id, lang, tone, values, starred, note, created_by, created_at");
  q = opts.trash ? q.not("deleted_at", "is", null) : q.is("deleted_at", null);
  if (opts.ids) q = q.in("id", opts.ids);
  else if (opts.brandId) q = q.eq("brand_id", opts.brandId);
  else if (opts.projectId) q = q.eq("project_id", opts.projectId);
  else q = q.is("brand_id", null);
  const { data } = await q.order("starred", { ascending: false }).order("created_at", { ascending: false }).limit(200);
  const rows = (data ?? []) as Record<string, unknown>[];
  const uids = [...new Set(rows.map((r) => r.created_by).filter((x): x is string => typeof x === "string"))];
  const users = new Map<string, string | null>();
  if (uids.length) {
    const { data: u } = await admin.from("user_profiles").select("id, display_name, username").in("id", uids);
    for (const x of (u ?? []) as { id: string; display_name: string | null; username: string | null }[]) users.set(x.id, x.display_name || x.username || null);
  }
  return rows.map((r) => ({
    id: String(r.id), brand_id: (r.brand_id as string | null) ?? null, project_id: (r.project_id as string | null) ?? null,
    lang: cleanLang(r.lang), tone: cleanTone(r.tone), values: cleanLibValues(r.values) ?? {}, starred: r.starred === true, note: String(r.note ?? ""),
    created_by_name: typeof r.created_by === "string" ? users.get(r.created_by) ?? null : null, created_at: String(r.created_at),
  }));
}

// ─── รอบ 11: ชุดทดสอบเอฟเฟกต์ 50 แบบ + ตัวช่วยราคา/รุ่นของ "AI อ่านรูป" (ใช้ร่วมกับ /references/<id>/read) ───
/** รุ่นที่ตั้งไว้ในศูนย์ AI สำหรับ "AI อ่านรูป" */
export async function studioReadModel(): Promise<string> {
  return (await loadServiceSettings()).get(STUDIO_READ_KEY)?.model || STUDIO_READ_DEFAULT_MODEL;
}
/** ราคาต่อครั้ง — มีประวัติ = เฉลี่ยจริง · ยังไม่เคยใช้ = ประมาณ (รูป 1 รูป high ~3,000 token + คำสั่ง ~600 · ตอบ ~900) */
export async function studioReadPerCallThb(model: string): Promise<number> {
  const t = await callTokensFor(STUDIO_READ_KEY);
  if (t.source === "history") return perCallThb(model, t);   // ของกลาง: ใช้จริงแล้วไม่บวกเวลาคิดซ้ำ
  const m = AI_MODEL_CHOICES.find((x) => x.id === model) ?? AI_MODEL_CHOICES[0];
  return Math.round(((3600 * m.inPerM + 900 * m.outPerM) / 1e6) * 100) / 100;
}
/** รูปประจำข้อ 1–50 (+ r2_key) และผลอ่าน (ไม่รวมที่ลบ เว้น trash) */
export async function loadEffects(admin: SupabaseClient, opts: { trash?: boolean; readIds?: string[] } = {}): Promise<{ cases: EffectCaseRow[]; reads: EffectRead[] }> {
  let rq = admin.from(EFFECT_READS_TABLE).select("id, case_no, asset_id, model, result, cost_thb, auto_pass, hits, verdict, verdict_at, created_at, deleted_at")
    .order("created_at", { ascending: false }).limit(2000);
  rq = opts.readIds ? rq.in("id", opts.readIds) : opts.trash ? rq.not("deleted_at", "is", null) : rq.is("deleted_at", null);
  const [{ data: c }, { data: r }] = await Promise.all([
    opts.readIds ? Promise.resolve({ data: [] }) : admin.from(EFFECT_CASES_TABLE).select("case_no, asset_id, note, updated_at"),
    rq,
  ]);
  const caseRows = (c ?? []) as { case_no: number; asset_id: string | null; note: string | null; updated_at: string }[];
  const ids = caseRows.map((x) => x.asset_id).filter((x): x is string => !!x);
  const { data: a } = ids.length ? await admin.from("assets").select("id, r2_key").in("id", ids) : { data: [] };
  const keyOf = new Map(((a ?? []) as { id: string; r2_key: string }[]).map((x) => [x.id, x.r2_key]));
  return {
    cases: caseRows.map((x) => ({ n: x.case_no, asset_id: x.asset_id, r2_key: x.asset_id ? keyOf.get(x.asset_id) ?? null : null, note: x.note, updated_at: x.updated_at })),
    reads: ((r ?? []) as Record<string, unknown>[]).map((x) => ({
      id: String(x.id), n: Number(x.case_no), asset_id: String(x.asset_id), model: (x.model as string | null) ?? null, result: normalizeResult(x.result),
      cost_thb: x.cost_thb == null ? null : Number(x.cost_thb), auto_pass: !!x.auto_pass, hits: (x.hits as string[] | null) ?? [],
      verdict: isVerdict(x.verdict) ? x.verdict : null, verdict_at: (x.verdict_at as string | null) ?? null, created_at: String(x.created_at), deleted_at: (x.deleted_at as string | null) ?? null,
    })),
  };
}

// ─── รอบ 12: คลังชุดสี (studio_palettes) ───
/** saved ของแบรนด์ (brandId null = ไม่มีแบรนด์) + preset ทั้งหมด · trash = เฉพาะที่ลบแล้ว */
export async function loadPalettes(admin: SupabaseClient, opts: { brandId?: string | null; ids?: string[]; trash?: boolean } = {}): Promise<import("@/lib/creative-studio-palette").PaletteRow[]> {
  const { PALETTES_TABLE, PALETTE_SELECT, cleanPaletteColors } = await import("@/lib/creative-studio-palette");
  let q = admin.from(PALETTES_TABLE).select(PALETTE_SELECT);
  q = opts.trash ? q.not("deleted_at", "is", null) : q.is("deleted_at", null);
  if (opts.ids) q = q.in("id", opts.ids);
  else if (opts.brandId) q = q.or(`kind.eq.preset,brand_id.eq.${opts.brandId}`);
  const { data } = await q.order("kind").order("sort_order").order("updated_at", { ascending: false }).limit(300);
  const rows = (data ?? []) as Record<string, unknown>[];
  const uids = [...new Set(rows.map((r) => r.created_by).filter((x): x is string => typeof x === "string"))];
  const users = new Map<string, string | null>();
  if (uids.length) {
    const { data: u } = await admin.from("user_profiles").select("id, display_name, username").in("id", uids);
    for (const x of (u ?? []) as { id: string; display_name: string | null; username: string | null }[]) users.set(x.id, x.display_name || x.username || null);
  }
  return rows.map((r) => ({
    id: String(r.id), kind: r.kind === "preset" ? "preset" : "saved", brand_id: (r.brand_id as string | null) ?? null, name: String(r.name ?? ""),
    colors: cleanPaletteColors(r.colors) ?? [], sort_order: Number(r.sort_order) || 0, source: String(r.source ?? ""),
    created_by: (r.created_by as string | null) ?? null, created_by_name: typeof r.created_by === "string" ? users.get(r.created_by) ?? null : null,
    created_at: String(r.created_at), updated_at: String(r.updated_at), deleted_at: (r.deleted_at as string | null) ?? null,
  }));
}

// ─── รอบ 13: Freepik เข้า Photoshop (studio_freepik_sends · ไม่เก็บไฟล์) ───
export async function loadFreepikSends(admin: SupabaseClient, opts: { projectId?: string; ids?: string[]; queueFor?: string | null; allQueue?: boolean; trash?: boolean } = {}): Promise<import("@/lib/creative-studio-freepik").FreepikSend[]> {
  const { FREEPIK_SENDS_TABLE } = await import("@/lib/creative-studio-freepik");
  let q = admin.from(FREEPIK_SENDS_TABLE).select("*");
  q = opts.trash ? q.not("deleted_at", "is", null) : q.is("deleted_at", null);
  if (opts.ids) q = q.in("id", opts.ids);
  else if (opts.projectId) q = q.eq("project_id", opts.projectId);
  if (opts.queueFor !== undefined || opts.allQueue) {
    q = q.in("status", ["queued", "placing"]);
    if (!opts.allQueue && opts.queueFor) q = q.eq("requested_by", opts.queueFor);
  }
  const { data } = await q.order("created_at", { ascending: false }).limit(100);
  const rows = (data ?? []) as Record<string, unknown>[];
  const uids = [...new Set(rows.flatMap((r) => [r.requested_by, r.claimed_by]).filter((x): x is string => typeof x === "string"))];
  const pids = [...new Set(rows.map((r) => r.project_id).filter((x): x is string => typeof x === "string"))];
  const users = new Map<string, string | null>(), projects = new Map<string, string>();
  await Promise.all([
    uids.length ? admin.from("user_profiles").select("id, display_name, username").in("id", uids).then(({ data: u }) => { for (const x of (u ?? []) as { id: string; display_name: string | null; username: string | null }[]) users.set(x.id, x.display_name || x.username || null); }) : null,
    pids.length ? admin.from(STUDIO_TABLE).select("id, name").in("id", pids).then(({ data: p }) => { for (const x of (p ?? []) as { id: string; name: string }[]) projects.set(x.id, x.name); }) : null,
  ]);
  const s = (v: unknown) => (typeof v === "string" ? v : null);
  return rows.map((r) => ({
    id: String(r.id), project_id: s(r.project_id), project_name: s(r.project_id) ? projects.get(r.project_id as string) ?? null : null,
    freepik_id: String(r.freepik_id), kind: r.kind === "png" ? "png" : "icon", title: String(r.title ?? ""), thumb_url: s(r.thumb_url), page_url: s(r.page_url),
    author: s(r.author), license: r.license === "free" || r.license === "premium" ? r.license : "unknown",
    status: (["queued", "placing", "done", "failed", "cancelled"].includes(String(r.status)) ? r.status : "queued") as import("@/lib/creative-studio-freepik").SendStatus,
    requested_by: s(r.requested_by), requested_by_name: s(r.requested_by) ? users.get(r.requested_by as string) ?? null : null,
    claimed_by_name: s(r.claimed_by) ? users.get(r.claimed_by as string) ?? null : null, claimed_at: s(r.claimed_at),
    machine: s(r.machine), error: s(r.error), created_at: String(r.created_at), updated_at: String(r.updated_at), deleted_at: s(r.deleted_at),
  }));
}
