import { describe, expect, it } from "vitest";
import { askCommand, askRows, isAskSize, missingSizes, type SizeRequest } from "@/lib/studio-size-requests";

const tpl = (code: string, sizes: string[], status: "live" | "draft" = "live", deleted_at: string | null = null) => ({ code, name: `แบบ ${code}`, name_en: null, status, deleted_at, sizes: sizes.map((key) => ({ key })) });
const req = (template_code: string, size_key: string, id = `${template_code}${size_key}`, mine = true): SizeRequest => ({ id, template_code, size_key, mine, by_name: null, created_at: "" });

describe("คำขอขนาดเพิ่มของเทมเพลต", () => {
  it("ขอได้เฉพาะขนาดที่ยังไม่มี", () => {
    expect(missingSizes(tpl("a", ["4x5", "1x1"])).map((s) => s.key)).toEqual(["16x9", "9x16", "3x2"]);
    expect(isAskSize("16x9")).toBe(true); expect(isAskSize("5x5")).toBe(false);
  });
  it("รวมหลายคนเป็นแถวเดียว · ขนาดที่เปิดใช้แล้ว/เทมเพลตที่หายไป ไม่ขึ้น", () => {
    const rows = askRows([req("a", "1x1"), req("a", "1x1", "z", false), req("a", "4x5"), req("gone", "1x1"), req("t", "1x1")], [tpl("a", ["4x5"]), tpl("t", ["4x5"], "live", "2027")]);
    expect(rows.map((r) => [r.key, r.requests.length, r.state])).toEqual([["a|1x1", 2, "open"]]);
  });
  it("รุ่นร่างที่มีขนาดนั้น = รออนุมัติ และไม่อยู่ในคำสั่ง", () => {
    const rows = askRows([req("a", "1x1"), req("a", "16x9")], [tpl("a", ["4x5"]), tpl("a", ["4x5", "1x1"], "draft")]);
    expect(rows.map((r) => r.state).sort()).toEqual(["draft", "open"]);
    expect(askCommand(rows)).toBe("/photoshop-template ทำขนาดที่ขอไว้ตามรายการนี้\n- แบบ a (a): 16:9");
    expect(askCommand([])).toBe("");
  });
});
