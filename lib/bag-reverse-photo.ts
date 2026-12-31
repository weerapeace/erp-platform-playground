/**
 * 📷 สร้างใบตั้งต้นจากรูปถ่าย + ทำลายผ้าจากรูป (สูตรบริสุทธิ์ ทำงานบนจุดสี ไม่เรียก AI เอง)
 *   measureBag   = หาตัวกระเป๋าในรูปพื้นเรียบ ได้สัดส่วน มุมโค้ง ปากบาน และสี — ทำในเครื่องผู้ใช้ ไม่เสียเงิน
 *   fromMeasure  = แม่แบบ + ค่าที่วัดได้ + ความกว้างจริง → ใบตั้งต้น
 *   PHOTO_SYSTEM / fromAi = คำสั่งและตัวแปลคำตอบของ AI (ai.bag_reverse) · AI ตอบเพี้ยน = ใช้ค่าของแม่แบบแทน
 *   clothTile    = รูปผ้า → แผ่นลายที่ต่อกันสนิท ปรับแสงให้เรียบ
 *   รูปเดียวไม่มีมาตราส่วนและมองไม่เห็นความหนา → ผู้ใช้ต้องบอกความกว้างจริง ส่วนความหนาเป็นค่าประมาณเสมอ
 */
import { clamp, cleanReverse, type ReverseState, type SizeKey } from "@/lib/bag-reverse";
import { POCKET_NAME, SHAPES, X_LIM, type PocketKind, type XKey } from "@/lib/bag-reverse-kinds";
import { ADDONS, type AddKind } from "@/lib/bag-reverse-addon-kinds";
import { addAddon } from "@/lib/bag-reverse-addons";
import { SKIN_CHOICES, ZIP_METAL, glossOf } from "@/lib/bag-reverse-look";
import { TEMPLATES, makeTemplate, templateOf, type BagTemplate } from "@/lib/bag-reverse-templates";

export type Pixels = { data: Uint8ClampedArray; width: number; height: number };
/** box = กรอบตัวกระเป๋าไม่รวมหู (จุด) · ratio = สูง/กว้าง · rt,rb = มุมโค้งบน/ล่าง ส่วนของความกว้าง · flare = (บน−ล่าง)/กว้าง · handle = ความสูงของหูเหนือปาก ส่วนของความกว้าง */
export type Measured = { box: { x: number; y: number; w: number; h: number }; ratio: number; rt: number; rb: number; flare: number; handle: number; colour: string; accent: string };
const hex = (c: number[]) => `#${c.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, "0")).join("")}`;
const median = (a: number[]) => { a.sort((x, y) => x - y); return a[a.length >> 1] ?? 0; };

/** null = แยกกระเป๋าจากพื้นหลังไม่ออก (พื้นรก หรือสีใกล้กัน) */
export function measureBag({ data, width: W, height: H }: Pixels): Measured | null {
  const edge: number[][] = [[], [], []]; const put = (x: number, y: number) => { const i = (y * W + x) * 4; for (let c = 0; c < 3; c++) edge[c].push(data[i + c]); };
  for (let x = 0; x < W; x++) { put(x, 0); put(x, H - 1); } for (let y = 0; y < H; y++) { put(0, y); put(W - 1, y); }
  const bg = edge.map((e) => median(e)), dist = (i: number) => Math.hypot(data[i * 4] - bg[0], data[i * 4 + 1] - bg[1], data[i * 4 + 2] - bg[2]), spread = median(edge[0].map((v, i) => Math.hypot(v - bg[0], edge[1][i] - bg[1], edge[2][i] - bg[2]))), limit = Math.max(34, spread * 3.2); if (spread > 45) return null;
  // พื้น = ทุกจุดที่ไหลต่อกันจากขอบรูป (สีขาวกลางกระเป๋าไม่นับเป็นพื้น)
  const seen = new Uint8Array(W * H), todo: number[] = []; const visit = (i: number) => { if (!seen[i] && (data[i * 4 + 3] < 40 || dist(i) < limit)) { seen[i] = 1; todo.push(i); } };
  for (let x = 0; x < W; x++) { visit(x); visit((H - 1) * W + x); } for (let y = 0; y < H; y++) { visit(y * W); visit(y * W + W - 1); }
  while (todo.length) { const i = todo.pop()!, x = i % W; if (x) visit(i - 1); if (x < W - 1) visit(i + 1); if (i >= W) visit(i - W); if (i < W * (H - 1)) visit(i + W); }
  // ช่องใต้หูถูกล้อมไว้ พื้นไหลเข้าไม่ถึง → ก้อนสีพื้นใหญ่ ๆ ในครึ่งบนของของในรูปนับเป็นพื้นด้วย (ลายขาวกลางใบไม่นับ)
  let hi = H, lo = 0; for (let i = 0; i < W * H; i++) if (!seen[i]) { hi = Math.min(hi, (i / W) | 0); lo = (i / W) | 0; } const past = new Uint8Array(W * H);
  for (let s = 0; s < W * H; s++) { if (seen[s] || past[s] || dist(s) >= limit * 0.7) continue; const all = [s]; past[s] = 1; let sum = 0; for (let q = 0; q < all.length; q++) { const i = all[q], x = i % W; sum += (i / W) | 0; for (const j of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < W * H && !seen[j] && !past[j] && dist(j) < limit * 0.7) { past[j] = 1; all.push(j); } } if (all.length > W * H * 0.003 && sum / all.length < hi + (lo - hi) * 0.5) for (const i of all) seen[i] = 1; }
  const mark = new Int32Array(W * H); let best = 0, size = 0, n = 0;
  for (let s = 0; s < W * H; s++) { if (seen[s] || mark[s]) continue; n++; let c = 0; mark[s] = n; todo.push(s); while (todo.length) { const i = todo.pop()!, x = i % W; c++; for (const j of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < W * H && !seen[j] && !mark[j]) { mark[j] = n; todo.push(j); } } if (c > size) { size = c; best = n; } }
  if (size < W * H * 0.04) return null;
  const rows = Array.from({ length: H }, (_, y) => { let a = -1, b = -1, k = 0; for (let x = 0; x < W; x++) if (mark[y * W + x] === best) { if (a < 0) a = x; b = x; k++; } return { a, b, k }; }), widest = Math.max(...rows.map((r) => r.k));
  // ตัวกระเป๋า = ช่วงแถวที่ทึบต่อเนื่อง (หูเป็นเส้นบาง มีรูตรงกลาง) · มุมโค้งบนล่างยังนับ
  const solid = (r: { a: number; b: number; k: number }) => r.k > widest * 0.35 && r.k > (r.b - r.a + 1) * 0.8; let y0 = 0, y1 = -1; for (let y = 0, s = -1; y <= H; y++) { const on = y < H && solid(rows[y]); if (on && s < 0) s = y; if (!on && s >= 0) { if (y - s > y1 - y0 + 1) { y0 = s; y1 = y - 1; } s = -1; } }
  const h = y1 - y0 + 1; if (h < H * 0.08) return null; const span = rows.slice(y0, y1 + 1), at = (f: number) => span[Math.round(clamp(f, 0, 1) * (h - 1))], wide = (r: { a: number; b: number }) => r.b - r.a + 1, w = Math.max(...span.map(wide)), left = Math.min(...span.map((r) => r.a));
  if (w > W * 0.985 && h > H * 0.985) return null;
  const top = median([0.3, 0.34, 0.38].map((f) => wide(at(f)))), low = median([0.62, 0.66, 0.7].map((f) => wide(at(f)))), slope = (top - low) / 0.32, line = (f: number) => (top + low) / 2 + slope * (0.5 - f);
  // มุมโค้ง: พื้นที่ที่ขาดจากสี่เหลี่ยมคางหมู = 2 มุม × (1 − π/4) r²
  const corner = (from: number, to: number) => { let miss = 0; for (let y = Math.floor(from * (h - 1)); y < Math.ceil(to * (h - 1)); y++) miss += Math.max(0, line(y / (h - 1)) - wide(span[y]) - 1.5); const r = Math.sqrt(miss / (2 * (1 - Math.PI / 4))); return r < w * 0.03 ? 0 : Math.min(0.5, r / w); };
  const inside: number[][] = [[], [], []], up: number[][] = [[], [], []]; for (let y = Math.round(y0 + h * 0.2); y < y0 + h * 0.85; y += 2) for (let x = Math.round(left + w * 0.15); x < left + w * 0.85; x += 2) { const i = (y * W + x) * 4; if (mark[y * W + x] === best) for (let c = 0; c < 3; c++) inside[c].push(data[i + c]); }
  let first = y0; for (let y = y0 - 1; y >= 0 && rows[y].k > 0; y--) { first = y; for (let x = rows[y].a; x <= rows[y].b; x++) if (mark[y * W + x] === best) for (let c = 0; c < 3; c++) up[c].push(data[(y * W + x) * 4 + c]); }
  const colour = hex(inside.map(median)), tall = (y0 - first) / w;
  return { box: { x: left, y: y0, w, h }, ratio: h / w, rt: corner(0, 0.3), rb: corner(0.7, 1), flare: clamp(slope / w, -0.3, 0.6), handle: tall > 0.08 ? tall : 0, colour, accent: tall > 0.08 && up[0].length > 60 ? hex(up.map(median)) : colour };
}
/** เรียงแม่แบบจากใกล้เคียงสุด (ดูแค่เงา: สัดส่วน มุม ปาก หู) */
export function likeTemplates(q: Measured, n = 6): BagTemplate[] {
  const far = (t: BagTemplate) => { const s = SHAPES[t.shape], W = t.P.W ?? s.P.W, X = { ...s.X, ...t.X }, body = W + (X.fl ?? 0), H = t.P.H ?? s.P.H, hand = (s.groups.includes("hand") && t.shape !== "backpack") || !!t.ad?.some((a) => a[0] === "handle"); return Math.abs(Math.log(q.ratio / (H / body))) * 2.2 + Math.abs(q.rt - (X.rt ?? 0) / W) + Math.abs(q.rb - (X.r ?? 0) / W) * 0.6 + Math.abs(q.flare - (X.fl ?? 0) / body) + (hand === q.handle > 0.12 ? 0 : 0.55); };
  return [...TEMPLATES].sort((a, b) => far(a) - far(b)).slice(0, n);
}
const size = (S: ReverseState, k: SizeKey, v: number) => { const l = SHAPES[S.shape].lim[k]; if (Number.isFinite(v)) S.P[k] = clamp(Math.round(v * 10) / 10, l[0], l[1]); };
const extra = (S: ReverseState, k: XKey, v: number) => { if (k in SHAPES[S.shape].X && Number.isFinite(v)) S.X[k] = clamp(Math.round(v * 10) / 10, X_LIM[k][0], X_LIM[k][1]); };
/** width = กว้างจริงของตัวกระเป๋าส่วนที่กว้างที่สุดในรูป (ซม.) */
export function fromMeasure(q: Measured, tpl: BagTemplate, width: number, colours = true): ReverseState {
  const S = makeTemplate(tpl), old = S.P.W, flare = Math.max(0, q.flare) * width, W = "fl" in S.X ? width - flare : width; size(S, "W", W); size(S, "H", q.ratio * width); size(S, "D", (S.P.D * S.P.W) / old);
  extra(S, "fl", flare); extra(S, "r", Math.max(0.3, q.rb * width)); extra(S, "rt", Math.max(0.3, q.rt * width)); if (S.shape === "tote" || S.shape === "bucket" || S.shape === "barrel") if (q.handle) extra(S, "hl", q.handle * width * 2.4); if (S.shape === "flap") size(S, "F", (S.P.F * S.P.H) / (SHAPES.flap.P.H || 1));
  for (const p of S.pk) { p.w = Math.min(p.w, S.P.W * 0.86); p.h = Math.min(p.h, S.P.H * 0.8); }
  if (colours) paint(S, { body: q.colour, strap: q.accent }); return cleanReverse(S);
}
function paint(S: ReverseState, c: Partial<ReverseState["col"]>) { Object.assign(S.col, c); if (c.body && !c.zip) S.col.zip = c.body; if (S.skin.HD && c.strap) S.skin.HD.col = c.strap; if (S.skin.body) delete S.skin.body.col; }

/* ───────── AI ดูรูป ───────── */
const HARD: AddKind[] = (Object.keys(ADDONS) as AddKind[]).filter((k) => k !== "model");
export const PHOTO_SYSTEM = [
  "You help a bag factory rebuild a real bag as a 3D pattern. You get one photo of a finished bag. Pick the closest template and describe only what you can see.",
  "All sizes are RATIOS to the widest width of the bag body (body width = 1), not counting handles or straps.",
  "Reply with JSON only:",
  '{"is_bag":boolean,"template":string,"others":[string,string],"height":number,"depth":number|null,"corner_top":number|null,"corner_bottom":number|null,"mouth_flare":number|null,"handle_height":number|null,"flap_height":number|null,',
  '"colours":{"body":"#rrggbb","lining":"#rrggbb"|null,"zip":"#rrggbb"|null,"strap":"#rrggbb"|null},"metal":string|null,"skin":string|null,',
  '"pockets":[{"kind":"zip"|"patch","x":number,"y":number,"w":number,"h":number}],"hardware":[{"kind":string,"x":number,"y":number,"w":number}],"confidence":number,"notes_th":string}',
  "corner_top and corner_bottom = corner radius. mouth_flare = extra width at the mouth. x = -0.5 left to 0.5 right, y = 0 bottom to 1 top of the front panel, w and h relative to body width.",
  "pockets = pockets visible on the outside front only. hardware = metal or trim pieces visible on the front, at most 8, not the zip slider. Use an empty list when unsure.",
  "colours = true material colour under neutral light, not a shadow or highlight. notes_th = Thai, max 160 characters, what could not be seen.",
  `template and others: one of ${TEMPLATES.map((t) => `${t.key} (${t.name[1]}: ${t.how[1]})`).join("; ")}`,
  `metal: one of ${Object.keys(ZIP_METAL).filter((k) => k !== "match").join(", ")}`,
  `skin: one of ${SKIN_CHOICES.filter((c) => c.key).map((c) => `${c.key} (${c.name[1]})`).join("; ")}`,
  `hardware kind: one of ${HARD.map((k) => `${k} (${ADDONS[k].name[1]})`).join("; ")}`,
].join("\n");
export const PHOTO_ASK = "Describe this bag using the JSON format.";
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const n = (v: unknown, lo: number, hi: number): number | null => { const x = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN; return Number.isFinite(x) && x >= lo && x <= hi ? x : null; };
const isHex = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
export type AiBag = { ok: boolean; S: ReverseState; tpl: BagTemplate; others: BagTemplate[]; confidence: number; notes: string; found: { pockets: number; hardware: number } };
/** คำตอบของ AI + ความกว้างจริง → ใบตั้งต้น · q = ค่าที่วัดจากเงาของรูปเดียวกัน (แม่นกว่า AI เรื่องสัดส่วน ใช้แทนเมื่อมี) */
export function fromAi(raw: unknown, width: number, q: Measured | null = null, force?: string): AiBag {
  const o = obj(raw), tpl = templateOf(force ?? String(o.template)) ?? (q ? likeTemplates(q, 1)[0] : TEMPLATES[0]), S = makeTemplate(tpl), was = S.P.W, col = obj(o.colours);
  const m: Measured = { box: { x: 0, y: 0, w: 1, h: 1 }, ratio: q?.ratio ?? n(o.height, 0.2, 4) ?? S.P.H / S.P.W, rt: q?.rt ?? n(o.corner_top, 0, 0.5) ?? (S.X.rt ?? 0) / was, rb: q?.rb ?? n(o.corner_bottom, 0, 0.5) ?? (S.X.r ?? 0) / was, flare: q?.flare ?? n(o.mouth_flare, 0, 0.6) ?? (S.X.fl ?? 0) / was, handle: q?.handle || n(o.handle_height, 0.05, 3) || 0, colour: isHex(col.body) ? col.body : q?.colour ?? S.col.body, accent: isHex(col.strap) ? col.strap : q?.accent ?? S.col.strap };
  const R = fromMeasure(m, tpl, width); { const d = n(o.depth, 0.02, 1.5); if (d != null && SHAPES[R.shape].sizes.includes("D")) size(R, "D", d * width); const f = n(o.flap_height, 0.1, 2); if (f != null && R.shape === "flap") size(R, "F", f * width); }
  for (const k of ["lining", "zip"] as const) if (isHex(col[k])) R.col[k] = (col[k] as string).toLowerCase(); if (typeof o.metal === "string" && o.metal in ZIP_METAL) R.hw.zf = o.metal;
  const skin = SKIN_CHOICES.find((c) => c.key && c.key === o.skin); if (skin) { R.skin.body = { tex: skin.key, gloss: glossOf(skin.key), grain: 100 }; }
  const pk = Array.isArray(o.pockets) ? o.pockets.slice(0, 3).map(obj).filter((p) => typeof p.kind === "string" && p.kind in POCKET_NAME && p.kind !== "card") : [], hd = Array.isArray(o.hardware) ? o.hardware.slice(0, 8).map(obj).filter((p) => HARD.includes(p.kind as AddKind)) : [], host = R.shape === "wallet" ? null : ("F" as const);
  if (host && Array.isArray(o.pockets) && !force) { R.pk = R.pk.filter((p) => p.on !== host); for (const p of pk) { let k = 1; while (R.pk.some((z) => z.k === k)) k++; R.pk.push({ k, kind: p.kind as PocketKind, on: host, x: n(p.x, -0.5, 0.5) ?? 0, y: n(p.y, 0, 1) ?? 0.4, w: clamp((n(p.w, 0.05, 1) ?? 0.6) * width, 3, 40), h: clamp((n(p.h, 0.03, 2) ?? 0.4) * width, 2, 40), n: 1 }); } }
  if (host && Array.isArray(o.hardware) && !force) { const on = R.shape === "flap" ? "FO" : host; R.ad = R.ad.filter((a) => a.on !== "F" && a.on !== "FO" ? true : a.kind === "handle"); for (const p of hd) { const kind = p.kind as AddKind; if (kind === "handle" && R.ad.some((a) => a.kind === "handle")) continue; const w = n(p.w, 0.01, 1), d = ADDONS[kind].size, k = w == null ? 1 : clamp((w * width * 10) / d[0], 0.5, 2.5); addAddon(R, kind, on, n(p.x, -0.5, 0.5) ?? 0, n(p.y, 0, 1) ?? 0.5, { w: Math.round(d[0] * k), h: Math.round(d[1] * k), t: d[2] }); } }
  return { ok: o.is_bag !== false && !!templateOf(String(o.template)), S: cleanReverse(R), tpl, others: (Array.isArray(o.others) ? o.others : []).map((k) => templateOf(String(k))).filter((t): t is BagTemplate => !!t && t.key !== tpl.key).slice(0, 2), confidence: n(o.confidence, 0, 1) ?? 0.5, notes: typeof o.notes_th === "string" ? o.notes_th.slice(0, 200) : "", found: { pockets: pk.length, hardware: hd.length } };
}

/* ───────── รูปผ้า → แผ่นลายต่อเนื่อง ───────── */
/** ปรับแสงให้เรียบ (หารด้วยความสว่างเฉลี่ยวงกว้าง) แล้วเกลี่ยขอบซ้าย-ขวา บน-ล่างให้ต่อกันสนิท · ผลเล็กลงด้านละ 1/6 */
export function clothTile({ data, width: W, height: H }: Pixels, even = true): Pixels {
  const src = new Float32Array(W * H * 3); for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) src[i * 3 + c] = data[i * 4 + c];
  if (even) {
    const G = 12, sum = new Float64Array(G * G), cnt = new Float64Array(G * G); let all = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, l = 0.3 * src[i * 3] + 0.59 * src[i * 3 + 1] + 0.11 * src[i * 3 + 2], g = Math.min(G - 1, Math.floor((y / H) * G)) * G + Math.min(G - 1, Math.floor((x / W) * G)); sum[g] += l; cnt[g]++; all += l; }
    all /= W * H; const raw = Array.from(sum, (v, i) => v / Math.max(1, cnt[i])), cell = raw.map((_, i) => { const x = i % G, y = (i / G) | 0; let a = 0, k = 0; for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) if (x + u >= 0 && x + u < G && y + v >= 0 && y + v < G) { a += raw[(y + v) * G + x + u]; k++; } return a / k; });
    const at = (x: number, y: number) => { const u = clamp((x / W) * G - 0.5, 0, G - 1), v = clamp((y / H) * G - 0.5, 0, G - 1), i = Math.min(G - 2, u | 0), j = Math.min(G - 2, v | 0), f = u - i, g = v - j; return (cell[j * G + i] * (1 - f) + cell[j * G + i + 1] * f) * (1 - g) + (cell[(j + 1) * G + i] * (1 - f) + cell[(j + 1) * G + i + 1] * f) * g; };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = clamp(all / Math.max(8, at(x, y)), 0.5, 2), i = (y * W + x) * 3; for (let c = 0; c < 3; c++) src[i + c] *= k; }
  }
  const mx = Math.floor(W / 6), my = Math.floor(H / 6), w = W - mx, h = H - my, out = new Uint8ClampedArray(w * h * 4), s = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const fx = x < mx ? s(x / mx) : 1, fy = y < my ? s(y / my) : 1, o = (y * w + x) * 4; for (let c = 0; c < 3; c++) { const p = (X: number, Y: number) => src[(Y * W + X) * 3 + c], row = (Y: number) => p(x, Y) * fx + (fx < 1 ? p(x + w, Y) * (1 - fx) : 0); out[o + c] = row(y) * fy + (fy < 1 ? row(y + h) * (1 - fy) : 0); } out[o + 3] = 255; }
  return { data: out, width: w, height: h };
}
