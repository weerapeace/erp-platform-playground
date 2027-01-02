import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DraftDesk, cleanDraftData, cleanDraftName, cleanThumb, draftKey, fitDraft, sameDraft, type SaveResult } from "@/lib/studio-tpl-drafts";
import type { PsdTemplate } from "@/lib/studio-psd-templates";

const ID = "11111111-2222-3333-4444-555555555555", safe = (k: string) => !!k && !k.includes("..");
const raw = {
  size_key: "4x5", title: "งาน", color: "#ff0000", project_id: "", brand_theme_id: ID, festival_id: "x", jobId: "ไม่เก็บ",
  photos: { "1": { key: "a/b.png", label: "รูป", blur: 3 }, "2": { key: "../x", label: "" }, "3": { key: "drive:abc" } }, words: { "[คำ] หัวเรื่อง": "SALE", ว่าง: "" }, pages: [{ uid: "u1", page: "p1" }, { uid: "" }],
  lettering: { id: ID, key: "l.png", label: "L", width: 10, height: 5, typed: true, by: { "4x5": { size: 120, x: 1, y: 2 } } },
  elements: [{ id: "e1", key: "s.png", label: "S", ratio: 1, opacity: 80, at: { "4x5": { x: 0.5, y: 0.5, w: 0.2, rot: 10 }, "1x1": { x: 0.1, y: 0.2, w: 0.3, rot: 0 } } }, { id: "e1", key: "s.png", at: {} }, { id: "bad id", key: "s.png" }],
  look: { all: { "[คำ] หัวเรื่อง": { size: 120, hide: true } }, by: { "4x5": { "[คำ] รอง": { rot: 5 } } }, colors: { main: "#00ff00" }, tone: null }, send: ["4x5", 3, "1x1"],
};

describe("ตรวจดราฟต์ก่อนบันทึก", () => {
  const d = cleanDraftData(raw, safe)!;
  it("เก็บงานที่แต่งครบทุกอย่าง", () => {
    expect(d.photos).toEqual({ "1": { key: "a/b.png", label: "รูป", blur: 3 } });
    expect(d.words).toEqual({ "[คำ] หัวเรื่อง": "SALE" });
    expect(d.elements).toHaveLength(1);
    expect(Object.keys(d.elements[0].at)).toEqual(["4x5", "1x1"]);
    expect(d.look.all["[คำ] หัวเรื่อง"]).toEqual({ size: 120, hide: true });
    expect(d.look.by["4x5"]["[คำ] รอง"]).toEqual({ rot: 5 });
    expect(d.look.colors.main).toBe("#00ff00");
    expect(d.lettering?.by["4x5"].size).toBe(120);
    expect([d.brand_theme_id, d.festival_id, d.pages, d.send]).toEqual([ID, "", [{ uid: "u1", page: "p1" }], ["4x5", "1x1"]]);
    expect("jobId" in d).toBe(false);
  });
  it("บันทึกแล้วเปิดใหม่ได้ค่าเดิม", () => { expect(cleanDraftData(JSON.parse(JSON.stringify(d)), safe)).toEqual(d); });
  it("เนื้อเดียวกันแม้ช่องเรียงคนละลำดับ", () => { expect(sameDraft({ a: 1, b: [{ x: 1, y: 2 }] }, { b: [{ y: 2, x: 1 }], a: 1 })).toBe(true); expect(sameDraft({ a: [1, 2] }, { a: [2, 1] })).toBe(false); });
  it("ข้อมูลที่ไม่ใช่งาน = ไม่รับ", () => { expect(cleanDraftData("x", safe)).toBeNull(); expect(cleanDraftData([], safe)).toBeNull(); });
  it("ชื่อกับรูปย่อ", () => { expect(cleanDraftName("  ก\nข  ")).toBe("ก ข"); expect(cleanDraftName("ก".repeat(99))).toHaveLength(60); expect(cleanThumb("data:image/jpeg;base64,AAAA")).toBeTruthy(); expect(cleanThumb("data:text/html;base64,AAAA")).toBeNull(); });
  it("ขนาดที่ไม่มีในรุ่นใหม่ กลับไปขนาดแรก", () => {
    const f = fitDraft(d, { sizes: [{ key: "1x1", label: "1:1" }] } as unknown as PsdTemplate);
    expect([f.size_key, f.send]).toEqual(["1x1", ["1x1"]]);
  });
  it("ดูคนละขนาดไม่นับว่าแก้ · เปลี่ยนคำนับ", () => {
    expect(draftKey({ ...d, size_key: "1x1", send: null })).toBe(draftKey(d));
    expect(draftKey({ ...d, words: {} })).not.toBe(draftKey(d));
  });
});

describe("คนคุมดราฟต์ที่เปิดอยู่", () => {
  type D = { v: number };
  const keyOf = (d: D) => String(d.v), item = (id: string, v = 1) => ({ id, tplId: "T", name: id, rev: 1, draft: { v }, keyOf });
  let save: ReturnType<typeof vi.fn<(o: { id: string; rev: number }, d: D, auto: boolean) => Promise<SaveResult>>>, lost: ReturnType<typeof vi.fn>, desk: DraftDesk<D>;
  beforeEach(() => { vi.useFakeTimers(); save = vi.fn(async (o: { rev: number }) => ({ ok: true as const, rev: o.rev + 1 })); lost = vi.fn(); desk = new DraftDesk<D>({ save, onLost: lost }, 1000); });
  afterEach(() => { vi.useRealTimers(); });

  it("แก้ตัวหลักไม่บันทึกที่ไหน", async () => { desk.write(1, "T", { v: 2 }); await vi.advanceTimersByTimeAsync(5000); expect(save).not.toHaveBeenCalled(); expect(desk.get().main.T).toEqual({ v: 2 }); });
  it("หยุดแก้แล้วบันทึกเองครั้งเดียว ใช้ค่าล่าสุด", async () => {
    desk.show(item("a")); const k = desk.get().token;
    desk.write(k, "T", { v: 2 }); await vi.advanceTimersByTimeAsync(500); desk.write(k, "T", { v: 3 }); await vi.advanceTimersByTimeAsync(1100);
    expect(save).toHaveBeenCalledTimes(1); expect(save.mock.calls[0][1]).toEqual({ v: 3 }); expect(desk.get().open?.rev).toBe(2); expect(desk.dirty()).toBe(false);
  });
  it("อัปโหลดที่เสร็จช้าหลังสลับดราฟต์ ไม่ไปลงดราฟต์ใหม่", () => { desk.show(item("a")); const k = desk.get().token; desk.show(item("b", 9)); desk.write(k, "T", { v: 5 }); expect(desk.get().open?.draft).toEqual({ v: 9 }); });
  it("มีคนบันทึกไปก่อน: หยุดบันทึกเอง ไม่ทับ", async () => {
    save.mockResolvedValue({ ok: false, why: "conflict", by: "นิด" });
    desk.show(item("a")); const k = desk.get().token; desk.write(k, "T", { v: 2 }); await vi.advanceTimersByTimeAsync(1100); desk.write(k, "T", { v: 3 }); await vi.advanceTimersByTimeAsync(60000);
    expect(save).toHaveBeenCalledTimes(1); expect(desk.get().open).toMatchObject({ state: "conflict", by: "นิด", draft: { v: 3 } });
  });
  it("เน็ตหลุด: ลองใหม่เอง", async () => {
    save.mockRejectedValueOnce(new Error("net"));
    desk.show(item("a")); desk.write(desk.get().token, "T", { v: 2 }); await vi.advanceTimersByTimeAsync(1100); expect(desk.get().open?.state).toBe("error");
    await vi.advanceTimersByTimeAsync(6100); expect(save).toHaveBeenCalledTimes(2); expect(desk.get().open?.state).toBe("ok");
  });
  it("ออกจากดราฟต์ก่อนบันทึก: บันทึกต่อเบื้องหลัง · ไม่ได้ = งานไปอยู่ที่ตัวหลัก", async () => {
    desk.show(item("a")); desk.write(desk.get().token, "T", { v: 2 }); desk.leave(); await vi.advanceTimersByTimeAsync(10); expect(save).toHaveBeenCalledTimes(1);
    save.mockResolvedValue({ ok: false, why: "error" });
    desk.show(item("b")); desk.write(desk.get().token, "T", { v: 7 }); desk.leave(); await vi.advanceTimersByTimeAsync(10);
    expect(lost).toHaveBeenCalledWith(expect.objectContaining({ id: "b" }), true); expect(desk.get().main.T).toEqual({ v: 7 });
  });
  it("บันทึกตัวหลักเป็นดราฟต์ใหม่: หน้าแก้ไม่เริ่มใหม่ ตัวหลักกลับเป็นของแบบ ที่แก้ระหว่างรอไม่หาย", async () => {
    desk.write(1, "T", { v: 2 }); const sent = { v: 2 }; desk.write(1, "T", { v: 3 });
    desk.adopt({ id: "n", tplId: "T", name: "n", rev: 1, keyOf }, sent);
    expect(desk.get().token).toBe(1); expect(desk.get().main.T).toBeUndefined(); expect(desk.get().open?.draft).toEqual({ v: 3 });
    await vi.advanceTimersByTimeAsync(1100); expect(save.mock.calls[0][1]).toEqual({ v: 3 });
    desk.write(1, "T", { v: 4 }); expect(desk.get().open?.draft).toEqual({ v: 4 });
  });
});
