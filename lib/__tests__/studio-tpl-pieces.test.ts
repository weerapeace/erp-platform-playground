import { describe, expect, it } from "vitest";
import { arrange, cleanDraftPieces, cleanPieceLooks, cleanPieces, copyPiece, dropPiece, movedPiece, patchPiece, pieceBox, pieceRows, piecesOf, resetPiece, shiftQuad, type TplPiece } from "@/lib/studio-tpl-pieces";

const P = (id: string, slots: string[] = []): TplPiece => ({ id, th: id, en: id, slots, layers: [id], box: [0.2, 0.2, 0.2, 0.2], anchor: [0.3, 0.4] });
const DEFS = [P("horn"), P("pod", ["1"]), P("frame")];
type L = { t: string; slot?: string; pc?: string; n: string };
const LAYERS: L[] = [{ t: "art", n: "bg" }, { t: "art", n: "horn", pc: "horn" }, { t: "art", n: "pod-sh", pc: "pod" }, { t: "art", n: "pod", pc: "pod" }, { t: "art", n: "frame", pc: "frame" }, { t: "photo", n: "in-frame", slot: "2", pc: "frame" }, { t: "photo", n: "bag-sh", slot: "1" }, { t: "photo", n: "bag", slot: "1" }, { t: "art", n: "text" }];
const names = (looks: Parameters<typeof arrange>[2]) => arrange(LAYERS, DEFS, looks).map((r) => r.l.n);

describe("ชิ้นตกแต่งของเทมเพลต", () => {
  it("อ่านรายการชิ้น: ข้ามชิ้นซ้ำ/เสีย และช่องรูปที่แบบไม่มี", () => {
    const ok = { id: "pod", th: "แท่น", en: "Podium", slots: ["1", "9"], layers: ["a"], box: [0, 0, 0.5, 0.5] };
    const r = cleanPieces([ok, ok, { id: "x~2", layers: ["a"], box: [0, 0, 1, 1] }, { id: "nobox", layers: ["a"] }, { id: "flat", layers: ["a"], box: [0, 0, 0, 1] }], ["1"]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ slots: ["1"], anchor: [0.25, 0.25] });
    expect(cleanPieces(undefined, [])).toEqual([]);
  });
  it("ค่าที่ไม่เปลี่ยนอะไรไม่ถูกเก็บ และรหัสที่แบบไม่มีถูกตัด", () => {
    expect(cleanPieceLooks({ pod: { x: 0, size: 100 }, horn: { x: 0.1, hide: true }, ghost: { hide: true }, "pod~2": { copy: true } }, ["pod", "horn"])).toEqual({ horn: { x: 0.1, hide: true }, "pod~2": { copy: true } });
    expect(cleanPieceLooks({ pod: { x: 9, size: 9999 } })).toEqual({ pod: { x: 1, size: 300 } });
  });
  it("ตำแหน่งแยกแต่ละขนาด แต่ซ่อนทุกขนาด", () => {
    let d = patchPiece(undefined, "3x4", "pod", { x: 0.1, size: 80 });
    d = patchPiece(d, "3x4", "pod", { hide: true });
    expect(piecesOf(d, "3x4")).toEqual({ pod: { x: 0.1, size: 80, hide: true } });
    expect(piecesOf(d, "1x1")).toEqual({ pod: { hide: true } });
    expect(patchPiece(patchPiece(d, "3x4", "pod", { x: 0, size: 100 }), "3x4", "pod", { hide: false })).toBeUndefined();
  });
  it("คืนที่เดิม: เฉพาะขนาดนี้ ชิ้นที่ซ่อนยังซ่อน", () => {
    let d = patchPiece(undefined, "a", "pod", { x: 0.1, hide: true, z: 1 }); d = patchPiece(d, "b", "pod", { y: 0.2 });
    d = resetPiece(d, "a", "pod");
    expect(movedPiece(d, "a", "pod")).toBe(false);
    expect(piecesOf(d, "a")).toEqual({ pod: { hide: true } });
    expect(piecesOf(d, "b")).toEqual({ pod: { y: 0.2, hide: true } });
  });
  it("สำเนาโผล่ทุกขนาด ลบแล้วหายหมด และไม่ซ่อนตามต้นทาง", () => {
    const a = copyPiece(patchPiece(undefined, "a", "pod", { hide: true }), ["a", "b"], "pod");
    expect(a?.id).toBe("pod~2");
    expect(piecesOf(a?.pieces, "b")["pod~2"]).toMatchObject({ copy: true });
    expect(piecesOf(a?.pieces, "b")["pod~2"].hide).toBeUndefined();
    const b = copyPiece(a?.pieces, ["a", "b"], "pod~2");
    expect(b?.id).toBe("pod~3");
    expect(pieceRows(DEFS, piecesOf(b?.pieces, "a")).map((r) => r.id)).toEqual(["horn", "pod", "pod~2", "pod~3", "frame"]);
    expect(piecesOf(dropPiece(b?.pieces, "pod~2"), "a")["pod~2"]).toBeUndefined();
    expect(cleanDraftPieces(JSON.parse(JSON.stringify(b?.pieces)))).toEqual(b?.pieces);
  });
  it("ไม่ได้ตั้งอะไร = ชั้นเดิมทุกอย่าง", () => { expect(names({})).toEqual(LAYERS.map((l) => l.n)); expect(names(undefined)).toEqual(LAYERS.map((l) => l.n)); });
  it("ย้ายแท่น สินค้าบนแท่นและเงาเลื่อนตามแต่ไม่เปลี่ยนขนาด", () => {
    const r = arrange(LAYERS, DEFS, { pod: { x: 0.1, size: 50 } }), at = (n: string) => r.find((x) => x.l.n === n)?.m;
    expect(at("pod")).toMatchObject({ dx: 0.1, k: 0.5 });
    expect(at("bag")).toMatchObject({ dx: 0.1, k: 1 });
    expect(at("bag-sh")).toMatchObject({ dx: 0.1, k: 1 });
    expect(at("in-frame")).toBeUndefined();
  });
  it("รูปในกรอบย้าย ย่อ และซ่อนไปกับกรอบ", () => {
    expect(arrange(LAYERS, DEFS, { frame: { size: 50 } }).find((x) => x.l.n === "in-frame")?.m).toMatchObject({ k: 0.5 });
    expect(names({ frame: { hide: true } })).not.toContain("in-frame");
  });
  it("หน้าสุดอยู่ใต้คำ หลังสุดอยู่เหนือพื้น", () => {
    expect(names({ horn: { z: 1 } })).toEqual(["bg", "pod-sh", "pod", "frame", "in-frame", "bag-sh", "bag", "horn", "text"]);
    expect(names({ frame: { z: -1 } }).slice(0, 4)).toEqual(["bg", "frame", "in-frame", "horn"]);
  });
  it("ย่อขยายรอบจุดยึด: กรอบ จุด และรูปตรงกัน", () => {
    const l = { x: 0.1, size: 50 }, [x, y, w, h] = pieceBox(DEFS[1], l), m = arrange(LAYERS, DEFS, { pod: l }).find((r) => r.l.n === "pod")?.m, q = shiftQuad(m, [20, 40, 40, 40, 40, 80, 20, 80], 100, 200);
    expect([x, y, w, h].map((v) => +v.toFixed(4))).toEqual([0.35, 0.3, 0.1, 0.1]);
    expect(q.map((v) => +v.toFixed(2))).toEqual([35, 60, 45, 60, 45, 80, 35, 80]);
  });
});
