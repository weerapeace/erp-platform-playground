/**
 * 🛡️ กติกาให้ AI โพสต์จริง รายแบรนด์ × แพลตฟอร์ม (สเปกโพสต์ทุกแพลตฟอร์ม รอบ 1 · ข้อ ก.)
 *   GET  → { data: PostPolicy } (สิทธิ์ products.platforms.view)
 *   PUT  { brand_id, platform, mode: confirm|auto|off|null } → ตั้ง/ล้างค่า (null = กลับไปค่าเริ่มต้น "พิมพ์ยืนยันก่อน") · สิทธิ์ products.platforms.manage_accounts
 *   เก็บที่ ui_config คีย์ social_post_policy · ลง audit (changes) · กติกา = lib/social-publish/post-policy
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { auditChangeMeta, writeAudit } from "@/lib/audit";
import { normalizePostPolicy, POST_POLICY_KEY, POST_POLICY_MODES, type PostPolicyMode } from "@/lib/social-publish/post-policy";

export const dynamic = "force-dynamic";

async function load(admin: ReturnType<typeof supabaseAdmin>) {
  const { data } = await admin.from("ui_config").select("value").eq("key", POST_POLICY_KEY).maybeSingle();
  return normalizePostPolicy((data as { value?: unknown } | null)?.value);
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  return NextResponse.json({ data: await load(supabaseAdmin()), error: null });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.manage_accounts"); if (denied) return denied;
  let body: { brand_id?: string; platform?: string; mode?: string | null };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const brandId = (body.brand_id ?? "").trim();
  const platform = (body.platform ?? "").trim();
  const mode = body.mode == null ? null : String(body.mode);
  if (!/^[0-9a-f-]{36}$/i.test(brandId) || !/^[a-z_]{2,30}$/.test(platform)) return NextResponse.json({ error: "ต้องระบุแบรนด์และแพลตฟอร์ม" }, { status: 400 });
  if (mode !== null && !(POST_POLICY_MODES as string[]).includes(mode)) return NextResponse.json({ error: "โหมดไม่ถูกต้อง" }, { status: 400 });
  const admin = supabaseAdmin();
  const policy = await load(admin);
  const before = policy.brands[brandId]?.[platform] ?? null;
  const per = { ...(policy.brands[brandId] ?? {}) };
  if (mode) per[platform] = mode as PostPolicyMode; else delete per[platform];
  const brands = { ...policy.brands };
  if (Object.keys(per).length) brands[brandId] = per; else delete brands[brandId];
  const next = { ...policy, brands };
  const { error } = await admin.from("ui_config").upsert({ key: POST_POLICY_KEY, value: next, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  await writeAudit(admin, { action: "setting_change", entityType: "social_post_policy", entityId: null, actorId: user?.id ?? null, actorName: user?.email ?? null,
    metadata: { brand_id: brandId, platform, ...auditChangeMeta({ ai_post_mode: before }, { ai_post_mode: mode }) } });
  return NextResponse.json({ data: next, error: null });
}
