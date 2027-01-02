/**
 * รายละเอียดของวันในแผน Mass (เจ้าของเลือก 2027-01-02 แบบ A + ข้อเสนอ 1-5) · docs/marketing-content-plan.md
 *   ช่อง (slot) = โพสต์ 1 ใบที่จะลงในวันนั้น ตามจำนวนที่ตั้งไว้ (spreadSlots) — ใช้ตัวเดียวกันทั้งปฏิทินภาพรวม แผงรายละเอียดวัน และ AI
 *   ไอเดีย (idea)  = สิ่งที่ AI เสนอ ช่องละ 3 แบบ → ทีมกดเลือก · ที่ไม่ได้ใช้อยู่ในคลัง เอาไปใช้วันอื่นได้
 *   แผนของช่อง (SlotPlan) = ไอเดียที่เลือก + หัวข้อ + ไอเดียของเรา + รูป/ลิงก์อ้างอิง + สินค้า → ส่งเข้าร่างจริง (applyFixed / attachFixed)
 * ช่องที่มีข้อมูลแล้วยึดวันเดิมไว้ แม้แก้จำนวนหรือข้ามวันอื่น · หาที่ลงไม่ได้ = ข้อมูลยังอยู่ ไอเดียกลับเข้าคลัง
 * ⚠️ pure ล้วน · ใช้ได้ทั้งหน้าเว็บ เซิร์ฟเวอร์ และโหมดทดลอง
 */
import { tr } from "@/lib/lang";
import { thaiDateLabel, type FixedPost, type MassPost } from "@/lib/marketing/mass-plan";

export type IdeaProduct = { id: string; code: string; name: string };
/** home = ช่องที่ AI เสนอให้ · "" = อยู่ในคลัง */
export type DayIdea = { id: string; home: string; title: string; idea: string; reason: string; product?: IdeaProduct | null };
export type RefLink = { url: string; label?: string };
export type SlotPlan = {
  id: string; unit: string; date: string;
  pick: string | null; title: string; note: string;
  images: string[]; links: RefLink[]; products: IdeaProduct[];
  /** ทีมลากมาวางวันนี้เอง → ร่างจริงต้องลงวันนี้ แม้ยังไม่ได้เลือกเรื่อง */
  moved?: boolean;
};
export type MassIdeas = { ideas: DayIdea[]; slots: SlotPlan[] };
export const NO_IDEAS: MassIdeas = { ideas: [], slots: [] };

export const IDEAS_PER_SLOT = 3;
/** กดครั้งเดียวคิดได้กี่โพสต์ · เกิน = กดซ้ำ ระบบทำต่อเฉพาะที่ยังไม่มี */
export const IDEA_MAX_SLOTS = 60;
/** AI เรียกครั้งละกี่โพสต์ (คำตอบยาวเกิน = โดนตัด) */
export const IDEA_BATCH = 12;
export const SLOT_MAX_PRODUCTS = 5;
export const SLOT_MAX_REFS = 6;
const MAX_IDEAS = 800;

// ═══════════════ กระจายโพสต์ลงวัน ═══════════════
/** ids = ประเภทชิ้นงานทั้งหมดในหน่วย (เชื่อมกัน = หลายตัว) */
export type SlotUnit = { id: string; ids: string[]; count: number; kind?: string };
export type DaySlot = { key: string; unit: string; date: string; plan: SlotPlan | null };

/** ช่องนี้มีอะไรที่ทีมใส่ไว้ไหม */
export const slotFilled = (p: SlotPlan | null | undefined): boolean => !!p && (!!p.moved || !!p.pick || !!p.title.trim() || !!p.note.trim() || p.images.length > 0 || p.links.length > 0 || p.products.length > 0);
/** ช่องนี้รู้แล้วว่าจะทำเรื่องอะไร (เครื่องหมายถูกในปฏิทิน) */
export const slotDone = (p: SlotPlan | null | undefined): boolean => !!p && (!!p.pick || !!p.title.trim() || !!p.note.trim());

/**
 * วันของทุกหน่วยพร้อมกัน (เจ้าของสั่ง 2027-01-03: ไม่ให้มีวันว่าง + หลากหลาย): เรียงโพสต์ทุกประเภทตามจังหวะของตัวเอง แล้วแจกวันเท่า ๆ กัน
 * รวมแล้วมากกว่าจำนวนวัน = ทุกวันมีโพสต์ · วันเดียวไม่ซ้ำประเภทถ้าเลี่ยงได้ · คืน index วันต่อหน่วย
 */
export function spreadTogether(counts: number[], days: number): number[][] {
  const all = counts.flatMap((n, u) => Array.from({ length: days > 0 ? Math.max(0, n) : 0 }, (_, i) => ({ u, pos: ((i + ((0.5 + u * 0.618) % 1)) * days) / n, d: 0 }))).sort((a, b) => a.pos - b.pos || a.u - b.u);
  all.forEach((x, r) => { x.d = Math.min(days - 1, Math.floor(((r + 0.5) * days) / all.length)); });
  const has = (d: number, u: number) => all.filter((x) => x.d === d && x.u === u).length;
  for (const x of all) {
    if (has(x.d, x.u) < 2) continue;
    const y = all.filter((z) => z.u !== x.u && z.d !== x.d && !has(z.d, x.u) && !has(x.d, z.u)).sort((a, b) => Math.abs(a.d - x.d) - Math.abs(b.d - x.d))[0];
    if (y) [x.d, y.d] = [y.d, x.d];
  }
  return counts.map((_, u) => all.filter((x) => x.u === u).map((x) => x.d).sort((a, b) => a - b));
}
/** วันไหนยังว่าง ดึงโพสต์จากวันใกล้สุดที่มีตั้งแต่ 2 ใบมาใส่ · เลือกใบที่ไม่ซ้ำประเภทกับวันข้างเคียงก่อน · movable = ย้ายได้ไหม (ที่ทีมเลือกไว้ไม่ย้าย) */
export function fillEmptyDays<T extends { date: string }>(items: T[], open: string[], o: { movable: (x: T) => boolean; kindOf: (x: T) => string }): T[] {
  const out = [...items], on = (d: string) => out.filter((x) => x.date === d);
  open.forEach((day, di) => {
    if (on(day).length) return;
    const from = open.map((d, i) => ({ d, far: Math.abs(i - di) })).sort((a, b) => a.far - b.far).find(({ d }) => on(d).length > 1 && on(d).some(o.movable));
    if (!from) return;
    const near = [open[di - 1], open[di + 1]].filter((d) => d && d !== from.d).flatMap((d) => on(d).map(o.kindOf));
    const clash = (x: T) => near.filter((k) => k === o.kindOf(x)).length;
    const pick = on(from.d).filter(o.movable).sort((a, b) => clash(a) - clash(b))[0];
    out[out.indexOf(pick)] = { ...pick, date: day };
  });
  return out;
}

/** โพสต์ไหนตกวันไหน · open = วันที่ลงได้ · ช่องที่ยึดวันไว้แล้วอยู่ที่เดิม ที่เหลือกระจายเอง */
export function spreadSlots(units: SlotUnit[], open: string[], plans: SlotPlan[], range: { start: string; end: string }): DaySlot[] {
  const out: DaySlot[] = [], used = new Set(plans.map((p) => p.id)), openSet = new Set(open);
  const at = new Map(open.map((d, i) => [d, i]));
  // โพสต์กับสตอรี่กระจายแยกชุด — วันที่มีแต่สตอรี่ยังนับว่าไม่มีโพสต์
  const isStory = (u: SlotUnit) => u.kind === "story", base = new Map<string, number[]>();
  for (const g of [units.filter((u) => !isStory(u)), units.filter(isStory)]) spreadTogether(g.map((u) => u.count), open.length).forEach((d, i) => base.set(g[i].id, d));
  units.forEach((u) => {
    const free = [...(base.get(u.id) ?? [])];
    const take = (date: string) => {   // ใช้ที่ว่างที่ใกล้วันนี้ที่สุด
      const want = at.get(date) ?? open.filter((d) => d < date).length;
      let best = 0;
      free.forEach((x, i) => { if (Math.abs(x - want) < Math.abs(free[best] - want)) best = i; });
      return free.splice(best, 1)[0];
    };
    const mine = plans.filter((p) => u.ids.includes(p.unit) && p.date >= range.start && p.date <= range.end)
      .sort((a, b) => Number(slotFilled(b)) - Number(slotFilled(a)) || a.date.localeCompare(b.date) || a.id.localeCompare(b.id)).slice(0, free.length);
    const stay = mine.filter((p) => openSet.has(p.date)), move = mine.filter((p) => !openSet.has(p.date));
    for (const p of stay) { take(p.date); out.push({ key: p.id, unit: u.id, date: p.date, plan: p }); }
    for (const p of move) out.push({ key: p.id, unit: u.id, date: open[take(p.date)], plan: p });
    for (const i of free) out.push({ key: "", unit: u.id, date: open[i], plan: null });
  });
  const story = new Set(units.filter(isStory).map((u) => u.id));
  const even = [false, true].flatMap((st) => fillEmptyDays(out.filter((x) => story.has(x.unit) === st), open, { movable: (x) => !x.plan, kindOf: (x) => x.unit }));
  for (const x of even) if (!x.plan) {
    let k = 0;
    while (used.has(`${x.unit}|${x.date}|${k}`)) k++;
    x.key = `${x.unit}|${x.date}|${k}`; used.add(x.key);
  }
  const rank = new Map(units.map((u, i) => [u.id, i]));
  return even.sort((a, b) => a.date.localeCompare(b.date) || rank.get(a.unit)! - rank.get(b.unit)! || a.key.localeCompare(b.key));
}

// ═══════════════ แก้แผนของช่อง ═══════════════
const blank = (s: Pick<DaySlot, "key" | "unit" | "date">): SlotPlan => ({ id: s.key, unit: s.unit, date: s.date, pick: null, title: "", note: "", images: [], links: [], products: [] });
export function patchSlot(m: MassIdeas, s: Pick<DaySlot, "key" | "unit" | "date">, patch: Partial<Omit<SlotPlan, "id" | "unit">>): MassIdeas {
  const has = m.slots.some((p) => p.id === s.key);
  return { ...m, slots: has ? m.slots.map((p) => (p.id === s.key ? { ...p, ...patch } : p)) : [...m.slots, { ...blank(s), ...patch }] };
}
/**
 * ลากโพสต์ไปวันอื่น · ตรึงโพสต์อื่นไว้วันเดิมทั้งหมดด้วย ไม่งั้นพอย้ายใบเดียว ระบบกระจายใหม่แล้วใบอื่นขยับตาม
 * slots = ที่เห็นบนจอตอนนี้ · undo = เรียกซ้ำด้วยวันเดิม + moved เดิม
 */
export function moveSlot(m: MassIdeas, slots: DaySlot[], key: string, date: string, moved = true): MassIdeas {
  let next = m;
  for (const s of slots) if (!next.slots.some((p) => p.id === s.key)) next = patchSlot(next, s, {});
  const s = slots.find((x) => x.key === key);
  return s ? patchSlot(next, s, { date, moved }) : next;
}
export const ideaOf = (m: MassIdeas, id: string | null | undefined): DayIdea | null => (id ? m.ideas.find((x) => x.id === id) ?? null : null);
/** กดเลือกไอเดีย · กดอันเดิมซ้ำ = เลิกเลือก · หัวข้อเปลี่ยนตามไอเดีย เว้นแต่ทีมพิมพ์หัวข้อเองไว้ */
export function pickIdea(m: MassIdeas, s: Pick<DaySlot, "key" | "unit" | "date">, ideaId: string): MassIdeas {
  const cur = m.slots.find((p) => p.id === s.key) ?? blank(s);
  const old = ideaOf(m, cur.pick), next = cur.pick === ideaId ? null : ideaOf(m, ideaId);
  const auto = !cur.title.trim() || cur.title === old?.title;
  return patchSlot(m, s, { pick: next?.id ?? null, ...(auto ? { title: next?.title ?? "" } : {}) });
}
/** ไอเดียนี้ถูกใช้ในช่องไหนอยู่ (เฉพาะช่องที่ยังมีที่ลง) */
export const usedIn = (slots: DaySlot[], ideaId: string): DaySlot | null => slots.find((s) => s.plan?.pick === ideaId) ?? null;
/** ไอเดียที่ AI เสนอให้ช่องนี้ */
export const optionsOf = (m: MassIdeas, key: string): DayIdea[] => m.ideas.filter((x) => x.home === key);
/** คลัง: ไอเดียที่ยังไม่มีวันไหนใช้ · except = ไม่เอาตัวเลือกของช่องนี้ (โชว์อยู่แล้ว) */
export const ideaPool = (m: MassIdeas, slots: DaySlot[], except?: string): DayIdea[] => {
  const used = new Set(slots.map((s) => s.plan?.pick).filter(Boolean));
  return m.ideas.filter((x) => !used.has(x.id) && (!except || x.home !== except));
};
export const removeIdea = (m: MassIdeas, id: string): MassIdeas => ({ ideas: m.ideas.filter((x) => x.id !== id), slots: m.slots.map((p) => (p.pick === id ? { ...p, pick: null } : p)) });
/** คืนไอเดียที่เพิ่งลบ (ปุ่มย้อนกลับ) — ไม่ทับของที่แก้ทีหลัง */
export function restoreIdeas(now: MassIdeas, before: MassIdeas): MassIdeas {
  const have = new Set(now.ideas.map((x) => x.id)), back = before.ideas.filter((x) => !have.has(x.id)), ids = new Set(back.map((x) => x.id));
  const pickOf = new Map(before.slots.filter((p) => p.pick && ids.has(p.pick)).map((p) => [p.id, p.pick]));
  return { ideas: [...now.ideas, ...back], slots: now.slots.map((p) => (!p.pick && pickOf.has(p.id) ? { ...p, pick: pickOf.get(p.id)! } : p)) };
}
/** ล้างไอเดียที่ยังไม่ได้เลือกทั้งหมด (ที่เลือกแล้วอยู่ครบ) */
export const clearUnused = (m: MassIdeas): MassIdeas => { const keep = new Set(m.slots.map((p) => p.pick)); return { ...m, ideas: m.ideas.filter((x) => keep.has(x.id)) }; };
/** เอาไอเดียใหม่ของช่องที่ขอเข้ามา · ของเดิมที่ยังไม่ได้เลือกของช่องนั้นย้ายเข้าคลัง ไม่หาย · ช่องยึดวันไว้ */
export function addIdeas(m: MassIdeas, slots: DaySlot[], got: (Omit<DayIdea, "id" | "home"> & { slot: string })[], newId: () => string): MassIdeas {
  const fresh = got.filter((x) => slots.some((s) => s.key === x.slot));
  const homes = new Set(fresh.map((x) => x.slot));
  let next: MassIdeas = { ...m, ideas: [
    ...m.ideas.map((x) => (homes.has(x.home) && !m.slots.some((p) => p.id === x.home && p.pick === x.id) ? { ...x, home: "" } : x)),
    ...fresh.map(({ slot, ...x }) => ({ ...x, id: newId(), home: slot })),
  ].slice(-MAX_IDEAS) };
  for (const s of slots) if (homes.has(s.key) && !next.slots.some((p) => p.id === s.key)) next = patchSlot(next, s, {});
  return next;
}

// ═══════════════ เก็บในดราฟต์ ═══════════════
const txt = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);
export const cleanProducts = (v: unknown): IdeaProduct[] => list(v).map((x) => ({ id: txt(x.id, 60), code: txt(x.code, 60), name: txt(x.name, 160) })).filter((x) => x.id && x.code).slice(0, SLOT_MAX_PRODUCTS);
export const cleanRefs = (images: unknown, links: unknown): { images: string[]; links: RefLink[] } => {
  const im = [...new Set((Array.isArray(images) ? images : []).filter((x): x is string => typeof x === "string" && !!x.trim()))].slice(0, SLOT_MAX_REFS);
  const ln = list(links).map((x) => ({ url: txt(x.url, 1000), ...(txt(x.label, 200) ? { label: txt(x.label, 200) } : {}) })).filter((x) => /^https?:\/\//i.test(x.url));
  return { images: im, links: ln.slice(0, Math.max(0, SLOT_MAX_REFS - im.length)) };
};
export function cleanIdeas(raw: unknown): MassIdeas {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const ideas = list(o.ideas).map((x): DayIdea => ({ id: txt(x.id, 60), home: txt(x.home, 120), title: txt(x.title, 120), idea: txt(x.idea, 600), reason: txt(x.reason, 400), product: cleanProducts([x.product])[0] ?? null })).filter((x) => x.id && x.title).slice(0, MAX_IDEAS);
  const ids = new Set(ideas.map((x) => x.id)), seen = new Set<string>();
  const slots = list(o.slots).map((x): SlotPlan => ({
    id: txt(x.id, 120), unit: txt(x.unit, 80), date: txt(x.date, 10), pick: ids.has(String(x.pick)) ? String(x.pick) : null,
    title: typeof x.title === "string" ? x.title.slice(0, 120) : "", note: typeof x.note === "string" ? x.note.slice(0, 2000) : "", ...cleanRefs(x.images, x.links), products: cleanProducts(x.products), ...(x.moved === true ? { moved: true } : {}),
  })).filter((x) => { if (!x.id || !x.unit || !/^\d{4}-\d{2}-\d{2}$/.test(x.date) || seen.has(x.id)) return false; seen.add(x.id); return true; });
  return { ideas, slots };
}

// ═══════════════ ถาม AI ═══════════════
/** ช่องที่ขอไอเดีย — ref = ตัวอ้างในคำตอบ (slot key) */
export type IdeaAsk = { key: string; date: string; label: string; products: IdeaProduct[]; note: string; avoid: string[] };
export type IdeaRaw = { slot: string; title: string; idea: string; reason: string; code: string };
export function cleanAsks(v: unknown, start: string, end: string): IdeaAsk[] {
  const seen = new Set<string>();
  return list(v).map((x): IdeaAsk => ({
    key: txt(x.key, 120), date: txt(x.date, 10), label: txt(x.label, 200), products: cleanProducts(x.products), note: txt(x.note, 600),
    avoid: (Array.isArray(x.avoid) ? x.avoid : []).map((y) => txt(y, 120)).filter(Boolean).slice(0, 12),
  })).filter((x) => { if (!x.key || seen.has(x.key) || !(x.date >= start && x.date <= end)) return false; seen.add(x.key); return true; }).slice(0, IDEA_MAX_SLOTS);
}
/** คำสั่ง + รายการช่อง (ต่อท้ายข้อมูลประกอบ) · ใช้เลขลำดับแทนรหัสช่อง AI จะได้ไม่พิมพ์ผิด */
export function ideaPromptLines(asks: IdeaAsk[], o: { taken?: string[]; web?: boolean } = {}): string[] {
  return [
    `งาน: เสนอไอเดียคอนเทนต์ ${IDEAS_PER_SLOT} แบบที่ต่างกันจริง ให้แต่ละช่องด้านล่าง แล้วทีมจะเลือกเองทีละช่อง (ยังไม่ต้องเขียนแคปชั่น)`,
    "ก่อนเสนอ ดูให้ครบ: สินค้าขายดี · ของค้างที่ควรระบาย · เทรนด์ · วันสำคัญ · โปรบนร้าน · รีวิว/คำถามลูกค้า · โพสต์เดิมที่คนชอบ",
    ...(o.web ? ["ค้นเว็บหาเทรนด์ล่าสุดประกอบได้ แต่ต้องเป็นของจริงที่ค้นเจอ ห้ามแต่งขึ้นเอง"] : []),
    ...(o.taken?.length ? ["", "โพสต์ที่มีอยู่แล้วหรือเลือกไว้แล้ว (ห้ามเสนอซ้ำเรื่องเดิม):", ...o.taken.slice(0, 80).map((x) => `- ${x}`)] : []),
    "", "ช่องที่ต้องคิด:",
    ...asks.map((a, i) => `${i + 1}) ${thaiDateLabel(a.date)} · ${a.label}${a.products.length ? ` · ต้องเป็นเรื่องของสินค้า ${a.products.map((p) => `${p.code} ${p.name}`).join(", ")}` : ""}${a.note ? ` · ทีมอยากได้: ${a.note.replace(/\s+/g, " ")}` : ""}${a.avoid.length ? ` · ไม่เอาซ้ำกับ: ${a.avoid.join(", ")}` : ""}`),
    "",
    `ตอบเป็น JSON อย่างเดียว: {"ideas":[{"i":1,"title":"หัวข้อโพสต์สั้น ๆ","idea":"ถ่าย/ทำอะไร เล่าเรื่องยังไง 1-2 ประโยค","reason":"ทำไมควรลงเรื่องนี้ในวันนี้ 1 ประโยค อ้างข้อมูลที่ให้ไว้","product":"รหัสสินค้าจากข้อมูล หรือเว้นว่าง"}]}`,
    `- i = เลขช่อง · ทุกช่องต้องมีครบ ${IDEAS_PER_SLOT} แบบ · หัวข้อห้ามซ้ำกันทั้งชุด · ไอเดียต้องเข้ากับประเภทของช่อง (Story = แนวตั้ง ดูจบเร็ว · แบนเนอร์ = ภาพ + ข้อความสั้น)`,
    "- เหตุผลต้องมาจากข้อมูลจริงที่ให้ไว้ ไม่มีข้อมูลรองรับให้บอกตรง ๆ ว่าเป็นความเห็น · ห้ามแต่งตัวเลข ราคา ส่วนลด หรือรหัสสินค้า",
  ];
}
const norm = (s: string) => s.toLowerCase().replace(/[\s"'“”.,!?·\-_/]/g, "");
/** คำตอบ AI (ก้อน JSON หรือข้อความที่วางมา) → ไอเดียต่อช่อง · ตัดหัวข้อซ้ำ/เกิน 3 */
export function readIdeaAnswer(answer: unknown, asks: IdeaAsk[], taken: string[] = []): IdeaRaw[] {
  let o = answer;
  if (typeof o === "string") {
    const a = o.search(/[[{]/), b = Math.max(o.lastIndexOf("}"), o.lastIndexOf("]"));
    try { o = a >= 0 && b > a ? JSON.parse(o.slice(a, b + 1)) : null; } catch { o = null; }
  }
  const rows = list(Array.isArray(o) ? o : (o as { ideas?: unknown } | null)?.ideas);
  const count = new Map<string, number>(), seen = new Set(taken.map(norm)), out: IdeaRaw[] = [];
  for (const r of rows) {
    const ask = asks[Number(r.i) - 1], title = txt(r.title, 120), k = norm(title);
    if (!ask || !k || seen.has(k) || (count.get(ask.key) ?? 0) >= IDEAS_PER_SLOT) continue;
    seen.add(k); count.set(ask.key, (count.get(ask.key) ?? 0) + 1);
    out.push({ slot: ask.key, title, idea: txt(r.idea, 600), reason: txt(r.reason, 400), code: txt(r.product, 60) });
  }
  return out;
}

// ═══════════════ เอาที่เลือกไว้เข้าร่างจริง ═══════════════
/** ช่องที่ทีมใส่อะไรไว้ → โพสต์ที่ต้องมีในแผน */
export function fixedPosts(m: MassIdeas, slots: DaySlot[], units: SlotUnit[]): FixedPost[] {
  return slots.filter((s) => slotFilled(s.plan)).map((s) => {
    const p = s.plan!, idea = ideaOf(m, p.pick);
    return {
      date: s.date, pieces: units.find((u) => u.id === s.unit)?.ids ?? [s.unit], title: p.title.trim(),
      idea: [idea?.idea ?? "", p.note.trim()].filter(Boolean).join("\n"),
      products: p.products.length ? p.products : idea?.product ? [idea.product] : [],
      images: p.images, links: p.links,
    };
  });
}
export function cleanFixed(v: unknown, start: string, end: string, pieceOk: (id: string) => boolean): FixedPost[] {
  return list(v).map((x): FixedPost => ({
    date: txt(x.date, 10), pieces: (Array.isArray(x.pieces) ? x.pieces : []).map(String).filter(pieceOk), title: txt(x.title, 120), idea: txt(x.idea, 2600), products: cleanProducts(x.products),
  })).filter((x) => x.date >= start && x.date <= end && x.pieces.length).slice(0, 200);
}
const days = (a: string, b: string) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000;
/** คู่ที่ตรงที่สุดก่อน: หัวข้อตรง → วันใกล้สุด · 1 รายการใช้ได้ครั้งเดียว · only = เงื่อนไขเพิ่ม */
function matchFixed<T extends { date: string; title: string }>(items: T[], fixed: FixedPost[], piecesOf: (x: T) => string[], ok: (x: T, f: FixedPost) => boolean): Map<FixedPost, T> {
  const pairs = fixed.flatMap((f) => items.filter((x) => piecesOf(x).some((id) => f.pieces.includes(id)) && ok(x, f))
    .map((x) => ({ f, x, same: f.title && norm(f.title) === norm(x.title) ? 0 : 1, far: days(f.date, x.date) })))
    .sort((a, b) => a.same - b.same || a.far - b.far);
  const got = new Map<FixedPost, T>(), used = new Set<T>();
  for (const { f, x } of pairs) if (!got.has(f) && !used.has(x)) { got.set(f, x); used.add(x); }
  return got;
}
/**
 * ก่อนเขียนแคปชั่น (AI ในระบบ / แผนตัวอย่าง): ให้ตารางมีโพสต์ที่ทีมเลือกไว้ครบ ตรงวันและหัวข้อ
 * ใช้ช่องที่ AI วางไว้แล้วของประเภทเดียวกันที่ใกล้สุด (จำนวนรวมเท่าเดิม) · ไม่มีให้ใช้ = เพิ่มใบ
 * only = เหลือเฉพาะประเภทที่ระบุ — AI รวมหลายประเภทไว้ในเรื่องเดียว ใบของประเภทอื่นต้องอยู่เรื่องเดิม ไม่ถูกลากไปด้วย
 */
export function applyFixed<T extends { date: string; title: string; pieces: string[]; idea: string; products: string[] }>(items: T[], fixed: FixedPost[], make: (f: FixedPost) => T, only: (x: T, pieces: string[]) => T): T[] {
  const got = matchFixed(items, fixed, (x) => x.pieces, () => true);
  const patch = new Map([...got].map(([f, x]) => [x, f]));
  const put = (x: T, f: FixedPost): T => ({ ...x, date: f.date, title: f.title || x.title, idea: f.idea || x.idea, products: f.products.length ? f.products.map((p) => p.code) : x.products });
  return [...items.flatMap((x) => {
    const f = patch.get(x);
    if (!f) return [x];
    const rest = x.pieces.filter((id) => !f.pieces.includes(id));
    return [put(only(x, f.pieces), f), ...(rest.length ? [only(x, rest)] : [])];
  }), ...fixed.filter((f) => !got.has(f)).map((f) => put(make(f), f))];
}
/** หน้าตรวจ: ผูกไอเดีย/รูปอ้างอิง/สินค้าเข้าใบที่ตรงกัน · AI ข้างนอกไม่ได้เขียนให้ = เพิ่มใบที่ยังไม่มีแคปชั่น พร้อมเตือน */
export function attachFixed(posts: MassPost[], fixed: FixedPost[], o: { platformOf: (piece: string) => string | null; isStory: (piece: string) => boolean; time: string }): MassPost[] {
  const got = matchFixed(posts, fixed, (p) => p.captions.map((c) => c.piece ?? ""), (p, f) => p.date === f.date || (!f.title && !f.idea) || (!!f.title && norm(p.title.replace(/ · Story$/, "")) === norm(f.title)) || (!!f.title && norm(p.title) === norm(f.title)));
  const byPost = new Map([...got].map(([f, p]) => [p, f]));
  const extra = (p: MassPost, f: FixedPost): MassPost => ({
    ...p, date: f.date, captions: f.idea ? p.captions.map((c) => (norm(c.idea) === norm(f.idea) ? { ...c, idea: "" } : c)) : p.captions, productIds: [...new Set([...f.products.map((x) => x.id), ...p.productIds])],
    ...(f.idea ? { ideaNote: f.idea } : {}), ...(f.images?.length ? { refImages: f.images } : {}), ...(f.links?.length ? { refLinks: f.links } : {}),
  });
  const out = posts.map((p) => {
    const f = byPost.get(p);
    if (!f) return p;
    const same = !f.title || norm(p.title.replace(/ · Story$/, "")) === norm(f.title) || norm(p.title) === norm(f.title);
    const n = extra(p, f);
    return same ? n : { ...n, title: f.title, rowIssues: [...n.rowIssues, { level: "warn" as const, text: tr(`ใช้หัวข้อที่เลือกไว้แทน "${p.title}" — ตรวจแคปชั่นว่าตรงเรื่อง`, `Used your chosen title instead of "${p.title}" — check the caption matches`) }] };
  });
  const add = fixed.filter((f) => !got.has(f)).map((f, i): MassPost => extra({
    key: `idea:${f.date}:${f.pieces[0]}:${i}`, date: f.date, time: o.time, title: f.title || tr("ไอเดียของเรา (ยังไม่มีหัวข้อ)", "Our idea (no title yet)"), pillarId: null, pillarRaw: "", trend: "", productIds: [],
    captions: f.pieces.flatMap((id) => { const platform = o.platformOf(id); return platform ? [{ platform, caption: "", hashtags: "", idea: "", piece: id }] : []; }),
    issues: [], rowIssues: f.pieces.every(o.isStory) ? [] : [{ level: "warn", text: tr("AI ไม่ได้เขียนใบนี้ให้ — เพิ่มจากไอเดียที่เลือกไว้ ยังไม่มีแคปชั่น", "The AI skipped this one — added from your chosen idea, no caption yet") }],
    include: true, blocked: false, lines: [],
  }, f)).filter((p) => p.captions.length);
  return [...out, ...add].sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
}
