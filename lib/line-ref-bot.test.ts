import { describe, expect, it } from "vitest";
import {
  DEFAULT_REF_BOT, activeChoices, askDateMessage, askKindMessage, bangkokDate, fillRefText, mentionsBot, normalizeRefBotSettings,
  parseRefPostback, refPostbackData, refTitle, resolveRefDate, stripBotMention, taskQueryParts,
} from "@/lib/line-ref-bot";

const ID = "11111111-2222-4333-8444-555555555555";

describe("lib/line-ref-bot — ค่าตั้ง", () => {
  it("ค่าว่าง = ค่าเริ่ม (ปิด · 4 ปุ่ม · 5 นาที · เฉพาะคนแท็ก)", () => {
    const c = normalizeRefBotSettings(null);
    expect(c.enabled).toBe(false);
    expect(c.choices.map((x) => x.key)).toEqual(["new_task", "existing_task", "content_ref", "none"]);
    expect(c.window_min).toBe(5);
    expect(c.only_tagger).toBe(true);
    expect(c.recent_tasks).toBe(3);
  });
  it("เก็บลำดับปุ่มที่จัด · ปุ่มที่หายเติมท้าย · ตัดค่าผิด", () => {
    const c = normalizeRefBotSettings({
      enabled: true, window_min: 99, recent_tasks: 0, callers: "listed", caller_ids: ["bad", ID, ID],
      groups: [{ id: "Cabcdef1234567890", name: "ทีม" }, { id: "x" }, { id: "Cabcdef1234567890" }],
      choices: [{ key: "content_ref", on: false, label: "คอนเทนต์", date: "today" }, { key: "existing_task", date: "ask" }, { key: "bogus" }],
      texts: { ask_kind: "  ", done_task: "เสร็จ {no}" },
    });
    expect(c.window_min).toBe(30);
    expect(c.recent_tasks).toBe(1);
    expect(c.caller_ids).toEqual([ID]);
    expect(c.groups).toEqual([{ id: "Cabcdef1234567890", name: "ทีม" }]);
    expect(c.choices.map((x) => x.key)).toEqual(["content_ref", "existing_task", "new_task", "none"]);
    expect(c.choices[0]).toMatchObject({ on: false, label: "คอนเทนต์", date: "today" });
    expect(c.choices[1].date).toBe("none");   // งานที่มี ไม่ถามวัน
    expect(c.texts.ask_kind).toBe(DEFAULT_REF_BOT.texts.ask_kind);
    expect(c.texts.done_task).toBe("เสร็จ {no}");
    expect(activeChoices(c).map((x) => x.key)).toEqual(["existing_task", "new_task", "none"]);
  });
});

describe("lib/line-ref-bot — แท็กบอท", () => {
  const msg = { type: "text", text: "@ISG Bot ทำแบนเนอร์ปีใหม่", mention: { mentionees: [{ index: 0, length: 8, type: "user", isSelf: true }] } };
  it("isSelf = แท็กบอท · แท็กคนอื่นไม่นับ", () => {
    expect(mentionsBot(msg)).toBe(true);
    expect(mentionsBot({ ...msg, mention: { mentionees: [{ index: 0, length: 8, type: "user", userId: "U1" }] } })).toBe(false);
    expect(mentionsBot({ type: "text", text: "สวัสดี" })).toBe(false);
  });
  it("ตัดชื่อบอทออก เหลือบรีฟ", () => {
    expect(stripBotMention(msg)).toBe("ทำแบนเนอร์ปีใหม่");
    expect(stripBotMention({ type: "text", text: "ตามนี้ @ISG Bot นะ", mention: { mentionees: [{ index: 7, length: 8, isSelf: true }] } })).toBe("ตามนี้ นะ");
  });
});

describe("lib/line-ref-bot — ปุ่ม", () => {
  it("ข้อมูลปุ่มไป-กลับ · ค่าแปลกปฏิเสธ", () => {
    expect(parseRefPostback(refPostbackData(ID, "k", "new_task"))).toEqual({ batchId: ID, op: "k", value: "new_task" });
    expect(parseRefPostback(refPostbackData(ID, "d", "pick"))).toEqual({ batchId: ID, op: "d", value: "pick" });
    expect(parseRefPostback(refPostbackData(ID, "t", ID))).toEqual({ batchId: ID, op: "t", value: ID });
    expect(parseRefPostback(`lrb|${ID}|k|drop_table`)).toBeNull();
    expect(parseRefPostback(`lrb|nope|k|none`)).toBeNull();
    expect(parseRefPostback("hello")).toBeNull();
  });
  it("ขั้น 1 มีปุ่มตามที่เปิด · ป้ายไม่เกิน 20 ตัว", () => {
    const cfg = normalizeRefBotSettings({ choices: [{ key: "none", on: false }, { key: "new_task", label: "เปิดงานใหม่ที่ชื่อยาวมาก ๆ เกินยี่สิบ" }] });
    const m = askKindMessage(cfg, ID, 3, "พี่เอ") as unknown as { text: string; quickReply: { items: { action: { label: string; data: string } }[] } };
    expect(m.text).toContain("3 รูป");
    expect(m.text).toContain("พี่เอ");
    expect(m.quickReply.items).toHaveLength(3);
    expect(Array.from(m.quickReply.items[0].action.label).length).toBeLessThanOrEqual(20);
  });
  it("ขั้น 2 มีปฏิทินเลือกวัน", () => {
    const m = askDateMessage(DEFAULT_REF_BOT, ID, "2026-12-14") as unknown as { quickReply: { items: { action: { type: string; mode?: string } }[] } };
    expect(m.quickReply.items.some((i) => i.action.type === "datetimepicker" && i.action.mode === "date")).toBe(true);
  });
});

describe("lib/line-ref-bot — วัน/ชื่อ/ข้อความ", () => {
  it("วันไทย ไม่ร่นวัน (23:30 ไทย = วันเดิม)", () => {
    const at = Date.UTC(2026, 11, 14, 16, 30);   // 23:30 ที่ไทย
    expect(bangkokDate(at)).toBe("2026-12-14");
    expect(resolveRefDate("tomorrow", null, at)).toBe("2026-12-15");
    expect(resolveRefDate("pick", "2027-01-02")).toBe("2027-01-02");
    expect(resolveRefDate("pick", "bad")).toBeNull();
    expect(resolveRefDate("none", null)).toBeNull();
  });
  it("ชื่องานจากบรรทัดแรกของบรีฟ · ไม่มีบรีฟ = Ref จากไลน์", () => {
    expect(refTitle("\n แบนเนอร์ปีใหม่ \nสีแดง", "เอ", "2026-12-14")).toBe("แบนเนอร์ปีใหม่");
    expect(refTitle(null, "เอ", "2026-12-14")).toBe("Ref จากไลน์ · เอ · 14/12/2026");
  });
  it("เติมข้อความ + ตัดบรรทัดว่าง", () => {
    expect(fillRefText("✅ {no}\n{date}\n👉 {link}", { no: "T-1", date: "", link: "x" })).toBe("✅ T-1\n👉 x");
  });
  it("แยกเลขงานจากคำค้น", () => {
    expect(taskQueryParts("T-2026-00012").no).toBe("T-2026-00012");
    expect(taskQueryParts("12").no).toBe("12");
    expect(taskQueryParts("แบนเนอร์").no).toBeNull();
  });
});
