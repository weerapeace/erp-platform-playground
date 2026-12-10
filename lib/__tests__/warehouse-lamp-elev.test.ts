import { describe, expect, it } from "vitest";
import { cleanItem, fixLampElev, itemElevation, lampElev, lightScene, type WhFloorItem } from "@/lib/warehouse-layout";

const it0 = (kind: WhFloorItem["kind"], extra: Partial<WhFloorItem> = {}): WhFloorItem =>
  ({ id: kind, floor_id: "f", kind, label: "", pos_x: 1, pos_y: 1, width: 1.2, depth: 0.12, height: 0.06, elev: 2.8, rot: 0, color: null, levels: 1, bins: 1, ...extra } as WhFloorItem);
const desk = it0("worktable", { id: "desk", pos_x: 0, pos_y: 0, width: 3, depth: 3, height: 0.75, elev: 0 });

describe("โคมไฟติดเพดานเสมอ (บั๊กไฟตกพื้นตอนหมุน · 2026-12-10)", () => {
  it("คิดความสูงใหม่หลังหมุน/สำเนา/วาง = ความสูงติดตั้งเดิม ไม่ใช่ 0", () => {
    expect(itemElevation(it0("lamp_tube", { rot: 1 }), [], [])).toBe(2.8);
    expect(itemElevation(it0("lamp_spot", { elev: 3.4 }), [desk], [])).toBe(3.4);   // เคารพค่าที่ตั้งเอง แม้อยู่เหนือโต๊ะ
  });
  it("ความสูงเสีย (0 / ว่าง) = ค่าตั้งต้นของชนิด", () => {
    expect(lampElev({ kind: "lamp_tube", elev: 0 })).toBe(2.8);
    expect(lampElev({ kind: "lamp_highbay", elev: null })).toBe(4.5);
    expect(fixLampElev(it0("lamp_tube", { elev: 0 })).elev).toBe(2.8);
    const ok = it0("lamp_tube"); expect(fixLampElev(ok)).toBe(ok);
  });
  it("บันทึกโคมด้วยความสูง 0 ไม่ได้ (ซ่อมเป็นเพดาน) · ของอื่นยัง 0 ได้", () => {
    expect(cleanItem(it0("lamp_tube", { elev: 0 })).elev).toBe(2.8);
    expect(cleanItem(it0("lamp_tube", { elev: 5 })).elev).toBe(5);
    expect(cleanItem(it0("cabinet", { elev: 0 })).elev).toBe(0);
  });
  it("ฉากแสงวางโคมที่เพดานแม้ข้อมูลเสีย", () => {
    const L = lightScene({ racks: [], items: [it0("lamp_tube", { elev: 0 })], parts: [], W: 10, D: 8, hour: 21, month: 6, northDeg: 0, offZones: [] });
    expect(L.lamps[0].z).toBe(2.8);
  });
});
