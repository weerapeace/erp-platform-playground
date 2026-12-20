#!/usr/bin/env node
/**
 * gen-pandora-hex — สีที่เขียนเป็นรหัส hex ในคลาส (เช่น text-[#111827] bg-[#F6F7F9]) → สีโหมดมืดแพนดอร่า
 *   เจ้าของเจอ 2026-12-20: ป๊อปแก้จอทีวีตัวหนังสือดำบนพื้นมืด เพราะ CSS แพนดอร่าแปลงแค่คลาสชื่อสี (slate/gray…)
 *   สแกน app/ + components/ ทุกไฟล์ .tsx → แบ่งตามความสว่าง/ความสด → เขียนทับช่วง PANDORA-HEX ใน app/globals.css
 *   รัน: node scripts/gen-pandora-hex.mjs   (เพิ่มสี hex ใหม่ในโค้ดแล้วรันซ้ำ · ไม่มีอะไรเปลี่ยน = ไม่เขียนไฟล์)
 */
import fs from "node:fs";
import path from "node:path";

const ROOTS = ["app", "components"];
const CSS = "app/globals.css";
const START = "/* PANDORA-HEX:START — สร้างโดย scripts/gen-pandora-hex.mjs ห้ามแก้มือ */";
const END = "/* PANDORA-HEX:END */";

function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== "node_modules" && !e.name.startsWith(".")) walk(p, out); }
    else if (p.endsWith(".tsx")) out.push(p);
  }
  return out;
}
const hsl = (hex) => {
  let h = hex.slice(1);
  if (h.length === 3) h = [...h].map((c) => c + c).join("");
  if (h.length !== 6) return null;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let hh = 0;
  if (d) hh = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: Math.round((hh * 60 + 360) % 360), s, l };
};
const tint = (c, sat, light, a) => `hsl(${c.h} ${Math.round(Math.min(c.s, sat) * 100)}% ${light}% / ${a})`;

/** ค่าใหม่ของแต่ละคลาส (null = ไม่แตะ เช่น ปุ่มสีเข้ม/สีสด ที่อ่านออกอยู่แล้วบนพื้นมืด) */
function mapColor(kind, c) {
  const gray = c.s < 0.22;
  if (kind === "bg") {
    if (c.l >= 0.9) return gray ? (c.l >= 0.965 ? "var(--pd-panel)" : "var(--pd-soft-2)") : tint(c, 0.75, 55, 0.16);
    if (c.l >= 0.75) return gray ? "var(--pd-line)" : tint(c, 0.75, 55, 0.24);
    return null;
  }
  if (kind === "text") {
    if (gray) return c.l < 0.33 ? "var(--pd-text)" : c.l < 0.58 ? "var(--pd-text-2)" : c.l < 0.8 ? "var(--pd-text-3)" : null;
    return c.l < 0.55 ? tint(c, 0.85, 74, 1) : null;
  }
  // border / ring
  if (c.l >= 0.75) return gray ? "var(--pd-line)" : tint(c, 0.75, 62, 0.45);
  return null;
}

const files = walk(ROOTS[0], []).concat(walk(ROOTS[1], []));
const re = /\b((?:hover|focus):)?(bg|text|border|ring)-\[(#[0-9A-Fa-f]{3,8})\]/g;
const found = new Map(); // className → {kind, hex, state}
for (const f of files) {
  const src = fs.readFileSync(f, "utf8");
  for (const m of src.matchAll(re)) found.set(m[0], { state: m[1]?.slice(0, -1) ?? "", kind: m[2], hex: m[3] });
}
const groups = new Map(); // `${prop}|${value}` → selectors[]
const prop = { bg: "background-color", text: "color", border: "border-color", ring: "--tw-ring-color" };
for (const [cls, { state, kind, hex }] of [...found].sort()) {
  const c = hsl(hex);
  if (!c) continue;
  const v = mapColor(kind === "ring" ? "border" : kind, c);
  if (!v) continue;
  const esc = cls.replace(/([:\[\]#])/g, "\\$1");
  const sel = `.${esc}${state ? `:${state}` : ""}`;
  const k = `${prop[kind]}|${v}`;
  if (!groups.has(k)) groups.set(k, []);
  groups.get(k).push(sel);
}
const lines = [START];
for (const [k, sels] of groups) {
  const [p, v] = k.split("|");
  lines.push(`html[data-erp-dark] :is(${sels.join(", ")}) { ${p}: ${v}; }`);
}
lines.push(END);
const block = lines.join("\n");

let css = fs.readFileSync(CSS, "utf8");
const nl = css.includes("\r\n") ? "\r\n" : "\n";
const out = block.replace(/\n/g, nl);
const a = css.indexOf(START), b = css.indexOf(END);
const next = a >= 0 && b > a ? css.slice(0, a) + out + css.slice(b + END.length) : css.trimEnd() + nl + nl + out + nl;
if (next === css) { console.log("pandora-hex: ไม่มีอะไรเปลี่ยน"); process.exit(0); }
fs.writeFileSync(CSS, next);
console.log(`pandora-hex: ${[...groups.values()].flat().length} คลาส · ${groups.size} กลุ่ม → ${CSS}`);
