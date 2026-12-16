/** ราวตะขอหลายชั้น / ราวเข็มขัด (2026-12-16) — ค่าตั้ง · ช่องเก็บต่อชั้น · ตำแหน่งตะขอ · กันลดตะขอที่มีของ · ไฟล์ .glb */
import { describe, expect, it } from "vitest";
import {
  ITEM_DEF, cleanItem, hookCfgOf, hookPatch, hookSlotsPerLevel, hookLayout, holderOf, holderBinsAt, outOfRange, shrinkBlock, floorBinIndex, HOOK_FINIAL,
  type WhFloorItem, type WhBinItem,
} from "@/lib/warehouse-layout";
import { hookRackGlb } from "@/components/warehouse-3d/models-hooks";

const rack = (over: Partial<WhFloorItem> = {}): WhFloorItem => ({ ...cleanItem({ kind: "hook_rack", ...over }), id: "h1", floor_id: "f1" } as WhFloorItem);
const line = (level: number, bin: number): WhBinItem => ({ id: `b${level}${bin}`, floor_id: "f1", rack_id: null, item_id: "h1", level, bin, note: "", sku_id: null, code: "BELT-1", name: "เข็มขัด", qty: 1 } as WhBinItem);

describe("ราวตะขอ: ค่าตั้ง", () => {
  it("ค่าเริ่ม = 3 ชั้น ตะขอ 10 ตัว/ชั้น ฝั่งเดียว (ตามรูปราวจริง)", () => {
    const r = rack();
    expect(ITEM_DEF.hook_rack.storage).toBeTruthy();
    expect(hookCfgOf(r)).toEqual({ hooks: [10, 10, 10], step: 0.3, len: 0.12, two: false });
    expect(hookSlotsPerLevel(r)).toEqual([10, 10, 10]);
  });
  it("ตะขอแยกชั้น + 2 ฝั่ง: ช่องต่อชั้น = ตะขอ × 2 · bins = ตะขอมากสุด", () => {
    const r = rack(hookPatch(rack(), { hooks: [8, 10, 12], two: true }));
    expect(r.bins).toBe(12);
    expect(hookSlotsPerLevel(r)).toEqual([16, 20, 24]);
  });
  it("เปลี่ยนจำนวนชั้น: ชั้นใหม่ใช้ตะขอเท่าชั้นบนสุดเดิม · ลดชั้นตัดชั้นบนทิ้ง", () => {
    const r = rack(hookPatch(rack(), { hooks: [6, 7, 9] }));
    expect(hookCfgOf(rack(hookPatch(r, { tiers: 5 }))).hooks).toEqual([6, 7, 9, 9, 9]);
    expect(hookCfgOf(rack(hookPatch(r, { tiers: 2 }))).hooks).toEqual([6, 7]);
  });
  it("API ล้างค่าเพี้ยน: ตะขอ 1–20 · ระยะ 0.1–0.5 ม. · ค่าเริ่มไม่เก็บ", () => {
    const r = rack({ levels: 2, bin_cfg: { hooks: [0, 99], step: 9, hook: 0.12, two: "yes" } as never });
    expect(r.bin_cfg).toEqual({ hooks: [1, 20], step: 0.5 });
    expect(rack({ bin_cfg: { step: 0.3 } }).bin_cfg).toBeNull();
    // ชนิดอื่นไม่รับค่าราวตะขอ
    expect(cleanItem({ kind: "cabinet", bin_cfg: { hooks: [5] } }).bin_cfg).toBeNull();
  });
});

describe("ราวตะขอ: ช่องเก็บ (ตะขอ 1 ตัว = 1 ช่อง)", () => {
  const r = rack(hookPatch(rack(), { hooks: [4, 6, 8] }));
  const tree = { racks: [], items: [r] };
  it("ที่เก็บรู้จำนวนช่องแต่ละชั้น", () => {
    const h = holderOf(tree, "h1")!;
    expect(h.perLevel).toEqual([4, 6, 8]);
    expect(holderBinsAt(h, 1)).toBe(4);
    expect(holderBinsAt(h, 3)).toBe(8);
    expect(outOfRange(h, 1, 5)).toBe(true);
    expect(outOfRange(h, 3, 8)).toBe(false);
  });
  it("รหัสช่องมีครบเท่าจำนวนตะขอจริง (ไม่มีช่องผี)", () => {
    const idx = floorBinIndex(tree, { code: "A" }, { id: "f1", name: "1F" });
    expect(idx.size).toBe(4 + 6 + 8);
    expect(idx.has("A-1F-HK-1-4")).toBe(true);
    expect(idx.has("A-1F-HK-1-5")).toBe(false);
  });
  it("ลดตะขอชั้นที่ยังมีของแขวน = ระบบกันไว้", () => {
    const before = holderOf(tree, "h1")!, after = holderOf({ racks: [], items: [rack(hookPatch(r, { hooks: [2, 6, 8] }))] }, "h1")!;
    expect(shrinkBlock(before, after, [line(1, 3)], [])).toContain("ยังมีของ 1 รายการ");
    expect(shrinkBlock(before, after, [line(2, 3)], [])).toBeNull();
  });
});

describe("ราวตะขอ: ตำแหน่งชั้น/ตะขอ", () => {
  it("ชั้นบนอยู่หลังและสูงสุด · ชั้นต่างกันตามระยะที่ตั้ง · ตะขอเรียงในความกว้าง", () => {
    const r = rack();
    const { tiers, cells } = hookLayout(r, 0.75, 0.45);
    expect(tiers.map((x) => x.level)).toEqual([1, 2, 3]);
    expect(tiers[2].top).toBeCloseTo(r.height - HOOK_FINIAL);
    expect(tiers[2].top - tiers[1].top).toBeCloseTo(0.3);
    expect(tiers[0].y).toBeGreaterThan(tiers[2].y);   // ชั้นล่างอยู่หน้า
    expect(cells).toHaveLength(30);
    for (const c of cells) { expect(c.x).toBeGreaterThan(0); expect(c.x).toBeLessThan(0.75); expect(c.y + c.len).toBeLessThanOrEqual(0.45); }
  });
  it("ตะขอ 2 ฝั่ง: ฝั่งหลังต่อเลขจากฝั่งหน้า และยื่นไปหลังไม่เกินฐาน", () => {
    const r = rack(hookPatch(rack(), { two: true }));
    const back = hookLayout(r, 0.75, 0.45).cells.filter((c) => c.dir === -1);
    expect(back.map((c) => c.bin).slice(0, 3)).toEqual([11, 12, 13]);
    for (const c of back) expect(c.y - c.len).toBeGreaterThanOrEqual(0);
  });
});

describe("ราวตะขอ: ไฟล์ .glb เข้าคลังโมเดล", () => {
  it("เป็นไฟล์ glTF binary ขนาดเท่าราว (เมตร)", () => {
    const buf = hookRackGlb(rack(), 0.75, 0.45, "#D8DCDF");
    const v = new DataView(buf);
    expect(v.getUint32(0, true)).toBe(0x46546c67);   // "glTF"
    const len = v.getUint32(12, true), json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, len)));
    const acc = json.accessors.find((a: { max?: number[] }) => a.max?.length === 3);
    expect(acc.max[1]).toBeCloseTo(1.87, 1);          // สูง (แกน Y)
    expect(acc.max[0] - acc.min[0]).toBeCloseTo(0.75, 1);
    expect(json.meshes).toHaveLength(1);              // ตาข่ายเดียว — หน้าอัปโหลดไม่แยกเป็นหลายโมเดล
  });
});
