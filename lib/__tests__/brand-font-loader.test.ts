import { beforeAll, describe, expect, it, vi } from "vitest";

const added: { family: string; weight: string }[] = [];
const calls: string[] = [];
vi.mock("@/lib/api", () => ({
  apiFetch: async (url: string) => {
    calls.push(url);
    if (url.endsWith("bad00000-0000-0000-0000-000000000000")) return new Response("{}", { status: 401 });
    return new Response(new Uint8Array([0, 1, 0, 0, 9, 9]), { status: 200 });
  },
}));

beforeAll(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { fonts: { add: (f: { family: string; weight: string }) => added.push({ family: f.family, weight: f.weight }) } };
  g.FontFace = class { family: string; weight: string; constructor(fam: string, _b: ArrayBuffer, d: { weight: string }) { this.family = fam; this.weight = d.weight; } async load() { return this; } };
});

describe("loadBrandFont (บั๊กฟอนต์ตัวอย่างเหมือนกันหมด 2026-12-10)", () => {
  it("ดึงด้วย apiFetch (มีบัตรผ่าน) · ลงทะเบียนชื่อ gcf- + ชื่อในไฟล์ · น้ำหนักจริง · ดึงไฟล์ครั้งเดียว", async () => {
    const { loadBrandFont } = await import("@/lib/brand-font-loader");
    const id = "11111111-2222-3333-4444-555555555555";
    expect(await loadBrandFont(id, { weight: 700 })).toBe(true);
    expect(await loadBrandFont(id, { weight: 700, aliases: ["Kanit Bold"] })).toBe(true);
    expect(added).toEqual([{ family: "gcf-11111111222233334444555555555555", weight: "700" }, { family: "Kanit Bold", weight: "700" }]);
    expect(calls.filter((c) => c.includes(id))).toHaveLength(1);
  });
  it("ไฟล์โหลดไม่ได้ (401) → สถานะ error ไม่ใช่เงียบ · กดลองใหม่ดึงซ้ำได้", async () => {
    const { loadBrandFont } = await import("@/lib/brand-font-loader");
    const id = "bad00000-0000-0000-0000-000000000000";
    expect(await loadBrandFont(id)).toBe(false);
    expect(await loadBrandFont(id)).toBe(false);
    expect(calls.filter((c) => c.includes(id))).toHaveLength(2);
  });
});
