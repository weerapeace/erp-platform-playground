/**
 * ของกลางสำหรับ "AI เขียนแคปชั่น" — ใช้ร่วมกันทั้ง /api/ai/caption (ทีละช่อง) และ /api/ai/caption-all (ทั้งใบ)
 * รวมไว้ที่เดียวเพื่อไม่ให้ prompt / การอ่านรูป / การเรียก OpenAI แยกกันเขียนสองที่
 */
import { supabaseAdmin } from "@/lib/supabase-admin";
import { r2GetObject } from "@/lib/r2";

export const CAPTION_MODEL = process.env.OPENAI_CAPTION_MODEL || "gpt-4o-mini";

/** โมเดลที่เลือกได้ในหน้าตั้งค่า (ui_config key = "ai_product_model") — ย้ายไป lib/ai-caption-models (ใช้ร่วมหน้าจอ) · export ซ้ำไว้ให้ที่เดิมใช้ได้ */
import { AI_MODEL_CHOICES, chatLimitParams, responsesLimitParams, type ReasoningEffort } from "@/lib/ai-caption-models";
import { loadMainSetting } from "@/lib/ai-main-model-server";
export { AI_MODEL_CHOICES };

/** โมเดลของงานเขียน/คิดที่ทำตามรุ่นหลัก (รายละเอียดสินค้า · จุดเด่น · แผนคอนเทนต์ · โปรไฟล์แบรนด์) */
export async function productDetailModel(): Promise<string> {
  // = "รุ่นหลักของทั้งระบบ" ที่ศูนย์ AI (ยังไม่ตั้ง = ค่าเดิมของป๊อป ai_product_model) · ตั้งเฉพาะงานที่ศูนย์ AI ชนะที่ด่านกลาง
  return (await loadMainSetting()).model;
}
export const MAX_IMAGES = 7;   // เพดานรูปต่อครั้ง — รูปคือส่วนที่กิน token มากที่สุด (~2,800 token/รูป)
export const FALLBACK_PROMPT = "เขียนแคปชั่นภาษาไทยสั้น ๆ 2-4 บรรทัดจากรูปที่ให้มา โทนเป็นมิตร ชวนซื้อแต่ไม่ hard sell · ห้ามแต่งข้อมูลที่ไม่เห็นในรูป · ไม่ต้องใส่แฮชแท็กในแคปชั่น";

export type PromptRow = { brand_id: string | null; platform: string | null; prompt: string };

// งาน AI ที่ไม่ใช่แคปชั่นโซเชียล แต่ใช้ทะเบียน prompt ชุดเดียวกัน (จึงตั้งรายแบรนด์ได้เหมือนกัน)
// เก็บค่าไว้ที่นี่เพราะไฟล์ route ห้าม export ตัวแปรอื่นนอกจาก handler
export const PRODUCT_DETAIL_KEY = "product_detail";
export const TRANSLATE_KEY = "translate";

/**
 * คำสั่ง AI "รายช่อง" ของรายละเอียดสินค้า — เก็บในทะเบียน prompt เดิมโดยใช้ platform = product_detail:<field>
 * ตั้งได้ 2 ระดับเหมือนเดิม (ค่ากลาง / เฉพาะแบรนด์) · ช่องไหนไม่ตั้ง = ใช้คำอธิบายพื้นฐานในโค้ด
 */
/**
 * ตั้งคำสั่งได้เฉพาะ "ฝั่งไทย" — ฝั่งอังกฤษถือเป็นการแปลจากฝั่งไทยให้ตรงกัน
 * (เจ้าของร้านสั่งไว้: ภาษาอีกภาษา = แปลกันเอง ไม่ต้องเขียน prompt ซ้ำสองรอบ)
 */
export const PRODUCT_FIELD_KEYS = [
  { field: "name_th",      label: "ชื่อสินค้า",   en: "name_en" },
  { field: "introduction", label: "Introduction", en: "introduction_en" },
  { field: "description",  label: "Description",  en: "english_description" },
] as const;

/** ช่องอังกฤษ → ช่องไทยที่เป็นต้นฉบับ (ใช้คำสั่งของฝั่งไทยตัวเดียวกัน) */
export const EN_SOURCE_FIELD: Record<string, string> = {
  name_en: "name_th",
  introduction_en: "introduction",
  english_description: "description",
};

export const productFieldPromptKey = (field: string) => `${PRODUCT_DETAIL_KEY}:${field}`;

/** ยังไม่ตั้ง OPENAI_API_KEY = คืนค่าว่าง (ให้ route ตอบข้อความบอกวิธี ไม่พังเงียบ) */
export function openAiKey(): string {
  return (process.env.OPENAI_API_KEY ?? "").trim();
}

export async function loadPromptRows(): Promise<PromptRow[]> {
  const { data } = await supabaseAdmin().from("erp_caption_prompts").select("brand_id, platform, prompt");
  return (data ?? []) as PromptRow[];
}

/** เลือก prompt ที่เจาะจงที่สุด: แบรนด์+แพลตฟอร์ม → แบรนด์ → แพลตฟอร์ม → ค่ากลาง → ค่าในโค้ด */
export function pickPrompt(rows: PromptRow[], brandId: string | null, platform: string): string {
  const at = (b: string | null, p: string | null) => rows.find((r) => r.brand_id === b && r.platform === p)?.prompt;
  return (brandId ? (at(brandId, platform) ?? at(brandId, null)) : undefined) ?? at(null, platform) ?? at(null, null) ?? FALLBACK_PROMPT;
}

/**
 * เลือก prompt ของ "งานที่ไม่ใช่แคปชั่น" (รายละเอียดสินค้า / แปลภาษา)
 * ต่างจาก pickPrompt ตรงที่ **ห้ามตกไปใช้ค่ากลางของแคปชั่น** — ไม่งั้นสั่งให้ AI
 * "เขียนแคปชั่นสั้น ๆ" ตอนที่เราขอให้แปลภาษา · ไม่มีตั้งไว้ = คืนค่าว่าง ให้ route ใช้ค่าในโค้ดของงานนั้น
 */
export function pickJobPrompt(rows: PromptRow[], brandId: string | null, jobKey: string): string {
  const at = (b: string | null) => rows.find((r) => r.brand_id === b && r.platform === jobKey)?.prompt;
  return (brandId ? at(brandId) : undefined) ?? at(null) ?? "";
}

/**
 * อ่านรูปจาก R2 → data URL (ไม่พึ่งให้ OpenAI ยิงกลับเข้าเว็บเรา) · รูปไหนอ่านไม่ได้ก็ข้าม
 * opts.maxSide = ย่อรูปให้ด้านยาวไม่เกินเท่านี้ (JPEG) ก่อนส่ง — ค่า AI คิดตามขนาดรูป ย่อแล้วถูกลงราวครึ่ง
 *   (ป๊อป AI ร่างรายละเอียดสินค้าใช้ 1024 · เจ้าของเลือก 2026-12-13) · ย่อไม่ได้ = ส่งรูปเดิม
 */
export async function imagesToDataUrls(keys: string[], opts: { maxSide?: number } = {}): Promise<string[]> {
  const out: string[] = [];
  for (const k of keys.filter(Boolean).slice(0, MAX_IMAGES)) {
    try {
      const obj = await r2GetObject(k);
      if (!obj) continue;
      let buf: Buffer = Buffer.from(await new Response(obj.body as ReadableStream).arrayBuffer());
      let type = obj.httpMetadata?.contentType || "image/jpeg";
      if (opts.maxSide && opts.maxSide > 0) {
        try {
          const sharp = (await import("sharp")).default;
          buf = await sharp(buf, { failOn: "none" }).rotate()
            .resize({ width: opts.maxSide, height: opts.maxSide, fit: "inside", withoutEnlargement: true })
            .jpeg({ quality: 80 }).toBuffer();
          type = "image/jpeg";
        } catch { /* ย่อไม่ได้ (เช่น ไฟล์แปลก) → ส่งรูปเดิม */ }
      }
      out.push(`data:${type};base64,${buf.toString("base64")}`);
    } catch { /* ข้ามรูปที่อ่านไม่ได้ */ }
  }
  return out;
}

/**
 * เรียก OpenAI แบบบังคับตอบ JSON · error เป็นข้อความไทยพร้อมโชว์ให้ผู้ใช้
 * ⚠️ ห้ามเรียกตรงจากฟีเจอร์ — ใช้ aiChat("<key>", …) ใน lib/paid-services-server (ด่านกลาง: เปิด/ปิด · โมเดล · บันทึกการใช้)
 *    เทสต์ paid-services-guard บังคับไว้ · คืน usage (token) ให้ด่านกลางประมาณค่าใช้จ่าย
 */
export async function openAiChatRaw(system: string, userContent: unknown[], maxTokens: number, model?: string, effort?: ReasoningEffort | null): Promise<{ data: Record<string, unknown>; model: string; tokensIn: number; tokensOut: number }> {
  const useModel = model || CAPTION_MODEL;
  const key = openAiKey();
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: useModel,
      response_format: { type: "json_object" },
      ...chatLimitParams(useModel, maxTokens, effort),   // รุ่น 4.x = max_tokens · รุ่น 5.x = max_completion_tokens + ระดับการคิด (ศูนย์ AI)
      messages: [{ role: "system", content: system }, { role: "user", content: userContent }],
    }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`AI ตอบกลับไม่สำเร็จ: ${(j?.error?.message as string) || `HTTP ${res.status}`}`);
  // token ออกของรุ่น 5.x รวมเวลาคิดแล้ว (คิดเงินเท่ากัน) → ประมาณค่าใช้จ่ายถูก
  const tokensIn = Number(j?.usage?.prompt_tokens ?? 0) || 0, tokensOut = Number(j?.usage?.completion_tokens ?? 0) || 0;
  if (!j.choices?.[0]?.message?.content && j.choices?.[0]?.finish_reason === "length") throw new Error("AI คิดนานจนเกินเพดานคำตอบ — ลองกดอีกครั้ง หรือเปลี่ยนเป็นรุ่นที่เล็กลง");
  try { return { data: JSON.parse(j.choices?.[0]?.message?.content ?? "{}") as Record<string, unknown>, model: useModel, tokensIn, tokensOut }; }
  catch { throw new Error("AI ตอบกลับไม่เป็นรูปแบบที่อ่านได้ — ลองกดอีกครั้ง"); }
}

/**
 * สร้างรูปจากข้อความ (GPT Image) — คืนรูป PNG เป็น base64 · พื้นใสได้
 * ⚠️ ห้ามเรียกตรงจากฟีเจอร์ — ใช้ aiImage("<key>", …) ใน lib/paid-services-server (เทสต์ paid-services-guard บังคับไว้)
 */
/** รูปต้นแบบที่ส่งไปให้ AI ดู (ใช้ /images/edits) — เช่น รูปกระเป๋าด้านหน้า → ให้วาดด้านหลัง/ข้าง (Design Library หมวด D) */
export type ImageRef = { bytes: ArrayBuffer | Uint8Array; type: string; name: string };
export async function openAiImageRaw(prompt: string, opts: { model: string; n: number; size: string; quality?: string; transparent?: boolean; refs?: ImageRef[] }): Promise<{ model: string; images: string[] }> {
  const n = Math.max(1, Math.min(4, opts.n)), quality = opts.quality ?? "medium";
  let res: Response;
  if (opts.refs?.length) {
    const fd = new FormData();
    fd.append("model", opts.model); fd.append("prompt", prompt); fd.append("n", String(n)); fd.append("size", opts.size); fd.append("quality", quality); fd.append("output_format", "png");
    if (opts.transparent) fd.append("background", "transparent");
    for (const r of opts.refs.slice(0, 4)) fd.append("image[]", new Blob([r.bytes as BlobPart], { type: r.type }), r.name);
    res = await fetch("https://api.openai.com/v1/images/edits", { method: "POST", headers: { Authorization: `Bearer ${openAiKey()}` }, body: fd });
  } else {
    res = await fetch("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${openAiKey()}` },
      body: JSON.stringify({
        model: opts.model, prompt, n, size: opts.size, quality,
        output_format: "png", ...(opts.transparent ? { background: "transparent" } : {}),
      }),
    });
  }
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`AI สร้างรูปไม่สำเร็จ: ${(j?.error?.message as string) || `HTTP ${res.status}`}`);
  const images = (Array.isArray(j?.data) ? j.data : []).map((d: { b64_json?: string }) => d?.b64_json ?? "").filter(Boolean) as string[];
  if (!images.length) throw new Error("AI ไม่ได้ส่งรูปกลับมา — ลองกดอีกครั้ง");
  return { model: opts.model, images };
}

/** ผลถอดเสียง (Whisper) — เวลาเป็นวินาที */
export type TranscribeResult = { model: string; duration: number; text: string; segments: { start: number; end: number; text: string }[]; words: { word: string; start: number; end: number }[] };

/**
 * ถอดเสียงเป็นข้อความพร้อมเวลา (OpenAI Whisper · ขอเวลาทั้งรายประโยคและรายคำ)
 * ⚠️ ห้ามเรียกตรงจากฟีเจอร์ — ใช้ aiTranscribe("<key>", …) ใน lib/paid-services-server (เทสต์ paid-services-guard บังคับไว้)
 */
export async function openAiTranscribeRaw(audio: Blob, filename: string, opts: { language?: string; prompt?: string; model?: string } = {}): Promise<TranscribeResult> {
  // whisper-1 = ได้เวลารายประโยค/รายคำ (ทำซับ) · รุ่น gpt-*-transcribe = แม่นกว่าแต่คืนแค่ข้อความ (ใช้กับคำสั่งเสียงสั้น ๆ)
  const model = opts.model || "whisper-1";
  const timed = model === "whisper-1";
  const fd = new FormData();
  fd.append("file", audio, filename);
  fd.append("model", model);
  fd.append("response_format", timed ? "verbose_json" : "json");
  if (timed) {
    fd.append("timestamp_granularities[]", "segment");
    fd.append("timestamp_granularities[]", "word");
  }
  if (opts.language) fd.append("language", opts.language);
  if (opts.prompt) fd.append("prompt", opts.prompt.slice(0, 800));
  const res = await fetch("https://api.openai.com/v1/audio/transcriptions", { method: "POST", headers: { Authorization: `Bearer ${openAiKey()}` }, body: fd });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`ถอดเสียงไม่สำเร็จ: ${(j?.error?.message as string) || `HTTP ${res.status}`}`);
  const num = (v: unknown) => Number(v) || 0;
  return {
    // รุ่น gpt-*-transcribe ไม่คืน duration → ใช้ usage.seconds ถ้ามี (ไม่มี = 0 · ผู้เรียกประมาณเอง)
    model, duration: num(j.duration ?? (j.usage?.type === "duration" ? j.usage.seconds : 0)), text: String(j.text ?? ""),
    segments: (Array.isArray(j.segments) ? j.segments : []).map((s: Record<string, unknown>) => ({ start: num(s.start), end: num(s.end), text: String(s.text ?? "") })),
    words: (Array.isArray(j.words) ? j.words : []).map((w: Record<string, unknown>) => ({ word: String(w.word ?? ""), start: num(w.start), end: num(w.end) })),
  };
}

export type WebCitation = { url: string; title: string };

/**
 * เรียก OpenAI แบบ "ค้นเว็บก่อนตอบ" (Responses API + เครื่องมือ web_search) · คืนข้อความ + ลิงก์ที่อ้างอิง
 * ⚠️ ห้ามเรียกตรงจากฟีเจอร์ — ใช้ aiWebSearch("<key>", …) ใน lib/paid-services-server (เทสต์ paid-services-guard บังคับไว้)
 * - ขอผลแบบประเทศไทย (user_location TH) · search_context_size low = ถูก/เร็วพอสำหรับหาราคา
 * - บัญชี/โมเดลที่ยังไม่รองรับ "web_search" → ลองตัวเก่า "web_search_preview" อีกครั้งเดียว
 * - ไม่บังคับรูปแบบ JSON (โหมดค้นเว็บไม่รับประกัน) → ผู้เรียกแกะ JSON จากข้อความเอง
 */
export async function openAiWebSearchRaw(system: string, prompt: string, maxTokens: number, model?: string, opts?: { country?: string; effort?: ReasoningEffort | null }): Promise<{ text: string; citations: WebCitation[]; model: string; tokensIn: number; tokensOut: number }> {
  const useModel = model || "gpt-4.1-mini";
  const key = openAiKey();
  const call = (toolType: string) => fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: useModel,
      instructions: system,
      input: prompt,
      ...responsesLimitParams(useModel, maxTokens, opts?.effort),
      tools: [{ type: toolType, search_context_size: "low", user_location: { type: "approximate", country: opts?.country ?? "TH" } }],
    }),
  });
  let res = await call("web_search");
  let j = await res.json().catch(() => ({}));
  if (!res.ok && res.status === 400 && /web_search/i.test(String(j?.error?.message ?? ""))) {
    res = await call("web_search_preview");
    j = await res.json().catch(() => ({}));
  }
  if (!res.ok) throw new Error(`AI ค้นเว็บไม่สำเร็จ: ${(j?.error?.message as string) || `HTTP ${res.status}`}`);
  const texts: string[] = [];
  const cites = new Map<string, string>();
  for (const item of (Array.isArray(j?.output) ? j.output : []) as Record<string, unknown>[]) {
    if (item?.type !== "message" || !Array.isArray(item.content)) continue;
    for (const c of item.content as Record<string, unknown>[]) {
      if (c?.type !== "output_text") continue;
      texts.push(String(c.text ?? ""));
      for (const a of (Array.isArray(c.annotations) ? c.annotations : []) as Record<string, unknown>[]) {
        if (a?.type === "url_citation" && typeof a.url === "string" && !cites.has(a.url)) cites.set(a.url, String(a.title ?? ""));
      }
    }
  }
  const text = texts.join("\n").trim() || String(j?.output_text ?? "").trim();
  if (!text) throw new Error("AI ค้นเว็บแล้วไม่ได้คำตอบ — ลองกดอีกครั้ง");
  const tokensIn = Number(j?.usage?.input_tokens ?? 0) || 0, tokensOut = Number(j?.usage?.output_tokens ?? 0) || 0;
  return { text, citations: [...cites].map(([url, title]) => ({ url, title })).slice(0, 8), model: useModel, tokensIn, tokensOut };
}

/** จัดแฮชแท็ก — ตัวจริงอยู่ lib/ai-caption-prompt (ใช้ได้ทั้งหน้าจอ) */
export { normalizeHashtags } from "@/lib/ai-caption-prompt";

/**
 * หา "รูปที่จะให้ AI ดู" ของแพลตฟอร์มหนึ่ง — ไล่ตามลำดับ เจอที่ไหนหยุดที่นั่น
 *   1) รูปที่เลือกไว้เฉพาะแพลตฟอร์มนี้ (platform_images)
 *   2) รูปที่แนบไว้ในคอนเทนต์เอง (erp_creative_attachments.content_id)
 *   3) รูปจากงานย่อยของงานที่ผูกไว้ (อนุมัติแล้วมาก่อน)
 * เพราะของจริงแทบไม่มีใครเลือกรูปรายแพลตฟอร์ม ถ้าไม่ fallback AI จะเขียนโดยไม่เห็นรูป
 */
export async function resolveImageKeys(
  content: { id: string; task_id?: string | null; platform_images?: unknown },
  platform: string,
): Promise<{ keys: string[]; source: "platform" | "content" | "task" | "none" }> {
  const admin = supabaseAdmin();
  const map = (content.platform_images ?? {}) as Record<string, string[]>;
  const own = (map[platform] ?? []).filter(Boolean);
  if (own.length) return { keys: own.slice(0, MAX_IMAGES), source: "platform" };

  const { data: atts } = await admin.from("erp_creative_attachments")
    .select("r2_key, created_at").eq("content_id", content.id).eq("kind", "image").order("created_at", { ascending: true });
  const fromContent = ((atts ?? []) as { r2_key: string | null }[]).map((a) => a.r2_key).filter((k): k is string => !!k);
  if (fromContent.length) return { keys: fromContent.slice(0, MAX_IMAGES), source: "content" };

  if (content.task_id) {
    const { data: subs } = await admin.from("erp_creative_subtasks").select("id, status, image_sync_targets").eq("task_id", content.task_id);
    const subRows = ((subs ?? []) as { id: string; status: string | null; image_sync_targets: { sku_images?: Record<string, string[]> } | null }[])
      .sort((a, b) => (a.status === "approved" ? 0 : 1) - (b.status === "approved" ? 0 : 1));
    const ids = subRows.map((s) => s.id);
    if (ids.length) {
      const { data: sa } = await admin.from("erp_creative_attachments").select("r2_key, subtask_id").in("subtask_id", ids).eq("kind", "image");
      const rows = ((sa ?? []) as { r2_key: string | null; subtask_id: string | null }[]);
      const ordered = subRows.flatMap((s) => [
        ...rows.filter((r) => r.subtask_id === s.id).map((r) => r.r2_key),
        // รูปที่ sync เข้า SKU แล้ว (แหล่งเดียวกับที่หน้าเว็บโชว์ใน "รูปจากงาน")
        ...Object.values(s.image_sync_targets?.sku_images ?? {}).flat(),
      ]).filter((k): k is string => !!k);
      if (ordered.length) return { keys: [...new Set(ordered)].slice(0, MAX_IMAGES), source: "task" };
    }
  }
  return { keys: [], source: "none" };
}

/** ต่อรูปเป็น content ของ OpenAI (detail low = ถูกที่สุด · high = ดูละเอียด อ่านตัวหนังสือบนรูปได้ แพงขึ้นราว 3 เท่า) */
export function imageParts(urls: string[], detail: "low" | "high" = "low"): Record<string, unknown>[] {
  return urls.map((url) => ({ type: "image_url", image_url: { url, detail } }));
}
