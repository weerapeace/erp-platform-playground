import { describe, it, expect } from "vitest";
import { matchCodes, nextAlbumProducts, sheetParentCodes } from "../design-sheet-album-links-server";

const parentOf = (s: string) => s.split("-")[0];

describe("sheetParentCodes", () => {
  it("รวมช่องเก่า + ช่องหลายตัว ไม่ซ้ำ ตัวพิมพ์ใหญ่", () => {
    expect(sheetParentCodes({ parent_sku_code: "ctl110", parent_sku_codes: ["CTL110", "MGN406", ""] })).toEqual(["CTL110", "MGN406"]);
    expect(sheetParentCodes({ parent_sku_code: null, parent_sku_codes: null })).toEqual([]);
  });
});

describe("matchCodes", () => {
  it("ไม่สนตัวพิมพ์", () => expect(matchCodes(["ctl110", "X1"], ["CTL110"])).toEqual(["CTL110"]));
});

describe("nextAlbumProducts", () => {
  it("เชื่อม = เติมรหัสของใบงานที่ยังไม่มี · สีเดิมคงไว้", () => {
    const r = nextAlbumProducts({ parent_sku_codes: ["MGN406"], sku_codes: ["MGN406-BK"] }, ["CTL110", "mgn406"], "link", parentOf);
    expect(r).toEqual({ parent_sku_codes: ["MGN406", "CTL110"], sku_codes: ["MGN406-BK"] });
  });
  it("เชื่อมไม่เกิน 5 รุ่น", () => {
    const r = nextAlbumProducts({ parent_sku_codes: ["A", "B", "C", "D", "E"], sku_codes: [] }, ["F"], "link", parentOf);
    expect(r.parent_sku_codes).toHaveLength(5);
  });
  it("เลิกเชื่อม = เอารุ่นของใบงาน + สีของรุ่นนั้นออก", () => {
    const r = nextAlbumProducts({ parent_sku_codes: ["CTL110", "MGN406"], sku_codes: ["CTL110-BK", "MGN406-CR"] }, ["CTL110"], "unlink", parentOf);
    expect(r).toEqual({ parent_sku_codes: ["MGN406"], sku_codes: ["MGN406-CR"] });
  });
  it("เลิกเชื่อมจนไม่เหลือรุ่น = ล้างสีด้วย", () => {
    expect(nextAlbumProducts({ parent_sku_codes: ["CTL110"], sku_codes: ["CTL110-BK"] }, ["CTL110"], "unlink", () => null)).toEqual({ parent_sku_codes: [], sku_codes: [] });
  });
});
