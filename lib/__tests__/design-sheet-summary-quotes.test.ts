import { describe, it, expect } from "vitest";
import { buildQuoteBatches, normalizeSummaryDoc, renderSummaryBody, renderSummaryHtmlMulti, resolveQuoteLines, type RawSheetQuoteRow, type SummaryDoc, type SummarySheetInfo } from "@/lib/design-sheet-summary";

const ID = "9e4836c9-b718-46f3-84bf-07be383802f7";
const rows: RawSheetQuoteRow[] = [
  { round: 1, batch: 1, parent_code: "", qty: null, offered_price: "850", status: "failed", quote_date: null },
  { round: 2, batch: 2, parent_code: "ใบใหญ่", qty: "300", offered_price: "750", status: "pending", quote_date: null },
  { round: 3, batch: 2, parent_code: "PU", qty: null, offered_price: "100", status: "pending", quote_date: null,
    colors: [{ name: "แดง", qty: 500, delta: null }, { name: "เขียว", qty: 400, delta: 10 }] },
];
const info = (withPrice: boolean): SummarySheetInfo => ({
  id: ID, code: "DS-1", name: "กระเป๋า Tote", brand_name: null, brand_color: null, status: "x", status_label: "x", status_color: "#000000",
  closed: false, deadline: null, updated_at: new Date().toISOString(), note: null, detail_excerpt: null, quotes: buildQuoteBatches(rows, "กระเป๋า Tote", withPrice),
});
const doc = (audience: "internal" | "customer", columns: string[], quote?: SummaryDoc["items"][0]["quote"]): SummaryDoc =>
  ({ title: "t", audience, columns, note: "", items: [{ sheet_id: ID, images: [], split: false, labels: [], notes: [], ...(quote ? { quote } : {}) }] });

describe("design-sheet-summary · รายการที่เสนอ", () => {
  it("แบ่งครั้งที่ · ชื่อว่าง = ชื่อใบงาน · แยกสี = 1 สี 1 บรรทัด ราคา + delta", () => {
    const b = buildQuoteBatches(rows, "กระเป๋า Tote", true);
    expect(b.map((x) => x.batch)).toEqual([1, 2]);
    expect(b[0].lines[0]).toMatchObject({ label: "กระเป๋า Tote", qty: null, price: 850 });
    expect(b[1].lines.map((l) => [l.label, l.qty, l.price])).toEqual([["ใบใหญ่", 300, 750], ["PU — แดง", 500, 100], ["PU — เขียว", 400, 110]]);
  });

  it("ไม่มีสิทธิ์ดูราคา = ราคา null ทุกบรรทัด", () => {
    expect(buildQuoteBatches(rows, "x", false).flatMap((b) => b.lines).every((l) => l.price === null)).toBe(true);
  });

  it("ค่าเริ่มต้น = ครั้งล่าสุด · เลือกครั้งที่ได้ · แก้/ซ่อนบรรทัด", () => {
    expect(resolveQuoteLines({}, info(true)).batch?.batch).toBe(2);
    expect(resolveQuoteLines({ quote: { batch: 1 } }, info(true)).lines).toHaveLength(1);
    const r = resolveQuoteLines({ quote: { edits: { "2": { label: "ใบใหญ่พิเศษ", qty: 320 }, "3:1": { hidden: true } } } }, info(true));
    expect(r.lines.map((l) => [l.label, l.qty])).toEqual([["ใบใหญ่พิเศษ", 320], ["PU — แดง", 500]]);
  });

  it("ฉบับลูกค้าไม่โชว์ราคา แม้ติ๊กราคาฉบับภายในไว้ · ต้องติ๊ก quote_price_customer แยก", () => {
    const sheets = new Map([[ID, info(true)]]);
    const cu = renderSummaryBody(doc("customer", ["name", "quote_items", "quote_price"]), sheets);
    expect(cu).toContain("ใบใหญ่");
    expect(cu).toContain("× 300");
    expect(cu).not.toContain("฿");
    expect(renderSummaryBody(doc("customer", ["name", "quote_items", "quote_price_customer"]), sheets)).toContain("฿750/ชิ้น");
    const inn = renderSummaryBody(doc("internal", ["name", "quote_items", "quote_price"]), sheets);
    expect(inn).toContain("฿750/ชิ้น = ฿225,000");
    expect(renderSummaryBody(doc("internal", ["name", "quote_items"]), sheets)).not.toContain("฿");
  });

  it("ไม่มีจำนวน = โชว์แค่ชื่อ · ไม่มีคอลัมน์ = ไม่โชว์รายการ", () => {
    const sheets = new Map([[ID, info(false)]]);
    const html = renderSummaryBody(doc("internal", ["name", "quote_items"], { batch: 1 }), sheets);
    expect(html).toContain("• กระเป๋า Tote</div>");
    expect(renderSummaryBody(doc("internal", ["name"]), sheets)).not.toContain("•");
  });

  it("บันทึก: เก็บ batch/edits ที่ถูกต้อง ตัดของแปลก", () => {
    const r = normalizeSummaryDoc({ title: "t", columns: ["quote_items", "quote_price_customer", "bogus"], items: [
      { sheet_id: ID, images: [], labels: [], notes: [], quote: { batch: 2, edits: { "2": { qty: "320", label: " ก " }, "bad key": { hidden: true }, "3:0": { hidden: true, junk: 1 } } } },
    ] });
    if ("error" in r) throw new Error(r.error);
    expect(r.value.columns).toEqual(["quote_items", "quote_price_customer"]);
    expect(r.value.items[0].quote).toEqual({ batch: 2, edits: { "2": { label: "ก", qty: 320 }, "3:0": { hidden: true } } });
  });

  it("รูปเต็มกรอบ: ห่อกล่องขนาดตายตัว + object-fit:cover", () => {
    const d = doc("internal", ["image", "name"]);
    d.items[0].images = ["/api/r2-image?key=a.jpg"];
    const html = renderSummaryBody(d, new Map([[ID, info(false)]]));
    expect(html).toContain("overflow:hidden");
    expect(html).toContain("min-width:110px");
    expect(html).toContain("object-fit:cover");
  });

  it("พิมพ์หลายสรุป = ไฟล์เดียว ขึ้นหน้าใหม่ต่ออัน (อันสุดท้ายไม่ขึ้นหน้าเปล่า)", () => {
    const sheets = new Map([[ID, info(false)]]);
    const a = { ...doc("internal", ["name"]), title: "สรุป A" }, b = { ...doc("customer", ["name"]), title: "สรุป B" };
    const html = renderSummaryHtmlMulti([{ doc: a, sheets }, { doc: b, sheets }], "2 ชุด");
    expect(html).toContain("<title>2 ชุด</title>");
    expect(html).toContain("สรุป A"); expect(html).toContain("สรุป B");
    expect(html.match(/page-break-after:always/g)).toHaveLength(1);
  });
});
