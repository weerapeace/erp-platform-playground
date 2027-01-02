/**
 * /api/ai/mass-plan — ให้ AI ในระบบร่างแผนโพสต์ทั้งช่วง (ปุ่ม "ให้ AI ร่างเลย" ในป๊อปวางแผนแบบ Mass ของปฏิทินคอนเทนต์)
 *   POST { brand_id, start, end, platforms[], freq: { [code]: { n, unit: week|month } }, share?, links?[][] (ประเภทที่เชื่อมเป็นโพสต์เดียวกัน), pillars[], campaign?, extra?, tone?, recommended_times?,
 *          product_ids?[] (Parent SKU ที่เลือกจาก SKU การตลาด), skip_days?[] (วันที่ไม่ลง YYYY-MM-DD), skip_mode?: move|drop,
 *          trend_ids?[] (บอร์ดเทรนด์ที่เลือก · ไม่ส่ง = เลือกให้ตามช่วงวัน),
 *          fixed?[] (โพสต์ที่ทีมเลือกไอเดียไว้ในรายละเอียดของวัน — มีครบแน่นอน ตรงวันและหัวข้อ ไม่พึ่ง AI อย่างเดียว) }
 *     (per_week ตัวเลขเดียวแบบเดิมยังรับ — ใช้กับทุกแพลตฟอร์มที่ไม่ได้ส่ง freq)
 *     → { rows: MassRawRow[] (1 แถว = 1 โพสต์ × 1 แพลตฟอร์ม), posts, model, warnings[] }
 *   ผลลัพธ์ยังไม่บันทึก — ป๊อปเอาไปเข้าหน้าตรวจชุดเดียวกับ "วางคำตอบจาก AI ภายนอก" แล้วผู้ใช้กดลงเอง
 *
 * ยิง 2 จังหวะให้เร็ว + เรื่องตรงกันข้ามแพลตฟอร์ม:
 *   1) วางตาราง (วัน/เวลา/หัวข้อ/แนว/แพลตฟอร์ม/ไอเดีย) ครั้งเดียว — ข้อความสั้น
 *   2) เขียนแคปชั่น "ทีละแพลตฟอร์มพร้อมกัน" (แต่ละที่เขียนต่างกัน) — ข้ามแพลตฟอร์มที่ตั้งว่าไม่ใช้แคปชั่น
 * ไม่ส่งรูป → ถูก (≈ 1–3 บาท/ครั้ง ตามจำนวนโพสต์ ด้วยรุ่น gpt-4.1-mini ที่ตั้งไว้) · prompt เพิ่มเติมตั้งได้ที่ทะเบียน prompt key "mass_plan"
 * บริบทเพิ่ม (ฝั่งเซิร์ฟเวอร์โหลดเอง): การ์ดรู้จักแบรนด์ + สินค้าเด่นตอนนี้ · เทรนด์จากบอร์ด 🔥 (AI ในระบบค้นเว็บเองไม่ได้)
 * สิทธิ์: tasks.create + ai.caption (มีค่าใช้จ่ายต่อครั้ง) · audit ai_mass_plan
 */
import { NextRequest, NextResponse } from "next/server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { writeAudit } from "@/lib/audit";
import { normalizeHashtags, openAiKey, productDetailModel } from "@/lib/ai-caption";
import { aiChat } from "@/lib/paid-services-server";
import { loadMassBrief } from "@/lib/marketing/mass-brief-server";
import { applyFixed, fillEmptyDays } from "@/lib/marketing/mass-ideas";
import { pieceUnits, type PieceUnit } from "@/lib/marketing/mass-links";
import {
  briefCount, buildMassPlanContext, countForPlan, isRealDate, moveOffSkipDays, openDays, normTime, platformRule, thaiDateLabel,
  MASS_AI_MAX_ROWS, parsePhotoRefs, photoRef, type MassRawRow,
} from "@/lib/marketing/mass-plan";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 300;

const MAX_ROWS = MASS_AI_MAX_ROWS;

// ไอเดียรูป/คลิปใช้ร่วมทุกแพลตฟอร์มของโพสต์ (จังหวะแรกตอบสั้น = เร็ว ไม่โดนตัดกลางทางตอนเลือกหลายแพลตฟอร์ม)
type PlanPost = { date: string; time: string; title: string; pillar: string; platforms: string[]; pieces: string[]; idea: string; trend: string; products: string[]; photos: string[] };
const str = (v: unknown, n = 2000) => (typeof v === "string" ? v.trim().slice(0, n) : "");

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.create"); if (denied) return denied;
  if (!(await apiCan(request, "ai.caption")))
    return NextResponse.json({ error: "คุณยังไม่ได้รับสิทธิ์ใช้ AI (ai.caption) — ใช้ปุ่ม \"ขอ prompt\" ไปถาม AI เองได้ หรือขอสิทธิ์จากผู้ดูแลระบบ" }, { status: 401 });
  if (!openAiKey())
    return NextResponse.json({ error: "ยังไม่ได้ตั้งค่า AI — ผู้ดูแลต้องใส่ค่า OPENAI_API_KEY ใน Vercel แล้ว redeploy" }, { status: 400 });

  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const loaded = await loadMassBrief(admin, body);
  if ("error" in loaded) return NextResponse.json({ error: loaded.error }, { status: 400 });
  const { brandId, today, start, end, skipDays, freq, share, links, pieceFreqs, products, platforms, photoN, brief } = loaded;
  const units = new Map<string, PieceUnit>(links.length ? pieceUnits(brief.pieces ?? [], links).flatMap((u) => u.pieces.map((x) => [x.id, u] as const)) : []);
  const pieceById = new Map((brief.pieces ?? []).map((x) => [x.id, x]));
  const totalRows = platforms.reduce((sum, p) => sum + briefCount(brief, p.code), 0);
  if (totalRows > MAX_ROWS) return NextResponse.json({ error: `ขอเยอะเกินไปสำหรับครั้งเดียว (≈ ${totalRows} โพสต์รวมทุกแพลตฟอร์ม · AI ร่างได้ครั้งละไม่เกิน ${MAX_ROWS}) — ลดความถี่หรือช่วงวัน หรือใช้ปุ่ม "ขอ prompt" แทน` }, { status: 400 });
  const model = await productDetailModel();
  const context = buildMassPlanContext(brief).join("\n");
  const codes = platforms.map((p) => `${p.code} = ${p.label}`).join(", ");
  const warnings: string[] = [];

  // ── จังหวะ 1: วางตาราง ──
  let plan: PlanPost[] = [];
  try {
    const out = await aiChat("ai.mass_plan", 
      "คุณคือนักวางแผนคอนเทนต์โซเชียลมีเดียมืออาชีพ ตอบเป็น JSON ตามรูปแบบที่ขอเท่านั้น",
      [{ type: "text", text: [
        context, "",
        `วันนี้คือ ${thaiDateLabel(today)} — วางตารางโพสต์ในช่วง ${start} ถึง ${end} (ยังไม่ต้องเขียนแคปชั่น)`,
        `ตอบ JSON: {"posts":[{"date":"YYYY-MM-DD","time":"HH:MM","title":"หัวข้อสั้น","pillar":"ชื่อแนวจากรายการ","platforms":["code"],"idea":"ไอเดียรูป/คลิปสั้น ๆ 1 บรรทัด"${brief.trends?.length ? ',"trend":"ชื่อเทรนด์จากรายการที่ใช้ (ไม่ใช้ = เว้นว่าง)"' : ""}${products.length ? ',"products":["รหัสสินค้าจากรายการที่โพสต์นี้พูดถึง"]' : ""}${photoN ? ',"photos":["เลขรูปที่ใช้ เช่น R01"]' : ""}}]}`,
        `- code ที่ใช้ได้: ${codes}`,
        ...(units.size ? [`- ทุกรายการต้องมี "pieces":["รหัสชิ้นงาน"] รายการละ 1 รหัสเท่านั้น (ระบบลงทุกช่องทางของรหัสนั้นเป็นโพสต์เดียวให้เอง) รหัสที่ใช้ได้และจำนวนรายการที่ต้องมี: ${[...new Set(units.values())].map((u) => `${u.id} = ${u.pieces.map((x) => `${x.platform} ${x.name}`).join(" + ")} → ${countForPlan(u.pieces[0].freq, start, end, { days: new Set(skipDays), mode: brief.skipMode ?? "move" })} รายการ`).join(", ")}`] : pieceById.size ? [`- ทุกรายการต้องมี "pieces":["รหัสชิ้นงาน"] บอกว่าลงเป็นชิ้นงานอะไร (รหัสของช่องทางที่อยู่ใน platforms เท่านั้น · โพสต์กับ Story ของเรื่องเดียวกันอยู่รายการเดียวกันได้) รหัสที่ใช้ได้: ${[...pieceById.values()].map((x) => `${x.id} = ${x.platform} ${x.name}`).join(", ")}`] : []),
        "- จำนวนโพสต์ของแต่ละแพลตฟอร์มให้ใกล้ตัวเลข ≈ ที่ระบุด้านบน กระจายทั้งช่วง ไม่กองวันเดียว · ลงวันสำคัญให้รับกัน",
        ...(skipDays.length ? [`- ห้ามใช้ date เหล่านี้เด็ดขาด (ทีมตั้งว่าไม่ลง): ${skipDays.join(", ")}`] : []),
        units.size
          ? "- แต่ละรายการเป็นคนละเรื่อง ห้ามใช้หัวข้อซ้ำกัน"
          : share
          ? "- เรื่องเดียวกันที่ลงหลายแพลตฟอร์มในวัน-เวลาเดียวกัน ให้เป็นรายการเดียว (platforms หลายตัว)"
          : "- 1 รายการ = 1 แพลตฟอร์ม (platforms มีตัวเดียว) และห้ามใช้หัวข้อซ้ำข้ามแพลตฟอร์ม",
      ].join("\n") }],
      Math.min(12000, 800 + totalRows * 60), model, { request },
    );
    const valid = new Set(platforms.map((p) => p.code));
    plan = (Array.isArray(out.posts) ? out.posts : []).map((x): PlanPost | null => {
      const o = (x ?? {}) as Record<string, unknown>;
      const date = str(o.date, 10);
      const pieces = [...new Set((Array.isArray(o.pieces) ? o.pieces : []).map(String).filter((id) => pieceById.has(id)))];
      const plats = [...(Array.isArray(o.platforms) ? o.platforms : []).map(String), ...pieces.map((id) => pieceById.get(id)!.platform)].filter((c) => valid.has(c));
      if (!isRealDate(date) || date < start || date > end || !plats.length || !str(o.title)) return null;
      const codes = (Array.isArray(o.products) ? o.products : []).map((c) => str(c, 60)).filter((c) => products.some((x) => x.code.toLowerCase() === c.toLowerCase()));
      return { date, time: normTime(str(o.time, 8)) || "10:00", title: str(o.title, 120), pillar: str(o.pillar, 60), platforms: [...new Set(plats)], pieces, idea: str(o.idea, 300), trend: str(o.trend, 120), products: [...new Set(codes)],
        photos: parsePhotoRefs((Array.isArray(o.photos) ? o.photos : []).map(String).join(","), photoN).map(photoRef) };
    }).filter((p): p is PlanPost => !!p).flatMap((p) => {
      const mine = [...new Set(p.pieces.map((id) => units.get(id)).filter((u): u is PieceUnit => !!u))];
      return mine.length ? mine.map((u) => ({ ...p, pieces: u.pieces.map((x) => x.id), platforms: u.pieces.map((x) => x.platform) })) : [p];
    }).slice(0, MAX_ROWS);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
  if (!plan.length) return NextResponse.json({ error: "AI ตอบกลับมาไม่มีโพสต์ที่ใช้ได้ — ลองกดอีกครั้ง หรือใช้ปุ่ม \"ขอ prompt\" แทน" }, { status: 502 });

  // AI ไม่ทำตามวันที่ไม่ลง = ย้ายให้เอง (ไม่พึ่งคำสั่งใน prompt อย่างเดียว) — ก่อนเขียนแคปชั่น เพื่อให้แคปชั่นอิงวันจริง
  if (skipDays.length) {
    const m = moveOffSkipDays(plan, { start, end, skip: new Set(skipDays) });
    plan = m.items;
    if (m.moved) warnings.push(`AI วางโพสต์ตรงวันที่ตั้งไม่ลง ${m.moved} โพสต์ — ย้ายไปวันที่ลงได้ใกล้สุดให้แล้ว`);
  }

  // ไอเดียที่ทีมเลือกไว้ต้องมีครบ ตรงวันและหัวข้อ — ก่อนเขียนแคปชั่น แคปชั่นจะได้ตรงเรื่อง
  const platformsOf = (ids: string[]) => [...new Set(ids.map((id) => pieceById.get(id)!.platform))];
  if (brief.fixed?.length) plan = applyFixed(plan, brief.fixed, (f): PlanPost => ({
    date: f.date, time: "10:00", title: f.title || f.idea.split("\n")[0].slice(0, 80) || "ไอเดียของทีม", pillar: "", pieces: f.pieces, platforms: platformsOf(f.pieces), idea: f.idea, trend: "", products: [], photos: [],
  }), (x, ids) => ({ ...x, pieces: ids, platforms: platformsOf(ids) }));

  // ไม่ให้มีวันว่างทั้งที่บางวันมีหลายโพสต์ — ไม่แตะที่ทีมเลือกไว้ โพสต์ตามเทรนด์/วันสำคัญ และสตอรี่
  {
    const story = (x: PlanPost) => x.pieces.length > 0 && x.pieces.every((id) => pieceById.get(id)?.kind === "story");
    const keep = new Set([...brief.specialDays.map((d) => d.date)]), chosenKey = new Set((brief.fixed ?? []).map((f) => `${f.date}|${[...f.pieces].sort().join()}`));
    plan = [...fillEmptyDays(plan.filter((x) => !story(x)), openDays(start < today ? today : start, end, new Set(skipDays)), {
      movable: (x) => !x.trend && !keep.has(x.date) && !chosenKey.has(`${x.date}|${[...x.pieces].sort().join()}`), kindOf: (x) => x.pieces.join() || x.platforms.join(),
    }), ...plan.filter(story)];
  }

  // ── จังหวะ 2: เขียนแคปชั่นทีละแพลตฟอร์มพร้อมกัน ──
  const captions = new Map<string, { caption: string; hashtags: string }>();   // `${index}|${code}`
  let calls = 1;
  await Promise.all(platforms.filter((p) => p.useCaption).map(async (p) => {
    // ใบที่ช่องทางนี้มีแต่ Story/แบนเนอร์ ไม่ต้องเขียนแคปชั่น
    const needs = (post: PlanPost) => { const own = post.pieces.map((id) => pieceById.get(id)!).filter((x) => x.platform === p.code); return !own.length || own.some((x) => x.kind !== "story" && x.kind !== "banner"); };
    const mine = plan.map((post, i) => ({ post, i })).filter(({ post }) => post.platforms.includes(p.code) && needs(post));
    if (!mine.length) return;
    calls++;
    try {
      const out = await aiChat("ai.mass_plan", 
        "คุณคือนักเขียนแคปชั่นโซเชียลมีเดียมืออาชีพ ตอบเป็น JSON ตามรูปแบบที่ขอเท่านั้น",
        [{ type: "text", text: [
          buildMassPlanContext(brief, [p]).join("\n"), "",
          `เขียนแคปชั่น ${p.label} ให้แต่ละโพสต์ (i = ลำดับ):`,
          ...mine.map(({ post, i }) => `${i}) ${thaiDateLabel(post.date)} · ${post.title}${post.pillar ? ` · แนว ${post.pillar}` : ""}${post.idea ? ` · ไอเดีย: ${post.idea}` : ""}${post.trend ? ` · เทรนด์: ${post.trend}` : ""}${post.products.length ? ` · สินค้า: ${post.products.join(", ")}` : ""}`),
          "", `วิธีเขียน ${p.label}: ${platformRule(p)}`,
          `ตอบ JSON: {"captions":[{"i":0,"caption":"ข้อความ (ขึ้นบรรทัดใหม่ได้)","hashtags":["#tag"]}]} · ไม่ต้องใส่แฮชแท็กในแคปชั่น${p.useHashtags ? "" : " · แพลตฟอร์มนี้ไม่ใช้แฮชแท็ก (hashtags = [])"}`,
        ].join("\n") }],
        Math.min(8000, 400 + mine.length * 280), model, { request },
      );
      for (const c of Array.isArray(out.captions) ? out.captions : []) {
        const o = (c ?? {}) as Record<string, unknown>;
        const i = Number(o.i);
        if (!Number.isInteger(i) || !plan[i]?.platforms.includes(p.code)) continue;
        captions.set(`${i}|${p.code}`, { caption: str(o.caption, 5000), hashtags: p.useHashtags ? normalizeHashtags(o.hashtags, 30).join(" ") : "" });
      }
    } catch (e) {
      warnings.push(`เขียนแคปชั่น ${p.label} ไม่สำเร็จ (${(e as Error).message}) — ลงเป็นร่างได้ แล้วให้ AI เขียนทีหลังในลิ้นชักคอนเทนต์`);
    }
  }));

  const rows: MassRawRow[] = plan.flatMap((post, i) => post.platforms.flatMap((code) => {
    const own = post.pieces.map((id) => pieceById.get(id)!).filter((x) => x.platform === code);
    return own.length ? own.map((x) => ({ code, piece: x.name, story: x.kind === "story" })) : [{ code, piece: "", story: false }];
  }).map(({ code, piece, story }) => {
    const c = story ? undefined : captions.get(`${i}|${code}`);
    return { piece, line: i + 1, date: post.date, time: post.time, platform: code, pillar: post.pillar, title: post.title, caption: c?.caption ?? "", hashtags: c?.hashtags ?? "", idea: post.idea, trend: post.trend, product: post.products.join(", "), photo: post.photos.join(", ") };
  }));

  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  await writeAudit(admin, {
    action: "ai_mass_plan", entityType: "creative_content", entityId: null, actorId: user?.id ?? null, actorName: user?.email ?? null,
    metadata: { brand_id: brandId, start, end, skip_days: skipDays, skip_mode: brief.skipMode, freq, pieces: pieceFreqs, share, links, brand_card: (brief.brandProfile?.length ?? 0) > 0, trends: brief.trends?.map((t) => t.title) ?? [], products: products.map((x) => x.code), platforms: platforms.map((p) => p.code), chosen_ideas: brief.fixed?.length ?? 0, posts: plan.length, rows: rows.length, calls, model, warnings },
  });
  return NextResponse.json({ rows, posts: plan.length, model, warnings, error: null });
}
