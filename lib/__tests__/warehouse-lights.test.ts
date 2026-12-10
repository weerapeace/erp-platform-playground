import { describe, expect, it } from "vitest";
import { ITEM_DEF, ITEM_KINDS, cleanItem, kelvinHex, lampKelvin, lightScene, lampWatts, type WhFloorItem } from "@/lib/warehouse-layout";

const lamp = (kind: WhFloorItem["kind"], extra: Partial<WhFloorItem> = {}): WhFloorItem =>
  ({ id: kind, floor_id: "f", kind, label: "", pos_x: 1, pos_y: 1, width: 0.2, depth: 0.2, height: 0.1, elev: 2.8, rot: 0, color: null, levels: 1, bins: 1, ...extra } as WhFloorItem);

describe("หมวดไฟ (รอบ ③ · 2026-12-10)", () => {
  it("มีโคม 15 แบบ (รอบ 4 เพิ่มไฟผนัง/ฉุกเฉิน/นอกอาคาร 8 แบบ) และทุกแบบเป็นโคม", () => {
    const lights = ITEM_KINDS.filter((k) => ITEM_DEF[k].light);
    expect(lights).toEqual(expect.arrayContaining(["lamp_strip", "lamp_pendant", "lamp_downlight", "lamp_spot", "lamp_tube"]));
    expect(lights.length).toBe(15);
  });
  it("สีแสงตามเคลวิน: วอร์มออกส้ม · ขาวออกฟ้า · ไม่ตั้ง = 4000", () => {
    expect(lampKelvin({ kelvin: null })).toBe(4000);
    const warm = kelvinHex(2700), cool = kelvinHex(6500);
    expect(parseInt(warm.slice(5, 7), 16)).toBeLessThan(parseInt(cool.slice(5, 7), 16));
    expect(kelvinHex(9999)).toBe(cool);
  });
  it("บันทึกสีแสงเฉพาะโคม และบีบให้อยู่ 2700-6500", () => {
    expect(cleanItem({ ...lamp("lamp_spot"), kelvin: 9000 }).kelvin).toBe(6500);
    expect(cleanItem({ ...lamp("lamp_spot") }).kelvin).toBeNull();
    expect(cleanItem({ ...lamp("lamp_spot"), kind: "cabinet", kelvin: 3000 } as WhFloorItem).kelvin).toBeNull();
  });
  it("ฉากแสงส่งสี/มุมของโคมไปตัววาด (สปอตไลท์มุมแคบ)", () => {
    const L = lightScene({ racks: [], items: [lamp("lamp_spot", { kelvin: 3000 }), lamp("lamp_strip")], parts: [], W: 10, D: 8, hour: 21, month: 6, northDeg: 0, offZones: [] });
    expect(L.lamps[0].color).toBe(kelvinHex(3000));
    expect(L.lamps[0].angle).toBeLessThan(1);
    expect(L.lamps[1].angle).toBeUndefined();
    expect(lampWatts(lamp("lamp_downlight"))).toBe(12);
  });
});
