"use client";
/** ภาพตัดขวาง 3 จังหวะของวิธีเย็บ — สีผ้าตรงกับสีที่ตั้งในงานแกะ */
import { useT } from "@/components/i18n";
import type { BagSeam, L2, ReverseState } from "@/lib/bag-reverse";

type Bit = { d: string; c: string } | { st: string };
const PAD = "#b9a27a";

/** ภาพของวิธีจากคลัง (lib/bag-reverse-library) ที่ไม่เหมือนวิธีพื้นฐาน · null = ใช้ภาพพื้นฐานตามชนิด */
function libFrames(k: string, a: string, b: string, edge: string): [L2, Bit[]][] | null {
  const L = (d: string, c: string): Bit => ({ d, c }), st = (d: string): Bit => ({ st: d }), T1 = "#5b6b7f", face = [L("M10 28H110", a), L("M10 36H110", b)], sewn: [L2, Bit[]] = [["เย็บตะเข็บแรก", "Sew the first seam"], [...face, st("M86 18V46")]];
  const two = [L("M14 24H106", a), L("M14 38H106", b)], glue: [L2, Bit[]] = [["ทากาว ประกบสองชั้น", "Glue two layers"], two], core = L("M18 31H102", PAD), tube = "M24 20H96Q104 31 96 42H24Q16 31 24 20";
  const wrap = "M60 25H100V37H20V25H58", web = L("M10 40H110", T1);
  switch (k) {
    case "spread": return [sewn, [["แบะริมออกสองข้าง", "Press the edges apart"], [L("M8 26H57V38H34", a), L("M112 26H63V38H86", b)]], [["เดินเส้นคู่สองข้างรอย", "Stitch both sides"], [L("M8 26H57V38H34", a), L("M112 26H63V38H86", b), st("M46 16V48"), st("M74 16V48")]]];
    case "fell": return [sewn, [["ตัดริมหนึ่งข้างให้สั้น", "Trim one edge short"], [L("M8 26H57V34H46", a), L("M112 26H63V42H34", b)]], [["ห่อริมสั้น ล้มแล้วเดินเส้นคู่", "Wrap, lay flat, twin stitch"], [L("M8 26H57V34H42", a), L("M112 26H63V42H32V34H36", b), st("M38 16V52"), st("M52 16V52")]]];
    case "butt": return [[["ตัดริมให้ตรง", "Cut the edges straight"], [L("M8 28H48", a), L("M72 28H112", b)]], [["ชนกัน รองเทปข้างใต้", "Butt over a tape"], [L("M8 28H59", a), L("M61 28H112", b), L("M36 37H84", T1)]], [["เย็บซิกแซกคร่อมรอย", "Zigzag across the join"], [L("M8 28H59", a), L("M61 28H112", b), L("M36 37H84", T1), st("M46 46L52 18L58 46L64 18L70 46L76 18")]]];
    case "pipe": return [[["วางไส้ไก่ที่ริม", "Lay piping at the edge"], [L("M10 36H110", b), L("M64 28H106", edge), L("M58 27H64", edge)]], [["ประกบแล้วเย็บชิดเส้น", "Close and sew tight"], [L("M10 38H110", b), L("M64 31H106", edge), L("M58 31H64", edge), L("M10 23H110", a), st("M72 12V50")]], [["พลิกออก เส้นโผล่ที่ริม", "Turn out, piping shows"], [L("M8 28H55V50", a), L("M112 28H65V50", b), L("M60 18V24M60 26V50", edge)]]];
    case "hand": return [glue, [["เจาะรูนำด้วยส้อม", "Prick the holes"], [...two, L("M40 8V18M60 8V18M80 8V18", T1)]], [["ร้อยเข็มสองเล่มสวนกัน", "Two needles cross"], [...two, st("M20 24L40 38L60 24L80 38L100 24"), st("M20 38L40 24L60 38L80 24L100 38")]]];
    case "xbox": return [[["วาดกรอบ", "Mark the box"], [L("M10 31H110", a), st("M36 14H84V48H36Z")]], [["เย็บรอบกรอบ", "Stitch round"], [L("M10 31H110", a), L("M36 14H84V48H36Z", b)]], [["เย็บทแยงสองเส้น", "Stitch both diagonals"], [L("M10 31H110", a), L("M36 14H84V48H36Z", b), st("M36 14L84 48M84 14L36 48")]]];
    case "lam": return [glue, [["เย็บสองริม", "Stitch both edges"], [...two, st("M24 14V48"), st("M96 14V48")]], [["ขัด แล้วทาสีขอบ", "Sand, paint the edges"], [...two, st("M24 14V48"), st("M96 14V48"), L("M12 22V40M108 22V40", edge)]]];
    case "lamcore": return [[["วางแกนบาง กลางสองชั้น", "Core between two layers"], [L("M14 20H106", a), core, L("M14 42H106", b)]], [["เย็บสองริม", "Stitch both edges"], [L("M14 23H106", a), core, L("M14 39H106", b), st("M22 12V50"), st("M98 12V50")]], [["ทาสีขอบ 2 ถึง 3 รอบ", "Paint edges 2 to 3 times"], [L("M14 23H106", a), core, L("M14 39H106", b), L("M11 21V41M109 21V41", edge)]]];
    case "turn": return [[["พับครึ่ง ด้านในออก", "Fold, wrong side out"], [L("M106 24H16V38H106", b)]], [["เย็บริมเปิด", "Sew the open edge"], [L("M106 24H16V38H106", b), st("M94 14V48")]], [["ดึงกลับด้านด้วยตะขอ", "Pull through with a hook"], [L(tube + "Z", a), L("M4 31H46", T1)]]];
    case "turnfoam": return [[["เย็บเป็นปลอก กลับด้าน", "Sew a sleeve, turn"], [L(tube + "Z", a)]], [["ร้อยโฟมหรือเชือกเข้าไป", "Pull foam or cord in"], [L(tube + "Z", a), L("M4 31H70", PAD)]], [["ปิดปลาย เย็บย้ำ", "Close and tack the ends"], [L(tube + "Z", a), L("M24 31H94", PAD), st("M30 10V52"), st("M90 10V52")]]];
    case "centre": return [[["พับสองริมเข้ากลาง", "Fold both edges in"], [L("M56 24H12V36H108V24H64", a)]], [["ทากาว รีดให้แบน", "Glue and press flat"], [L(wrap, a)]], [["เดินเส้นสองริม", "Stitch both edges"], [L(wrap, a), st("M28 14V48"), st("M92 14V48")]]];
    case "four": return [[["พับสองริมเข้ากลาง", "Fold both edges in"], [L("M56 24H12V36H108V24H64", a)]], [["พับครึ่งอีกครั้ง", "Fold in half again"], [L("M88 22H30V42H88M88 28H36M88 36H36", a)]], [["เดินเส้นชิดริมเปิด", "Stitch the open edge"], [L("M88 22H30V42H88M88 28H36M88 36H36", a), st("M80 12V52")]]];
    case "roll": return [[["วางเชือกบนแถบ", "Lay cord on the strip"], [L("M12 40H108", a), L("M56 31H64", PAD)]], [["ม้วนหุ้มให้แน่น", "Roll it tight"], [L("M60 14A17 17 0 1 0 74 21H108", a), L("M56 31H64", PAD)]], [["เย็บมือปิดแนว", "Close by hand"], [L("M60 14A17 17 0 1 0 61 14", a), L("M56 31H64", PAD), st("M52 8L68 20")]]];
    case "webtop": return [[["เตรียมสายทอ", "Lay out the webbing"], [web]], [["ทากาว วางหนังทับ", "Glue leather on top"], [web, L("M26 30H94", a)]], [["เย็บสองแนว", "Stitch two rows"], [web, L("M26 30H94", a), st("M34 18V52"), st("M86 18V52")]]];
    case "bind": return [glue, [["ห่อเทปที่ริม", "Wrap tape on the edges"], [...two, L("M34 18H10V44H34M86 18H110V44H86", edge)]], [["เย็บทะลุเทป", "Stitch through the tape"], [...two, L("M34 18H10V44H34M86 18H110V44H86", edge), st("M26 8V54"), st("M94 8V54")]]];
    case "raw": return [[["ตัดหนังหนาให้ตรง", "Cut thick leather straight"], [L("M14 28H106M14 32H106M14 35H106", a)]], [["ลบเหลี่ยมริม", "Bevel the edges"], [L("M18 28H102M14 32H106M18 35H102", a)]], [["ลงน้ำ ขัดให้เงา", "Dampen and burnish"], [L("M18 28H102M14 32H106M18 35H102", a), L("M12 30V34M108 30V34", edge)]]];
    case "bought": return [[["วัดแล้วตัดสาย", "Measure and cut"], [L("M10 32H70", T1), L("M80 32H110", T1)]], [["เก็บปลายไม่ให้ลุ่ย", "Seal the ends"], [L("M14 32H106", T1), L("M106 30V34M14 30V34", edge)]], [["พับปลาย เย็บกากบาท", "Fold the end, box stitch"], [L("M10 38H106V28H66", T1), st("M72 18V48"), st("M98 18V48")]]];
  }
  return null;
}
function frames(s: BagSeam, col: ReverseState["col"]): [L2, Bit[]][] {
  const colour = { out: col.body, lin: col.lining, zip: col.zip, hard: col.label }, C = s.colors.map((k) => colour[k]), [a, b] = C;
  const own = s.alt ? libFrames(s.alt, a, b ?? a, col.bind) : null; if (own) return own;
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
