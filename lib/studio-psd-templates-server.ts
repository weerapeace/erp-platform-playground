/** 🖼 คลังเทมเพลต Photoshop — อ่านข้อมูลฝั่งเซิร์ฟเวอร์ (แปลง id → ชื่อในที่เดียว) · ใช้กับ /api/studio/psd-* เท่านั้น */
import { jobLookFrom } from "@/lib/studio-tpl-look";
import type { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { STUDIO_TABLE } from "@/lib/creative-studio";
import { cleanFontList, isPsJobStatus } from "@/lib/creative-studio-ps";
import { jobLetteringFrom } from "@/lib/studio-lettering";
import { appliedFrom } from "@/lib/studio-themes";
import { elementsFrom } from "@/lib/studio-tpl-elements";
import { PSD_JOBS_TABLE, PSD_TEMPLATES_TABLE, cleanLesson, cleanTplSizes, type JobPage, type JobPhoto, type PsdJob, type PsdTemplate } from "@/lib/studio-psd-templates";

type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : null);
const ids = (xs: unknown[]) => [...new Set(xs.filter((x): x is string => typeof x === "string"))];

export async function requestUserId(request: NextRequest): Promise<string | null> {
  try { return (await supabaseFromRequest(request).auth.getUser()).data.user?.id ?? null; } catch { return null; }
}
export async function userNames(admin: SupabaseClient, list: string[]): Promise<Map<string, string>> {
  const m = new Map<string, string>();
  if (!list.length) return m;
  const { data } = await admin.from("user_profiles").select("id, display_name, username").in("id", list);
  for (const u of (data ?? []) as Row[]) m.set(u.id as string, str(u.display_name) || str(u.username) || "");
  return m;
}

export async function loadPsdTemplates(admin: SupabaseClient, opts: { ids?: string[]; drafts?: boolean; trash?: boolean } = {}): Promise<PsdTemplate[]> {
  let q = admin.from(PSD_TEMPLATES_TABLE).select("*");
  if (opts.ids) q = q.in("id", opts.ids);
  else { q = q.eq("is_active", !opts.trash); if (!opts.drafts && !opts.trash) q = q.eq("status", "live"); }
  const { data, error } = await q.order("updated_at", { ascending: false }).limit(300);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Row[], u = await userNames(admin, ids(rows.flatMap((r) => [r.submitted_by, r.approved_by])));
  return rows.map((r) => {
    const z = cleanTplSizes(r.sizes);
    return {
      id: r.id as string, code: String(r.code), version_no: Number(r.version_no) || 1, name: String(r.name), name_en: str(r.name_en), note: str(r.note), note_en: str(r.note_en),
      kind: r.kind === "album" ? "album" : "single", sizes: z.ok ? z.sizes : [], lesson: cleanLesson(r.lesson), status: r.status === "live" ? "live" : "draft", source: String(r.source ?? ""),
      submitted_by_name: u.get(String(r.submitted_by)) ?? null, approved_by_name: u.get(String(r.approved_by)) ?? null, approved_at: str(r.approved_at),
      created_at: String(r.created_at), updated_at: String(r.updated_at), deleted_at: str(r.deleted_at),
    };
  });
}

export async function loadPsdJobs(admin: SupabaseClient, opts: { ids?: string[]; queue?: boolean; mine?: string | null; trash?: boolean; limit?: number }): Promise<PsdJob[]> {
  let q = admin.from(PSD_JOBS_TABLE).select("*");
  if (opts.ids) q = q.in("id", opts.ids);
  else { q = q.eq("is_active", !opts.trash); if (opts.queue) q = q.in("status", ["queued", "building"]); if (opts.mine) q = q.eq("requested_by", opts.mine); }
  const { data, error } = await q.order("created_at", { ascending: false }).limit(opts.limit ?? 100);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Row[];
  if (!rows.length) return [];
  const pid = ids(rows.map((r) => r.project_id));
  const [u, tpls, projs] = await Promise.all([
    userNames(admin, ids(rows.map((r) => r.requested_by))),
    loadPsdTemplates(admin, { ids: ids(rows.map((r) => r.template_id)) }),
    pid.length ? admin.from(STUDIO_TABLE).select("id, name").in("id", pid) : Promise.resolve({ data: [] as Row[] }),
  ]);
  const tm = new Map(tpls.map((t) => [t.id, t])), pm = new Map(((projs.data ?? []) as Row[]).map((p) => [p.id as string, String(p.name)]));
  return rows.map((r) => {
    const tpl = tm.get(r.template_id as string);
    return {
      id: r.id as string, template_id: r.template_id as string, template_name: tpl?.name ?? "", template_name_en: tpl?.name_en ?? null,
      project_id: str(r.project_id), project_name: pm.get(String(r.project_id)) ?? null, title: String(r.title), size_key: String(r.size_key),
      size_label: tpl?.sizes.find((z) => z.key === r.size_key)?.label ?? String(r.size_key),
      photos: (r.photos ?? {}) as Record<string, JobPhoto>, words: (r.words ?? {}) as Record<string, string>, color: str(r.color), theme: appliedFrom(r.theme), lettering: jobLetteringFrom(r.lettering), elements: elementsFrom(r.elements), look: jobLookFrom(r.look),
      pages: Array.isArray(r.pages) ? (r.pages as JobPage[]) : null, page_pngs: (Array.isArray(r.page_pngs) ? (r.page_pngs as Row[]) : []).map((x) => str(x?.key)).filter((x): x is string => !!x),
      status: isPsJobStatus(r.status) ? r.status : "queued", requested_by: str(r.requested_by), requested_by_name: u.get(String(r.requested_by)) ?? null,
      claimed_at: str(r.claimed_at), machine: str(r.machine), psd_file_id: str(r.psd_file_id), psd_link: str(r.psd_link), psd_bytes: r.psd_bytes == null ? null : Number(r.psd_bytes),
      png_url: str(r.png_url), png_at: str(r.png_at), fonts_missing: cleanFontList(r.fonts_missing), error: str(r.error), created_at: String(r.created_at), deleted_at: str(r.deleted_at), batch_id: str(r.batch_id),
    };
  });
}
