/**
 * สตูดิโอวิดีโอโปรโมท — เทมเพลตตามบอร์ดออกแบบ (Claude Design "ตัวแก้ไขวิดีโอโปรโมท" · เจ้าของเลือกข้อ 1-7, 9 เมื่อ 2026-12-16)
 *   แยกไฟล์จาก render.ts เพื่อไม่ชนกับงานคลังท่าเคลื่อนไหว — render.ts แค่ "เสียบ" ของในไฟล์นี้เข้า ENGINES / จังหวะ / PNG
 *   unbox      = แกะกล่อง (พื้นแดงไวน์ + ดาวชมพู · กล่องเขียวโบว์ชมพู · สินค้าโผล่ทีละชิ้นกลางจอเป็นสติกเกอร์ขอบขาว · ข้อความปิดตัวเอียง + แบรนด์)
 *   slide      = สไลด์สายพาน (การ์ดแนวตั้งเรียงยาว เลื่อนผ่านจอ · แถบหัวข้อคอลเลกชันสีมินต์ด้านล่าง)
 *   price      = ราคาเด้ง (สินค้าลอยกลางจอ · ราคาเดิมขีดฆ่า · ป้ายราคาใหม่หล่นลงมาเด้ง)
 *   hero       = สินค้าลอย + ของตกแต่ง (สินค้าตัดพื้นกลางจอ · ของตกแต่ง/สินค้าชิ้นอื่นป๊อปรอบ ๆ)
 *   kb         = ซูมช้า + ข้อความลอย (รูปเดียวเต็มจอซูมช้า · จุดเด่น 3 บรรทัดขึ้นทีละบรรทัดบนแผ่นขาว)
 *   ba         = ก่อน-หลัง (สินค้าชิ้นที่ 1 = รูปก่อน · ชิ้นที่ 2 = รูปหลัง · แถบปัดเปิด)
 *   camp_open / camp_item / camp_close = ฉากของชุด "แคมเปญหลายฉาก" (campaign = ปุ่มสร้างชุด · ตัววาดใช้แสดงตัวอย่าง)
 *   ท่าโผล่ของสินค้า: เทมเพลตใน MOTION_ENGINES ใช้ท่าจากคลังท่า (sc.motion → motionPose) ถ้าผู้ใช้เลือก
 *   สีในวิดีโอเป็นสีจริงตามบอร์ด (ไม่ใช่ตัวแปรธีมของหน้าเว็บ)
 */
import { tr } from "@/lib/lang";
import { festivalOf, motionPose, type MotionPose } from "./motions";
import { applyItemExit } from "./item-fx";
import type { FullTiming, PromoScene, SceneItem } from "./render";
import type { PromoTexts } from "./types";

type Pt = { x: number; y: number };
type Area = { x: number; y: number; w: number; h: number };
/** ตำแหน่งชิ้นข้อความกลาง (จาก resolveLayout) — ใช้วางพื้นรองหัวข้อ */
type Lay = { title: Pt; price: Pt; cta: Pt };
type TEngine = (ctx: CanvasRenderingContext2D, w: number, h: number, t: number, sc: PromoScene, tm: FullTiming, area: Area, L?: Lay) => void;
type TextKey = "title" | "subtitle" | "price" | "cta";

/* ───────── ตัวช่วยวาด ───────── */
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const prog = (t: number, start: number, dur: number) => clamp((t - start) / dur);
const easeOut = (p: number) => 1 - Math.pow(1 - p, 3);
const easeIn = (p: number) => p * p;
const easeOutBack = (p: number) => { const c = 1.70158; return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2); };
const easeInOut = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const unit = (w: number, h: number) => Math.min(w, h) / 720;

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const k = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + k, y); ctx.arcTo(x + w, y, x + w, y + h, k); ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k); ctx.arcTo(x, y, x + w, y, k); ctx.closePath();
}
function fit(ctx: CanvasRenderingContext2D, text: string, style: string, px: number, maxW: number, font: string) {
  let s = Math.round(px);
  ctx.font = `${style} ${s}px ${font}`;
  while (s > 12 && ctx.measureText(text).width > maxW) { s -= 2; ctx.font = `${style} ${s}px ${font}`; }
  return s;
}
/** ดาว 4 แฉก (แบบในบอร์ด) */
function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  const k = r * 0.3;
  ctx.beginPath();
  ctx.moveTo(x, y - r); ctx.lineTo(x + k, y - k); ctx.lineTo(x + r, y); ctx.lineTo(x + k, y + k);
  ctx.lineTo(x, y + r); ctx.lineTo(x - k, y + k); ctx.lineTo(x - r, y); ctx.lineTo(x - k, y - k); ctx.closePath(); ctx.fill();
}
const hasImg = (it: SceneItem | undefined): it is SceneItem & { img: HTMLImageElement } => !!it?.img && it.img.naturalWidth > 0;

/** รูปในกรอบ (เรียกหลัง clip แล้ว) · cover = เต็มกรอบ (ตัดขอบ) · ไม่ cover = พอดีกรอบ (เห็นทั้งชิ้น) */
function drawImg(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number, cover: boolean, pad = 0) {
  const bw = w - pad * 2, bh = h - pad * 2;
  const k = cover ? Math.max(bw / img.naturalWidth, bh / img.naturalHeight) : Math.min(bw / img.naturalWidth, bh / img.naturalHeight);
  const dw = img.naturalWidth * k, dh = img.naturalHeight * k;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}
function placeholder(ctx: CanvasRenderingContext2D, it: SceneItem | undefined, x: number, y: number, w: number, h: number, font: string, label?: string) {
  ctx.fillStyle = "#E8E6E1"; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = "#8A8984"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  const txt = label ?? it?.code ?? "?";
  fit(ctx, txt, "600", Math.min(w, h) * 0.12, w * 0.8, font);
  ctx.fillText(txt, x + w / 2, y + h / 2);
}
/** รูปมุมมนในกรอบ (การ์ด) — รูปพื้นใสวางพอดีบนพื้นอ่อน · รูปมีพื้นเต็มกรอบ */
function photoCard(ctx: CanvasRenderingContext2D, it: SceneItem | undefined, x: number, y: number, w: number, h: number, r: number, font: string, bg = "#ECEBE8") {
  ctx.save();
  rr(ctx, x, y, w, h, r); ctx.clip();
  ctx.fillStyle = bg; ctx.fillRect(x, y, w, h);
  if (hasImg(it)) drawImg(ctx, it.img, x, y, w, h, it.transparent !== true, it.transparent === true ? Math.min(w, h) * 0.06 : 0);
  else placeholder(ctx, it, x, y, w, h, font);
  ctx.restore();
}
/** ส่วนเสริมของท่าโผล่ (ยืดหดแยกแกน · เผยทีละส่วน · เบลอ) — เรียกหลัง translate/rotate · w×h = กรอบชิ้นงาน
 *  ตรรกะเดียวกับ drawItem ใน render.ts · คืน false = ยังไม่เห็น (เผย 0) → ข้ามการวาด · ctx.restore() ล้าง clip/filter ให้เอง */
type PoseEx = Pick<MotionPose, "sx" | "sy" | "reveal" | "blur">;
function applyPoseEx(ctx: CanvasRenderingContext2D, scale: number, w: number, h: number, ex?: PoseEx): boolean {
  ctx.scale(scale * (ex?.sx ?? 1), scale * (ex?.sy ?? 1));
  if (ex?.reveal) {
    const { kind, p, dir } = ex.reveal;
    if (p <= 0) return false;
    const hw = w / 2 + 4, hh = h / 2 + 4;
    ctx.beginPath();
    if (kind === "circle") ctx.arc(0, 0, Math.hypot(w, h) * 0.55 * p, 0, Math.PI * 2);
    else if (dir[0]) ctx.rect(dir[0] > 0 ? -hw : hw - hw * 2 * p, -hh, hw * 2 * p, hh * 2);
    else ctx.rect(-hw, dir[1] > 0 ? hh - hh * 2 * p : -hh, hw * 2, hh * 2 * p);
    ctx.clip();
  }
  if (ex?.blur && ex.blur > 0.3) ctx.filter = `blur(${((ex.blur * Math.min(w, h)) / 300).toFixed(1)}px)`;
  return true;
}
/** สินค้า "ลอย" กลางกรอบ (cx,cy) ขนาด bw×bh — รูปพื้นใสวางลอยมีเงา · รูปมีพื้นวางบนการ์ดมุมมน */
function floatProduct(ctx: CanvasRenderingContext2D, it: SceneItem | undefined, cx: number, cy: number, bw: number, bh: number, scale: number, alpha: number, rot: number, font: string, card: boolean, ex?: PoseEx) {
  if (scale <= 0.001 || alpha <= 0.001) return;
  ctx.save();
  ctx.globalAlpha *= clamp(alpha);
  ctx.translate(cx, cy);
  if (!applyItemExit(ctx, it?.exitPose, Math.min(bw, bh))) { ctx.restore(); return; }   // ท่าออกรายชิ้น (item-fx.ts)
  if (rot) ctx.rotate(rot);
  if (!applyPoseEx(ctx, scale, bw, bh, ex)) { ctx.restore(); return; }
  const x = -bw / 2, y = -bh / 2, s = Math.min(bw, bh);
  if (hasImg(it) && it.transparent === true && !card) {
    ctx.shadowColor = "rgba(0,0,0,0.22)"; ctx.shadowBlur = s * 0.07; ctx.shadowOffsetY = s * 0.04;
    drawImg(ctx, it.img, x, y, bw, bh, false);
  } else {
    ctx.shadowColor = "rgba(0,0,0,0.18)"; ctx.shadowBlur = s * 0.08; ctx.shadowOffsetY = s * 0.03;
    ctx.fillStyle = "#ffffff"; rr(ctx, x, y, bw, bh, s * 0.08); ctx.fill();
    ctx.shadowColor = "transparent";
    photoCard(ctx, it, x, y, bw, bh, s * 0.08, font, "#ffffff");
  }
  ctx.restore();
}
/** ท่าโผล่: ท่ารายชิ้น (ถ้าตั้ง · item-fx.ts) → ท่าของฉาก → ป๊อปเด้ง */
function entrance(sc: PromoScene, p: number, it?: SceneItem): MotionPose {
  const m = it?.fxIn ?? sc.motion;
  if (m) return motionPose(m, p);
  return { scale: p > 0 ? easeOutBack(p) : 0, alpha: clamp(p * 3), dx: 0, dy: 0, rot: 0 };
}
const speedOf = (sc: PromoScene, it?: SceneItem) => (it?.fxIn ?? sc.motion)?.speed ?? 1;

/** กล่องของขวัญ (กล่องเขียว ริบบิ้น+โบว์ชมพู ตามบอร์ด) วางกลาง (cx,cy) ขนาด s */
function giftBox(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number, u: number) {
  const x = cx - s / 2, y = cy - s / 2;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.25)"; ctx.shadowBlur = s * 0.08; ctx.shadowOffsetY = s * 0.04;
  ctx.fillStyle = "#1F4D35"; rr(ctx, x, y, s, s, s * 0.07); ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.lineWidth = Math.max(2, 5 * u); ctx.strokeStyle = "#10281B"; rr(ctx, x, y, s, s, s * 0.07); ctx.stroke();
  // ฝากล่อง (แถบเข้มด้านบน)
  ctx.fillStyle = "#183E2A"; ctx.fillRect(x + ctx.lineWidth / 2, y + s * 0.18, s - ctx.lineWidth, s * 0.05);
  // ริบบิ้นตั้ง
  ctx.fillStyle = "#F2A7B5"; ctx.fillRect(cx - s * 0.067, y, s * 0.134, s);
  // โบว์: ห่วงรีสองข้าง + ปม
  ctx.strokeStyle = "#F2A7B5"; ctx.lineWidth = s * 0.05;
  ctx.beginPath(); ctx.ellipse(cx - s * 0.15, y - s * 0.06, s * 0.15, s * 0.085, -0.35, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(cx + s * 0.15, y - s * 0.06, s * 0.15, s * 0.085, 0.35, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = "#E58FA0"; ctx.beginPath(); ctx.arc(cx, y - s * 0.02, s * 0.055, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/** ตัวเลขจากข้อความราคา เช่น "฿1,290" → 1290 */
const numOf = (s?: string) => { const m = (s ?? "").replace(/,/g, "").match(/\d+(\.\d+)?/); return m ? Number(m[0]) : null; };
export function discountPct(tx: PromoTexts): number | null {
  const p = numOf(tx.price), o = numOf(tx.old_price);
  if (!p || !o || o <= p) return null;
  return Math.round(((o - p) / o) * 100);
}
const highlightsOf = (tx: PromoTexts) => [tx.hl1, tx.hl2, tx.hl3].map((s) => (s ?? "").trim()).filter(Boolean);

/** พื้นรองข้อความหัวข้อ (ใช้กับเทมเพลตที่รูปเต็มจอ — ให้อ่านออกบนรูป) */
function titleBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, sc: PromoScene, tm: FullTiming, L: Lay | undefined) {
  const { title, subtitle } = sc.texts;
  if (!L || (!title && !subtitle)) return;
  const u = unit(w, h);
  const p = easeOut(prog(t, Math.min(tm.title, tm.subtitle), 0.4));
  if (p <= 0) return;
  ctx.save();
  let tw = 0;
  if (title) { fit(ctx, title, "800", 64 * u, w * 0.86, sc.font); tw = Math.max(tw, ctx.measureText(title).width); }
  if (subtitle) { fit(ctx, subtitle, "500", 30 * u, w * 0.8, sc.font); tw = Math.max(tw, ctx.measureText(subtitle).width); }
  const bw = Math.min(w * 0.94, tw + 56 * u), top = L.title.y * h - (title ? 70 : 40) * u, bh = (title ? 70 : 0) * u + (subtitle ? 62 : 26) * u;
  ctx.globalAlpha *= 0.88 * p; ctx.fillStyle = "#ffffff";
  rr(ctx, L.title.x * w - bw / 2, top, bw, bh, 18 * u); ctx.fill();
  ctx.restore();
}

/* ───────── ตัววาดแต่ละเทมเพลต ───────── */
const UNBOX_STARS: [number, number, number][] = [[60 / 290, 64 / 516, 24], [240 / 290, 100 / 516, 30], [30 / 290, 419 / 516, 19], [220 / 290, 484 / 516, 34], [150 / 290, 34 / 516, 14], [258 / 290, 300 / 516, 12], [36 / 290, 240 / 516, 10]];

export const TEMPLATE_ENGINES: Record<string, TEngine> = {
  /** แกะกล่อง — ตามบอร์ด "แกะกล่องโชว์ทีละชิ้น" */
  unbox(ctx, w, h, t, sc, tm) {
    const u = unit(w, h);
    ctx.fillStyle = "#7E1F2E"; ctx.fillRect(0, 0, w, h);
    ctx.save(); ctx.fillStyle = "#F2A7B5";
    UNBOX_STARS.forEach(([x, y, r], i) => { const tw = 0.82 + Math.sin(t * 2.4 + i * 1.7) * 0.18; sparkle(ctx, x * w, y * h, r * u * 1.7 * tw); });
    ctx.restore();
    const cx = w / 2, cy = h * 0.47;
    const n = sc.items.length;
    const first = n ? tm.items[0] : tm.title;
    // กล่อง: เข้า (0-0.3) · ส่าย · ขยายแล้วจางก่อนชิ้นแรกโผล่
    const bs = Math.min(w * 0.52, h * 0.3);
    const pin = easeOutBack(prog(t, 0, 0.35));
    const open = prog(t, first - 0.45, 0.45);
    const wig = t > 0.5 && open <= 0 ? Math.sin((t - 0.5) * 16) * 0.09 * clamp((first - 0.45 - t) / 0.4) : 0;
    if (open < 1) {
      ctx.save(); ctx.globalAlpha *= clamp(1 - open) * clamp(t / 0.2);
      ctx.translate(cx, cy); ctx.rotate(wig); const s = (0.8 + 0.2 * pin) * (1 + open * 0.35); ctx.scale(s, s);
      giftBox(ctx, 0, 0, bs, u);
      ctx.restore();
    }
    // สติกเกอร์สินค้า: ทีละชิ้นกลางจอ · ชิ้นสุดท้ายหายก่อนข้อความปิด
    const sw = Math.min(w * 0.5, h * 0.27), sh = sw * 1.43;
    sc.items.forEach((it, i) => {
      const s = tm.items[i], e = i < n - 1 ? tm.items[i + 1] : tm.title - 0.05;
      if (t < s || t > e) return;
      const pIn = prog(t, s, 0.28 / speedOf(sc, it)), pOut = prog(t, e - 0.14, 0.14);
      let scale: number, rot: number, alpha = clamp(pIn * 3) * (1 - pOut), dx = 0, dy = 0, ex: PoseEx | undefined;
      const mo = it.fxIn ?? sc.motion;
      if (mo) { const q = motionPose(mo, pIn); scale = q.scale; rot = q.rot; alpha = q.alpha * (1 - pOut); dx = q.dx * sw; dy = q.dy * sw; ex = q; }
      else { scale = pIn < 1 ? 0.5 + 0.5 * easeOutBack(pIn) : 1; rot = (1 - easeOut(pIn)) * -0.14; }
      if (alpha <= 0) return;
      ctx.save(); ctx.globalAlpha *= alpha;
      ctx.translate(cx + dx, cy + dy);
      if (!applyItemExit(ctx, it.exitPose, sw)) { ctx.restore(); return; }
      ctx.rotate(rot);
      if (!applyPoseEx(ctx, scale, sw, sh, ex)) { ctx.restore(); return; }
      const x = -sw / 2, y = -sh / 2, pad = sw * 0.057, r = sw * 0.28;
      ctx.shadowColor = "rgba(0,0,0,0.3)"; ctx.shadowBlur = sw * 0.08; ctx.shadowOffsetY = sw * 0.04;
      ctx.fillStyle = "#ffffff"; rr(ctx, x, y, sw, sh, r); ctx.fill();
      ctx.shadowColor = "transparent";
      photoCard(ctx, it, x + pad, y + pad, sw - pad * 2, sh - pad * 2, r - pad, sc.font, "#F4F1EC");
      ctx.restore();
    });
    // ข้อความปิด (ตัวเอียง) + ชื่อแบรนด์ · ราคา/ปุ่มในโทนชมพู
    const closing = sc.texts.title || tr("ขอบคุณที่ช้อปกับเรา", "Thanks for shopping with us");
    const brand = sc.texts.brand || sc.texts.subtitle || "";
    const pt = easeOut(prog(t, tm.title, 0.4));
    ctx.save(); ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#F6C4CE";
    if (pt > 0) {
      ctx.save(); ctx.globalAlpha *= pt; ctx.translate(0, (1 - pt) * 24 * u);
      fit(ctx, closing, "italic 600", 56 * u, w * 0.84, sc.font); ctx.fillText(closing, cx, cy - 34 * u);
      ctx.restore();
    }
    const pb = easeOut(prog(t, tm.subtitle, 0.4));
    if (brand && pb > 0) {
      ctx.save(); ctx.globalAlpha *= pb; ctx.translate(0, (1 - pb) * 24 * u);
      fit(ctx, brand, "italic 800", 64 * u, w * 0.84, sc.font); ctx.fillText(brand, cx, cy + 44 * u);
      ctx.restore();
    }
    const { price, old_price, cta } = sc.texts;
    const pp = prog(t, tm.price, 0.45);
    if (price && pp > 0) {
      const ps = fit(ctx, price, "800", 60 * u, w * 0.6, sc.font);
      const bw = ctx.measureText(price).width + 60 * u, bh = ps + 30 * u, py = cy + 170 * u;
      ctx.save(); ctx.translate(cx, py); const k = easeOutBack(pp); ctx.scale(k, k);
      ctx.fillStyle = "#F6C4CE"; rr(ctx, -bw / 2, -bh / 2, bw, bh, bh / 2); ctx.fill();
      ctx.fillStyle = "#7E1F2E"; ctx.fillText(price, 0, 2 * u);
      if (old_price) {
        fit(ctx, old_price, "600", 28 * u, w * 0.5, sc.font); ctx.fillStyle = "#F2A7B5";
        const ow = ctx.measureText(old_price).width, oy = -bh / 2 - 24 * u;
        ctx.fillText(old_price, 0, oy);
        ctx.strokeStyle = "#F2A7B5"; ctx.lineWidth = 3 * u; ctx.beginPath(); ctx.moveTo(-ow / 2 - 4 * u, oy); ctx.lineTo(ow / 2 + 4 * u, oy); ctx.stroke();
      }
      ctx.restore();
    }
    const pc = easeOut(prog(t, tm.cta, 0.45));
    if (cta && pc > 0) {
      fit(ctx, cta, "700", 30 * u, w * 0.7, sc.font);
      const bw = ctx.measureText(cta).width + 48 * u, bh = 58 * u, y0 = cy + (price ? 270 : 170) * u;
      ctx.save(); ctx.globalAlpha *= pc; ctx.translate(0, (1 - pc) * 20 * u);
      ctx.strokeStyle = "#F6C4CE"; ctx.lineWidth = 3 * u; rr(ctx, cx - bw / 2, y0 - bh / 2, bw, bh, bh / 2); ctx.stroke();
      ctx.fillStyle = "#F6C4CE"; ctx.fillText(cta, cx, y0 + 2 * u);
      ctx.restore();
    }
    ctx.restore();
  },

  /** สไลด์สายพาน — การ์ดแนวตั้งเรียงยาว เลื่อนผ่านจอไปเรื่อย ๆ + แถบหัวข้อมินต์ */
  slide(ctx, w, h, t, sc, tm, area) {
    const u = unit(w, h);
    const n = sc.items.length;
    if (n) {
      const ch = Math.min(area.h * 1.0, w * 0.95), cw = ch * 0.75, gap = cw * 0.09, step = cw + gap;
      const speed = step / 1.15;                       // เลื่อน 1 การ์ด ทุก ~1.15 วิ
      const off = (t * speed) % (n * step);
      const top = area.y - area.h * 0.06;
      const k0 = Math.floor((off - 20 * u) / step) - 1;
      for (let k = Math.max(0, k0); ; k++) {
        const x = 20 * u + k * step - off;
        if (x > w) break;
        if (x + cw < 0) continue;
        const i = k % n;
        const p = easeOut(prog(t, tm.items[i], 0.5));
        if (p <= 0) continue;
        ctx.save(); ctx.globalAlpha *= p; ctx.translate(0, (1 - p) * 50 * u);
        ctx.shadowColor = "rgba(0,0,0,0.14)"; ctx.shadowBlur = cw * 0.06; ctx.shadowOffsetY = cw * 0.03;
        ctx.fillStyle = "#ECEBE8"; rr(ctx, x, top, cw, ch, cw * 0.067); ctx.fill();
        ctx.shadowColor = "transparent";
        photoCard(ctx, sc.items[i], x, top, cw, ch, cw * 0.067, sc.font);
        ctx.restore();
      }
    }
    // แถบมินต์: หัวข้อคอลเลกชัน (+ ราคาเป็นป้ายเขียวเข้มทางขวา) · ปุ่มชวนซื้อใต้แถบ
    const { title, price, old_price, cta } = sc.texts;
    const bh = 84 * u, bx = w * 0.076, bw = w - bx * 2, by = area.y + area.h * 0.97;
    const pb = easeOut(prog(t, tm.title, 0.45));
    if ((title || price) && pb > 0) {
      ctx.save(); ctx.globalAlpha *= pb; ctx.translate(0, (1 - pb) * 30 * u);
      ctx.fillStyle = "#8FD9B6"; rr(ctx, bx, by, bw, bh, 14 * u); ctx.fill();
      ctx.textBaseline = "middle";
      let tagW = 0;
      const pp = prog(t, tm.price, 0.45);
      if (price && pp > 0) {
        fit(ctx, price, "800", 38 * u, bw * 0.4, sc.font);
        tagW = ctx.measureText(price).width + 40 * u;
        const tx = bx + bw - 12 * u - tagW, k = easeOutBack(pp);
        ctx.save(); ctx.translate(tx + tagW / 2, by + bh / 2); ctx.scale(k, k);
        ctx.fillStyle = "#0B3D27"; rr(ctx, -tagW / 2, -bh / 2 + 12 * u, tagW, bh - 24 * u, (bh - 24 * u) / 2); ctx.fill();
        ctx.fillStyle = "#8FD9B6"; ctx.textAlign = "center"; ctx.fillText(price, 0, 2 * u);
        ctx.restore();
        if (old_price) {
          ctx.save(); ctx.globalAlpha *= clamp(pp * 2);
          fit(ctx, old_price, "600", 24 * u, bw * 0.25, sc.font); ctx.fillStyle = "#0B3D27"; ctx.textAlign = "center";
          const ow = ctx.measureText(old_price).width, ox = tx + tagW / 2, oy = by - 18 * u;
          ctx.fillText(old_price, ox, oy);
          ctx.strokeStyle = "#0B3D27"; ctx.lineWidth = 2.5 * u; ctx.beginPath(); ctx.moveTo(ox - ow / 2 - 3 * u, oy); ctx.lineTo(ox + ow / 2 + 3 * u, oy); ctx.stroke();
          ctx.restore();
        }
      }
      if (title) {
        ctx.fillStyle = "#0B3D27";
        const room = bw - 40 * u - (tagW ? tagW + 16 * u : 0);
        fit(ctx, title, "700", 38 * u, room, sc.font);
        ctx.textAlign = tagW ? "left" : "center";
        ctx.fillText(title, tagW ? bx + 24 * u : w / 2, by + bh / 2 + 2 * u);
      }
      ctx.restore();
    }
    const pc = easeOut(prog(t, tm.cta, 0.45));
    if (cta && pc > 0) {
      fit(ctx, cta, "700", 30 * u, w * 0.7, sc.font);
      const cw = ctx.measureText(cta).width + 48 * u, ch = 60 * u, cy = by + bh + 24 * u + ch / 2;
      ctx.save(); ctx.globalAlpha *= pc; ctx.translate(0, (1 - pc) * 20 * u);
      ctx.fillStyle = "#0B3D27"; rr(ctx, w / 2 - cw / 2, cy - ch / 2, cw, ch, 14 * u); ctx.fill();
      ctx.fillStyle = "#ffffff"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(cta, w / 2, cy + 2 * u);
      ctx.restore();
    }
  },

  /** ราคาเด้ง / ลดราคา */
  price(ctx, w, h, t, sc, tm, area) {
    const u = unit(w, h);
    const it = sc.items[0];
    const { price, old_price, cta } = sc.texts;
    const tagH = 120 * u, tagW = Math.min(w * 0.62, 470 * u), oldGap = old_price ? 56 * u : 0, ctaGap = cta ? 84 * u : 0;
    const bottomLimit = h * (h / w > 1.4 ? 0.8 : 0.94) - tagH - oldGap - ctaGap - 24 * u;
    const pTop = area.y, pBottom = Math.min(area.y + area.h, bottomLimit);
    const bh = Math.max(80 * u, (pBottom - pTop) * 0.92), bw = Math.min(area.w * 0.72, bh * 0.76);
    const cx = area.x + area.w / 2, cy = pTop + (pBottom - pTop) / 2;
    if (it) {
      const p = prog(t, tm.items[0], 0.5 / speedOf(sc, it));
      if (p > 0) {
        const q = entrance(sc, p, it), bob = p >= 1 ? Math.sin((t - tm.items[0]) * 2.6) * 12 * u : 0;
        floatProduct(ctx, it, cx + q.dx * bw, cy + q.dy * bh + bob, bw, bh, q.scale, q.alpha, q.rot, sc.font, !!sc.options.card, q);
      }
    }
    ctx.save(); ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const oy = pBottom + 34 * u;
    const po = easeOut(prog(t, tm.price - 0.6, 0.4));
    if (old_price && po > 0) {
      ctx.save(); ctx.globalAlpha *= po; ctx.translate(0, (1 - po) * 24 * u);
      fit(ctx, old_price, "600", 46 * u, w * 0.6, sc.font); ctx.fillStyle = "#A9A6B4";
      ctx.fillText(old_price, cx, oy);
      const ow = ctx.measureText(old_price).width;
      ctx.strokeStyle = "#A9A6B4"; ctx.lineWidth = 4 * u; ctx.beginPath(); ctx.moveTo(cx - ow / 2 - 6 * u, oy); ctx.lineTo(cx + ow / 2 + 6 * u, oy); ctx.stroke();
      ctx.restore();
    }
    const label = price || "฿—";
    const fall = prog(t, tm.price, 0.45);
    if (fall > 0) {
      const ty = pBottom + oldGap + 24 * u + tagH / 2;
      let y = ty, rot = 0;
      if (fall < 1) { const e = easeIn(fall); y = -tagH + (ty + tagH) * e; rot = -0.32 * (1 - e); }
      else { const b = t - tm.price - 0.45; const d = Math.exp(-b * 5); y = ty - Math.abs(Math.sin(b * 9)) * 34 * u * d; rot = Math.sin(b * 9) * 0.07 * d; }
      ctx.save(); ctx.translate(cx, y); ctx.rotate(rot);
      ctx.shadowColor = "rgba(0,0,0,0.2)"; ctx.shadowBlur = 20 * u; ctx.shadowOffsetY = 8 * u;
      ctx.fillStyle = "#F2B8B5"; rr(ctx, -tagW / 2, -tagH / 2, tagW, tagH, 30 * u); ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.fillStyle = "#6E1A16"; fit(ctx, label, "800", 76 * u, tagW - 48 * u, sc.font); ctx.fillText(label, 0, 4 * u);
      const pct = discountPct(sc.texts);
      if (pct) {
        const r = 46 * u;
        ctx.fillStyle = "#6E1A16"; ctx.beginPath(); ctx.arc(tagW / 2 - 8 * u, -tagH / 2 + 4 * u, r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#F2B8B5"; fit(ctx, `-${pct}%`, "800", 30 * u, r * 1.7, sc.font); ctx.fillText(`-${pct}%`, tagW / 2 - 8 * u, -tagH / 2 + 6 * u);
      }
      ctx.restore();
    }
    const pc = easeOut(prog(t, tm.cta, 0.45));
    if (cta && pc > 0) {
      fit(ctx, cta, "700", 30 * u, w * 0.7, sc.font);
      const cw = ctx.measureText(cta).width + 48 * u, ch = 60 * u, cy = pBottom + oldGap + 24 * u + tagH + 24 * u + ch / 2;
      ctx.save(); ctx.globalAlpha *= pc; ctx.translate(0, (1 - pc) * 20 * u);
      ctx.fillStyle = "#6E1A16"; rr(ctx, cx - cw / 2, cy - ch / 2, cw, ch, 14 * u); ctx.fill();
      ctx.fillStyle = "#ffffff"; ctx.fillText(cta, cx, cy + 2 * u);
      ctx.restore();
    }
    ctx.restore();
  },

  /** สินค้าลอย + ของตกแต่ง — สินค้าชิ้นที่ 2-4 (ถ้ามี) ลอยเป็นของตกแต่ง · ที่เหลือเป็นรูปทรงสี */
  hero(ctx, w, h, t, sc, tm, area) {
    const u = unit(w, h);
    const cx = area.x + area.w / 2, cy = area.y + area.h / 2;
    const bh = area.h * 0.8, bw = Math.min(area.w * 0.62, bh * 0.76), s = Math.min(bw, bh);
    const main = sc.items[0];
    const t0 = main ? tm.items[0] : 0;
    // ของตกแต่งรอบสินค้า (ตำแหน่งตามบอร์ด)
    const spots: { x: number; y: number; k: number; shape: "circle" | "square"; color: string; rot: number }[] = [
      { x: -0.62, y: -0.55, k: 0.36, shape: "circle", color: "#8FD9B6", rot: 0 },
      { x: 0.62, y: -0.4, k: 0.3, shape: "square", color: "#F2B8B5", rot: 0.26 },
      { x: -0.6, y: 0.42, k: 0.3, shape: "square", color: "#F7D88A", rot: -0.12 },
      { x: 0.62, y: 0.46, k: 0.42, shape: "circle", color: "#B9AEF5", rot: 0 },
    ];
    const extras = sc.items.slice(1, 4);
    spots.forEach((sp, i) => {
      const extra = i >= 1 ? extras[i - 1] : undefined;
      const start = extra ? tm.items[i] : t0 + 0.5 + i * 0.25;
      const p = prog(t, start, 0.45 / speedOf(sc, extra));
      if (p <= 0) return;
      const fl = Math.sin(t * 1.8 + i * 1.3) * 10 * u;
      const x = cx + sp.x * bw * 1.05, y = cy + sp.y * bh * 0.85 + fl;
      if (extra) {
        const q = entrance(sc, p, extra), z = s * 0.46;
        floatProduct(ctx, extra, x + q.dx * z, y + q.dy * z, z, z, q.scale, q.alpha, sp.rot + q.rot, sc.font, !!sc.options.card, q);
        return;
      }
      const k = easeOutBack(p), r = s * sp.k * 0.5;
      ctx.save(); ctx.globalAlpha *= clamp(p * 3); ctx.translate(x, y); ctx.rotate(sp.rot + Math.sin(t + i) * 0.08); ctx.scale(k, k);
      ctx.fillStyle = sp.color;
      if (sp.shape === "circle") { ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); }
      else { rr(ctx, -r, -r, r * 2, r * 2, r * 0.3); ctx.fill(); }
      ctx.restore();
    });
    // ประกายสีเน้นวิบวับ
    ctx.save(); ctx.fillStyle = sc.options.accent || "#F26B1D";
    [[-0.2, -0.72], [0.35, 0.82], [0.85, 0.05], [-0.85, 0.1]].forEach(([x, y], i) => {
      const p = prog(t, t0 + 0.9 + i * 0.2, 0.3); if (p <= 0) return;
      const tw = 0.6 + Math.sin(t * 3 + i * 2) * 0.4;
      ctx.globalAlpha = clamp(p) * 0.9; sparkle(ctx, cx + x * bw, cy + y * bh * 0.7, 16 * u * tw * easeOutBack(p));
    });
    ctx.restore();
    if (main) {
      const p = prog(t, t0, 0.5 / speedOf(sc, main));
      if (p > 0) {
        const q = entrance(sc, p, main), bob = p >= 1 ? Math.sin((t - t0) * 2.2) * 10 * u : 0;
        floatProduct(ctx, main, cx + q.dx * bw, cy + q.dy * bh + bob, bw, bh, q.scale, q.alpha, q.rot, sc.font, !!sc.options.card, q);
      }
    }
  },

  /** ซูมช้า + ข้อความลอย (Ken Burns) */
  kb(ctx, w, h, t, sc, tm, _area, L) {
    const u = unit(w, h);
    const it = sc.items[0];
    const p0 = easeOut(prog(t, tm.items[0] ?? 0, 0.4));
    if (p0 > 0) {
      const z = easeInOut(clamp(t / Math.max(1, tm.end)));
      ctx.save(); ctx.globalAlpha *= p0;
      ctx.translate(w / 2, h / 2); ctx.scale(1 + 0.28 * z, 1 + 0.28 * z); ctx.translate(-w / 2 - w * 0.05 * z, -h / 2 - h * 0.04 * z);
      if (hasImg(it)) { ctx.fillStyle = "#ECEBE8"; ctx.fillRect(0, 0, w, h); drawImg(ctx, it.img, 0, 0, w, h, true); }
      else placeholder(ctx, it, 0, 0, w, h, sc.font, tr("รูปพื้นเต็มจอ", "Full-screen photo"));
      ctx.restore();
    }
    titleBackdrop(ctx, w, h, t, sc, tm, L);
    const lines = highlightsOf(sc.texts);
    if (!lines.length) return;
    const chipH = 74 * u, gap = 16 * u, x = w * 0.076, cw = w - x * 2;
    const bottom = h * (h / w > 1.4 ? 0.78 : 0.9);
    const y0 = bottom - lines.length * chipH - (lines.length - 1) * gap;
    lines.forEach((line, i) => {
      const p = easeOut(prog(t, tm.price + i * 0.5, 0.45));
      if (p <= 0) return;
      const y = y0 + i * (chipH + gap);
      ctx.save(); ctx.globalAlpha *= p; ctx.translate(0, (1 - p) * 40 * u);
      ctx.shadowColor = "rgba(0,0,0,0.18)"; ctx.shadowBlur = 16 * u; ctx.shadowOffsetY = 4 * u;
      ctx.fillStyle = "#ffffff"; rr(ctx, x, y, cw, chipH, 18 * u); ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.fillStyle = "#1E1D1A"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
      fit(ctx, line, "600", 32 * u, cw - 56 * u, sc.font); ctx.fillText(line, x + 28 * u, y + chipH / 2 + 2 * u);
      ctx.restore();
    });
  },

  /** ก่อน-หลัง — แถบปัดเปิดจากรูปก่อน (ชิ้นที่ 1) ไปรูปหลัง (ชิ้นที่ 2) */
  ba(ctx, w, h, t, sc, tm, _area, L) {
    const u = unit(w, h);
    const m = Math.min(w, h) * 0.055;
    const fx = m, fy = m, fw = w - m * 2, fh = h - m * 2, r = 22 * u;
    const before = sc.items[0], after = sc.items[1];
    const pill = (txt: string, x: number, y: number, right: boolean) => {
      fit(ctx, txt, "700", 30 * u, fw * 0.4, sc.font);
      const tw = ctx.measureText(txt).width + 36 * u, ph = 52 * u, px = right ? x - tw : x;
      ctx.fillStyle = "rgba(30,29,26,0.72)"; rr(ctx, px, y, tw, ph, ph / 2); ctx.fill();
      ctx.fillStyle = "#ffffff"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(txt, px + tw / 2, y + ph / 2 + 2 * u);
    };
    const labelY = h * (h / w > 1.4 ? 0.26 : 0.2);
    ctx.save(); rr(ctx, fx, fy, fw, fh, r); ctx.clip();
    if (hasImg(before)) { ctx.fillStyle = "#C9C6BC"; ctx.fillRect(fx, fy, fw, fh); drawImg(ctx, before.img, fx, fy, fw, fh, true); }
    else placeholder(ctx, before, fx, fy, fw, fh, sc.font, tr("รูปก่อน (สินค้าชิ้นที่ 1)", "Before (product 1)"));
    pill(tr("ก่อน", "Before"), fx + fw - 24 * u, labelY, true);
    const p = easeInOut(prog(t, tm.items[1] ?? 0.7, 1.8));
    if (p > 0) {
      const ww = fw * p;
      ctx.save(); ctx.beginPath(); ctx.rect(fx, fy, ww, fh); ctx.clip();
      if (hasImg(after)) { ctx.fillStyle = "#CEC6F7"; ctx.fillRect(fx, fy, fw, fh); drawImg(ctx, after.img, fx, fy, fw, fh, true); }
      else { ctx.fillStyle = "#CEC6F7"; ctx.fillRect(fx, fy, fw, fh); placeholder(ctx, after, fx + fw * 0.1, fy + fh * 0.4, fw * 0.8, fh * 0.2, sc.font, tr("รูปหลัง (สินค้าชิ้นที่ 2)", "After (product 2)")); }
      pill(tr("หลัง", "After"), fx + 24 * u, labelY, false);
      ctx.restore();
      // แถบปัด + ปุ่มจับ
      const bx = fx + ww;
      ctx.fillStyle = "#ffffff"; ctx.fillRect(bx - 3 * u, fy, 6 * u, fh);
      if (p < 1) {
        ctx.shadowColor = "rgba(0,0,0,0.25)"; ctx.shadowBlur = 12 * u;
        ctx.beginPath(); ctx.arc(bx, fy + fh / 2, 30 * u, 0, Math.PI * 2); ctx.fill();
        ctx.shadowColor = "transparent"; ctx.fillStyle = "#1E1D1A";
        ctx.beginPath(); ctx.moveTo(bx - 8 * u, fy + fh / 2 - 9 * u); ctx.lineTo(bx - 17 * u, fy + fh / 2); ctx.lineTo(bx - 8 * u, fy + fh / 2 + 9 * u); ctx.fill();
        ctx.beginPath(); ctx.moveTo(bx + 8 * u, fy + fh / 2 - 9 * u); ctx.lineTo(bx + 17 * u, fy + fh / 2); ctx.lineTo(bx + 8 * u, fy + fh / 2 + 9 * u); ctx.fill();
      }
    }
    ctx.restore();
    titleBackdrop(ctx, w, h, t, sc, tm, L);
  },

  /** แคมเปญ ฉากเปิด — วันที่ในวงกลม · ชื่อเทศกาล + ข้อความเปิด · กล่องของขวัญหล่นลงมา */
  camp_open(ctx, w, h, t, sc, tm) {
    const u = unit(w, h);
    const accent = sc.options.accent || "#D9467A";
    const fest = festivalOf(sc.options.festival);
    const pop = (start: number) => { const p = prog(t, start, 0.35); return { k: p > 0 ? easeOutBack(p) : 0, a: clamp(p * 3), r: (1 - easeOut(p)) * -0.17 }; };
    // วงกลมวันที่
    const b = pop(tm.title - 0.1), bx = w * 0.19, by = h * 0.17, br = w * 0.107;
    if (b.k > 0) {
      ctx.save(); ctx.globalAlpha *= b.a; ctx.translate(bx, by); ctx.rotate(b.r); ctx.scale(b.k, b.k);
      ctx.strokeStyle = accent; ctx.lineWidth = 5 * u; ctx.beginPath(); ctx.arc(0, 0, br, 0, Math.PI * 2); ctx.stroke();
      const day = fest?.big?.split(".")[0];
      ctx.fillStyle = accent; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      if (day) { fit(ctx, day, "700", br * 0.9, br * 1.5, sc.font); ctx.fillText(day, 0, 3 * u); } else sparkle(ctx, 0, 0, br * 0.55);
      ctx.restore();
    }
    // ข้อความ 2 บรรทัด
    const line1 = fest ? tr(fest.name, fest.name_en) : sc.texts.title || "";
    const line2 = fest ? sc.texts.title || sc.texts.subtitle || "" : sc.texts.subtitle || "";
    ctx.save(); ctx.textAlign = "left"; ctx.textBaseline = "alphabetic"; ctx.fillStyle = "#3A2F2A";
    [line1, line2].forEach((ln, i) => {
      if (!ln) return;
      const q = pop(tm.title + i * 0.2); if (q.k <= 0) return;
      const s = fit(ctx, ln, i ? "600" : "700", 74 * u, w * 0.84, sc.font);
      ctx.save(); ctx.globalAlpha *= q.a; ctx.translate(w * 0.083, h * 0.33 + i * s * 1.2); ctx.scale(q.k, q.k);
      ctx.fillText(ln, 0, 0); ctx.restore();
    });
    ctx.restore();
    // กล่องหล่นลงมา
    const drop = prog(t, tm.title + 0.5, 0.5);
    if (drop > 0) {
      const gy = h * 0.66, bs = Math.min(w * 0.42, h * 0.24);
      let y = gy, rot = 0;
      if (drop < 1) { const e = easeIn(drop); y = -bs + (gy + bs) * e; rot = -0.3 * (1 - e); }
      else { const d = t - tm.title - 1; const k = Math.exp(-d * 5); y = gy - Math.abs(Math.sin(d * 9)) * 30 * u * k; rot = Math.sin(d * 9) * 0.06 * k; }
      ctx.save(); ctx.translate(w / 2, y); ctx.rotate(rot); giftBox(ctx, 0, 0, bs, u); ctx.restore();
    }
  },

  /** แคมเปญ ฉากสินค้า — ส่วนลด % + สินค้าเอียง + ชื่อ/จุดเด่น (2 แบบสลับตามรหัสสินค้า) */
  camp_item(ctx, w, h, t, sc, tm) {
    const u = unit(w, h);
    const it = sc.items[0];
    const accent = sc.options.accent || "#D9467A";
    const pop = (start: number) => { const p = prog(t, start, 0.35); return { k: p > 0 ? easeOutBack(p) : 0, a: clamp(p * 3) }; };
    const variant = it ? [...it.code].reduce((a, c) => a + c.charCodeAt(0), 0) % 2 : 0;
    const pct = discountPct(sc.texts);
    const name = it?.name || it?.code || "";
    ctx.save(); ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
    const word = (txt: string, x: number, y: number, style: string, px: number, color: string, start: number, maxW = w * 0.84) => {
      if (!txt) return; const q = pop(start); if (q.k <= 0) return;
      fit(ctx, txt, style, px, maxW, sc.font);
      ctx.save(); ctx.globalAlpha *= q.a; ctx.translate(x, y); ctx.scale(q.k, q.k); ctx.fillStyle = color; ctx.fillText(txt, 0, 0); ctx.restore();
    };
    const dot = (x: number, y: number, r: number, color: string, start: number) => {
      const q = pop(start); if (q.k <= 0) return;
      ctx.save(); ctx.globalAlpha *= q.a; ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r * q.k, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    };
    const product = (cx: number, cy: number, bw: number, bh: number, rot: number) => {
      if (!it) return;
      const p = prog(t, tm.items[0], 0.45 / speedOf(sc, it)); if (p <= 0) return;
      const q = entrance(sc, p, it), bob = p >= 1 ? Math.sin((t - tm.items[0]) * 2) * 8 * u : 0;
      floatProduct(ctx, it, cx + q.dx * bw, cy + q.dy * bh + bob, bw, bh, q.scale, q.alpha, rot + q.rot, sc.font, !!sc.options.card, q);
    };
    if (variant === 0) {
      word(pct ? tr("ส่วนลด", "Discount") : tr("ราคาพิเศษ", "Special price"), w * 0.083, h * 0.12, "500", 52 * u, "#3A2F2A", tm.title);
      word(pct ? `${pct}%` : sc.texts.price || "", w * 0.083, h * 0.22, "800", 160 * u, "#1E1D1A", tm.title + 0.2);
      dot(w * 0.84, h * 0.4, 30 * u, "#F7D88A", tm.items[0] + 0.3);
      product(w * 0.5, h * 0.52, w * 0.56, h * 0.36, -0.14);
      word(name, w * 0.083, h * 0.78, "700", 50 * u, "#3A2F2A", tm.items[0] + 0.5);
    } else {
      dot(w * 0.2, h * 0.12, 48 * u, "#B8E6C9", tm.title);
      product(w * 0.66, h * 0.26, w * 0.5, h * 0.3, 0.17);
      word(name, w * 0.083, h * 0.56, "800", 96 * u, "#1E1D1A", tm.title + 0.3);
      word(pct ? tr(`ลด ${pct}%`, `${pct}% off`) + (sc.texts.price ? ` · ${sc.texts.price}` : "") : sc.texts.price || sc.texts.subtitle || "", w * 0.083, h * 0.64, "700", 56 * u, accent, tm.title + 0.6);
    }
    ctx.restore();
  },

  /** แคมเปญ ฉากปิด — พื้นชมพู · ช่วงโปร (ข้อความรอง) · เลขเทศกาลตัวโต · สินค้ารวม · ชื่อแบรนด์ */
  camp_close(ctx, w, h, t, sc, tm) {
    const u = unit(w, h);
    ctx.fillStyle = "#F39BBE"; ctx.fillRect(0, 0, w, h);
    const fest = festivalOf(sc.options.festival);
    const pop = (start: number) => { const p = prog(t, start, 0.35); return { k: p > 0 ? easeOutBack(p) : 0, a: clamp(p * 3) }; };
    const center = (txt: string, y: number, style: string, px: number, color: string, start: number) => {
      if (!txt) return; const q = pop(start); if (q.k <= 0) return;
      fit(ctx, txt, style, px, w * 0.86, sc.font);
      ctx.save(); ctx.globalAlpha *= q.a; ctx.translate(w / 2, y); ctx.scale(q.k, q.k);
      ctx.fillStyle = color; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(txt, 0, 0); ctx.restore();
    };
    center(sc.texts.subtitle || "", h * 0.1, "500", 30 * u, "#5E1431", tm.title);
    center(fest?.big || sc.texts.title || "", h * 0.175, "800", Math.min(170 * u, h * 0.13), "#FFE8F1", tm.title + 0.1);
    center(sc.texts.brand || (fest?.big ? sc.texts.title || "" : ""), h * 0.255, "700", 52 * u, "#FFE8F1", tm.title + 0.3);
    const its = sc.items.slice(0, 6), n = its.length;
    if (!n) return;
    const cols = Math.min(3, n), rows = Math.ceil(n / cols), gap = 18 * u;
    const gx = w * 0.083, gw = w - gx * 2, cellW = (gw - gap * (cols - 1)) / cols;
    const tall = h / w > 1.4;
    const cellH = Math.min(cellW * 1.2, ((tall ? 0.25 : 0.28) * h - gap * (rows - 1)) / rows);
    const gy = h * (tall ? 0.3 : 0.33);
    its.forEach((it, i) => {
      const r = Math.floor(i / cols), c = i % cols, inRow = Math.min(cols, n - r * cols);
      const x0 = gx + (gw - (inRow * cellW + (inRow - 1) * gap)) / 2;
      const p = prog(t, tm.items[i], 0.45 / speedOf(sc, it)); if (p <= 0) return;
      const q = entrance(sc, p, it);
      const cx = x0 + c * (cellW + gap) + cellW / 2, cy = gy + r * (cellH + gap) + cellH / 2;
      ctx.save(); ctx.globalAlpha *= clamp(q.alpha); ctx.translate(cx + q.dx * cellW, cy + q.dy * cellH); ctx.rotate(q.rot);
      if (!applyPoseEx(ctx, q.scale, cellW, cellH, q)) { ctx.restore(); return; }
      ctx.shadowColor = "rgba(94,20,49,0.25)"; ctx.shadowBlur = 14 * u; ctx.shadowOffsetY = 6 * u;
      ctx.fillStyle = "#ffffff"; rr(ctx, -cellW / 2, -cellH / 2, cellW, cellH, 16 * u); ctx.fill();
      ctx.shadowColor = "transparent";
      photoCard(ctx, it, -cellW / 2, -cellH / 2, cellW, cellH, 16 * u, sc.font, "#ffffff");
      ctx.restore();
    });
  },
};
/** ปุ่ม "แคมเปญหลายฉาก" ในรายการเทมเพลต — ถ้าค้างเป็นฉากเดี่ยว วาดเป็นฉากเปิด */
TEMPLATE_ENGINES.campaign = TEMPLATE_ENGINES.camp_open;

/* ───────── จังหวะตั้งต้น · ความยาวท่าเข้า · PNG · ข้อความกลางที่ซ่อน ───────── */
const r2 = (x: number) => Math.round(x * 100) / 100;
const seq = (n: number, start: number, step: number) => Array.from({ length: n }, (_, i) => r2(start + i * step));

/** จังหวะตั้งต้นของเทมเพลตในไฟล์นี้ · ไม่ใช่เทมเพลตในไฟล์นี้ = null (ใช้ของ render.ts) */
export function templateTiming(engine: string, n: number): FullTiming | null {
  const T = (o: Omit<FullTiming, "end"> & { end?: number }, tail = 2.6): FullTiming => ({ ...o, end: o.end ?? r2(Math.max(o.cta, o.price) + tail) });
  switch (engine) {
    case "unbox": { const title = r2(1.7 + Math.max(1, n) * 0.8 + 0.1); return T({ title, subtitle: r2(title + 0.3), items: seq(n, 1.7, 0.8), price: r2(title + 0.7), cta: r2(title + 1.15) }, 2.2); }
    case "slide": return T({ title: 0.4, subtitle: 0.6, items: seq(n, 0.1, 0.12), price: 2.6, cta: 3.05 }, 3.2);
    case "price": return T({ title: 0.05, subtitle: 0.25, items: seq(n, 0.15, 0), price: 1.3, cta: 2.1 }, 2.6);
    case "hero": { const last = 0.65 + Math.max(3, n - 1) * 0.25; return T({ title: 0.05, subtitle: 0.25, items: [0.15, ...seq(Math.max(0, n - 1), 0.65, 0.25)].slice(0, n), price: r2(last + 0.3), cta: r2(last + 0.75) }); }
    case "kb": return T({ title: 0.3, subtitle: 0.5, items: seq(n, 0, 0), price: 1.0, cta: 1.0, end: 6 });
    case "ba": return T({ title: 0.05, subtitle: 0.25, items: [0, 0.7, ...seq(Math.max(0, n - 2), 0.7, 0)].slice(0, n), price: 2.8, cta: 3.25 }, 2.4);
    case "camp_open": case "campaign": return T({ title: 0.25, subtitle: 0.45, items: seq(n, 1.0, 0), price: 1.0, cta: 1.0, end: 2.8 });
    case "camp_item": return T({ title: 0.1, subtitle: 0.3, items: seq(n, 0.4, 0), price: 0.6, cta: 0.6, end: 3 });
    case "camp_close": { const price = r2(0.6 + Math.min(6, Math.max(1, n)) * 0.15 + 0.3); return T({ title: 0.1, subtitle: 0.25, items: seq(n, 0.6, 0.15), price, cta: r2(price + 0.45) }, 2.4); }
    default: return null;
  }
}
/** ความยาวท่าเข้าของแต่ละชิ้น (วินาที) — แถบในแถบเวลาละเอียด */
export const TEMPLATE_ITEM_LEN: Record<string, number> = {
  unbox: 0.8, slide: 0.5, price: 0.5, hero: 0.45, kb: 0.4, ba: 1.8, camp_open: 0.4, campaign: 0.4, camp_item: 0.45, camp_close: 0.45,
};
/** เทมเพลตไหนวางสินค้าลอย (ควร PNG พื้นใส) */
export const TEMPLATE_NEEDS_PNG: Record<string, boolean> = {
  unbox: false, slide: false, price: true, hero: true, kb: false, ba: false, camp_open: false, campaign: true, camp_item: true, camp_close: false,
};
/** ข้อความกลาง (หัวข้อ/ข้อความรอง/ราคา/ปุ่ม) ที่เทมเพลตวาดเองหรือไม่ใช้ — ตัววาดกลางจะข้ามชิ้นเหล่านี้ */
export const TEMPLATE_HIDE_TEXTS: Record<string, TextKey[]> = {
  unbox: ["title", "subtitle", "price", "cta"], slide: ["title", "price", "cta"], price: ["price", "cta"], kb: ["price", "cta"],
  camp_open: ["title", "subtitle", "price", "cta"], campaign: ["title", "subtitle", "price", "cta"],
  camp_item: ["title", "subtitle", "price", "cta"], camp_close: ["title", "subtitle"],
};
/** ฉากเดียวกันแต่ข้อความที่เทมเพลตวาดเองถูกเอาออก (ส่งให้ตัววาดข้อความกลาง) */
export function sharedTextsOf(sc: PromoScene): PromoScene {
  const hide = TEMPLATE_HIDE_TEXTS[sc.engine];
  if (!hide?.length) return sc;
  const texts = { ...sc.texts };
  for (const k of hide) { delete texts[k]; if (k === "price") delete texts.old_price; }
  return { ...sc, texts };
}
/** เทมเพลตที่ใช้ "ท่าโผล่" จากคลังท่าได้ */
export const MOTION_ENGINES = new Set(["pop", "unbox", "price", "hero", "camp_item", "camp_close"]);
export const engineUsesMotion = (engine: string) => MOTION_ENGINES.has(engine);
/** ช่องข้อความเพิ่มที่เทมเพลตใช้ (โชว์ในแผงข้อความเมื่อมีฉากที่ใช้) */
export const TEMPLATE_EXTRA_TEXTS: Record<string, ("brand" | "hl1" | "hl2" | "hl3")[]> = {
  unbox: ["brand"], camp_close: ["brand"], kb: ["hl1", "hl2", "hl3"],
};
/** คำอธิบายสั้นว่าเทมเพลตใช้ของในงานยังไง [ไทย, อังกฤษ] */
export const TEMPLATE_HINT: Record<string, [string, string]> = {
  unbox: ["หัวข้อ = ข้อความปิดตัวเอียง · ชื่อแบรนด์ขึ้นใต้ข้อความปิด · สินค้าโผล่ทีละชิ้นกลางจอ", "Headline = italic closing line · brand name below it · products pop one at a time"],
  slide: ["หัวข้อ = แถบชื่อคอลเลกชันสีมินต์ · การ์ดเลื่อนไปเรื่อย ๆ", "Headline = mint collection bar · cards keep scrolling"],
  price: ["ใช้สินค้าชิ้นแรก · ใส่ราคาเดิม + ราคาโปร จะเห็นราคาเดิมขีดฆ่าและป้ายราคาใหม่เด้ง", "Uses the first product · fill in old + promo price for the strike-through and bouncing tag"],
  hero: ["ชิ้นแรก = สินค้าหลักกลางจอ · ชิ้นที่ 2-4 ลอยเป็นของตกแต่งรอบ ๆ", "1st product = hero in the middle · products 2-4 float around as decorations"],
  kb: ["ใช้รูปสินค้าชิ้นแรกเต็มจอ (รูปมีพื้นหลังสวยกว่า) · ใส่จุดเด่น 1-3 ในแผงข้อความ", "Uses the first product photo full screen (photos with a background look best) · fill highlights 1-3 in the text panel"],
  ba: ["สินค้าชิ้นที่ 1 = รูปก่อน · ชิ้นที่ 2 = รูปหลัง (เรียงลำดับในแถวสินค้าด้านบน)", "Product 1 = before · product 2 = after (reorder in the product row above)"],
  campaign: ["กดแล้วสร้างชุด 5 ฉาก: เปิดเทศกาล → แกะกล่อง → ฉากละสินค้า → ปิดรวมสินค้า", "Creates a scene set: festival opening → unbox → one scene per product → closing"],
  camp_open: ["ชื่อเทศกาล (ถ้าเลือกชุดเทศกาล) + หัวข้อ · กล่องของขวัญหล่นลงมา", "Festival name (if a festival pack is on) + headline · a gift box drops in"],
  camp_item: ["ใช้สินค้าชิ้นแรกของฉาก · ส่วนลด % คิดจากราคาเดิม/ราคาโปร", "Uses the scene's first product · discount % comes from old/promo price"],
  camp_close: ["ข้อความรอง = ช่วงวันโปร · ชื่อแบรนด์ใต้เลขเทศกาล · สินค้ารวมสูงสุด 6 ชิ้น", "Subheading = promo dates · brand under the festival number · up to 6 products"],
};
/** เทมเพลตย่อยของชุดแคมเปญ (ไม่ต้องโชว์เป็นตัวเลือกหลักก็ได้ แต่ใช้เดี่ยวได้) */
export const CAMPAIGN_PARTS = { open: "camp_open", unbox: "unbox", item: "camp_item", close: "camp_close" } as const;
export const CAMPAIGN_MAX_ITEMS = 6;
