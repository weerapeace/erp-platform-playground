"use client";
/** รูปย่อของคลังสำเร็จรูป (ซิป หาง ปลาย สาย วิธีทำสาย วิธีเย็บ) — รูปเดียวกับตัวอย่างที่เจ้าของเลือก 2026-12-31 · ข้อมูลอยู่ที่ lib/bag-reverse-library */
import { memo } from "react";
import { HEADS, TEETH, ZIP_SETS, toothHex, type Tooth } from "@/lib/bag-reverse-library";
import { FINISH_HEX } from "@/lib/bag-look";

const G = "#cfa64b", N = "#b9bec6", W = "#8a4b2d", D = "#1f2937", tape = "#7a2230";
type Tbl = Record<string, () => string>;
const R = (x: number, y: number, w: number, h: number, f: string, r = 2, s = "#334155") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${f}" stroke="${s}" stroke-width=".7"/>`, P = (d: string, f = "none", s = "#334155", w = 1) => `<path d="${d}" fill="${f}" stroke="${s}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`, C = (x: number, y: number, r: number, f: string, s = "#334155", w = 0.7) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" stroke="${s}" stroke-width="${w}"/>`, st = (d: string, c = "#fff") => `<path d="${d}" fill="none" stroke="${c}" stroke-width="1" stroke-dasharray="3 2"/>`;
const band = (f: string, deco = "", h = 16) => R(6, 32 - h / 2, 108, h, f, 1.5) + deco, hk = (c = G) => P("M96 32h8M104 32q10-9 12 0t-8 7", "none", c, 3), st2 = (h = 16, c?: string) => st(`M6 ${32 - h / 2 + 3}h108M6 ${32 + h / 2 - 3}h108`, c), ln = (y: number, c = W, x = 16, w = 88) => R(x, y, w, 6, c, 1), L = (y: number, c = "#8a5a3c") => P(`M8 ${y}h104`, "none", c, 5), Y = (x: number) => P(`M${x} 12v40`, "none", "#2563eb", 1.6);
const links = (rx: number, ry: number, c: string, step: number) => { let s = ""; for (let x = 10, i = 0; x < 114; x += step, i++) s += `<ellipse cx="${x}" cy="32" rx="${rx}" ry="${i % 2 ? ry * 0.45 : ry}" fill="none" stroke="${c}" stroke-width="2.6"/>`; return s; };
/** ซิปแนวนอน (ปิดอยู่) */
function zip(t: Tooth, tp: string, x0: number, x1: number, y: number, k: number): string {
  let s = R(x0, y - 10 * k, x1 - x0, 20 * k, tp, 1); const iron = t.zip === "metal", coil = t.zip === "coil";
  if (t.zip === "rev" || t.zip === "water" || t.zip === "zi") return s + P(`M${x0} ${y}H${x1}`, "none", "#0006", 1.2) + (t.zip === "water" ? P(`M${x0} ${y - 6 * k}H${x1}M${x0} ${y + 6 * k}H${x1}`, "none", "#fff7", 1.6) : t.zip === "rev" ? P(`M${x0} ${y - 3 * k}H${x1}M${x0} ${y + 3 * k}H${x1}`, "none", "#0004", 0.8) : "");
  const gap = (coil ? 3.2 : iron ? (t.fine ? 3 : 4.4) : 6) * k, c0 = toothHex(t, tp), rain = ["#ef6b6b", "#f2b84b", "#7ccf8a", "#5fa8ec", "#a884e8", "#ec82bd"]; let i = 0;
  for (let x = x0 + 2; x < x1 - 2; x += gap, i++) for (const q of [-1, 1]) { const c = t.rain ? rain[(i >> 1) % 6] : t.c2 && i % 2 ? t.c2 : c0, a = x + (q > 0 ? gap / 2 : 0), o = t.clear ? 0.65 : 1; s += coil ? `<ellipse cx="${a}" cy="${y + q * 1.7 * k}" rx="${1.5 * k}" ry="${2.3 * k}" fill="${c}" stroke="#0005" stroke-width=".4"/>` : iron ? `<rect x="${a}" y="${y + q * 2.2 * k - 2.4 * k}" width="${(t.fine ? 1.5 : 2.2) * k}" height="${4.8 * k}" fill="${c}" stroke="#0007" stroke-width=".4"/>` : `<rect x="${a}" y="${y + q * 2.4 * k - 2.7 * k}" width="${3.6 * k}" height="${5.4 * k}" rx="${1.5 * k}" fill="${c}" fill-opacity="${o}" stroke="#0005" stroke-width=".4"/>`; }
  return s;
}
const body = (m: string) => P("M-11 -8h12l10 4v8l-10 4h-12z", m);
function slider(q: string, m: string, tp: string): string {
  const c = q === "paint" ? tp : m, one = (x: number, f = 1) => `<g transform="translate(${x} 32) scale(${f * 1.25} 1.25)">${q === "box" ? R(-11, -9, 22, 18, c, 2) : q === "drop" ? P("M-13 0C-8-13 10-10 12 0C10 10-8 13-13 0z", c) : body(c)}${R(-4, -3, 11, 6, q === "rev" ? "#6b7280" : c, 3)}${q === "lock" ? C(1, 0, 2, D) : q === "pin" ? P("M1-3v6", "none", D, 1.6) : q === "hole" ? C(-7, 0, 2.6, "#fff") : q === "two" ? P("M2-8v-8M2 8v8", "none", c, 4) : q === "rail" ? P("M-3-6q5-6 10 0", "none", c, 2.4) : ""}</g>`;
  return q === "face" ? one(38) + one(82, -1) : q === "away" ? one(44, -1) + one(76) : one(60);
}
/* หาง: จุดแขวน 0,0 ยาวราว 50 */
const PULL: Tbl = {
  bar: () => R(-4,4,8,36,G,3),
  barhole: () => R(-5,4,10,36,G,4)+R(-2,18,4,17,"#fff",2),
  plate: () => R(-9,6,18,28,N,3)+P("M-5 17h10M-5 22h10","none",D),
  ring: () => C(0,18,12,"none",G,3.4),
  dropring: () => P("M0 4C-14 26-10 40 0 40S14 26 0 4z","none",G,3.2),
  square: () => P("M-10 5h20v26h-20z","none",N,3.2),
  tri: () => P("M0 4L13 32H-13z","none",N,3.2),
  drop: () => P("M0 4C-10 26-8 38 0 38S10 26 0 4z",G),
  chain: () => [8,17,26,35].map(y=>`<ellipse cx="0" cy="${y}" rx="3.6" ry="6" fill="none" stroke="${G}" stroke-width="2.2"/>`).join(""),
  bead: () => [6,12,18,24,30,36,42].map(y=>C(0,y,2.8,N)).join(""),
  heart: () => P("M0 38C-22 20-10 6 0 16C10 6 22 20 0 38z",G),
  star: () => P("M0 6l4.5 10 11 1-8 7.5 2.5 11L0 30l-10 5.5 2.5-11-8-7.5 11-1z",G),
  flower: () => [0,72,144,216,288].map(a=>`<ellipse cx="0" cy="14" rx="5" ry="7.5" fill="#93c5fd" stroke="#334155" stroke-width=".6" transform="rotate(${a} 0 22)"/>`).join("")+C(0,22,4,"#fde68a"),
  ltab: () => R(-6,4,12,40,W)+st("M-3.5 7v34M3.5 7v34"),
  lpoint: () => P("M-6 4h12v30l-6 10-6-10z",W)+st("M-3 7v26l3 6 3-6V7"),
  lloop: () => P("M-3 4q3-5 6 0l5 38h-16z",W)+C(0,14,2.3,G),
  tab: () => R(-7,4,14,34,tape,1)+st("M-7 10h14M-7 33h14"),
  tape: () => R(-6,4,12,38,"#374151",1)+P("M-6 12h12M-6 20h12M-6 28h12M-6 36h12","none","#fff6"),
  tassel: () => R(-4,5,8,8,W)+[-6,-3,0,3,6].map(x=>P(`M${x*.6} 13L${x} 44`,"none",W,2.2)).join(""),
  thread: () => C(0,9,4.5,"#d97706")+[-7,-4,-1,2,5,7].map(x=>P(`M${x*.4} 13L${x} 43`,"none","#d97706",1.5)).join(""),
  pom: () => P("M0 2v12","none",G,1.5)+C(0,27,13,"#f3c6d3"),
  knot: () => P("M-2 3v28M2 3v28","none","#374151",2.6)+C(0,34,4.5,"#374151"),
  para: () => [6,13,20,27,34].map(y=>P(`M-6 ${y}q6 7 12 0M-6 ${y+5}q6-7 12 0`,"none","#4d7c0f",2.6)).join(""),
  rubber: () => R(-6,4,12,38,"#f97316",5)+P("M-3 26h6M-3 31h6M-3 36h6","none","#0005",1.5),
  hard: () => P("M-4 4h8l3 34q-7 6-14 0z","#111827"),
  wood: () => P("M0 2v10","none",W,1.8)+R(-5,12,10,22,"#c89b6a",5),
  ball: () => P("M-2 3v38M2 3v38", "none", "#7a2230", 2) + C(0, 27, 7, G),
  cord: () => P("M-2 3v38M2 3v38", "none", "#7a2230", 2) + R(-6, 18, 12, 14, "#374151", 3) + R(-3.5, 38, 7, 8, "#111827", 2),
};
const END: Tbl = {
  hide: () => R(86,8,30,48,"#8a5a3c",0)+st("M89 9v46"),
  open: () => "",
  clip: () => R(84,18,16,28,G),
  leather: () => R(80,16,24,32,W)+st("M84 19v26"),
  cloth: () => R(80,16,24,32,"#94707a",1)+st("M84 19v26"),
  tab: () => R(88,20,28,24,W,3)+st("M91 23h22M91 41h22"),
  dring: () => R(82,20,18,24,W)+P("M100 23q16 9 0 18","none",G,3),
  hang: () => P("M84 24h22v26h-14V42H84z",tape)+R(90,46,18,10,W),
};
/* สาย: ท่อนตรง 120×64 */
const STRAP: Tbl = {
  ny2: () => band("#374151",P("M6 28h108M6 36h108","none","#fff5",2)),
  ny: () => band("#1e3a5f",P("M6 32h108","none","#fff3",1)),
  ny15: () => band("#374151",P("M6 26h108M6 32h108M6 38h108","none","#fff4",1.5),24),
  cot: () => band("#e7dcc4",P("M6 30h108M6 34h108","none","#0002",1),18),
  check: () => band("#f1ead9",[...Array(13)].map((_,i)=>R(8+i*8,i%2?24:32,8,8,"#1f2937",0,"none")).join("")),
  tri: () => band("#1f2937",R(6,29,108,3,"#ef4444",0,"none")+R(6,32,108,3,"#f8fafc",0,"none")),
  herring: () => band("#6b7280",[...Array(14)].map((_,i)=>P(`M${8+i*7.5} 25l4 7-4 7`,"none","#fff8",1.3)).join("")),
  tribal: () => band("#7f1d1d",[...Array(9)].map((_,i)=>P(`M${10+i*12} 32l5-6 5 6-5 6z`,"#fbbf24")).join("")),
  glow: () => band("#111827",R(6,30,108,4,"#e2e8f0",0,"none")),
  net: () => band("#9ca3af88",P([...Array(26)].map((_,i)=>`M${8+i*4} 24v16`).join(""),"none","#0004",.700)),
  elas: () => band("#4b5563",P([...Array(18)].map((_,i)=>`M${9+i*6} 24q3 8 0 16`).join(""),"none","#fff5",1)),
  lea: () => band(W),
  least: () => band(W,st2()),
  leabuck: () => band(W,st2()+P("M44 21h22v22H44z","none",G,3)+P("M44 32h24","none",G,2)+[78,88,98].map(x=>C(x,32,1.5,D)).join("")),
  learound: () => band(W,P("M6 29h108","none","#fff4",2),10),
  leabraid: () => [...Array(12)].map((_,i)=>P(`M${6+i*9} 26q8 12 14 2M${6+i*9} 38q8-12 14-2`,"none",i%2?W:"#a8643f",4.5)).join(""),
  leaweave: () => band("#a8643f",[...Array(14)].map((_,i)=>R(7+i*7.7,i%2?24:32,7,8,W,0)).join("")),
  chainlea: () => links(6,7,G,8)+P("M6 32h108","none",W,4),
  chround: () => links(6,7,N,8),
  chflat: () => links(8,8,G,6.5),
  chlong: () => links(11,6,G,16),
  chbox: () => [...Array(13)].map((_,i)=>R(7+i*8.3,28,7.5,8,N,1)).join(""),
  acrylic: () => links(12,11,"#c08457",17),
  pearl: () => [...Array(12)].map((_,i)=>C(12+i*8.8,32,4.6,"#fdf8ef")).join(""),
  rope: () => band("#374151",P([...Array(18)].map((_,i)=>`M${8+i*6} 36l4-8`).join(""),"none","#fff6",1),9),
  twist: () => band("#eadfc8",P([...Array(14)].map((_,i)=>`M${8+i*7.5} 40q2-8 7-16`).join(""),"none","#0004",1.3),15),
  para: () => [...Array(13)].map((_,i)=>P(`M${8+i*8} 24q9 8 0 16M${14+i*8} 24q-9 8 0 16`,"none","#4d7c0f",3)).join(""),
  sili: () => band("#bfdbfe99",P("M6 28h108","none","#fff",2)),
  scarf: () => links(7,8,G,9)+P("M6 26q8 12 16 0t16 0 16 0 16 0 16 0 16 0 12 2","none","#f3c6d3",4),
  full: () => band("#374151",P("M34 21h16v22H34z","none",N,3)+P("M42 21v22","none",N,2)+hk(N)),
  pad: () => band("#374151","",12)+R(36,20,48,24,"#1f2937",9)+st("M41 24h38M41 40h38"),
  half: () => R(6,25,54,14,W)+st("M8 28h50M8 36h50")+`<g transform="translate(56 0) scale(.500 1)">${links(9,7,G,13)}</g>`,
};
/* หน้าตัดวิธีทำสาย */
const MAKE: Tbl = {
  lam: () => ln(25)+ln(32,"#a8643f")+R(12,24,4,15,D)+R(104,24,4,15,D)+P("M26 20v24M94 20v24","none","#2563eb",1.5),
  lamcore: () => ln(20)+R(16,27,88,8,"#cbd5e1",0)+ln(36,"#a8643f")+R(12,19,4,24,D)+R(104,19,4,24,D),
  turn: () => P("M20 24q-8 8 0 16h80q8-8 0-16z",W)+P("M34 24v7M34 31h52","none","#fff",1.2),
  turnfoam: () => P("M20 18q-10 14 0 28h80q10-14 0-28z",W)+R(24,23,72,18,"#fde68a",6),
  centre: () => ln(36)+P("M16 36q-7-9 2-10h38M104 36q7-9-2-10H64","none",W,6)+P("M28 20v25M92 20v25","none","#2563eb",1.5),
  four: () => ln(22)+ln(28,"#a8643f")+ln(34)+ln(40,"#a8643f")+P("M28 18v31M92 18v31","none","#2563eb",1.5),
  roll: () => C(60,32,17,W)+C(60,32,9,"#e2e8f0")+P("M60 49v9","none",W,5),
  webtop: () => R(10,32,100,8,"#374151",0)+ln(26,W,30,60)+P("M38 20v25M82 20v25","none","#2563eb",1.5),
  bind: () => ln(29,W,16,88)+P("M24 24h-8q-6 8 0 16h8M96 24h8q6 8 0 16h-8","none","#d97706",4),
  raw: () => R(12,28,96,9,W,0),
  bought: () => R(8,26,104,13,"#374151",1)+hk(N),
};
const STITCH: Tbl = {
  turn: () => P("M58 10v22q0 6-8 6H8","none","#8a5a3c",5)+P("M64 10v22q0 6 8 6h40","none","#b98a68",5)+P("M50 18h22","none","#2563eb",1.6),
  topst: () => L(34)+L(28,"#b98a68")+Y(40)+Y(48),
  gap: () => P("M14 12v34h92V12","none","#8a5a3c",5)+P("M24 12v26h24M72 38h24V12","none","#e2b98f",4)+P("M60 32v18m-5-5l5 6 5-6","none","#2563eb",1.8),
  spread: () => L(36)+P("M58 36v-8h-20M62 36v-8h20","none","#b98a68",4)+Y(46)+Y(74),
  fell: () => P("M8 38h60v-8h-22","none","#8a5a3c",5)+P("M112 26H50v8","none","#b98a68",5)+Y(54)+Y(64),
  lap: () => L(38)+P("M36 30h76","none","#b98a68",5)+Y(46),
  butt: () => P("M8 34h50","none","#8a5a3c",5)+P("M62 34h50","none","#b98a68",5)+P("M46 28l8 12 8-12 8 12 4-12","none","#2563eb",1.5),
  hem1: () => P("M112 38H20q-9-5 0-10h26","none","#8a5a3c",5)+Y(38),
  hem2: () => P("M112 42H20q-12-9 0-17h26v8H26","none","#8a5a3c",4)+Y(38),
  bind: () => L(32)+P("M44 22H14q-8 10 0 20h30","none","#d97706",4)+Y(34),
  pipe: () => P("M8 40h52V14","none","#8a5a3c",5)+P("M112 40H68V14","none","#b98a68",5)+C(64,44,6,"#d97706"),
  paint: () => L(28)+L(34,"#b98a68")+R(4,24,5,15,D,2),
  hand: () => L(28)+L(34,"#b98a68")+P("M20 31q8-12 16 0t16 0 16 0 16 0 16 0","none","#2563eb",1.6)+P("M20 31q8 12 16 0t16 0 16 0 16 0 16 0","none","#dc2626",1.6),
  xbox: () => R(34,8,52,48,"#b98a68")+st("M38 12h44v40H38zM38 12l44 40M82 12L38 52","#2563eb"),
};

export type ArtKind = "set" | "tooth" | "head" | "pull" | "end" | "strap" | "make" | "stitch";
const metalOf = (zf: string, tp: string) => (zf === "match" ? tp : FINISH_HEX[zf as keyof typeof FINISH_HEX] ?? N), hung = (k: string) => `${C(0, 2, 3, "none", N, 1.6)}${(PULL[k] ?? PULL.bar)()}`;
function draw(kind: ArtKind, k: string, tp: string, zf: string, tooth: string): string {
  const m = metalOf(zf, tp), t = TEETH[tooth] ?? TEETH.c_match;
  if (kind === "tooth") return zip(TEETH[k], tp, 4, 116, 32, 1.5) + `<g transform="translate(20 32) scale(1.3)">${body(TEETH[k].zf ? metalOf(TEETH[k].zf!, tp) : m)}</g>`;
  if (kind === "head") return zip(t, tp, 4, 116, 32, 1) + slider(k in HEADS ? k : "std", m, tp);
  if (kind === "pull") return `<g transform="translate(60 8) scale(1.12)">${hung(k)}</g>`;
  if (kind === "end") return zip(t, tp, 4, k === "open" ? 112 : 100, 32, 1.2) + END[k]();
  if (kind === "set") { const z = ZIP_SETS[k], q = TEETH[z.tooth], c = metalOf(z.zf, z.col); return zip(q, z.col, 2, 118, 14, 1) + `<g transform="translate(6 -13) scale(.84 .84)">${slider(z.head, c, z.col)}</g>` + `<g transform="translate(${z.head === "face" ? 38 : 57} 16) scale(.92)">${hung(z.pull)}</g>` + (z.end !== "hide" && z.end !== "open" ? `<g transform="translate(41 -5) scale(.66 .6)">${END[z.end]()}</g>` : ""); }
  return ({ strap: STRAP, make: MAKE, stitch: STITCH }[kind][k] ?? (() => ""))();
}
export const artKeys = { pull: PULL, end: END, strap: STRAP, make: MAKE, stitch: STITCH };
/** ข้อความ SVG มาจากตารางในไฟล์นี้ + สีที่ผ่านการตรวจแล้ว (#rrggbb) เท่านั้น */
export const LibArt = memo(function LibArt({ kind, k, tape: tp = tape, zf = "silver", tooth = "c_match", className = "h-12 w-full" }: { kind: ArtKind; k: string; tape?: string; zf?: string; tooth?: string; className?: string }) {
  return <svg viewBox="0 0 120 64" className={className} aria-hidden="true" dangerouslySetInnerHTML={{ __html: draw(kind, k, /^#[0-9a-f]{6}$/i.test(tp) ? tp : tape, zf, tooth) }} />;
});
