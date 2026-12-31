/** 🖨🎞 ใบขั้นตอนการทำ (พิมพ์) และวิดีโอขั้นตอน — ภาพถ่ายจากฉาก 3 มิติสองตัวเดียวกับที่เห็นบนจอ ไม่บันทึกอะไรเข้าระบบ */
import { OPS, buildAt, type BagStep, type Op } from "@/lib/bag-reverse-steps";
import type { L2, PieceId, ReverseState } from "@/lib/bag-reverse";
import { isAddon } from "@/lib/bag-reverse-addons";
import type { PocketModel } from "@/lib/bag-reverse-pockets";
import { skinFor } from "@/lib/bag-reverse-look";
import { moodBg } from "@/components/bag-look-3d/mood";
import type { BagScene } from "./scene";
import type { StepScene, StepSpec } from "./step-scene";

/** ท่าหนึ่งเล่นกี่วินาทีที่ความเร็วปกติ */
export const DUR: Partial<Record<Op, number>> = { cut: 3.4, mark: 2.6, sew: 2.8, open: 3.2, bind: 3.4, turn: 3.6, check: 3.2, clip: 1.6, half: 2, press: 2, set: 2.2, spread: 3.6, hook: 3, stuff: 2.6, roll: 3.2, thread: 2.8, cross: 3.2, hand: 3, pipe: 2.8, burn: 2 };
export const durOf = (o: Op) => DUR[o] ?? 2.3;

/** ข้อมูลที่ฉากซูมใช้ของขั้นนี้ */
export function specFor(m: PocketModel, S: ReverseState, s: BagStep): StepSpec {
  const own = s.ids.filter((i): i is PieceId => i !== "TR" && !isAddon(i) && m.shown(i)), id = own.find((i) => !m.isLin(i)) ?? own[0] ?? "F", c = S.col, p = m.piece(m.shown(id) ? id : "F");
  return { key: `${s.key}|${p.id}|${p.w.toFixed(1)}|${p.h.toFixed(1)}`, ops: s.ops, seam: s.seam, outline: p.cut, skin: skinFor(S, id), leather: S.fab === "pu", col: { out: c.body, lin: c.lining, zip: c.zip, hard: c.label, tape: c.bind } };
}
type Pack = { m: PocketModel; S: ReverseState; steps: BagStep[]; bag: BagScene; close: StepScene; pick: (l: L2) => string; en: boolean };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);
const paper = (w: number, h: number, bg: string) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d")!; g.fillStyle = bg; g.fillRect(0, 0, w, h); return { c, g }; };

/** เปิดหน้าต่างพิมพ์ · false = เบราว์เซอร์บล็อกหน้าต่าง */
export async function printSteps(k: Pack & { title: string; every: boolean }): Promise<boolean> {
  const win = window.open("", "_blank", "width=980,height=760"); if (!win) return false;
  const { m, S, steps, bag, close, pick, en } = k, cards: string[] = [], total = steps.reduce((a, s) => a + (s.min ?? 0), 0);
  win.document.write(`<!DOCTYPE html><meta charset="utf-8"><p style="font-family:system-ui;padding:24px">${en ? "Preparing…" : "กำลังเตรียมใบขั้นตอน…"}</p>`);
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i], sp = specFor(m, S, s), last = s.ops.length - 1, { c, g } = paper(520, 380, moodBg(S.light.mood)); bag.build(buildAt(m, steps, i, last, 0.55)); bag.snap(g, 0, 0, 520, 380, true);
    const ops = s.ops.map((o, j) => ({ o, j })).filter((q) => k.every || q.j === last), shots = ops.map(({ o, j }) => `<figure><img src="${close.shot(sp, j, o === "turn" || o === "check" ? 1 : 0.62)}"><figcaption><b>${j + 1}. ${esc(pick(OPS[o].name))}</b> ${esc(pick(OPS[o].how))}<br><i>${esc(pick(OPS[o].tool))}</i></figcaption></figure>`).join("");
    cards.push(`<section><h2><span>${i + 1}</span>${esc(pick(s.title))}${s.min != null ? `<em>${s.min} ${en ? "min" : "นาที"}</em>` : ""}</h2><p>${esc(pick(s.how))}</p>${s.seam && s.kind === "seam" ? `<p class="d">${en ? "Machine" : "เครื่อง"}: ${esc(pick(s.seam.machine))} · ${en ? "Allowance" : "เผื่อ"}: ${esc(pick(s.seam.cut))}</p>` : ""}${s.note ? `<p class="n">${en ? "Note" : "โน้ต"}: ${esc(s.note)}</p>` : ""}<div class="g" style="grid-template-columns:repeat(${Math.max(4, Math.min(6, ops.length + 1))},1fr)"><figure class="b"><img src="${c.toDataURL("image/jpeg", 0.86)}"><figcaption>${en ? "Whole bag at this step" : "ทั้งใบตอนขั้นนี้"}</figcaption></figure>${shots}</div><label>☐ ${en ? "Done by" : "ผู้ทำ"} ______________</label></section>`);
    if (i % 3 === 2) await new Promise((r) => setTimeout(r));
  }
  if (win.closed) return true;
  win.document.open(); win.document.write(`<!DOCTYPE html><html lang="${en ? "en" : "th"}"><head><meta charset="utf-8"><title>${esc(k.title)}</title><style>
@page{size:A4;margin:10mm}*{box-sizing:border-box}body{font-family:"Noto Sans Thai",system-ui,sans-serif;color:#1e293b;margin:0 auto;padding:12px;max-width:190mm;font-size:10pt;-webkit-print-color-adjust:exact;print-color-adjust:exact}
h1{font-size:15pt;margin:0 0 2mm}header{border-bottom:1.5px solid #334155;margin-bottom:4mm;padding-bottom:2mm}section{break-inside:avoid;border-bottom:1px solid #cbd5e1;padding:3mm 0}h2{font-size:12pt;margin:0 0 1mm;display:flex;gap:2.5mm;align-items:center}h2 span{display:inline-grid;place-items:center;width:7mm;height:7mm;border-radius:50%;background:#b42335;color:#fff;font-size:10pt}h2 em{margin-left:auto;font-style:normal;font-size:10pt;color:#475569}
p{margin:0 0 1mm}.d{color:#475569;font-size:9pt}.n{background:#fef3c7;padding:1mm 2mm;border-radius:1mm}.g{display:grid;grid-template-columns:repeat(4,1fr);gap:2mm;margin:2mm 0}figure{margin:0}img{width:100%;aspect-ratio:1.45;object-fit:cover;border:1px solid #cbd5e1;border-radius:1mm;display:block}figcaption{font-size:8pt;line-height:1.35;margin-top:.8mm}figcaption i{color:#64748b;font-style:normal}label{font-size:9pt}
button{position:fixed;right:16px;top:12px;padding:8px 18px;border:0;border-radius:8px;background:#2563eb;color:#fff;font:inherit}@media print{button{display:none}body{padding:0}}</style></head><body><button onclick="print()">${en ? "Print" : "พิมพ์"}</button><header><h1>${esc(k.title)}</h1><div>${steps.length} ${en ? "steps" : "ขั้น"}${total ? ` · ${en ? "about" : "รวมราว"} ${Math.round(total * 10) / 10} ${en ? "min" : "นาที"}` : ""} · ${new Date().toLocaleDateString(en ? "en-GB" : "th-TH", { dateStyle: "medium" })}</div></header>${cards.join("")}</body></html>`); win.document.close(); win.focus(); return true;
}

const MIMES = ["video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
export const videoMime = (): string => (typeof MediaRecorder === "undefined" || !HTMLCanvasElement.prototype.captureStream ? "" : MIMES.find((q) => MediaRecorder.isTypeSupported(q)) ?? "");
/** อัดวิดีโอทุกขั้น (เล่นจริงตามเวลา) · คืน null = ยกเลิก */
export function recordSteps(k: Pack & { canvas: HTMLCanvasElement; speed: number; stop: AbortSignal; onProgress: (f: number) => void }): Promise<Blob | null> {
  const mime = videoMime(); if (!mime) return Promise.reject(new Error("no recorder"));
  const { m, S, steps, bag, close, pick, canvas } = k, W = 1280, H = 720, top = 600, { c, g } = paper(W, H, "#fff"), line = steps.flatMap((s, i) => s.ops.map((o, op) => ({ i, op, d: durOf(o) / k.speed + (op === s.ops.length - 1 ? 0.35 : 0) }))), all = line.reduce((a, q) => a + q.d, 0), bg = moodBg(S.light.mood), specs = steps.map((s) => specFor(m, S, s));
  const rec = new MediaRecorder(c.captureStream(30), { mimeType: mime, videoBitsPerSecond: 5_000_000 }), bits: Blob[] = []; rec.ondataavailable = (e) => { if (e.data.size) bits.push(e.data); };
  return new Promise((ok, no) => {
    let at = 0, sum = 0, before = performance.now(), n = 0, clock = 0; rec.onerror = () => no(new Error("recorder")); rec.onstop = () => ok(k.stop.aborted ? null : new Blob(bits, { type: mime.split(";")[0] })); rec.start(1000);
    const frame = (now: number) => {
      clock += Math.min(0.1, (now - before) / 1000); before = now; while (at < line.length && clock > sum + line[at].d) sum += line[at++].d;
      if (at >= line.length || k.stop.aborted) { rec.stop(); return; }
      const q = line[at], s = steps[q.i], t = Math.min(1, (clock - sum) / (durOf(s.ops[q.op]) / k.speed)), o = OPS[s.ops[q.op]];
      try {
        g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.fillStyle = bg; g.fillRect(0, 0, W / 2, top); bag.build(buildAt(m, steps, q.i, q.op, t)); bag.snap(g, 0, 0, W / 2, top); close.show(specs[q.i], q.op, t);
        const r = Math.max(W / 2 / canvas.width, top / canvas.height), cw = canvas.width * r, ch = canvas.height * r; g.save(); g.beginPath(); g.rect(W / 2 + 2, 0, W / 2, top); g.clip(); g.drawImage(canvas, W * 0.75 - cw / 2, (top - ch) / 2, cw, ch); g.restore();
        g.textBaseline = "middle"; g.fillStyle = "#b42335"; g.beginPath(); g.arc(46, 648, 24, 0, 7); g.fill(); g.fillStyle = "#fff"; g.textAlign = "center"; g.font = "600 24px 'Noto Sans Thai',system-ui,sans-serif"; g.fillText(String(q.i + 1), 46, 649); g.textAlign = "left"; g.fillStyle = "#1e293b"; g.font = "600 28px 'Noto Sans Thai',system-ui,sans-serif"; g.fillText(pick(s.title), 86, 632, 540); g.fillStyle = "#475569"; g.font = "20px 'Noto Sans Thai',system-ui,sans-serif"; g.fillText(`${q.op + 1}/${s.ops.length}  ${pick(o.name)}`, 86, 670, 540); g.fillText(pick(o.how), W / 2 + 20, 632, W / 2 - 40); g.fillStyle = "#64748b"; g.fillText(pick(o.tool), W / 2 + 20, 670, W / 2 - 40); g.fillStyle = "#b42335"; g.fillRect(0, H - 8, (W * clock) / all, 8);
      } catch (e) { rec.onstop = null; rec.stop(); no(e as Error); return; }
      if (n++ % 10 === 0) k.onProgress(clock / all); requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}
