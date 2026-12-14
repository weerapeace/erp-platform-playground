/**
 * บริบทเพิ่มให้ AI เขียนแคปชั่นอัลบั้ม (ใช้ทั้งปุ่ม AI และโหมด prompt/คัดลอกส่ง ChatGPT) — เจ้าของขอ 2026-12-06 สเปก 3 ข้อ 7
 *   ① กฎแพลตฟอร์ม (ui_config caption_platform_rules + ค่าเริ่มต้น)
 *   ② ความจำ ชอบ/ไม่ชอบ/กฎ ของแบรนด์ (ui_config caption_ai_memory · ป้าย [แพลตฟอร์ม] = ใช้เฉพาะแพลตฟอร์มนั้น)
 *   ③ แคปชั่นเก่าที่ทีมเขียนเอง แบรนด์+แพลตฟอร์มเดียวกัน 5 อันล่าสุด (จากโพสต์ในปฏิทิน + อัลบั้มอื่น)
 * server only (อ่าน DB ด้วย service key)
 */
import { NOT_PROPOSAL_OR } from "@/lib/content-plan-cards";
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { CAPTION_RULES_KEY, memoryAppliesTo, normalizeCaptionRules, resolveCaptionRules, ruleSummary, stripPlatformTag, type CaptionRules } from "@/lib/caption-platform-rules";
import { CAPTION_AI_MEMORY_KEY, memoryFor, normalizeMemory } from "@/lib/desc-ai-memory";

type Admin = ReturnType<typeof supabaseAdmin>;
export const PAST_CAPTIONS = 5;

export type CaptionContext = { rules: CaptionRules; memory: ReturnType<typeof memoryFor>; past: Record<string, string[]> };

export async function loadCaptionContext(admin: Admin, brandId: string | null, platforms: string[], excludeAlbumId?: string): Promise<CaptionContext> {
  const [rulesRow, memRow] = await Promise.all([
    admin.from("ui_config").select("value").eq("key", CAPTION_RULES_KEY).maybeSingle(),
    admin.from("ui_config").select("value").eq("key", CAPTION_AI_MEMORY_KEY).maybeSingle(),
  ]);
  const rules = resolveCaptionRules(normalizeCaptionRules((rulesRow.data as { value?: unknown } | null)?.value ?? null));
  const memory = memoryFor(normalizeMemory((memRow.data as { value?: unknown } | null)?.value ?? null), brandId);
  const past: Record<string, string[]> = {};
  if (brandId && platforms.length) {
    try {
      const { data: caps } = await admin.from("erp_creative_content_captions").select("content_id, platform, caption, updated_at")
        .in("platform", platforms).not("caption", "is", null).order("updated_at", { ascending: false }).limit(400);
      const rows = ((caps ?? []) as { content_id: string; platform: string; caption: string | null }[]).filter((r) => (r.caption ?? "").trim().length >= 20);
      const ids = [...new Set(rows.map((r) => r.content_id))].slice(0, 300);
      const { data: contents } = ids.length ? await admin.from("erp_creative_content").select("id, brand_id").in("id", ids).or(NOT_PROPOSAL_OR) : { data: [] };
      const mine = new Set(((contents ?? []) as { id: string; brand_id: string | null }[]).filter((c) => c.brand_id === brandId).map((c) => c.id));
      for (const r of rows) {
        if (!mine.has(r.content_id)) continue;
        const list = (past[r.platform] ??= []);
        const text = (r.caption ?? "").trim().slice(0, 600);
        if (list.length < PAST_CAPTIONS && !list.includes(text)) list.push(text);
      }
      // อัลบั้มอื่นของแบรนด์เดียวกัน (แคปชั่นร่าง) — เติมถ้ายังไม่ครบ
      const { data: albums } = await admin.from("content_albums").select("id, caption_drafts").eq("brand_id", brandId).is("trashed_at", null).order("updated_at", { ascending: false }).limit(40);
      for (const a of (albums ?? []) as { id: string; caption_drafts: Record<string, { caption?: string | null }> | null }[]) {
        if (a.id === excludeAlbumId) continue;
        for (const p of platforms) {
          const text = (a.caption_drafts?.[p]?.caption ?? "").trim().slice(0, 600);
          const list = (past[p] ??= []);
          if (text.length >= 20 && list.length < PAST_CAPTIONS && !list.includes(text)) list.push(text);
        }
      }
    } catch { /* ไม่มีแคปชั่นเก่าก็เขียนได้ */ }
  }
  return { rules, memory, past };
}

/** บล็อกข้อความสำหรับ 1 แพลตฟอร์ม (ใส่ใน prompt) */
export function captionContextLines(ctx: CaptionContext, platform: string, label: string): string {
  const pick = (list: { text: string }[], n: number) => list.filter((e) => memoryAppliesTo(e.text, label)).slice(0, n).map((e) => `- ${stripPlatformTag(e.text)}`).join("\n");
  const liked = pick(ctx.memory.liked, 15), disliked = pick(ctx.memory.disliked, 20), rules = pick(ctx.memory.rules, 15);
  const past = ctx.past[platform] ?? [];
  return [
    ruleSummary(ctx.rules[platform]) ? `กฎของ ${label}: ${ruleSummary(ctx.rules[platform])}` : "",
    rules ? `ความชอบที่ผู้ใช้สั่งไว้ (ต้องทำตาม):\n${rules}` : "",
    liked ? `แคปชั่น/สไตล์ที่ผู้ใช้ "ชอบ" (ใช้เป็นแนวทาง):\n${liked}` : "",
    disliked ? `แคปชั่น/สไตล์ที่ผู้ใช้ "ไม่ชอบ" (ห้ามเขียนแบบนี้):\n${disliked}` : "",
    past.length ? `ตัวอย่างแคปชั่นที่ทีมเขียนเองก่อนหน้า (${label}) — เขียนให้เข้าสไตล์นี้ ห้ามลอก:\n${past.map((p, i) => `${i + 1}) ${p.replace(/\n+/g, " / ")}`).join("\n")}` : "",
  ].filter(Boolean).join("\n");
}
