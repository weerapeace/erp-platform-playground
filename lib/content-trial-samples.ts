/**
 * ข้อความตัวอย่างของโหมดทดลองปฏิทินคอนเทนต์ (ไม่เรียก AI · ไม่เสียเงิน) — docs/content-trial.md
 *   sampleMassRows()   แผน Mass ตัวอย่าง ตามวัน/ความถี่/แพลตฟอร์ม/แนว ที่ตั้งไว้จริง (ข้ามวันที่ไม่ลง)
 *   sampleDayIdeas()   ไอเดียรายวันตัวอย่าง ช่องละ 3 แบบ (รายละเอียดของวันในแผน Mass)
 *   sampleCaption()    แคปชั่นตัวอย่าง
 *   sampleIdeas()      ไอเดียตัวอย่าง (การ์ดชมพู)
 * ⚠️ pure ล้วน ห้าม import อะไรที่แตะเครือข่าย
 */
import { MASS_AI_MAX_ROWS, addDaysKey, countForPlan, normFreq, normSkipDays, openDays, type FixedPost, type MassRawRow } from "@/lib/marketing/mass-plan";
import { activeLinks, pieceUnits } from "@/lib/marketing/mass-links";
import { IDEAS_PER_SLOT, applyFixed, fillEmptyDays, type IdeaAsk, type IdeaProduct } from "@/lib/marketing/mass-ideas";
import type { PieceAsk } from "@/lib/marketing/mass-pieces";

type Topic = { title: string; pillar: string; idea: string; body: string };
const TOPICS: Topic[] = [
  { title: "แนะนำรุ่นเด่นประจำสัปดาห์", pillar: "สินค้า", idea: "รูปสินค้าเดี่ยวพื้นหลังเรียบ เห็นทรงเต็มใบ", body: "รุ่นเด่นของสัปดาห์นี้ ใช้ได้ทั้งวันทำงานและวันหยุด\nช่องเยอะ หยิบของง่าย น้ำหนักเบา" },
  { title: "เคล็ดลับดูแลให้ใช้ได้นาน", pillar: "ความรู้", idea: "ภาพขั้นตอนเช็ดทำความสะอาด 3 ช่อง", body: "ดูแลง่าย ๆ 3 ข้อ\n1. เช็ดด้วยผ้าหมาด\n2. ผึ่งในที่ร่ม\n3. ใส่กระดาษให้คงทรงก่อนเก็บ" },
  { title: "รีวิวจากลูกค้าจริง", pillar: "รีวิว", idea: "รูปลูกค้าถือสินค้า พร้อมข้อความรีวิวสั้น ๆ", body: "ขอบคุณรีวิวน่ารัก ๆ จากลูกค้า\nใครใช้อยู่ มาเล่าให้ฟังหน่อยว่าชอบตรงไหน" },
  { title: "เบื้องหลังงานเย็บทีละฝีเข็ม", pillar: "เบื้องหลัง", idea: "คลิปสั้นมือช่างกำลังเย็บ", body: "กว่าจะเป็นหนึ่งใบ ผ่านมือช่างหลายขั้นตอน\nวันนี้พามาดูช่วงเย็บตะเข็บขอบ" },
  { title: "จัดของลงกระเป๋าใบเดียว", pillar: "ไลฟ์สไตล์", idea: "ภาพวางของรอบกระเป๋าแบบมองจากด้านบน", body: "ของที่ต้องพกทุกวัน ใส่ใบเดียวพอไหม\nมาดูวิธีจัดให้หยิบง่ายไม่รื้อทั้งใบ" },
  { title: "ชวนโหวตสีที่ชอบ", pillar: "ชวนคุย", idea: "ภาพเทียบ 2 สี ซ้ายขวา", body: "ทีมไหนกันบ้าง ซ้ายหรือขวา\nคอมเมนต์บอกได้เลย" },
  { title: "จับคู่กับชุดทำงาน 3 ลุค", pillar: "ไลฟ์สไตล์", idea: "ภาพนายแบบหรือนางแบบ 3 ชุด", body: "ใบเดียว 3 ลุค ใส่ได้ตั้งแต่ประชุมเช้าถึงนัดเย็น" },
  { title: "ตอบคำถามที่เจอบ่อย", pillar: "ความรู้", idea: "ภาพข้อความถามตอบ 3 ข้อ", body: "รวมคำถามที่ลูกค้าถามบ่อย\nขนาดเท่าไหร่ ใส่โน้ตบุ๊กได้ไหม และดูแลอย่างไร" },
];
const TIMES = ["10:00", "12:00", "18:00", "20:00", "08:30", "15:00"];
export const SAMPLE_NOTE = "(ข้อความตัวอย่าง โหมดทดลอง)";
export const SAMPLE_TAGS = ["#ตัวอย่าง", "#โหมดทดลอง"];

const SHORT = new Set(["instagram", "tiktok", "tiktok_shop", "x", "threads"]);
/** แคปชั่นตัวอย่างของแพลตฟอร์ม · variant = แบบที่เท่าไหร่ (0,1,2) */
export function sampleCaption(platform: string, title: string, variant = 0): string {
  const topic = TOPICS.find((x) => title.startsWith(x.title));
  const body = topic?.body ?? "เล่าจุดเด่น 1-2 ข้อ แล้วชวนให้ลูกค้าทักมาถาม";
  const open = [title, `วันนี้มีเรื่องมาเล่า: ${title}`, `${title} ดูให้จบแล้วบอกเราหน่อย`][variant % 3];
  const lines = SHORT.has(platform) ? [open, body.split("\n")[0]] : [open, body];
  return [...lines, SAMPLE_NOTE].join("\n");
}

const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim()) : []);

export type SamplePlan = { rows: MassRawRow[]; posts: number; warnings: string[] };
/** แผนตัวอย่างจากค่าที่ตั้งในป๊อป Mass · productCodes = รหัสสินค้าที่เลือก · photos = จำนวนรูปในแผ่นรวม */
export function sampleMassRows(body: Record<string, unknown>, opts: { productCodes?: string[]; photos?: number; trends?: string[]; pieces?: PieceAsk[]; links?: string[][]; fixed?: FixedPost[] } = {}): SamplePlan | { error: string } {
  const start = String(body.start ?? ""), end = String(body.end ?? "");
  const platforms = strs(body.platforms);
  if (!platforms.length) return { error: "เลือกแพลตฟอร์มอย่างน้อย 1 ที่" };
  const skip = { days: new Set(normSkipDays(body.skip_days, start, end)), mode: body.skip_mode === "drop" ? "drop" as const : "move" as const };
  const days = openDays(start, end, skip.days);
  if (!days.length) return { error: "ไม่มีวันที่ลงได้ในช่วงนี้" };
  const freq = (body.freq ?? {}) as Record<string, unknown>;
  // มีประเภทชิ้นงาน = นับ/ลงทีละประเภท (โพสต์ สตอรี่ แบนเนอร์) · ไม่มี = ทีละช่องทางแบบเดิม
  const asked = (opts.pieces ?? []).filter((x) => platforms.includes(x.platform));
  const counts: { p: string; n: number; piece?: PieceAsk }[] = asked.length
    ? asked.map((x) => ({ p: x.platform, piece: x, n: countForPlan(x.freq, start, end, skip) })).filter((x) => x.n > 0)
    : platforms.map((p) => ({ p, n: countForPlan(normFreq(freq[p]) ?? { n: 3, unit: "week" }, start, end, skip) })).filter((x) => x.n > 0);
  const total = counts.reduce((n, x) => n + x.n, 0);
  if (total > MASS_AI_MAX_ROWS) return { error: `รวม ${total} โพสต์ เกินที่ร่างได้ต่อครั้ง (${MASS_AI_MAX_ROWS}) — ลดความถี่หรือช่วงวัน` };
  const pillars = strs(body.pillars), codes = opts.productCodes ?? [], trends = opts.trends ?? [];
  const rows: MassRawRow[] = [];
  type Draft = { date: string; time: string; title: string; idea: string; products: string[]; pieces: string[]; units: { p: string; piece?: PieceAsk }[]; i: number };
  let drafts: Draft[] = [];

  /** กระจาย n ใบให้ทั่ววันที่ลงได้ · วันเดียวหลายใบ = คนละเวลา */
  const spread = (n: number, shift = 0) => {
    const used = new Map<string, number>();
    return Array.from({ length: n }, (_, i) => {
      const date = days[Math.min(days.length - 1, Math.floor(((i + 0.5) * days.length) / n))];
      const k = used.get(date) ?? 0; used.set(date, k + 1);
      return { date, time: TIMES[(k + shift) % TIMES.length] };
    });
  };
  const push = (slot: { date: string; time: string }, units: { p: string; piece?: PieceAsk }[], i: number) => {
    const tp = TOPICS[i % TOPICS.length];
    const round = Math.floor(i / TOPICS.length);
    const title = round ? `${tp.title} (${round + 1})` : tp.title;
    drafts.push({ ...slot, title, idea: tp.idea, products: codes.length ? [codes[i % codes.length]] : [], pieces: units.flatMap((x) => (x.piece ? [x.piece.id] : [])), units, i });
  };
  const emit = ({ date, time, title, idea, products, units, i }: Draft) => {
    for (const { p: platform, piece } of units) rows.push({
      line: rows.length + 1, date, time, platform, title, ...(piece ? { piece: piece.name } : {}),
      pillar: pillars.length ? pillars[i % pillars.length] : "", ...(piece && (piece.kind === "story" || piece.kind === "banner")
        ? { caption: "", hashtags: "", idea: piece.kind === "story" ? `แนวตั้ง: ${idea}` : `แบนเนอร์ ${title} พร้อมข้อความสั้นบนภาพ` }
        : { caption: sampleCaption(platform, title), hashtags: SAMPLE_TAGS.join(" "), idea }),
      ...(products.length ? { product: products.join(", ") } : {}),
      ...(trends.length && i % 4 === 0 ? { trend: trends[(i / 4) % trends.length] } : {}),
      ...(opts.photos ? { photo: `R${String((i % opts.photos) + 1).padStart(2, "0")}` } : {}),
    });
  };

  if (activeLinks(asked, opts.links).length) {
    // เชื่อมไว้ = ใบเดียวลงครบทุกช่องทางของกลุ่ม · ที่ไม่เชื่อม = คนละเรื่อง
    let i = 0;
    pieceUnits(asked, opts.links).forEach((u, ui) => spread(countForPlan(u.pieces[0].freq, start, end, skip), ui).forEach((slot) => push(slot, u.pieces.map((x) => ({ p: x.platform, piece: x })), i++)));
  } else if (body.share) {
    // เนื้อหาชุดเดียวลงหลายที่: ใบที่ i ลงแพลตฟอร์มที่ยังต้องการใบ (กระจายเท่า ๆ กัน)
    const max = Math.max(0, ...counts.map((x) => x.n));
    spread(max).forEach((slot, i) => push(slot, counts.filter((x) => Math.floor(((i + 1) * x.n) / max) > Math.floor((i * x.n) / max)), i));
  } else {
    let i = 0;
    counts.forEach((x, pi) => spread(x.n, pi).forEach((slot) => push(slot, [x], i++)));
  }
  // ไอเดียที่เลือกไว้ในรายละเอียดของวัน ต้องอยู่ในแผนครบ (กติกาเดียวกับ AI จริง)
  const byId = new Map(asked.map((x) => [x.id, x]));
  const fixed = (opts.fixed ?? []).map((f) => ({ ...f, pieces: f.pieces.filter((id) => byId.has(id)) })).filter((f) => f.pieces.length);
  const unitsOf = (ids: string[]) => ids.map((id) => ({ p: byId.get(id)!.platform, piece: byId.get(id)! }));
  drafts = applyFixed(drafts, fixed, (f) => ({ date: f.date, time: TIMES[0], title: f.title, idea: f.idea, products: [], pieces: f.pieces, units: unitsOf(f.pieces), i: 0 }), (x, ids) => ({ ...x, pieces: ids, units: unitsOf(ids) }));
  const chosen = new Set(fixed.map((f) => `${f.date}|${f.title}`)), story = (x: Draft) => x.units.length > 0 && x.units.every((u) => u.piece?.kind === "story");
  drafts = [...fillEmptyDays(drafts.filter((x) => !story(x)), days, { movable: (x) => !chosen.has(`${x.date}|${x.title}`), kindOf: (x) => x.pieces.join() }), ...drafts.filter(story)];
  drafts.forEach(emit);
  rows.sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  rows.forEach((r, i) => { r.line = i + 1; });
  return { rows, posts: drafts.length, warnings: ["นี่คือแผนตัวอย่างจากระบบ ไม่ได้เรียก AI จริง (฿0) — ใช้ฝึกตรวจและแก้ได้เหมือนของจริง"] };
}

/** ไอเดียรายวันตัวอย่าง: ช่องละ 3 แบบ ไม่ซ้ำหัวข้อในชุด · เหตุผลบอกชัดว่าเป็นตัวอย่าง */
export function sampleDayIdeas(asks: IdeaAsk[], taken: string[] = [], products: IdeaProduct[] = []): { slot: string; title: string; idea: string; reason: string; product: IdeaProduct | null }[] {
  const used = new Set(taken);
  let n = 0;
  return asks.flatMap((a) => Array.from({ length: IDEAS_PER_SLOT }, (_, k) => {
    const own = a.products[k % Math.max(1, a.products.length)] ?? null, product = own ?? (k === 0 && products.length ? products[n % products.length] : null);
    let title = "", tp = TOPICS[0];
    do { tp = TOPICS[n % TOPICS.length]; const round = Math.floor(n / TOPICS.length); title = `${tp.title}${own ? ` ${own.code}` : ""}${round ? ` (${round + 1})` : ""}`; n++; } while (used.has(title));
    used.add(title);
    const why = own ? `ทีมเลือก ${own.code} ไว้สำหรับวันนี้` : product ? `${product.code} อยู่ในสินค้าที่เลือกไว้` : ["ช่วงนี้ยังไม่มีโพสต์แนวนี้", "ลูกค้าถามเรื่องนี้บ่อย", "ถ่ายง่าย ใช้ของที่มีอยู่แล้ว"][k];
    return { slot: a.key, title, idea: tp.idea, reason: `${why} (เหตุผลตัวอย่าง)`, product };
  }));
}

/** ไอเดียตัวอย่าง n ใบ กระจายในเดือน (ตั้งแต่วันนี้ไป) */
export function sampleIdeas(month: string, today: string, n: number): { title: string; date: string; reason: string }[] {
  const last = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).toISOString().slice(0, 10);
  const from = `${month}-01` > today ? `${month}-01` : today;
  if (from > last) return [];
  const days = openDays(from, last);
  return Array.from({ length: n }, (_, i) => {
    const tp = TOPICS[i % TOPICS.length];
    return { title: i < TOPICS.length ? tp.title : `${tp.title} (${Math.floor(i / TOPICS.length) + 1})`, date: days[Math.min(days.length - 1, Math.floor(((i + 0.5) * days.length) / n))], reason: `ไอเดียตัวอย่างแนว${tp.pillar} · ${tp.idea}` };
  });
}

/** ชุดข้อมูลตัวอย่าง 8 โพสต์ (ปุ่ม "ใส่ข้อมูลตัวอย่าง") — มีครบทุกสถานะให้ฝึก */
export type SampleSeed = { title: string; date: string; time: string; platforms: string[]; caption: boolean; status: "draft" | "ready"; posted?: boolean; queued?: boolean; failed?: boolean; plan?: boolean; brief: string };
export function sampleSeeds(today: string): SampleSeed[] {
  const s = (i: number, d: number, time: string, platforms: string[], x: Partial<SampleSeed> = {}): SampleSeed => ({
    title: TOPICS[i].title, brief: TOPICS[i].idea, date: addDaysKey(today, d), time, platforms, caption: true, status: "draft", ...x,
  });
  return [
    s(0, 0, "10:00", ["facebook", "instagram"], { status: "ready", posted: true }),
    s(1, 1, "12:00", ["facebook"], { status: "ready", queued: true }),
    s(2, 2, "18:00", ["facebook", "instagram"], { status: "ready" }),
    s(3, 3, "10:00", ["instagram"], { status: "ready", failed: true }),
    s(4, 4, "18:00", ["facebook", "instagram"], { caption: false }),
    s(5, 6, "20:00", ["facebook"], { caption: false }),
    s(6, 8, "12:00", ["instagram"]),
    s(7, 10, "10:00", ["facebook", "instagram"], { plan: true, caption: false }),
  ];
}
