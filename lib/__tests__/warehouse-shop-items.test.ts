import { describe, expect, it } from "vitest";
import { cleanItem, itemElevation, type WhFloorItem, type WhLayoutTree } from "@/lib/warehouse-layout";
import { libraryEntries, shopInLibrary, SHOP_DUP, SHOP_EN, shopOver, modelEntry, itemDisplayName } from "@/lib/warehouse-library";
import { SHOP_CATALOG, CATALOG_BY_KEY } from "@/lib/shop-planner";
import { floorModel } from "@/components/warehouse-3d/models";

const t = (th: string) => th;
const base = (x: Partial<WhFloorItem>): WhFloorItem => ({ id: "i1", floor_id: "f", kind: "shop", label: "", pos_x: 1, pos_y: 1, width: 1.6, depth: 0.6, height: 1.05, elev: 0, rot: 0, color: null, levels: 1, bins: 1, ...x } as WhFloorItem);
const tree = (items: WhFloorItem[]): WhLayoutTree => ({ sites: [], buildings: [{ id: "b", site_id: "s", code: "A", name: "A", pos_x: 0, pos_y: 0, width: 10, depth: 8, sort: 0 }], floors: [{ id: "f", building_id: "b", name: "1F", sort: 0 }], racks: [], zones: [], parts: [], items } as unknown as WhLayoutTree);
const opts = { editable: false, stockZones: [], zoneFilter: null };

describe("คลังกลางร่วมกับแอปจัดร้าน (รอบ 2)", () => {
  it("ของร้านทุกชิ้นในคลัง (ไม่รวมโครงสร้าง/ตัวซ้ำ) ขึ้นในหมวด ร้าน·ป๊อปอัป พร้อมชื่ออังกฤษ", () => {
    const shop = libraryEntries().filter((e) => e.cat === "shop");
    const want = SHOP_CATALOG.filter(shopInLibrary);
    expect(shop.length).toBe(want.length);
    for (const c of want) expect(SHOP_EN[c.key], c.key).toBeTruthy();
    for (const k of Object.keys(SHOP_DUP)) expect(CATALOG_BY_KEY[k], `${k} ยังอยู่ในคลังแอปจัดร้าน`).toBeTruthy();
  });
  it("ขนาดจากคลัง ซม. → ม. · ติดเพดาน = ชิดเพดาน · ป้ายมีความสูงจากพื้น", () => {
    expect(shopOver(CATALOG_BY_KEY["cashier-160"])).toMatchObject({ ref: "cashier-160", w: 1.6, d: 0.6, h: 1.05, elev: 0 });
    expect(shopOver(CATALOG_BY_KEY["sign-front"]).elev).toBe(2.3);
    const cctv = shopOver(CATALOG_BY_KEY["cctv"]);
    expect(cctv.elev! + cctv.h!).toBeCloseTo(2.8);
  });
  it("บันทึกเก็บ ref + กลุ่ม · ชิ้นธรรมดาไม่มี ref · ย้าย/หมุนแล้วความสูงคงเดิม", () => {
    const c = cleanItem(base({ ref: "sign-front", elev: 2.3, grp: "g1", grp_label: "แผนร้าน: A", grp_src: "shop_plan:x" }));
    expect(c).toMatchObject({ kind: "shop", ref: "sign-front", elev: 2.3, grp: "g1", grp_label: "แผนร้าน: A", grp_src: "shop_plan:x" });
    expect(cleanItem({ kind: "cabinet", ref: "x" } as Partial<WhFloorItem>).ref).toBeNull();
    expect(cleanItem({ kind: "cabinet", grp_label: "x" } as Partial<WhFloorItem>).grp_label).toBeNull();   // ไม่มีกลุ่ม = ไม่มีชื่อกลุ่ม
    expect(itemElevation(base({ elev: 2.3, rot: 1 }), [], [])).toBe(2.3);
  });
  it("วาดของร้านเป็นกล่องจริง · โมเดลมีลิงก์ = ส่งไฟล์ให้เครื่องวาด · ไม่มีลิงก์ = กล่องตัวแทน", () => {
    const shop = floorModel(tree([base({ ref: "table-center" })]), "f", opts);
    expect(shop.boxes.filter((b) => b.pick === "i:i1").length).toBeGreaterThan(1);   // โต๊ะ = แผ่นบน + ขา
    const m = base({ kind: "model", ref: "sb:erp-files/shop_models/a.glb", label: "ชั้นชมพู" });
    const withUrl = floorModel(tree([m]), "f", { ...opts, modelUrls: { [m.ref!]: "https://x/a.glb" } });
    expect(withUrl.meshes).toEqual([expect.objectContaining({ url: "https://x/a.glb", w: 1.6, d: 0.6, h: 1.05 })]);
    const noUrl = floorModel(tree([m]), "f", opts);
    expect(noUrl.meshes).toEqual([]);
    expect(noUrl.boxes.some((b) => b.pick === "i:i1" && (b.opacity ?? 1) > 0)).toBe(true);
  });
  it("ชื่อชิ้น: ของร้าน = ชื่อในคลัง · โมเดล = ชื่อที่ตั้ง", () => {
    expect(itemDisplayName({ kind: "shop", ref: "cashier-160" }, t)).toBe("เคาน์เตอร์แคชเชียร์");
    expect(itemDisplayName({ kind: "model", ref: "x", label: "ชั้นชมพู" }, t)).toBe("ชั้นชมพู");
    const e = modelEntry({ name: "white rack", model_ref: "sb:a", w: 150, d: 50, h: 150, color: null, price: 0 });
    expect(e.act).toMatchObject({ t: "item", kind: "model", over: { ref: "sb:a", w: 1.5, d: 0.5, h: 1.5 } });
  });
});
