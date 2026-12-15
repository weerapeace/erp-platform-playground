import { describe, expect, it } from "vitest";
import {
  DISCORD_EVENTS, buildDiscordMessage, cleanDiscordEventSettings, discordEventDef, isQuietAt, lastDigestBoundary, nextRetryAt,
  outboxSummary, renderDiscordTemplate, type DiscordQuiet,
} from "@/lib/discord-events";

/** เวลาไทย (UTC+7) → Date */
const th = (iso: string) => new Date(`${iso}+07:00`);
const Q: DiscordQuiet = { on: true, from: "22:00", to: "07:00", days: [0, 1, 2, 3, 4, 5, 6] };

describe("ค่าตั้ง", () => {
  it("ค่าเริ่ม: ทุกเรื่องปิด · เงียบ 22:00-07:00 ทุกวัน · เตือน 3 วันก่อน + วันนั้น", () => {
    const s = cleanDiscordEventSettings(null);
    expect(Object.keys(s.rules)).toHaveLength(13);
    expect(Object.values(s.rules).every((r) => !r.enabled)).toBe(true);
    expect(s.quiet).toEqual(Q);
    expect(s.remind_days).toEqual([3, 0]);
  });
  it("เปิดได้เฉพาะเมื่อมีห้องที่ถูกต้อง · เวลาผิดรูปแบบ = ค่าเริ่ม", () => {
    const s = cleanDiscordEventSettings({ rules: { task_created: { enabled: true, channel_id: "abc" }, desc_done: { enabled: true, channel_id: "1363111844465737821", channel_name: "work" } }, quiet: { from: "25:00", to: "06:30", days: [1, 9] } });
    expect(s.rules.task_created.enabled).toBe(false);
    expect(s.rules.desc_done).toMatchObject({ enabled: true, channel_name: "work" });
    expect(s.quiet).toMatchObject({ from: "22:00", to: "06:30", days: [1] });
  });
});

describe("ช่วงเวลาเงียบ (เวลาไทย)", () => {
  it("ข้ามเที่ยงคืน", () => {
    expect(isQuietAt(Q, th("2026-12-07T23:30:00"))).toBe(true);
    expect(isQuietAt(Q, th("2026-12-07T03:00:00"))).toBe(true);
    expect(isQuietAt(Q, th("2026-12-07T07:00:00"))).toBe(false);
    expect(isQuietAt(Q, th("2026-12-07T21:59:00"))).toBe(false);
    expect(isQuietAt({ ...Q, on: false }, th("2026-12-07T23:30:00"))).toBe(false);
  });
  it("วัน = วันที่เริ่มเงียบ: ติ๊กแค่ศุกร์ → คืนศุกร์ถึงเช้าเสาร์เงียบ แต่คืนเสาร์ไม่เงียบ", () => {
    const fri: DiscordQuiet = { ...Q, days: [5] };
    expect(isQuietAt(fri, th("2026-12-11T23:00:00"))).toBe(true);   // ศุกร์
    expect(isQuietAt(fri, th("2026-12-12T05:00:00"))).toBe(true);   // เช้าเสาร์ = ต่อจากคืนศุกร์
    expect(isQuietAt(fri, th("2026-12-12T23:00:00"))).toBe(false);  // คืนเสาร์
  });
  it("ช่วงในวันเดียว (เช่น พักเที่ยง)", () => {
    const lunch: DiscordQuiet = { ...Q, from: "12:00", to: "13:00" };
    expect(isQuietAt(lunch, th("2026-12-07T12:30:00"))).toBe(true);
    expect(isQuietAt(lunch, th("2026-12-07T13:00:00"))).toBe(false);
  });
});

describe("สรุปรายวัน + ลองใหม่", () => {
  it("จุดตัดสรุป = เวลา digest ล่าสุดที่ผ่านมาแล้ว", () => {
    expect(lastDigestBoundary("18:00", th("2026-12-07T19:00:00"))).toBe(th("2026-12-07T18:00:00").toISOString());
    expect(lastDigestBoundary("18:00", th("2026-12-07T09:00:00"))).toBe(th("2026-12-06T18:00:00").toISOString());
  });
  it("ลองใหม่ 1/5/15/60/180 นาทีแล้วเลิก", () => {
    const now = new Date("2026-12-07T00:00:00Z");
    expect(nextRetryAt(1, now)).toBe("2026-12-07T00:01:00.000Z");
    expect(nextRetryAt(5, now)).toBe("2026-12-07T03:00:00.000Z");
    expect(nextRetryAt(6, now)).toBeNull();
  });
});

describe("ข้อความ", () => {
  const def = discordEventDef("task_created")!;
  it("แทนตัวแปร · ว่าง = - · กันแท็กทุกคน", () => {
    expect(renderDiscordTemplate("{a} / {b} / {c}", { a: "x", b: "", c: ["p", "q"] })).toBe("x / - / p, q");
    expect(renderDiscordTemplate("{a}", { a: "@everyone <@123>" })).not.toMatch(/@everyone|<@123>/);
  });
  it("1 รายการ = ข้อความเต็ม · ไม่แท็กใคร", () => {
    const m = buildDiscordMessage(def, null, [{ id: "1", event_key: def.key, vars: def.sample, link: "https://x/t", created_at: "" }]);
    expect(m.content).toContain("T-0412");
    expect(m.content).toContain("https://x/t");
    expect(m.allowed_mentions).toEqual({ parse: [] });
  });
  it("หลายรายการ = ข้อความรวมข้อความเดียว (เช่น หลังช่วงเงียบ)", () => {
    const items = Array.from({ length: 20 }, (_, i) => ({ id: String(i), event_key: def.key, vars: { ...def.sample, task_no: `T-${i}` }, link: `https://x/${i}`, created_at: "" }));
    const m = buildDiscordMessage(def, null, items, { digest: true });
    expect(m.content).toMatch(/สรุปวันนี้ · เพิ่มงานใน จัดการงาน 20 รายการ/);
    expect(m.content).toContain("…และอีก 5 รายการ");
    expect(m.content.length).toBeLessThanOrEqual(2000);
  });
  it("แม่แบบที่แก้เองถูกใช้ · สรุปประวัติ = บรรทัดแรก", () => {
    expect(outboxSummary({ event_key: "task_created", vars: def.sample }, { template: "งาน {task_no}\n{link}" })).toBe("งาน T-0412");
  });
  it("ทุกเรื่องแบบข้อความมีแม่แบบและตัวอย่าง", () => {
    for (const e of DISCORD_EVENTS.filter((x) => x.kind === "text")) {
      expect(e.defaultTpl).toContain("{link}");
      expect(Object.keys(e.sample).length).toBeGreaterThan(0);
    }
  });
});

describe("ข้อความแต่งด้วยช่องพิมพ์กลาง + การ์ด (2026-12-15)", () => {
  it("อีโมจิในข้อความเดิม → ไอคอนเส้น", async () => {
    const { emojiToIconTokens } = await import("@/lib/msg-icons");
    expect(emojiToIconTokens("🆕 งานใหม่\n🔗 {link}")).toBe("{i:sparkles} งานใหม่\n{i:link} {link}");
  });
  it("กฎแบบการ์ด → ส่งเป็นการ์ด หัว = บรรทัดแรก · ปุ่มเปิดเอกสาร", async () => {
    const { DISCORD_EVENTS, buildDiscordMessage, cleanRule } = await import("@/lib/discord-events");
    const def = DISCORD_EVENTS.find((e) => e.key === "task_created")!;
    const rule = cleanRule({ template: "งานใหม่ {task_no}\nแบรนด์ {brand}", card: { layout: "card", color: "status", image: false, fields: [{ name: "ผู้รับ", value: "{assignees}" }], buttons: ["open"] } });
    expect(rule.card?.layout).toBe("card");
    const m = buildDiscordMessage(def, rule, [{ id: "x", event_key: "task_created", vars: { task_no: "T-1", brand: "LM", assignees: "Patty" }, link: "https://a.b/tasks", created_at: "" }]) as { embeds?: { title?: string; description?: string; fields?: { value: string }[] }[] };
    expect(m.embeds?.[0].title).toBe("งานใหม่ T-1");
    expect(m.embeds?.[0].description).toBe("แบรนด์ LM");
    expect(m.embeds?.[0].fields?.[0].value).toBe("Patty");
  });
});
