import { describe, expect, it } from "vitest";
import { ORDER_SHEET_HEADERS, ORDER_SHEET_SAMPLE, lineProblem, linesTotal, mergeOrderLines, readCod, readLineSheet, readOrderSheet, restorePhone } from "@/lib/order-sheet";
import { resolveThaiAddress } from "@/lib/thai-address-search";
import { cleanShipTo } from "@/lib/order-shipping";

describe("readLineSheet", () => {
  it("จับคอลัมน์จากหัว สลับลำดับได้ + บอกคอลัมน์ที่ไม่ใช้", () => {
    const r = readLineSheet([["จำนวน", "สี", "ราคา/ชิ้น", "รหัสสินค้า"], ["2", "ดำ", "1,590", "A-1"], ["", "", "", "A-2"]]);
    expect(r.lines).toEqual([{ sku: "A-1", name: "", qty: 2, price: 1590, note: "" }, { sku: "A-2", name: "", qty: 1, price: null, note: "" }]);
    expect(r.unused).toEqual(["สี"]);
  });
  it("ไม่มีหัว: รหัส·จำนวน·ราคา หรือ รหัส·ชื่อ·จำนวน·ราคา", () => {
    expect(readLineSheet([["A-1", "3", "10"]]).lines[0]).toMatchObject({ sku: "A-1", qty: 3, price: 10 });
    expect(readLineSheet([["A-1", "กระเป๋า", "3", "10"]]).lines[0]).toMatchObject({ sku: "A-1", name: "กระเป๋า", qty: 3, price: 10 });
  });
  it("ราคา 0 = ของแถม ไม่ใช่ว่าง · อ่านไม่ออก = NaN · จำนวนอ่านไม่ออก = 0", () => {
    const l = readLineSheet([["รหัสสินค้า", "จำนวน", "ราคา"], ["A", "1", "0"], ["B", "สอง", "ฟรี"]]).lines;
    expect(l[0].price).toBe(0); expect(l[1].qty).toBe(0); expect(l[1].price).toBeNaN();
  });
});

describe("readOrderSheet", () => {
  it("แม่แบบ: 2 แถวเลขเดียวกัน = 1 ออเดอร์", () => {
    const r = readOrderSheet([ORDER_SHEET_HEADERS, ...ORDER_SHEET_SAMPLE]);
    expect(r).toMatchObject({ error: null, unused: [] });
    expect(r.orders).toHaveLength(1);
    expect(r.orders[0]).toMatchObject({ order_no: "A-1001", channel: "Facebook", conflict: false, cod: 0 });
    expect(r.orders[0].lines.map((l) => [l.sku, l.qty, l.price])).toEqual([["TTM130-01", 2, 590], ["PIX10-06", 1, null]]);
  });
  it("แถวว่างต่อจากใบก่อน · คนละคนไม่มีเลข = คนละใบ · เลขเดียวกันคนละผู้รับ = ให้ตรวจ", () => {
    const h = ["เลขที่ออเดอร์", "ชื่อผู้รับ", "เบอร์โทร", "ที่อยู่", "รหัสสินค้า"];
    const r = readOrderSheet([h, ["", "ก", "811111111", "บ้าน 1", "S1"], ["", "", "", "", "S2"], ["", "ข", "0822222222", "บ้าน 2", "S3"], ["X", "ค", "", "บ้าน 3", "S4"], ["X", "ง", "", "", "S5"]]);
    expect(r.orders.map((o) => [o.ship_to.name, o.lines.length, o.conflict])).toEqual([["ก", 2, false], ["ข", 1, false], ["ค", 2, true]]);
    expect(r.orders[0].ship_to.phone).toBe("0811111111");
  });
  it("ไม่มีหัว / ขาดคอลัมน์", () => {
    expect(readOrderSheet([["A", "B"]]).error).toBe("no_header");
    expect(readOrderSheet([["เลขที่ออเดอร์", "รหัสสินค้า", "จำนวน"], ["1", "A", "1"]]).error).toBe("missing_columns");
  });
  it("เบอร์ + เก็บเงินปลายทาง", () => {
    expect([restorePhone("812345678"), restorePhone("081-234-5678"), restorePhone("21234567")]).toEqual(["0812345678", "081-234-5678", "021234567"]);
    expect([readCod(""), readCod("ไม่"), readCod("ใช่"), readCod("1,200"), readCod("???")]).toEqual([0, 0, "total", 1200, null]);
  });
});

describe("แถวในฟอร์ม", () => {
  const A = { id: "a" };
  it("รหัสซ้ำราคาเท่ากันรวม · ราคาต่างไม่รวม · จำนวนอ่านไม่ออกไม่หาย", () => {
    const out = mergeOrderLines([{ sku: A, name: "A", qty: "1", price: "10" }, { sku: A, name: "A", qty: "2", price: "10.00" }, { sku: A, name: "A", qty: "1", price: "9" }, { sku: A, name: "A", qty: "0", price: "10" }]);
    expect(out.map((l) => l.qty)).toEqual(["3", "1", "0"]);
    expect(linesTotal(out)).toBe(39);
  });
  it("หาเหตุที่ยังบันทึกไม่ได้", () => {
    expect(lineProblem({ sku: null, name: "x", qty: "1", price: "", missing: "Z" })).toBe("missing");
    expect(lineProblem({ sku: A, name: "", qty: "1.5", price: "" })).toBe("qty");
    expect(lineProblem({ sku: A, name: "", qty: "1", price: "?" })).toBe("price");
    expect(lineProblem({ sku: A, name: "", qty: "1", price: "" })).toBeNull();
  });
});

describe("resolveThaiAddress", () => {
  const base = { address: "", subdistrict: "", district: "", province: "", postal: "" };
  it("ที่อยู่ก้อนเดียว → แยกช่อง ไม่ซ้ำ และชื่อถนนไม่หาย", () => {
    expect(resolveThaiAddress({ ...base, address: "99/1 ถ.สีลม แขวงสีลม เขตบางรัก กรุงเทพมหานคร 10500" }))
      .toEqual({ address: "99/1 ถ.สีลม", subdistrict: "สีลม", district: "บางรัก", province: "กรุงเทพมหานคร", postal: "10500" });
  });
  it("ไม่เจอชื่อตำบล = เว้นว่าง แต่ได้จังหวัด + ผ่านตรวจ", () => {
    const r = resolveThaiAddress({ ...base, address: "99/1 หมู่บ้านสุข", postal: "10500" });
    expect(r).toMatchObject({ subdistrict: "", district: "บางรัก", province: "กรุงเทพมหานคร", address: "99/1 หมู่บ้านสุข" });
    expect(cleanShipTo({ ...r, name: "สมชาย", phone: "0812345678" }).ok).toBe(true);
  });
  it("ช่องที่กรอกมาแล้วไม่ทับ · รหัสไม่รู้จักไม่เดา", () => {
    expect(resolveThaiAddress({ ...base, address: "1", province: "เชียงใหม่", postal: "10500" }).province).toBe("เชียงใหม่");
    expect(resolveThaiAddress({ ...base, address: "1 ถนนก", postal: "00000" })).toMatchObject({ province: "", postal: "00000" });
  });
});

describe("อ่านไฟล์", () => {
  const file = (name: string, buf: ArrayBuffer) => ({ name, arrayBuffer: async () => buf }) as unknown as File;
  it("CSV ไทยทั้ง UTF-8 และ Windows-874 · xlsx แม่แบบไม่เสีย 0 หน้าเบอร์", async () => {
    const { readSheetFile } = await import("@/lib/sheet-file");
    const utf = new TextEncoder().encode("รหัสสินค้า,จำนวน\nA-1,2").buffer as ArrayBuffer;
    expect(await readSheetFile(file("a.csv", utf))).toEqual([["รหัสสินค้า", "จำนวน"], ["A-1", "2"]]);
    const win = new Uint8Array([0xc3, 0xcb, 0xd1, 0xca, 0x2c, 0x31]).buffer;   // "รหัส,1"
    expect(await readSheetFile(file("b.CSV", win))).toEqual([["รหัส", "1"]]);
    const XLSX = await import("xlsx");
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([ORDER_SHEET_HEADERS, ["1", "ก", "0812345678", "บ้าน", "10500", "A", "2", "", "", "", ""]]), "x");
    const grid = await readSheetFile(file("c.xlsx", XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer));
    expect(readOrderSheet(grid).orders[0]).toMatchObject({ ship_to: { phone: "0812345678" }, lines: [{ sku: "A", qty: 2, price: null }] });
  });
});
