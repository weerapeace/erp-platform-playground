"use client";
/** ภาพตัดขวาง 3 จังหวะของวิธีเย็บ — สีผ้าตรงกับสีที่ตั้งในงานแกะ */
import { useT } from "@/components/i18n";
import type { BagSeam, L2, ReverseState } from "@/lib/bag-reverse";

type Bit = { d: string; c: string } | { st: string };
const PAD = "#b9a27a";

function frames(s: BagSeam, col: ReverseState["col"]): [L2, Bit[]][] {
  const colour = { out: col.body, lin: col.lining, zip: col.zip, hard: col.label }, C = s.colors.map((k) => colour[k]), [a, b] = C;
  const L = (d: string, c: string): Bit => ({ d, c }), st = (d: string): Bit => ({ st: d });
  const flat = [L("M10 28H110", a), L("M10 36H110", b)], cut = s.allow ?? 1, stitched: [L2, Bit[]] = [[`เย็บห่างริม ${cut} ซม.`, `Stitch ${cut} cm in`], [...flat, st("M90 18V46")]], face: [L2, Bit[]] = [["หันหน้าผ้าเข้าหากัน", "Right sides together"], flat];
  if (s.type === "turn") return [face, stitched, [s.key === "lining" ? ["กางออก ริมอยู่ด้านหลัง", "Open out, edge behind"] : ["พลิกออก ริมซ่อนใน", "Turn out, edge hidden"], [L("M8 24H57V48", a), L("M112 24H63V48", b), st("M48 36H72")]]];
  if (s.type === "top") return [face, stitched, [["พลิก แล้วเดินเส้นทับ", "Turn and topstitch"], [L("M10 24H108V31H78", a), L("M10 45H108V38H78", b), st("M94 14V55")]]];
  if (s.type === "lap") return [[["วางทับ", "Lay on top"], [L("M10 42H110", b), L("M35 24H85", a)]], [["จัดให้ตรง", "Line it up"], [L("M10 38H110", b), L("M35 32H85", a)]], [["เย็บรอบริม", "Stitch the edge"], [L("M10 38H110", b), L("M35 32H85", a), st("M41 20V50"), st("M79 20V50")]]];
  if (s.type === "set") return [[["เจาะรู รองผ้าแข็ง", "Punch, add stiffener"], [L("M10 34H52M68 34H110", b), L("M34 42H52M68 42H86", PAD)]], [["ใส่ขาทะลุผ้า", "Push prongs through"], [L("M10 34H110", b), L("M34 42H86", PAD), L("M42 22H78M52 22V52M68 22V52", a)]], [["พับขาหรือย้ำ", "Bend or set"], [L("M10 34H110", b), L("M34 42H86", PAD), L("M42 24H78M52 24V50H38M68 24V50H82", a)]]];
  if (s.key === "handle") return [[["พับริมสองข้าง", "Fold both edges"], [L("M10 34H110", a), L("M34 27H12V34M86 27H108V34", a)]], [["พับครึ่งตามยาว", "Fold in half lengthwise"], [L("M20 22H98V40H20M20 27H48M20 35H48", a)]], [["เดินเส้นสองริม", "Stitch both edges"], [L("M20 22H98V40H20M20 27H48M20 35H48", a), st("M28 14V48"), st("M90 14V48")]]];
  if (s.type === "fold" || s.type === "paint") {
    const n = C.length, g = n > 2 ? 6 : 8, ys = C.map((_, i) => 31 + (i - (n - 1) / 2) * g), l = C.map((c, i) => L(`M10 ${ys[i]}H${s.type === "fold" ? 104 : 100}`, c));
    if (s.type === "paint") return [[[`ทากาว ซ้อน ${n} ชั้น`, `Glue ${n} layers`], l], [["เย็บ แล้วตัดริมให้เสมอ", "Stitch, trim flush"], [...l, st("M88 10V52")]], [["ขัด แล้วทาสีขอบ", "Sand, paint the edge"], [...l, st("M88 10V52"), L(`M103 ${ys[0] - 2}V${ys[n - 1] + 2}`, col.bind)]]];
    const y0 = ys[0], y1 = ys[n - 1], inn = [L(`M104 ${y0}V${y0 + 3.5}H74`, a), L(`M104 ${y1}V${y1 - 3.5}H74`, C[n - 1])]; return [[["พับริมเข้าในทั้งสองชิ้น", "Fold both edges in"], [L("M10 18H104V24H74", a), L("M10 44H104V38H74", C[n - 1])]], [[`ประกบ ${n} ชั้น ริมเสมอกัน`, `Lay ${n} layers together`], [...inn, ...l]], [["เดินเส้นใกล้ริม", "Topstitch near the edge"], [...inn, ...l, st("M94 10V52")]]];
  }
  if (s.type === "hem" && s.colors[1] === "lin" && s.colors[0] === "out") return [[["พับปากตัวนอกเข้าใน", "Fold the outside mouth in"], [L("M10 22H108V32H60", a)]], [["พับริมซับ สอดใต้รอยพับ", "Fold lining, tuck under"], [L("M10 22H108V32H60", a), L("M10 42H92V37H72", b)]], [["เดินเส้นรอบปาก", "Topstitch round the mouth"], [L("M10 22H108V32H60", a), L("M10 42H92V37H72", b), st("M80 12V52")]]];
  if (s.type === "hem") return [[["พับทบแรก", "First fold"], [L("M10 28H108V36H80", a)]], [["พับทบสอง", "Second fold"], [L("M10 24H108V40H70V32H98", a)]], [["เดินเส้นริมพับ", "Stitch the fold"], [L("M10 24H108V40H70V32H98", a), st("M76 14V50")]]];
  if (s.type === "win") { const w = [L("M10 26H42V33H26", a), L("M110 26H78V33H94", a)]; return [[["กรีดช่อง พับขอบ", "Slit, fold edges"], w], [["วางซิปข้างหลัง", "Zip behind"], [...w, L("M22 42H98", b)]], [["เดินเส้นรอบช่อง", "Stitch the frame"], [...w, L("M22 42H98", b), st("M34 16V52"), st("M86 16V52")]]]; }
  const n = C.length, l = C.map((c, i) => L(`M10 ${30.5 + (i - (n - 1) / 2) * 7}H100`, c));
  return [[[`ซ้อน ${n} ชั้น ริมเสมอกัน`, `Stack ${n} layers, edges level`], l], [["เย็บเนาห่างริม 0.3 ซม.", "Baste 0.3 cm in"], [...l, st("M92 10V52")]], [["ห่อเทป แล้วเย็บทะลุ", "Wrap tape, stitch through"], [...l, L("M68 12H109V49H68", col.bind), st("M76 4V58")]]];
}

export function SeamArt({ seam, col }: { seam: BagSeam; col: ReverseState["col"] }) {
  const t = useT();
  return (
    <ol className="grid grid-cols-3 gap-1.5 text-center text-xs text-slate-600">
      {frames(seam, col).map(([cap, bits], i) => (
        <li key={i}>
          <svg viewBox="0 0 120 62" className="w-full rounded-md border border-slate-200 bg-white" role="img" aria-label={t(...cap)}>
            {bits.map((b, k) => ("st" in b ? <path key={k} d={b.st} stroke="#ff7a1a" strokeWidth={2.5} strokeDasharray="4 2" /> : <path key={k} d={b.d} fill="none" stroke={b.c} strokeWidth={4} strokeLinejoin="round" />))}
          </svg>
          <span className="mt-1 block leading-snug">{i + 1}. {t(...cap)}</span>
        </li>
      ))}
    </ol>
  );
}
