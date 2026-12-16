/**
 * POST /api/promo-video/ai — AI ของสตูดิโอวิดีโอโปรโมท (ระยะ 5) · ผลทุกแบบเป็น "ร่าง" ผู้ใช้กดใช้เอง (ย้อนกลับได้) ไม่บันทึกเอง
 *   { mode: "draft",   prompt, brand_id?, frames?, clip_len?, frame_times? } → ร่างคลิปจากประโยคเดียว: ชื่องาน · ข้อความ · ฉาก (+ ท่าเคลื่อนไหวจากคลัง motion-catalog) · คำค้นสินค้า · ชุดเทศกาล · frames = ภาพจากคลิปตัวอย่าง
 *       clip_len (วินาที) = "ทำตามคลิปตัวอย่าง" (โหมดด่วน 2026-12-16): ภาพได้ถึง 10 ภาพพร้อมเวลา → AI แบ่งฉากตามจุดตัดในคลิป + ความยาวแต่ละฉาก (duration) ได้ถึง 6 ฉาก
 *   { mode: "caption", brand_id?, texts, items, extra? }      → หัวข้อ 5 แบบ + แคปชัน + แฮชแท็ก ตามโทนแบรนด์ (การ์ดรู้จักแบรนด์)
 *   { mode: "check",   frames (JPEG data URL ≤4), texts, items, local[] } → รายการปัญหาที่ AI เห็นในภาพ (ตัวสะกด · ข้อความชน/อ่านยาก · ราคาขัดกัน)
 * สิทธิ์: tasks.edit + ai.caption · ด่านเงิน aiChat("ai.promo_video", place draft|check|caption) · ไม่ส่งต้นทุน/ราคาทุน
 */
import { NextRequest, NextResponse } from "next/server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { aiChat } from "@/lib/paid-services-server";
import { imageParts } from "@/lib/ai-caption";
import { aiMotionCatalogText, cleanSceneFx, motionDef } from "@/lib/promo-video/motion-catalog";
import { brandProfileBlock } from "@/lib/marketing/brand-profile-server";
import { FESTIVALS } from "@/lib/promo-video/motions";
import { isUuid, loadBrandStyle } from "@/lib/promo-video/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 90;

const str = (v: unknown, n = 500) => (typeof v === "string" ? v.trim().slice(0, n) : "");
/** ทำความสะอาดร่างจาก AI — AI อาจตอบตัวเลขแทนข้อความ (เช่น price: 990) ทำให้หน้าแก้พัง */
function cleanDraft(o: Record<string, unknown>, maxScenes = 4) {
  const s = (v: unknown, n: number) => (typeof v === "number" && isFinite(v) ? String(v) : str(v, n));
  const tx = (o.texts && typeof o.texts === "object" ? o.texts : {}) as Record<string, unknown>;
  let price = s(tx.price, 40), old = s(tx.old_price, 40);
  if (/^\d[\d,.]*$/.test(price)) price = "฿" + price;
  if (/^\d[\d,.]*$/.test(old)) old = "฿" + old;
  const scenes = (Array.isArray(o.scenes) ? o.scenes : []).slice(0, maxScenes).map((x, i) => {
    const r = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const motion = motionDef(typeof r.motion === "string" ? r.motion : null)?.slot === "motion" ? String(r.motion) : null;
    const fx = cleanSceneFx(r.fx, false);
    if (fx && i === 0) delete fx.transition;   // ฉากแรกไม่มีรอยต่อ
    const dur = typeof r.duration === "number" && isFinite(r.duration) ? Math.round(Math.max(0.8, Math.min(15, r.duration)) * 10) / 10 : null;   // ความยาวตามคลิปตัวอย่าง
    return { template: ["pop", "unbox", "slide"].includes(String(r.template)) ? String(r.template) : "pop", per_item: r.per_item === true, motion, fx, duration: dur };
  });
  const festival = typeof o.festival === "string" && FESTIVALS.some((f) => f.key === o.festival) ? o.festival : null;
  const aspect = ["9:16", "4:5", "1:1", "16:9"].includes(String(o.aspect)) ? String(o.aspect) : "9:16";
  return { name: s(o.name, 80), texts: { title: s(tx.title, 60), subtitle: s(tx.subtitle, 80), price, old_price: old, cta: s(tx.cta, 30) }, scenes: scenes.length ? scenes : [{ template: "pop", per_item: false, motion: null, fx: undefined, duration: null }], search: s(o.search, 60), festival, aspect, note: s(o.note, 400), motion_note: s(o.motion_note, 300) };
}
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

function textsBlock(t: unknown): string {
  const o = (t && typeof t === "object" ? t : {}) as Record<string, unknown>;
  return [["หัวข้อ", o.title], ["ข้อความรอง", o.subtitle], ["ราคาโปร", o.price], ["ราคาเดิม", o.old_price], ["ปุ่ม", o.cta]]
    .map(([k, v]) => `${k}: ${str(v, 120) || "-"}`).join("\n");
}
function itemsBlock(it: unknown): string {
  const arr = Array.isArray(it) ? it.slice(0, 8) : [];
  return arr.map((x) => {
    const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const price = typeof o.price === "number" ? ` · ราคาขายใน ERP ${o.price}` : "";
    return `- ${str(o.code, 60)} ${str(o.name, 120)}${price}`;
  }).join("\n") || "-";
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  if (!(await apiCan(request, "ai.caption"))) return bad("คุณยังไม่ได้รับสิทธิ์ใช้ AI (ai.caption) — ขอสิทธิ์จากผู้ดูแลระบบ", 401);
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad("ข้อมูลไม่ถูกต้อง"); }
  const mode = b.mode;
  const brandId = isUuid(b.brand_id) ? b.brand_id : null;
  const admin = supabaseAdmin();
  const profile = brandId ? await brandProfileBlock(admin, brandId).catch(() => "") : "";
  const brandLine = profile ? `ข้อมูลแบรนด์ (เขียนให้ตรงโทนนี้):\n${profile}` : "ไม่ได้เลือกแบรนด์ — ใช้โทนขายของออนไลน์ทั่วไป สุภาพ กระชับ";
  // สไตล์ท่าประจำแบรนด์ (ตั้งในสตูดิโอ) → ให้ AI ใช้เป็นค่าตั้งต้น เว้นผู้ใช้ขอแบบอื่น
  const brandStyle = mode === "draft" && brandId ? await loadBrandStyle(admin, brandId).catch(() => null) : null;
  const styleLine = brandStyle ? `แบรนด์นี้มีสไตล์ท่าประจำ (ใช้เป็นค่าตั้งต้นทุกฉาก เว้นแต่คำขอ/คลิปตัวอย่างบอกแบบอื่น): motion=${brandStyle.motion ?? "pop"} fx=${JSON.stringify(brandStyle.fx ?? {})}${brandStyle.note ? ` · หมายเหตุ: ${brandStyle.note}` : ""}` : "";

  try {
    if (mode === "draft") {
      const prompt = str(b.prompt, 600);
      const clipLen = typeof b.clip_len === "number" && isFinite(b.clip_len) && b.clip_len > 0 ? Math.min(180, b.clip_len) : null;   // มี = ทำตามคลิปตัวอย่าง
      const frames = (Array.isArray(b.frames) ? b.frames : []).filter((f): f is string => typeof f === "string" && f.startsWith("data:image/jpeg;base64,") && f.length < 600_000).slice(0, clipLen ? 10 : 4);
      const times = (Array.isArray(b.frame_times) ? b.frame_times : []).map(Number).filter((x) => isFinite(x)).slice(0, frames.length);
      if (!prompt && !frames.length) return bad("พิมพ์สิ่งที่อยากได้ก่อน เช่น \"โปร 12.12 กระเป๋า Pixie ทุกสี เหลือ 990\"");
      const refLines = clipLen && frames.length ? [
        `โหมด "ทำตามคลิปตัวอย่าง": คลิปยาว ${clipLen.toFixed(1)} วิ · ภาพที่แนบถ่ายที่วินาที ${times.map((x) => x.toFixed(1)).join(", ") || "(เรียงตามเวลา)"}`,
        "ดูว่าคลิปนั้นตัดเป็นกี่ช็อต แต่ละช็อตยาวกี่วิ โชว์สินค้ากี่ชิ้นต่อช็อต ใช้ท่า/รอยต่อแบบไหน แล้วทำฉากให้ตรงจำนวนและจังหวะ (ไม่เกิน 6 ฉาก · duration ของทุกฉากรวมกันใกล้ความยาวคลิป)",
        "ช็อตที่โชว์สินค้าชิ้นเดียวเต็มจอ = slide หรือ per_item · ช็อตหลายชิ้น = pop · ช็อตเปิดกล่อง = unbox",
      ] : [];
      const out = await aiChat("ai.promo_video",
        "คุณคือครีเอทีฟทำคลิปโปรโมทสินค้าสั้น (TikTok / Reels / Facebook) ตอบเป็น JSON ตามรูปแบบที่ขอเท่านั้น",
        [{ type: "text", text: [
          brandLine, styleLine, "",
          `คำขอจากผู้ใช้: ${prompt || "(ไม่ได้พิมพ์ — ทำตามคลิปตัวอย่างที่แนบ)"}`, "",
          ...refLines,
          frames.length ? `แนบภาพตัวอย่าง ${frames.length} ภาพ (ภาพเรียงตามเวลาในคลิปตัวอย่าง) — ดูว่าคลิปนั้นใช้ท่าเคลื่อนไหว/รอยต่อ/ของตกแต่งแบบไหน โทนอะไร แล้วเลือกท่าจากคลังด้านล่างที่ใกล้เคียงที่สุด (ไม่ต้องลอกข้อความในภาพ)` : "",
          "เทมเพลตฉากที่มี: pop (สินค้าป๊อปทีละชิ้นเป็นตาราง) · unbox (แกะกล่องแล้วสินค้าลอยออก) · slide (สไลด์ทีละชิ้นเต็มจอ พร้อมชื่อ)",
          `ชุดเทศกาลที่มี: ${FESTIVALS.map((f) => `${f.key} (${f.name})`).join(" · ")} · ไม่เข้าเทศกาลไหน = null`,
          "ข้อความบนจอต้องสั้น อ่านทันในพริบตา: หัวข้อ ≤ 22 ตัวอักษร · ข้อความรอง ≤ 32 · ปุ่ม ≤ 14 · ราคาเขียนแบบ ฿990 (ไม่รู้ราคา = เว้นว่าง)",
          "search = คำค้นสินค้าในระบบ (รหัสรุ่นหรือชื่อสินค้าที่ผู้ใช้พูดถึง สั้น ๆ คำเดียวหรือสองคำ) · ไม่พูดถึงสินค้า = \"\"",
          `ฉาก 1-${clipLen ? 6 : 4} ฉาก · per_item=true = แตกเป็นฉากละสินค้า (ใช้กับ slide หรือเมื่อผู้ใช้อยากโชว์ทีละตัว) · duration = ความยาวฉาก (วินาที) ใส่เมื่อมีคลิปตัวอย่าง ไม่งั้น null`,
          "",
          "คลังท่าเคลื่อนไหว (เลือกได้เฉพาะ key ในนี้ · ใส่เฉพาะช่องที่ช่วยให้คลิปดีขึ้น ไม่ต้องใส่ทุกช่อง · [..] = เหมาะกับ):",
          aiMotionCatalogText(),
          "motion ใช้ได้กับ template pop และ unbox (slide ใช้ท่าของตัวเอง) · fx ใช้ได้ทุก template · ของตกแต่งไม่เกิน 3 ชิ้น · fx.badge = คำบนป้าย/ริบบิ้น (สั้น ≤ 8 ตัว เช่น SALE, NEW, -30%)",
          "เลือกให้เข้ากับโทน: ลดราคา = ตัวเลข/ขีดฆ่า/ป้าย · หรู = จาง เบลอ ซูมช้า โบเก้ · น่ารัก = เด้ง เยลลี่ ประกาย · มินิมอล = ท่าน้อย นิ่ง",
          "",
          "ตอบ JSON: {\"name\":\"ชื่องานสั้น\",\"texts\":{\"title\":\"\",\"subtitle\":\"\",\"price\":\"\",\"old_price\":\"\",\"cta\":\"\"},\"scenes\":[{\"template\":\"pop|unbox|slide\",\"per_item\":false,\"motion\":\"pop\",\"fx\":{\"out\":\"\",\"loop\":\"\",\"title\":\"\",\"price\":\"\",\"transition\":\"\",\"camera\":\"\",\"bg\":\"\",\"deco\":[],\"badge\":\"\"},\"duration\":null}],\"search\":\"\",\"festival\":null,\"aspect\":\"9:16|4:5|1:1|16:9\",\"note\":\"อธิบายสั้น ๆ ว่าคิดแบบนี้เพราะอะไร\",\"motion_note\":\"เลือกท่าพวกนี้เพราะอะไร (ถ้ามีคลิปตัวอย่าง บอกว่าเห็นอะไรในคลิป)\"}",
        ].filter((x) => x !== null).join("\n") }, ...imageParts(frames, "low")], clipLen ? 1800 : 1400, undefined, { request, place: "draft" });
      return NextResponse.json({ data: cleanDraft(out, clipLen ? 6 : 4), error: null });
    }

    if (mode === "caption") {
      const extra = str(b.extra, 400);
      const out = await aiChat("ai.promo_video",
        "คุณคือนักเขียนคอนเทนต์ขายของออนไลน์ภาษาไทย ตอบเป็น JSON ตามรูปแบบที่ขอเท่านั้น",
        [{ type: "text", text: [
          brandLine, "",
          "คลิปโปรโมทนี้มีข้อความบนจอ:", textsBlock(b.texts), "",
          "สินค้าในคลิป:", itemsBlock(b.items), "",
          extra ? `ผู้ใช้ขอเพิ่ม: ${extra}` : "",
          "ทำ: 1) หัวข้อบนจอ 5 แบบ (ต่างแนวกัน) (≤ 22 ตัวอักษร ดึงดูด ไม่ใช้อีโมจิ) 2) แคปชันโพสต์ 3-6 บรรทัด (ใช้อีโมจิได้พอดี · มีชวนกดสั่ง) 3) แฮชแท็ก 5-10 อัน",
          "ห้ามแต่งราคา/ส่วนลดที่ไม่มีในข้อมูล",
          "ตอบ JSON: {\"headlines\":[\"\",\"\",\"\",\"\",\"\"],\"caption\":\"\",\"hashtags\":[\"#...\"]}",
        ].filter(Boolean).join("\n") }], 900, undefined, { request, place: "caption" });
      return NextResponse.json({ data: out, error: null });
    }

    if (mode === "check") {
      const frames = (Array.isArray(b.frames) ? b.frames : []).filter((f): f is string => typeof f === "string" && f.startsWith("data:image/jpeg;base64,") && f.length < 600_000).slice(0, 4);
      if (!frames.length) return bad("ไม่มีภาพจากคลิปให้ตรวจ");
      const local = (Array.isArray(b.local) ? b.local : []).map((x) => str(x, 160)).filter(Boolean).slice(0, 12);
      const out = await aiChat("ai.promo_video",
        "คุณคือผู้ตรวจคุณภาพคลิปโฆษณาก่อนโพสต์ ดูภาพเฟรมจากคลิปแล้วหาปัญหาที่คนดูจะเห็น ตอบเป็น JSON ตามรูปแบบที่ขอเท่านั้น",
        [{ type: "text", text: [
          brandLine, "",
          "ข้อความที่ตั้งใจใส่:", textsBlock(b.texts), "",
          "สินค้า:", itemsBlock(b.items), "",
          local.length ? `ระบบตรวจเจอแล้ว (ไม่ต้องพูดซ้ำ): ${local.join(" · ")}` : "",
          "ตรวจจากภาพ: ตัวสะกดผิด · ข้อความชนกัน/ทับสินค้า/อ่านยาก (สีกลืนพื้น) · สินค้าถูกตัดขอบ/เล็กเกิน · ราคาโปรมากกว่าราคาเดิม · ข้อความไม่ตรงโทนแบรนด์",
          "ภาพเรียงตามเวลาในคลิป (ภาพที่ 1 = ต้นคลิป) · ไม่เจอปัญหา = issues ว่าง",
          "level: block = ควรแก้ก่อนโพสต์ · warn = แนะนำ · ตอบ JSON: {\"issues\":[{\"level\":\"block|warn\",\"text\":\"ปัญหา + วิธีแก้ สั้น ๆ\",\"frame\":1}],\"summary\":\"สรุป 1 บรรทัด\"}",
        ].filter(Boolean).join("\n") }, ...imageParts(frames, "low")], 900, undefined, { request, place: "check" });
      return NextResponse.json({ data: out, error: null });
    }
  } catch (e) {
    return bad((e as Error).message || "AI ตอบไม่สำเร็จ ลองใหม่อีกครั้ง", 502);
  }
  return bad("ไม่รู้จักคำสั่งนี้");
}
