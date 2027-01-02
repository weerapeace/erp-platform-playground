import { describe, expect, it } from "vitest";
import { cleanSwatchColors, cleanSwatches, mainColor, matchSlots, setSwatch, swatchGroups } from "@/lib/studio-tpl-swatches";
import { cleanJobInput, cleanTplSizes } from "@/lib/studio-psd-templates";
import { NO_LOOK, cleanJobLook, draftLookOf, jobLook } from "@/lib/studio-tpl-look";

const box = [0.1, 0.1, 0.02, 0.02], sw = (id: string, color: string, th = "อาทิตย์ · เรียกทรัพย์") => ({ id, th, en: "Sunday · Wealth", color, box });
// 8 สีแรกตามตำรา กับสีจริงของกระเป๋า WL50 ที่ถ่ายมา
const DAY = ["#1f6b3a", "#6b3f98", "#f47b20", "#8c8c8c", "#f7c244", "#b01c24", "#f58ea8", "#1c4a9c"], BAG = ["#a3bd1b", "#9a4fa5", "#fb5424", "#bfc1c4", "#fae98c", "#6f1d22", "#eab6ae", "#2b2250"];

describe("เพชรสีของเทมเพลต", () => {
  it("รับเฉพาะเม็ดที่ครบ ไม่ซ้ำ", () => {
    expect(cleanSwatches([sw("d1-1", "#1F6B3A"), sw("d1-1", "#000000"), sw("bad id", "#000000"), sw("d1-2", "red"), { id: "d1-3", color: "#000000" }]).map((x) => [x.id, x.color])).toEqual([["d1-1", "#1f6b3a"]]);
    expect(cleanSwatchColors({ "d1-1": " #ABCDEF ", "d9-9": "#000000", "../x": "#000000", "d1-2": "url(x)" }, ["d1-1", "d1-2"])).toEqual({ "d1-1": "#abcdef" });
  });
  it("ตั้งสี คืนสีเดิม ไม่เหลือ = ไม่เก็บ", () => {
    const s = { id: "d1-1", color: "#1f6b3a" }, a = setSwatch(undefined, s, "#FF0000");
    expect(a).toEqual({ "d1-1": "#ff0000" });
    expect(setSwatch(a, s, "#1F6B3A")).toBeUndefined();
    expect(setSwatch(a, s, null)).toBeUndefined();
  });
  it("จัดกลุ่มตามวัน", () => {
    const g = swatchGroups(cleanSwatches([sw("d1-1", DAY[0]), sw("d1-2", DAY[1], "อาทิตย์ · การงาน"), sw("d2-1", DAY[2], "จันทร์ · เรียกทรัพย์")]));
    expect(g.map((x) => [x.th, x.items.map((i) => i.meanTh)])).toEqual([["อาทิตย์", ["เรียกทรัพย์", "การงาน"]], ["จันทร์", ["เรียกทรัพย์"]]]);
  });
  it("โยนกระเป๋า 8 ใบสลับลำดับ ลงตรงวันทุกใบ", () => {
    const slots = DAY.map((color, i) => ({ n: String(i + 1), color }));
    for (const order of [[0, 1, 2, 3, 4, 5, 6, 7], [7, 3, 5, 0, 6, 1, 4, 2]]) expect(matchSlots(order.map((i) => BAG[i]), slots)).toEqual(order.map((i) => String(i + 1)));
    expect(matchSlots([BAG[5], BAG[4]], slots)).toEqual(["6", "5"]);
    expect(matchSlots([...BAG, "#123456"], slots).filter((x) => x === null)).toHaveLength(1);
    expect(new Set(matchSlots([null, null, BAG[0]], slots)).size).toBe(3);
  });
  it("หาสีหลัก ไม่นับพื้นหลัง", () => {
    const px = new Uint8ClampedArray(20 * 20 * 4).fill(255);
    for (let y = 6; y < 14; y++) for (let x = 5; x < 15; x++) px.set([176, 28, 36, 255], (y * 20 + x) * 4);
    expect(mainColor(px, 20, 20)).toBe("#b01c24");
    expect(mainColor(new Uint8ClampedArray(20 * 20 * 4).fill(255), 20, 20)).toBeNull();
  });
  const raw = { key: "4x5", label: "4:5", label_en: "", w: 2160, h: 2700, psd_file_id: "a".repeat(25), slots: [{ n: "1", th: "ก", en: "a", match: "d1-1" }, { n: "9", th: "ข", en: "b", opt: true }], texts: [], swatches: [sw("d1-1", DAY[0])] };
  it("ขนาดเก็บเพชรและช่องที่ไม่บังคับ", () => {
    const r = cleanTplSizes([raw]); if (!r.ok) throw new Error(r.error);
    expect(r.sizes[0].slots).toEqual([{ n: "1", th: "ก", en: "a", match: "d1-1" }, { n: "9", th: "ข", en: "b", opt: true }]);
    expect(r.sizes[0].swatches).toHaveLength(1);
    const tpl = { name: "x", sizes: r.sizes }, look = { swatches: { "d1-1": "#ff0000", "d5-5": "#ff0000" } };
    const job = cleanJobInput({ size_key: "4x5", photos: { "1": { key: "k", label: "" } }, look }, tpl, () => true); if (!job.ok) throw new Error(job.error);
    expect(job.input.look?.swatches).toEqual({ "d1-1": "#ff0000" });
    expect(cleanJobInput({ size_key: "4x5", photos: {} }, tpl, () => true).ok).toBe(false);
  });
  it("ส่งงานแล้วเปิดกลับมาแก้ได้สีเดิม", () => {
    const l = jobLook({ ...NO_LOOK, swatches: { "d1-1": "#ff0000" } }, "4x5", [], { theme: null, color: null, defaultColor: null });
    const back = draftLookOf(cleanJobLook(l, []), "4x5");
    expect(back.swatches).toEqual({ "d1-1": "#ff0000" });
  });
});
