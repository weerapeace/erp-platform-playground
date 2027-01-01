/**
 * POST /api/ai/translate — แปลข้อความ ไทย↔อังกฤษ
 * body: { text, to?, place? }   คืน: { data: { translated, target, engine, issues, calls } }
 *   issues = รหัส/ตัวเลข/แบรนด์/บรรทัดที่ไม่ตรงกับต้นฉบับหลังให้ AI แก้แล้ว 1 รอบ (lib/field-translate) · calls = จำนวนครั้งที่เรียก AI
 * body: { texts[], to? } คืน: { data: { translated_list, target, engine } }  ← ชุดเดียวหลายข้อความ
 *   engine: "free" = ใช้ Google ฟรีอย่างเดียว ไม่เรียก GPT (โหมดแปลโน้ตบรีฟในป๊อปโพสต์) · "cf" = Cloudflare ฟรีก่อน ตกไป Google (ไม่เรียก GPT)
 *   kind: "colors" = ชื่อสีสินค้า (ทะเบียนสี) — แปลเป็นชื่อสีแบบแบรนด์แฟชั่น
 *   kind: "labels" (ค่าเริ่มต้น = ชื่อช่องสั้น ๆ) | "content" (ข้อความบนหน้าเว็บร้าน — เรียบเรียงให้ลูกค้าอ่าน · ใช้กับ 🌐 ในตัวจัดหน้าเว็บ)
 *   (ใช้กับปุ่ม "แปลชื่อฟิลด์ทั้งโมดูล" — ยิงครั้งเดียวแทนการยิงทีละฟิลด์เป็นร้อยครั้ง
 *    ลำดับผลลัพธ์ตรงกับลำดับที่ส่งไป · ช่องที่แปลไม่ได้จะคืนเป็นค่าว่าง ไม่ใช่ทำให้ทั้งชุดพัง)
 *
 * ไล่ 3 ชั้น: ① GPT (คุณภาพดีสุด เรียบเรียงใหม่ ~0.02 บาท/ช่องยาว)
 *            ② Cloudflare Workers AI (ฟรีมีโควตา — ใช้เมื่ออยู่บน CF)
 *            ③ Google แปลฟรี (ตรงตัว — กันพังเวลาไม่มี key)
 * สไตล์การแปลตั้งเองได้ที่ทะเบียน prompt เดียวกับแคปชั่น โดยใช้ platform = "translate"
 */
import { NextRequest, NextResponse } from "next/server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { loadPromptRows, openAiKey, pickJobPrompt, TRANSLATE_KEY } from "@/lib/ai-caption";
import { aiAvailable, aiChat, getAiFor, type UseCtx } from "@/lib/paid-services-server";
import { resolvePlace } from "@/lib/paid-services";
import { claudeKey } from "@/lib/claude-ai";
import { brandsIn, issuesForAi, translationIssues, TRANSLATE_MAX_CHARS } from "@/lib/field-translate";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { EXTRA_LANGS } from "@/lib/record-translations";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const MODEL = "@cf/meta/llama-3.1-8b-instruct";
/** มีรหัส AI แบบจ่ายเงินตัวใดตัวหนึ่ง (GPT หรือ Claude) */
const hasAiKey = () => !!(openAiKey() || claudeKey());

// ชื่อแบรนด์ที่ห้ามแปล/สะกดใหม่ — จำ 10 นาที · อ่านไม่ได้ = ไม่ตรวจแบรนด์ (ยังแปลได้)
let brandCache: { at: number; names: string[] } | null = null;
async function brandNames(): Promise<string[]> {
  if (brandCache && Date.now() - brandCache.at < 600_000) return brandCache.names;
  const { data, error } = await supabaseAdmin().from("brands").select("name");
  if (error) return brandCache?.names ?? [];
  const names = ((data ?? []) as { name: string | null }[]).map((b) => String(b.name ?? "").trim()).filter(Boolean);
  brandCache = { at: Date.now(), names };
  return names;
}

/* eslint-disable @typescript-eslint/no-explicit-any */

// ตัวสำรองแปลฟรี (ไม่ต้องตั้ง key) — ใช้ได้บน Vercel เมื่อ Cloudflare AI ไม่พร้อม · คงบรรทัดเดิม
async function googleTranslate(text: string, tl: string): Promise<string> {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${tl}&dt=t&q=${encodeURIComponent(text)}`;
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
  if (!res.ok) throw new Error(`translate ${res.status}`);
  const data: any = await res.json();
  const segs = Array.isArray(data?.[0]) ? data[0] : [];
  return segs.map((s: any) => (Array.isArray(s) ? s[0] ?? "" : "")).join("").trim();
}

/** ปลายทางการแปล: to บังคับได้ · ไม่ส่ง = มีอักษรไทย→อังกฤษ, อื่น→ไทย */
//   ภาษาเพิ่มเติม (ญี่ปุ่น ฯลฯ) ตามทะเบียน lib/record-translations EXTRA_LANGS — เช่น ช่องญี่ปุ่นของ Parent SKU
function pickTarget(sample: string, to?: string): { tlCode: string; target: string } {
  const extra = EXTRA_LANGS.find((l) => l.code === to);
  if (extra) return { tlCode: extra.code, target: extra.aiTarget };
  const forced = to === "en" ? "en" : to === "th" ? "th" : null;
  const tlCode = forced ?? (/[฀-๿]/.test(sample) ? "en" : "th");
  return { tlCode, target: tlCode === "en" ? "English" : "Thai" };
}

// แปลหลายข้อความในคำขอเดียว — GPT ก่อน (ครั้งเดียวจบ) ตกไป Google ทีละข้อความ (ทีละ 5 พร้อมกัน)
// คืนลำดับตรงกับที่ส่งมาเสมอ · ช่องที่แปลไม่ได้ = "" ให้ฝั่งเรียกข้ามไปเอง
// free = ข้าม GPT ไปใช้ Google ฟรีเลย (เช่น โหมดแปลโน้ตบรีฟ — เจ้าของเลือก "แปลแบบไม่เสียเงิน")
// engine: "gpt" (ค่าเริ่ม = GPT ก่อน) · "free" = Google อย่างเดียว · "cf" = Cloudflare ฟรีก่อน (ไม่เรียก GPT) ตกไป Google
// kind "colors" = ชื่อสีสินค้า (ทะเบียนสี — เจ้าของขอ 2026-11-11 "ใช้ cloudflare ก่อน ไม่สวยค่อยเปลี่ยนเป็น GPT")
async function translateBatch(list: string[], to: string | undefined, kind: "labels" | "content" | "colors", engine: "gpt" | "free" | "cf", ctx: UseCtx): Promise<NextResponse> {
  const { tlCode, target } = pickTarget(list.find(Boolean) ?? "", to);
  const free = engine !== "gpt";
  // คำสั่งแปลสีแยกตามทิศ — เดิมมีแต่ไทย→อังกฤษ ทำให้สั่งแปลเป็นไทยแล้วได้อังกฤษกลับมา (2026-12-14)
  const colorHint = target === "Thai"
    ? "These are product colour names (in English) for a Thai fashion/leather-goods brand. Translate each into a short Thai colour name the way Thai fashion shops write it (e.g. Taupe → กะปิ, Mocha → มอคค่า, Seaweed Green → เขียวสาหร่าย, Black → ดำ). The answer MUST be written in Thai script. Do not add the word สี in front. Keep anything in parentheses and codes unchanged."
    : "These are product colour names for a Thai fashion/leather-goods brand. Translate each into a short colour name the way fashion brands write it (e.g. กะปิ → Taupe, มอคค่า → Mocha, เขียวสาหร่าย → Seaweed Green). Do not add the word Color/Colour. Keep anything in parentheses and codes unchanged.";

  // ☁️ Cloudflare ก่อน (ฟรีตามโควตา) — ส่งเป็นรายการมีเลข ทีละ 40 บรรทัด · บรรทัดที่หายไปค่อยให้ Google เติม
  if (engine === "cf") {
    const ai = await getAiFor("cf.translate", ctx);
    if (ai) {
      const got = new Array<string>(list.length).fill("");
      for (let s = 0; s < list.length; s += 40) {
        const chunk = list.slice(s, s + 40);
        try {
          const out: any = await ai.run(MODEL, {
            messages: [
              { role: "system", content: [`Translate each numbered line into ${target}.`, kind === "colors" ? colorHint : "Keep proper nouns, product codes (SKU) and brand names unchanged.", 'Reply with exactly the same numbered list, one line per input in the form "1. translation", nothing else.'].join(" ") },
              { role: "user", content: chunk.map((t, i) => `${i + 1}. ${t}`).join("\n") },
            ],
            max_tokens: 2048,
          });
          for (const line of String(out?.response ?? "").split("\n")) {
            const m = /^\s*(\d+)[.)]\s*(.+?)\s*$/.exec(line);
            const i = m ? Number(m[1]) : 0;
            if (i >= 1 && i <= chunk.length && m![2]) got[s + i - 1] = m![2].replace(/^["']|["']$/g, "");
          }
        } catch { /* ช่วงนี้ให้ Google เติม */ }
      }
      for (let i = 0; i < list.length; i++) if (!got[i] && list[i]) { try { got[i] = await googleTranslate(list[i], tlCode); } catch { /* ปล่อยว่าง */ } }
      if (got.some(Boolean)) return NextResponse.json({ data: { translated_list: got, target, engine: "cf" }, error: null });
    }
  }

  if (hasAiKey() && !free && (await aiAvailable("ai.translate", ctx))) {   // ปิดในศูนย์ AI/API (ทั้งหมด/รายที่) หรือเกินงบ = ข้ามไปตัวแปลฟรี
    try {
      const style = pickJobPrompt(await loadPromptRows(), null, TRANSLATE_KEY);
      // labels  = ชื่อช่องในฟอร์ม (สั้น ตรงตัว) — ส่งทีละบรรทัดมีเลขกำกับ
      // content = ข้อความบนหน้าเว็บร้าน (หัวข้อ/ปุ่ม/ย่อหน้า/คำตอบ FAQ) — ส่งเป็น JSON เพราะบางชิ้นมีหลายบรรทัด
      const sys = kind === "content"
        ? [
            `You are a professional translator for a Thai online shop's website. Translate each item's text into ${target}.`,
            "Items are separate pieces of on-page copy (headings, button labels, paragraphs, FAQ answers). Write naturally for online shoppers — rephrase so it reads like it was written in the target language, not word-for-word. Keep button labels short (1–4 words).",
            "Keep proper nouns, URLs, product codes (SKU), and brand names unchanged. Preserve line breaks inside an item. Do not add facts that are not in the source.",
            style || "",
            'Input is a JSON array of {"i":number,"text":string}. Reply as JSON: {"items":[{"i":1,"en":"..."}]} — exactly one entry per input item, keeping the same i number. No other keys.',
          ].filter(Boolean).join(" ")
        : [
            `You are a professional translator for a Thai e-commerce/ERP system. Translate each numbered line into ${target}.`,
            kind === "colors" ? colorHint : "These are short data-entry field names (labels) in a business form — translate them as concise UI labels, not sentences.",
            "Keep proper nouns, URLs, product codes (SKU), and brand names unchanged.",
            style || "",
            'Reply as JSON: {"items":[{"i":1,"en":"..."}]} — exactly one entry per input line, keeping the same i number. No other keys.',
          ].filter(Boolean).join(" ");
      const userText = kind === "content"
        ? JSON.stringify(list.map((text, i) => ({ i: i + 1, text })))
        : list.map((t, i) => `${i + 1}. ${t}`).join("\n");
      const out = await aiChat("ai.translate", sys, [{ type: "text", text: userText }], kind === "content" ? 6000 : 3000, undefined, ctx);
      const items = Array.isArray((out as { items?: unknown })?.items) ? (out as { items: unknown[] }).items : [];
      const byIndex = new Map<number, string>();
      for (const raw of items) {
        const it = (raw ?? {}) as { i?: unknown; en?: unknown };
        const i = Number(it.i); const en = String(it.en ?? "").trim();
        if (Number.isInteger(i) && i >= 1 && i <= list.length && en) byIndex.set(i, en);
      }
      if (byIndex.size) {
        return NextResponse.json({
          data: { translated_list: list.map((_, i) => byIndex.get(i + 1) ?? ""), target, engine: "gpt" },
          error: null,
        });
      }
    } catch { /* ตกไปใช้ตัวสำรอง */ }
  }

  // ตัวสำรอง: Google ทีละข้อความ (ทำงานได้แม้ไม่มี key) — จำกัด 5 พร้อมกัน กันยิงถี่เกิน
  const outList = new Array<string>(list.length).fill("");
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(5, list.length) }, async () => {
    for (;;) {
      const my = cursor++;
      if (my >= list.length) return;
      const t = list[my];
      if (!t) continue;
      try { outList[my] = await googleTranslate(t, tlCode); } catch { /* ปล่อยว่าง ไม่ทำให้ทั้งชุดพัง */ }
    }
  }));
  if (outList.some(Boolean)) return NextResponse.json({ data: { translated_list: outList, target, engine: "google" }, error: null });
  return NextResponse.json({ error: "แปลไม่สำเร็จ" }, { status: 502 });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  // สิทธิ์: ทีมงาน/Creative (tasks.view) หรือคนจัดหน้าเว็บ (products.edit = สิทธิ์เดียวกับบันทึกหน้าเว็บ) — ปุ่ม 🌐 แปล ในตัวจัดหน้าเว็บ
  if (!(await apiCan(request, "products.edit"))) {
    const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  }
  let body: { text?: string; texts?: unknown; to?: string; kind?: string; engine?: string; place?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  // แปลจากที่ไหน (ทะเบียน ai.translate places) — แอดมินเปิด-ปิด GPT รายที่ได้ · ไม่ระบุ = "อื่น ๆ" · ใครกด = ยอดรายคน
  const ctx: UseCtx = { request, place: resolvePlace("ai.translate", body.place) };

  // ---- โหมดชุด (หลายข้อความในครั้งเดียว) ----
  const listIn = Array.isArray(body.texts) ? body.texts.map((s) => String(s ?? "").trim()) : null;
  if (listIn) {
    if (!listIn.some(Boolean)) return NextResponse.json({ error: "no text" }, { status: 400 });
    if (listIn.length > 400) return NextResponse.json({ error: "ส่งมาเกิน 400 ข้อความ" }, { status: 400 });
    if (listIn.join("").length > 12000) return NextResponse.json({ error: "ข้อความรวมกันยาวเกินไป (จำกัด 12000 ตัวอักษร)" }, { status: 400 });
    const kind = body.kind === "content" ? "content" : body.kind === "colors" ? "colors" : "labels";
    return translateBatch(listIn, body.to, kind, body.engine === "free" ? "free" : body.engine === "cf" ? "cf" : "gpt", ctx);
  }

  const text = (body.text ?? "").trim();
  if (!text) return NextResponse.json({ error: "no text" }, { status: 400 });
  if (text.length > TRANSLATE_MAX_CHARS) return NextResponse.json({ error: `ข้อความยาวเกินไป (จำกัด ${TRANSLATE_MAX_CHARS} ตัวอักษร)` }, { status: 400 });
  const brands = brandsIn(text, await brandNames().catch(() => []));
  const issuesOf = (out: string) => translationIssues(text, out, brands);

  // to = "en"/"th" บังคับปลายทาง (เช่น จีน→อังกฤษ) · ไม่ส่ง = ตรวจเอง (ไทย→อังกฤษ, อื่น→ไทย)
  const { tlCode, target } = pickTarget(text, body.to);

  // 0) GPT ก่อน (คุณภาพดีสุด — เรียบเรียงใหม่ให้อ่านลื่น ไม่แปลตรงตัวแบบเครื่องแปล)
  //    ราคา ~0.02 บาท/ช่องข้อความยาว · สไตล์การแปลตั้งเองได้ที่ทะเบียน prompt (platform = "translate")
  if (body.engine !== "cf" && hasAiKey() && (await aiAvailable("ai.translate", ctx))) {   // engine "cf" = ไม่ใช้ GPT
    try {
      const style = pickJobPrompt(await loadPromptRows(), null, TRANSLATE_KEY);
      const sys = [
        `You are a professional translator for a Thai e-commerce/ERP system. Translate the user's text into ${target}.`,
        "Keep proper nouns, URLs, product codes (SKU), and brand names unchanged. Preserve line breaks and any leading '- ' bullets.",
        "Copy every number exactly as digits (sizes, weights, quantities, years) and keep exactly the same number of lines, including blank lines.",
        brands.length ? `Brand names in this text: ${brands.join(", ")}.` : "",
        style || "Write naturally for online shoppers — do not translate word-for-word; rephrase so it reads like it was written in the target language. Do not add facts that are not in the source.",
        'Reply as JSON: {"translated":"..."} with no other keys.',
      ].filter(Boolean).join(" ");
      const maxTokens = Math.min(16_000, Math.max(1500, text.length * 2));
      const ask = async (fix = "") => String((await aiChat("ai.translate", fix ? `${sys} ${fix}` : sys, [{ type: "text", text }], maxTokens, undefined, ctx))?.translated ?? "").trim();
      let translated = await ask();
      if (translated) {
        let issues = issuesOf(translated), calls = 1;
        // รหัส/ตัวเลข/แบรนด์/บรรทัดไม่ครบ → ให้แก้เองอีก 1 รอบ · เอาฉบับที่ผิดน้อยกว่า · ยังไม่ครบ = ส่งรายการเตือนกลับไป
        if (issues.length) {
          const again = await ask(issuesForAi(issues)).catch(() => "");
          calls = 2;
          if (again) { const left = issuesOf(again); if (left.length < issues.length) { translated = again; issues = left; } }
        }
        return NextResponse.json({ data: { translated, target, engine: "gpt", issues, calls }, error: null });
      }
    } catch { /* ตกไปใช้ตัวถัดไป — ห้ามพังเงียบ */ }
  }

  // 1) ลอง Cloudflare AI (ถ้าพร้อม — บน CF หรือมี CF_ACCOUNT_ID/CF_AI_API_TOKEN)
  const ai = await getAiFor("cf.translate", ctx);
  if (ai) {
    try {
      const out: any = await ai.run(MODEL, {
        messages: [
          { role: "system", content: `You are a professional translator. Translate the user's text into ${target}. Keep proper nouns, URLs, product codes (SKU), and brand names unchanged. Preserve line breaks. Output ONLY the translation with no quotes, no notes, no explanation.` },
          { role: "user", content: text },
        ],
        max_tokens: 1024,
      });
      const translated = String(out?.response ?? "").trim();
      if (translated) return NextResponse.json({ data: { translated, target, engine: "cf", issues: issuesOf(translated), calls: 0 }, error: null });
    } catch { /* ตกไปใช้ตัวสำรองด้านล่าง */ }
  }

  // 2) ตัวสำรองฟรี (Google) — ทำงานได้แม้ไม่มี key ใด ๆ · แปลตรงตัว ไม่เรียบเรียง
  try {
    const translated = await googleTranslate(text, tlCode);
    if (translated) return NextResponse.json({ data: { translated, target, engine: "google", issues: issuesOf(translated), calls: 0 }, error: null });
    return NextResponse.json({ error: "แปลไม่สำเร็จ" }, { status: 502 });
  } catch (e) {
    return NextResponse.json({ error: `แปลไม่สำเร็จ: ${(e as Error).message}` }, { status: 500 });
  }
}
