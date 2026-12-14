import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { EV_DOCS, EV_DOC_KEYS, docOpenPath } from "@/lib/doc-events";

// ลิงก์ "ดูเอกสาร" ในแจ้งเตือน → ต้องเปิดป๊อปของใบนั้น (ของกลาง docOpenPath)
describe("docOpenPath", () => {
  const id = "11111111-2222-3333-4444-555555555555";

  it("ใบที่มีป๊อป → ลิงก์ตรงถึงใบ", () => {
    expect(docOpenPath("task", { id })).toBe(`/tasks?task=${id}`);
    expect(docOpenPath("qt", { id })).toBe(`/quotations?open=${id}`);
    expect(docOpenPath("gr", { id })).toBe(`/purchasing/receive?open=${id}`);
    expect(docOpenPath("as", { id, kind: "return" })).toBe(`/order-ops/after-sales?kind=return&open=${id}`);
    expect(docOpenPath("wo", { id, mo_no: "MO-2612-0001" })).toBe("/master/work-board?mo=MO-2612-0001");
  });

  it("ไม่มีป๊อป / ค่าในแถวไม่ครบ / ไม่ส่งแถว → หน้ารายการ", () => {
    expect(docOpenPath("pr", { id })).toBe(EV_DOCS.pr.href);
    expect(docOpenPath("wo", { id })).toBe(EV_DOCS.wo.href);
    expect(docOpenPath("as", { id })).toBe(EV_DOCS.as.href);
    expect(docOpenPath("task", null)).toBe("/tasks");
  });

  it("ค่าแปลก ๆ ถูก encode ไม่ทำลิงก์พัง", () => {
    expect(docOpenPath("wo", { mo_no: "MO 1&2" })).toBe("/master/work-board?mo=MO%201%262");
  });

  it("ทุกลิงก์ป๊อปอยู่บนหน้าเดียวกับหน้ารายการ หรือหน้าที่มีไฟล์จริง", () => {
    for (const k of EV_DOC_KEYS) {
      const o = EV_DOCS[k].open;
      if (!o) continue;
      expect(o.startsWith("/")).toBe(true);
      const path = o.split("?")[0];
      expect(() => readFileSync(`app${path}/page.tsx`)).not.toThrow();
    }
  });
});
