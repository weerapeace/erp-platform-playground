import { describe, it, expect } from "vitest";
import { describeDiscordHistory, isDiscordHistoryRow, type DiscordHistoryRow } from "@/lib/discord-admin";

const row = (entity_type: string, action: string, metadata: Record<string, unknown>): DiscordHistoryRow => ({ id: "1", action, entity_type, created_at: "2026-12-02T00:00:00Z", metadata });

describe("ประวัติ Discord", () => {
  it("สวิตช์ทั้งระบบ — เอาเฉพาะที่ Discord เปลี่ยน", () => {
    expect(isDiscordHistoryRow(row("report_channels", "update", { before: { discord: true, line: true }, after: { discord: true, line: false } }))).toBe(false);
    const r = row("report_channels", "update", { before: { discord: true }, after: { discord: false } });
    expect(isDiscordHistoryRow(r)).toBe(true);
    expect(describeDiscordHistory(r).text).toBe("ปิด Discord ทั้งระบบ");
  });
  it("รายงาน — ย้ายห้อง / เปิดปิด Discord · เรื่องอื่นไม่เอา", () => {
    const move = row("email_report", "update", { name: "ยอดขาย", before: { channels: { discord: true }, discord_channel: "a" }, after: { channels: { discord: true }, discord_channel: "b" } });
    expect(isDiscordHistoryRow(move)).toBe(true);
    expect(describeDiscordHistory(move).text).toBe("ย้ายห้อง ยอดขาย: #a → #b");
    expect(isDiscordHistoryRow(row("email_report", "update", { before: { channels: { discord: true }, discord_channel: "a" }, after: { channels: { discord: true }, discord_channel: "a" } }))).toBe(false);
  });
  it("ผูก/ยกเลิก/ย้อน", () => {
    expect(describeDiscordHistory(row("discord_link", "delete", { discord_username: "x", by_admin: true })).text).toBe("แอดมินยกเลิกการผูก @x");
    expect(describeDiscordHistory(row("discord_link", "create", { discord_username: "x", undo: true })).text).toBe("ย้อนการยกเลิก — ผูก @x คืน");
  });
});
