/**
 * 🎬 ขั้นตอนการทำกระเป๋า — เรียงเองจากตะเข็บของแบบที่ตั้งไว้ แล้วให้ช่างแก้ทับได้ (สูตรบริสุทธิ์ ไม่มีหน้าจอ)
 *   เจ้าของสั่ง 2026-12-31: แบบ C (เห็นทั้งใบ + ซูมท่ามือ) + เรียงให้เอง · ช่างแก้ได้ · กดแล้วชิ้นสว่าง · พิมพ์ใบขั้นตอน
 *
 *   ขั้น (BagStep) = งาน 1 อย่าง เช่น "ซิปกับแถบซิป" · ท่า (Op) = การกระทำย่อยในขั้นนั้น เช่น ทากาว พับ เย็บ
 *   state.st = ค่าที่ช่างแก้: o ลำดับ · x ขั้นที่ซ่อน · e ชื่อ/โน้ต/นาที/ท่า ต่อขั้น · c ขั้นที่เพิ่มเอง
 *   เปลี่ยนวิธีเก็บขอบ/ซิป/ช่อง → ขั้นเปลี่ยนตามเอง ส่วนที่ช่างแก้ไว้ยังอยู่ (ผูกด้วยรหัสตะเข็บ)
 *   buildAt = ตอนอยู่ขั้นนี้ ชิ้นไหนประกอบแล้ว ชิ้นไหนกำลังลอยเข้ามา ชิ้นไหนยังไม่ถึงคิว (ฉาก 3 มิติทั้งใบใช้)
 * ใช้ที่: components/bag-reverse/step-stage · step-panel · app/print/bag-steps · เทสต์ lib/__tests__/bag-reverse-steps.test.ts
 */
import { isBought } from "@/lib/bag-reverse-library";
import { finishOf, type BagModel, type BagSeam, type L2, type PartId, type ReverseState } from "@/lib/bag-reverse";

export type Op = "mark" | "cut" | "skive" | "glue" | "fold" | "half" | "foam" | "press" | "iron" | "lay" | "clip" | "sew" | "edge" | "open" | "notch" | "trim" | "paint" | "bind" | "slit" | "back" | "under" | "frame" | "punch" | "set" | "turn" | "check" | "spread" | "zig" | "pipe" | "hand" | "cross" | "roll" | "burn" | "hook" | "stuff" | "rub" | "thread";
export const OPS: Record<Op, { name: L2; how: L2; tool: L2 }> = {
  mark: { name: ["ทำเครื่องหมาย", "Mark"], how: ["ลากเส้นและจุดตามแพทเทิร์นบนด้านหลังผ้า", "Trace the lines and points on the wrong side"], tool: ["ปากกาเงินหรือชอล์ก", "Silver pen or chalk"] },
  cut: { name: ["ตัด", "Cut"], how: ["ตัดตามเส้นตัดรวมค่าเผื่อ", "Cut along the cutting line, allowance included"], tool: ["มีดลูกกลิ้งหรือบล็อกมีด", "Rotary cutter or cutting die"] },
  skive: { name: ["เจียนริม", "Skive"], how: ["เจียนด้านหลังตรงริมให้บางลง พับแล้วไม่หนา", "Thin the wrong side at the edge so folds stay flat"], tool: ["เครื่องเจียนหรือมีดเจียน", "Skiving machine or knife"] },
  glue: { name: ["ทากาว", "Glue"], how: ["ทากาวบาง ๆ ตามแนวริม รอให้หมาด", "Brush a thin coat along the edge and let it go tacky"], tool: ["แปรงและกาวยาง", "Brush and contact cement"] },
  fold: { name: ["พับริม", "Fold edge"], how: ["พับริมเข้าหาด้านหลังให้ตรงแนว", "Fold the edge to the wrong side along the line"], tool: ["มือและไม้รีด", "Hands and bone folder"] },
  half: { name: ["พับครึ่ง", "Fold in half"], how: ["พับครึ่งตามยาวให้ริมเสมอกัน", "Fold lengthwise with the edges level"], tool: ["มือ", "Hands"] },
  foam: { name: ["สอดฟองน้ำ", "Insert foam"], how: ["วางฟองน้ำหรือแกนเสริมไว้ข้างใน", "Lay the foam or stiffener inside"], tool: ["ฟองน้ำหรือแกนเสริม", "Foam or stiffener"] },
  press: { name: ["กดให้ติด", "Press"], how: ["กลิ้งหรือเคาะทับให้กาวติดแน่นและเรียบ", "Roll or tap so the glue bonds flat"], tool: ["ลูกกลิ้งหรือค้อนหน้าเรียบ", "Roller or flat hammer"] },
  iron: { name: ["รีด", "Iron"], how: ["รีดแนวพับหรือผ้ากาวให้เรียบ ใช้ผ้ารอง", "Press the fold or fusing flat, use a press cloth"], tool: ["เตารีดและผ้ารอง", "Iron and press cloth"] },
  lay: { name: ["วางประกบ", "Lay together"], how: ["วางชิ้นซ้อนกันให้ริมเสมอ", "Stack the pieces with edges level"], tool: ["มือ", "Hands"] },
  clip: { name: ["หนีบไว้", "Clip"], how: ["หนีบเป็นระยะ กันผ้าเลื่อนตอนเย็บ", "Clip at intervals so nothing shifts"], tool: ["คลิปหนีบผ้า", "Sewing clips"] },
  sew: { name: ["เย็บ", "Sew"], how: ["เย็บตามแนว ย้อนตะเข็บหัวท้าย", "Stitch along the line, backtack both ends"], tool: ["จักรเข็มเดี่ยว", "Single-needle machine"] },
  edge: { name: ["เดินเส้นริม", "Topstitch edge"], how: ["เดินเส้นห่างริม 2–3 มม.", "Topstitch 2–3 mm from the edge"], tool: ["จักรเข็มเดี่ยว", "Single-needle machine"] },
  open: { name: ["คลี่แล้วเดินเส้นทับ", "Open and topstitch"], how: ["คลี่ผ้าออก ริมอยู่ด้านล่าง แล้วเดินเส้นทับ", "Open the pieces with the edges beneath, then topstitch"], tool: ["จักรเข็มเดี่ยว", "Single-needle machine"] },
  notch: { name: ["บากมุมโค้ง", "Clip curves"], how: ["บากริมตรงมุมโค้งเป็นระยะ ห้ามโดนด้าย", "Snip the allowance round curves, clear of the thread"], tool: ["กรรไกรปลายแหลม", "Sharp scissors"] },
  trim: { name: ["ตัดริมให้เสมอ", "Trim flush"], how: ["ตัดริมทุกชั้นให้เสมอกัน แล้วขัด", "Trim every layer level, then sand"], tool: ["มีดคมและกระดาษทราย", "Sharp knife and sandpaper"] },
  paint: { name: ["ทาสีขอบ", "Paint edge"], how: ["ทาสีบาง ๆ รอแห้ง ขัด แล้วทาซ้ำ 2–3 รอบ", "Thin coat, dry, sand; repeat 2–3 times"], tool: ["ลูกกลิ้งทาสีขอบ", "Edge-paint roller"] },
  bind: { name: ["หุ้มกุ๊น", "Bind"], how: ["ห่อเทปทับริมทุกชั้น แล้วเย็บทะลุ", "Wrap the tape over every layer and stitch through"], tool: ["จักรกุ๊น", "Binding machine"] },
  slit: { name: ["กรีดช่อง", "Slit"], how: ["กรีดกลางช่อง ปลายสองข้างบากเป็นตัว Y", "Slit the middle and cut a Y at both ends"], tool: ["มีดปลายแหลม", "Craft knife"] },
  back: { name: ["พับขอบช่อง", "Fold slot edges"], how: ["พับขอบช่องไปด้านหลังแล้วกดให้เรียบ", "Fold the slot edges to the back and press"], tool: ["กาวหรือเทปสองหน้า", "Glue or double-sided tape"] },
  under: { name: ["วางซิปข้างหลัง", "Zip behind"], how: ["วางซิปไว้หลังช่อง ให้ฟันอยู่กลางพอดี", "Place the zip behind with the teeth centred"], tool: ["เทปสองหน้า", "Double-sided tape"] },
  frame: { name: ["เดินเส้นรอบช่อง", "Frame stitch"], how: ["เดินเส้นรอบช่อง 4 ด้าน ห่างขอบ 2 มม.", "Stitch all 4 sides 2 mm from the slot"], tool: ["จักรเข็มเดี่ยว ตีนผีซิป", "Single-needle machine, zip foot"] },
  punch: { name: ["เจาะรู", "Punch"], how: ["เจาะตามจุดที่ทำเครื่องหมาย รองผ้าเสริมด้านหลัง", "Punch at the marks with a backing patch"], tool: ["ตุ๊ดตู่หรือเครื่องเจาะ", "Hole punch"] },
  set: { name: ["ใส่อะไหล่", "Set hardware"], how: ["ใส่อะไหล่ให้ขาทะลุผ้า แล้วตอกหรือพับขา", "Push it through, then set or bend the prongs"], tool: ["เครื่องตอกหรือคีม", "Setting press or pliers"] },
  turn: { name: ["พลิกกลับตัว", "Turn out"], how: ["ดึงก้นออกมาทางปาก แล้วดันมุมให้คม", "Pull the bottom out through the mouth, push the corners sharp"], tool: ["ไม้ดันมุม", "Corner turner"] },
  spread: { name: ["แบะริมสองข้าง", "Spread the seam"], how: ["แบะริมออกคนละข้าง กดให้เรียบ แล้วเดินเส้นสองข้างรอยต่อ", "Open the allowance both ways, press flat, stitch each side of the join"], tool: ["ค้อนหน้าเรียบและจักรเข็มเดี่ยว", "Flat hammer and single-needle machine"] },
  zig: { name: ["เย็บซิกแซก", "Zigzag"], how: ["เย็บฟันปลาคร่อมรอยชน", "Zigzag across the butted join"], tool: ["จักรซิกแซก", "Zigzag machine"] },
  pipe: { name: ["ใส่เส้นไส้ไก่", "Add piping"], how: ["วางเส้นไส้ไก่ตามริม ให้เส้นกลมหันเข้าใน แล้วเย็บเนา", "Lay the piping along the edge, cord inwards, and baste"], tool: ["ตีนผีไส้ไก่", "Piping foot"] },
  hand: { name: ["เย็บมือสองเข็ม", "Hand saddle stitch"], how: ["ตอกรูด้วยส้อมเจาะ แล้วสอดเข็มสองเล่มสวนกันทุกรู", "Punch with a pricking iron, then pass two needles through every hole"], tool: ["ส้อมเจาะและเข็มสองเล่ม", "Pricking iron and two needles"] },
  cross: { name: ["เย็บกากบาท", "Box and cross"], how: ["เย็บรอบกรอบ แล้วทแยงสองเส้น", "Stitch the box, then both diagonals"], tool: ["จักรเข็มเดี่ยว", "Single-needle machine"] },
  roll: { name: ["หุ้มไส้กลม", "Wrap the core"], how: ["วางไส้กลาง แล้วม้วนหนังหุ้มให้ริมชนกัน", "Lay the core in the middle and wrap the leather round it"], tool: ["มือและไม้รีด", "Hands and bone folder"] },
  burn: { name: ["ตัดและลนปลาย", "Cut and seal"], how: ["ตัดตามยาว ลนปลายให้เส้นใยติดกัน ไม่ลุ่ย", "Cut to length and melt the ends so they do not fray"], tool: ["มีดร้อนหรือไฟแช็ก", "Hot knife or lighter"] },
  hook: { name: ["พลิกด้วยเหล็กเกี่ยว", "Turn with a hook"], how: ["สอดเหล็กเข้าในท่อผ้า เกี่ยวปลาย แล้วดึงกลับออกมา", "Slide the hook through the tube, catch the end and pull it back out"], tool: ["เหล็กเกี่ยวหรือหลอด", "Loop turner or tube"] },
  stuff: { name: ["สอดไส้ในท่อ", "Feed the filling"], how: ["ผูกฟองน้ำกับตัวนำ แล้วดึงผ่านท่อผ้า", "Tie the foam to a leader and pull it through"], tool: ["ตัวนำและฟองน้ำ", "Leader and foam"] },
  rub: { name: ["ขัดริมหนัง", "Burnish"], how: ["ลบเหลี่ยม ทาน้ำยา แล้วขัดด้วยไม้จนเงา", "Bevel, wet with gum and rub with a wood slicker until shiny"], tool: ["ไม้ขัดริมและน้ำยา", "Wood slicker and gum"] },
  thread: { name: ["ร้อยห่วงและตัวปรับ", "Thread rings and slider"], how: ["สอดปลายผ่านห่วง พับกลับ 3–4 ซม.", "Pass the end through the ring and fold back 3–4 cm"], tool: ["มือ", "Hands"] },
  check: { name: ["ตรวจ", "Check"], how: ["วัดขนาด ดูตะเข็บ ตัดปลายด้าย ลองเปิดปิด", "Measure, check seams, trim threads, try the closures"], tool: ["ไม้บรรทัดและกรรไกรเล็ก", "Ruler and snips"] },
};
export const OP_KEYS = Object.keys(OPS) as Op[];

export type StepEdit = { t?: string; n?: string; m?: number; ops?: Op[] };
export type OwnStep = { k: string; t: string; ops: Op[] };
export type StepState = { o: string[]; x: string[]; e: Record<string, StepEdit>; c: OwnStep[] };
export const newSteps = (): StepState => ({ o: [], x: [], e: {}, c: [] });
export const MAX_OWN = 12, MAX_OPS = 10;

export type BagStep = { key: string; kind: "prep" | "seam" | "end" | "own"; title: L2; how: L2; ops: Op[]; ids: PartId[]; seam?: BagSeam; hidden: boolean; edited: boolean; note: string; min: number | null };

/** ท่าของตะเข็บแต่ละแบบ */
export function opsOf(s: BagSeam, S: ReverseState): Op[] {
  if (s.ops) return s.ops;
  if (s.key === "handle") return S.shape === "backpack" ? ["glue", "fold", "foam", "half", "edge"] : ["glue", "fold", "half", "edge"];
  switch (s.type) {
    case "turn": return s.key === "front" && S.shape === "flap" ? ["lay", "clip", "sew", "notch", "open"] : ["lay", "clip", "sew", "notch"];
    case "top": return ["lay", "sew", "open"];
    case "lap": return s.key === "attach" ? ["mark", "lay", "sew"] : ["glue", "lay", "sew"];
    case "set": return ["mark", "punch", "set"];
    case "win": return ["mark", "slit", "back", "under", "frame"];
    case "hem": return ["glue", "fold", "press", "edge"];
    case "bind": return ["lay", "sew", "bind"];
    case "fold": return ["glue", "fold", "lay", "edge"];
    case "paint": return ["glue", "lay", "press", "sew", "trim", "paint"];
  }
}
/** ขั้นที่ระบบเรียงให้ (ยังไม่รวมที่ช่างแก้) */
export function autoSteps(m: BagModel): BagStep[] {
  const S = m.get(), fin = finishOf(S), pieces = m.ids().filter((i) => i !== "BN" && !isBought(S.hw, i)), n = pieces.reduce((a, i) => a + m.count(i), 0), base = { hidden: false, edited: false, note: "", min: null };
  const seams: BagStep[] = m.seams().map((s) => ({ ...base, key: s.key, kind: "seam", title: s.title, how: s.how, ops: opsOf(s, S), ids: s.ids, seam: s }));
  const prep: BagStep[] = [{ ...base, key: "cut", kind: "prep", title: ["ตัดชิ้นทั้งหมด", "Cut every piece"], how: [`ตัด ${pieces.length} แบบ รวม ${n} ชิ้น ตามแพทเทิร์น เช็กลายและทิศทางผ้าก่อนตัด`, `Cut ${pieces.length} shapes, ${n} pieces in all; check the pattern and grain first`], ops: ["mark", "cut"], ids: pieces }];
  if (S.fab === "pu" && fin !== "turn") prep.push({ ...base, key: "skive", kind: "prep", title: ["เจียนริมหนัง", "Skive the edges"], how: ["เจียนด้านหลังตรงริมที่จะพับหรือซ้อนหลายชั้น", "Thin the wrong side wherever edges fold or stack"], ops: ["skive"], ids: pieces.filter((i) => !m.isLin(i)) });
  const list = [...prep, ...seams];
  if (S.shape !== "flap" && S.shape !== "wallet" && (fin === "turn" || fin === "bind")) {
    const gap = m.on("lin") && fin === "turn" && S.shape !== "tote" && S.shape !== "bucket", t: BagStep = { ...base, key: "turn", kind: "end", title: ["พลิกกลับตัว", "Turn right side out"], how: gap ? ["พลิกทั้งใบออกทางช่องที่เว้นไว้ในซับ ดันมุมให้คม แล้วเย็บปิดช่อง", "Turn the bag through the gap in the lining, push the corners out, then close the gap"] : ["พลิกด้านสวยออกมาทางปาก แล้วดันมุมให้คม", "Turn right side out through the mouth and push the corners sharp"], ops: ["turn"], ids: pieces };
    const at = S.shape === "tote" || S.shape === "bucket" ? list.findIndex((q) => q.key === "around") + 1 : 0; if (at) list.splice(at, 0, t); else list.push(t);
  }
  list.push({ ...base, key: "finish", kind: "end", title: ["ใส่สายและตรวจ", "Fit the strap and check"], how: ["คล้องสายและอะไหล่ที่ถอดได้ ตัดปลายด้าย เช็ดกาว วัดขนาดเทียบใบจริง", "Clip on the strap and removable parts, trim threads, clean off glue and measure against the real bag"], ops: ["check"], ids: ["TR"] });
  return list;
}
/** ขั้นทั้งหมดหลังรวมที่ช่างแก้ · all = รวมขั้นที่ซ่อน */
export function stepsFor(m: BagModel, all = false): BagStep[] {
  const S = m.get(), st = S.st ?? newSteps(), own: BagStep[] = st.c.map((c) => ({ key: c.k, kind: "own", title: [c.t, c.t], how: OPS[c.ops[0] ?? "check"].how, ops: c.ops, ids: [], hidden: false, edited: true, note: "", min: null }));
  const list = [...autoSteps(m), ...own].map((s): BagStep => { const e = st.e[s.key], hidden = st.x.includes(s.key); return e || hidden ? { ...s, hidden, edited: true, ...(e?.t ? { title: [e.t, e.t] as L2 } : {}), ...(e?.ops?.length ? { ops: e.ops } : {}), note: e?.n ?? "", min: e?.m ?? null } : s; });
  // ลำดับที่ช่างจัดไว้ · ขั้นใหม่ที่เพิ่งเกิด (เช่น เพิ่มช่อง) แทรกหลังขั้นก่อนหน้าของมันตามลำดับอัตโนมัติ
  if (st.o.length) {
    const at = new Map(st.o.map((k, i) => [k, i])), rank = new Map<string, number>(); let last = -1, tie = 0;
    for (const s of list) { const r = at.get(s.key); if (r != null) { last = r; tie = 0; rank.set(s.key, r); } else rank.set(s.key, last + ++tie / 1000); }
    list.sort((a, b) => rank.get(a.key)! - rank.get(b.key)!);
  }
  return all ? list : list.filter((s) => !s.hidden);
}

/* ── แก้ขั้น ── */
const st = (S: ReverseState): StepState => (S.st ??= newSteps());
export function editStep(S: ReverseState, key: string, p: StepEdit) {
  const s = st(S), own = s.c.find((c) => c.k === key), e = { ...s.e[key], ...p };
  if (own) { if (p.t != null && p.t.trim()) own.t = p.t.trim().slice(0, 80); if (p.ops) own.ops = p.ops; delete e.t; delete e.ops; }
  if (!e.t?.trim()) delete e.t; if (!e.n?.trim()) delete e.n; if (e.m == null) delete e.m; if (!e.ops?.length) delete e.ops;
  if (Object.keys(e).length) s.e[key] = e; else delete s.e[key];
}
export function moveStep(S: ReverseState, m: BagModel, from: number, to: number) { const keys = stepsFor(m, true).map((q) => q.key), [k] = keys.splice(from, 1); if (!k) return; keys.splice(to, 0, k); st(S).o = keys; }
export function hideStep(S: ReverseState, key: string, hide: boolean) { const s = st(S); s.x = s.x.filter((k) => k !== key); if (hide) s.x.push(key); }
/** เพิ่มขั้นเองต่อจากขั้น after · คืนรหัส (null = เต็ม) */
export function addStep(S: ReverseState, m: BagModel, title: string, ops: Op[], after: string | null): string | null {
  const s = st(S); if (s.c.length >= MAX_OWN) return null; let i = 1; while (s.c.some((c) => c.k === `own${i}`)) i++;
  const keys = stepsFor(m, true).map((q) => q.key), k = `own${i}`, at = after ? keys.indexOf(after) + 1 : keys.length; s.c.push({ k, t: title.trim().slice(0, 80) || "ขั้นใหม่", ops: ops.length ? ops : ["sew"] }); keys.splice(at || keys.length, 0, k); s.o = keys; return k;
}
export function removeStep(S: ReverseState, key: string) { const s = st(S); s.c = s.c.filter((c) => c.k !== key); s.o = s.o.filter((k) => k !== key); s.x = s.x.filter((k) => k !== key); delete s.e[key]; }
export const stepsTouched = (S: ReverseState) => { const s = S.st; return !!s && (s.o.length > 0 || s.x.length > 0 || s.c.length > 0 || Object.keys(s.e).length > 0); };

/* ── ตรวจก่อนเก็บ ── */
const KEY = /^[a-z0-9_]{1,24}$/;
export function cleanSteps(raw: unknown): StepState {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>, out = newSteps(), str = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
  const keys = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((k): k is string => typeof k === "string" && KEY.test(k)))].slice(0, 80) : []), ops = (v: unknown): Op[] => (Array.isArray(v) ? v.filter((k): k is Op => typeof k === "string" && Object.prototype.hasOwnProperty.call(OPS, k)).slice(0, MAX_OPS) : []);
  out.o = keys(o.o); out.x = keys(o.x);
  if (Array.isArray(o.c)) for (const v of o.c.slice(0, MAX_OWN)) { const c = (v ?? {}) as Record<string, unknown>, k = str(c.k, 24), t = str(c.t, 80), a = ops(c.ops); if (/^own\d{1,2}$/.test(k) && t && a.length && !out.c.some((q) => q.k === k)) out.c.push({ k, t, ops: a }); }
  if (o.e && typeof o.e === "object" && !Array.isArray(o.e)) for (const [k, v] of Object.entries(o.e).slice(0, 80)) {
    if (!KEY.test(k) || !v || typeof v !== "object") continue; const c = v as Record<string, unknown>, t = str(c.t, 80), n = str(c.n, 400), a = ops(c.ops), m = typeof c.m === "number" && Number.isFinite(c.m) ? Math.min(999, Math.max(0, Math.round(c.m * 10) / 10)) : null;
    if (t || n || a.length || m != null) out.e[k] = { ...(t ? { t } : {}), ...(n ? { n } : {}), ...(a.length ? { ops: a } : {}), ...(m != null ? { m } : {}) };
  }
  return out;
}

/* ── ทั้งใบตอนอยู่ขั้นนี้ ── */
/** ลอยตามทิศของ rep ไกล far + ตามทิศของ to ไกล near (ตอนเลื่อนเข้าหาชิ้นที่ยังลอยอยู่เหมือนกัน) */
export type Place = { rep: PartId; far: number; to?: PartId; near?: number };
export type Build = {
  /** กลุ่มชิ้น → ระยะลอย (0 = เข้าที่แล้ว) และชิ้นที่ใช้บอกทิศลอยของทั้งกลุ่ม */ at: Map<PartId, Place>;
  /** ชิ้นที่ยังไม่ถึงคิว */ hide: Set<PartId>; /** ขั้นที่ทำแล้วรวมขั้นนี้ */ done: Set<string>; /** ชิ้นของขั้นนี้ */ hot: Set<PartId>; /** ตะเข็บที่กำลังเย็บ + เย็บถึงไหน (0–1) */ seam: BagSeam | null; sewn: number; /** งานทั้งใบ ไม่เน้นชิ้นไหน */ whole?: boolean;
};
const STITCH: Op[] = ["sew", "edge", "open", "bind", "frame", "spread", "zig", "hand", "cross"], ease = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
/** i = ลำดับขั้น · op = ท่าที่เท่าไหร่ · t = ความคืบหน้าของท่านั้น 0–1 */
export function buildAt(m: BagModel, steps: BagStep[], i: number, op: number, t: number): Build {
  const cur = steps[i], all = m.ids(), up = new Map<PartId, PartId>(), find = (a: PartId): PartId => { let r = a; while (up.get(r) && up.get(r) !== r) r = up.get(r)!; return r; }, seen = new Set<PartId>(), done = new Set<string>();
  const join = (ids: PartId[]) => { const l = ids.filter((d) => d !== "TR"); for (const d of l) { seen.add(d); if (!up.has(d)) up.set(d, d); } for (const d of l.slice(1)) up.set(find(d), find(l[0])); };
  // ถุงช่องซิปของทรงฝาพับเย็บติดชิ้นหน้า แม้ตะเข็บจะอยู่บนถุงล้วน
  const tied = (s: BagStep) => (s.ids.includes("PB") ? [...s.ids, "F" as PartId] : s.ids), order = new Map<PartId, number>(all.map((d, k) => [d, k])), repOf = (l: PartId[]): PartId => (l.includes("F") ? "F" : l.reduce((a, b) => ((order.get(b) ?? 99) < (order.get(a) ?? 99) ? b : a)));
  for (const s of steps.slice(0, i)) { done.add(s.key); if (s.kind === "seam") join(tied(s)); }
  const at: Build["at"] = new Map(), hot = new Set<PartId>(cur?.ids ?? []), groups = new Map<PartId, PartId[]>(); if (cur) done.add(cur.key);
  const whole = !cur || cur.kind !== "seam";
  if (cur?.kind === "prep") return { at: new Map([...all, "TR" as PartId].map((d) => [d, { rep: d, far: 0.75 }])), hide: new Set(), done, hot, seam: null, sewn: 0, whole: true };
  if (cur?.kind === "end") { for (const d of [...all, "TR" as PartId]) at.set(d, { rep: d, far: 0 }); return { at, hide: new Set(), done, hot: cur.key === "finish" ? new Set() : hot, seam: null, sewn: 0, whole: true }; }
  if (!whole) for (const d of tied(cur)) if (d !== "TR") { seen.add(d); if (!up.has(d)) up.set(d, d); }
  for (const d of seen) { const r = find(d); groups.set(r, [...(groups.get(r) ?? []), d]); }
  // กลุ่มที่มีชิ้นหน้าอยู่กับที่เสมอ กลุ่มอื่นลอยอยู่ห่าง ๆ จนกว่าจะเย็บติด · ขั้นนี้: ทุกกลุ่มที่เกี่ยวเลื่อนเข้าหากลุ่มหลัก
  const FAR = 0.8, mine = whole ? [] : [...groups.values()].filter((l) => tied(cur).some((d) => l.includes(d))), main = mine.length ? repOf(mine.flat()) : null, n = Math.max(1, cur?.ops.length ?? 1), p = (op + t) / n, come = 1 - ease(p / Math.max(0.25, Math.min(0.6, 1.6 / n)));
  for (const l of groups.values()) { const rep = repOf(l), rest = rep === "F" ? 0 : FAR, moves = main && rep !== main && mine.includes(l); for (const d of l) at.set(d, moves ? { rep, far: rest * come, to: main!, near: main === "F" ? 0 : FAR * (1 - come) } : { rep, far: rest }); }
  const hasTr = !!cur?.ids.includes("TR"); at.set("TR", { rep: hasTr && /label|clo/.test(cur!.key) ? "TR" : at.get("F")?.rep ?? "F", far: hasTr && /label|clo/.test(cur!.key) ? 0.5 * come : 0 });
  const kind = cur?.ops[op];
  return { at, hide: new Set(all.filter((d) => !seen.has(d))), done, hot, seam: cur?.seam && kind && STITCH.includes(kind) ? cur.seam : null, sewn: kind === "open" || kind === "bind" || kind === "spread" ? ease((t - 0.45) / 0.55) : t };
}
