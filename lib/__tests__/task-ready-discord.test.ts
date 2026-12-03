import { describe, it, expect } from "vitest";
import { cleanTaskReadyDiscordSettings, planTaskReadyDay, taskDoneMessage, taskReadyMessage, taskReadyOverflowMessage, thaiDay, type ReadyTask } from "@/lib/task-ready-discord";

const task = (id: string, over: Partial<ReadyTask> = {}): ReadyTask => ({
  task_id: id, task_no: "CT-202610-0013", title: "PIX42", product_code: "PIX42", product_name: "Pixie Fallen Angel Wallet", brand: "Pixie Dustie",
  image_url: "https://x/img", task_url: `https://x/tasks?task=${id}`, people: ["นุ่น"], mention_ids: ["111111111111111111"],
  shops: [
    { code: "shopee", name: "Shopee", listed: true, url: null },
    { code: "lazada", name: "Lazada", listed: false, url: "https://x/master/platform-listing?shop=lazada&brand=b&open=p" },
    { code: "tiktok", name: "TikTok", listed: false, url: "https://x/master/platform-listing?shop=tiktok&brand=b&open=p" },
  ],
  ...over,
});

describe("ค่าตั้งเตือนงานพร้อมลงร้าน", () => {
  it("เปิดได้เมื่อมีห้อง · รายการติดตามที่วันที่เพี้ยนถูกทิ้ง", () => {
    expect(cleanTaskReadyDiscordSettings({ enabled: true }).enabled).toBe(false);
    const s = cleanTaskReadyDiscordSettings({ enabled: true, channel_id: "123456789012345678", tracking: { a: { first: "2026-12-01", sent: "2026-12-02", days: 2 }, b: { first: "x" } } });
    expect(s.enabled).toBe(true);
    expect(Object.keys(s.tracking)).toEqual(["a"]);
  });
  it("วันที่เวลาไทย", () => {
    expect(thaiDay(new Date("2026-12-03T18:00:00Z"))).toBe("2026-12-04");
  });
});

describe("แผนเตือนรายวัน", () => {
  it("งานใหม่เริ่มวันที่ 1 · งานเดิมนับต่อ · วันนี้ส่งแล้วไม่ส่งซ้ำ", () => {
    const prev = { a: { first: "2026-12-01", sent: "2026-12-02", days: 2 }, c: { first: "2026-12-03", sent: "2026-12-03", days: 1 } };
    const p = planTaskReadyDay(prev, [task("a"), task("b"), task("c")], [], "2026-12-03");
    expect(p.remind.map((r) => [r.task.task_id, r.day])).toEqual([["a", 3], ["b", 1]]);
    expect(p.next.a).toEqual({ first: "2026-12-01", sent: "2026-12-03", days: 3 });
    expect(p.next.c.days).toBe(1);
  });
  it("งานที่ติดตามอยู่ลงครบ → แจ้งครบครั้งเดียว · งานไม่พร้อมแล้ว → เลิกติดตามเงียบ ๆ", () => {
    const prev = { a: { first: "2026-12-01", sent: "2026-12-02", days: 2 }, gone: { first: "2026-12-01", sent: "2026-12-02", days: 2 } };
    const done = task("a", { shops: [{ code: "shopee", name: "Shopee", listed: true, url: null }] });
    const p = planTaskReadyDay(prev, [], [done, task("never")], "2026-12-03");
    expect(p.done.map((t) => t.task_id)).toEqual(["a"]);
    expect(p.next).toEqual({});
  });
});

describe("ข้อความ Discord", () => {
  it("แท็กคนรับผิดชอบ · ร้านที่ลงแล้ว/ยังไม่ลง · ปุ่มลงแต่ละร้าน + เปิดงาน", () => {
    const m = taskReadyMessage(task("a"), 3);
    expect(m.content).toBe("<@111111111111111111>");
    expect(m.allowed_mentions).toEqual({ parse: [], users: ["111111111111111111"] });
    const e = m.embeds[0] as Record<string, unknown>;
    expect((e.author as { name: string }).name).toBe("พร้อมลงแล้ว · เตือนวันที่ 3");
    expect(String(e.description)).toContain("ลงแล้ว: Shopee ✓");
    expect(String(e.description)).toContain("ยังไม่ลง: Lazada · TikTok");
    expect(m.components[0].components.map((b) => b.label)).toEqual(["ลง Lazada", "ลง TikTok", "เปิดงาน"]);
  });
  it("ทดสอบ = ไม่แท็ก · ไม่มีคนผูก Discord = ไม่มีข้อความแท็ก", () => {
    const t = taskReadyMessage(task("a"), 1, { test: true });
    expect(t.content).toBeUndefined();
    expect(t.allowed_mentions).toEqual({ parse: [] });
    expect(taskReadyMessage(task("a", { mention_ids: [] }), 1).content).toBeUndefined();
  });
  it("ลงครบ / สรุปส่วนเกิน", () => {
    expect(String((taskDoneMessage(task("a"), 4).embeds[0] as Record<string, unknown>).description)).toContain("เตือนไป 4 วัน");
    expect(taskReadyOverflowMessage([task("a"), task("b")], "https://x/tasks").embeds[0].title).toBe("และอีก 2 งาน");
  });
});
