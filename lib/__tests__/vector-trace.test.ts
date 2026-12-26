/**
 * Vector Editor เซสชัน 8 — แปลงรูปเป็นเส้น (สีเดียว/หลายสี) ด้วย vtracer wasm จริง + เตรียมภาพ + เตือนคุณภาพ
 * ภาพทดสอบสร้างในเทสต์ (โลโก้สมมติ: วงกลมแดง + สี่เหลี่ยมน้ำเงิน บนพื้นขาว)
 */
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import type { RawImage } from "@/lib/vector-editor/trace";
import { settingsFor } from "@/lib/vector-editor/image-trace";
import { backgroundIndex, buildTraceSvg, median3, mergeNearColors, prepareRaster, qualityWarnings, quantize, resizeRaw, traceRaster, TRACE_PRESETS, TRACE_JOBS, DEFAULT_PRESET, uiColors, withUiColors } from "@/lib/vector-editor/trace-color";

const g = globalThis as Record<string, unknown>;
beforeAll(() => {
  g.__VTRACER_URL__ = pathToFileURL("public/vendor/vectortracer-0.1.2/vectortracer_bg.js").href;
  g.__VTRACER_WASM__ = new Uint8Array(readFileSync("public/vendor/vectortracer-0.1.2/vectortracer_bg.wasm"));
});

function logo(w = 200, h = 120): RawImage {
  const data = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (Math.hypot(x - 50, y - 60) < 35) { data[i] = 220; data[i + 1] = 30; data[i + 2] = 30; }
    else if (x > 110 && x < 180 && y > 30 && y < 90) { data[i] = 30; data[i + 1] = 60; data[i + 2] = 200; }
  }
  return { data, width: w, height: h };
}

describe("เตรียมภาพ", () => {
  it("resize / median คงขนาดและค่า", () => {
    const img = logo();
    const r = resizeRaw(img, 100, 60);
    expect([r.width, r.height]).toEqual([100, 60]);
    const m = median3(img);
    expect(m.data.length).toBe(img.data.length);
    expect(m.data[(60 * 200 + 50) * 4]).toBe(220);
  });
  it("prepareRaster ขยายรูปเล็ก ×2 · ย่อรูปใหญ่", () => {
    expect(prepareRaster(logo(), { ...DEFAULT_PRESET.s, upscale: true }).scale).toBe(2);
    expect(prepareRaster(logo(), { ...DEFAULT_PRESET.s, upscale: false }).scale).toBe(1);
  });
  it("quantize ได้ 3 สี + พื้นหลัง = ขาว", () => {
    const img = logo();
    const p = quantize(img, 3);
    expect(p.colors).toHaveLength(3);
    const bg = backgroundIndex(p, img.width, img.height);
    expect(p.colors[bg].every((v) => v > 240)).toBe(true);
  });
});

describe("traceRaster", () => {
  it("สีเดียว: ได้ 1 ชั้นสีดำ มีเส้น 2 ชิ้น", async () => {
    const r = await traceRaster(logo(), { ...DEFAULT_PRESET.s, threshold: 200 });
    expect(r.layers).toHaveLength(1);
    expect(r.layers[0].color).toBe("#000000");
    expect(r.stats.paths).toBe(2);
    expect(r.svg).toContain('viewBox="0 0 200 120"');
  }, 30000);
  it("หลายสี + ลบพื้น: 2 ชั้น (แดง/น้ำเงิน) พิกัดอยู่ในกรอบรูปต้นฉบับ", async () => {
    const preset = TRACE_PRESETS.find((p) => p.key === "logo-color")!;
    // ลบพื้น: จำนวนสี = สีที่เหลือ (ไม่นับพื้น) — 2 สี = แดง/น้ำเงิน
    const r = await traceRaster(logo(), { ...preset.s, colors: 2 });
    expect(r.layers).toHaveLength(2);
    const cols = r.layers.map((l) => l.color);
    expect(cols.some((c) => c.startsWith("#d") || c.startsWith("#e"))).toBe(true);
    const nums = r.layers.flatMap((l) => (l.d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number));
    expect(Math.max(...nums)).toBeLessThanOrEqual(201);
    const withBg = await traceRaster(logo(), { ...preset.s, colors: 3, dropBg: false });
    expect(withBg.layers).toHaveLength(3);
  }, 30000);
  it("srcScale: รูปที่ AI ขยายมาแล้ว 4× ได้ผลขนาดเท่ารูปเดิม", async () => {
    const big = resizeRaw(logo(), 800, 480);
    const r = await traceRaster(big, { ...DEFAULT_PRESET.s, threshold: 200, srcScale: 4 });
    expect([r.width, r.height]).toEqual([200, 120]);
    expect(r.svg).toContain('viewBox="0 0 200 120"');
    expect(r.svg).toMatch(/width="16.93mm"/);
    const nums = r.layers.flatMap((l) => (l.d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number));
    expect(Math.max(...nums)).toBeLessThanOrEqual(201);
    expect(Math.max(...nums)).toBeGreaterThan(100);
  }, 30000);
  it("SVG + ชั้นรูปอ้างอิง + เตือนรูปเล็ก", async () => {
    const r = await traceRaster(logo(), DEFAULT_PRESET.s);
    const svg = buildTraceSvg(r, { title: "a<b", refDataUrl: "data:image/png;base64,AAA" });
    expect(svg).toContain('id="ref-image"');
    expect(svg).toContain("a&lt;b");
    expect(svg).toMatch(/width="16.93mm"/);
    const w = qualityWarnings(logo(), r, DEFAULT_PRESET.s);
    expect(w.some((x) => x.text.includes("รูปเล็กมาก"))).toBe(true);
  }, 30000);
});

/** โลโก้สมมติแบบช้าง: ก้อนแดงบนพื้นขาว มีเส้นขอบขาว (วงแหวน + เส้นตรง) อยู่ข้างในก้อนแดง */
function whiteStrokeLogo(w = 200, h = 160): RawImage {
  const data = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4; const r = Math.hypot(x - 100, y - 80);
    const red = r < 65 && !(r > 38 && r < 46) && !(Math.abs(y - 80) < 3 && x > 50 && x < 150);
    if (red) { data[i] = 210; data[i + 1] = 25; data[i + 2] = 35; }
  }
  return { data, width: w, height: h };
}

describe("ลบพื้นขาว — ลบเฉพาะพื้นที่ติดขอบ เก็บเส้นขาวข้างใน", () => {
  it("จำนวนสี 2 + ลบพื้นขาว: ได้แดง + ขาว (เส้นขาวในโลโก้ไม่หาย) · นับ 2 สี", async () => {
    const r = await traceRaster(whiteStrokeLogo(), settingsFor({ job: "logo", colors: 2, detail: 3, dropWhite: true }));
    const cols = r.layers.map((l) => l.color);
    expect(r.stats.colors).toBe(2);
    expect(cols.some((c) => /^#f[a-f0-9]f[a-f0-9]f/.test(c))).toBe(true); // ขาว
    expect(cols.some((c) => c.startsWith("#d"))).toBe(true); // แดง
    const white = r.layers.find((l) => /^#f/.test(l.color))!;
    const px = 200 * 160 * r.stats.scale ** 2; // พื้นที่นับเป็นพิกเซลของภาพที่แปลง
    expect(white.area).toBeGreaterThan(px * 0.03); // วงแหวน + เส้นตรง
    expect(white.area).toBeLessThan(px * 0.2); // ไม่ใช่พื้นทั้งแผ่น (พื้นรอบนอกถูกลบจริง)
  }, 30000);
  it("ไม่มีขาวข้างใน: ขอ 2 สี + ลบพื้น → ได้ 2 สีที่ไม่ใช่พื้น", async () => {
    const r = await traceRaster(logo(), settingsFor({ job: "logo", colors: 2, detail: 3, dropWhite: true }));
    expect(r.stats.colors).toBe(2);
    expect(r.layers.every((l) => !/^#f[a-f0-9]f[a-f0-9]f/.test(l.color))).toBe(true);
  }, 30000);
  it("ปิดลบพื้นขาว: พื้นขาวเต็มกรอบยังอยู่ (เหมือนเดิม)", async () => {
    const r = await traceRaster(whiteStrokeLogo(), settingsFor({ job: "logo", colors: 2, detail: 3, dropWhite: false }));
    expect(r.layers[0].color).toMatch(/^#f[a-f0-9]f[a-f0-9]f/);
    expect(r.layers[0].area).toBeGreaterThan(200 * 160 * r.stats.scale ** 2 * 0.5); // พื้นทั้งแผ่น
  }, 30000);
});

describe("แปลงเบื้องหลัง (trace-run)", () => {
  it("ไม่มี Worker (Node) → แปลงในหน้าแทน ได้ผลเหมือน traceRaster", async () => {
    const { traceInBackground } = await import("@/lib/vector-editor/trace-run");
    const r = await traceInBackground(logo(), { ...DEFAULT_PRESET.s, mode: "mono" }).promise;
    expect(r.stats.paths).toBeGreaterThan(0);
  });
  it("ยกเลิก → ปฏิเสธด้วย TraceCancelled", async () => {
    const { traceInBackground, isTraceCancelled } = await import("@/lib/vector-editor/trace-run");
    const job = traceInBackground(logo(), { ...DEFAULT_PRESET.s, mode: "color", colors: 4 });
    job.cancel();
    await expect(job.promise).rejects.toSatisfy(isTraceCancelled);
  });
});

describe("หน้า Trace แบบใหม่ — แบบงาน 6 แบบ · ความละเอียด · รวมสีใกล้กัน", () => {
  it("แบบงานครบ 6 · จำนวนสี 1 = สีเดียว", () => {
    expect(TRACE_JOBS.map((j) => j.key)).toEqual(["logo", "line", "multi", "photo", "stitch", "sign"]);
    for (const j of TRACE_JOBS) expect(uiColors(j.s)).toBe(j.s.mode === "mono" ? 1 : j.s.colors);
    expect(withUiColors(TRACE_JOBS[0].s, 1).mode).toBe("mono");
    expect(withUiColors(TRACE_JOBS[1].s, 5)).toMatchObject({ mode: "color", colors: 5 });
  });
  it("รวมสีที่ใกล้กัน: แดง 2 เฉด → สีเดียว", () => {
    const pal = { colors: [[255, 255, 255], [220, 30, 30], [210, 40, 35]] as [number, number, number][], index: Uint8Array.from([0, 1, 2, 2, 1, 0]), counts: [2, 2, 2] };
    const m = mergeNearColors(pal);
    expect(new Set(m.index).size).toBe(2);
    expect(m.counts.filter((c) => c > 0)).toHaveLength(2);
  });
  it("ความละเอียดมาก = จุดไม่น้อยกว่าหยาบ", async () => {
    const lo = await traceRaster(logo(), { ...TRACE_JOBS[0].s, detail: 1 });
    const hi = await traceRaster(logo(), { ...TRACE_JOBS[0].s, detail: 5 });
    expect(hi.stats.nodes).toBeGreaterThanOrEqual(lo.stats.nodes);
    expect(lo.stats.paths).toBeGreaterThan(0);
  });
});
