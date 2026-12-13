/**
 * ตัวเรียก Claude (Anthropic) ชั้นล่างสุด — ฝั่งเซิร์ฟเวอร์เท่านั้น
 * ห้ามเรียกตรงจากหน้า/route: ใช้ aiChat("<key>", …) ในด่านกลาง lib/paid-services-server (เลือกรุ่น Claude ที่ศูนย์ AI /admin/paid-services)
 * เทสต์ lib/__tests__/paid-services-guard.test.ts กันไม่ให้ไฟล์อื่นยิง Anthropic ตรง
 *
 * ทำไมมี: แพ็กเกจ Claude Ultra ของเจ้าของมีเครดิต API $200/เดือน (เจ้าของเลือกใช้ 2026-12-13) — ค่าใช้จ่ายส่วนนี้ไม่ใช่เงิน OpenAI
 * รับข้อมูลรูปแบบเดียวกับ GPT (ส่วนข้อความ/รูป/ไฟล์ PDF แบบ OpenAI) แล้วแปลงเป็นแบบของ Claude — ผู้เรียกเดิม 46 ไฟล์ไม่ต้องแก้
 * รหัส = env ANTHROPIC_API_KEY (ตั้งใน Vercel · ไม่มี = claudeKey() ว่าง → ด่านกลางใช้ GPT แทน)
 */
import Anthropic from "@anthropic-ai/sdk";
import { effortHeadroom, type ReasoningEffort } from "@/lib/ai-caption-models";

/** รหัส Claude API (ตัด BOM/ช่องว่างที่ติดมาตอนวางค่า เหมือน lib/r2 cleanEnv) — ว่าง = ยังไม่ได้ตั้ง */
export function claudeKey(): string {
  return (process.env.ANTHROPIC_API_KEY ?? "").replace(/^﻿/, "").trim();
}

let client: { key: string; c: Anthropic } | null = null;
function claude(): Anthropic {
  const key = claudeKey();
  if (!key) throw new Error("ยังไม่ได้ตั้งรหัส Claude (ANTHROPIC_API_KEY)");
  if (!client || client.key !== key) client = { key, c: new Anthropic({ apiKey: key, timeout: 120_000, maxRetries: 1 }) };
  return client.c;
}

type ImageMime = "image/jpeg" | "image/png" | "image/gif" | "image/webp";

/**
 * ตัวคั่น "จำของก่อนหน้านี้ไว้ 5 นาที" ใส่ในรายการเนื้อหาที่ส่ง aiChat ได้ — { type: "cache_point" }
 * Claude = ติด cache_control ให้ส่วนก่อนหน้า (ส่งซ้ำใน 5 นาทีจ่ายส่วนนี้ ~10%) · GPT = ด่านกลางตัดทิ้งก่อนส่ง (GPT จำส่วนหน้าที่ซ้ำให้เอง)
 */
export const CACHE_POINT = "cache_point";
const IMAGE_MIMES: ImageMime[] = ["image/jpeg", "image/png", "image/gif", "image/webp"];

/** แยก data URL → { mime, data } · ไม่ใช่ data URL = null */
function parseDataUrl(url: string): { mime: string; data: string } | null {
  const m = /^data:([^;,]+)(?:;[^,]*)?;base64,([\s\S]*)$/.exec(url);
  return m ? { mime: m[1].toLowerCase().replace("image/jpg", "image/jpeg"), data: m[2] } : null;
}

/**
 * แปลงเนื้อหาแบบ OpenAI chat → content block ของ Claude
 *   { type:"text", text } → text · { type:"image_url", image_url:{ url } } → image (data URL = base64 · https = url)
 *   { type:"file", file:{ file_data:"data:application/pdf;base64,…" } } → document (PDF) · ข้อความล้วน (string) → text
 *   ส่วนที่แปลงไม่ได้ (รูปชนิดที่ Claude ไม่รับ เช่น HEIC) → ข้าม
 */
export function toClaudeContent(parts: unknown[]): Anthropic.ContentBlockParam[] {
  const out: Anthropic.ContentBlockParam[] = [];
  for (const p of parts) {
    if (typeof p === "string") { if (p.trim()) out.push({ type: "text", text: p }); continue; }
    if (!p || typeof p !== "object") continue;
    const o = p as Record<string, unknown>;
    // จุดจำรูป/ข้อความชุดก่อนหน้า 5 นาที (ป๊อป AI ร่างรายละเอียด: คิดใหม่ทั้งหมดไม่ต้องจ่ายค่ารูปเต็มอีกรอบ)
    if (o.type === CACHE_POINT) {
      const last = out[out.length - 1] as (Anthropic.ContentBlockParam & { cache_control?: { type: "ephemeral" } }) | undefined;
      if (last && (last.type === "text" || last.type === "image" || last.type === "document")) last.cache_control = { type: "ephemeral" };
      continue;
    }
    if (o.type === "text" && typeof o.text === "string") { if (o.text.trim()) out.push({ type: "text", text: o.text }); continue; }
    if (o.type === "image_url") {
      const url = typeof o.image_url === "string" ? o.image_url : String((o.image_url as { url?: unknown } | null)?.url ?? "");
      const d = parseDataUrl(url);
      if (d) { if ((IMAGE_MIMES as string[]).includes(d.mime)) out.push({ type: "image", source: { type: "base64", media_type: d.mime as ImageMime, data: d.data } }); continue; }
      if (/^https?:\/\//i.test(url)) out.push({ type: "image", source: { type: "url", url } });
      continue;
    }
    if (o.type === "file") {
      const fd = String((o.file as { file_data?: unknown } | null)?.file_data ?? "");
      const d = parseDataUrl(fd);
      if (d && d.mime === "application/pdf") out.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: d.data } });
      continue;
    }
  }
  return out;
}

/** แกะ JSON object จากคำตอบ (ตัด ``` ที่ห่อมา · เอาตั้งแต่ { ตัวแรกถึง } ตัวสุดท้าย) — อ่านไม่ได้ = throw ข้อความภาษาคน */
export function parseJsonReply(text: string): Record<string, unknown> {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const tryParse = (s: string) => { const v = JSON.parse(s) as unknown; if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>; throw new Error("not object"); };
  try { return tryParse(t); } catch { /* ลองตัดส่วนเกินหน้า/หลัง */ }
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a >= 0 && b > a) { try { return tryParse(t.slice(a, b + 1)); } catch { /* ตกไปข้างล่าง */ } }
  throw new Error("AI ตอบกลับไม่เป็นรูปแบบที่อ่านได้ — ลองกดอีกครั้ง");
}

const JSON_RULE = "\n\nตอบกลับเป็น JSON object เดียวเท่านั้น ไม่ต้องมีข้อความอื่น ไม่ต้องห่อด้วย ``` (Reply with a single JSON object only.)";

/**
 * Claude ตอบ JSON — รูปแบบผลลัพธ์เดียวกับ openAiChatRaw (ด่านกลางสลับกันได้)
 * maxTokens = เพดานคำตอบที่ฟีเจอร์ขอ · บวกที่เผื่อเวลาคิดตามระดับ (Claude นับเวลาคิดรวมใน max_tokens)
 */
export async function claudeChatRaw(system: string, userContent: unknown[], maxTokens: number, model: string, effort?: ReasoningEffort | null): Promise<{ data: Record<string, unknown>; model: string; tokensIn: number; tokensOut: number }> {
  const content = toClaudeContent(userContent);
  if (!content.length) throw new Error("ไม่มีข้อความหรือรูปที่ส่งให้ Claude ได้");
  let res: Anthropic.Message;
  try {
    res = await claude().messages.create({
      model,
      max_tokens: Math.min(64_000, maxTokens + effortHeadroom(effort)),
      system: system + JSON_RULE,
      output_config: { effort: effort ?? "medium" },
      messages: [{ role: "user", content }],
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error("รหัส Claude ไม่ถูกต้องหรือถูกยกเลิก");
    if (e instanceof Anthropic.RateLimitError) throw new Error("Claude ใช้ถี่เกินไปหรือเครดิตหมด");
    if (e instanceof Anthropic.APIError) throw new Error(`Claude ตอบกลับไม่สำเร็จ: ${e.status ?? ""} ${e.message}`.trim());
    throw e;
  }
  const u = res.usage;
  // ส่วนที่อ่านจากที่จำไว้คิดราคา ~10% · ส่วนที่เพิ่งจำ ~125% → นับเป็น token เทียบเท่า ให้ศูนย์ AI ประมาณเงินได้ตรง (งานที่ไม่ได้ใช้การจำ = ค่าเดิม)
  const tokensIn = (u.input_tokens ?? 0) + Math.round((u.cache_read_input_tokens ?? 0) * 0.1) + Math.round((u.cache_creation_input_tokens ?? 0) * 1.25);
  const tokensOut = u.output_tokens ?? 0;
  if (res.stop_reason === "refusal") throw new Error("Claude ปฏิเสธคำขอนี้");
  const text = res.content.filter((b): b is Anthropic.TextBlock => b.type === "text").map((b) => b.text).join("");
  if (!text.trim() && res.stop_reason === "max_tokens") throw new Error("AI คิดนานจนเกินเพดานคำตอบ — ลองกดอีกครั้ง หรือเปลี่ยนเป็นรุ่นที่เล็กลง");
  return { data: parseJsonReply(text), model: res.model || model, tokensIn, tokensOut };
}
