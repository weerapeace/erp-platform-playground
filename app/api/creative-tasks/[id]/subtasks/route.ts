/**
 * Creative Task — งานย่อย (subtasks) — รองรับ รายละเอียด + ผู้รับผิดชอบหลายคน (m2m)
 * GET    /api/creative-tasks/[id]/subtasks
 * POST   /api/creative-tasks/[id]/subtasks   body = { title, description?, assignee_ids?: string[], due_date?, required_before_next? }
 * PATCH  /api/creative-tasks/[id]/subtasks   body = { subtask_id, ...fields, assignee_ids? }
 * DELETE /api/creative-tasks/[id]/subtasks?subtask_id=...
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAudit } from "@/lib/audit";
import { friendlyDbError } from "../../../master-v2/[entity]/route";
import { subtaskAssigneesMap, setSubtaskAssignees, recomputeTaskStatusFromSubtasks, materializeContentSubtasks } from "@/lib/creative-tasks-server";
import { renderPrompt } from "@/lib/subtask-prompt";
import { updateCreativeSubtask } from "@/lib/creative-subtask-update-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// resolve ตัวแปร prompt จากงาน + สินค้า + รูปที่แนบ → คืน prompt พร้อมใช้ (ปุ่ม copy)
async function resolvePrompt(admin: ReturnType<typeof supabaseAdmin>, taskId: string, subId: string): Promise<NextResponse> {
  const { data: sub } = await admin.from("erp_creative_subtasks").select("config, description, subtask_type").eq("id", subId).eq("task_id", taskId).maybeSingle();
  const cfg = ((sub?.config ?? {}) as Record<string, unknown>);
  const { data: task } = await admin.from("erp_creative_tasks").select("title, brand_id, product_name, platforms, description").eq("id", taskId).maybeSingle();
  const tk = (task ?? {}) as Record<string, unknown>;
  // prompt: แบรนด์ทับค่าเริ่มต้น — ถ้าแบรนด์ตั้งไว้ใช้ของแบรนด์ ไม่งั้นใช้ของ config (เทมเพลต/registry)
  let promptTemplate = cfg.prompt_template as string | undefined;
  const stype = (sub as { subtask_type?: string | null } | null)?.subtask_type;
  if (tk.brand_id && stype) {
    const { data: bp } = await admin.from("erp_brand_subtask_prompts").select("prompt_template").eq("brand_id", tk.brand_id as string).eq("subtask_type", stype).maybeSingle();
    const bt = ((bp as { prompt_template?: string | null } | null)?.prompt_template ?? "").trim();
    if (bt) promptTemplate = bt;
  }
  let brand_name = "";
  if (tk.brand_id) { const { data: b } = await admin.from("brands").select("name").eq("id", tk.brand_id as string).maybeSingle(); brand_name = ((b as { name?: string } | null)?.name) ?? ""; }
  const { data: sl } = await admin.from("erp_creative_task_skus").select("sku_id").eq("task_id", taskId);
  const skuIds = ((sl ?? []) as { sku_id: string }[]).map((r) => r.sku_id).filter(Boolean);
  const skus = skuIds.length ? (((await admin.from("skus_v2").select("code, name_th, list_price").in("id", skuIds)).data) ?? []) as Record<string, unknown>[] : [];
  const { data: pl } = await admin.from("erp_creative_task_parent_skus").select("parent_sku_id").eq("task_id", taskId);
  const pIds = ((pl ?? []) as { parent_sku_id: string }[]).map((r) => r.parent_sku_id).filter(Boolean);
  const parents = pIds.length ? (((await admin.from("parent_skus_v2").select("code, name_th").in("id", pIds)).data) ?? []) as Record<string, unknown>[] : [];
  const { data: atts } = await admin.from("erp_creative_attachments").select("r2_key").eq("subtask_id", subId).eq("kind", "image");
  const imageUrls = ((atts ?? []) as { r2_key: string }[]).map((a) => `/api/r2-image?key=${encodeURIComponent(a.r2_key)}`).filter(Boolean);
  const price = skus[0]?.list_price != null ? Number(skus[0].list_price).toLocaleString("th-TH") : "";
  const prompt = renderPrompt(promptTemplate, {
    brand_name,
    task_name: (tk.title as string) ?? "",
    parent_sku: parents.map((p) => p.code as string).filter(Boolean).join(", "),
    sku_list: skus.map((s) => s.code as string).filter(Boolean).join(", "),
    product_name: (tk.product_name as string) || (skus[0]?.name_th as string) || (parents[0]?.name_th as string) || "",
    price,
    platforms: Array.isArray(tk.platforms) ? (tk.platforms as string[]).join(", ") : "",
    approved_image_urls: imageUrls.join("\n"),
    notes: (sub?.description as string) || (tk.description as string) || "",
  });
  return NextResponse.json({ prompt, image_urls: imageUrls, error: null });
}

// ค่าว่างไหม (รองรับ text/array/null) — ใช้เช็คฟิลด์บังคับก่อนส่ง
function isEmptyVal(v: unknown): boolean { return v == null || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && v.length === 0); }

// รายละเอียด Platform ของ Parent SKU ที่ผูกกับงาน — ใช้ "ยืนยัน" ตอนส่งงาน + เช็คฟิลด์บังคับก่อนส่ง (dynamic จาก field registry)
async function platformPreview(admin: ReturnType<typeof supabaseAdmin>, taskId: string): Promise<NextResponse> {
  // SKU ที่ผูกกับงาน (ใช้ prefill ปลายทางรูปในป๊อปอัปส่งงาน)
  const { data: sl } = await admin.from("erp_creative_task_skus").select("sku_id").eq("task_id", taskId);
  const linkedSkuIds = ((sl ?? []) as { sku_id: string }[]).map((r) => r.sku_id).filter(Boolean);
  // ฟิลด์บังคับก่อนส่ง (ค่ากลาง) = รายชื่อ "คอลัมน์" Parent SKU · ป้ายดึงจากทะเบียนฟิลด์กลาง (ไม่ hardcode)
  const { data: cfg } = await admin.from("ui_config").select("value").eq("key", "creative_submit_required_fields").maybeSingle();
  const reqCols = Array.isArray((cfg as { value?: unknown } | null)?.value) ? ((cfg as { value: string[] }).value).filter((x) => typeof x === "string") : [];
  const colLabel: Record<string, string> = {};
  // ฟิลด์ relation ที่ต้องแปลง id → ชื่อ (จาก relation_config ในทะเบียนฟิลด์กลาง) — ของกลาง ไม่ hardcode
  const relCfg: Record<string, { table: string; labelField: string }> = {};
  if (reqCols.length) {
    const { data: mod } = await admin.from("erp_modules").select("id").eq("module_key", "parent-skus-v2").maybeSingle();
    if ((mod as { id?: string } | null)?.id) {
      const { data: mf } = await admin.from("erp_module_fields").select("column_name, field_label, ui_field_type, relation_config").eq("module_id", (mod as { id: string }).id);
      for (const f of ((mf ?? []) as { column_name: string | null; field_label: string | null; ui_field_type: string | null; relation_config: Record<string, unknown> | null }[])) {
        if (!f.column_name) continue;
        colLabel[f.column_name] = f.field_label || f.column_name;
        const rc = (f.relation_config ?? {}) as { target_table?: string; target_label_field?: string };
        if (f.ui_field_type === "relation" && rc.target_table) relCfg[f.column_name] = { table: String(rc.target_table).replace(/[^a-z0-9_]/gi, ""), labelField: String(rc.target_label_field || "name").replace(/[^a-z0-9_]/gi, "") };
      }
    }
  }
  const required = reqCols.map((c) => ({ key: c, label: colLabel[c] ?? c }));
  const { data: pl } = await admin.from("erp_creative_task_parent_skus").select("parent_sku_id").eq("task_id", taskId);
  const pIds = ((pl ?? []) as { parent_sku_id: string }[]).map((r) => r.parent_sku_id).filter(Boolean);
  if (!pIds.length) return NextResponse.json({ parents: [], linked_sku_ids: linkedSkuIds, required, galleries: {}, error: null });
  // select * เพื่อรองรับ "ทุกฟิลด์" ที่ admin เลือกบังคับ (parent มีไม่กี่แถว)
  const { data } = await admin.from("parent_skus_v2").select("*").in("id", pIds);
  const asText = (v: unknown): string => v == null ? "" : Array.isArray(v) ? v.map((x) => asText(x)).filter(Boolean).join(", ") : typeof v === "object" ? "" : String(v);
  // แปลง id → ชื่อ สำหรับฟิลด์ relation ที่บังคับ (ดึงชื่อจากตารางปลายทางทีเดียว)
  const relLabel: Record<string, Map<string, string>> = {};
  for (const col of reqCols) {
    const cfg = relCfg[col]; if (!cfg) continue;
    const ids = [...new Set(((data ?? []) as Record<string, unknown>[]).map((p) => p[col]).filter(Boolean).map(String))];
    relLabel[col] = new Map();
    if (!ids.length) continue;
    const { data: rows } = await admin.from(cfg.table).select(`id, ${cfg.labelField}`).in("id", ids);
    for (const r of ((rows ?? []) as unknown as Record<string, unknown>[])) relLabel[col].set(String(r.id), String(r[cfg.labelField] ?? ""));
  }
  const fieldVal = (p: Record<string, unknown>, c: string): string => {
    if (relCfg[c]) { const lbl = relLabel[c]?.get(String(p[c] ?? "")); if (lbl) return lbl; }   // relation → ชื่อ (fallback ค่าดิบถ้าไม่เจอ)
    return asText(p[c]);
  };
  const parents = ((data ?? []) as Record<string, unknown>[]).map((p) => ({
    id: (p.id as string) ?? "",
    code: (p.code as string) ?? "",
    name_th: (p.name_th as string) ?? "",
    name_platform: (p.name_platform as string) ?? "",
    introduction: (p.introduction as string) ?? "",
    description: (p.description as string) ?? "",
    english_description: (p.english_description as string) ?? "",
    has_description: !!((p.description as string) ?? "").trim(),
    // ฟิลด์บังคับที่ยังว่าง (ป้ายจากทะเบียนฟิลด์) — ใช้โชว์ * + บล็อกส่งงาน
    missing: reqCols.filter((c) => isEmptyVal(p[c])).map((c) => colLabel[c] ?? c),
    // ทุกช่องบังคับ + ค่าจริง (relation → ชื่อ) โชว์เต็ม + ปุ่มคัดลอกในป๊อปอัป
    fields: reqCols.map((c) => ({ key: c, label: colLabel[c] ?? c, value: fieldVal(p, c), empty: isEmptyVal(p[c]) })),
  }));
  // แกลเลอรีปัจจุบันของ Parent SKU (โชว์ preview + จับคู่แทนรูปในป๊อปอัปส่งงาน)
  const galleries = await loadGalleries(admin, "parent_sku", pIds);
  const desc_galleries = await loadDescGalleries(admin, pIds);   // รูป Description ของ Parent (เลือกแทน/เพิ่มได้)
  return NextResponse.json({ parents, linked_sku_ids: linkedSkuIds, required, galleries, desc_galleries, error: null });
}

// รูป Description ของ Parent SKU (asset_usages module=parent_sku_description) → "parent:<id>" → [{slot_id=assetId, slot, url}]
async function loadDescGalleries(admin: ReturnType<typeof supabaseAdmin>, parentIds: string[]): Promise<Record<string, { slot_id: string; slot: number; url: string }[]>> {
  const out: Record<string, { slot_id: string; slot: number; url: string }[]> = {};
  if (!parentIds.length) return out;
  const { data: us } = await admin.from("asset_usages").select("asset_id, record_id, sort_order").eq("module", "parent_sku_description").in("record_id", parentIds).order("sort_order", { ascending: true, nullsFirst: false });
  const rows = (us ?? []) as { asset_id: string; record_id: string; sort_order: number | null }[];
  const assetIds = [...new Set(rows.map((r) => r.asset_id))];
  if (!assetIds.length) return out;
  const { data: assets } = await admin.from("assets").select("id, r2_key").in("id", assetIds).eq("status", "active");
  const keyById = new Map(((assets ?? []) as { id: string; r2_key: string }[]).map((a) => [a.id, a.r2_key]));
  const idx: Record<string, number> = {};
  for (const r of rows) {
    const key = keyById.get(r.asset_id); if (!key) continue;
    const tk = `parent:${r.record_id}`; idx[tk] = (idx[tk] ?? -1) + 1;
    (out[tk] ??= []).push({ slot_id: r.asset_id, slot: idx[tk], url: `/api/r2-image?key=${encodeURIComponent(key)}` });
  }
  return out;
}

// แกลเลอรีสินค้าที่ผู้ใช้เห็นจริง (erp_playground_attachments) ต่อ owner — คืน map "parent:<id>" / "sku:<id>" → [{slot_id,slot,r2_key}]
// slot_id = id ของแถว attachment (ใช้อ้างตอน "แทนรูป"), r2_key = file_path
async function loadGalleries(admin: ReturnType<typeof supabaseAdmin>, ownerType: "parent_sku" | "product_sku", ownerIds: string[]): Promise<Record<string, { slot_id: string; slot: number; r2_key: string }[]>> {
  const out: Record<string, { slot_id: string; slot: number; r2_key: string }[]> = {};
  if (!ownerIds.length) return out;
  const prefix = ownerType === "parent_sku" ? "parent" : "sku";
  const entityType = ownerType === "parent_sku" ? "parent_skus_v2" : "skus_v2";
  const { data } = await admin.from("erp_playground_attachments").select("id, entity_id, sort_order, file_path, content_type").eq("entity_type", entityType).in("entity_id", ownerIds).order("sort_order", { ascending: true });
  for (const s of ((data ?? []) as Record<string, unknown>[])) {
    const ct = String(s.content_type ?? ""); if (ct && !ct.startsWith("image/")) continue; // แสดงเฉพาะรูป
    const k = `${prefix}:${s.entity_id}`; (out[k] ??= []).push({ slot_id: String(s.id), slot: Number(s.sort_order ?? 0), r2_key: String(s.file_path ?? "") });
  }
  return out;
}


// อ่าน role ของผู้ใช้ปัจจุบัน (admin/manager/...) — ใช้คุมสิทธิ์ละเอียดของงานย่อย
async function currentRole(request: NextRequest): Promise<string> {
  try { const { data } = await supabaseFromRequest(request).rpc("erp_current_user"); return ((data as { role?: string | null } | null)?.role) ?? "viewer"; }
  catch { return "viewer"; }
}
// เช็คสิทธิ์ผ่าน erp_can (admin → true เสมอ)
async function canPerm(request: NextRequest, perm: string): Promise<boolean> {
  try { const { data } = await supabaseFromRequest(request).rpc("erp_can", { p_permission: perm }); return data === true; }
  catch { return false; }
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const { id } = await params;
  const admin = supabaseAdmin();
  const sp = new URL(request.url).searchParams;
  const promptSubId = sp.get("prompt_subtask_id");
  if (promptSubId) return resolvePrompt(admin, id, promptSubId);
  // ดึงแกลเลอรีของสินค้าแบบเจาะจง (เช่น Parent SKU ที่เพิ่งเลือกเพิ่มในป๊อปอัป) — "parent_sku:<id>" / "product_sku:<id>"
  const galleryOwner = sp.get("gallery");
  if (galleryOwner) {
    const [ot, oid] = galleryOwner.split(":");
    const ownerType = ot === "parent_sku" ? "parent_sku" : "product_sku";
    const g = await loadGalleries(admin, ownerType, oid ? [oid] : []);
    return NextResponse.json({ galleries: g, error: null });
  }
  // รูป Description ของ Parent แบบเจาะจง — "parent:<id>"
  const descOwner = sp.get("descgallery");
  if (descOwner) {
    const oid = descOwner.split(":")[1];
    const dg = await loadDescGalleries(admin, oid ? [oid] : []);
    return NextResponse.json({ desc_galleries: dg, error: null });
  }
  if (sp.get("platform") === "1") return platformPreview(admin, id);
  const { data, error } = await admin.from("erp_creative_subtasks").select("*").eq("task_id", id).order("sort_order", { ascending: true });
  if (error) return NextResponse.json({ data: [], error: friendlyDbError(error.message) }, { status: 500 });
  const rows = (data ?? []) as Record<string, unknown>[];
  const subIds = rows.map((r) => String(r.id));
  const aMap = await subtaskAssigneesMap(admin, subIds);
  // ไฟล์/รูปแนบของแต่ละงานย่อย
  const attBy = new Map<string, Record<string, unknown>[]>();
  if (subIds.length) {
    const { data: atts } = await admin.from("erp_creative_attachments").select("*").in("subtask_id", subIds).order("created_at", { ascending: true });
    for (const a of (atts ?? []) as Record<string, unknown>[]) { const k = String(a.subtask_id); const arr = attBy.get(k) ?? []; arr.push(a); attBy.set(k, arr); }
  }
  // เติมรหัสสินค้าจริงให้ "รูปเข้าสินค้า" บนการ์ด (แม้งานเก่าที่ไม่ได้เก็บ product_labels) — ดึงจาก id จริง
  const codeMap = await resolveProductCodes(admin, rows);
  // พรีวิวคอนเทนต์ (งานย่อยชนิด content) — platforms + แคปชั่นย่อต่อแพลตฟอร์ม (จากคอนเทนต์ที่ผูก)
  const contentIds = [...new Set(rows.filter((r) => r.subtask_type === "content").map((r) => ((r.config ?? {}) as Record<string, unknown>).content_id).filter(Boolean).map(String))];
  const cPrev = new Map<string, Record<string, unknown>>();
  if (contentIds.length) {
    const [{ data: cs }, { data: caps }] = await Promise.all([
      admin.from("erp_creative_content").select("id, title, platforms, post_type, status, scheduled_at").in("id", contentIds),
      admin.from("erp_creative_content_captions").select("content_id, platform, caption").in("content_id", contentIds).order("sort_order", { ascending: true }),
    ]);
    const capBy = new Map<string, { platform: string; caption: string | null }[]>();
    for (const c of (caps ?? []) as { content_id: string; platform: string; caption: string | null }[]) { const arr = capBy.get(c.content_id) ?? []; arr.push({ platform: c.platform, caption: c.caption }); capBy.set(c.content_id, arr); }
    for (const c of (cs ?? []) as Record<string, unknown>[]) cPrev.set(String(c.id), { title: c.title ?? null, platforms: c.platforms ?? [], post_type: c.post_type ?? null, status: c.status ?? null, scheduled_at: c.scheduled_at ?? null, captions: capBy.get(String(c.id)) ?? [] });
  }
  return NextResponse.json({ data: rows.map((r) => {
    const ist = r.image_sync_targets as { product_labels?: Record<string, string> } | null;
    const image_sync_targets = ist ? { ...ist, product_labels: { ...(ist.product_labels ?? {}), ...codeMap } } : ist;
    const cid = r.subtask_type === "content" ? String(((r.config ?? {}) as Record<string, unknown>).content_id ?? "") : "";
    return { ...r, image_sync_targets, assignees: aMap.get(String(r.id)) ?? [], attachments: attBy.get(String(r.id)) ?? [], content_preview: cid ? (cPrev.get(cid) ?? null) : null };
  }), error: null });
}

// รวบรวม parent/sku ids จาก image_sync_targets ทุกงานย่อย → คืน map tk("parent:<id>"/"sku:<id>") → code จริง
async function resolveProductCodes(admin: ReturnType<typeof supabaseAdmin>, rows: Record<string, unknown>[]): Promise<Record<string, string>> {
  const parentIds = new Set<string>(); const skuIds = new Set<string>();
  for (const r of rows) {
    const ist = r.image_sync_targets as { product_images?: Record<string, string[]>; sku_images?: Record<string, string[]>; parent_ids?: string[]; sku_ids?: string[] } | null;
    if (!ist) continue;
    for (const tk of Object.keys(ist.product_images ?? {})) { const [pfx, id] = tk.split(":"); if (!id) continue; (pfx === "parent" ? parentIds : skuIds).add(id); }
    for (const sid of Object.keys(ist.sku_images ?? {})) skuIds.add(sid);
    for (const pid of ist.parent_ids ?? []) parentIds.add(pid);
    for (const sid of ist.sku_ids ?? []) skuIds.add(sid);
  }
  const out: Record<string, string> = {};
  if (parentIds.size) { const { data } = await admin.from("parent_skus_v2").select("id, code").in("id", [...parentIds]); for (const p of (data ?? []) as { id: string; code: string }[]) out[`parent:${p.id}`] = p.code; }
  if (skuIds.size) { const { data } = await admin.from("skus_v2").select("id, code").in("id", [...skuIds]); for (const s of (data ?? []) as { id: string; code: string }[]) out[`sku:${s.id}`] = s.code; }
  return out;
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  const { id } = await params;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const title = String(body.title ?? "").trim();
  if (!title) return NextResponse.json({ error: "กรุณาใส่ชื่องานย่อย" }, { status: 400 });

  const admin = supabaseAdmin();
  const { data: maxRow } = await admin.from("erp_creative_subtasks").select("sort_order").eq("task_id", id).order("sort_order", { ascending: false }).limit(1);
  const sort = ((maxRow?.[0]?.sort_order as number) ?? -1) + 1;
  const ids = Array.isArray(body.assignee_ids) ? (body.assignee_ids as string[]) : [];
  const { data: row, error } = await admin.from("erp_creative_subtasks").insert({
    task_id: id, title, title_en: (body.title_en as string)?.trim() || null, description: (body.description as string)?.trim() || null, assignee_id: ids[0] || (body.assignee_id as string) || null,
    due_date: (body.due_date as string) || null, required_before_next: !!body.required_before_next, sort_order: sort,
    subtask_type: (body.type as string) || null, config: (body.config && typeof body.config === "object") ? body.config : {},   // รองรับสร้างจากเทมเพลต (เก็บชนิด+ค่าตั้ง)
  }).select("*").single();
  if (error) return NextResponse.json({ error: friendlyDbError(error.message) }, { status: 400 });
  if (ids.length) await setSubtaskAssignees(admin, row.id, ids);
  await writeAudit(admin, { action: "subtask:create", entityType: "creative_task", entityId: id, actorId: user?.id ?? null, actorName: user?.email ?? null, metadata: { title } });
  try { await recomputeTaskStatusFromSubtasks(admin, id); } catch { /* best-effort */ }
  // B2: งานย่อยชนิด content → สร้างคอนเทนต์ผูกงานอัตโนมัติ (best-effort)
  if (row.subtask_type === "content") {
    const { data: tk } = await admin.from("erp_creative_tasks").select("brand_id").eq("id", id).maybeSingle();
    await materializeContentSubtasks(admin, id, ((tk as { brand_id?: string | null } | null)?.brand_id) ?? null, [row], user?.id ?? null);
  }
  const aMap = await subtaskAssigneesMap(admin, [row.id]);
  return NextResponse.json({ data: { ...row, assignees: aMap.get(String(row.id)) ?? [] }, error: null });
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  const { id } = await params;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  // ตัวแก้จริง = ของกลาง lib/creative-subtask-update-server (หน้าเล็กในไลน์ใช้ตัวเดียวกัน)
  const r = await updateCreativeSubtask(supabaseAdmin(), id, body, { id: user?.id ?? null, email: user?.email ?? null, role: await currentRole(request) }, (perm) => canPerm(request, perm));
  return NextResponse.json(r.body, { status: r.status });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  const { id } = await params;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const subtaskId = new URL(request.url).searchParams.get("subtask_id") ?? "";
  if (!subtaskId) return NextResponse.json({ error: "subtask_id required" }, { status: 400 });
  const admin = supabaseAdmin();
  // เก็บชื่อ/สถานะก่อนลบ — ไว้ใน audit log ให้ตามรอยได้ว่าลบอะไรไป
  const { data: cur } = await admin.from("erp_creative_subtasks").select("title, status, subtask_type").eq("id", subtaskId).eq("task_id", id).maybeSingle();
  const { error } = await admin.from("erp_creative_subtasks").delete().eq("id", subtaskId).eq("task_id", id);
  if (error) return NextResponse.json({ error: friendlyDbError(error.message) }, { status: 400 });
  await writeAudit(admin, {
    action: "subtask:delete", entityType: "creative_task", entityId: id, actorId: user?.id ?? null, actorName: user?.email ?? null,
    metadata: { subtask_id: subtaskId, subtask_title: (cur as { title?: string } | null)?.title ?? null, status: (cur as { status?: string } | null)?.status ?? null, subtask_type: (cur as { subtask_type?: string } | null)?.subtask_type ?? null },
  });
  try { await recomputeTaskStatusFromSubtasks(admin, id); } catch { /* best-effort */ }
  return NextResponse.json({ success: true, error: null });
}
