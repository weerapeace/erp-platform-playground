/**
 * ✂️ ภาพสรุป JPEG ของกระเป๋า 1 ใบ — ใช้ทั้งปุ่ม "โหลด JPEG" และหน้าพิมพ์ใบตัดผ้า (ตัววาดตัวเดียว)
 *   mode "ai" (ให้ ChatGPT สร้างรูป · 2026-11-30): กล่องคำสั่ง (อังกฤษ+ไทย) · รูปกระเป๋าแต่ละด้าน + หมุดตัวอักษรชี้ชิ้น · ชิ้นที่ตัด · ไม่ใส่ผ้าทั้งผืน
 *   mode "full" (ใบตัด/หน้าพิมพ์): แบบเดิม — รูปกระเป๋าด้านแรก (มีหมุด) + ผ้าทั้งผืนพร้อมตำแหน่งชิ้น
 *   ส่วนบน: รูปกระเป๋า (ทรงที่จะตัดประกอบ) + ผ้าทั้งผืนพร้อมตำแหน่งชิ้น (ใบนี้มีสี+ป้าย A,B… · ใบอื่นเส้นประจาง)
 *   ส่วนกลาง: ชิ้นที่ตัดออกมาจากผ้าจริง (หมุนกลับตั้งตรงตามแบบ · สัดส่วนขนาดเท่ากันทุกชิ้น)
 *   ส่วนล่าง: คำอธิบายทีละชิ้น (ส่วนไหนของกระเป๋า · ขนาด · ตัดจากตรงไหนของผ้า) — lib/fabric-lay describePlaced
 *   รูป r2 ต้องโหลดแบบ crossOrigin (loadImageEl) ไม่งั้น toBlob พัง — docs/image-worker.md
 */
import { loadImageEl } from "@/components/image-crop-picker";
import { bagLetters, describePlaced, partLabel, partLabelEn, pieceLocal, polyBoxOf, sizeLabel, type LayPiece, type Placed, type M6 } from "@/lib/fabric-lay";
import type { Pt } from "@/lib/pattern-shape";
import { drawCallout, pinTitles, type CalloutPiece, type CalloutPin } from "./callout";

export type SummaryInput = {
  fabricUrl: string; W: number; H: number; fabricName: string; planName: string;
  bag: { key: string; label: string; color: string; name: string; image: string | null; note?: string | null; pieces: LayPiece[]; views?: SummaryView[]; /** สรุปวัสดุสีพื้นต่อกลุ่ม (ใบตัด) */ materials?: string[]; /** รูปที่ AI สร้าง (ใบตัด · ใต้รูปทรงกระเป๋า) */ aiImage?: string | null;
    /** รูปมุม 3D ผ้าจริง (ใบตัด · คอลัมน์ซ้าย) · size s = 2 รูปต่อแถว / l = แถวละรูป · noShape = ไม่วาดรูปทรงจากแบบตัด */ shots3d?: string[]; shotSize?: "s" | "l"; noShape?: boolean };
  placed: Placed[];
  mode?: "ai" | "full";
  /** คำสั่งสร้างรูป (mode ai) */ prompt?: { en: string; th: string };
};
/** รูปกระเป๋า 1 ด้าน + หมุด (x,y = 0–1 ในกรอบจัตุรัส แบบเดียวกับหน้าแบบตัด) */
export type SummaryView = { label: string; image: string | null; pins: { piece: LayPiece; x: number; y: number }[] };

const FONT = `"Sarabun", "Noto Sans Thai", Tahoma, sans-serif`;
const OUT_W = 2000, PAD = 48;

const mul = (A: M6, B: M6): M6 => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
const inv = (m: M6): M6 => { const [a, b, c, d, e, f] = m; const det = a * d - b * c || 1e-12; return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det]; };
const ap = (m: M6, [u, v]: Pt): Pt => [m[0] * u + m[2] * v + m[4], m[1] * u + m[3] * v + m[5]];

/** ตัดข้อความไทย/อังกฤษให้พอดีความกว้าง (ไทยไม่มีช่องว่าง → ตัดตามคำด้วย Intl.Segmenter ถ้ามี) */
function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const seg = typeof Intl !== "undefined" && "Segmenter" in Intl
    ? [...new (Intl as unknown as { Segmenter: new (l: string, o: { granularity: string }) => { segment: (s: string) => Iterable<{ segment: string }> } }).Segmenter("th", { granularity: "word" }).segment(text)].map((s) => s.segment)
    : [...text];
  const lines: string[] = [];
  let cur = "";
  for (const s of seg) {
    if (ctx.measureText(cur + s).width > maxW && cur) { lines.push(cur.trimEnd()); cur = s.trimStart(); }
    else cur += s;
  }
  if (cur) lines.push(cur);
  return lines;
}

function pathOf(ctx: CanvasRenderingContext2D, P: Pt[], m: (p: Pt) => Pt) {
  ctx.beginPath();
  P.forEach((p, i) => { const [x, y] = m(p); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
  ctx.closePath();
}

/** กรอบแสดงชิ้น "ตั้งตรง แต่คงการพลิก" (ชิ้นคู่ที่พลิก = เห็นรูปทรงกลับด้าน ผ้าไม่กลับ — แบบที่ช่างเห็นตอนตัดจริง) */
function showFrame(p: Placed): { M: M6; shape: (q: Pt) => Pt } {
  const F: M6 = p.item.flip ? [-1, 0, 0, 1, p.local.w, 0] : [1, 0, 0, 1, 0, 0];
  return { M: mul(p.m, F), shape: (q) => ap(F, q) };
}

export async function renderBagSummary(inp: SummaryInput): Promise<HTMLCanvasElement> {
  const { W, H, bag } = inp;
  const mine = inp.placed.filter((p) => p.bag.key === bag.key);
  const letters = bagLetters(inp.placed, bag.key, bag.pieces);
  const order = [...mine].sort((a, b) => (letters.get(a.item.id) ?? "").localeCompare(letters.get(b.item.id) ?? "", "en", { numeric: true }));
  const ai = inp.mode === "ai";
  const views: SummaryView[] = bag.views?.length ? bag.views : [{ label: "ด้านหน้า", image: bag.image, pins: [] }];
  const [fab, aiImg, ...viewImgs] = await Promise.all([loadImageEl(inp.fabricUrl), !ai && bag.aiImage ? loadImageEl(bag.aiImage).catch(() => null) : Promise.resolve(null), ...views.map((v) => (v.image ? loadImageEl(v.image).catch(() => null) : Promise.resolve(null)))]);
  const bagImg = viewImgs[0] ?? null;
  const shotImgs = !ai && bag.shots3d?.length ? (await Promise.all(bag.shots3d.map((u) => loadImageEl(u).catch(() => null)))).filter((x): x is HTMLImageElement => !!x) : [];
  const noShape = !!bag.noShape && shotImgs.length > 0;
  const lettersOf = (pieceId: string) => order.filter((p) => p.piece.id === pieceId).map((p) => letters.get(p.item.id) ?? "").filter(Boolean).join(",");

  // ── ขนาดส่วนต่าง ๆ ──
  const bagBox = 480;
  const fabW = OUT_W - PAD * 3 - bagBox, fabS = fabW / W, fabH = H * fabS;
  // mode ai: กล่องคำสั่ง + แถวรูปแต่ละด้าน แทนผ้าทั้งผืน
  const m0 = document.createElement("canvas").getContext("2d")!;
  m0.font = `bold 27px ${FONT}`;
  const enLines = ai && inp.prompt ? wrap(m0, inp.prompt.en, OUT_W - PAD * 2 - 48) : [];
  m0.font = `25px ${FONT}`;
  const thLines = ai && inp.prompt ? wrap(m0, inp.prompt.th, OUT_W - PAD * 2 - 48) : [];
  const cmdH = ai && inp.prompt ? 70 + enLines.length * 38 + 14 + thLines.length * 35 + 34 : 0;
  const nV = views.length, perRow = Math.min(nV, 3), vGap = 32;
  const vBox = Math.min(560, (OUT_W - PAD * 2 - vGap * (perRow - 1)) / perRow);
  const viewsH = Math.ceil(nV / perRow) * (vBox + 56);
  // มุม 3D: กว้างเท่าคอลัมน์รูปกระเป๋า · s = 2 ต่อแถว (สี่เหลี่ยม) / l = แถวละรูป (สูง 3/4)
  const sGap = 16, sPer = bag.shotSize === "l" ? 1 : 2, sW = (bagBox - sGap * (sPer - 1)) / sPer, sH = sPer === 1 ? Math.round(sW * 0.75) : sW;
  const shotsH = shotImgs.length ? Math.ceil(shotImgs.length / sPer) * (sH + sGap) + 40 : 0;
  const shapeH = noShape ? 0 : bagBox + 40;
  const top = 150 + cmdH, row1 = ai ? viewsH : Math.max(shapeH + (aiImg ? bagBox + 60 : 0) + shotsH, fabH + 40);
  // ชิ้นที่ตัด: สเกลเดียวกันทุกชิ้น ให้ชิ้นใหญ่สุดสูง/กว้างไม่เกิน 520
  const maxSide = Math.max(1, ...order.map((p) => Math.max(p.local.w, p.local.h)));
  const pieceS = Math.min(520 / maxSide, 24);
  const cells: { p: Placed; x: number; y: number; w: number; h: number }[] = [];
  let cx = PAD, cy = 0, rowH = 0;
  for (const p of order) {
    const w = p.local.w * pieceS, h = p.local.h * pieceS;
    const cw = Math.max(w, 220);
    if (cx + cw > OUT_W - PAD && cx > PAD) { cx = PAD; cy += rowH + 70; rowH = 0; }
    cells.push({ p, x: cx, y: cy, w, h });
    cx += cw + 40; rowH = Math.max(rowH, h);
  }
  const piecesH = order.length ? cy + rowH + 70 : 0;

  const meas = document.createElement("canvas").getContext("2d")!;
  meas.font = `26px ${FONT}`;
  const descOf = (p: Placed) => {
    if (!ai) return describePlaced(p, letters.get(p.item.id) ?? "", W, H);
    const s = polyBoxOf(p.local.sew);
    return [`${letters.get(p.item.id) ?? ""} = ${partLabel(p.piece.part)} (${partLabelEn(p.piece.part)})`, p.piece.name, `ขนาดสำเร็จ ${sizeLabel(s.w, s.h)}`, p.piece.note, p.item.note].filter(Boolean).join(" · ");
  };
  const descLines = order.flatMap((p) => wrap(meas, descOf(p), OUT_W - PAD * 2 - 20).map((t, i) => ({ t, first: i === 0 })));
  const noteLines = [...(bag.note ? wrap(meas, `หมายเหตุแบบตัด: ${bag.note}`, OUT_W - PAD * 2) : []), ...(!ai && bag.materials?.length ? ["วัสดุสีพื้น (ไม่ได้ตัดจากผ้านี้):", ...bag.materials.flatMap((m) => wrap(meas, `• ${m}`, OUT_W - PAD * 2))] : [])];
  const descH = (descLines.length + noteLines.length) * 38 + 90;

  const H_OUT = Math.round(top + row1 + 60 + piecesH + descH + PAD);
  const cv = document.createElement("canvas");
  cv.width = OUT_W; cv.height = H_OUT;
  const ctx = cv.getContext("2d")!;
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, OUT_W, H_OUT);
  ctx.textBaseline = "top";

  // ── หัว ──
  ctx.fillStyle = bag.color; ctx.fillRect(0, 0, 14, H_OUT);
  ctx.fillStyle = "#0f172a"; ctx.font = `bold 44px ${FONT}`;
  ctx.fillText(`${bag.label} · ${bag.name}`.slice(0, 80), PAD, 36);
  ctx.fillStyle = "#475569"; ctx.font = `28px ${FONT}`;
  ctx.fillText(`ผ้า: ${inp.fabricName} (${sizeLabel(W, H)}) · แผน: ${inp.planName} · ${mine.length} ชิ้น`, PAD, 94);

  // ── กล่องคำสั่งให้ AI ──
  if (cmdH) {
    const y0 = 140;
    ctx.fillStyle = "#eef2ff"; ctx.strokeStyle = "#4f46e5"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.roundRect(PAD, y0, OUT_W - PAD * 2, cmdH - 24, 18); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#3730a3"; ctx.font = `bold 26px ${FONT}`; ctx.fillText("INSTRUCTION FOR AI · คำสั่งสร้างรูป", PAD + 24, y0 + 20);
    let yy = y0 + 64;
    ctx.fillStyle = "#1e1b4b"; ctx.font = `bold 27px ${FONT}`;
    for (const l of enLines) { ctx.fillText(l, PAD + 24, yy); yy += 38; }
    yy += 14; ctx.fillStyle = "#4338ca"; ctx.font = `25px ${FONT}`;
    for (const l of thLines) { ctx.fillText(l, PAD + 24, yy); yy += 35; }
  }
  // หมุดบนรูปกระเป๋า (กรอบจัตุรัส · ภาพพอดีกรอบ — แบบเดียวกับหน้าแบบตัด)
  const drawView = (img: HTMLImageElement | null, v: SummaryView, x: number, y: number, box: number) => {
    ctx.fillStyle = "#f1f5f9"; ctx.fillRect(x, y, box, box);
    if (img) { const k = Math.min(box / img.naturalWidth, box / img.naturalHeight); const w = img.naturalWidth * k, h = img.naturalHeight * k; ctx.drawImage(img, x + (box - w) / 2, y + (box - h) / 2, w, h); }
    else { ctx.fillStyle = "#94a3b8"; ctx.font = `26px ${FONT}`; ctx.fillText("(ไม่มีรูปกระเป๋า)", x + box / 2 - 100, y + box / 2 - 13); }
    for (const pin of v.pins) {
      const L = lettersOf(pin.piece.id); if (!L) continue;
      const px = x + pin.x * box, py2 = y + pin.y * box;
      ctx.font = `bold 30px ${FONT}`; const tw = ctx.measureText(L).width, r = Math.max(22, tw / 2 + 12);
      ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(px, py2, r + 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = bag.color; ctx.beginPath(); ctx.arc(px, py2, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#ffffff"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(L, px, py2); ctx.textAlign = "left"; ctx.textBaseline = "top";
    }
  };
  if (ai) {
    views.forEach((v, i) => {
      const x = PAD + (i % perRow) * (vBox + vGap), y = top + Math.floor(i / perRow) * (vBox + 56);
      drawView(viewImgs[i] ?? null, v, x, y, vBox);
      ctx.fillStyle = "#0f172a"; ctx.font = `bold 26px ${FONT}`;
      ctx.fillText(`${v.label}${v.pins.length ? "" : " (ยังไม่ปักหมุด)"}`, x, y + vBox + 10);
    });
  }

  // ── รูปกระเป๋า + ผ้าทั้งผืน (mode full) ──
  const by = top;
  if (!ai) {
  if (!noShape) {
    drawView(bagImg, views[0], PAD, by, bagBox);
    ctx.fillStyle = "#334155"; ctx.font = `24px ${FONT}`;
    ctx.fillText("ทรงกระเป๋าที่จะตัดประกอบ", PAD, by + bagBox + 8);
  }
  if (aiImg) {
    const ay = by + shapeH + (noShape ? 0 : 20);
    ctx.fillStyle = "#f1f5f9"; ctx.fillRect(PAD, ay, bagBox, bagBox);
    const k = Math.min(bagBox / aiImg.naturalWidth, bagBox / aiImg.naturalHeight), w = aiImg.naturalWidth * k, h = aiImg.naturalHeight * k;
    ctx.drawImage(aiImg, PAD + (bagBox - w) / 2, ay + (bagBox - h) / 2, w, h);
    ctx.fillStyle = "#334155"; ctx.font = `24px ${FONT}`;
    ctx.fillText("รูปที่ AI สร้าง (ภาพประกอบ)", PAD, ay + bagBox + 8);
  }
  // ── มุม 3D จากผ้าจริง ──
  if (shotImgs.length) {
    const sy = by + shapeH + (aiImg ? bagBox + 60 : 0);
    shotImgs.forEach((im, i) => {
      const x = PAD + (i % sPer) * (sW + sGap), y = sy + Math.floor(i / sPer) * (sH + sGap);
      ctx.fillStyle = "#ffffff"; ctx.fillRect(x, y, sW, sH);
      const k = Math.min(sW / im.naturalWidth, sH / im.naturalHeight), w = im.naturalWidth * k, h = im.naturalHeight * k;
      ctx.drawImage(im, x + (sW - w) / 2, y + (sH - h) / 2, w, h);
      ctx.strokeStyle = "#e2e8f0"; ctx.lineWidth = 2; ctx.strokeRect(x, y, sW, sH);
    });
    ctx.fillStyle = "#334155"; ctx.font = `24px ${FONT}`;
    ctx.fillText("โมเดล 3D จากผ้าที่วางจริง", PAD, sy + Math.ceil(shotImgs.length / sPer) * (sH + sGap) - 4);
  }

  // ── ผ้าทั้งผืน + ตำแหน่งชิ้น ──
  const fx = PAD * 2 + bagBox, fy = top;
  ctx.drawImage(fab, fx, fy, fabW, fabH);
  ctx.strokeStyle = "rgba(255,255,255,0.35)"; ctx.lineWidth = 1;
  for (let x = 10; x < W; x += 10) { ctx.beginPath(); ctx.moveTo(fx + x * fabS, fy); ctx.lineTo(fx + x * fabS, fy + fabH); ctx.stroke(); }
  for (let y = 10; y < H; y += 10) { ctx.beginPath(); ctx.moveTo(fx, fy + y * fabS); ctx.lineTo(fx + fabW, fy + y * fabS); ctx.stroke(); }
  const toFab = (q: Pt): Pt => [fx + q[0] * fabS, fy + q[1] * fabS];
  for (const p of inp.placed.filter((q) => q.bag.key !== bag.key)) {
    pathOf(ctx, p.cut, toFab); ctx.setLineDash([8, 6]); ctx.strokeStyle = "rgba(255,255,255,0.8)"; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
  }
  for (const p of mine) {
    pathOf(ctx, p.cut, toFab);
    ctx.fillStyle = `${bag.color}33`; ctx.fill();
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 6; ctx.stroke();
    ctx.strokeStyle = bag.color; ctx.lineWidth = 3; ctx.stroke();
    const b = polyBoxOf(p.cut); const [lx, ly] = toFab([b.x + b.w / 2, b.y + b.h / 2]);
    const L = letters.get(p.item.id) ?? "";
    ctx.font = `bold 34px ${FONT}`; const tw = ctx.measureText(L).width;
    ctx.fillStyle = bag.color; ctx.beginPath(); ctx.arc(lx, ly, Math.max(24, tw / 2 + 12), 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffffff"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(L, lx, ly); ctx.textAlign = "left"; ctx.textBaseline = "top";
  }
  ctx.fillStyle = "#334155"; ctx.font = `24px ${FONT}`;
  ctx.fillText("ตำแหน่งชิ้นบนผ้า (เส้นตาราง = 10 ซม. · เส้นประขาว = ชิ้นของใบอื่น)", fx, fy + fabH + 8);
  }

  // ── ชิ้นที่ตัดออกมา ──
  const py = top + row1 + 60;
  ctx.fillStyle = "#0f172a"; ctx.font = `bold 30px ${FONT}`;
  if (order.length) ctx.fillText("ชิ้นที่ตัดออกมา (ขนาดเทียบกันได้)", PAD, py - 44);
  const kx = W / fab.naturalWidth, ky = H / fab.naturalHeight;
  for (const c of cells) {
    const { M, shape } = showFrame(c.p);
    const ox = c.x, oy = py + c.y;
    ctx.save();
    pathOf(ctx, c.p.local.cut, (q) => { const [u, v] = shape(q); return [ox + u * pieceS, oy + v * pieceS]; });
    ctx.clip();
    // จุดภาพของรูปผ้า → ซม. บนผ้า → กรอบชิ้น (ย้อนการวาง) → จุดบนภาพสรุป
    const Mi = inv(M);
    const T = mul([pieceS, 0, 0, pieceS, ox, oy], mul(Mi, [kx, 0, 0, ky, 0, 0]));
    ctx.setTransform(T[0], T[1], T[2], T[3], T[4], T[5]);
    ctx.drawImage(fab, 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.restore();
    const map = (q: Pt): Pt => { const [u, v] = shape(q); return [ox + u * pieceS, oy + v * pieceS]; };
    pathOf(ctx, c.p.local.cut, map); ctx.strokeStyle = bag.color; ctx.lineWidth = 3; ctx.stroke();
    for (const L of c.p.local.inner) {   // เส้นพับ / เส้นใน
      ctx.beginPath(); L.forEach((q, i) => { const [x, y] = map(q); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
      ctx.setLineDash([14, 5, 3, 5]); ctx.strokeStyle = "rgba(255,255,255,0.95)"; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
    }
    if (c.p.piece.allow) { pathOf(ctx, c.p.local.sew, map); ctx.setLineDash([10, 6]); ctx.strokeStyle = "rgba(255,255,255,0.9)"; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]); }
    const L = letters.get(c.p.item.id) ?? "";
    ctx.fillStyle = "#0f172a"; ctx.font = `bold 28px ${FONT}`;
    ctx.fillText(`${L} · ${partLabel(c.p.piece.part)}`, ox, oy + c.h + 10);
    const sew = polyBoxOf(c.p.local.sew);
    ctx.fillStyle = "#475569"; ctx.font = `22px ${FONT}`;
    ctx.fillText(`${c.p.piece.name.slice(0, 26)} · ${sizeLabel(sew.w, sew.h)}`, ox, oy + c.h + 42);
  }

  // ── คำอธิบาย ──
  let ty = py + piecesH + 10;
  ctx.fillStyle = "#0f172a"; ctx.font = `bold 30px ${FONT}`;
  ctx.fillText("ชิ้นไหนคือตรงไหน", PAD, ty); ty += 50;
  ctx.font = `26px ${FONT}`;
  for (const l of descLines) { ctx.fillStyle = l.first ? "#0f172a" : "#334155"; ctx.fillText(l.t, PAD + (l.first ? 0 : 20), ty); ty += 38; }
  ctx.fillStyle = "#7c2d12";
  for (const l of noteLines) { ctx.fillText(l, PAD, ty); ty += 38; }
  return cv;
}

export const canvasToJpeg = (cv: HTMLCanvasElement, q = 0.9): Promise<Blob> =>
  new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("สร้างรูปไม่สำเร็จ"))), "image/jpeg", q));

/** รวมหลายภาพเป็นภาพยาวภาพเดียว (เว้นเส้นคั่น) */
export function stackCanvases(cvs: HTMLCanvasElement[]): HTMLCanvasElement {
  const gap = 24, w = Math.max(...cvs.map((c) => c.width)), h = cvs.reduce((s, c) => s + c.height, 0) + gap * (cvs.length - 1);
  const out = document.createElement("canvas"); out.width = w; out.height = h;
  const x = out.getContext("2d")!; x.fillStyle = "#e2e8f0"; x.fillRect(0, 0, w, h);
  let y = 0; for (const c of cvs) { x.drawImage(c, 0, y); y += c.height + gap; }
  return out;
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// ─── JPEG ให้ AI แบบลูกศร: 1 หน้า ต่อ 1 ด้านกระเป๋า (2026-11-30 · ชิ้นรอบรูปกระเป๋า + ลูกศรชี้) ───────────
/**
 * ทุกหน้า: หัว · กล่องคำสั่ง · รูปกระเป๋าด้านนั้นกลางหน้า + ชิ้นที่มีจุดในด้านนั้นวางรอบ ๆ (ผ้าจริง) + ลูกศร
 * หน้าสุดท้ายต่อท้าย: ชิ้นที่ยังไม่ได้ชี้ในด้านไหนเลย + คำอธิบายทุกชิ้น
 * ไม่มีจุดเลยสักด้าน = ใช้ภาพแบบเดิม (renderBagSummary mode ai) 1 หน้า
 */
export type AiPlain = { piece: LayPiece; letters: string; color: string; th?: string; en?: string; material?: string; texture?: string | null };
export async function renderAiPages(inp: SummaryInput & { viewPins: { label: string; image: string | null; pins: CalloutPin[] }[]; plain?: AiPlain[]; hardware?: { color: string; th: string; en: string } | null; edge?: { color: string; th: string; en: string } | null }): Promise<HTMLCanvasElement[]> {
  const pinned = inp.viewPins.filter((v) => v.pins.length);
  if (!pinned.length) return [await renderBagSummary({ ...inp, mode: "ai" })];
  const plain = inp.plain ?? [];
  const plainIds = new Set(plain.map((x) => x.piece.id));
  const texImgs = await Promise.all(plain.map((x) => (x.texture ? loadImageEl(x.texture).catch(() => null) : Promise.resolve(null))));
  const { W, H, bag } = inp;
  const mine = inp.placed.filter((p) => p.bag.key === bag.key);
  const letters = bagLetters(inp.placed, bag.key, bag.pieces);
  const sortL = (a: Placed, b: Placed) => (letters.get(a.item.id) ?? "").localeCompare(letters.get(b.item.id) ?? "", "en", { numeric: true });
  const fab = await loadImageEl(inp.fabricUrl);
  const kx = W / fab.naturalWidth, ky = H / fab.naturalHeight;
  // ชิ้นละ 1 รูป (ตัวแรกของชิ้นนั้น) · ตัวอักษรรวมทุกตัวที่วาง (B,C)
  const cps: CalloutPiece[] = bag.pieces.flatMap((pc) => {
    const pi = plain.findIndex((x) => x.piece.id === pc.id);
    if (pi >= 0) {   // ชิ้นสีพื้น: ไม่ได้ตัดจากผ้า → เนื้อชิ้น = รูปวัตถุดิบ (ถ้ามี) หรือสีพื้น
      const x = plain[pi], tex = texImgs[pi], L = pieceLocal(pc);
      return [{
        id: pc.id, letters: x.letters, title: `${partLabel(pc.part)} · สีพื้น${x.th ?? ""}${x.material ? ` ${x.material}` : ""}`, local: L,
        paint: (ctx: CanvasRenderingContext2D, ox: number, oy: number, s: number) => {
          ctx.fillStyle = x.color; ctx.fillRect(ox, oy, L.w * s, L.h * s);
          if (tex) { const w = L.w * s, h = L.h * s, k = Math.max(w / tex.naturalWidth, h / tex.naturalHeight); ctx.globalAlpha = 0.9; ctx.drawImage(tex, ox + (w - tex.naturalWidth * k) / 2, oy + (h - tex.naturalHeight * k) / 2, tex.naturalWidth * k, tex.naturalHeight * k); ctx.globalAlpha = 1; }
        },
      }];
    }
    const its = mine.filter((p) => p.piece.id === pc.id && !plainIds.has(p.piece.id)).sort(sortL);
    if (!its.length) return [];
    const p0 = its[0];
    return [{
      id: pc.id, letters: its.map((p) => letters.get(p.item.id) ?? "").join(","), title: `${partLabel(pc.part)}${pc.name !== partLabel(pc.part) ? ` (${pc.name})` : ""}`,
      local: p0.local, flip: p0.item.flip,
      paint: (ctx: CanvasRenderingContext2D, ox: number, oy: number, s: number) => {
        const { M } = showFrame(p0);
        const T = mul([s, 0, 0, s, ox, oy], mul(inv(M), [kx, 0, 0, ky, 0, 0]));
        ctx.setTransform(T[0], T[1], T[2], T[3], T[4], T[5]); ctx.drawImage(fab, 0, 0); ctx.setTransform(1, 0, 0, 1, 0, 0);
      },
    }];
  });
  const imgs = await Promise.all(pinned.map((v) => (v.image ? loadImageEl(v.image).catch(() => null) : Promise.resolve(null))));
  const meas = document.createElement("canvas").getContext("2d")!;
  const cmdLines = (font: string, t: string) => { meas.font = font; return wrap(meas, t, OUT_W - PAD * 2 - 48); };
  const enL = inp.prompt ? cmdLines(`bold 27px ${FONT}`, inp.prompt.en) : [], thL = inp.prompt ? cmdLines(`25px ${FONT}`, inp.prompt.th) : [];
  const cmdH = inp.prompt ? 70 + enL.length * 38 + 14 + thL.length * 35 + 34 : 0;
  const pinnedIds = new Set(pinned.flatMap((v) => v.pins.map((p) => p.piece)));
  const loose = cps.filter((c) => !pinnedIds.has(c.id));
  meas.font = `26px ${FONT}`;
  const plainDesc = plain.flatMap((x) => wrap(meas, [`${x.letters} = ${partLabel(x.piece.part)} (${partLabelEn(x.piece.part)})`, x.piece.name, `สีพื้น${x.th ?? ""} (${x.en ?? ""} ${x.color})`, x.material, "ไม่ได้ตัดจากผ้าลาย"].filter(Boolean).join(" · "), OUT_W - PAD * 2 - 20));
  const hwDesc = inp.hardware ? [`อะไหล่ทั้งหมด (หัวซิป · ห่วง · ตัวล็อก) = ${inp.hardware.th} (${inp.hardware.en} ${inp.hardware.color})`] : [];
  const desc0 = mine.filter((p) => !plainIds.has(p.piece.id)).sort(sortL).flatMap((p) => {
    const s = polyBoxOf(p.local.sew);
    const t = [`${letters.get(p.item.id) ?? ""} = ${partLabel(p.piece.part)} (${partLabelEn(p.piece.part)})`, p.piece.name, `ขนาดสำเร็จ ${sizeLabel(s.w, s.h)}`, p.piece.note, p.item.note].filter(Boolean).join(" · ");
    return wrap(meas, t, OUT_W - PAD * 2 - 20);
  });
  const edgeDesc = inp.edge ? [`เพ้นท์ขอบทุกชิ้น = ${inp.edge.th} (${inp.edge.en} ${inp.edge.color})`] : [];
  const desc = [...desc0, ...plainDesc, ...hwDesc, ...edgeDesc];
  const pinNotes = pinned.flatMap((v) => { const tt = pinTitles(v.pins, cps); return v.pins.filter((p) => p.label).map((p) => `${v.label}: ${tt.get(p.id)}`); });
  const calloutH = 1150;
  return pinned.map((v, i) => {
    const last = i === pinned.length - 1;
    const looseS = loose.length ? Math.min(320 / Math.max(1, ...loose.map((c) => Math.max(c.local.w, c.local.h))), 20) : 0;
    const looseH = last && loose.length ? 70 + Math.max(...loose.map((c) => c.local.h)) * looseS + 60 : 0;
    const descH = last ? 70 + (desc.length + pinNotes.length) * 38 + 20 : 0;
    const Hh = 150 + cmdH + calloutH + 60 + looseH + descH + PAD;
    const cv = document.createElement("canvas"); cv.width = OUT_W; cv.height = Math.round(Hh);
    const ctx = cv.getContext("2d")!;
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, OUT_W, Hh); ctx.textBaseline = "top";
    ctx.fillStyle = bag.color; ctx.fillRect(0, 0, 14, Hh);
    ctx.fillStyle = "#0f172a"; ctx.font = `bold 44px ${FONT}`;
    ctx.fillText(`${bag.label} · ${bag.name}`.slice(0, 70), PAD, 36);
    ctx.fillStyle = "#475569"; ctx.font = `28px ${FONT}`;
    ctx.fillText(`รูปที่ ${i + 1}/${pinned.length} · ${v.label} · ผ้า ${inp.fabricName} · ลูกศร = ชิ้นนี้ไปอยู่ตรงนี้ของกระเป๋า`, PAD, 94);
    if (cmdH) {
      const y0 = 140;
      ctx.fillStyle = "#eef2ff"; ctx.strokeStyle = "#4f46e5"; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.roundRect(PAD, y0, OUT_W - PAD * 2, cmdH - 24, 18); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#3730a3"; ctx.font = `bold 26px ${FONT}`; ctx.fillText("INSTRUCTION FOR AI · คำสั่งสร้างรูป", PAD + 24, y0 + 20);
      let yy = y0 + 64;
      ctx.fillStyle = "#1e1b4b"; ctx.font = `bold 27px ${FONT}`; for (const l of enL) { ctx.fillText(l, PAD + 24, yy); yy += 38; }
      yy += 14; ctx.fillStyle = "#4338ca"; ctx.font = `25px ${FONT}`; for (const l of thL) { ctx.fillText(l, PAD + 24, yy); yy += 35; }
    }
    const top = 150 + cmdH;
    drawCallout(ctx, { x: PAD, y: top, w: OUT_W - PAD * 2, h: calloutH }, imgs[i] ?? null, cps, v.pins, { font: 28 });
    ctx.fillStyle = "#0f172a"; ctx.font = `bold 28px ${FONT}`; ctx.textAlign = "center";
    ctx.fillText(`รูปกระเป๋า · ${v.label}`, OUT_W / 2, top + calloutH + 12); ctx.textAlign = "left";
    let y = top + calloutH + 60;
    if (last && loose.length) {
      ctx.fillStyle = "#0f172a"; ctx.font = `bold 30px ${FONT}`; ctx.fillText("ชิ้นอื่นของกระเป๋าใบนี้ (ยังไม่ได้ชี้ตำแหน่ง)", PAD, y); y += 56;
      let x = PAD;
      for (const c of loose) {
        const w = c.local.w * looseS, h = c.local.h * looseS;
        const tf = (q: Pt): Pt => [x + (c.flip ? c.local.w - q[0] : q[0]) * looseS, y + q[1] * looseS];
        ctx.save(); pathOf(ctx, c.local.cut, tf); ctx.clip(); c.paint?.(ctx, x, y, looseS); ctx.restore();
        pathOf(ctx, c.local.cut, tf); ctx.strokeStyle = bag.color; ctx.lineWidth = 3; ctx.stroke();
        ctx.fillStyle = "#0f172a"; ctx.font = `bold 24px ${FONT}`; ctx.fillText(`${c.letters} · ${c.title}`.slice(0, 30), x, y + h + 8);
        x += Math.max(w, 240) + 40;
      }
      y += Math.max(...loose.map((c) => c.local.h)) * looseS + 60;
    }
    if (last) {
      ctx.fillStyle = "#0f172a"; ctx.font = `bold 30px ${FONT}`; ctx.fillText("ชิ้นไหนคืออะไร", PAD, y); y += 50;
      ctx.font = `26px ${FONT}`; ctx.fillStyle = "#0f172a";
      for (const l of desc) { ctx.fillText(l, PAD, y); y += 38; }
      ctx.fillStyle = "#4338ca";
      for (const l of pinNotes) { ctx.fillText(l, PAD, y); y += 38; }
    }
    return cv;
  });
}
