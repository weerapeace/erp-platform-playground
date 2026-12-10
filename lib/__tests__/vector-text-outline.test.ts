// ข้อความไทย → เส้น (harfbuzzjs จาก public/vendor · ฟอนต์จาก spike ถ้ามีในเครื่อง)
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { outlineSvgTexts, outlineWith, type HbLib } from "@/lib/vector-editor/text-outline";

const FONT = "C:/erp-local/vector-spike/fonts/Sarabun-Regular.ttf";
const has = existsSync(FONT);
const loadHb = async () => (await import(/* @vite-ignore */ pathToFileURL(resolve("public/vendor/harfbuzzjs-1.6.4/index.mjs")).href)) as HbLib;

describe.skipIf(!has)("text → outlines (Thai)", () => {
  it("จัดเรียงไทยแล้วได้เส้น · กลางข้อความอยู่ที่ x", async () => {
    const hb = await loadHb();
    const font = new Uint8Array(readFileSync(FONT));
    const d = outlineWith(hb, { text: "ศุภณัฏฐ์ น้ำ", font, size: 20, x: 100, y: 50, anchor: "middle" });
    expect(d.length).toBeGreaterThan(200);
    const xs = [...d.matchAll(/[MLQC]([-\d.]+) /g)].map((m) => +m[1]);
    expect(Math.min(...xs)).toBeLessThan(100); expect(Math.max(...xs)).toBeGreaterThan(100);
  });
  it("ทั้งไฟล์: <text>+tspan → <path> · ฟอนต์ที่ไม่มี = คงไว้", async () => {
    const hb = await loadHb();
    const font = new Uint8Array(readFileSync(FONT));
    const svg = `<svg xmlns="http://www.w3.org/2000/svg"><g style="font-family:'Sarabun'"><text data-vid="t1" x="10" y="20" style="font-size:12px;fill:#f00"><tspan x="10" y="20">ผู้ใหญ่</tspan><tspan x="10" dy="14">ปิ่น</tspan></text></g><text font-family="NoSuch" x="0" y="0">a</text></svg>`;
    const r = await outlineSvgTexts(svg, async (f) => (f === "Sarabun" ? font : null), hb);
    expect(r.converted).toBe(1); expect(r.missing).toEqual(["NoSuch"]);
    expect(r.svg).toContain('<path data-vid="t1"'); expect(r.svg).toContain("fill:#f00"); expect(r.svg).not.toContain("ผู้ใหญ่");
  });
});
