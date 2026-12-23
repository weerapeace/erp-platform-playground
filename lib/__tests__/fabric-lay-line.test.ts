import { describe, expect, it } from "vitest";
import { dmTokens, renewMessage } from "@/lib/fabric-lay-line-server";
import type { LineConfig } from "@/lib/line-send";

describe("LINE แจ้งลูกค้าขอรหัส", () => {
  const cfg = (x: object) => x as LineConfig;
  it("ลองไลน์บริษัทก่อน แล้วค่อยบอทหลัก", () => {
    expect(dmTokens(cfg({ token: "M", company_bot: "co", bots: { co: { label: "Co", token: "C" } } }))).toEqual(["C", "M"]);
    expect(dmTokens(cfg({ token: "M", company_bot: "gone" }))).toEqual(["M"]);
    expect(dmTokens(cfg({ token: "M", company_bot: "main" }))).toEqual(["M"]);
    expect(dmTokens(cfg({}))).toEqual([]);
  });
  it("การ์ดมีชื่อลูกค้าและปุ่มออกรหัส", () => {
    const m = JSON.stringify(renewMessage("Goodgoods", "https://x.test/a?open=1"));
    expect(m).toContain("Goodgoods"); expect(m).toContain("https://x.test/a?open=1"); expect(m).toContain("ออกรหัสใหม่");
  });
});
