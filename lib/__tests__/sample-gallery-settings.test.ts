import { describe, expect, it } from "vitest";
import { messagesSince } from "@/lib/sample-cards";
import { SYSTEM_CATS, addToCategory, catsOf, cleanSettings, customerTabs, defaultSettings, effectiveText, pickedRefs, settingsForAudit, settingsProblem, speechText, suggestCategories, visibleTabs, type GalleryCategory } from "@/lib/sample-gallery-settings";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const own = (n: number, name: string, refs: string[] = [], more: Partial<GalleryCategory> = {}): GalleryCategory => ({ key: `own:${id(n)}`, show: true, name, name_en: null, refs, ...more });
const A = `album:${id(1)}`, B = `album:${id(2)}`, S = `sku:${id(3)}`;
const card = (d: object = {}) => ({ date: "2026-12-10T00:00:00Z", liked: false, stage: null, cats: [] as string[], ...d });

describe("ตั้งค่าหน้าลูกค้า", () => {
  it("ค่าเสีย/ว่าง = ค่าเริ่มต้น หมวดระบบครบ", () => {
    for (const v of [null, "x", {}, { categories: 5, cols: 99 }]) expect(cleanSettings(v)).toEqual(defaultSettings());
  });
  it("เก็บลำดับ · ซ่อน 'ทั้งหมด' ไม่ได้ · หมวดซ้ำ/ไม่มีชื่อ/ref แปลกตัดทิ้ง", () => {
    const s = cleanSettings({ categories: [{ key: "liked", show: false }, own(1, " กระเป๋า ", [A, A, "bad"]), own(1, "ซ้ำ"), own(2, " "), { key: "all", show: false }, { key: "own:bad", name: "x" }] });
    expect(s.categories.slice(0, 3)).toEqual([{ key: "liked", show: false }, own(1, "กระเป๋า", [A]), { key: "all", show: true }]);
    expect(s.categories.filter((c) => !c.refs).map((c) => c.key).sort()).toEqual([...SYSTEM_CATS].sort());
    expect(cleanSettings(s)).toEqual(s);
  });
  it("ฉากเปิด: ค่าแปลก = ขยับจริง · คำว่างตัดทิ้ง · แก้แค่ไทยใช้ทั้งสองภาษา · ลงประวัติ", () => {
    const s = cleanSettings({ motion: "x", speech: { teach: { th: " ลองดู ", en: "" }, boat: { th: " ", en: null }, bad: { th: "x" }, chant: null } });
    expect(s.motion).toBe("parts"); expect(s.speech).toEqual({ teach: { th: "ลองดู", en: null } });
    expect(cleanSettings({ motion: "soft" }).motion).toBe("soft");
    expect([undefined, "5", 2, 13, 4.6, 12].map((intro_seconds) => cleanSettings({ intro_seconds }).intro_seconds)).toEqual([5, 5, 5, 5, 5, 12]);
    expect([undefined, "x", "medium", "off"].map((pan) => cleanSettings({ pan }).pan)).toEqual(["slow", "slow", "medium", "off"]);
    expect([undefined, 3, 41, 12.4, 4].map((night_after) => cleanSettings({ night_after }).night_after)).toEqual([8, 8, 8, 12, 4]);
    expect([cleanSettings({}).night, cleanSettings({ night: false }).night, settingsForAudit(cleanSettings({ night: false })).night]).toEqual([true, false, false]);
    expect(settingsForAudit(cleanSettings({ intro_seconds: 6, pan: "off" }))).toMatchObject({ intro_seconds: 6, pan: "off" });
    expect([speechText(s.speech, "teach", true), speechText(s.speech, "boat", false), speechText(undefined, "boat", true)]).toEqual(["ลองดู", "สวัสดีจ้า", "Hello there"]);
    expect(settingsForAudit(s)).toMatchObject({ motion: "parts", "speech teach": "ลองดู", "speech boat": null });
  });
  it("ก่อนบันทึกต้องมีชื่อและไม่ซ้ำ · หมวดที่ลบแล้วชื่อซ้ำได้", () => {
    expect(settingsProblem({ categories: [own(1, " ")] })).toBe("name");
    expect(settingsProblem({ categories: [own(1, "a"), own(2, "A ")] })).toBe("same");
    expect(settingsProblem({ categories: [own(1, "a"), own(2, "a", [], { deleted: true })] })).toBeNull();
  });
  it("จับคู่ SKU แล้วหมวดของอัลบั้มเดิมไม่หาย · เอาออกเองแล้วไม่กลับมา", () => {
    const cats = [own(1, "a", [A])], sku = { ref: S, album_id: id(1) }, alb = { ref: B, album_id: id(2) };
    expect(catsOf(sku, cats)).toEqual([cats[0].key]);
    expect(catsOf(alb, cats)).toEqual([]);
    expect(catsOf(sku, [own(1, "a", [A]), own(2, "b", [S])])).toHaveLength(2);
    expect(catsOf(sku, [own(1, "a", [A], { deleted: true })])).toEqual([]);
    expect(pickedRefs([A, B], [sku, alb], new Set())).toEqual([]);
    expect(pickedRefs([`album:${id(9)}`], [alb], new Set([B]))).toEqual([`album:${id(9)}`, B]);
  });
  it("ลูกค้าไม่ได้รับหมวดที่ซ่อน/ลบ และไม่มีรายการการ์ดติดไป", () => {
    expect(customerTabs([{ key: "all", show: true }, own(1, "a", [A]), own(2, "ลับ", [], { show: false }), own(3, "ลบ", [], { deleted: true })])).toEqual([{ key: "all" }, { key: `own:${id(1)}`, name: "a", name_en: null }]);
  });
  it("หมวดว่างซ่อนเอง ยกเว้นทั้งหมดและแท็บที่เปิดอยู่ · เดือนเดียวไม่แยก", () => {
    const tabs = [...SYSTEM_CATS.map((key) => ({ key: key as string })), { key: own(1, "a").key, name: "a" }], keys = (c: ReturnType<typeof card>[], keep?: string) => visibleTabs(tabs, c, keep).map((x) => `${x.key}:${x.n}`);
    expect(keys([])).toEqual(["all:0"]);
    expect(keys([card()], "liked")).toEqual(["all:1", "liked:0"]);
    expect(keys([card({ liked: true, cats: [own(1, "a").key] }), card({ date: "2026-11-30T18:00:00Z" }), card({ date: "2026-11-01T00:00:00Z", stage: { group: "making" } })])).toEqual(["all:3", "liked:1", "making:1", "2026-12:2", "2026-11:1", `${own(1, "a").key}:1`]);
  });
  it("เสนอหมวดจากชื่อ · ข้ามชุดที่มีหมวดแล้ว · เดาจากรูป = ไม่แน่ใจ", () => {
    const c = (ref: string, name: string | null, guess: string | null = null) => ({ ref, album_id: ref.slice(6), names: [name], guess });
    const cards = [c(A, "กระเป๋า Tote ผ้าแคนวาส"), c(B, null, "Good Goods พวงกุญแจช้าง"), c(`album:${id(4)}`, "Product 102"), c(`album:${id(5)}`, "กระเป๋าถือทรงหมอน")];
    expect(suggestCategories(cards, [own(1, "กระเป๋า tote")]).map((s) => [s.name, s.key, s.items])).toEqual([
      ["กระเป๋า Tote", own(1, "").key, [{ ref: A, sure: true }]], ["พวงกุญแจ", null, [{ ref: B, sure: false }]], ["กระเป๋าทรงหมอน", null, [{ ref: `album:${id(5)}`, sure: true }]],
    ]);
    expect(suggestCategories(cards, [own(1, "x", [A, B, `album:${id(5)}`])])).toEqual([]);
  });
  it("ใส่ชุดเข้าหมวด: หมวดใหม่มาก่อนเดือน · หมวดเดิมไม่ซ้ำ", () => {
    const one = addToCategory(defaultSettings().categories, { key: own(1, "").key, name: "a", name_en: null }, [A]);
    expect(one.map((c) => c.key).slice(-2)).toEqual([own(1, "").key, "months"]);
    expect(addToCategory(one, { key: own(1, "").key, name: "a", name_en: null }, [A, B]).find((c) => c.refs)!.refs).toEqual([A, B]);
  });
  it("ลิงก์ว่าง = ค่ากลาง · ลิงก์ตั้งเอง = ของลิงก์ และไม่เอาอังกฤษของค่ากลางมาปน", () => {
    const s = { ...defaultSettings(), title: "กลาง", title_en: "Shared", message: "สวัสดี", message_en: "Hi", elephants: ["#111111"] };
    expect(effectiveText({ title: null, message: null, elephants: null }, s)).toEqual({ own_title: true, title: "กลาง", title_en: "Shared", message: "สวัสดี", message_en: "Hi", elephants: ["#111111"] });
    expect(effectiveText({ title: "เฉพาะ", message: "x", elephants: [] }, s)).toEqual({ own_title: true, title: "เฉพาะ", title_en: null, message: "x", message_en: null, elephants: [] });
    expect(effectiveText({ title: null, message: null, elephants: null }, defaultSettings())).toMatchObject({ own_title: false, message: null });
  });
  it("ลูกค้าเห็นข้อความตั้งแต่ส่งลิงก์ (รูปแบบเวลาต่างกันก็เทียบได้)", () => {
    const m = [{ at: "2026-12-01T00:00:00+00:00" }, { at: "2026-12-24T10:00:00.000+07:00" }, { at: "2026-12-24T05:00:00Z" }];
    expect(messagesSince(m, "2026-12-24T03:00:00.000Z")).toEqual(m.slice(1));
  });
});
